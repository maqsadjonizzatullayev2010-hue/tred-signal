const axios = require('axios');

const PAIRS = { 'XAU/USD': 'GC=F', 'EUR/USD': 'EURUSD=X', 'GBP/USD': 'GBPUSD=X', 'USD/JPY': 'USDJPY=X', 'USD/CHF': 'USDCHF=X' };
const TIMEFRAMES = {
  '5m':  { sec: 300,   td: '5min',  yi: '5m',  range: '5d' },
  '15m': { sec: 900,   td: '15min', yi: '15m', range: '1mo' },
  '1h':  { sec: 3600,  td: '1h',    yi: '1h',  range: '3mo' },
  '4h':  { sec: 14400, td: '4h',    yi: '1h',  range: '1y' },
  '1d':  { sec: 86400, td: '1day',  yi: '1d',  range: '2y' }
};
const cache = new Map();

async function twelveData(pair, tf) {
  const { data } = await axios.get('https://api.twelvedata.com/time_series', {
    timeout: 10000,
    params: { symbol: pair, interval: TIMEFRAMES[tf].td, outputsize: 500, timezone: 'UTC', apikey: process.env.TWELVE_DATA_API_KEY }
  });
  if (data.status === 'error' || !data.values) throw new Error(data.message || 'No data');
  return data.values.reverse().map(v => ({
    time: Date.parse(v.datetime.length === 10 ? v.datetime : v.datetime.replace(' ', 'T') + 'Z') / 1000,
    open: +v.open, high: +v.high, low: +v.low, close: +v.close, volume: +(v.volume || 0)
  }));
}

async function yahoo(pair, tf) {
  const t = TIMEFRAMES[tf];
  const { data } = await axios.get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(PAIRS[pair])}`, {
    timeout: 10000, params: { interval: t.yi, range: t.range }, headers: { 'User-Agent': 'Mozilla/5.0' }
  });
  const r = data.chart.result[0], q = r.indicators.quote[0], out = [];
  r.timestamp.forEach((ts, i) => {
    if ([q.open[i], q.high[i], q.low[i], q.close[i]].some(x => x == null)) return;
    const time = tf === '1d' ? ts : Math.floor(ts / t.sec) * t.sec;
    const last = out[out.length - 1];
    if (last && last.time === time) {
      last.high = Math.max(last.high, q.high[i]);
      last.low = Math.min(last.low, q.low[i]);
      last.close = q.close[i];
      last.volume += q.volume[i] || 0;
    } else out.push({ time, open: q.open[i], high: q.high[i], low: q.low[i], close: q.close[i], volume: q.volume[i] || 0 });
  });
  return out;
}

async function getCandles(pair, tf) {
  const key = pair + tf, hit = cache.get(key);
  if (hit && Date.now() - hit.at < 60000) return hit.value;
  let candles, source;
  if (process.env.TWELVE_DATA_API_KEY) {
    try { candles = await twelveData(pair, tf); source = 'Twelve Data'; }
    catch (e) { console.warn('Twelve Data failed, using fallback:', e.message); }
  }
  if (!candles) {
    candles = await yahoo(pair, tf);
    source = pair === 'XAU/USD' ? 'Yahoo Finance (GC=F gold futures)' : 'Yahoo Finance';
  }
  const value = { candles, source };
  cache.set(key, { at: Date.now(), value });
  return value;
}

module.exports = { getCandles, PAIRS, TIMEFRAMES };
