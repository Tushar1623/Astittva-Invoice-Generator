const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  extractTextDetailed,
  parseInvoiceFieldsFromText,
  terminateOcrWorker,
} = require('../../src/services/ocrService');

const EVAL_DIR = path.join(__dirname, 'fixtures/eval');
const EXPECTED = JSON.parse(fs.readFileSync(path.join(EVAL_DIR, 'expected.json'), 'utf8'));

test.after(async () => {
  await terminateOcrWorker();
});

test('parseInvoiceFieldsFromText handles two-column header, Subtotal vs Final Total, and ¥ misread', () => {
  const sample = [
    'ASTITTVA MARKETING PVT. LTD. TAX INVOICE',
    'BILLTO INVOICE DETAILS',
    'NK Realtors Private Limited Invoice No. 006/11/26',
    'DN-52, PS Srijan Tech Park Invoice Date: 06-11-2026',
    'Client Name: Goutam Bhattacharya',
    'Project: Vayu',
    'Property / Unit: A-402',
    'a Description of Services | HSN/SAC | Taxable Amount',
    '1] Real Estate Brokerage Services | 997221 1,25,000.00',
    'Taxable Amount 1,25,000.00',
    'Subtotal 1,25,000.00',
    'CGST (9%) 11,250.00',
    'SGST (9%) 11,250.00',
    'Final Total ¥1,47,500.00',
  ].join('\n');

  const parsed = parseInvoiceFieldsFromText(sample);
  assert.equal(parsed.invoiceNumber, '006/11/26');
  assert.equal(parsed.invoiceDate, '2026-11-06');
  assert.equal(parsed.clientName, 'Goutam Bhattacharya');
  assert.equal(parsed.projectName, 'Vayu');
  assert.equal(parsed.flatNumber, 'A-402');
  assert.equal(parsed.taxableAmount, 125000);
  assert.equal(parsed.finalTotal, 147500);
});

test('parseInvoiceFieldsFromText handles multiline split labels, Rs. /- format, and OCR digits without mutating names', () => {
  const sample = [
    'Invoice Number',
    'o07/11/26',
    '14/11/2026',
    'Buyer Name',
    'Somdatta Roy',
    'Project Name',
    'Merlin Elements',
    'Unit',
    'B-901',
    'Taxable Base Rs. 2,00,000/-',
    'Subtotal Rs. 2,00,000.00',
    'Grand Total Rs. 2,36,000/-',
  ].join('\n');

  const parsed = parseInvoiceFieldsFromText(sample);
  assert.equal(parsed.invoiceNumber, '007/11/26');
  assert.equal(parsed.invoiceDate, '2026-11-14');
  assert.equal(parsed.clientName, 'Somdatta Roy');
  assert.equal(parsed.projectName, 'Merlin Elements');
  assert.equal(parsed.flatNumber, 'B-901');
  assert.equal(parsed.taxableAmount, 200000);
  assert.equal(parsed.finalTotal, 236000);
});

test('parseInvoiceFieldsFromText parses DD-Mon-YYYY, DD Month YYYY, and semicolon/pipe separators', () => {
  const sample = [
    'Inv #: 008/11/26',
    'Invoice Date: 22-Nov-2026',
    'Client Name: Aparajita Das',
    'Project: 21 Acres |',
    'Unit; T2-804 |',
    'Taxable Amount 1,03,448.00',
    'Final Total % 1,22,069.00',
  ].join('\n');

  const parsed = parseInvoiceFieldsFromText(sample);
  assert.equal(parsed.invoiceDate, '2026-11-22');
  assert.equal(parsed.projectName, '21 Acres');
  assert.equal(parsed.flatNumber, 'T2-804');
  assert.equal(parsed.taxableAmount, 103448);
  assert.equal(parsed.finalTotal, 122069);

  const monthWordSample = 'Invoice Date: 19 Nov 2026\nGrand Total Rs. 1,77,000';
  const parsed2 = parseInvoiceFieldsFromText(monthWordSample);
  assert.equal(parsed2.invoiceDate, '2026-11-19');
  assert.equal(parsed2.finalTotal, 177000);
});

test('contract test: extractTextDetailed and parseInvoiceFieldsFromText return expected keys/types', async () => {
  const emptyParsed = parseInvoiceFieldsFromText('');
  for (const key of ['invoiceNumber', 'invoiceDate', 'clientName', 'customerName', 'projectName', 'flatNumber', 'taxableAmount', 'finalTotal']) {
    assert.ok(Object.hasOwn(emptyParsed, key), `Missing contract key ${key}`);
  }

  const buf = fs.readFileSync(path.join(EVAL_DIR, '01-clean-digital.png'));
  const res = await extractTextDetailed(buf, 'image/png');
  assert.equal(typeof res.text, 'string');
  assert.equal(res.method, 'tesseract');
  assert.equal(typeof res.confidence, 'number');
  assert.equal(res.error, null);
});

test('regression: synthetic digital and scanned fixtures meet expected field values', async () => {
  for (const file of ['01-clean-digital.png', '02-serif-multiline.png', '03-mon-date-compact.png', '04-scanned-look.jpg']) {
    const ext = path.extname(file).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : 'image/jpeg';
    const buf = fs.readFileSync(path.join(EVAL_DIR, file));
    const res = await extractTextDetailed(buf, mime);
    const parsed = parseInvoiceFieldsFromText(res.text);
    const exp = EXPECTED[file];
    for (const [k, v] of Object.entries(exp)) {
      assert.equal(parsed[k], v, `${file} field ${k} mismatch`);
    }
  }
});
