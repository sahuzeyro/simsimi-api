// backup.js — scheduled ZIP backups with rotation
import fs from 'fs-extra';
import path from 'path';
import archiver from 'archiver';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BACKUP_DIR = path.join(__dirname, 'backups');
const ASSETS_DIR = path.join(__dirname, 'lib', 'assets');
const BACKUP_PREFIX = 'simsimi_backup_';

const FILES_TO_BACKUP = [
    'simsimi.json',
    'simsimi.db',
    'unmatched.json',
    'pendingTeach.json',
    'teacherTrack.json',
    'groupMap.json'
];

const INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;
const BACKUP_KEEP = Math.min(30, Math.max(1, parseInt(process.env.BACKUP_KEEP, 10) || 7));
const BACKUP_MIN_INTERVAL_MS = Math.max(
    0,
    (parseFloat(process.env.BACKUP_MIN_INTERVAL_HOURS || '24') || 0) * 60 * 60 * 1000
);

function listBackupFiles() {
    if (!fs.existsSync(BACKUP_DIR)) return [];
    return fs.readdirSync(BACKUP_DIR)
        .filter((name) => name.startsWith(BACKUP_PREFIX) && name.toLowerCase().endsWith('.zip'))
        .map((name) => {
            const filePath = path.join(BACKUP_DIR, name);
            try {
                const stat = fs.statSync(filePath);
                return { name, filePath, mtimeMs: stat.mtimeMs };
            } catch {
                return null;
            }
        })
        .filter(Boolean)
        .sort((a, b) => (b.mtimeMs - a.mtimeMs) || b.name.localeCompare(a.name));
}

async function pruneBackups() {
    const files = listBackupFiles();
    const stale = files.slice(BACKUP_KEEP);
    for (const file of stale) {
        try {
            await fs.remove(file.filePath);
            console.log(`🧹 Removed old backup: ${file.name}`);
        } catch (err) {
            console.error(`⚠️ Could not remove old backup ${file.name}:`, err.message);
        }
    }
}

async function createBackup() {
    try {
        await fs.ensureDir(BACKUP_DIR);

        const timestamp = new Date()
            .toISOString()
            .replace(/:/g, '-')
            .split('.')[0];

        const outputFilePath = path.join(
            BACKUP_DIR,
            `${BACKUP_PREFIX}${timestamp}.zip`
        );

        const output = fs.createWriteStream(outputFilePath);
        const archive = archiver('zip', {
            zlib: { level: 9 }
        });

        const completion = new Promise((resolve, reject) => {
            output.on('close', resolve);
            output.on('error', reject);
            archive.on('error', reject);
        });
        completion.catch(() => {});

        archive.on('warning', function (err) {
            if (err.code !== 'ENOENT') {
                console.error('Archive Warning:', err);
            }
        });

        archive.pipe(output);

        FILES_TO_BACKUP.forEach(fileName => {
            const filePath = path.join(ASSETS_DIR, fileName);
            if (fs.existsSync(filePath)) {
                archive.file(filePath, { name: fileName });
            } else {
                console.log(`\n⚠️ File not found: ${fileName}. Skipping backup.`);
            }
        });

        await archive.finalize();
        await completion;

        console.log(
            `\n💾 ✅ Data Backup Successful: ${path.basename(outputFilePath)}`
        );
        await pruneBackups();
        return outputFilePath;
    } catch (error) {
        console.error('❌ Backup Failed:', error);
        return null;
    }
}

async function createBackupIfNeeded() {
    const [latest] = listBackupFiles();
    if (latest && BACKUP_MIN_INTERVAL_MS > 0 && Date.now() - latest.mtimeMs < BACKUP_MIN_INTERVAL_MS) {
        console.log(`\n⏳ Skipping startup backup; latest backup is recent (${latest.name}).`);
        await pruneBackups();
        return latest.filePath;
    }
    return createBackup();
}

export function startBackupScheduler() {
    console.log(
        `\n⏳ Starting backup scheduler. Interval: 7 days. Keeping last ${BACKUP_KEEP} backups.`
    );

    createBackupIfNeeded();
    setInterval(createBackup, INTERVAL_MS);
}
