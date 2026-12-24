// lib/autolearn.js — Auto Learning with Admin Approval
// চ্যাট থেকে সম্ভাব্য প্রশ্ন–উত্তর জোড়া শনাক্ত করে Pending-এ রাখে।
// Admin Approve করলেই মূল ডাটাবেসে teach হয়; তার আগে বট pending উত্তর ব্যবহার করে না।

import stringSimilarity from "string-similarity";
import { dataCache, filePaths } from "../config.js";
import { syncReplaceEntry } from "./db.js";
import { atomicWriteJson, scheduleAtomicJson } from "./persist.js";
import { recordTeach, invalidateRepliesCache } from "./stats.js";
import { isBadContent } from "./contentFilter.js";
import { canonicalMatchKey, normalizeText, tokenize } from "./normalize.js";
import { requireAdmin, requireAdminMutation } from "./adminAuth.js";
import { paramValue } from "./params.js";

const TURN_TTL_MS = 10 * 60 * 1000;
const MAX_TURNS = 1000;
const MAX_PENDING = 5000;
const ASK_MAX_LEN = 160;
const ANS_MAX_LEN = 250;

// কথোপকথনের শেষ turn (কে কী প্রশ্ন করল, বট জানত কিনা) — শেখার জন্য
const lastTurns = new Map();

const QUESTION_WORDS = new Set([
  "ki", "ke", "kemon", "kothay", "koy", "koi", "kobe", "kokhon", "keno", "kno",
  "kar", "kader", "kon", "what", "why", "when", "where", "who", "which", "how", "whose",
  "কী", "কে", "কেমন", "কোথায়", "কখন", "কেন", "কার", "কোন"
]);
const GREETING_WORDS = new Set(["hi", "hii", "hello", "hey", "hlo", "hlw", "ok", "okay", "hmm", "hm"]);
const GREETING_PHRASES = new Set(["assalamu alaikum", "salam alaikum", "hello hi", "hi hello"]);
const ANSWER_CUE_RE = /^(eta|ita|ota|uttor|answer|eta holo|ita holo|uttor holo|answer holo)\b/;

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function isQuestionLike(rawText, norm) {
  if (/\?\s*$/.test(String(rawText || "").trim())) return true;
  return tokenize(norm).some((t) => QUESTION_WORDS.has(t));
}

function isAnswerLike(rawText, norm) {
  const raw = String(rawText || "").trim();
  if (norm.length < 2 || norm.length > 250) return false;
  if (isQuestionLike(raw, norm)) return false;
  if (!/[\p{L}\p{N}]/u.test(raw)) return false;
  if (GREETING_PHRASES.has(norm)) return false;
  const tokens = tokenize(norm);
  if (tokens.length === 1 && GREETING_WORDS.has(tokens[0])) return false;
  if (tokens.length > 40) return false;
  if (tokens.length >= 4 && new Set(tokens).size === 1) return false; // একই শব্দ বারবার
  if (/^(tumi|tmi|bot)\s+(bolo|bolba|bolo to)/.test(norm)) return false; // বটকে বলা হচ্ছে, উত্তর নয়
  return true;
}

function cleanPart(s) {
  return String(s || "")
    .trim()
    .replace(/^[::\-–—\s]+/, "")
    .replace(/[::\-–—\s]+$/, "")
    .trim();
}

function stripAnswerCue(ansRaw) {
  return String(ansRaw || "")
    .trim()
    .replace(/^(eta|ita|ota)\s+holo\s*/i, "")
    .replace(/^(uttor|answer)\s+holo\s*/i, "")
    .trim();
}

// সরাসরি শেখানোর মতো লেখা থেকে জোড়া বের করা
// উদাহরণ: "shikho: amar nam ki -> Rahim", "amar nam ki er uttor Rahim", "sim mane robot"
function extractExplicitCandidate(rawText) {
  const text = String(rawText || "").trim();
  if (!text) return null;
  const patterns = [
    /^(?:shikho|teach|mone rekho|learn)[:\s-]+(.+?)\s*(?:->|=>|=)\s*(.+)$/i,
    /^(.+?)\s+er\s+(?:uttor|answer)\s+(?:holo\s+)?:?[-]?\s*(.+)$/i,
    /^(.+?)\s+(?:mane|bolle)\s+(?:holo\s+)?:?[-]?\s*(.+)$/i,
    /^(.+?)\s*(?:->|=>)\s*(.+)$/
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (!m) continue;
    const askRaw = cleanPart(m[1]).replace(/\?\s*$/, "").trim();
    const ansRaw = cleanPart(stripAnswerCue(m[2]));
    const askTokens = tokenize(normalizeText(askRaw)).length;
    const ansTokens = tokenize(normalizeText(ansRaw)).length;
    if (askRaw.length >= 2 && ansRaw.length >= 2 && askTokens >= 1 && askTokens <= 10 && ansTokens >= 1 && ansTokens <= 40) {
      return { askRaw, ansRaw };
    }
  }
  return null;
}

