require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const { getCandles, PAIRS, TIMEFRAMES } = require('./services/marketData');
const { analyze } = require('./services/signalEngine');

const app = express();
app.use(cors({ origin: process.env.CORS_ORIGIN || false }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/health', (req, res) => res.json({ ok: true }));

app.get('/api/analyze', async (req, res) => {
  const pair = String(req.query.pair || 'XAU/USD'), timeframe = String(req.query.timeframe || '1h');
  if (!Object.hasOwn(PAIRS, pair) || !Object.hasOwn(TIMEFRAMES, timeframe)) {
    return res.status(400).json({ error: 'Unsupported pair or timeframe' });
  }
  try {
    const { candles, source } = await getCandles(pair, timeframe);
    res.json({ ...analyze(candles, { pair, timeframe, seconds: TIMEFRAMES[timeframe].sec }), source });
  } catch (e) {
    console.error(pair, timeframe, e.message); // never send upstream details (or keys) to the client
    res.status(502).json({ error: 'Market data is unavailable. Try again in a minute.' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`);
});