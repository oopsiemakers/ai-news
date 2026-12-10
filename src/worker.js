// 2단계: 정적 자산 + /api/hit·/api/popular (D1 daily_stat). 기존 functions/api 로직 그대로.
import { onRequestPost as hit } from '../functions/api/hit.js';
import { onRequestGet as popular } from '../functions/api/popular.js';
export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/hit' && request.method === 'POST') return hit({ request, env });
    if (pathname === '/api/popular' && request.method === 'GET') return popular({ request, env });
    if (pathname.startsWith('/api/')) return new Response(null, { status: 404 });
    return env.ASSETS.fetch(request);
  },
};
