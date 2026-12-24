// index.js — Express server (public API open/unlimited; admin endpoints protected)
import express from "express";
import cors from "cors";
import helmet from "helmet";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { startBackupScheduler } from './backup.js';

// ✅ Routes
import _sim from "./lib/sim.js";
import _teach from "./lib/teach.js";
import _list from "./lib/list.js";
import _edit from "./lib/edit.js";
import _delete from "./lib/delete.js";
import _baby from "./lib/baby.js";

// 🔑 config.js থেকে ক্যাশ লোডিং এবং ডেটা ইমপোর্ট
import { dataCache, loadCache } from './config.js';
import { recordHit, getStats } from "./lib/stats.js";
import { flushUnmatchedNow, getTopUnmatched } from "./lib/unmatched.js";
import { listPendingHandler, editPendingHandler, approvePendingHandler, rejectPendingHandler, persistPendingNow } from "./lib/autolearn.js";
import { adminLoginHandler, adminLogoutHandler, adminSessionHandler } from "./lib/adminAuth.js";
import { listAdminDataHandler, addAdminDataHandler, updateAdminDataHandler, removeAdminDataHandler, backupInfoHandler, backupDownloadHandler } from "./lib/adminData.js";
import { flushScheduledWrites } from "./lib/persist.js";
import { firstParam } from "./lib/params.js";
import { closeDb } from "./lib/db.js";

const app = express();

// ✅ ES module fix for __dirname
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 📌 .env ফাইল থাকলে load করা (hosting env থাকলে সেগুলোই থাকবে)
try {
  const envFile = path.join(__dirname, ".env");
  if (fs.existsSync(envFile) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envFile);
  }
} catch (err) {
  console.error("⚠️ Could not load .env file:", err.message);
}

const port = Math.min(65535, Math.max(1, parseInt(process.env.PORT, 10) || 30366));

// 📌 Security headers — inline script/style UI-এর জন্য অনুমোদিত, বাইরের media/images সীমিত
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      scriptSrcAttr: ["'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://cdnjs.cloudflare.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "https://cdnjs.cloudflare.com", "data:"],
      imgSrc: ["'self'", "data:", "blob:", "https:"],
      mediaSrc: ["'self'", "https:"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"]
    }
  }
}));
app.use(express.json({ limit: "100kb" }));
app.use(cors({ methods: ["GET", "POST", "OPTIONS"] }));

// NOTE: পুরোনো API client-দের জন্য known route গুলো আগের মতোই HTTP 200-এ
// body {code: ...} পাঠায় — status code দিয়ে আলাদা করে break করা হয় না।

// ✅ Serve static files from public/
app.use(express.static(path.join(__dirname, "public")));

// 📊 API hit counting (আসল হিসাবের জন্য)
app.use((req, res, next) => {
    recordHit(req);
    next();
});

// 🧭 Admin Dashboard page (আলাদা URL; data/backup API গুলো আগের মতোই admin-auth protected)
app.get("/admin", (req, res) => res.sendFile(path.join(__dirname, "public", "admin.html")));

// ❤️ Health check
app.get("/health", (req, res) => res.jsonp({
    code: 200,
    status: "ok",
    uptime_seconds: Math.floor(process.uptime()),
    questions: dataCache.simsimi?.length || 0,
    author: "CYBER ULLASH"
}));

// 📌 Public API routes — সবার জন্য খোলা/unlimited (কোনো key/rate-limit নেই)
app.get("/simsimi", _sim);
app.get("/teach", _teach);
app.get("/list", _list);
app.get("/baby", _baby);

// 🔐 Legacy admin edit/delete — পুরোনো GET ব্যবহার + নতুন POST দুটোই চলে (admin auth সহ)
app.get("/edit", _edit);
app.post("/edit", _edit);
app.get("/delete", _delete);
app.post("/delete", _delete);

// 🆕 আসল হিসাব ও উত্তর না থাকা প্রশ্নের তালিকা
app.get("/stats", (req, res) => res.jsonp(getStats()));
app.get("/unmatched", (req, res) => {
    const limit = Math.min(200, Math.max(1, parseInt(firstParam(req.query.limit), 10) || 50));
    const items = getTopUnmatched(limit);
    return res.jsonp({
        code: 200,
        total: items.length,
        items,
        author: "CYBER ULLASH"
    });
});

// ⏳ Auto Learning — Pending Teach (Admin approve/reject)
app.get("/pending", listPendingHandler);
app.post("/pending/edit", editPendingHandler);
app.post("/pending/approve", approvePendingHandler);
app.post("/pending/reject", rejectPendingHandler);

// 🔐 Admin Panel — Login/Logout/Session, Data Management, Backup Download (শুধু logged-in admin)
app.post("/admin/login", adminLoginHandler);
app.post("/admin/logout", adminLogoutHandler);
app.get("/admin/session", adminSessionHandler);
app.get("/admin/data", listAdminDataHandler);
app.post("/admin/data", addAdminDataHandler);
app.post("/admin/data/update", updateAdminDataHandler);
app.post("/admin/data/remove", removeAdminDataHandler);
app.get("/admin/backup", backupInfoHandler);
app.get("/admin/backup/download", backupDownloadHandler);

// ❌ Unknown route — JSON 404
app.use((req, res) => {
  return res.status(404).jsonp({
    code: 404,
    message: "Not Found",
    path: req.path,
    author: "CYBER ULLASH"
  });
});

// ❌ Global Error Handler
app.use((error, req, res, next) => {
  res.status(error.status || 500).json({
    code: error.status || 500,
    message: error.message || "Internal Server Error"
  });
});

let server = null;
let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n🛑 ${signal} received, shutting down gracefully...`);

  const forceExit = setTimeout(() => {
    console.error("⚠️ Graceful shutdown timed out, forcing exit.");
    process.exit(1);
  }, 10000);
  forceExit.unref();

  try {
    if (server) {
      await new Promise((resolve) => server.close(() => resolve()));
    }
    await Promise.allSettled([
      flushScheduledWrites(),
      flushUnmatchedNow(),
      persistPendingNow()
    ]);
    closeDb();
    console.log("✅ Shutdown complete.");
    process.exit(0);
  } catch (err) {
    console.error("❌ Error during shutdown:", err);
    process.exit(1);
  }
}

process.once("SIGTERM", () => shutdown("SIGTERM"));
process.once("SIGINT", () => shutdown("SIGINT"));

// 🚀 Start Server: ডেটা লোড করার পর সার্ভার শুরু হবে
loadCache().then(isLoaded => {
    if (!isLoaded) {
        console.error("❌ Aborting server start due to data load failure.");
        return;
    }
    console.log("✅ SimSimi data loaded into memory cache.");

    // ✅ ক্যাশ লোড নিশ্চিত হওয়ার পর ব্যাকআপ শিডিউলার শুরু করা
    startBackupScheduler();

    server = app.listen(port, function () {
        console.log(`✅ Listening On Port ${port}\n» ===== ULLASH SIMSIMI API ===== «`);
    });
});
