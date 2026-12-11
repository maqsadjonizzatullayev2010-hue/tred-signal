const $ = id => document.getElementById(id);
const PAIRS = { 'XAU/USD': ['OANDA:XAUUSD', 2], 'EUR/USD': ['FX:EURUSD', 5], 'GBP/USD': ['FX:GBPUSD', 5], 'USD/JPY': ['FX:USDJPY', 3], 'USD/CHF': ['FX:USDCHF', 5] };
const TIMEFRAMES = { M5: ['5m', '5'], M15: ['15m', '15'], H1: ['1h', '60'], H4: ['4h', '240'], D1: ['1d', 'D'] };
let pair = 'XAU/USD', tf = 'H1', request = 0;

function chart() {
  $('chart').innerHTML = '<div id="tv" style="height:100%"></div>';
  if (!window.TradingView) { $('chart').textContent = 'TradingView chart could not load.'; return; }
  new TradingView.widget({
    container_id: 'tv', symbol: PAIRS[pair][0], interval: TIMEFRAMES[tf][1], autosize: true, theme: 'dark', timezone: 'Etc/UTC',
    studies: [{ id: 'MAExp@tv-basicstudies', inputs: { length: 50 } }, { id: 'MAExp@tv-basicstudies', inputs: { length: 200 } }, { id: 'RSI@tv-basicstudies' }]
  });
}

const row = (name, value, cls = '') => `<div class="row"><span>${name}</span><b class="${cls}">${value}</b></div>`;

function render(d) {
  const f = x => x.toFixed(PAIRS[d.pair][1]);
  const cls = d.signal.includes('BUY') ? 'buy' : d.signal.includes('SELL') ? 'sell' : '';
  const s = d.setup;
  $('panel').innerHTML = `<div class="badge ${cls}">${d.signal}</div>`
    + row('Live price', f(d.price)) + row('Trend', d.trend) + row('Confidence', d.confidence + '%')
    + (s ? row('Entry zone', `${f(s.entryZone[0])} to ${f(s.entryZone[1])}`) + row('Stop loss', f(s.stopLoss), 'sell')
      + row('Take profit 1', f(s.tp1), 'buy') + row('Take profit 2', f(s.tp2), 'buy') + row('Risk to reward', s.riskReward)
      : row('Entry', 'No trade, wait'))
    + d.resistance.map((x, i) => row('Resistance ' + (i + 1), f(x), 'sell')).join('')
    + d.support.map((x, i) => row('Support ' + (i + 1), f(x), 'buy')).join('')
    + row('EMA 50 / 200', `${f(d.indicators.ema50)} / ${f(d.indicators.ema200)}`)
    + row('RSI / ATR', `${d.indicators.rsi.toFixed(1)} / ${f(d.indicators.atr)}`)
    + `<p>${d.explanation}</p>`;
  $('status').textContent = `${d.source}, candle ${new Date(d.candleTime).toLocaleString()}`;
}

async function load() {
  const id = ++request;
  $('panel').classList.add('loading');
  $('status').textContent = 'Analyzing…';
  try {
    const res = await fetch('/api/analyze?' + new URLSearchParams({ pair, timeframe: TIMEFRAMES[tf][0] }));
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    if (id !== request) return;
    render(data);
  } catch (e) {
    if (id !== request) return;
    $('panel').innerHTML = ''; // never leave an old signal on screen
    $('status').textContent = e.message;
  }
  $('panel').classList.remove('loading');
}

function tabs(el, names, current, select) {
  names.forEach(name => {
    const b = document.createElement('button');
    b.textContent = name;
    b.className = name === current ? 'on' : '';
    b.onclick = () => {
      select(name);
      [...el.children].forEach(c => c.classList.toggle('on', c === b));
      $('panel').innerHTML = '';
      chart(); load();
    };
    el.append(b);
  });
}

tabs($('pairs'), Object.keys(PAIRS), pair, x => pair = x);
tabs($('timeframes'), Object.keys(TIMEFRAMES), tf, x => tf = x);
$('refresh').onclick = load;
setInterval(() => { if (!document.hidden) load(); }, 120000);
chart(); load();
