# URL Shortener

A URL shortener with Redis caching and rate limiting. See [design.md](design.md) for the design and estimates.

**Built with:** Node.js, Express, PostgreSQL, Redis, Docker.

## Features
- Create short links using Base62 codes
- Redirect short links to the original page
- Cache links in Redis, with fallback to PostgreSQL
- Limit link creation to 10 per minute per IP address

## How to run
You need Node.js and Docker Desktop.

```bash
git clone https://github.com/ananyasingla529-bit/url-shortener.git
cd url-shortener
npm install
docker compose up -d
node server.js
```

## Try it (PowerShell)

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:3000/shorten -ContentType "application/json" -Body '{"url":"https://www.google.com"}'
```

Open the returned `shortUrl` in a browser.

## Load test results

Tool: autocannon. Each run lasted 20 seconds, requesting one short link, with the app and the test tool on the same Windows laptop and request logging off.

| Connections | Cache | Requests/sec (avg) | Average latency | 99% latency |
|---|---|---|---|---|
| 10 | Off | 4,149 | 1.92 ms | 5 ms |
| 10 | On | 6,705 | 1.13 ms | 3 ms |
| 50 | Off | 3,709 | 12.98 ms | 19 ms |
| 50 | On | 11,130 | 3.98 ms | 10 ms |
| 100 | Off | 3,783 | 25.92 ms | 37 ms |
| 100 | On | 15,561 | 5.93 ms | 10 ms |

With 100 connections, the cache gave about 4 times more requests per second.

Without the cache, throughput stayed near 3,700 to 4,100 requests per second, which suggests the database path was the bottleneck.

These figures come from a single run of each case on one laptop with one popular link. Real traffic would give different results.

To repeat a test:

```bash
npx autocannon -c 100 -d 20 http://127.0.0.1:3000/b
```

To run with the cache off (PowerShell):

```powershell
$env:USE_CACHE="off"; $env:SHOW_LOG="off"; node server.js
```
