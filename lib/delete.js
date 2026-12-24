// lib/delete.js (পরিবর্তিত: ইন-মেমরি ক্যাশ ব্যবহার করে স্থিতিশীল করা হয়েছে)

// ❌ static JSON import এবং অপ্রয়োজনীয় ফাইল Import বাদ দেওয়া হলো
// import * as url from 'url';
// import path from 'path';
// import _data from "./assets/simsimi.json" with { type: "json" };

import fs from 'fs-extra';
// ⬇️ config.js থেকে ডেটা ক্যাশ এবং ফাইল পাথ Import করা হলো
import { dataCache, filePaths } from '../config.js'; 


export default async function (req, res) {
  const ask = req.query.ask?.toLowerCase().trim();
  const ansRaw = req.query.ans?.trim();

  // 🔑 ডেটাবেসে খোঁজার জন্য উত্তরটিকে লোয়ারকেস করুন
  const ans = ansRaw?.toLowerCase(); 

  // ❌ ফাইল পাথ বের করার লজিক অপ্রয়োজনীয়
  // const __dirname = url.fileURLToPath(new URL('.', import.meta.url));
  // const filePath = path.join(__dirname, "assets", "simsimi.json");

  if (!ask || !ans) {
    return res.jsonp({
      code: 400,
      message: "Missing parameters! Required: ask & ans",
      author: "Mohammad Imran"
    });
  }

  try {
    // 🔑 ইন-মেমরি ক্যাশ থেকে ডেটা অ্যাক্সেস করুন
    const data = dataCache.simsimi;
    const filePath = filePaths.dataFile;

    // 1. প্রশ্নটি খুঁজুন
    const item = data.find(entry => entry.ask === ask);

    if (!item) {
      return res.jsonp({
        code: 404,
        message: "Question not found!",
        author: "Mohammad Imran"
      });
    }

    // 2. উত্তরটির ইনডেক্স খুঁজুন (কেস-ইনসেনসিটিভ)
    // findIndex ব্যবহার করা হচ্ছে কারণ ans array এর আইটেমগুলো string হওয়ায় indexOf কেস-সেনসিটিভ।
    const index = item.ans.findIndex(a => a.toLowerCase() === ans); 

    if (index === -1) {
      return res.jsonp({
        code: 404,
        message: `Answer "${ansRaw}" not found under this question!`,
        author: "Mohammad Imran"
      });
    }

    // 3. নির্দিষ্ট উত্তরটি মুছে ফেলুন (ইন-মেমরি ক্যাশ আপডেট হলো)
    // [index] এ প্রাপ্ত উত্তরটিকে মুছে ফেলুন (ans-এর অরিজিনাল কেস সহ)
    const removedAnswer = item.ans[index];
    item.ans.splice(index, 1);

    // 4. যদি কোনো উত্তর না থাকে, তবে সম্পূর্ণ প্রশ্নটি মুছে ফেলুন
    if (item.ans.length === 0) {
      const itemIndex = data.indexOf(item);
      data.splice(itemIndex, 1);
    }

    // 5. আপডেট করা ডেটা ডিস্কে সেভ করুন
    await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8');

    return res.jsonp({
      code: 200,
      message: `✅ Reply "${removedAnswer}" removed from "${ask}". ` + 
               (item.ans.length === 0 ? "Question was fully removed." : ""),
      author: "Mohammad Imran"
    });

  } catch (err) {
    console.error("Error in /delete route:", err);
    return res.jsonp({
      code: 500,
      message: "Internal Server Error",
      error: err.message,
      author: "Mohammad Imran"
    });
  }
}
