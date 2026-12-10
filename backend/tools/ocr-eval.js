const fs = require('node:fs');
const path = require('node:path');
const { extractTextDetailed, parseInvoiceFieldsFromText, terminateOcrWorker } = require('../src/services/ocrService');

function parseArgs(argv) {
  const args = { min: 0.8, scratch: path.join(__dirname, '.ocr-eval-scratch') };
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--dir' && argv[i + 1]) {
      args.dir = argv[++i];
    } else if (a === '--expected' && argv[i + 1]) {
      args.expected = argv[++i];
    } else if (a === '--min' && argv[i + 1]) {
      args.min = Number(argv[++i]);
    } else if (a === '--scratch' && argv[i + 1]) {
      args.scratch = argv[++i];
    } else if (!a.startsWith('--')) {
      positional.push(a);
    }
  }
  if (!args.dir && positional[0]) args.dir = positional[0];
  if (!args.expected && positional[1]) args.expected = positional[1];
  return args;
}

function getMimeType(filename) {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.pdf') return 'application/pdf';
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  return 'application/octet-stream';
}

function normalizeTextValue(val) {
  return String(val ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function compareField(field, expectedVal, actualVal) {
  if (typeof expectedVal === 'number') {
    const actualNum = Number(actualVal);
    if (!Number.isFinite(actualNum)) return false;
    return Math.abs(actualNum - expectedVal) < 0.01;
  }
  return normalizeTextValue(actualVal) === normalizeTextValue(expectedVal);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.dir || !opts.expected) {
    console.error('Usage: node tools/ocr-eval.js --dir <fixtures-dir> --expected <expected.json> [--min 0.8]');
    process.exit(2);
  }

  const fixturesDir = path.resolve(opts.dir);
  const expectedPath = path.resolve(opts.expected);
  const scratchDir = path.resolve(opts.scratch);

  fs.mkdirSync(scratchDir, { recursive: true });
  const expectedMap = JSON.parse(fs.readFileSync(expectedPath, 'utf8'));
  const files = Object.keys(expectedMap);

  if (files.length === 0) {
    console.error('Expected JSON contains no files.');
    process.exit(2);
  }

  let totalFields = 0;
  let passedFields = 0;
  let totalConfidence = 0;
  let totalDurationMs = 0;
  let imageCount = 0;
  let imageDurationMs = 0;

  for (const filename of files) {
    const filePath = path.join(fixturesDir, filename);
    const buffer = fs.readFileSync(filePath);
    const mimeType = getMimeType(filename);

    const start = Date.now();
    const extracted = await extractTextDetailed(buffer, mimeType);
    const parsed = parseInvoiceFieldsFromText(extracted.text || '');
    const elapsedMs = Date.now() - start;

    totalDurationMs += elapsedMs;
    totalConfidence += Number(extracted.confidence || 0);
    if (mimeType.startsWith('image/')) {
      imageCount += 1;
      imageDurationMs += elapsedMs;
    }

    fs.writeFileSync(
      path.join(scratchDir, `${filename}.txt`),
      `METHOD: ${extracted.method}\nCONFIDENCE: ${extracted.confidence}\nERROR: ${extracted.error || 'none'}\nELAPSED_MS: ${elapsedMs}\n${'='.repeat(60)}\n${extracted.text || ''}`,
      'utf8'
    );

    const expectedFields = expectedMap[filename];
    const rows = [];
    let filePassed = 0;
    const fileKeys = Object.keys(expectedFields);

    for (const key of fileKeys) {
      const exp = expectedFields[key];
      const act = parsed[key];
      const ok = compareField(key, exp, act);
      totalFields += 1;
      if (ok) {
        passedFields += 1;
        filePassed += 1;
      }
      rows.push({
        field: key,
        status: ok ? 'PASS' : 'FAIL',
        expected: exp,
        actual: act === undefined ? '(undefined)' : act === '' ? '(empty)' : act,
      });
    }

    console.log(`\n=== ${filename} | method=${extracted.method} | conf=${extracted.confidence}% | ${elapsedMs}ms | ${filePassed}/${fileKeys.length} ===`);
    if (extracted.error) console.log(`  ERROR: ${extracted.error}`);
    for (const r of rows) {
      console.log(`  [${r.status}] ${r.field.padEnd(16)} expected=${JSON.stringify(r.expected)} | actual=${JSON.stringify(r.actual)}`);
    }
  }

  const accuracy = totalFields > 0 ? passedFields / totalFields : 0;
  const avgConfidence = files.length > 0 ? totalConfidence / files.length : 0;
  const avgImageMs = imageCount > 0 ? Math.round(imageDurationMs / imageCount) : 0;

  console.log('\n' + '='.repeat(68));
  console.log(`OVERALL FIELD ACCURACY: ${(accuracy * 100).toFixed(1)}% (${passedFields}/${totalFields})`);
  console.log(`AVERAGE CONFIDENCE:     ${avgConfidence.toFixed(1)}%`);
  console.log(`TOTAL TIME:             ${totalDurationMs}ms (avg image: ${avgImageMs}ms)`);
  console.log(`RAW OCR TEXT WRITTEN TO: ${scratchDir}`);
  console.log('='.repeat(68));

  await terminateOcrWorker();

  if (accuracy < opts.min) {
    console.error(`FAIL: accuracy ${(accuracy * 100).toFixed(1)}% is below --min ${(opts.min * 100).toFixed(1)}%`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
