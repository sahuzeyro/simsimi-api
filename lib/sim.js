// lib/sim.js (পরিবর্তিত: ক্যাশিং ব্যবহার করে দ্রুত করা হয়েছে)

// ❌ fs, path, fileURLToPath এখন দরকার নেই
// import fs from 'fs';
// import path from 'path';
// import { fileURLToPath } from 'url';

import stringSimilarity from "string-similarity";
// ⬇️ config.js থেকে ডেটা ক্যাশ Import করা হলো
import { dataCache } from '../config.js';
import { recordUnmatched } from "./unmatched.js";
import { maybeLearnFromTurn, setLastTurn } from "./autolearn.js";
import { canonicalMatchKey, normalizeText, tokenize } from "./normalize.js";
import { firstParam, paramString } from "./params.js";

// 🔹 Matching Threshold (মিলের সীমানা)
// CHAR_SIMILARITY_THRESHOLD: character-level (Dice) মিল কতটুকু থাকতে হবে
// TOKEN_COVERAGE_THRESHOLD: শব্দ-স্তরের (token) কভারেজ কতটুকু থাকতে হবে
// দুটো শর্তই পূরণ হলে তবেই কাছাকাছি প্রশ্ন হিসেবে গণ্য হবে —
// এতে শুধু কয়েকটি শব্দ/ছোট সাবস্ট্রিং মিলে গেলেই ভুল উত্তর আসবে না।
const CHAR_SIMILARITY_THRESHOLD = 0.75;
const TOKEN_COVERAGE_THRESHOLD = 0.5;

// 🔹 মিল না পেলে friendly reply (আগের "teach koro" fallback-এর বদলে) —
//    bot সবসময় স্বাভাবিকভাবে reply দেবে; প্রশ্নটা unmatched log-এ
//    আগের মতোই জমা থাকবে, পরে teach/admin approve করা যায়।
const FRIENDLY_FALLBACK_REPLIES = [
  "hmm bujhlam, aro bolo 😄",
  "valo kotha bolso 😊",
  "accha thik ache, ami shunlam 😌",
  "haha tumi to moja koro 😂",
  "eta niye ami ektu vabtesi 🤔",
  "oita to boro kotha 😮",
  "thik bolso jan 😄",
  "ami shuntechhi, bolte thako 😊",
  "interesting 🤭 aro kichu bolo",
  "hmm... bujhte parchi 😌"
];
function friendlyFallbackResponse(msg, senderName) {
  const pick = FRIENDLY_FALLBACK_REPLIES[Math.floor(Math.random() * FRIENDLY_FALLBACK_REPLIES.length)];
  try {
    return toBold(pick + " " + getRandomEmojis(getCategory(msg, senderName)));
  } catch (e) {
    return toBold(pick);
  }
}

// 🔹 টেক্সটকে Sans-Serif Bold বানানো (Mathematical Sans-Serif Bold)
// A–Z → U+1D5D4 থেকে, a–z → U+1D5EE থেকে, 0–9 → U+1D7EC থেকে
// অন্য সব অক্ষর (বাংলা, emoji ইত্যাদি) অপরিবর্তিত থাকবে
function toBold(text) {
  return [...String(text)].map((c) => {
    const code = c.codePointAt(0);
    if (code >= 65 && code <= 90) return String.fromCodePoint(0x1d5d4 + code - 65);   // A–Z
    if (code >= 97 && code <= 122) return String.fromCodePoint(0x1d5ee + code - 97);  // a–z
    if (code >= 48 && code <= 57) return String.fromCodePoint(0x1d7ec + code - 48);   // 0–9
    return c;
  }).join('');
}