function makeCandidate({ askRaw, ansRaw, source, senderKey, senderName, groupID, confidence }) {
  const ask = String(askRaw || "").trim().slice(0, ASK_MAX_LEN);
  const ans = String(ansRaw || "").trim().slice(0, ANS_MAX_LEN);
  return {
    askRaw: ask,
    ansRaw: ans,
    askNorm: normalizeText(ask),
    ansNorm: normalizeText(ans),
    source,
    confidence: confidence || "medium",
    senderKey: senderKey || "",
    senderName: String(senderName || "").slice(0, 50),
    groupID: groupID ? String(groupID) : ""
  };
}

// প্রতিটা /simsimi বার্তায় ডাকা হয়: আগের turn থেকে জোড়া শনাক্ত হলে pending-এ রাখার ব্যবস্থা
export function maybeLearnFromTurn({ conversationKey, senderKey, senderName, groupID, rawText, msgNorm }) {
  if (!conversationKey) return;

  let candidate = null;
  const explicit = extractExplicitCandidate(rawText);
  if (explicit) {
    candidate = makeCandidate({ ...explicit, source: "explicit", confidence: "high", senderKey, senderName, groupID });
  } else {
    const last = lastTurns.get(conversationKey);
    if (
      last &&
      Date.now() - last.at <= TURN_TTL_MS &&
      !last.botKnew &&
      isAnswerLike(rawText, msgNorm)
    ) {
      // Content-token overlap: প্রশ্ন-শব্দ (ki/ke/kemon...) বাদে আসল বিষয়ের শব্দ মিলেছে কিনা
      const contentTokens = new Set(
        tokenize(last.askNorm).filter((t) => !QUESTION_WORDS.has(t) && t.length > 1)
      );
      const contentOverlap = tokenize(msgNorm).filter((t) => contentTokens.has(t)).length;
      const cue = ANSWER_CUE_RE.test(msgNorm);
      const sameSender = senderKey === last.senderKey;
      // একই লোক নিজের প্রশ্নের উত্তর নিজে দিলে content মিল বা উত্তর-সূচক শব্দ লাগবে;
      // অন্য লোক (group chat) উত্তর দিলে উত্তর হিসেবে ধরা হবে
      if (!sameSender || cue || contentOverlap >= 1) {
        candidate = makeCandidate({
          askRaw: last.askRaw,
          ansRaw: stripAnswerCue(rawText),
          source: "conversation",
          confidence: cue || contentOverlap >= 2 ? "high" : "medium",
          senderKey,
          senderName,
          groupID
        });
      }
    }
  }

  if (candidate) {
    // উত্তরের গতি নষ্ট না করে পেছনে pending-এ জমা করা হবে
    setTimeout(() => {
      try {
        recordCandidate(candidate);
      } catch (err) {
        console.error("❌ AutoLearn record failed:", err.message);
      }
    }, 0).unref?.();
  }
}

export function setLastTurn(conversationKey, { askRaw, askNorm, senderKey, botKnew }) {
  if (!conversationKey) return;
  lastTurns.delete(conversationKey);
  lastTurns.set(conversationKey, {
    askRaw: String(askRaw || "").trim().slice(0, ASK_MAX_LEN),
    askNorm,
    senderKey: senderKey || "",
    botKnew: !!botKnew,
    at: Date.now()
  });
  while (lastTurns.size > MAX_TURNS) {
    lastTurns.delete(lastTurns.keys().next().value);
  }
}

// ---------- Pending store ----------

function ensurePendingStore() {
  if (!Array.isArray(dataCache.pendingTeach)) dataCache.pendingTeach = [];
  return dataCache.pendingTeach;
}

let persistTimer = null;
function schedulePersist() {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    persistPendingNow().catch((err) => console.error("❌ Error saving pending teach:", err.message));
  }, 500);
  persistTimer.unref?.();
}

export async function persistPendingNow() {
  await atomicWriteJson(filePaths.pendingTeachFile, ensurePendingStore());
}

function newPendingId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

// মূল ডাটাবেসের normalized ask -> entry তালিকা (dedupe-এর জন্য)
let mainExactMap = null;
let mainExactCount = -1;
let mainExactLast = null;

