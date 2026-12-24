// config.js

import fs from 'fs-extra';
import path from 'path';
import { fileURLToPath } from 'url';
import { dbFilePath, dbCount, loadEntriesFromDb, importEntries } from "./lib/db.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ধরে নিচ্ছি assets ফোল্ডারটি আপনার index.js এর সাপেক্ষে ঠিক জায়গায় আছে
const assetsDir = path.join(__dirname, "lib", "assets"); 
// আপনার সার্ভার স্ট্রাকচার অনুযায়ী এটি পরিবর্তন হতে পারে, যেমন: path.join(__dirname, "assets");

// 🔑 ডেটা ক্যাশ এবং ফাইল পাথ
export const dataCache = {};

export const filePaths = {
    dataFile: path.join(assetsDir, "simsimi.json"),
    dbFile: dbFilePath,
    unmatchedFile: path.join(assetsDir, "unmatched.json"),
    pendingTeachFile: path.join(assetsDir, "pendingTeach.json"),
    teacherTrackFile: path.join(assetsDir, "teacherTrack.json"),
    groupMapFile: path.join(assetsDir, "groupMap.json")
};

// 🚀 ডেটা লোড করার ফাংশন
export async function loadCache() {
    try {
        // 🗄️ SQLite DB থাকলে সেখান থেকে load; না থাকলে পুরোনো JSON থেকে DB তৈরি (migration)
        let loadedFromDb = false;
        if (fs.existsSync(filePaths.dbFile)) {
            try {
                if (dbCount() > 0) {
                    dataCache.simsimi = loadEntriesFromDb();
                    loadedFromDb = true;
                }
            } catch (dbErr) {
                console.error("⚠️ SQLite load failed, JSON থেকে load করা হচ্ছে:", dbErr.message);
            }
        }
        if (!loadedFromDb) {
            dataCache.simsimi = fs.existsSync(filePaths.dataFile) ? JSON.parse(await fs.readFile(filePaths.dataFile, 'utf-8')) : [];
            if (dataCache.simsimi.length > 0) {
                try {
                    importEntries(dataCache.simsimi);
                    console.log(`🗄️ SQLite database created from JSON (${dataCache.simsimi.length} entries).`);
                } catch (migErr) {
                    // DB তৈরি fail হলেও JSON data দিয়েই server চলবে
                    console.error("⚠️ SQLite migration failed, JSON দিয়েই চলছে:", migErr.message);
                }
            }
        }

        dataCache.teacherTrack = fs.existsSync(filePaths.teacherTrackFile) ? JSON.parse(await fs.readFile(filePaths.teacherTrackFile, 'utf-8')) : {};
        dataCache.groupMap = fs.existsSync(filePaths.groupMapFile) ? JSON.parse(await fs.readFile(filePaths.groupMapFile, 'utf-8')) : {};
        // 📝 উত্তর না থাকা প্রশ্নের log
        dataCache.unmatched = fs.existsSync(filePaths.unmatchedFile) ? JSON.parse(await fs.readFile(filePaths.unmatchedFile, 'utf-8')) : {};
        // ⏳ Auto Learning pending জোড়া (Admin approve ছাড়া মূল ডাটাবেসে যাবে না)
        dataCache.pendingTeach = fs.existsSync(filePaths.pendingTeachFile) ? JSON.parse(await fs.readFile(filePaths.pendingTeachFile, 'utf-8')) : [];
        if (!Array.isArray(dataCache.pendingTeach)) dataCache.pendingTeach = [];
        return true;
    } catch (err) {
        console.error("❌ Failed to load SimSimi data:", err);
        return false;
    }
}
