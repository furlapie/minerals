// scripts/optimize-images.js
// originals/{box}.{number}.*           ->  src/images/the_collection/
// originals/second/{box}.{number}.*    ->  src/images/second/   (one folder for each other collection in catalogs.json)
//     thumb/{name}.jpg     600px   catalog cards, hover preview, related, prev / next
//     display/{name}.jpg   1800px  main photo on the specimen page
//     large/{name}.jpg     5000px  full-screen viewer
// (longest edge; smaller originals are never enlarged)
//
// node scripts/optimize-images.js            normal run (skips up-to-date files)
// node scripts/optimize-images.js --dry      list what would be done
// node scripts/optimize-images.js --force    regenerate everything

const fs    = require('fs');
const path  = require('path');
const sharp = require('sharp');

const ROOT = path.join(__dirname, '..');
const catalogs = require('../src/_data/catalogs.json');   // see lib/catalogs.js

const DRY   = process.argv.includes('--dry');
const FORCE = process.argv.includes('--force');

const SIZES = [
  { name: 'large',   edge: 5000, quality: 85 },
  { name: 'display', edge: 1800, quality: 82 },
  { name: 'thumb',   edge: 600,  quality: 80 },
];

const READABLE = /\.(jpe?g|png|webp|avif|gif|tiff?)$/i;

const kb = n => (n / 1024).toFixed(0).padStart(6) + ' KB';
const outPath = (tier, base) => path.join(tier.dir, base + '.jpg');

async function main() {
  for (const { id, main } of catalogs) await optimize(id, path.join(ROOT, 'originals', main ? '' : id));
}

async function optimize(id, SRC) {
  const TIERS = SIZES.map(size => ({ ...size, dir: path.join(ROOT, 'src', 'images', id, size.name) }));

  if (!fs.existsSync(SRC)) {
    console.log(`${id}: no folder with originals. Skipping image optimization.`);
    return;
  }

  const all   = fs.readdirSync(SRC, { withFileTypes: true }).filter(f => f.isFile() && !f.name.startsWith('.')).map(f => f.name).sort();
  const files = all.filter(f => READABLE.test(f));
  for (const f of all) {
    if (!READABLE.test(f)) console.warn(`WARNING: ${f} is not a format this script can read, so it gets no photo. Export it as JPG.`);
  }

  if (files.length === 0) {
    console.log(`${id}: no originals. Skipping image optimization.`);
    return;
  }

  console.log(`${DRY ? '[dry run] ' : ''}Found ${files.length} original(s) in ${SRC}\n`);

  if (!DRY) TIERS.forEach(t => fs.mkdirSync(t.dir, { recursive: true }));

  const totals = Object.fromEntries(TIERS.map(t => [t.name, 0]));
  let processed = 0, skipped = 0;

  for (const file of files) {
    const inPath = path.join(SRC, file);
    const base   = path.basename(file, path.extname(file));
    const inTime = fs.statSync(inPath).mtimeMs;

    // Which sizes are missing or older than the original?
    const todo = TIERS.filter(t => {
      const out = outPath(t, base);
      return FORCE || !fs.existsSync(out) || fs.statSync(out).mtimeMs < inTime;
    });
    if (!todo.length) { skipped++; continue; }

    if (DRY) { console.log(`${file.padEnd(20)} -> ${todo.map(t => t.name).join(', ')}`); continue; }

    try {
      // rotate() applies the orientation the camera stored in the file
      const original = sharp(inPath, { failOn: 'none', sequentialRead: true }).rotate();
      const line = [];

      for (const t of todo) {
        const out = outPath(t, base);
        const tmp = out + '.tmp';
        await original.clone()
          .resize({ width: t.edge, height: t.edge, fit: 'inside', withoutEnlargement: true })
          .flatten({ background: '#ffffff' })   // JPG has no transparency
          .jpeg({ quality: t.quality, mozjpeg: true, progressive: true })
          .toFile(tmp);
        fs.renameSync(tmp, out);
        const size = fs.statSync(out).size;
        totals[t.name] += size;
        line.push(`${t.name} ${kb(size)}`);
      }
      processed++;
      console.log(`${file.padEnd(20)} ${line.join('   ')}`);
    } catch (err) {
      console.error(`FAILED ${file}:`, err.message);
    }
  }

  if (!DRY) {
    console.log(`\nDone. ${processed} processed, ${skipped} already up to date.`);
    for (const t of TIERS) console.log(`  ${t.name.padEnd(8)} ${(totals[t.name] / 1048576).toFixed(1)} MB (this run)`);
  }
}

main();
