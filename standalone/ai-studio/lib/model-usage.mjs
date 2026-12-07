import {randomUUID} from 'node:crypto';
import {createAccountStore} from './account-store.mjs';

export const beijingDay = time => new Date(time + 8 * 3600000).toISOString().slice(0, 10);
const validTokenCount = n => Number.isSafeInteger(n) && n >= 0 && n <= 10000000;
const flashModels = new Set(['deepseek-flash','deepseek-v4-flash','deepseek-v4-flash-vision-exp','deepseek-v4.1-flash','deepseek-v4.1-flash-1017']);

// Official CNY peak rates, verified 2026-11-10. Rates are snapshotted per event.
// https://api-docs.deepseek.com/zh-cn/quick_start/pricing/
export function measureUsage(payload, model, upstream) {
  const usage = payload?.usage;
  if (!validTokenCount(usage?.prompt_tokens) || !validTokenCount(usage?.completion_tokens)) {
    return {input:null,output:null,cached:null,costMicros:null};
  }
  const input = usage.prompt_tokens, output = usage.completion_tokens;
  const hits = usage.prompt_cache_hit_tokens ?? usage.prompt_tokens_details?.cached_tokens;
  const cached = validTokenCount(hits) && hits <= input ? hits : null;
  const rate = upstream === 'https://api.deepseek.com'
    ? flashModels.has(model.toLowerCase()) ? [0.04,2,8] : model.toLowerCase() === 'deepseek-v4-pro' ? [0.30,9,27] : null
    : null;
  // Treat unclassified input as cache misses for the peak-rate estimate.
  const costMicros = rate ? Math.round((cached ?? 0) * rate[0] + (input - (cached ?? 0)) * rate[1] + output * rate[2]) : null;
  return {input,output,cached,costMicros};
}

export function trackModelFetch(fetcher, {env,account,tool,operation,now=Date.now,getStore=createAccountStore}) {
  if (!account?.id || (!env?.ACCOUNT_STORE_ADAPTER && (!env?.ACCOUNT_STORE_URL || !env?.ACCOUNT_STORE_TOKEN))) return fetcher;
  return async (url, options) => {
    const startedAt = now();
    const day = beijingDay(startedAt);
    const key = 'usage/' + day + '/' + startedAt + '-' + randomUUID();
    async function write(response) {
      const durationMs = Math.max(0, now() - startedAt);
      let payload;
      if (response?.ok) {
        try { payload = await response.clone().json(); } catch {}
      }
      try {
        const reportedModel = typeof payload?.model === 'string' && /^[\w.:-]{1,120}$/.test(payload.model) ? payload.model : '';
        const model = reportedModel || env.DEEPSEEK_MODEL || 'deepseek-flash';
        const outcome = response?.ok ? 'response' : response ? 'http-error' : 'network-error';
        const event = {
          day, at:startedAt, durationMs, tool, operation, accountId:account.id, accountName:account.name,
          model, outcome, ...measureUsage(payload,model,new URL(url).origin),
        };
        await getStore(env,{timeout:3000}).setJSON(key,event,{onlyIfNew:true});
      } catch {
        console.warn(JSON.stringify({event:'workshop_usage_record_failed',tool,operation}));
      }
    }
    let response;
    try { response = await fetcher(url, options); }
    finally { await write(response); }
    return response;
  };
}
