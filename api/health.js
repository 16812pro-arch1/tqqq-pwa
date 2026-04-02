export default {
  async fetch() {
    return Response.json({
      ok: true,
      hasFinnhubKey: Boolean(process.env.FINNHUB_API_KEY),
      now: new Date().toISOString(),
      app: 'tqqq-pwa-vercel-proxy'
    }, {
      headers: {
        'cache-control': 'no-store'
      }
    });
  }
};
