const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'public, s-maxage=20, stale-while-revalidate=40'
};

function respond(payload, status = 200, headers = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...JSON_HEADERS, ...headers }
  });
}

async function fetchJson(url, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchText(url, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

function parseStooqQuote(text, symbol) {
  const lines = String(text || '').trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) throw new Error('Stooq quote rows too short');
  const header = lines[0].split(',').map(v => v.trim().toLowerCase());
  const row = lines[1].split(',');
  const pick = (name) => {
    const idx = header.indexOf(name);
    return idx >= 0 ? row[idx] : '';
  };
  const price = Number(pick('close'));
  if (!Number.isFinite(price)) throw new Error('Stooq close invalid');
  const date = pick('date') || new Date().toISOString().slice(0, 10);
  const time = pick('time') || '';
  return {
    ok: true,
    symbol,
    price,
    prevClose: null,
    date,
    asOf: [date, time].filter(Boolean).join(' '),
    source: 'Stooq proxy fallback',
    note: 'Finnhub 미설정/실패 시 최근 시세 fallback'
  };
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const symbol = (url.searchParams.get('symbol') || 'TQQQ').toUpperCase();
    const errors = [];
    const token = process.env.FINNHUB_API_KEY;

    if (token) {
      try {
        const data = await fetchJson(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${encodeURIComponent(token)}`);
        const price = Number(data?.c);
        if (Number.isFinite(price) && price > 0) {
          return respond({
            ok: true,
            symbol,
            price,
            prevClose: Number.isFinite(Number(data?.pc)) ? Number(data.pc) : null,
            date: data?.t ? new Date(Number(data.t) * 1000).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10),
            asOf: data?.t ? new Date(Number(data.t) * 1000).toISOString() : new Date().toISOString(),
            source: 'Finnhub quote proxy',
            note: '장중가 우선 반영',
            raw: {
              change: Number.isFinite(Number(data?.d)) ? Number(data.d) : null,
              changePct: Number.isFinite(Number(data?.dp)) ? Number(data.dp) : null,
              high: Number.isFinite(Number(data?.h)) ? Number(data.h) : null,
              low: Number.isFinite(Number(data?.l)) ? Number(data.l) : null,
              open: Number.isFinite(Number(data?.o)) ? Number(data.o) : null
            }
          });
        }
        errors.push('Finnhub payload missing current price');
      } catch (err) {
        errors.push(`Finnhub quote failed: ${err?.message || String(err)}`);
      }
    } else {
      errors.push('FINNHUB_API_KEY missing');
    }

    try {
      const stooqSymbol = `${symbol.toLowerCase()}.us`;
      const text = await fetchText(`https://stooq.com/q/l/?s=${encodeURIComponent(stooqSymbol)}&i=d`);
      return respond({ ...parseStooqQuote(text, symbol), errors });
    } catch (err) {
      errors.push(`Stooq quote failed: ${err?.message || String(err)}`);
    }

    return respond({
      ok: false,
      symbol,
      note: '장중가 소스를 찾지 못했습니다. 프런트엔드는 최근 종가로 fallback 됩니다.',
      errors
    }, 503, { 'cache-control': 'no-store' });
  }
};
