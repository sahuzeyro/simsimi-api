# SimSimi API — Developer Audit Report

**তারিখ:** 2026-12-24
**ভূমিকা:** একজন API developer হিসেবে পুরো কোড (Express server, সব route handler, frontend) পরীক্ষা করা হয়েছে এবং চলমান server-এ কিছু endpoint সরাসরি probe করে যাচাই করা হয়েছে।
**Scope:** `index.js`, `config.js`, `lib/*.js`, `public/index.html`, `package.json`, dataset (`lib/assets/simsimi.json`), SQLite DB, backup system।

> এই রিপোর্টে কোনো password লেখা হয়নি।

---

## সারসংক্ষেপ

**সামগ্রিক মূল্যায়ন: Feature-সমৃদ্ধ Beta — Production hardening এখনো বাকি।**

ফিচারের দিক থেকে API অনেক এগিয়ে (matching + variant normalize + index, context, unmatched log, Auto Learning with pending approval, admin panel, SQLite, backup, stats)। কিন্তু নিরাপত্তা, data integrity, error contract এবং data quality-তে বেশ কিছু গুরুতর সমস্যা আছে, যেগুলো public/production ব্যবহারের আগে ঠিক করা উচিত।

| দিক | অবস্থা | মন্তব্য |
|---|---|---|
| Feature richness | ভালো ★★★★☆ | Teach, AutoLearn+approval, admin data panel, backup download, stats |
| Security | দুর্বল ★★☆☆☆ | Public teach, XSS, CSP mismatch, GET mutation, brute-force সুরক্ষা নেই |
| Reliability | দুর্বল ★★☆☆☆ | Whole-file writes, race condition, কোনো test নেই |
| Performance | মাঝারি ★★☆☆☆ | Read index ভালো, কিন্তু write path ও প্রথম request ব্লক করে |
| API design | দুর্বল ★★☆☆☆ | HTTP status সবসময় 200, versioning/docs নেই |
| Data quality | খুব দুর্বল ★☆☆☆☆ | 507k-এর মধ্যে মাত্র ~24.5k unique প্রশ্ন, বাকি duplicate |
| Maintainability | দুর্বল ★★☆☆☆ | Test/lint/CI নেই, একই logic অনেক জায়গায় duplicate |

## ভালো দিক (যেগুলো ঠিক আছে)

- Helmet security header চালু আছে; SQLite-এ prepared statement ব্যবহার হয় (SQL injection থেকে নিরাপদ)।
- Admin login-এ HttpOnly cookie session + timing-safe password compare আছে।
- Matching-এ threshold + token coverage থাকায় ভুল উত্তর অনেক কমে এসেছে; token index দিয়ে খোঁজা দ্রুত।
- Auto Learning pending approval + PII/bad-word ছাঁকনি আছে; manual teach-এর bad-word তালিকা shared filter-এ তোলা হয়েছে।
- Backup zip + admin download, structured stats cache — এসব ভিত্তি ভালো।

---

## 🔴 Critical / High সমস্যা

### H-01. Frontend-এ XSS (Cross-Site Scripting) সম্ভাবনা
**কোথায়:** `public/index.html` — `addBubble()` এ user-এর message এবং bot-এর reply সরাসরি `innerHTML`-এ বসানো হয়, escape করা হয় না।
**প্রভাব:** কেউ HTML/JS (`<img onerror=...>`) পাঠালে সেটা browser-এ execute হতে পারে। Bot-এর উত্তরও dataset থেকে আসে — কেউ teach করে ক্ষতিকর answer ঢোকালে সেটা visitor-দের browser-এ চলবে (stored XSS)।
**ঠিক করার উপায়:** Message render-এ `textContent` ব্যবহার করা, অথবা HTML escape করা।

