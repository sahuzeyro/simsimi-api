// lib/delete.js — legacy admin delete (পুরোনো GET ব্যবহার + POST দুটোই চলে)
// নির্দিষ্ট প্রশ্নের একটি উত্তর মুছে; শেষ উত্তর হলে পুরো entry মুছে যায়।

import { scheduleAtomicJson } from "./persist.js";
import { dataCache, filePaths } from '../config.js';
import { requireAdminLegacy } from "./adminAuth.js";
import { syncReplaceEntry } from "./db.js";
import { canonicalMatchKey } from "./normalize.js";
import { getParam } from "./params.js";
import { invalidateSearchIndex } from "./sim.js";
import { invalidateMainExactMap } from "./autolearn.js";

export default async function(req, res) {
  if (!requireAdminLegacy(req, res)) return;

  const ask = getParam(req, "ask").toLowerCase().trim();
  const ansRaw = getParam(req, "ans").trim();
  const ans = ansRaw.toLowerCase();

  if (!ask || !ans) {
    return res.jsonp({
      code: 400,
      message: "Missing parameters! Required: ask & ans",
      author: "Mohammad Imran"
    });
  }
  if (ask.length > 300 || ansRaw.length > 500) {
    return res.jsonp({
      code: 400,
      message: "Parameters too long (ask max 300 chars, ans max 500 chars)!",
      author: "Mohammad Imran"
    });
  }

  try {
    const data = dataCache.simsimi;
    const filePath = filePaths.dataFile;
    const askKey = canonicalMatchKey(ask);
    const item = data.find(entry => canonicalMatchKey(entry.ask || "") === askKey);

    if (!item) {
      return res.jsonp({
        code: 404,
        message: "Question not found!",
        author: "Mohammad Imran"
      });
    }

    const index = item.ans.findIndex(a => String(a).toLowerCase() === ans);
    if (index === -1) {
      return res.jsonp({
        code: 404,
        message: `Answer "${ansRaw}" not found under this question!`,
        author: "Mohammad Imran"
      });
    }

    const beforeAns = [...item.ans];
    const beforeAsk = item.ask;
    const removedAnswer = item.ans[index];
    item.ans.splice(index, 1);

    const fullyRemoved = item.ans.length === 0;
    if (fullyRemoved) {
      const itemIndex = data.indexOf(item);
      data.splice(itemIndex, 1);
    }

    // 🗄️ SQLite DB sync (আগে — এটাই মূল ডাটাবেস)
    try {
      syncReplaceEntry(beforeAsk, beforeAns, fullyRemoved ? null : item.ans);
    } catch (dbErr) {
      console.error("⚠️ SQLite sync failed in delete route:", dbErr.message);
    }

    // 💾 JSON export পেছনে atomic ভাবে লেখা হবে
    scheduleAtomicJson(filePath, data);
    invalidateSearchIndex();
    invalidateMainExactMap();

    return res.jsonp({
      code: 200,
      message: `✅ Reply "${removedAnswer}" removed from "${ask}". ` +
               (fullyRemoved ? "Question was fully removed." : ""),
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
