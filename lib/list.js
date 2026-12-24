// lib/list.js (পরিবর্তিত)
// ❌ fs, path, fileURLToPath এখন দরকার নেই
// import fs from "fs-extra";
// import path from "path";
// import { fileURLToPath } from "url";

// ⬇️ config.js থেকে ডেটা ক্যাশ Import করা হলো
import { dataCache } from '../config.js'; 

export default function (req, res) {
  try {
    // 🔑 ডিস্ক থেকে পড়ার পরিবর্তে সরাসরি RAM ক্যাশ ব্যবহার করুন
    const data = dataCache.simsimi;
    
    // ক্যাশ চেক করা (যদি কোনো কারণে ক্যাশ লোড না হয়)
    if (!data) {
        throw new Error("Simsimi data cache is not available.");
    }

    // ডেটা গণনার লজিক (যা RAM-এ হয়, তাই অত্যন্ত দ্রুত)
    const totalTeachCount = data.reduce((sum, item) => sum + (Array.isArray(item?.ans) ? item.ans.length : 0), 0);

    return res.jsonp({
      code: 200,
      totalQuestions: data.length,
      totalReplies: totalTeachCount,
      author: "CYBER ULLASH"
    });
  } catch (err) {
    // লগ ইন করুন যাতে সার্ভার ক্র্যাশ না হয়
    console.error("Error in /list route (using cache):", err.message);
    
    return res.jsonp({
      code: 500,
      message: "Could not retrieve list from cache!",
      error: err.message,
      author: "CYBER ULLASH"
    });
  }
}
