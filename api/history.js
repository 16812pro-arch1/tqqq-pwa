const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'public, s-maxage=21600, stale-while-revalidate=86400'
};

function respond(payload, status = 200, headers = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...JSON_HEADERS, ...headers }
  });
}

async function fetchJson(url, timeoutMs = 12000) {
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

async function fetchText(url, timeoutMs = 12000) {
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

function trimRecentYear(rows) {
  const cutoff = Date.now() - 370 * 24 * 60 * 60 * 1000;
  const filtered = rows.filter(row => new Date(row[0]).getTime() >= cutoff);
  return (filtered.length >= 180 ? filtered : rows.slice(-260)).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
}

function parseStooqCsv(text) {
  const lines = String(text || '').trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) throw new Error('Stooq csv rows too short');
  const header = lines[0].split(',').map(v => v.trim().toLowerCase());
  const wanted = ['date', 'open', 'high', 'low', 'close', 'volume'];
  const idx = Object.fromEntries(wanted.map(name => [name, header.indexOf(name)]));
  const rows = [];
  for (const line of lines.slice(1)) {
    const cols = line.split(',');
    const date = cols[idx.date];
    const o = Number(cols[idx.open]);
    const h = Number(cols[idx.high]);
    const l = Number(cols[idx.low]);
    const c = Number(cols[idx.close]);
    const v = Number(cols[idx.volume] || 0);
    if (date && [o, h, l, c].every(Number.isFinite)) rows.push([date, o, h, l, c, v]);
  }
  if (!rows.length) throw new Error('Stooq csv parse produced no rows');
  return trimRecentYear(rows);
}

function parseFinnhubCandles(data) {
  if (data?.s !== 'ok') throw new Error(`Finnhub candle status ${data?.s || 'unknown'}`);
  const len = Math.min(data.c?.length || 0, data.h?.length || 0, data.l?.length || 0, data.o?.length || 0, data.t?.length || 0, data.v?.length || 0);
  const rows = [];
  for (let i = 0; i < len; i += 1) {
    const date = new Date(Number(data.t[i]) * 1000).toISOString().slice(0, 10);
    const o = Number(data.o[i]);
    const h = Number(data.h[i]);
    const l = Number(data.l[i]);
    const c = Number(data.c[i]);
    const v = Number(data.v[i] || 0);
    if (date && [o, h, l, c].every(Number.isFinite)) rows.push([date, o, h, l, c, v]);
  }
  if (!rows.length) throw new Error('Finnhub candle parse produced no rows');
  return trimRecentYear(rows);
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const symbol = (url.searchParams.get('symbol') || 'TQQQ').toUpperCase();
    const now = Math.floor(Date.now() / 1000);
    const from = now - 370 * 24 * 60 * 60;
    const token = process.env.FINNHUB_API_KEY;
    const errors = [];

    if (token) {
      try {
        const payload = await fetchJson(`https://finnhub.io/api/v1/stock/candle?symbol=${encodeURIComponent(symbol)}&resolution=D&from=${from}&to=${now}&token=${encodeURIComponent(token)}`);
        const rows = parseFinnhubCandles(payload);
        return respond({
          ok: true,
          symbol,
          rows,
          source: 'Finnhub daily candles proxy',
          note: '최근 1년 일봉',
          from: rows[0]?.[0] || null,
          to: rows[rows.length - 1]?.[0] || null
        });
      } catch (err) {
        errors.push(`Finnhub history failed: ${err?.message || String(err)}`);
      }
    } else {
      errors.push('FINNHUB_API_KEY missing');
    }

    try {
      const stooqSymbol = `${symbol.toLowerCase()}.us`;
      const text = await fetchText(`https://stooq.com/q/d/l/?s=${encodeURIComponent(stooqSymbol)}&i=d`);
      const rows = parseStooqCsv(text);
      return respond({
        ok: true,
        symbol,
        rows,
        source: 'Stooq history proxy fallback',
        note: 'Finnhub 미설정/실패 시 최근 1년 일봉 fallback',
        from: rows[0]?.[0] || null,
        to: rows[rows.length - 1]?.[0] || null,
        errors
      });
    } catch (err) {
      errors.push(`Stooq history failed: ${err?.message || String(err)}`);
    }

    return respond({
      ok: false,
      symbol,
      note: '일봉 데이터를 가져오지 못했습니다. 프런트엔드는 내장 데이터로 fallback 됩니다.',
      errors
    }, 503, { 'cache-control': 'no-store' });
  }
};
