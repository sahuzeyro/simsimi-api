// lib/edit.js (চূড়ান্ত পরিবর্তিত: কেস সংবেদনশীলতা এবং স্পেস সমস্যা সমাধান)

import fs from 'fs-extra'; 
import { dataCache, filePaths } from '../config.js'; 

export default async function(req, res) {
  const ask = req.query.ask?.toLowerCase();
  
  // ✅ 1. oldReply এবং newReply-কে ট্রিম (trim) করা
  const oldReplyRaw = req.query.old?.trim();
  const newReplyRaw = req.query.new?.trim();
  
  // 🔑 ডেটাবেসে খোঁজার জন্য oldReply-কে লোয়ারকেস করা
  const oldReply = oldReplyRaw?.toLowerCase();
  
  // 🔑 নতুন রিপ্লাই সেভ করার জন্য oldReply-কে লোয়ারকেস করা (সিস্টেম কনসিস্টেন্সি)
  const newReply = newReplyRaw; // এখানে Raw/Original রাখা ভালো, যেহেতু answer ডেটা কেস-সংবেদনশীল হতে পারে

  if (!ask || !oldReply || !newReply) {
    return res.jsonp({
      code: 400,
      message: "Missing parameters! Required: ask, old, new",
      author: "Mohammad Imran"
    });
  }

  try {
    const data = dataCache.simsimi; 
    const filePath = filePaths.dataFile;

    const item = data.find(entry => entry.ask === ask);

    if (!item) {
      return res.jsonp({
        code: 404,
        message: "Question not found!",
        author: "Mohammad Imran"
      });
    }
    
    // ⬇️ 2. কেস-ইনসেনসিটিভ খোঁজা (Finding the index case-insensitively)
    // আমরা সমস্ত ans-কে লোয়ারকেস করে, তারপর ইনপুট oldReply-এর সাথে তার Index খুঁজব
    const index = item.ans.findIndex(ans => ans.toLowerCase() === oldReply);

    if (index === -1) {
      return res.jsonp({
        code: 404,
        message: `Old reply not found under this question! (Searched for: ${oldReplyRaw})`,
        author: "Mohammad Imran"
      });
    }

    // Update the answer (ক্যাশ আপডেট হলো)
    // 3. নতুন রিপ্লাই সেভ করা হচ্ছে (ট্রিম করা Raw ভার্সন, যাতে কেস বজায় থাকে)
    item.ans[index] = newReply;

    // ডিস্কে সেভ করা
    await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8');
    
    return res.jsonp({
      code: 200,
      message: `✅ Reply updated successfully!`,
      ask,
      from: oldReply,
      to: newReply,
      author: "Mohammad Imran"
    });

  } catch (err) {
    console.error("Error in /edit route:", err);
    return res.jsonp({
      code: 500,
      message: "Internal Server Error",
      error: err.message,
      author: "Mohammad Imran"
    });
  }
}