// 🔹 মেসেজের ক্যাটাগরি বের করা (অপরিবর্তিত)
function getCategory(text, senderName) {
  const lower = text.toLowerCase();
  const loveKeywords = ["valo", "love", "miss", "mon", "ভালোবাসি", "প্রেম", "হারিয়ে", "ভালো", "সাথে", "আন্তর", "প্রীতি", "মনের", "baby", "allahmdullah", "assalamualaikum", "okay"];
  const sadKeywords = ["broken", "sad", "kosto", "মনে কষ্ট", "ভালোবাসা নেই", "ভাল নেই", "বিরক্ত", "হারাই", "কষ্ট", "বেদনা", "cry", "pain", "hurt"];
  const happyKeywords = ["lol", "pagol", "cagol", "abal", "sabla", "dur", "gu", "noob", "lucha", "map", "maf", "na", "single", "kutti", "kutta", "nosto", "hot"];
  const sleepKeywords = ["sleep", "ঘুম", "ঘুমাচ্ছি", "শুয়ে", "নিদ্রা", "তন্দ্রা", "good night", "bay", "by", "gomabo", "ঘুমাবো", "গুড নাইট", "gum"];
  const angryKeywords = ["rag", "রাগ", "ভয়ংকর", "বিরক্ত", "গালা", "গা-গরম", "magi", "mage", "bokachoda", "aso sex kori", "fuck", "sex korba", "xodi", "shawya", "boda", "don", "sodani", "xodani", "মাগি", "হেড়া", "সাউয়া", "ভোদা", "চুদি", "খানকি", "kanki"];
  const royalNames = ["উল্লাস", "ullash", "shaon", "সাহাদাত", "sahadat", "sujon", "সুজন", "শাওন"];

  if (loveKeywords.some(k => lower.includes(k))) return "love";
  if (sadKeywords.some(k => lower.includes(k))) return "sad";
  if (happyKeywords.some(k => lower.includes(k))) return "happy";
  if (sleepKeywords.some(k => lower.includes(k))) return "sleep";
  if (angryKeywords.some(k => lower.includes(k))) return "angry";
  if (senderName && royalNames.includes(senderName.toLowerCase())) return "royal";

  return "default";
}

// 🔹 Emoji Mapping (অপরিবর্তিত)
const emojiMap = {
  love: ["❤️", "😍", "💕", "🥰", "💏", "🧡", "💛", "❤️‍🩹", "❤️‍🔥", "🫂", "💋", "💌", "💓"],
  sad: ["😢", "😭", "💔", "😞"],
  happy: ["😆", "🤣", "😁", "😂", "😝", "🤪", "🥴", "😹"],
  sleep: ["😴", "💤", "🛌"],
  angry: ["😡", "🤬", "👿", "😮‍💨", "😠", "😈", "👹", "😾"],
  royal: ["👑", "🤴", "💀", "🗿", "✌🏾", "🙆🏾", "🥷🏾", "🧑🏾‍💻", "🫅🏾", "🕵🏾"],
  default: [
    "🫰🏾", "🤗", "😊", "🦝", "🙊", "🐼", "🐰", "🌈", "🏖️", "🏵️", "💮", "🌸", "🪷",
    "🌷", "🌺", "🥀", "🌹", "💕", "💓", "🩶", "🖤", "🤎", "💜", "💙", "🩵", "✨", "🔥",
    "👽", "👏", "🤸🏾", "🙆🏾", "💭", "🍿", "🍫", "🍭", "🪶", "🪼", "🥳", "🤩", "😽", "👀",
    "🏌🏾", "💐", "🌹", "❄️", "🏔️", "⛰️", "🪨", "🪺", "🪹", "☄️", "🌠", "🐦", "🐔", "🐣", "🕊️",
    "🦆", "🐝", "🐞", "🦋", "🍓", "🍒", "🗽", "🧨", "🎋", "🔍", "🚩"
  ]
};

// 🔹 Random Emoji Generator (অপরিবর্তিত)
function getRandomEmojis(category) {
  const emojis = emojiMap[category] || emojiMap["default"];
  const count = Math.random() < 0.5 ? 1 : 2;
  let result = [];
  while (result.length < count) {
    const e = emojis[Math.floor(Math.random() * emojis.length)];
    if (!result.includes(e)) result.push(e);
  }
  return result.join(" ");
}