export function invalidateMainExactMap() {
  mainExactMap = null;
  mainExactCount = -1;
  mainExactLast = null;
}
function ensureMainExactMap(data) {
  const last = data.length ? data[data.length - 1] : null;
  if (mainExactMap && mainExactCount === data.length && mainExactLast === last) return mainExactMap;
  mainExactMap = new Map();
  for (const entry of data) {
    const key = canonicalMatchKey(entry.ask || "");
    if (!key) continue;
    let list = mainExactMap.get(key);
    if (!list) {
      list = [];
      mainExactMap.set(key, list);
    }
    list.push(entry);
  }
  mainExactCount = data.length;
  mainExactLast = last;
  return mainExactMap;
}

export function recordCandidate(candidate) {
  const { askRaw, ansRaw, askNorm, ansNorm } = candidate;
  if (!askNorm || !ansNorm || askNorm.length < 2 || ansNorm.length < 2) {
    return { stored: false, reason: "too-short" };
  }
  // খারাপ শব্দ / ব্যক্তিগত তথ্য / spam — pending-এও যাবে না
  if (isBadContent(askRaw) || isBadContent(ansRaw)) {
    return { stored: false, reason: "bad-or-sensitive" };
  }

  // মূল ডাটাবেসে একই প্রশ্ন থাকলে আর pending করা হবে না
  const mainMap = ensureMainExactMap(dataCache.simsimi || []);
  const mainEntries = mainMap.get(canonicalMatchKey(askRaw));
  if (mainEntries?.length) {
    return { stored: false, reason: "already-in-database" };
  }

  const store = ensurePendingStore();
  const now = new Date().toISOString();
  for (const rec of store) {
    const samePair = rec.askNorm === askNorm && rec.ansNorm === ansNorm;
    let similarPair = false;
    if (!samePair && stringSimilarity.compareTwoStrings(askNorm, rec.askNorm) >= 0.85) {
      similarPair = stringSimilarity.compareTwoStrings(ansNorm, rec.ansNorm) >= 0.75;
    }
    if (samePair || similarPair) {
      rec.count = (rec.count || 0) + 1;
      rec.lastSeen = now;
      schedulePersist();
      return { stored: false, reason: "duplicate-pending", id: rec.id, status: rec.status };
    }
  }

  if (store.length >= MAX_PENDING) {
    return { stored: false, reason: "pending-full" };
  }

  const rec = {
    id: newPendingId(),
    ask: askRaw,
    ans: ansRaw,
    askNorm,
    ansNorm,
    source: candidate.source || "conversation",
    confidence: candidate.confidence || "medium",
    status: "pending",
    count: 1,
    firstSeen: now,
    lastSeen: now,
    senderID: candidate.senderKey || "",
    senderName: candidate.senderName || "",
    groupID: candidate.groupID || "",
    decidedAt: null
  };
  store.push(rec);
  schedulePersist();
  return { stored: true, id: rec.id };
}

// ---------- Admin: list / edit / approve / reject ----------

function publicPending(rec) {
  return {
    id: rec.id,
    ask: rec.ask,
    ans: rec.ans,
    source: rec.source,
    confidence: rec.confidence || "medium",
    status: rec.status,
    count: rec.count || 1,
    firstSeen: rec.firstSeen,
    lastSeen: rec.lastSeen,
    senderID: rec.senderID || "",
    senderName: rec.senderName || "",
    groupID: rec.groupID || "",
    decidedAt: rec.decidedAt || null
  };
}

function findPending(id) {
  return ensurePendingStore().find((r) => r.id === id) || null;
}

export function listPendingHandler(req, res) {
  if (!requireAdmin(req, res)) return;
  const status = String(getParam(req, "status") || "pending");
  const limit = Math.min(200, Math.max(1, parseInt(getParam(req, "limit"), 10) || 50));
  const items = ensurePendingStore()
    .filter((r) => status === "all" || r.status === status)
    .sort((a, b) => (b.count - a.count) || String(b.lastSeen).localeCompare(String(a.lastSeen)))
    .slice(0, limit)
    .map(publicPending);
  return res.jsonp({ code: 200, total: items.length, items, author: "CYBER ULLASH" });
}

function validatePair(askRaw, ansRaw) {
  const ask = String(askRaw || "").trim();
  const ans = String(ansRaw || "").trim();
  if (!ask || !ans) throw httpError(400, "ask and ans are required");
  if (ask.length > ASK_MAX_LEN || ans.length > ANS_MAX_LEN) throw httpError(400, "ask/ans too long");
  if (isBadContent(ask) || isBadContent(ans)) {
    throw httpError(400, "⚠️ খারাপ ভাষা বা ব্যক্তিগত তথ্যযুক্ত কনটেন্ট অনুমোদন করা যাবে না!");
  }
  return { ask, ans };
}

