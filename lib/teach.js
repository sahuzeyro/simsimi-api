// lib/teach.js (API সার্ভার) - ডেটা সুরক্ষা সহ চূড়ান্ত ভার্সন
import { dataCache, filePaths } from '../config.js';
import { syncReplaceEntry } from "./db.js";
import { recordTeach } from "./stats.js";
import { scheduleAtomicJson } from "./persist.js";
// ❗ অশ্লীল শব্দ লিস্ট এখন shared ফাইলে (একই তালিকা) — Auto Learning-ও একই ছাঁকনি ব্যবহার করবে
import { isBadText as isBad } from "./contentFilter.js";
import { canonicalMatchKey } from "./normalize.js";
import { paramString } from "./params.js";

// 📌 ডিস্কে লেখা: SQLite-তে সঙ্গে সঙ্গে sync হয় (উপরে syncReplaceEntry),
// JSON ফাইলগুলো debounce + atomic rename দিয়ে পেছনে লেখা হয় (lib/persist.js)।
function saveCacheToDisk(isNewQuestion, isNewGroup, addedLength) {
    if (addedLength > 0) {
        scheduleAtomicJson(filePaths.dataFile, dataCache.simsimi);
    }
    if (isNewQuestion || addedLength > 0) {
        scheduleAtomicJson(filePaths.teacherTrackFile, dataCache.teacherTrack);
    }
    if (isNewGroup) {
        scheduleAtomicJson(filePaths.groupMapFile, dataCache.groupMap);
    }
}


