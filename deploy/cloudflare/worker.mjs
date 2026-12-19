export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api' && !url.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    try {
      const origin = new URL(env.API_ORIGIN);
      url.protocol = origin.protocol;
      url.host = origin.host;
      const upstream = new Request(url, request);
      const response = await fetch(upstream, { redirect: 'manual' });
      const result = new Response(response.body, response);
      result.headers.set('Cache-Control', 'private, no-store');
      result.headers.set('X-Content-Type-Options', 'nosniff');
      return result;
    } catch {
      return Response.json({ error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'サービスに接続できません。時間をおいて再試行してください。',
      } }, { status: 503, headers: {
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      } });
    }
  },
};
