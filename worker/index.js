// Cloudflare Worker: handles /api/* requests. Static files are served from dist/ by the assets config.
// Phase 0 stub. POST /api/entry is built in Phase 1.

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/api/health') {
      return Response.json({ ok: true });
    }
    return Response.json({ error: 'Not found' }, { status: 404 });
  },
};
