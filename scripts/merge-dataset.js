// scripts/merge-dataset.js — duplicate প্রশ্নের entries merge করা
// একই canonical প্রশ্নের (normalized শব্দ + emoji) সব entry একসঙ্গে করে
// প্রথম ask ধরে রেখে সব unique উত্তর এক entry-তে আনে।
//
// ব্যবহার:
//   node scripts/merge-dataset.js --dry-run
//   node scripts/merge-dataset.js
//   node scripts/merge-dataset.js --force   (পুরোনো .bak থাকলে overwrite)
//
// মূল ফাইল বদলানোর আগে lib/assets/simsimi.json.bak-তে কপি রাখা হয়।

import fs from 'fs-extra';
import path from 'path';
import { fileURLToPath } from 'url';
import { canonicalMatchKey } from '../lib/normalize.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.join(__dirname, '..');

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const force = args.has('--force');

function getArgValue(name, fallback) {
  const argv = process.argv.slice(2);
  const index = argv.indexOf(name);
  return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback;
}

const inputFile = path.resolve(rootDir, getArgValue('--input', 'lib/assets/simsimi.json'));
const outputFile = path.resolve(rootDir, getArgValue('--output', inputFile));
const backupFile = `${inputFile}.bak`;

const raw = JSON.parse(await fs.readFile(inputFile, 'utf-8'));
if (!Array.isArray(raw)) {
  throw new Error(`Dataset must be a JSON array: ${inputFile}`);
}

const groups = new Map();
let skippedNoKey = 0;
let inputAnswers = 0;

for (const entry of raw) {
  const ask = String(entry?.ask ?? '');
  const key = canonicalMatchKey(ask);
  if (!key) {
    skippedNoKey += 1;
    continue;
  }

  let group = groups.get(key);
  if (!group) {
    group = {
      ask,
      ans: [],
      seenAnswers: new Set(),
      entries: 0
    };
    groups.set(key, group);
  }
  group.entries += 1;

  const answers = Array.isArray(entry?.ans) ? entry.ans : [];
  inputAnswers += answers.length;
  for (const value of answers) {
    const answer = typeof value === 'string' ? value : String(value ?? '');
    if (!answer.trim() || group.seenAnswers.has(answer)) continue;
    group.seenAnswers.add(answer);
    group.ans.push(answer);
  }
}

const merged = [...groups.values()].map(({ ask, ans }) => ({ ask, ans }));
const uniqueAnswers = merged.reduce((sum, entry) => sum + entry.ans.length, 0);

const stats = {
  mode: dryRun ? 'dry-run' : 'write',
  inputFile,
  outputFile,
  inputEntries: raw.length,
  outputEntries: merged.length,
  skippedNoKey,
  inputAnswers,
  uniqueAnswers,
  duplicateEntriesRemoved: raw.length - merged.length - skippedNoKey
};
console.log(JSON.stringify(stats, null, 2));

if (dryRun) {
  process.exit(0);
}

if (outputFile === inputFile && await fs.pathExists(backupFile) && !force) {
  throw new Error(`Backup already exists: ${backupFile}. Use --force to overwrite it.`);
}

if (outputFile === inputFile) {
  await fs.copyFile(inputFile, backupFile);
  console.log(`✅ Original backup saved: ${backupFile}`);
}

const tmpFile = `${outputFile}.tmp-${process.pid}-${Date.now()}`;
await fs.writeJson(tmpFile, merged, { spaces: 2 });
await fs.rename(tmpFile, outputFile);
console.log(`✅ Merged dataset written: ${outputFile} (${merged.length} entries)`);