// 🔹 দ্রুত খোঁজার সূচিপত্র (Index) — ৫ লাখ entry পুরোটা scan না করে শুধু প্রাসঙ্গিকগুলো দেখা
// exact: normalized ask -> প্রথম entry (Map, O(1))
// postings: token -> entry index তালিকা (একই শব্দ আছে এমন entry-গুলো)
let searchIndex = null;

function appendToIndex(index, data, from) {
  for (let i = from; i < data.length; i++) {
    const entry = data[i];
    const askNorm = normalizeText(entry.ask || "");
    const matchKey = canonicalMatchKey(entry.ask || "");
    const tokens = [...new Set(tokenize(askNorm))];
    index.items.push({ entry, askNorm, matchKey, tokens });
    if (matchKey && !index.exact.has(matchKey)) index.exact.set(matchKey, entry);
    for (const token of tokens) {
      let list = index.postings.get(token);
      if (!list) {
        list = [];
        index.postings.set(token, list);
      }
      list.push(i);
    }
  }
  index.lastEntry = data.length ? data[data.length - 1] : null;
}

function rebuildIndex(data) {
  searchIndex = { exact: new Map(), postings: new Map(), items: [], lastEntry: null };
  appendToIndex(searchIndex, data, 0);
}

// Admin data edit/remove-এর পর ডাকা হয় — পরের request-এ index নতুন করে তৈরি হবে
export function invalidateSearchIndex() {
  searchIndex = null;
}

function ensureSearchIndex(data) {
  if (!searchIndex) {
    rebuildIndex(data);
    return;
  }
  const indexedCount = searchIndex.items.length;
  if (data.length < indexedCount) {
    rebuildIndex(data); // delete হয়েছে
  } else if (data.length > indexedCount) {
    // শুধু append হলে (শেষ entry একই থাকলে) নতুনগুলো যোগ করলেই চলবে
    if (indexedCount && data[indexedCount - 1] !== searchIndex.lastEntry) {
      rebuildIndex(data);
    } else {
      appendToIndex(searchIndex, data, indexedCount);
    }
  } else if (data.length > 0 && data[data.length - 1] !== searchIndex.lastEntry) {
    rebuildIndex(data); // একই সংখ্যায় বদল (delete + teach) — আবার বানাও
  }
}

// 🔹 একটি normalized প্রশ্নের জন্য সেরা match খোঁজা (exact → কাছাকাছি similarity)
export function findMatch(data, queryNorm = "", queryKey = "") {
  const normalizedQuery = String(queryNorm || "");
  const key = String(queryKey || canonicalMatchKey(normalizedQuery));
  if (!key) return null;
  ensureSearchIndex(data);

  // 1️⃣ হুবহু মিল (emoji-only প্রশ্নেও canonical key দিয়ে কাজ করে)
  const exact = searchIndex.exact.get(key);
  if (exact) return exact;

  if (!normalizedQuery) return null;

  // 2️⃣ কাছাকাছি মিল — শুধু token শেয়ার করে এমন candidate entry গুলোতে যাচাই
  // (আগে পুরো ডাটাবেস scan হতো; এখন postings থেকে candidate আসে — অনেক দ্রুত)
  const qTokens = [...new Set(tokenize(normalizedQuery))];
  const candidateIndexes = new Set();
  for (const token of qTokens) {
    const list = searchIndex.postings.get(token);
    if (list) for (const idx of list) candidateIndexes.add(idx);
  }

  let bestScore = 0;
  let bestEntry = null;
  for (const idx of candidateIndexes) {
    const item = searchIndex.items[idx];
    const sim = stringSimilarity.compareTwoStrings(normalizedQuery, item.askNorm);
    if (sim < CHAR_SIMILARITY_THRESHOLD) continue;

    const shared = qTokens.filter((t) => item.tokens.includes(t)).length;
    const coverage = Math.max(qTokens.length, item.tokens.length)
      ? shared / Math.max(qTokens.length, item.tokens.length)
      : 0;
    if (coverage < TOKEN_COVERAGE_THRESHOLD) continue;

    if (sim > bestScore) {
      bestScore = sim;
      bestEntry = item.entry;
    }
  }
  return bestEntry;
}

