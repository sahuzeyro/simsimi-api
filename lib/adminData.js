// lib/adminData.js — Admin Panel-এর ডেটা ব্যবস্থাপনা + Backup Download
// সব endpoint শুধু logged-in admin-এর জন্য (requireAdmin)।
// পরিবর্তন JSON + SQLite দুটোতেই sync হয় এবং bot-এর index invalidate হয়,
// তাই বট পরের request থেকেই আপডেটেড ডেটা ব্যবহার করে।

import fs from 'fs-extra';
import path from 'path';
import { fileURLToPath } from 'url';
import { dataCache, filePaths } from '../config.js';
import { syncUpsertEntry } from "./db.js";
import { scheduleAtomicJson } from "./persist.js";
import { invalidateMainExactMap } from "./autolearn.js";
import { requireAdmin, requireAdminMutation } from "./adminAuth.js";
import { recordTeach, invalidateRepliesCache } from "./stats.js";
import { canonicalMatchKey } from "./normalize.js";
import { paramValue } from "./params.js";
import { invalidateSearchIndex } from "./sim.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKUP_DIR = path.join(__dirname, "..", "backups");

const ASK_MAX_LEN = 300;
const ANS_MAX_LEN = 600;
const MAX_ANSWERS = 25;

const getParam = paramValue;

function parseAnswers(input) {
  if (Array.isArray(input)) {
    return input.map((a) => String(a).trim()).filter(Boolean);
  }
  if (typeof input === "string") {
    const parts = input.includes("\n") ? input.split(/\r?\n/) : input.split(",");
    return parts.map((a) => a.trim()).filter(Boolean);
  }
  return [];
}

function validateAskAns(askRaw, answers, { allowEmptyAnswers = false } = {}) {
  const ask = String(askRaw || "").trim();
  if (!ask || !canonicalMatchKey(ask)) throw httpError(400, "ask is required");
  if (ask.length > ASK_MAX_LEN) throw httpError(400, "ask is too long");
  if (!allowEmptyAnswers && answers.length === 0) throw httpError(400, "at least one answer is required");
  if (answers.length > MAX_ANSWERS) throw httpError(400, "too many answers");
  for (const ans of answers) {
    if (!ans || ans.length > ANS_MAX_LEN) throw httpError(400, "an answer is empty or too long");
  }
  return { ask, answers };
}

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function findEntry(data, askExact) {
  const exact = data.find((e) => e.ask === askExact);
  if (exact) return exact;
  const lower = String(askExact).toLowerCase();
  const byLower = data.find((e) => String(e.ask).toLowerCase() === lower);
  if (byLower) return byLower;
  const key = canonicalMatchKey(askExact);
  return key ? data.find((e) => canonicalMatchKey(e.ask || "") === key) || null : null;
}

async function persistData(oldAsk, beforeAns, newAsk, newAns) {
  // 🗄️ SQLite-তে আগে sync (মূল ডাটাবেস), JSON export পেছনে atomic ভাবে
  try {
    syncUpsertEntry(oldAsk, beforeAns, newAsk, newAns);
  } catch (dbErr) {
    console.error("⚠️ SQLite sync failed in admin data:", dbErr.message);
  }
  scheduleAtomicJson(filePaths.dataFile, dataCache.simsimi);
  invalidateSearchIndex();
  invalidateMainExactMap();
  invalidateRepliesCache();
}

// ---------- Data: দেখা (list/search/pagination) ----------

export function listAdminDataHandler(req, res) {
  if (!requireAdmin(req, res)) return;
  const data = dataCache.simsimi || [];
  const page = Math.max(1, parseInt(getParam(req, "page"), 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(getParam(req, "limit"), 10) || 20));
  const q = String(getParam(req, "q") || "").trim().toLowerCase();

  let filtered = data;
  if (q) {
    filtered = data.filter((e) => String(e.ask).toLowerCase().includes(q));
  }
  const total = filtered.length;
  const pages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, pages);
  const items = filtered
    .slice((safePage - 1) * limit, safePage * limit)
    .map((e) => ({ ask: e.ask, ans: [...(e.ans || [])] }));

  return res.jsonp({ code: 200, total, page: safePage, pages, limit, items, author: "ULLASH" });
}

// ---------- Data: নতুন যোগ করা ----------

export async function addAdminDataHandler(req, res) {
  if (!requireAdminMutation(req, res)) return;
  try {
    const data = dataCache.simsimi;
    const { ask, answers } = validateAskAns(getParam(req, "ask"), parseAnswers(getParam(req, "ans") ?? getParam(req, "answers")));

    const existing = findEntry(data, ask);
    let added = 0;
    let item;
    let beforeAns = null;
    let beforeAsk = ask;

    if (existing) {
      beforeAsk = existing.ask;
      beforeAns = [...existing.ans];
      for (const ans of answers) {
        if (!existing.ans.includes(ans)) {
          existing.ans.push(ans);
          added += 1;
        }
      }
      item = existing;
    } else {
      item = { ask, ans: [...answers] };
      data.push(item);
      added = answers.length;
    }

    await persistData(beforeAsk, beforeAns, item.ask, item.ans);
    if (added > 0) recordTeach();

    return res.jsonp({
      code: 200,
      message: existing ? "✅ Answers added to existing question" : "✅ New question-answer added",
      created: !existing,
      added,
      item: { ask: item.ask, ans: [...item.ans] },
      author: "ULLASH"
    });
  } catch (err) {
    return res.jsonp({ code: err.status || 500, message: err.message || "Internal Server Error", author: "ULLASH" });
  }
}

