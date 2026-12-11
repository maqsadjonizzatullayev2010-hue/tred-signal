const { EMA, RSI, ATR } = require('technicalindicators');

function swings(candles, price, atr) {
  const w = candles.slice(-200), lows = [], highs = [];
  for (let i = 3; i < w.length - 3; i++) {
    const n = w.slice(i - 3, i + 4);
    if (w[i].low === Math.min(...n.map(c => c.low))) lows.push(w[i].low);
    if (w[i].high === Math.max(...n.map(c => c.high))) highs.push(w[i].high);
  }
  // Nearest first, merging levels closer than half an ATR
  const merge = list => list.reduce((a, x) => (!a.length || Math.abs(x - a[a.length - 1]) > atr / 2 ? [...a, x] : a), []).slice(0, 3);
  return {
    support: merge(lows.filter(x => x < price).sort((a, b) => b - a)),
    resistance: merge(highs.filter(x => x > price).sort((a, b) => a - b))
  };
}

function analyze(candles, { pair, timeframe, seconds }) {
  if (candles.length < 220) throw new Error('Not enough candle history');
  const done = candles.slice(0, -1); // indicators use closed candles only
  const close = done.map(c => c.close), high = done.map(c => c.high), low = done.map(c => c.low);
  const live = candles[candles.length - 1], price = live.close;
  const ema50 = EMA.calculate({ period: 50, values: close }).at(-1);
  const ema200 = EMA.calculate({ period: 200, values: close }).at(-1);
  const rsiList = RSI.calculate({ period: 14, values: close });
  const rsi = rsiList.at(-1), rsiPrev = rsiList.at(-4);
  const atr = ATR.calculate({ period: 14, high, low, close }).at(-1);
  const { support, resistance } = swings(done, price, atr);

  const trend = price > ema50 && ema50 > ema200 ? 'Bullish'
    : price < ema50 && ema50 < ema200 ? 'Bearish' : 'Consolidation / Pullback';

  let score = 0;
  const reasons = [];
  const add = (points, text) => { score += points; reasons.push({ points, text }); };
  add(ema50 > ema200 ? 2 : -2, `EMA 50 is ${ema50 > ema200 ? 'above' : 'below'} EMA 200`);
  add(price > ema50 ? 1 : -1, `price is ${price > ema50 ? 'above' : 'below'} EMA 50`);
  if (rsi > 55) add(1, `RSI is bullish at ${rsi.toFixed(0)}`);
  if (rsi < 45) add(-1, `RSI is bearish at ${rsi.toFixed(0)}`);
  if (rsi - rsiPrev > 5) add(1, `RSI is recovering from ${rsiPrev.toFixed(0)}`);
  if (rsiPrev - rsi > 5) add(-1, `RSI is falling from ${rsiPrev.toFixed(0)}`);
  const last = done.at(-1), recent = done.slice(-3);
  const bounced = support.length && Math.min(...recent.map(c => c.low)) - support[0] < atr / 2 && last.close > last.open;
  const rejected = resistance.length && resistance[0] - Math.max(...recent.map(c => c.high)) < atr / 2 && last.close < last.open;
  if (bounced) add(1, `price bounced off ${timeframe} support`);
  if (rejected) add(-1, `price was rejected at ${timeframe} resistance`);

  const age = Date.now() / 1000 - live.time;
  const stale = age > (seconds === 86400 ? 4 * 86400 : Math.max(seconds * 3, 1800));
  const dir = !stale && Math.abs(score) >= 3 ? Math.sign(score) : 0;
  const stretched = (dir > 0 && rsi > 70) || (dir < 0 && rsi < 30);
  let signal = 'WAIT / NEUTRAL', setup = null, warning = '';
  let confidence = Math.min(90, Math.round(Math.abs(score) / 6 * 100));

  if (dir) {
    signal = (Math.abs(score) >= 5 && !stretched ? 'STRONG ' : '') + (dir > 0 ? 'BUY' : 'SELL');
    const levels = dir > 0 ? support : resistance;
    const near = [levels[0], ema50].filter(x => x !== undefined && (price - x) * dir > 0 && Math.abs(price - x) < atr * 2);
    const anchor = near.length ? (dir > 0 ? Math.max(...near) : Math.min(...near)) : price - dir * atr * 0.25;
    const zone = [anchor - atr * 0.25, anchor + atr * 0.25];
    const edge = dir > 0 ? zone[0] : zone[1];
    const swing = levels.find(x => (edge - x) * dir >= 0) ?? edge;
    const stopLoss = swing - dir * atr * 1.5;
    const risk = Math.abs(anchor - stopLoss);
    setup = { entryZone: zone, entry: anchor, stopLoss, tp1: anchor + dir * risk * 1.5, tp2: anchor + dir * risk * 2.5, riskReward: '1:1.5 / 1:2.5' };
    const barrier = (dir > 0 ? resistance : support)[0];
    if (barrier !== undefined && Math.abs(barrier - anchor) < risk * 1.5) {
      confidence -= 10;
      warning = `A ${dir > 0 ? 'resistance' : 'support'} level sits before TP1.`;
    }
    if (stretched) { confidence -= 15; warning += ` RSI is ${dir > 0 ? 'overbought' : 'oversold'}.`; }
  }

  const aligned = reasons.filter(r => !dir || Math.sign(r.points) === dir).map(r => r.text);
  const explanation = stale
    ? 'The latest candle is old (market closed or feed delayed), so no setup is generated.'
    : dir
      ? `${aligned.join(', ')}. Wait for price to reach the entry zone and confirm. ${warning}`.trim()
      : `Indicators do not agree enough: ${aligned.join(', ')}. Wait for clearer alignment.`;

  return {
    pair, timeframe, price, signal, trend, stale,
    confidence: Math.max(0, confidence),
    indicators: { ema50, ema200, rsi, atr },
    support, resistance, setup,
    explanation: explanation.charAt(0).toUpperCase() + explanation.slice(1),
    candleTime: new Date(live.time * 1000).toISOString()
  };
}

module.exports = { analyze };
