// Cloudflare Pages Function (2단계). D1 바인딩 이름: DB. 바인딩이 없으면 204로 무시.
const ID = /^\d{4}-\d{2}-\d{2}-\d{2}$/;
export async function onRequestPost({ request, env }) {
  if (!env.DB) return new Response(null, { status: 204 });
  let body; try { body = await request.json(); } catch { return new Response(null, { status: 400 }); }
  const { id, kind } = body || {};
  const col = { view: 'views', click: 'clicks', like: 'likes' }[kind];
  if (!ID.test(id || '') || !col) return new Response(null, { status: 400 });
  const day = new Date().toISOString().slice(0, 10);
  await env.DB.prepare(
    `INSERT INTO daily_stat (item_id, day, ${col}) VALUES (?1, ?2, 1)
     ON CONFLICT(item_id, day) DO UPDATE SET ${col} = ${col} + 1`
  ).bind(id, day).run();
  return new Response(null, { status: 204 });
}
