# Update Plan — কোনটা করবো, কোনটা বাদ

## বাদ দেওয়া হয়েছে (করবো না)
- **6. Rate limiting** — বারবার request আটকানো ❌
- **8. Joke/Time/Weather command** ❌
- **9. Font parameter (`?font=`)** ❌ — font আগের মতোই Sans-Serif Bold hardcode থাকবে

## যেগুলো আপডেট করবো

### 1. উত্তর না থাকা প্রশ্ন লিখে রাখা (Unmatched Log) — `lib/unmatched.js` (নতুন)
- `/simsimi`-এ কোনো প্রশ্নের মিল না পেয়ে fallback হলে প্রশ্নটা `lib/assets/unmatched.json`-এ জমবে: কতবার জিজ্ঞেস হয়েছে (count), প্রথম/শেষ দেখা সময়।
- নতুন endpoint `GET /unmatched` — সবচেয়ে বেশি জিজ্ঞেস করা প্রশ্ন আগে দেখাবে।
- Teach tab-এ ছোট্ট একটা section: টপ unmatched প্রশ্ন দেখা যাবে, ক্লিক করলে teach box-এ প্রশ্নটা বসে যাবে।

### 2. Banglish বানানের ভিন্ন রূপ এক করা — `lib/sim.js`
- Normalize করার সময় token অনুযায়ী canonical রূপ: `bhalo/balo → valo`, `tmi → tumi`, `kmon → kemon`, `ame → ami`, `korco → korcho` ইত্যাদি।
- দুই পাশেই (প্রশ্ন + খাতার প্রশ্ন) একই নিয়ম চলবে, তাই পুরোনো data ছুঁতে হবে না। Teach করা আসল লেখাটাই সেভ থাকবে।

### 3. আগের কথা মনে রাখা (Context) — `lib/sim.js`
- `senderID` (না থাকলে `senderName`) অনুযায়ী শেষ প্রশ্ন ১০ মিনিট মনে থাকবে (memory-তে)।
- Follow-up শব্দ থাকলে (`o, se, tar, or, eta` ইত্যাদি) আগের প্রশ্নের মূল শব্দ বসিয়ে আবার মিল খোঁজা হবে।
  - উদাহরণ: আগে `contexttest nam ki` → পরে `tar nam ki` দিলে `contexttest nam ki`-এর উত্তর আসবে।
- হুবহু মিল আগে দেখা হবে, context দিয়ে খোঁজা তার পরে — ভুল উত্তর আসার ঝুঁকি কম।

### 4. দ্রুত খোঁজা (Index / সূচিপত্র) — `lib/sim.js`
- Startup-এ একবার: normalized প্রশ্ন, তার token, আর token → entry তালিকা (inverted index) বানিয়ে রাখা।
- Exact match এখন Map থেকে O(1)-এ; similarity শুধু একই token শেয়ার করে এমন entry-গুলোতে যাচাই হবে, ৫ লাখ পুরোটা scan নয়।
- Teach/edit/delete-এর পর index auto-update হবে (append হলে শুধু নতুনটা যোগ, বদলালে rebuild)।

### 5. Delete/Edit-এ তালা (Admin Key) — `lib/adminAuth.js` (নতুন)
- `.env`-এ `ADMIN_KEY` সেট করা থাকলে `/edit` ও `/delete`-এ password লাগবে: `?adminKey=...` অথবা header `x-admin-key`।
- Key না মিললে `403`। Key set না করা থাকলে আগের মতোই চলবে (backward compatible), কিন্তু `.env.example`-এ সেট করার নির্দেশনা থাকবে।

### 7. SQLite smart database — `lib/db.js` (নতুন)
- Node v22-এর built-in `node:sqlite` ব্যবহার — নতুন package install লাগবে না।
- `lib/assets/simsimi.db`, table: `entries(id, ask, ask_lower, ans_json)`।
- প্রথম startup-এ `simsimi.json` (507,046 entry) থেকে DB তৈরি হবে; এরপর startup-এ DB থাকলেই DB থেকে load। **পুরোনো JSON ফাইল মুছবো না** — backup/source হিসেবে থেকে যাবে, backup zip-এও যাবে।
- Teach/Edit/Delete-এর সময় JSON-এর পাশাপাশি DB-ও sync হবে (insert/update/delete), যাতে দুটো সবসময় এক থাকে।

