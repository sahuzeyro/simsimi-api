// lib/baby.js (Express API সার্ভারের ফাইল)

// ⬇️ config.js থেকে ডেটা ক্যাশ Import করা হলো
import { dataCache } from '../config.js'; 

export default async function (req, res) {
  // ✅ cmdRaw কেস-ইনসেনসিটিভভাবে হ্যান্ডেল করা হয়েছে
  const cmdRaw = req.query.cmd?.toLowerCase().trim();
  const arg = req.query.arg?.trim(); // UID বা GID আর্গুমেন্ট
  
  if (!cmdRaw) {
    return res.json({ code: 400, message: "Missing 'cmd' query" });
  }

  // 🔑 ইন-মেমরি ক্যাশ থেকে ডেটা নিন
  const data = dataCache.teacherTrack;
  const groupMap = dataCache.groupMap;

  if (!data || !groupMap) {
    return res.json({ code: 500, message: "Teacher or Group data cache not initialized." });
  }

  // --- /baby top-t (শিক্ষক পরিসংখ্যান) ---
  if (cmdRaw === 'top-t') {
    
    // 2. /baby top-t [uid] (নির্দিষ্ট শিক্ষক) ⬅️ এই লজিকটি কার্যকর হবে
    if (arg) {
        const user = data[arg];
        if (!user) {
          return res.json({ code: 404, message: `User ID '${arg}' not found.` });
        }
        // ✅ শুধুমাত্র নির্দিষ্ট ইউজারের তথ্য ফেরত দেওয়া হচ্ছে
        return res.json({
          code: 200,
          message: `👤 **${user.name}** (${arg}) has taught ${user.count} times.`,
          isSingleUser: true // নিশ্চিত করার জন্য
        });
    }

    // 1. /baby top-t (শীর্ষ শিক্ষক) ⬅️ আর্গুমেন্ট না থাকলে এই লজিকটি চলবে
    const topTeachers = Object.entries(data)
      .sort(([, a], [, b]) => b.count - a.count)
      .map(([uid, info], i) => `${i + 1}. ${info.name} (${uid}) - ${info.count} teaches`);

    return res.json({
      code: 200,
      message: "👤 Top Teachers:\n" + topTeachers.join("\n"),
      teachers: topTeachers,
      isSingleUser: false
    });
  }

  // --- /baby top-g (গ্রুপ পরিসংখ্যান) ---
  if (cmdRaw === 'top-g') {
    
    // 2. /baby top-g [gid] (নির্দিষ্ট গ্রুপ)
    if (arg) {
        const groupID = arg;
        const members = [];
        let total = 0;

        for (const [uid, info] of Object.entries(data)) {
          const count = info.groups?.[groupID] || 0;
          if (count > 0) {
            members.push(`${info.name} (${uid}) - ${count} teaches`);
            total += count;
          }
        }

        const groupName = groupMap[groupID] || `Group ${groupID}`;
        
        if (members.length === 0) {
          return res.json({ code: 404, message: `No teaching data found for group '${groupName}'.` });
        }
        
        // ✅ ইউজারের টিচিং ডেটা সহ বিস্তারিত তথ্য ফেরত দেওয়া হচ্ছে
        return res.json({
          code: 200,
          message: `📌 Group ${groupName}`, // শুধুমাত্র গ্রুপ নেম
          members: members.sort(), // নাম অনুসারে সাজানো যেতে পারে
          total: total,
          // বট মডিউল এই ৩টি ডেটা ব্যবহার করে ডিসপ্লে তৈরি করবে
        });
    }

    // 1. /baby top-g (শীর্ষ গ্রুপ)
    const groupStats = {};

    for (const user of Object.values(data)) {
      const groups = user.groups || {};
      for (const [gid, count] of Object.entries(groups)) {
        groupStats[gid] = (groupStats[gid] || 0) + count;
      }
    }

    const sortedGroups = Object.entries(groupStats)
      .sort(([, a], [, b]) => b - a)
      .map(([gid, count], i) => {
        const name = groupMap[gid] || `Group ${gid}`;
        return `${i + 1}. ${name} (${gid}) - ${count} teaches`;
      });

    return res.json({
      code: 200,
      message: "👥 Group Stats:\n" + sortedGroups.join("\n"),
      groups: sortedGroups
    });
  }

  return res.json({ code: 400, message: "Invalid command." });
}