export default async function(req, res) {
  const safeObjectKey = (value, fallback) => {
    const key = String(value || "").trim().slice(0, 200);
    return !key || key === "__proto__" || key === "constructor" || key === "prototype"
      ? fallback
      : key;
  };

  const ask = paramString(req.query.ask, 1000).trim().toLowerCase();
  const ansRaw = paramString(req.query.ans, 10000);

  // ✅ ফিক্স: senderID ও senderName নিশ্চিতভাবে স্ট্রিং হবে (TypeError ফিক্স)
  const senderID = safeObjectKey(paramString(req.query.senderID, 200) || "unknown_uid", "unknown_uid");
  const senderName = paramString(req.query.senderName, 100) || "unknown";

  const groupID = safeObjectKey(paramString(req.query.groupID, 200) || "unknown_gid", "unknown_gid");
  // ✅ ফিক্স: groupNameFromQuery তে শুধুমাত্র বৈধ নাম থাকবে, না থাকলে null
  const groupNameFromQuery = paramString(req.query.groupName, 200).trim() || null;
  // রেসপন্স বা অন্য কোথাও ব্যবহারের জন্য groupName
  const groupName = groupNameFromQuery || "unknown_group"; 

  if (!ask || !ansRaw) {
    return res.jsonp({
      code: 411,
      message: "Missing parameters (ask or ans)!",
      author: "ULLASH"
    });
  }

  if (ask.length > 300 || ansRaw.length > 5000) {
    return res.jsonp({
      code: 400,
      message: "Parameters too long (ask max 300 chars, ans max 5000 chars)!",
      author: "ULLASH"
    });
  }

  const askMatchKey = canonicalMatchKey(ask);
  if (!askMatchKey) {
    return res.jsonp({
      code: 400,
      message: "ask must contain text or emoji!",
      author: "ULLASH"
    });
  }

  const ansList = ansRaw
    .split(",")
    .map(a => a.trim())
    .filter(a => a.length > 0 && a.length <= 500 && !isBad(a))
    .slice(0, 10);

  if (ansList.length === 0 || isBad(ask)) {
    return res.jsonp({
      code: 403,
      message: "⚠️ খারাপ ভাষা শেখানো যাবে না!",
      author: "ULLASH"
    });
  }

  try {
    const data = dataCache.simsimi; 
    const teacherTrack = dataCache.teacherTrack;
    const groupMap = dataCache.groupMap;

    let item = data.find(entry => canonicalMatchKey(entry.ask || "") === askMatchKey);
    let added = [];
    let alreadyExists = [];
    let isNewQuestion = false;
    let isNewGroup = false; 

    // 1. simsimi ডেটা আপডেট
    let beforeAns = null;
    if (item) {
        beforeAns = [...item.ans];
        // Find new replies and add them
        const existingReplies = new Set(item.ans);
        ansList.forEach(reply => {
            if (!existingReplies.has(reply)) {
                item.ans.push(reply);
                added.push(reply);
            } else {
                alreadyExists.push(reply);
            }
        });
    } else {
        data.push({ ask: ask, ans: ansList });
        added = ansList;
        isNewQuestion = true;
    }

    // 🗄️ SQLite DB-ও sync করা (JSON আগের মতোই save হবে) + stats-এ teach count বাড়ানো
    if (added.length > 0) {
        try {
            syncReplaceEntry(isNewQuestion ? ask : item.ask, beforeAns, isNewQuestion ? ansList : item.ans);
        } catch (dbErr) {
            console.error("⚠️ SQLite sync failed in teach route:", dbErr.message);
        }
        recordTeach();
    }

    // 2. টিচার ট্র্যাকিং ক্যাশ আপডেট
    if (!teacherTrack[senderID]) {
        teacherTrack[senderID] = {
            name: senderName,
            count: 0,
            groups: {}
        };
    }
    // নাম আপডেট করা 
    teacherTrack[senderID].name = senderName; 

    if (!teacherTrack[senderID].groups) {
        teacherTrack[senderID].groups = {};
    }

    if (!teacherTrack[senderID].groups[groupID]) {
        teacherTrack[senderID].groups[groupID] = 0;
    }

    if (isNewQuestion) {
        teacherTrack[senderID].count += 1;
        teacherTrack[senderID].groups[groupID] += 1;
    }

    // 3. GroupMap ক্যাশ আপডেট
    // ✅ ফিক্স: শুধুমাত্র তখনই groupMap আপডেট হবে, যদি groupNameFromQuery তে বৈধ নাম থাকে
    if (groupNameFromQuery) {
        if (groupMap[groupID] !== groupNameFromQuery) {
            groupMap[groupID] = groupNameFromQuery;
            isNewGroup = true;
        }
    }
    
    // 🚀 ক্লায়েন্টকে অপেক্ষা না করিয়ে ডেটা সেভ করার প্রক্রিয়াটি ব্যাকগ্রাউন্ডে শুরু করুন
    saveCacheToDisk(isNewQuestion, isNewGroup, added.length);
    
    // 📤 ফাইনাল রেসপন্স (তাৎক্ষণিক রেসপন্স)
    let msg = "";
    if (added.length > 0) {
      msg += `✅ Replies added: "${added.join(", ")}" added to "${ask}".\n`;
    }
    if (alreadyExists.length > 0) {
      msg += `❌ Some replies already exist for this question.\n`;
    }

    msg += `Teacher: ${senderName}\n`;
    // ✅ রেসপন্সে গ্রুপ ম্যাপের সেভ করা নাম অথবা unknown_group ব্যবহার করা
    msg += `Group: ${groupMap[groupID] || groupName}\n`; 
    msg += isNewQuestion
      ? `Teachs: ${teacherTrack[senderID].count}`
      : `Teachs: Not counted`;


    return res.jsonp({
      code: 200,
      message: msg,
      ask,
      replies: added,
      alreadyExists,
      teacher: senderName,
      group: groupMap[groupID] || groupName,
      teachs: isNewQuestion ? teacherTrack[senderID].count : "Not counted",
      author: "ULLASH"
    });

  } catch (err) {
    console.error("Error in /teach route:", err); 
    return res.jsonp({
      code: 500,
      message: "Internal Server Error",
      error: err.message,
      author: "ULLASH"
    });
  }
}