### 10. আসল হিসাব (/stats) — `lib/stats.js` (নতুন) + `index.js`
- `GET /stats`: আসল total hits (route অনুযায়ী), teach count (server চলাকালীন), মোট প্রশ্ন/উত্তর, CPU/RAM % (`os` থেকে), storage %, uptime (HH:MM:SS)।
- Frontend ইতিমধ্যে এই endpoint call করে — এখন আর fake/demo data দেখাবে না।

## ফাইল অনুযায়ী কাজ
| ফাইল | কাজ |
|---|---|
| `lib/sim.js` | 1, 2, 3, 4 — variant, index, context, unmatched |
| `lib/unmatched.js` 🆕 | 1 — log জমা + disk-এ লেখা |
| `lib/db.js` 🆕 | 7 — SQLite load/migrate/sync |
| `lib/adminAuth.js` 🆕 | 5 — key যাচাই |
| `lib/stats.js` 🆕 | 10 — hit counter + stats হিসাব |
| `config.js` | DB থেকে load, unmatched load, নতুন path |
| `lib/teach.js` | DB sync + stats teach count |
| `lib/edit.js` / `lib/delete.js` | Admin key + DB sync |
| `index.js` | `/stats`, `/unmatched` route, hit counting middleware |
| `public/index.html` | Teach tab-এ unmatched section (ছোট্ট অংশ) |
| `backup.js` | backup-এ `simsimi.db` যোগ |
| `.env.example` 🆕 | `ADMIN_KEY=` নির্দেশনা |
| `.gitignore` 🆕 | `*.db`, `backups/`, `node_modules/` |

## টেস্ট পরিকল্পনা
1. Exact: `ki koro` → আগের মতোই সঠিক উত্তর (Sans-Serif Bold-এ)
2. Variant: `bhalo acho` / `kemon achi` → `valo acho` / `kemon acho`-এর উত্তর
3. Context: নতুন প্রশ্ন teach করে `tar nam ki` follow-up → taught উত্তর; sender ছাড়া দিলে না
4. Speed: বারবার non-exact query দিয়ে সময় মাপা, index build-এর পর দ্রুত আসা উচিত
5. Admin: key ছাড়া `/delete` → 403, key দিয়ে → 200 (test entry দিয়ে)
6. SQLite: teach → DB-তে row আছে কিনা, server restart-এর পরও entry থাকে কিনা
7. Stats: `/stats` real সংখ্যা, teach-এর পর teach count বাড়া
8. Unmatched: অজানা প্রশ্ন → fallback, তারপর `/unmatched`-এ দেখা যাওয়া
9. শেষে test entry/ডেটা পরিষ্কার করে 507,046 entry-তে ফেরত, বাকি route (/list, /baby, /teach) আগের মতো

## নিরাপত্তা
- পুরোনো `simsimi.json` মুছবো না, DB তার কপি। DB সমস্যা হলে DB মুছে restart দিলেই আবার তৈরি হবে।
- Test-এর entry গুলো শেষে মুছে ফেলবো, data আগের 507,046-এই ফিরবে।

---

# Auto Learning with Admin Approval (নতুন পরিকল্পনা)

## নিয়ম
- চ্যাট থেকে প্রশ্ন–উত্তর জোড়া **সরাসরি মূল ডাটাবেসে যাবে না** — আগে `pendingTeach.json`-এ **Pending** অবস্থায় জমবে।
- Admin **Approve** করলেই মূল ডাটাবেসে teach হবে (JSON + SQLite sync)। Approve-এর আগে বট কোনো pending উত্তর ব্যবহার করবে না।
- Admin **Reject** করলে মূল ডাটাবেসে কিছুই যোগ হবে না। Reject করা জোড়া tombstone হিসেবে থাকবে, যাতে একই জোড়া বারবার pending-এ না আসে।

