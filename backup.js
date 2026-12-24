// backup.js
import fs from 'fs-extra';
import path from 'path';
import archiver from 'archiver';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ✅ ফাইল পাথ এবং ফোল্ডার সেটআপ
const BACKUP_DIR = path.join(__dirname, 'backups');
const ASSETS_DIR = path.join(__dirname, 'lib', 'assets');

const FILES_TO_BACKUP = [
    'simsimi.json',
    'teacherTrack.json',
    'groupMap.json'
];

// ⏰ ব্যাকআপ ইন্টারভ্যাল (7 দিন)
const INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;

async function createBackup() {
    try {
        await fs.ensureDir(BACKUP_DIR);

        const timestamp = new Date()
            .toISOString()
            .replace(/:/g, '-')
            .split('.')[0];

        const outputFilePath = path.join(
            BACKUP_DIR,
            `simsimi_backup_${timestamp}.zip`
        );

        const output = fs.createWriteStream(outputFilePath);
        const archive = archiver('zip', {
            zlib: { level: 9 }
        });

        output.on('close', function () {
            console.log(
                `\n💾 ✅ Data Backup Successful: ${archive.pointer()} total bytes to ${path.basename(outputFilePath)}`
            );
        });

        archive.on('warning', function (err) {
            if (err.code !== 'ENOENT') {
                console.error('Archive Warning:', err);
            }
        });

        archive.on('error', function (err) {
            console.error('❌ Archive Error:', err);
        });

        archive.pipe(output);

        // 📦 ফাইলগুলো ZIP-এ যোগ করা
        FILES_TO_BACKUP.forEach(fileName => {
            const filePath = path.join(ASSETS_DIR, fileName);

            if (fs.existsSync(filePath)) {
                archive.file(filePath, {
                    name: fileName
                });
            } else {
                console.log(
                    `\n⚠️ File not found: ${fileName}. Skipping backup.`
                );
            }
        });

        await archive.finalize();

    } catch (error) {
        console.error('❌ Backup Failed:', error);
    }
}

export function startBackupScheduler() {
    console.log(
        `\n⏳ Starting backup scheduler. Interval: 7 days.`
    );

    // 🚀 প্রথম ব্যাকআপটি তাৎক্ষণিকভাবে নেওয়া হবে
    createBackup();

    // 🔄 প্রতি 7 দিন পর পর ব্যাকআপ নেওয়া হবে
    setInterval(createBackup, INTERVAL_MS);
}