async function editPendingById(id, askRaw, ansRaw) {
  const rec = findPending(id);
  if (!rec) throw httpError(404, "Pending item not found");
  if (rec.status !== "pending") throw httpError(409, "This item is already decided");

  const { ask, ans } = validatePair(askRaw, ansRaw);
  const askNorm = normalizeText(ask);
  const ansNorm = normalizeText(ans);

  // অন্য pending item-এর সঙ্গে একই জোড়া বানানো যাবে না
  const dup = ensurePendingStore().find(
    (r) => r.id !== id && r.askNorm === askNorm && r.ansNorm === ansNorm
  );
  if (dup) throw httpError(409, "Same question-answer already exists in pending list");

  // মূল ডাটাবেসে হুবহু এই জোড়া থাকলে edit ধরবে না
  const mainEntries = ensureMainExactMap(dataCache.simsimi || []).get(canonicalMatchKey(ask));
  if (mainEntries?.some((e) => (e.ans || []).some((a) => normalizeText(a) === ansNorm))) {
    throw httpError(409, "This question-answer pair already exists in the main database");
  }

  rec.ask = ask;
  rec.ans = ans;
  rec.askNorm = askNorm;
  rec.ansNorm = ansNorm;
  return rec;
}

const getParam = paramValue;

export async function editPendingHandler(req, res) {
  if (!requireAdminMutation(req, res)) return;
  try {
    const rec = await editPendingById(getParam(req, "id"), getParam(req, "ask"), getParam(req, "ans"));
    await persistPendingNow();
    return res.jsonp({ code: 200, message: "✅ Pending item updated", item: publicPending(rec), author: "ULLASH" });
  } catch (err) {
    return res.jsonp({ code: err.status || 500, message: err.message || "Internal Server Error", author: "ULLASH" });
  }
}

export async function rejectPendingHandler(req, res) {
  if (!requireAdminMutation(req, res)) return;
  try {
    const rec = findPending(getParam(req, "id"));
    if (!rec) throw httpError(404, "Pending item not found");
    if (rec.status !== "pending") throw httpError(409, "This item is already decided");
    rec.status = "rejected";
    rec.decidedAt = new Date().toISOString();
    await persistPendingNow();
    return res.jsonp({ code: 200, message: "❌ Pending item rejected (main database-এ যোগ হয়নি)", item: publicPending(rec), author: "ULLASH" });
  } catch (err) {
    return res.jsonp({ code: err.status || 500, message: err.message || "Internal Server Error", author: "ULLASH" });
  }
}

export async function approvePendingHandler(req, res) {
  if (!requireAdminMutation(req, res)) return;
  try {
    const id = getParam(req, "id");
    const rec = findPending(id);
    if (!rec) throw httpError(404, "Pending item not found");
    if (rec.status !== "pending") throw httpError(409, "This item is already decided");

    // Approve-এর সময় পাঠানো edited ask/ans থাকলে আগে সেটা বসানো হবে
    const editedAsk = getParam(req, "ask");
    const editedAns = getParam(req, "ans");
    if (editedAsk !== undefined || editedAns !== undefined) {
      await editPendingById(id, editedAsk ?? rec.ask, editedAns ?? rec.ans);
    } else {
      validatePair(rec.ask, rec.ans);
    }

    // মূল ডাটাবেসে teach করা (manual teach-এর একই নিয়ম: ask lowercase সেভ হয়)
    const data = dataCache.simsimi;
    const askLower = rec.ask.toLowerCase();
    const askKey = canonicalMatchKey(rec.ask || "");
    let item = data.find((e) => canonicalMatchKey(e.ask || "") === askKey);
    const existed = !!item;
    const beforeAns = existed ? [...item.ans] : null;
    let added = false;
    if (existed) {
      if (!item.ans.includes(rec.ans)) {
        item.ans.push(rec.ans);
        added = true;
      }
    } else {
      item = { ask: askLower, ans: [rec.ans] };
      data.push(item);
      added = true;
    }

    try {
      syncReplaceEntry(item.ask, beforeAns, item.ans);
    } catch (dbErr) {
      console.error("⚠️ SQLite sync failed in approve:", dbErr.message);
    }
    scheduleAtomicJson(filePaths.dataFile, data);

    rec.status = "approved";
    rec.decidedAt = new Date().toISOString();
    await persistPendingNow();
    if (added) recordTeach();
    invalidateRepliesCache();

    return res.jsonp({
      code: 200,
      message: added
        ? (existed ? "✅ Approved & added as a new reply in main database" : "✅ Approved & taught in main database")
        : "✅ Already in main database",
      item: publicPending(rec),
      taught: { ask: item.ask, added, alreadyExists: !added },
      author: "ULLASH"
    });
  } catch (err) {
    return res.jsonp({ code: err.status || 500, message: err.message || "Internal Server Error", author: "ULLASH" });
  }
}
