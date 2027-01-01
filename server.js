const express = require('express');
const { pool, redis } = require('./db');

const app = express();
const PORT = 3000;
const ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

// Let the app read JSON sent in a request
app.use(express.json());

// Serve the web page from the "public" folder
app.use(express.static(require('path').join(__dirname, 'public')));

// Turn a number into a Base62 code, for example 125 -> "cb"
function toBase62(number) {
  let code = '';
  do {
    code = ALPHABET[number % 62] + code;
    number = Math.floor(number / 62);
  } while (number > 0);
  return code;
}

// Accept only http and https links
function isValidUrl(text) {
  if (typeof text !== 'string') return false;
  try {
    const url = new URL(text);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

const RATE_LIMIT = 10; // requests allowed
const WINDOW_SECONDS = 60; // in this much time

// Fixed window rate limit for each IP address
async function rateLimit(req, res, next) {
  const key = `rate:${req.ip}`;
  let count;

  try {
    // Add 1 to the count, and start the timer only if there isn't one
    [count] = await redis
      .multi()
      .incr(key)
      .expire(key, WINDOW_SECONDS, 'NX')
      .exec();
  } catch {
    return next(); // Redis is down, so allow the request
  }

  if (Number(count) > RATE_LIMIT) {
    res.set('Retry-After', String(WINDOW_SECONDS));
    return res.status(429).json({ error: 'Too many requests. Try again in a minute.' });
  }

  next();
}

// API 1: create a short link
app.post('/shorten', rateLimit, async (req, res) => {
  const longUrl = req.body?.url;

  if (!isValidUrl(longUrl)) {
    return res.status(400).json({ error: 'Please send a valid http or https URL' });
  }

  // 1. Save the long URL and get its id
  const result = await pool.query(
    'INSERT INTO urls (long_url) VALUES ($1) RETURNING id',
    [longUrl]
  );
  const id = Number(result.rows[0].id);

  // 2. Convert the id to a short code
  const code = toBase62(id);

  // 3. Save the code in the same row
  await pool.query('UPDATE urls SET short_code = $1 WHERE id = $2', [code, id]);

  res.status(201).json({ shortUrl: `http://localhost:${PORT}/${code}` });
});

const CACHE_SECONDS = 24 * 60 * 60; // TTL: 24 hours

// Switches for load testing
const USE_CACHE = process.env.USE_CACHE !== 'off';
const SHOW_LOG = process.env.SHOW_LOG !== 'off';

// Read from Redis. If Redis is down, behave like a cache miss.
async function getFromCache(code) {
  if (!USE_CACHE) return null;
  try {
    return await redis.get(`url:${code}`);
  } catch {
    return null;
  }
}

// Save in Redis. If Redis is down, skip it.
async function saveToCache(code, longUrl) {
  if (!USE_CACHE) return;
  try {
    await redis.set(`url:${code}`, longUrl, { EX: CACHE_SECONDS });
  } catch {
    // The link still works from PostgreSQL
  }
}

// API 2: open a short link
app.get('/:code', async (req, res) => {
  const { code } = req.params;

  // 1. Look in Redis first
  const cachedUrl = await getFromCache(code);
  if (cachedUrl) {
    if (SHOW_LOG) console.log(`HIT  ${code}`);
    return res.redirect(302, cachedUrl);
  }

  // 2. Not in Redis, so ask PostgreSQL
  if (SHOW_LOG) console.log(`MISS ${code}`);
  const result = await pool.query(
    'SELECT long_url FROM urls WHERE short_code = $1',
    [code]
  );

  if (result.rows.length === 0) {
    return res.status(404).json({ error: 'Short link not found' });
  }

  // 3. Keep a copy in Redis for next time
  const longUrl = result.rows[0].long_url;
  await saveToCache(code, longUrl);

  res.redirect(302, longUrl);
});

app.listen(PORT, (error) => {
  if (error) throw error;
  console.log(`Server running at http://localhost:${PORT} (cache ${USE_CACHE ? 'on' : 'off'})`);
});
