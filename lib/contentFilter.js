// lib/contentFilter.js — খারাপ শব্দ, ব্যক্তিগত তথ্য (PII) ও spam ছাঁকনি
// badWords তালিকাটি lib/teach.js থেকে হুবহু নেওয়া (manual teach আগের মতোই কাজ করবে)।

export const badWords = [
  "fuck", "xodi", "bitch", "bastard", "asshole", "dick", "pussy", "boob", "sex", "chudi", "nude", "rape", "naked",
  "chod", "chud", "madarchod", "সাউয়া", "ধন", "penis", "boda", "dhorshon", "nangto", "maghi", "khanki", "gandu",
  "lund", "bonchod", "xnxx", "bokachudi", "porn", "magi", "chodar", "fucka", "voda", "bitchi", "laura", "laundiya",
  "thanda", "bosdike", "bujichis", "হেডা", "nangi", "kamuk", "kamona", "bosri", "tui chod", "toke chud",
  "amar choda lagbe", "shoorir chai", "sex korbi", "koste chay", "khankir pola", "magi tor ma", "chodmi", "chodbo",
  "চুদ", "চোদ", "মাদারচোদ", "খানকি", "মাগি", "পেনিস", "ভোদা", "নগ্ন", "ধর্ষণ"
];

export function isBadText(text) {
  const t = String(text || "").toLowerCase();
  return badWords.some((word) => t.includes(word));
}

// ব্যক্তিগত/সংবেদনশীল তথ্য আছে কিনা: email, phone, লম্বা digit, password/secret জাতীয় শব্দ
const SENSITIVE_KEYWORDS = [
  "password", "passward", "secret", "otp", "pin code", "nid",
  "passport", "bank account", "account number", "amar pin"
];
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const PHONE_RE = /(?:\+?880|0)?1[3-9]\d{8}\b/;
const LONG_DIGITS_RE = /\d{9,}/;
const LINK_RE = /(https?:\/\/|www\.)|\b\w+\.(com|net|org|xyz|top|info|me|io)\b/i;

export function containsSensitiveInfo(text) {
  const t = String(text || "");
  const lower = t.toLowerCase();
  if (EMAIL_RE.test(t)) return true;
  if (PHONE_RE.test(t.replace(/\s/g, "")) || PHONE_RE.test(t)) return true;
  if (LONG_DIGITS_RE.test(t.replace(/[\s-]/g, ""))) return true;
  return SENSITIVE_KEYWORDS.some((k) => lower.includes(k));
}

const SPAM_KEYWORDS = [
  "free money", "free taka", "click here", "click koro", "subscribe",
  "casino", "betting", "work from home income", "taka income",
  "channel link", "join my channel", "earn money online"
];

export function isSpamText(text) {
  const t = String(text || "");
  if (LINK_RE.test(t)) return true;
  if (/(.)\1{8,}/.test(t)) return true; // একই অক্ষর বারবার (aaaaaaa...)
  const lower = t.toLowerCase();
  return SPAM_KEYWORDS.some((k) => lower.includes(k));
}

export function isBadContent(text) {
  return isBadText(text) || containsSensitiveInfo(text) || isSpamText(text);
}
