// SQL semantics preserved from the existing private account service.
                                                      
                                      
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const day = /^\d{4}-\d{2}-\d{2}$/;
const size = 25;
const reply = (value         , status = 200) => Response.json(value, {status, headers:{'Cache-Control':'private, no-store'}});
const usageRange = ({from,to}       ) => {
  if (typeof from !== 'string' || typeof to !== 'string' || !day.test(from) || !day.test(to)) return null;
  const span = Date.parse(to)-Date.parse(from);
  return span > 0 && span <= 90*86400000 ? ['usage/'+from+'/', 'usage/'+to+'/'] : null;
};
const usageFrom = 'FROM account_records WHERE key >= ? AND key < ?';
const accountExpr = "json_extract(value,'$.accountId')";
const usageTotals = `COUNT(*) AS calls, COALESCE(SUM(json_extract(value,'$.outcome') <> 'response'),0) AS errors,
  COUNT(json_extract(value,'$.costMicros')) AS priced, COALESCE(SUM(json_extract(value,'$.costMicros')),0) AS costMicros,
  COUNT(json_extract(value,'$.input')) AS measured,
  COALESCE(SUM(json_extract(value,'$.input')),0) AS input, COALESCE(SUM(json_extract(value,'$.output')),0) AS output`;

export async function handleAdminStore(db          , op        , input        ) {
  const offset = Number(input.offset ?? 0);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1000000) return reply({error:'offset'},400);

  if (op === 'adminUsers') {
    const range = usageRange(input);
    if ((input.from !== undefined || input.to !== undefined) && !range) return reply({error:'usage_range'},400);
    const search = String(input.search || '').slice(0,200);
    const status = input.status === 'disabled' ? 1 : input.status === 'enabled' ? 0 : -1;
    const base = "FROM account_records WHERE key >= 'users/' AND key < 'users0'";
    const counts = db.prepare("SELECT COUNT(*) AS total, COALESCE(SUM(json_extract(value,'$.disabled') IS 1),0) AS disabled " + base);
    const list = db.prepare(`SELECT json_extract(value,'$.id') AS id, json_extract(value,'$.name') AS name,
      json_extract(value,'$.createdAt') AS createdAt, json_extract(value,'$.disabled') IS 1 AS disabled,
      json_extract(value,'$.accessUpdatedAt') AS accessUpdatedAt
      ${base} AND INSTR(json_extract(value,'$.name'), ?) > 0
      AND (? = -1 OR (json_extract(value,'$.disabled') IS 1) = ?)
      ORDER BY createdAt DESC,key LIMIT ? OFFSET ?`).bind(search,status,status,size+1,offset);
    const [totals, rows] = await db.batch                        ([counts,list]);
    const users = rows.results.slice(0,size);
    if (!range || !users.length) return reply({counts:totals.results[0],users,hasNext:rows.results.length>size});
    const ids = users.map(row=>row.id);
    const usage = await db.prepare(`SELECT ${accountExpr} AS accountId, ${usageTotals} ${usageFrom}
      AND ${accountExpr} IN (${ids.map(()=>'?').join(',')}) GROUP BY accountId`).bind(...range,...ids).all                        ();
    const byId = new Map(usage.results.map(({accountId,...totals})=>[accountId,totals]));
    return reply({counts:totals.results[0],users:users.map(user=>({...user,usage:byId.get(user.id)??null})),hasNext:rows.results.length>size});
  }

  if (op === 'adminAccess') {
    const {key,id,action,epoch,actor} = input;
    if (typeof key !== 'string' || !/^users\/[a-f0-9]{64}$/.test(key) || typeof id !== 'string' || !uuid.test(id) ||
        typeof actor !== 'string' || !uuid.test(actor) || actor === id || typeof epoch !== 'string' || !uuid.test(epoch) ||
        !['suspend','enable','revoke'].includes(String(action))) return reply({error:'access_parameters'},400);
    const row = await db.prepare(`UPDATE account_records SET value = json_set(value,
      '$.disabled', json(CASE ? WHEN 'suspend' THEN 'true' WHEN 'enable' THEN 'false'
        ELSE CASE WHEN json_extract(value,'$.disabled') IS 1 THEN 'true' ELSE 'false' END END),
      '$.accessEpoch', CASE WHEN ? = 'enable' THEN COALESCE(json_extract(value,'$.accessEpoch'),?) ELSE ? END,
      '$.accessUpdatedAt', ?, '$.accessUpdatedBy', ?, '$.accessAction', ?)
      WHERE key = ? AND json_extract(value,'$.id') = ? RETURNING key`).bind(action,action,epoch,epoch,Date.now(),actor,action,key,id).first();
    return reply({updated:!!row});
  }

  const {tool,accountId} = input;
  const range = usageRange(input);
  if (!range || !['','calculator','copydesk','briefing','merch'].includes(String(tool)) ||
      (accountId !== undefined && (typeof accountId !== 'string' || !uuid.test(accountId)))) {
    return reply({error:'usage_range'},400);
  }
  const filter = usageFrom + " AND (? = '' OR json_extract(value,'$.tool') = ?)" + (accountId ? ' AND '+accountExpr+' = ?' : '');
  const bounds = [...range,tool,tool,...(accountId?[accountId]:[])];
  const grouped = db.prepare(`SELECT substr(key,7,10) AS day, json_extract(value,'$.tool') AS tool, ${usageTotals}
    ${filter} GROUP BY day,tool ORDER BY day`).bind(...bounds);
  const list = db.prepare(`SELECT value ${filter} ORDER BY key DESC LIMIT ? OFFSET ?`).bind(...bounds,size+1,offset);
  const [series, records] = await db.batch                         ([grouped,list]);
  return reply({series:series.results,events:records.results.slice(0,size).map(row=>JSON.parse(String(row.value))),hasNext:records.results.length>size});
}
