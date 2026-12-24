// lib/sim.js (পরিবর্তিত: ক্যাশিং ব্যবহার করে দ্রুত করা হয়েছে)

// ❌ fs, path, fileURLToPath এখন দরকার নেই
// import fs from 'fs';
// import path from 'path';
// import { fileURLToPath } from 'url';

import stringSimilarity from "string-similarity";
// ⬇️ config.js থেকে ডেটা ক্যাশ Import করা হলো
import { dataCache } from '../config.js'; 

// 🔹 টেক্সটকে Bold বানানো (অপরিবর্তিত)
function toBold(text) {
  const boldMap = {
    a: '𝐚', b: '𝐛', c: '𝐜', d: '𝐝', e: '𝐞', f: '𝐟', g: '𝐠', h: '𝐡', i: '𝐢', j: '𝐣',
    k: '𝐤', l: '𝐥', m: '𝐦', n: '𝐧', o: '𝐨', p: '𝐩', q: '𝐪', r: '𝐫', s: '𝐬', t: '𝐭',
    u: '𝐮', v: '𝐯', w: '𝐰', x: '𝐱', y: '𝐲', z: '𝐳',
    A: '𝐀', B: '𝐁', C: '𝐂', D: '𝐃', E: '𝐄', F: '𝐅', G: '𝐆', H: '𝐇', I: '𝐈', J: '𝐉',
    K: '𝐊', L: '𝐋', M: '𝐌', N: '𝐍', O: '𝐎', P: '𝐏', Q: '𝐐', R: '𝐑', S: '𝐒', T: '𝐓',
    U: '𝐔', V: '𝐕', W: '𝐖', X: '𝐗', Y: '𝐘', Z: '𝐙',
    0: '𝟎', 1: '𝟏', 2: '𝟐', 3: '𝟑', 4: '𝟒', 5: '𝟓', 6: '𝟔', 7: '𝟕', 8: '𝟖', 9: '𝟗'
  };
  return text.split('').map(c => boldMap[c] || c).join('');
}

// 🔹 মেসেজের ক্যাটাগরি বের করা (অপরিবর্তিত)
function getCategory(text, senderName) {
  const lower = text.toLowerCase();
  const loveKeywords = ["valo", "love", "miss", "mon", "ভালোবাসি", "প্রেম", "হারিয়ে", "ভালো", "সাথে", "আন্তর", "প্রীতি", "মনের", "baby", "Allahmdullah", "assalamualaikum", "okay"];
  const sadKeywords = ["broken", "sad", "kosto", "মনে কষ্ট", "ভালোবাসা নেই", "ভাল নেই", "বিরক্ত", "হারাই", "কষ্ট", "বেদনা", "cry", "pain", "hurt"];
  const happyKeywords = ["lol", "pagol", "cagol", "abal", "sabla", "dur", "gu", "noob", "Lucha", "map", "maf", "na", "single", "kutti", "kutta", "nosto", "hot"];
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

// 🔹 মূল API Function
export default async function (req, res) {
  try {
    const msg = req.query.text?.toLowerCase();
    const senderName = req.query.senderName || "";

    if (!msg) {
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
            response: toBold("Sorry, the knowledge base is empty or failed to load. Please try teaching me!") + " 😔"
        });
    }

    let response;

    // 1️⃣ Exact Match (ক্যাশের ডেটা ব্যবহার করবে, তাই দ্রুত)
    response = _data.find(a => a.ask.toLowerCase() === msg);

    // 2️⃣ Partial Match (includes) (ক্যাশের ডেটা ব্যবহার করবে, তাই দ্রুত)
    if (!response) {
      response = _data.find(a => msg.includes(a.ask.toLowerCase()) || a.ask.toLowerCase().includes(msg));
    }

    // 3️⃣ Similarity Match (ক্যাশের ডেটা ব্যবহার করবে, তাই দ্রুত)
    if (!response) {
      const matches = _data.map(a => a.ask.toLowerCase());
      const bestMatch = stringSimilarity.findBestMatch(msg, matches);
      // এখানে রেটিং থ্রেশহোল্ড 0.3
      if (bestMatch.bestMatch.rating > 0.3) { 
        response = _data.find(a => a.ask.toLowerCase() === bestMatch.bestMatch.target);
      }
    }

    // 4️⃣ কিছুই না মেলে
    if (!response) {
      return res.jsonp({
        response: toBold("Sorry jan amake ata teach kora hoi nai , please teach me •••") + " 😄"
      });
    }

    // 🔹 Random Answer + Bold + Emoji
    const randomIndex = Math.floor(Math.random() * response.ans.length);
    const randomAnswer = response.ans[randomIndex];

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