## কোন কথোপকথন থেকে জোড়া ধরবো (`lib/autolearn.js`)
1. **Conversation:** একজনের প্রশ্নে বট fallback দিলে, পরের বার্তাটা (অন্য sender হলে, অথবা একই sender হলে প্রশ্নের সঙ্গে শব্দ মিল/উত্তর-সূচক শব্দ থাকলে) সেই প্রশ্নের সম্ভাব্য উত্তর ধরা হবে।
2. **Explicit:** `shikho: প্রশ্ন -> উত্তর`, `প্রশ্ন er uttor উত্তর`, `প্রশ্ন mane উত্তর`, `প্রশ্ন = উত্তর` ধরনের লেখা।

## ছাঁকনি (যা pending-এও যাবে না)
- খারাপ শব্দ (teach-এর বিদ্যমান তালিকা, এখন shared `lib/contentFilter.js`-এ), spam link/promo, বারবার একই অক্ষরের spam।
- ব্যক্তিগত তথ্য: email, BD/international phone number, লম্বা digit string, password/secret/OTP/NID/passport জাতীয় keyword।
- একই জোড়া মূল ডাটাবেসে থাকলে, অথবা কাছাকাছি প্রশ্ন–উত্তর ইতিমধ্যে pending/rejected থাকলে নতুন করে বানাবে না — শুধু count বাড়বে।

## Admin Panel (ওয়েবসাইটে নতুন Admin tab)
- Admin key input (localStorage-এ save, `x-admin-key` header-এ পাঠানো হয়)। `ADMIN_KEY` সেট থাকলে সব pending endpoint-এ key লাগবে।
- Pending তালিকা: প্রশ্ন/উত্তর edit করা যাবে, **Approve** / **Reject** বাটন থাকবে।
- Endpoint: `GET /pending`, `POST /pending/edit`, `POST /pending/approve`, `POST /pending/reject`।

## অন্যান্য
- Website chat থেকে শেখা কাজ করতে frontend এখন `/simsimi`-এ একটি স্থায়ী `senderID` পাঠাবে।
- Manual Teach form, পুরোনো data, matching, context, unmatched, stats, SQLite — সব আগের মতোই থাকবে।
- Test: conversation → pending (বট ব্যবহার করে না) → edit → approve → বট উত্তর দেয়; reject → উত্তর দেয় না; duplicate আবার pending হয় না; phone/PII pending হয় না (skip); শেষে test data পরিষ্কার করে 507,046-এ ফেরত।

---

# Menu Login + Admin Data Management + Backup Download (নতুন পরিকল্পনা)

## প্রথম পেজ
- Chat page-এর design ও feature হুবহু আগের মতো। Nav থেকে আগের Admin tab সরানো হবে।
- Header-এ শুধু একটা **Menu (☰) বাটন** যোগ হবে। Menu থেকে **Admin Login** → সফল হলে **Admin Panel**-এ ঢোকা যাবে, Logout-ও করা যাবে।

## Admin authentication (`lib/adminAuth.js`)
- Server-এ `ADMIN_KEY` set থাকলে login-এ সঠিক password দিলে server session তৈরি হয় (HttpOnly cookie, 12 ঘণ্টা)।
- Data management, backup download এবং panel-এর pending কাজ শুধু logged-in admin-ই করতে পারবে (`requireAdmin`)। পুরোনো `/edit` `/delete` `/pending`-এর header/query key পদ্ধতিও session-এর পাশাপাশি চলবে।
- `ADMIN_KEY` set না থাকলে admin login/data/backup বন্ধ থাকবে (503) — hosting-এ key set করা আবশ্যক।

## Admin Panel
- **Data Management:** search + pagination দিয়ে বর্তমান data দেখা, নতুন Q&A **Add**, পুরোনো Q&A **Edit** (প্রশ্ন ও উত্তর — উত্তর এক লাইন প্রতি একটা), **Remove** (পুরো entry)। Save হলে JSON + SQLite sync হবে এবং bot-এর search index invalidate হয়ে সঙ্গে সঙ্গে নতুন data ব্যবহার হবে।
- **Pending Teach:** আগের মতোই edit/approve/reject।
- **Backup:** অটোমেটিক backup ফোল্ডার (`backups/`) থেকে সর্বশেষ zip-এর তথ্য দেখা ও **Download** বাটন।

