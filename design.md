# URL Shortener: Design Document

## 1. Goal
Turn a long URL into a short one, and send anyone who opens the short link to the original page.

## 2. Architecture

```
User  -->  Node.js (Express)  -->  Redis (cache, rate limit counters)
                              -->  PostgreSQL (permanent storage)
```

## 3. APIs

### POST /shorten
Request:
```json
{ "url": "https://example.com/a/very/long/page" }
```
Response (`201 Created`):
```json
{ "shortUrl": "http://localhost:3000/b" }
```

### GET /:code
Redirects to the long URL with `302`.

### Status codes
| Code | Meaning |
|---|---|
| 201 | Short link created |
| 302 | Redirect to the long URL |
| 400 | Missing or invalid URL |
| 404 | Short code not found |
| 429 | Too many requests |

`302` is used instead of `301` because browsers can remember a `301` and skip the server.

## 4. Database

PostgreSQL, one table: `urls`

| Column | Type | Purpose |
|---|---|---|
| id | BIGSERIAL, primary key | Unique number for each link |
| short_code | VARCHAR(10), unique | Part after the slash |
| long_url | TEXT, not null | Original link |
| created_at | TIMESTAMP | When it was created |

The unique constraint creates an index on `short_code`, so lookups stay fast.

## 5. Short code method
The database `id` is converted to Base62 (`a-z`, `A-Z`, `0-9`). Example: 125 becomes `cb`.

- Every `id` is unique, so codes never clash.
- 6 characters give about 56 billion codes.
- Drawback: codes can be guessed in order.

## 6. Traffic and storage estimates
These are assumptions, not real usage: 1 million new links a day, 100 redirects per new link, 500 bytes per link, kept for 5 years.

| Item | Calculation | Result |
|---|---|---|
| Writes per second | 1,000,000 / 86,400 | about 12 |
| Reads per second | 12 x 100 | about 1,200 (peak about 2,300) |
| Storage per day | 1,000,000 x 500 bytes | 500 MB |
| Storage for 5 years | 500 MB x 365 x 5 | about 0.9 TB |
| Links in 5 years | 1,000,000 x 365 x 5 | about 1.8 billion |
| Cache size (upper bound) | 20% x 100 million x 500 bytes | about 10 GB |

Reads are about 100 times more than writes, so redirects are cached.

## 7. Caching
- Check Redis first. On a hit, redirect.
- On a miss, read PostgreSQL, save the link in Redis, then redirect.
- Each entry expires after 24 hours.
- When Redis is full (100 MB here), the least recently used entries are removed.
- If Redis is down, the app reads from PostgreSQL.

## 8. Rate limiting
- Fixed window: 10 `POST /shorten` requests per minute for each IP address.
- The count is kept in Redis.
- If Redis is down, requests are allowed so the app keeps working.
- Redirects are not limited.

## 9. Limitations and future work
| Limitation | Possible improvement |
|---|---|
| Codes can be guessed | Scramble the id or use random codes with a duplicate check |
| Fixed window allows bursts at the window edge | Sliding window or token bucket |
| One app server and one database | Load balancer, more app servers, database replicas |
| No click counts | Add analytics |
| Address is fixed to localhost | Read the domain from a setting |
