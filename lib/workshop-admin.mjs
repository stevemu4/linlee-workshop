import {createHash, randomUUID} from 'node:crypto';
import {accountSession, accountStore, adminIds} from './account-auth.mjs';
import {beijingDay} from './model-usage.mjs';

const reply = (data,status=200) => Response.json(data,{status,headers:{
  'Cache-Control':'private, no-store','CDN-Cache-Control':'no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff',
}});
const fail = (error,status) => reply({error},status);
const budgetKey = 'admin/workshop-budget';
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/;
const dayMs = 86400000;
const pageOffset = value => {
  const page = Number(value ?? 1);
  return Number.isSafeInteger(page) && page >= 1 && page <= 40001 ? (page-1)*25 : 0;
};

async function readBody(request) {
  if (Number(request.headers.get('content-length')) > 24000) return null;
  const text = Buffer.isBuffer(request._rawBodyBuffer) ? request._rawBodyBuffer.toString('utf8') : await request.text();
  if (Buffer.byteLength(text) > 24000) return null;
  try { return JSON.parse(text); } catch { return null; }
}

export function createWorkshopAdmin({getStore=accountStore,session=accountSession,now=Date.now}={}) {
  return async ({request,env={}}) => {
    try {
      const admins = adminIds(env);
      const current = await session(request,{now,env});
      if (!current) return fail('请先登录林里工作坊。',401);
      if (!admins.has(current.user.id)) return fail('此账号没有管理员权限。',403);
      const store = getStore(env);

      if (request.method === 'GET') {
        const query = new URL(request.url).searchParams;
        const offset = pageOffset(query.get('page'));
        const stamp = now(), day = beijingDay(stamp);
        const requestedDays = Number(query.get('days'));
        const days = [1,7,30,90].includes(requestedDays) ? requestedDays : 7;
        const from = beijingDay(stamp-(days-1)*dayMs), to = beijingDay(stamp+dayMs);
        if (query.get('view') === 'accounts') {
          const result = await store.adminUsers({offset,search:(query.get('q')||'').trim().toLowerCase(),status:query.get('status')||'',from,to});
          return reply({...result,from,day,users:result.users.map(user=>({...user,isAdmin:admins.has(user.id)}))});
        }
        const tool = ['calculator','copydesk','briefing','merch'].includes(query.get('tool')) ? query.get('tool') : '';
        const accountId = query.get('accountId');
        if (accountId !== null && !uuid.test(accountId)) return fail('账号筛选无效。',400);
        const selected = store.adminUsage({from,to,tool,offset,...(accountId?{accountId}:{})});
        if (accountId) return reply({...await selected,day,days});
        const today = days===1 && !tool ? selected : store.adminUsage({from:day,to,tool:'',offset:0});
        const [usage,daily,settings] = await Promise.all([selected,today,store.get(budgetKey)]);
        return reply({...usage,day,days,today:daily.series,budgetCents:settings?.cents ?? null});
      }

      if (request.method !== 'POST') return fail('请求方式不支持。',405);
      const expected = new URL(env.PUBLIC_SITE_URL||'https://linleework.auspex-ai.cn').origin;
      if (request.headers.get('origin') !== expected || !request.headers.get('content-type')?.startsWith('application/json')) {
        return fail('请从工作坊管理台提交操作。',403);
      }
      const input = await readBody(request);
      if (input?.action === 'budget') {
        const cents = input.cents;
        if (cents !== null && (!Number.isSafeInteger(cents) || cents<1 || cents>10000000)) return fail('请输入 0.01 至 100,000 元。',400);
        await store.setJSON(budgetKey,{cents,updatedAt:now(),by:current.user.id});
        return reply({ok:true,budgetCents:cents});
      }

      const {action,id,name} = input || {};
      if (!['suspend','enable','revoke'].includes(action) || typeof id!=='string' || !uuid.test(id) ||
          typeof name!=='string' || !name.trim()) return fail('账号操作参数无效。',400);
      if (admins.has(id)) return fail('管理员账号不能在这里停用或退出会话。',403);
      const key = 'users/'+createHash('sha256').update(name.trim().toLowerCase()).digest('hex');
      const result = await store.adminAccess({key,id,action,epoch:randomUUID(),actor:current.user.id});
      return result.updated ? reply({ok:true}) : fail('账号记录已变化，请刷新列表。',404);
    } catch {
      return fail('管理台暂时无法读取数据，请稍后重试。',503);
    }
  };
}