// 🔹 আগের কথা মনে রাখা (Context) — sender অনুযায়ী শেষ কথাবার্তা অল্প সময়ের জন্য
const CONTEXT_TTL_MS = 10 * 60 * 1000;
const MAX_CONTEXTS = 1000;
const conversationContext = new Map();

// এই শব্দগুলো দেখলে বোঝা যায় আগের কথার কথা বলা হচ্ছে (o, tar, or...)
const REFERENCE_TOKENS = new Set([
  "o", "se", "she", "he", "it", "eta", "ita", "oita",
  "tar", "or", "his", "her", "him", "that", "tader", "oder"
]);
// প্রশ্নের মূল বিষয় বের করার সময় বাদ দেওয়া শব্দ
const TOPIC_STOP_WORDS = new Set([
  "ki", "ke", "kemon", "kothay", "koy", "koi", "kokhon", "kobe", "keno", "kno",
  "acho", "achi", "achis", "koro", "korcho", "holo", "hoy", "hoi", "hobe",
  "na", "nei", "nai", "bolo", "boloto", "to", "er", "ta", "te", "the"
]);

function getContextKey(req) {
  const id = paramString(req.query.senderID, 200) || paramString(req.query.senderName, 200);
  return id ? id.toLowerCase() : null;
}

function getContext(key) {
  if (!key) return null;
  const ctx = conversationContext.get(key);
  if (!ctx) return null;
  if (Date.now() - ctx.at > CONTEXT_TTL_MS) {
    conversationContext.delete(key);
    return null;
  }
  return ctx;
}

function rememberContext(key, effectiveQueryNorm, answerRaw) {
  if (!key) return;
  const topicTokens = tokenize(effectiveQueryNorm).filter((t) => !TOPIC_STOP_WORDS.has(t));
  conversationContext.delete(key);
  conversationContext.set(key, { topicTokens, answer: answerRaw, at: Date.now() });
  while (conversationContext.size > MAX_CONTEXTS) {
    conversationContext.delete(conversationContext.keys().next().value);
  }
}

// Follow-up হলে আগের প্রশ্নের মূল শব্দ বসিয়ে নতুন query বানানো
// উদাহরণ: আগের = "contexttest nam ki", এখন = "tar nam ki" → "contexttest nam ki"
function buildContextQuery(msgNorm, ctx) {
  if (!ctx || !ctx.topicTokens.length) return null;
  const tokens = tokenize(msgNorm);
  let replaced = false;
  const out = tokens.map((t) => {
    if (REFERENCE_TOKENS.has(t)) {
      replaced = true;
      return ctx.topicTokens.join(" ");
    }
    return t;
  });
  let candidate;
  if (replaced) {
    candidate = out.join(" ");
  } else if (tokens.length <= 2) {
    candidate = [...ctx.topicTokens, ...tokens].join(" ");
  } else {
    return null;
  }
  candidate = candidate.replace(/\s+/g, " ").trim();
  return candidate && candidate !== msgNorm ? candidate : null;
}

