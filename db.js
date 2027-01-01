const { Pool } = require('pg');
const { createClient } = require('redis');

// PostgreSQL: a pool of reusable connections
const pool = new Pool({
  host: '127.0.0.1',
  port: 5432,
  user: 'shortener',
  password: 'shortener123',
  database: 'shortener',
});

pool.on('error', (err) => console.error('PostgreSQL error:', err.message));

// Redis: fail fast when it is down, so the app can use PostgreSQL instead
const redis = createClient({
  url: 'redis://127.0.0.1:6379',
  disableOfflineQueue: true,
});

redis.on('error', (err) => console.error('Redis error:', err.message));

const redisReady = redis.connect().catch((err) => {
  console.error('Redis connection failed:', err.message);
});

module.exports = { pool, redis, redisReady };
