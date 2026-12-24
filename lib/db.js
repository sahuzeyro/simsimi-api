// lib/db.js — SQLite database (Node built-in node:sqlite, কোনো package লাগবে না)
// পুরোনো simsimi.json মুছে ফেলা হচ্ছে না — সেটাই source/backup, DB তার smart কপি।
// DB ফাইল: lib/assets/simsimi.db (প্রথম startup-এ JSON থেকে তৈরি হয়)

import { DatabaseSync } from "node:sqlite";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const dbFilePath = path.join(__dirname, "assets", "simsimi.db");

let db = null;

export function closeDb() {
  if (db) {
    try { db.close(); } catch { /* ignore */ }
    db = null;
  }
}

export function openDb() {
  if (db) return db;
  db = new DatabaseSync(dbFilePath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ask TEXT NOT NULL,
      ask_lower TEXT NOT NULL,
      ans_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_entries_ask_lower ON entries(ask_lower);
  `);
  return db;
}

export function dbCount() {
  const row = openDb().prepare("SELECT COUNT(*) AS c FROM entries").get();
  return Number(row.c);
}

// DB থেকে সব entry পড়া — [{ask, ans:[...]}, ...] আকারে (JSON-এর মতোই)
export function loadEntriesFromDb() {
  const rows = openDb().prepare("SELECT ask, ans_json FROM entries ORDER BY id ASC").all();
  return rows.map((r) => ({ ask: r.ask, ans: JSON.parse(r.ans_json) }));
}

// JSON থেকে DB-তে import (transaction — মাঝখানে fail হলে কিছুই আধা জমবে না)
export function importEntries(entries) {
  const database = openDb();
  const insert = database.prepare(
    "INSERT INTO entries (ask, ask_lower, ans_json) VALUES (?, ?, ?)"
  );
  database.exec("BEGIN");
  try {
    for (const entry of entries) {
      insert.run(
        entry.ask,
        String(entry.ask).toLowerCase(),
        JSON.stringify(entry.ans || [])
      );
    }
    database.exec("COMMIT");
  } catch (err) {
    database.exec("ROLLBACK");
    throw err;
  }
}

// একটি entry-র row খোঁজা: আগে ask+ans_json মিলিয়ে, তারপর শুধু ask মিলিয়ে
function findEntryId(database, askExact, beforeAns) {
  const candidates = [];
  if (beforeAns) candidates.push([askExact, JSON.stringify(beforeAns)]);
  candidates.push([askExact, null]);

  for (const [ask, ansJson] of candidates) {
    let row;
    if (ansJson !== null) {
      row = database.prepare(
        "SELECT id FROM entries WHERE ask = ? AND ans_json = ? ORDER BY id ASC LIMIT 1"
      ).get(ask, ansJson);
    } else {
      row = database.prepare(
        "SELECT id FROM entries WHERE ask = ? ORDER BY id ASC LIMIT 1"
      ).get(ask);
    }
    if (row) return row.id;
  }
  // শেষ চেষ্টা: lowercase ask দিয়ে
  const lower = String(askExact).toLowerCase();
  let row = null;
  if (beforeAns) {
    row = database.prepare(
      "SELECT id FROM entries WHERE ask_lower = ? AND ans_json = ? ORDER BY id ASC LIMIT 1"
    ).get(lower, JSON.stringify(beforeAns));
    if (row) return row.id;
  }
  row = database.prepare(
    "SELECT id FROM entries WHERE ask_lower = ? ORDER BY id ASC LIMIT 1"
  ).get(lower);
  return row ? row.id : null;
}

// Teach/Edit/Delete-এর পর DB sync করা
// beforeAns: বদলানোর আগের ans array (নতুন entry হলে null)
// afterAns: বদলানোর পরের ans array (পুরো entry মুছে গেলে null)
export function syncReplaceEntry(askExact, beforeAns, afterAns) {
  syncUpsertEntry(askExact, beforeAns, askExact, afterAns);
}

// Admin data management-এর জন্য: প্রশ্ন বদল (rename) সহ sync করা
// oldAsk/beforeAns দিয়ে পুরোনো row খোঁজা হয়; newAns null হলে row মুছে যাবে
export function syncUpsertEntry(oldAsk, beforeAns, newAsk, newAns) {
  const database = openDb();
  const id = findEntryId(database, oldAsk, beforeAns);

  if (id === null) {
    // DB-তে নেই (যেমন DB তৈরি হওয়ার পর নতুন teach) — নতুন row বসাও
    if (newAns) {
      database.prepare(
        "INSERT INTO entries (ask, ask_lower, ans_json) VALUES (?, ?, ?)"
      ).run(newAsk, String(newAsk).toLowerCase(), JSON.stringify(newAns));
    }
    return;
  }

  if (newAns === null) {
    database.prepare("DELETE FROM entries WHERE id = ?").run(id);
  } else {
    database.prepare("UPDATE entries SET ask = ?, ask_lower = ?, ans_json = ? WHERE id = ?")
      .run(newAsk, String(newAsk).toLowerCase(), JSON.stringify(newAns), id);
  }
}
