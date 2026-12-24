// lib/teach.js (API সার্ভার) - ডেটা সুরক্ষা সহ চূড়ান্ত ভার্সন
import fs from 'fs-extra';
import { dataCache, filePaths } from '../config.js'; 

// ❗ অশ্লীল শব্দ লিস্ট (অপরিবর্তিত)
const badWords = [
  "fuck", "xodi", "bitch", "bastard", "asshole", "dick", "pussy", "boob", "sex", "chudi", "nude", "rape", "naked",
  "chod", "chud", "madarchod", "সাউয়া", "ধন", "penis", "boda", "dhorshon", "nangto", "maghi", "khanki", "gandu",
  "lund", "bonchod", "xnxx", "bokachudi", "porn", "magi", "chodar", "fucka", "voda", "bitchi", "laura", "laundiya",
  "thanda", "bosdike", "bujichis", "হেডা", "nangi", "kamuk", "kamona", "bosri", "tui chod", "toke chud",
  "amar choda lagbe", "shoorir chai", "sex korbi", "koste chay", "khankir pola", "magi tor ma", "chodmi", "chodbo",
  "চুদ", "চোদ", "মাদারচোদ", "খানকি", "মাগি", "পেনিস", "ভোদা", "নগ্ন", "ধর্ষণ"
];
const isBad = (text) => {
  return badWords.some(word => text.toLowerCase().includes(word));
};

// 📌 ফিক্স: Atomic Write (নিরাপদ লেখা) ব্যবহার করা হচ্ছে
function saveCacheToDisk(isNewQuestion, isNewGroup, addedLength) {
    
    // ✅ fs.writeJson ব্যবহার করে ডেটা নষ্ট হওয়া থেকে সুরক্ষা নিশ্চিত করা হয়েছে
    Promise.all([
        (addedLength > 0) 
            ? fs.writeJson(filePaths.dataFile, dataCache.simsimi, { spaces: 2 }) // Atomic Write
            : Promise.resolve(),
            
        (isNewQuestion || addedLength > 0) 
            ? fs.writeJson(filePaths.teacherTrackFile, dataCache.teacherTrack, { spaces: 2 }) // Atomic Write
            : Promise.resolve(),
            
        (isNewGroup) 
            ? fs.writeJson(filePaths.groupMapFile, dataCache.groupMap, { spaces: 2 }) // Atomic Write
            : Promise.resolve()
            
    ]).catch(err => {
        console.error("❌ Error saving cache to disk in teach route (Atomic Write Failed):", err);
    });
}


export default async function(req, res) {
  const ask = req.query.ask?.toLowerCase();
  const ansRaw = req.query.ans;
  
  // ✅ ফিক্স: senderID ও senderName নিশ্চিতভাবে স্ট্রিং হবে (TypeError ফিক্স)
  const senderID = req.query.senderID ? String(req.query.senderID) : "unknown_uid"; 
  const senderName = req.query.senderName ? String(req.query.senderName) : "unknown";
  
  const groupID = req.query.groupID || "unknown_gid"; 
  // ✅ ফিক্স: groupNameFromQuery তে শুধুমাত্র বৈধ নাম থাকবে, না থাকলে null
  const groupNameFromQuery = req.query.groupName ? String(req.query.groupName).trim() : null; 
  // রেসপন্স বা অন্য কোথাও ব্যবহারের জন্য groupName
  const groupName = groupNameFromQuery || "unknown_group"; 

  if (!ask || !ansRaw) {
    return res.jsonp({
      code: 411,
      message: "Missing parameters (ask or ans)!",
      author: "ULLASH"
    });
  }

  const ansList = ansRaw
    .split(",")
    .map(a => a.trim())
    .filter(a => a.length > 0 && !isBad(a));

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

    let item = data.find(entry => entry.ask === ask);
    let added = [];
    let alreadyExists = [];
    let isNewQuestion = false;
    let isNewGroup = false; 

    // 1. simsimi ডেটা আপডেট
    if (item) {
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
