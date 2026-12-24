// lib/baby.js (Express API সার্ভারের ফাইল)

import { dataCache } from '../config.js';
import { paramString } from "./params.js";

export default async function (req, res) {
  try {
    const cmdRaw = paramString(req.query.cmd, 100).toLowerCase().trim();
    const arg = paramString(req.query.arg, 200).trim();

    if (!cmdRaw) {
      return res.json({ code: 400, message: "Missing 'cmd' query" });
    }

    const data = dataCache.teacherTrack;
    const groupMap = dataCache.groupMap;

    if (!data || !groupMap) {
      return res.json({ code: 500, message: "Teacher or Group data cache not initialized." });
    }

    // --- /baby top-t (শিক্ষক পরিসংখ্যান) ---
    if (cmdRaw === 'top-t') {
      if (arg) {
        const user = data[arg];
        if (!user) {
          return res.json({ code: 404, message: `User ID '${arg}' not found.` });
        }
        return res.json({
          code: 200,
          message: `👤 **${user.name}** (${arg}) has taught ${user.count || 0} times.`,
          isSingleUser: true
        });
      }

      const topTeachers = Object.entries(data)
        .sort(([, a], [, b]) => (b?.count || 0) - (a?.count || 0))
        .map(([uid, info], i) => `${i + 1}. ${info?.name || "Unknown"} (${uid}) - ${info?.count || 0} teaches`);

      return res.json({
        code: 200,
        message: "👤 Top Teachers:\n" + topTeachers.join("\n"),
        teachers: topTeachers,
        isSingleUser: false
      });
    }

    // --- /baby top-g (গ্রুপ পরিসংখ্যান) ---
    if (cmdRaw === 'top-g') {
      if (arg) {
        const groupID = arg;
        const members = [];
        let total = 0;

        for (const [uid, info] of Object.entries(data)) {
          const count = Number(info?.groups?.[groupID] || 0);
          if (count > 0) {
            members.push(`${info?.name || "Unknown"} (${uid}) - ${count} teaches`);
            total += count;
          }
        }

        const groupName = groupMap[groupID] || `Group ${groupID}`;
        if (members.length === 0) {
          return res.json({ code: 404, message: `No teaching data found for group '${groupName}'.` });
        }

        return res.json({
          code: 200,
          message: `📌 Group ${groupName}`,
          members: members.sort(),
          total
        });
      }

      const groupStats = {};
      for (const user of Object.values(data)) {
        const groups = user?.groups || {};
        for (const [gid, count] of Object.entries(groups)) {
          groupStats[gid] = (groupStats[gid] || 0) + (Number(count) || 0);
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
  } catch (err) {
    console.error("Error in /baby route:", err);
    return res.json({ code: 500, message: "Internal Server Error" });
  }
}
