// config.js

import fs from 'fs-extra';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ধরে নিচ্ছি assets ফোল্ডারটি আপনার index.js এর সাপেক্ষে ঠিক জায়গায় আছে
const assetsDir = path.join(__dirname, "lib", "assets"); 
// আপনার সার্ভার স্ট্রাকচার অনুযায়ী এটি পরিবর্তন হতে পারে, যেমন: path.join(__dirname, "assets");

// 🔑 ডেটা ক্যাশ এবং ফাইল পাথ
export const dataCache = {}; 

export const filePaths = {
    dataFile: path.join(assetsDir, "simsimi.json"),
    teacherTrackFile: path.join(assetsDir, "teacherTrack.json"),
    groupMapFile: path.join(assetsDir, "groupMap.json")
};

// 🚀 ডেটা লোড করার ফাংশন
export async function loadCache() {
    try {
        dataCache.simsimi = fs.existsSync(filePaths.dataFile) ? JSON.parse(await fs.readFile(filePaths.dataFile, 'utf-8')) : [];
        dataCache.teacherTrack = fs.existsSync(filePaths.teacherTrackFile) ? JSON.parse(await fs.readFile(filePaths.teacherTrackFile, 'utf-8')) : {};
        dataCache.groupMap = fs.existsSync(filePaths.groupMapFile) ? JSON.parse(await fs.readFile(filePaths.groupMapFile, 'utf-8')) : {};
        return true;
    } catch (err) {
        console.error("❌ Failed to load SimSimi data:", err);
        return false;
    }
}