### H-02. Helmet CSP নিজের Frontend-এর সঙ্গেই মেলে না
**কোথায়:** `index.js`-এ default `helmet()`; live response header যাচাই করা হয়েছে: `script-src 'self'; script-src-attr 'none'; img-src 'self' data:`।
**প্রভাব:** একই `index.html`-এ inline `<script>` ব্লক, 32টা `onclick=` handler, `onchange=` — CSP অনুযায়ী এগুলো browser block করতে পারে। বাইরের imgur ছবিও `img-src 'self'`-এর কারণে block হতে পারে। অর্থাৎ security header-এর কারণে নিজের UI-ই আংশিক/পুরোপুরি ভাঙতে পারে (browser console-এ যাচাই জরুরি)।
**ঠিক করার উপায়:** JS আলাদা `.js` ফাইলে সরিয়ে `addEventListener` ব্যবহার করা এবং CSP-তে দরকারি external origin শুধু অনুমোদন করা।

### H-03. `/teach` সম্পূর্ণ খোলা — যে কেউ ডাটাবেসে বিষ ঢোকাতে পারে (Poisoning + DoS)
**কোথায়:** `lib/teach.js`-এ কোনো auth নেই, rate limit নেই, ask/ans-এর length limit নেই।
**প্রভাব:**
- যেকোনো মানুষ/সাইট bot-কে ভুল বা আপত্তিকর উত্তর শেখাতে পারে (শুধু ছোট bad-word তালিকা আছে, spelling বদলে bypass সহজ)।
- প্রতিটা teach-এ পুরো ~44MB JSON stringify + write হয় — বারবার teach ডাকলে CPU/IO দিয়ে server আটকে দেওয়া (DoS) সম্ভব।
**ঠিক করার উপায়:** Anonymous teach-কে rate-limit + pending moderation-এর ভেতর দিয়ে নেওয়া, অথবা teach-এও admin/auth; length limit; write queue.

### H-04. Legacy `/edit` ও `/delete` এখনো GET + session cookie — CSRF ঝুঁকি
**কোথায়:** `lib/edit.js`, `lib/delete.js` — GET request-এ modify করে। `checkAdmin` session cookie accept করে।
**প্রভাব:** Login করা অবস্থায় admin যদি কোনো ক্ষতিকর লিংকে click করে (top-level GET navigation-এ Lax cookie যায়), তাহলে delete হয়ে যেতে পারে। আবার `?adminKey=` query-তে দিলে password URL/log-এ থেকে যায়।
**ঠিক করার উপায়:** শুধু POST + CSRF token; query থেকে key নেওয়া বন্ধ করা। নতুন admin endpoint গুলোতে POST আছে — সেগুলোর সঙ্গে মিলিয়ে legacy দুটো বদলানো দরকার।

### H-05. Dataset-এ ভয়ংকর duplicate — বেশিরভাগ উত্তর আসলে unreachable
**প্রমাণ (সরাসরি হিসাব):**
- মোট entry: **507,046**; কিন্তু unique normalized প্রশ্ন মাত্র **~24,527** — বাকি **~476 হাজার entry duplicate**।
- সবচেয়ে বেশি duplicate প্রশ্নের entryপ্রায় **9,931টি** (`ki khobor` জাতীয়)।
- উদাহরণ: `ki koro`-এর entry আছে **9,787টি**, মোট উত্তর 10,705টি — কিন্তু exact match Map-এ শুধু **প্রথম entry** থাকে, যার উত্তর 54টি। বাকি ~10,651টি উত্তর কার্যত কখনো ব্যবহৃত হয় না।
**প্রভাব:** "মোট প্রশ্ন 507,046" সংখ্যাটা বিভ্রান্তিকর; similarity search-এ duplicate candidate-গুলো CPU খায়; teach শুধু প্রথম duplicate-এ append হয়।
**ঠিক করার উপায়:** Normalized ask অনুযায়ী merge করে ~24.5k প্রশ্নের dataset বানানো (আগের file backup রেখে), teach/admin সব merged entry-তেই কাজ করবে।

