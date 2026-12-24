// lib/normalize.js — টেক্সট normalize করা ও Banglish বানানের ভিন্ন রূপ এক করা
// আগে এই কোড lib/sim.js-এ ছিল; এখন Auto Learning-ও একই নিয়ম ব্যবহার করবে।

// 🔹 Banglish বানানের ভিন্ন রূপ — একই অর্থের শব্দগুলো এক canonical রূপে আনা
// (প্রশ্ন আর খাতার প্রশ্ন — দুই পাশেই একই নিয়ম চলবে, তাই পুরোনো data ছুঁতে হবে না)
export const TOKEN_VARIANTS = {
  // ভালো
  bhalo: "valo", balo: "valo", bhaloo: "valo", valoo: "valo", bhallo: "valo",
  // তুমি
  tmi: "tumi", tme: "tumi", tumii: "tumi",
  // আমি / আমার / তোমার
  ame: "ami", amii: "ami",
  amaar: "amar", amr: "amar",
  tomaar: "tomar", tomr: "tomar",
  // কেমন
  kmon: "kemon", kemoon: "kemon",
  // আছে / আছি / আছো / আছিস (বানানের ভিন্নতা)
  achhi: "achi", achii: "achi", aci: "achi",
  achho: "acho", accho: "acho", achoo: "acho",
  achish: "achis", achhis: "achis", acis: "achis",
  // করছো
  korchoo: "korcho", korco: "korcho", korscho: "korcho",
  // কোথায়
  kothai: "kothay", kotay: "kothay", koi: "kothay", koy: "kothay",
  // ভালোবাসি / ভালোবাসো / ভালোবাসা
  bhalobashi: "valobashi", balobashi: "valobashi",
  bhalobaso: "valobaso", balobaso: "valobaso",
  bhalobasha: "valobasha", balobasha: "valobasha",
  // ধন্যবাদ / সালাম
  dhonnyobad: "dhonnobad", dhonyobad: "dhonnobad", dannobad: "dhonnobad",
  asalamu: "assalamu", aslamu: "assalamu", asslamu: "assalamu",
  // ছোটখাটো বানান
  khubb: "khub", khuub: "khub",
  onekk: "onek",
  accha: "acha", achha: "acha",
  jan: "jaan",
  bby: "baby",
  hlw: "hello", hlo: "hello",
  okay: "ok", okk: "ok", okey: "ok",
  name: "nam"
};

// 🔹 টেক্সট নরমালাইজ করা (পাংচুয়েশন সরিয়ে, ছোট হাতের অক্ষর, স্পেস এক করা, বানানের ভিন্ন রূপ এক করা)
export function normalizeText(text) {
  return String(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => TOKEN_VARIANTS[t] || t)
    .join(" ");
}

// 🔹 শব্দে ভাঙা (tokenize)
export function tokenize(text) {
  return text.split(/\s+/).filter(Boolean);
}

// 🔹 Emoji sequence বের করা (grapheme cluster ধরে; space/variation-selector বাদ)
// Emoji-only প্রশ্নে normalizeText খালি হয়ে যায়, তাই match key-তে emoji আলাদা রাখতে হয়।
const graphemeSegmenter =
  typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter("und", { granularity: "grapheme" })
    : null;

export function emojiSequence(text) {
  const value = String(text || "");
  if (!value) return "";

  if (graphemeSegmenter) {
    let out = "";
    for (const { segment } of graphemeSegmenter.segment(value)) {
      if (/\p{Extended_Pictographic}/u.test(segment)) {
        out += segment.replace(/\uFE0F/g, "");
      }
    }
    return out;
  }

  return [...value].filter((ch) => /\p{Extended_Pictographic}/u.test(ch)).join("");
}

// 🔹 Exact match-এর canonical key: normalized শব্দ + emoji sequence
// উদাহরণ: "Hello 😊" -> "hello|emoji:😊", "😒 😒" -> "emoji:😒😒"
export function canonicalMatchKey(text) {
  const words = normalizeText(text || "");
  const emoji = emojiSequence(text || "");
  return [words, emoji ? `emoji:${emoji}` : ""].filter(Boolean).join("|");
}
