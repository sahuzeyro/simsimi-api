// lib/edit.js — legacy admin edit (পুরোনো GET ব্যবহার + POST দুটোই চলে)
// Body (JSON) অথবা query থেকে ask/old/new নেওয়া হয়; auth session/header/query key দিয়ে হয়।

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

  const ask = getParam(req, "ask").toLowerCase();
  const oldReplyRaw = getParam(req, "old").trim();
  const newReplyRaw = getParam(req, "new").trim();
  const oldReply = oldReplyRaw.toLowerCase();

  if (!ask || !oldReply || !newReplyRaw) {
    return res.jsonp({
      code: 400,
      message: "Missing parameters! Required: ask, old, new",
      author: "Mohammad Imran"
    });
  }
  if (ask.length > 300 || oldReplyRaw.length > 500 || newReplyRaw.length > 500) {
    return res.jsonp({
      code: 400,
      message: "Parameters too long (ask max 300 chars, answers max 500 chars)!",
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

    const index = item.ans.findIndex(ans => String(ans).toLowerCase() === oldReply);
    if (index === -1) {
      return res.jsonp({
        code: 404,
        message: `Old reply not found under this question! (Searched for: ${oldReplyRaw})`,
        author: "Mohammad Imran"
      });
    }

    const beforeAns = [...item.ans];
    item.ans[index] = newReplyRaw;

    // 🗄️ SQLite DB sync (আগে — এটাই মূল ডাটাবেস)
    try {
      syncReplaceEntry(item.ask, beforeAns, item.ans);
    } catch (dbErr) {
      console.error("⚠️ SQLite sync failed in edit route:", dbErr.message);
    }

    // 💾 JSON export পেছনে atomic ভাবে লেখা হবে
    scheduleAtomicJson(filePath, data);
    invalidateSearchIndex();
    invalidateMainExactMap();

    return res.jsonp({
      code: 200,
      message: "✅ Reply updated successfully!",
      ask,
      from: oldReply,
      to: newReplyRaw,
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