### H-06. পুরো 44MB JSON বারবার rewrite + race condition + atomic নয়
**কোথায়:** `lib/teach.js saveCacheToDisk()` (fire-and-forget), `edit/delete/adminData/autolearn approve` — সবাই `fs.writeJson(..., {spaces: 2})` দিয়ে পুরো `simsimi.json` (44MB) আবার লেখে।
**প্রভাব:**
- Comment-এ "Atomic Write" লেখা থাকলেও আসলে temp-file + rename কোথাও নেই (grep করে যাচাই করা) — মাঝপথে crash হলে JSON corrupt হতে পারে।
- একসঙ্গে দুটো write হলে একটি অন্যটির উপর overwrite করতে পারে (lost update)।
- SQLite থাকলেও প্রতি বদলেই 44MB JSON আবার লেখা হয় — DB-এর সুবিধা প্রায় নষ্ট।
- Teach-এর write background-এ যায়; সঙ্গে সঙ্গে restart দিলে সাম্প্রতিক teach হারাতে পারে।
**ঠিক করার উপায়:** SQLite-কে primary করা, JSON export পেছনে throttle করে; লেখার জন্য একটি serialized queue + temp file + atomic rename।

### H-07. Node version compatibility — অন্য hosting-এ server নাও চলতে পারে
**কোথায়:** `lib/db.js` স্থিরভাবে `node:sqlite` import করে; `package.json`-এ `engines` ফিল্ড নেই।
**প্রভাব:** এখানে Node v22-এ চলে (তবে প্রতি startup-এ *ExperimentalWarning*), কিন্তু Node 20-এর মতো production LTS-এ import-ই fail করে পুরো server বন্ধ হয়ে যাবে। ভবিষ্যৎ Node-এ experimental API বদলাতে পারে।
**ঠিক করার উপায়:** `engines: >=22` pin করা অথবা dynamic import + JSON fallback; দীর্ঘমেয়াদে স্থিতিশীল SQLite লাইব্রেরি বিবেচনা।

### H-08. Backup প্রতি startup-এ তৈরি হয়, rotation নেই — ডিস্ক ভরে যাবে
**কোথায়:** `backup.js` — server চালু হলেই immediate backup, তারপর প্রতি ৭ দিন।
**প্রভাব:** Hosting-এ server বারবার restart হলে প্রতিবার ~13MB zip জমতে থাকে, কোনো পুরোনো backup মোছার ব্যবস্থা নেই। Disk ভরে গেলে পুরো app বন্ধ হতে পারে। Zip-এ DB-ও থাকে; DB open থাকা অবস্থায় লেখার সময় backup নিলে অসম্পূর্ণ snapshot-এর ঝুঁকি।
**ঠিক করার উপায়:** Retention (শেষ Nটি রাখা), backup সম্পূর্ণ হওয়ার পর notify, restore নির্দেশনা পরীক্ষা করা।

### H-09. Unmatched log-এ ব্যক্তিগত তথ্য অনির্দিষ্টকাল থাকছে
**কোথায়:** `lib/sim.js` fallback-এ `recordUnmatched()` — যেকোনো প্রশ্ন হুবহু জমে, TTL নেই; backup zip-এও যায়।
**প্রভাব:** কেউ phone/address/password জাতীয় কিছু লিখলে তা `unmatched.json`-এ থেকে যাবে, backup download-এ বেরিয়ে যেতে পারে।
**ঠিক করার উপায়:** Log করার আগে PII scrub (digits/email মুছে দেওয়া), retention (যেমন ৩০ দিন), admin থেকে clear করার ব্যবস্থা।

---

## 🟠 Medium সমস্যা

### M-01. HTTP status code সবসময় 200
Live probe-এ দেখা: missing param-এ body-তে `code:411` কিন্তু HTTP **200**; unauthed admin-এ body `401`, HTTP **200**। Unknown route-এ আবার default HTML 404 — format-ই আলাদা।
**প্রভাব:** Client, monitoring, load-balancer, cache — কেউ বুঝতে পারে না request আসলে fail হয়েছে কিনা।
**ঠিক করার উপায়:** `res.status(code).json(...)` ব্যবহার; নতুন endpoint থেকে শুরু করে ধীরে ধীরে পুরোনোগুলো ঠিক করা (v1 দিয়ে)।