// ---------- Data: Edit (প্রশ্ন ও উত্তর বদল; উত্তর খালি দিলে entry মুছে যাবে) ----------

export async function updateAdminDataHandler(req, res) {
  if (!requireAdminMutation(req, res)) return;
  try {
    const data = dataCache.simsimi;
    const originalAsk = getParam(req, "originalAsk") ?? getParam(req, "from");
    if (!originalAsk) throw httpError(400, "originalAsk is required");
    const ansInput = getParam(req, "ans") ?? getParam(req, "answers");
    if (ansInput === undefined) throw httpError(400, "ans is required");
    const answers = parseAnswers(ansInput);
    const { ask: newAsk } = validateAskAns(getParam(req, "ask"), answers, { allowEmptyAnswers: true });

    const item = findEntry(data, originalAsk);
    if (!item) throw httpError(404, "Question not found");

    // অন্য কোনো entry-র সঙ্গে একই প্রশ্ন (canonical) বানানো যাবে না
    const newKey = canonicalMatchKey(newAsk);
    const duplicate = data.find((e) => e !== item && canonicalMatchKey(e.ask || "") === newKey);
    if (duplicate) throw httpError(409, "Another entry with the same question already exists");

    const beforeAsk = item.ask;
    const beforeAns = [...item.ans];

    if (answers.length === 0) {
      data.splice(data.indexOf(item), 1);
      await persistData(beforeAsk, beforeAns, null, null);
      return res.jsonp({ code: 200, message: "✅ Entry removed (answers were empty)", removed: true, author: "ULLASH" });
    }

    item.ask = newAsk;
    item.ans = answers;
    await persistData(beforeAsk, beforeAns, newAsk, answers);

    return res.jsonp({
      code: 200,
      message: "✅ Data updated",
      item: { ask: item.ask, ans: [...item.ans] },
      author: "ULLASH"
    });
  } catch (err) {
    return res.jsonp({ code: err.status || 500, message: err.message || "Internal Server Error", author: "ULLASH" });
  }
}

// ---------- Data: Remove (পুরো entry মুছে ফেলা) ----------

export async function removeAdminDataHandler(req, res) {
  if (!requireAdminMutation(req, res)) return;
  try {
    const data = dataCache.simsimi;
    const ask = getParam(req, "ask") ?? getParam(req, "originalAsk");
    if (!ask) throw httpError(400, "ask is required");

    const item = findEntry(data, String(ask));
    if (!item) throw httpError(404, "Question not found");

    const beforeAsk = item.ask;
    const beforeAns = [...item.ans];
    data.splice(data.indexOf(item), 1);
    await persistData(beforeAsk, beforeAns, null, null);

    return res.jsonp({ code: 200, message: "✅ Entry removed", removed: true, ask: beforeAsk, author: "ULLASH" });
  } catch (err) {
    return res.jsonp({ code: err.status || 500, message: err.message || "Internal Server Error", author: "ULLASH" });
  }
}

// ---------- Backup: সর্বশেষ automatic zip-এর তথ্য ও download ----------

function getLatestBackup() {
  try {
    if (!fs.existsSync(BACKUP_DIR)) return null;
    const files = fs.readdirSync(BACKUP_DIR).filter((f) => f.toLowerCase().endsWith(".zip"));
    if (!files.length) return null;
    let latest = null;
    for (const name of files) {
      const filePath = path.join(BACKUP_DIR, name);
      try {
        const stat = fs.statSync(filePath);
        if (!latest || stat.mtimeMs > latest.mtimeMs) {
          latest = { filePath, name, size: stat.size, mtimeMs: stat.mtimeMs, modifiedAt: stat.mtime.toISOString() };
        }
      } catch {
        // ফাইল পড়া না গেলে skip
      }
    }
    return latest;
  } catch {
    return null;
  }
}

export function backupInfoHandler(req, res) {
  if (!requireAdmin(req, res)) return;
  const latest = getLatestBackup();
  return res.jsonp({
    code: 200,
    exists: !!latest,
    filename: latest?.name || null,
    size: latest?.size || 0,
    modifiedAt: latest?.modifiedAt || null,
    author: "ULLASH"
  });
}

export function backupDownloadHandler(req, res) {
  if (!requireAdmin(req, res)) return;
  const latest = getLatestBackup();
  if (!latest) {
    return res.jsonp({ code: 404, message: "No automatic backup zip found yet", author: "ULLASH" });
  }
  return res.download(latest.filePath, latest.name);
}
