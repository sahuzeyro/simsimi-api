# Simsimi API

A Node 22 / Express chatbot API with a small web dashboard, SQLite-backed knowledge storage, optional admin approval for auto-learned Q&A, and scheduled backups.

## Public API policy

These endpoints are intentionally open and unlimited for anyone — no API key or rate limit is required:

- `GET /simsimi?text=...`
- `GET /teach?ask=...&ans=...`
- `GET /baby?cmd=...`
- `GET /list`
- `GET /stats`
- `GET /unmatched`
- `GET /health`

Security hardening is applied to admin management only.

## Backward compatibility

Existing clients keep working exactly as before:

- Default port remains `30366` (`PORT` env can override it).
- Old routes, methods, query parameters, and response fields are unchanged.
  Legacy `GET /edit` and `GET /delete` still work (POST also works), and
  legacy admin auth via session, `x-admin-key` header, or `?adminKey=` is accepted.
- Known API routes keep the legacy behaviour of HTTP 200 with a body `code`
  field (for example `411` for missing parameters), so existing bots that
  parse the JSON body are not broken by HTTP-status exceptions.
- JSONP (`?callback=...`) still works on the JSON endpoints.

New features (admin panel, pending approval, stats, health, unmatched) are
additions only and do not change the old public endpoints.

## Requirements

- Node.js 22 or newer
- npm

## Setup

```bash
npm install
cp .env.example .env
```

Set a strong `ADMIN_KEY` in `.env` or in your hosting provider's environment panel. If `ADMIN_KEY` is not set, admin login, data management, pending approval, and backup download stay disabled.

Optional environment variables:

```bash
PORT=30366
ADMIN_COOKIE_SECURE=true
BACKUP_KEEP=7
BACKUP_MIN_INTERVAL_HOURS=24
```

Run:

```bash
npm start
```

Open:

```text
http://localhost:30366/
```

## Admin access

- Open the dashboard menu (☰) and log in with the admin password.
- Data management, backup download, and pending approval require a logged-in admin session or an `x-admin-key` header for API clients. Legacy `?adminKey=` is also accepted for old clients.
- Browser admin mutations also send `X-Admin-Request: 1` for CSRF protection.
- Login attempts are throttled per IP; public endpoints are not rate limited.

## Data storage

- SQLite database: `lib/assets/simsimi.db`
- JSON export/backup: `lib/assets/simsimi.json`
- Pending auto-learned pairs: `lib/assets/pendingTeach.json`
- Unmatched questions: `lib/assets/unmatched.json`
- Automatic ZIP backups: `backups/` (latest 7 by default)

Writes sync to SQLite immediately and export JSON through debounced atomic writes.

## Dataset merge

The original large dataset contains many duplicate normalized questions. Merge them into one entry per canonical question while preserving unique answers:

```bash
npm run merge:dataset -- --dry-run
npm run merge:dataset
```

The first run saves the original file as `lib/assets/simsimi.json.bak`. After merging, rebuild SQLite by removing the old DB file and restarting the server, or by importing through `loadCache()` in a one-off Node process.

## Tests

```bash
npm test
```

## Main endpoints

```text
GET  /health
GET  /simsimi?text=Hello
GET  /teach?ask=Hello&ans=Hi%20there
GET  /list
GET  /stats
GET  /unmatched?limit=50
GET  /baby?cmd=top-t
GET  /baby?cmd=top-g

POST /admin/login
POST /admin/logout
GET  /admin/session
GET  /admin/data?page=1&limit=20&q=hello
POST /admin/data
POST /admin/data/update
POST /admin/data/remove
GET  /admin/backup
GET  /admin/backup/download

GET  /pending?status=pending
POST /pending/edit
POST /pending/approve
POST /pending/reject

GET|POST /edit?ask=...&old=...&new=...
GET|POST /delete?ask=...&ans=...
```