### M-02. API contract ও documentation দুর্বল
- কোনো versioning নেই (`/v1/`), OpenAPI/Swagger নেই।
- Frontend Info tab-এ মাত্র `/simsimi`, `/teach`, `/stats` আছে — `/unmatched`, `/pending/*`, `/admin/*` কোনোটাই documented নয়; `/baby`-এর `cmd` তালিকা কোথাও নেই।
- Response format জায়গাভেদে আলাদা (কোনোটায় `response`, কোনোটায় `message+code`); `author` field-এ 5 রকম নাম আছে (ULLASH, Mohammad Imran, CYBER ULLASH, Imran × ULLASH ইত্যাদি)।
- Stats-এ একই মান দুই নামে (`total_hits` ও `totalHits`) পাঠানো হয়।

### M-03. Emoji/symbol-only প্রশ্ন unreachable
Dataset-এ **6,151টি** symbol/emoji-only ask আছে (যেমন 😒 জাতীয়)। কিন্তু normalize emoji সরিয়ে ফেলে → message খালি হয়ে যায় → live probe-এ `code:411` ("No Parameter") এসেছে।
**ঠিক করার উপায়:** Letters/digits না থাকলে emoji-ভিত্তিক match-এর আলাদা পথ রাখা।

### M-04. Performance: ব্লকিং কাজ ও ভারী candidate
- প্রথম non-exact request-এ index build পুরো event loop ~1+ সেকেন্ড ব্লক করে (live-এ মাপা 1.3s)।
- সাধারণ শব্দ (`ki`, `tumi`, `acho`) postings-এ হাজার হাজার duplicate entry candidate হয়; প্রতিটায় similarity হিসাব CPU খায়।
- `/list` প্রতি call-এ 507k entry reduce করে; admin edit-এ duplicate check-এ সব entry normalize করে; teach-এ 44MB stringify।
**ঠিক করার উপায়:** Startup-এ index বানানো (request-এ নয়), token-এর rarity অনুযায়ী candidate সীমা, duplicate merge (H-05) — candidate সংখ্যাই অনেক কমে যাবে।

### M-05. Login brute-force সুরক্ষা নেই + cookie-তে Secure নেই
- ভুল password বারবার চেষ্টা করা আটকায় না (rate limit আগে বাদ দিতে বলেছিলে, তবু ঝুঁকি হিসেবে লিখলাম); password policy নেই (ছোট/সহজ password অনুমোদিত)।
- Session cookie-তে `Secure` flag নেই — HTTP-তেও cookie যাবে।
**ঠিক করার উপায়:** Login endpoint-এ throttle/lockout, লম্বা password-এর নির্দেশনা, production-এ Secure cookie।

### M-06. Public endpoint থেকে তথ্য ফাঁস
- `/stats`: route অনুযায়ী hits, CPU/RAM/storage, uptime — সবার জন্য খোলা।
- `/unmatched`: মানুষের প্রশ্নের তালিকা সবার জন্য খোলা (H-09-এর সঙ্গে মিলিয়ে)।
- `/baby?cmd=top-t/top-g`: teacher-দের নাম, UID, group member তালিকা auth ছাড়া পাওয়া যায়।
**ঠিক করার উপায়:** বিস্তারিত stats/admin তথ্য শুধু admin-এর জন্য; public-এর জন্য সীমিত summary।

