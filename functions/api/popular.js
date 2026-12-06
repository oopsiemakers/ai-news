// 최근 7일 조회 상위 3. D1 없으면 404 → 페이지는 '많이 본 뉴스'를 숨김.
export async function onRequestGet({ env }) {
  if (!env.DB) return new Response('[]', { status: 404 });
  const { results } = await env.DB.prepare(
    `SELECT item_id, SUM(views) AS views FROM daily_stat
     WHERE day >= date('now','-7 day') GROUP BY item_id ORDER BY views DESC LIMIT 3`
  ).all();
  return Response.json(results, { headers: { 'cache-control': 'max-age=300' } });
}