## Endpoint (সব admin-only)
- `POST /admin/login`, `POST /admin/logout`, `GET /admin/session`
- `GET /admin/data?page&limit&q`, `POST /admin/data` (add), `POST /admin/data/update`, `POST /admin/data/remove`
- `GET /admin/backup` (সর্বশেষ backup-এর তথ্য), `GET /admin/backup/download`

## Test
Login ছাড়া data/backup → 401; ভুল key → 401; সঠিক key → cookie session; data add → বট সঙ্গে সঙ্গে উত্তর দেয়; ask rename edit → পুরোনো প্রশ্নে উত্তর নেই, নতুন প্রশ্নে আছে; remove → উত্তর নেই; pending approve/reject আগের মতো; backup download zip পাওয়া যায় (PK signature); logout-এর পর আবার 401। শেষে test data পরিষ্কার করে 507,046-এ ফেরত।

---

# Audit Fixes — Professional Hardening (Public API stays unlimited & free)

## নীতি
- Public API (`/simsimi`, `/teach`, `/baby`, `/list`, `/stats`, `/unmatched`) সবার জন্য খোলা ও unlimited থাকবে — কোনো API key বা rate-limit লাগানো হবে না।
- সুরক্ষা শুধু Admin management-এ (আগের মতোই password)। Teach public থাকবে, কিন্তু validation + দক্ষ persistence দিয়ে spam/DoS-এর প্রভাব কমানো হবে।

## Fix তালিকা
1. **Frontend XSS:** chat bubble `innerHTML`-এর বদলে `textContent` দিয়ে render। CSP helmet config-এ ঠিক করা (inline script/style চালু থাকবে, বাইরের ছবি/media অনুমোদিত) যাতে UI ব্রাউজারে ঠিকমতো চলে।
2. **Dataset merge:** `scripts/merge-dataset.js` — normalized একই প্রশ্নের entry গুলো merge (প্রথম ask রাখা, সব unique উত্তর এক entry-তে)। মূল ফাইল `.bak` রাখা হবে। এরপর DB rebuild। Bot exact match-এ সব উত্তর থেকে random দেবে।
3. **DB-primary persistence + atomic JSON export:** নতুন `lib/persist.js` — সব data বদল DB-তে sync, JSON write debounce + temp file + atomic rename দিয়ে serialized queue-তে। Teach/edit/delete/admin/approve সবাই একই পথ ব্যবহার করবে; 44MB ফাইল প্রতি বদলে আর লেখা হবে না (merge-এর পর JSON-ও ছোট)।
4. **HTTP status ঠিক করা:** wrapper দিয়ে body `code` অনুযায়ী আসল HTTP status; unknown API route-এ JSON 404; missing param 411→400।
5. **Emoji প্রশ্ন:** normalize-এর পর খালি হলেও raw emoji দিয়ে exact match করার পথ।
6. **Input validation:** text/ask/ans length limit, duplicate query param-এ array সামলানো, `/baby`-তে try/catch।
7. **Admin hardening:** login throttle (শুধু login endpoint), cookie-তে conditional Secure, legacy GET edit/delete-এ session-only auth বন্ধ (POST/key লাগবে), unmatched log-এ PII skip।
8. **Reliability:** `/health` endpoint, graceful shutdown (scheduled write flush + DB close), backup rotation (শেষ 7টি zip), `.env` ফাইল load করা, `engines >=22` + `.nvmrc`, unused `node-fetch` বাদ, dead `teach.jsd` বাদ, README, unit test (`npm test`)।
9. **AutoLearn confidence:** stopword বাদে content-token overlap; pending-এ confidence field।
10. **Frontend ছোট ঠিক:** viewport zoom block সরানো, hidden tab-এ stats polling বন্ধ, icon গুলোতে aria-label।

## Test
Unit test pass; live: health, HTTP codes (400/401/404), CSP header, emoji প্রশ্নের উত্তর, public unlimited (key ছাড়া বারবার `/simsimi` + `/teach`), merged count থেকে bot উত্তর, admin login/add/edit/remove, pending approve, backup download। শেষে test data পরিষ্কার।