### M-07. Auto Learning-এর ভুল positive (false positive)
- একই sender-এর ক্ষেত্রে প্রশ্নের সঙ্গে **মাত্র ১টা শব্দ মিললেই** পরের বার্তাকে উত্তর ধরা হয় — "amar nam ki?"-এর পর "amar phone valo" লিখলেও ভুল জোড়া pending হতে পারে।
- Explicit pattern-এর `mane/bolle` অংশটা সাধারণ বাক্যেও trigger করতে পারে।
Admin approval থাকায় মূল ডাটাবেস নষ্ট হয় না, কিন্তু pending queue ভুল জোড়ায় ভরে যাবে।
**ঠিক করার উপায়:** Stopword বাদে content-token overlap গোনা, confidence score দেখানো, একই sender-এর জন্য cue আবশ্যক করা।

### M-08. JSON বনাম SQLite নীরবে আলাদা হয়ে যেতে পারে
- DB file থাকলে সবসময় DB থেকেই load হয় — কেউ JSON edit করলে তা নীরবে উপেক্ষিত হবে, কোনো সতর্কতা নেই।
- Sync fail হলে শুধু console log; API response-এ success-ই দেখায়।
**ঠিক করার উপায়:** Startup-এ দুটোর version/count তুলনা করে সতর্কতা; health endpoint-এ sync অবস্থা।

### M-09. Scaling অসম্ভব (single-instance ছাড়া ভাঙবে)
Session, context, pending, unmatched, search cache — সব memory-তে। Instance বাড়ালে:
- Login session অন্য instance-এ থাকবে না; context হারাবে;
- দুই instance একই JSON/DB file লিখলে overwrite/race হবে।
**ঠিক করার উপায়:** স্বল্পমেয়াদে "single instance only" documented রাখা; দীর্ঘমেয়াদে shared DB/Redis।

### M-10. Graceful shutdown / health check / observability নেই
- SIGTERM-এ pending/unmatched-এর debounce করা লেখা আর teach-এর background write অসম্পূর্ণ থাকতে পারে।
- `/health` endpoint নেই (hosting probe-এর জন্য আলাদা দরকার)।
- Structured log/request-id নেই; admin-এর approve/edit/remove-এর audit log নেই (কে, কখন, কী বদলাল — শুধু pending-এ decidedAt থাকে)।

---

## 🟡 Low / Maintenance সমস্যা

### L-01. কোনো automated test নেই
`package.json`-এর test script এখনো dummy (`echo "Error: no test specified" && exit 1`)। Lint/CI নেই। ফল: matching, admin, pending — কোনো বদলেই regression ধরার ব্যবস্থা নেই।

### L-02. Dead ও ভারী ফাইল
- `lib/teach.jsd` — পুরোনো teach-এর আরেকটি কপি; ভুল ফাইল edit করার ঝুঁকি।
- `lib/assets/archive-*.tar.gz` (8.4MB + 265KB) — পুরোনো dataset-এর archive repo-তেই বসে আছে (repo bloat + পুরোনো data ছড়ানোর ঝুঁকি)।
- `node-fetch` dependency-র কোনো ব্যবহার নেই (0 reference) — অযথা attack surface ও install সময়।

### L-03. Input validation দুর্বল
- `/simsimi`-এ text-এর length সীমা নেই — বিশাল text normalize/similarity-তে CPU খাবে, unmatched key-ও বিশাল হবে।
- একই query param দুবার দিলে (`?text=a&text=b`) Express array দেয় — কোনো কোনো handler-এ (যেমন `/baby`-তে try/catch নেই) এতে error/hang হতে পারে।
- Teach-এ answer comma দিয়ে ভাঙা হয়: উত্তরেই comma থাকলে সেটা ভুলভাবে একাধিক উত্তর হয়ে যায়।

### L-04. ছোটখাটো কার্যকর বাগ
- `getCategory()`-এর keyword list-এ `Allahmdullah`, `Lucha`-এর মতো capital-case শব্দ আছে, কিন্তু text lowercase করে খোঁজা হয় — এগুলো কখনো match করবে না।
- Duplicate query token থাকলে token-coverage একটু ফুলে-ফেঁপে উঠতে পারে।
- `__proto__`-এর মতো বিশেষ senderID/key দিয়ে object-key store (teacherTrack/unmatched) অস্বাভাবিক আচরণ করতে পারে — Map ব্যবহার নিরাপদ হতো।