// 🔹 মূল API Function
export default async function (req, res) {
  try {
    // 🔑 ইনপুট নরমালাইজ করা (পাংচুয়েশন/অতিরিক্ত স্পেস সরিয়ে) — মিল খোঁজার জন্য
    const rawTextParam = firstParam(req.query.text);
    const rawText = typeof rawTextParam === "string" ? rawTextParam : "";
    const senderName = paramString(req.query.senderName, 200);
    const senderID = paramString(req.query.senderID, 200);
    const groupID = paramString(req.query.groupID, 200);

    if (rawText.length > 1000) {
      return res.jsonp({
        code: 400,
        message: "Parameter too long (text max 1000 chars)!",
        author: "Imran × ULLASH"
      });
    }

    const msg = normalizeText(rawText);
    const queryKey = canonicalMatchKey(rawText);

    if (!rawText.trim() || !queryKey) {
      return res.jsonp({
        code: 411,
        message: "No Parameter For Text!",
        author: "Imran × ULLASH"
      });
    }

    // 🔑 ডিস্ক থেকে পড়ার পরিবর্তে সরাসরি RAM ক্যাশ ব্যবহার করুন
    const _data = dataCache.simsimi;

    if (!_data || _data.length === 0) {
        return res.jsonp({
            code: 503,
            response: toBold("Sorry, the knowledge base is empty or failed to load. Please try teaching me!") + " 😔"
        });
    }

    // 🤖 Auto Learning: আগের turn-এর সঙ্গে এই বার্তা মিলিয়ে সম্ভাব্য জোড়া Pending-এ রাখা
    // (সরাসরি teach হবে না — Admin approve করলেই মূল ডাটাবেসে যাবে)
    const learnSenderKey = getContextKey(req);
    const conversationKey = groupID
      ? `g:${groupID}`
      : (learnSenderKey ? `u:${learnSenderKey}` : null);
    maybeLearnFromTurn({
      conversationKey,
      senderKey: learnSenderKey || senderID,
      senderName,
      groupID,
      rawText,
      msgNorm: msg
    });

    let response;
    let usedQuery = msg;

    // 1️⃣ হুবহু / কাছাকাছি মিল (Index দিয়ে দ্রুত খোঁজা হয়)
    response = findMatch(_data, msg, queryKey);

    // 2️⃣ মিল না পেলে আগের কথার context দিয়ে আবার চেষ্টা
    // ("tar nam ki" জাতীয় follow-up হলে আগের প্রশ্নের মূল শব্দ বসিয়ে খোঁজা হয়)
    const contextKey = getContextKey(req);
    if (!response) {
      const ctx = getContext(contextKey);
      const candidate = ctx ? buildContextQuery(msg, ctx) : null;
      if (candidate) {
        response = findMatch(_data, candidate);
        if (response) usedQuery = candidate;
      }
    }

    // 3️⃣ যথেষ্ট মিল না থাকলে অনুমান করে অন্য প্রশ্নের উত্তর না দিয়ে friendly reply দেবে
    // আর এই প্রশ্নটা unmatched log-এ জমা থাকবে (পরে teach করার সুবিধার জন্য)
    if (!response) {
      setLastTurn(conversationKey, { askRaw: rawText, askNorm: msg, senderKey: learnSenderKey || senderID, botKnew: false });
      recordUnmatched(queryKey, rawText);
      return res.jsonp({
        response: friendlyFallbackResponse(msg, senderName)
      });
    }

    if (!Array.isArray(response.ans) || response.ans.length === 0) {
      return res.jsonp({
        code: 503,
        response: friendlyFallbackResponse(msg, senderName)
      });
    }

    // 🔹 Random Answer + Bold + Emoji
    const randomIndex = Math.floor(Math.random() * response.ans.length);
    const randomAnswer = response.ans[randomIndex];

    // 🔹 পরের follow-up প্রশ্নের জন্য এই কথাটা মনে রেখে দেওয়া
    rememberContext(contextKey, usedQuery, randomAnswer);
    setLastTurn(conversationKey, { askRaw: rawText, askNorm: msg, senderKey: learnSenderKey || senderID, botKnew: true });

    const category = getCategory(msg, senderName);
    const emojis = getRandomEmojis(category);

    const boldResponse = toBold(randomAnswer + " " + emojis);

    return res.jsonp({
      response: boldResponse
    });

  } catch (error) {
    console.error("Error in /simsimi route (using cache):", error);
    return res.jsonp({
      code: 500,
      message: "Internal Server Error",
      author: "Imran × ULLASH"
    });
  }
}