### L-05. Frontend accessibility ও বাহ্যিক নির্ভরতা
- Viewport-এ `user-scalable=no, maximum-scale=1.0` — pinch-zoom বন্ধ, accessibility-র জন্য খারাপ।
- Icon-only বাটনে `aria-label` নেই; input গুলোতে label নেই (placeholder-ই ভরসা); পেজের `lang="en"` হলেও বেশিরভাগ content বাংলা।
- Google Fonts লিংকে `Segoe UI` চাওয়া হয়েছে, কিন্তু ওই font Google Fonts-এ নেই — অযথা request।
- Chat history localStorage-এ থেকে যায় (50টি পর্যন্ত) — shared device-এ privacy ঝুঁকি; stats polling প্রতি 2 সেকেন্ডে চিরকাল চলে (hidden tab-এও)।

### L-06. Config ও deployment ধাঁধা
- `.env.example` আছে, কিন্তু app `.env` ফাইল পড়ে না (dotenv নেই, `--env-file` নেই) — নিজে `.env` বানিয়ে ভাববে set হয়েছে, আসলে হয়নি। Admin login 503 দেখাবে।
- README নেই — নতুন developer-এর জন্য setup/run/test-এর কোনো নির্দেশনা নেই।
- Dependencies পুরোনো major-এ (express 4, helmet 6, @types/node 18) — runtime Node 22-এর সঙ্গে অমিল।

---

## অগ্রাধিকার অনুযায়ী ঠিক করার রোডম্যাপ

### P0 — Public/production-এ যাওয়ার আগে
1. Frontend XSS ঠিক করা (H-01) + CSP ঠিক করা (H-02) — একসঙ্গে পরিকল্পনা করে।
2. `/teach` সুরক্ষা: auth অথবা pending moderation + rate limit + length limit (H-03)।
3. Legacy `/edit` `/delete` POST-এ নেওয়া, query-key বন্ধ করা (H-04)।
4. Dataset merge (~24.5k unique প্রশ্ন) (H-05) — performance-ও অনেক বাড়বে।
5. DB-primary write + atomic/serialized persistence (H-06)।
6. Node engines pin + strong `ADMIN_KEY` + Secure cookie (H-07, M-05)।

### P1 — এরপর
7. Admin/new endpoint থেকে সঠিক HTTP status + standard error format (M-01), `/v1` ও OpenAPI docs (M-02)।
8. Test suite + CI (L-01); `/health` endpoint ও graceful shutdown (M-10)।
9. Backup rotation + restore যাচাই (H-08)।
10. Unmatched PII scrub + retention (H-09); public stats/unmatched/baby সীমিত করা (M-06)।
11. Emoji-only প্রশ্নের match পথ (M-03); input validation ও length limit (L-03)।
12. AutoLearn confidence বাড়ানো (M-07); audit log (M-10)।

### P2 — পূর্ণতা
13. JS external file-এ সরিয়ে strict CSP + accessibility ঠিক করা (H-02, L-05)।
14. Dead file/dependency/archive পরিষ্কার (L-02); README ও deployment guide (L-06)।
15. Multi-instance সমর্থন (shared DB/Redis) (M-09)।

---

## পরীক্ষার পদ্ধতি (যেভাবে যাচাই করা হয়েছে)

- সব source file পড়া + grep-based static analysis (auth coverage, write pattern, innerHTML sink, dependency usage)।
- চলমান server-এ live probe: HTTP status code, response header (CSP/CORS), emoji query, missing-param আচরণ।
- Dataset-এ Python দিয়ে হিসাব: unique/duplicate প্রশ্ন, symbol-only ask, উত্তর সংখ্যা।
- কোনো ডাটা পরিবর্তন করা হয়নি; report ছাড়া অন্য কোনো ফাইল বদলানো হয়নি।
