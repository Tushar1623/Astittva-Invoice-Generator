const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const sharp = require('sharp');

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const OUT_DIR = path.join(__dirname, '../tests/unit/fixtures/eval');
const TMP_DIR = path.join(__dirname, '.ocr-eval-scratch/gen');

function buildInvoiceHtml({
  fontFamily = 'Arial, sans-serif',
  fontSize = '14px',
  bgColor = '#ffffff',
  textColor = '#111827',
  invoiceNumberLabel = 'Invoice No.',
  invoiceNumber = '006/11/26',
  dateLabel = 'Invoice Date',
  invoiceDate = '06-11-2026',
  customerName = 'NK Realtors Private Limited',
  clientLabel = 'Client Name',
  clientName = 'Goutam Bhattacharya',
  projectLabel = 'Project',
  projectName = 'Vayu',
  flatLabel = 'Property / Unit',
  flatNumber = 'A-402',
  taxableLabel = 'Taxable Amount',
  taxableText = '₹ 1,25,000.00',
  subtotalText = '₹ 1,25,000.00',
  cgstText = '₹ 11,250.00',
  sgstText = '₹ 11,250.00',
  totalLabel = 'Final Total',
  totalText = '₹ 1,47,500.00',
  splitLabelValue = false,
  twoColumn = true,
}) {
  const fieldBlock = (label, value) => splitLabelValue
    ? `<div class="field-stack"><div class="lbl">${label}</div><div class="val">${value}</div></div>`
    : `<div class="field-row"><span class="lbl">${label}:</span> <span class="val">${value}</span></div>`;

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 36px;
    background: ${bgColor};
    color: ${textColor};
    font-family: ${fontFamily};
    font-size: ${fontSize};
    line-height: 1.45;
  }
  .sheet {
    max-width: 820px;
    margin: 0 auto;
    border: 1.5px solid #334155;
    padding: 28px;
    background: ${bgColor};
  }
  .header {
    display: flex;
    justify-content: space-between;
    border-bottom: 2px solid #1e293b;
    padding-bottom: 14px;
    margin-bottom: 18px;
  }
  .company { font-size: 1.35em; font-weight: 800; letter-spacing: 0.02em; }
  .doc-title { font-size: 1.25em; font-weight: 700; text-transform: uppercase; }
  .cols {
    display: ${twoColumn ? 'grid' : 'block'};
    grid-template-columns: 1fr 1fr;
    gap: 20px;
    margin-bottom: 20px;
  }
  .box {
    border: 1px solid #94a3b8;
    padding: 12px 14px;
    margin-bottom: ${twoColumn ? '0' : '14px'};
  }
  .box-title {
    font-weight: 700;
    font-size: 0.9em;
    text-transform: uppercase;
    border-bottom: 1px solid #cbd5e1;
    padding-bottom: 4px;
    margin-bottom: 8px;
  }
  .field-row { margin-bottom: 5px; }
  .field-stack { margin-bottom: 8px; }
  .lbl { font-weight: 700; }
  table {
    width: 100%;
    border-collapse: collapse;
    margin: 16px 0;
  }
  th, td {
    border: 1px solid #64748b;
    padding: 8px 10px;
    text-align: left;
  }
  th { background: #e2e8f0; color: #0f172a; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .totals {
    width: 340px;
    margin-left: auto;
    border: 1px solid #64748b;
  }
  .totals td { border: 1px solid #cbd5e1; padding: 6px 10px; }
  .grand { font-weight: 800; font-size: 1.1em; background: #f1f5f9; }
</style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <div class="company">ASTITTVA MARKETING PVT. LTD.</div>
        <div>GSTIN: 19ABFCA7189M1ZV | State: 19 - West Bengal</div>
      </div>
      <div class="doc-title">Tax Invoice</div>
    </div>

    <div class="cols">
      <div class="box">
        <div class="box-title">Bill To</div>
        <div class="val"><strong>${customerName}</strong></div>
        <div>DN-52, PS Srijan Tech Park, Salt Lake, Kolkata</div>
        <div>GSTIN: 19AABCN7336G1ZC</div>
      </div>
      <div class="box">
        <div class="box-title">Invoice Details</div>
        ${fieldBlock(invoiceNumberLabel, invoiceNumber)}
        ${fieldBlock(dateLabel, invoiceDate)}
        ${fieldBlock(clientLabel, clientName)}
        ${fieldBlock(projectLabel, projectName)}
        ${fieldBlock(flatLabel, flatNumber)}
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>Description of Services</th>
          <th>HSN/SAC</th>
          <th class="num">${taxableLabel}</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>1</td>
          <td>Real Estate Brokerage Services for ${clientName} (${projectName}, Unit ${flatNumber})</td>
          <td>997221</td>
          <td class="num">${taxableText}</td>
        </tr>
      </tbody>
    </table>

    <table class="totals">
      <tr><td>${taxableLabel}</td><td class="num">${taxableText}</td></tr>
      <tr><td>Subtotal</td><td class="num">${subtotalText}</td></tr>
      <tr><td>CGST (9%)</td><td class="num">${cgstText}</td></tr>
      <tr><td>SGST (9%)</td><td class="num">${sgstText}</td></tr>
      <tr class="grand"><td>${totalLabel}</td><td class="num">${totalText}</td></tr>
    </table>
  </div>
</body>
</html>`;
}

function renderHtmlToPng(html, pngPath, width = 1000, height = 820) {
  const htmlPath = path.join(TMP_DIR, `${path.basename(pngPath, '.png')}.html`);
  fs.writeFileSync(htmlPath, html, 'utf8');
  execFileSync(CHROME_PATH, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    `--window-size=${width},${height}`,
    `--screenshot=${pngPath}`,
    `file:///${htmlPath.replace(/\\/g, '/')}`,
  ], { stdio: 'ignore' });
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(TMP_DIR, { recursive: true });

  // 1. Clean digital PNG (Astittva layout, DD-MM-YYYY, Indian formatting)
  const png1 = path.join(OUT_DIR, '01-clean-digital.png');
  renderHtmlToPng(buildInvoiceHtml({
    invoiceNumber: '006/11/26',
    invoiceDate: '06-11-2026',
    clientName: 'Goutam Bhattacharya',
    projectName: 'Vayu',
    flatNumber: 'A-402',
    taxableText: '₹ 1,25,000.00',
    subtotalText: '₹ 1,25,000.00',
    cgstText: '₹ 11,250.00',
    sgstText: '₹ 11,250.00',
    totalText: '₹ 1,47,500.00',
  }), png1);

  // 2. Serif font, split labels across lines, DD/MM/YYYY, Rs. format, Grand Total vs Subtotal
  const png2 = path.join(OUT_DIR, '02-serif-multiline.png');
  renderHtmlToPng(buildInvoiceHtml({
    fontFamily: 'Georgia, serif',
    fontSize: '12px',
    invoiceNumberLabel: 'Invoice Number',
    invoiceNumber: '007/11/26',
    dateLabel: 'Date',
    invoiceDate: '14/11/2026',
    clientLabel: 'Buyer Name',
    clientName: 'Somdatta Roy',
    projectLabel: 'Project Name',
    projectName: 'Merlin Elements',
    flatLabel: 'Unit',
    flatNumber: 'B-901',
    taxableLabel: 'Taxable Base',
    taxableText: 'Rs. 2,00,000/-',
    subtotalText: 'Rs. 2,00,000.00',
    cgstText: 'Rs. 18,000.00',
    sgstText: 'Rs. 18,000.00',
    totalLabel: 'Grand Total',
    totalText: 'Rs. 2,36,000/-',
    splitLabelValue: true,
    twoColumn: false,
  }), png2);

  // 3. Monospace / DD-Mon-YYYY / rounded total
  const png3 = path.join(OUT_DIR, '03-mon-date-compact.png');
  renderHtmlToPng(buildInvoiceHtml({
    fontFamily: '"Courier New", monospace',
    fontSize: '13px',
    invoiceNumberLabel: 'Inv #',
    invoiceNumber: '008/11/26',
    dateLabel: 'Invoice Date',
    invoiceDate: '22-Nov-2026',
    clientLabel: 'Client Name',
    clientName: 'Aparajita Das',
    projectLabel: 'Project',
    projectName: '21 Acres',
    flatLabel: 'Flat No',
    flatNumber: 'T2-804',
    taxableLabel: 'Taxable Amount',
    taxableText: '1,03,448.00',
    subtotalText: '1,22,068.64',
    cgstText: '9,310.32',
    sgstText: '9,310.32',
    totalLabel: 'Final Total',
    totalText: '₹ 1,22,069.00',
  }), png3);

  // 4. Scanned-look JPG: grey background, 2.5 deg rotation, JPEG compression
  const rawScanPng = path.join(TMP_DIR, '04-scan-raw.png');
  renderHtmlToPng(buildInvoiceHtml({
    bgColor: '#e2e5ea',
    textColor: '#1f2937',
    fontSize: '13px',
    invoiceNumberLabel: 'Invoice No',
    invoiceNumber: '009/11/26',
    dateLabel: 'Date',
    invoiceDate: '08-11-2026',
    clientLabel: 'Client Name',
    clientName: 'Rahul Chatterjee',
    projectLabel: 'Project',
    projectName: 'Solaris Joka',
    flatLabel: 'Flat',
    flatNumber: 'C-104',
    taxableLabel: 'Taxable Amount',
    taxableText: '₹ 85,000.00',
    subtotalText: '₹ 85,000.00',
    cgstText: '₹ 7,650.00',
    sgstText: '₹ 7,650.00',
    totalLabel: 'Final Total',
    totalText: '₹ 1,00,300.00',
  }), rawScanPng);

  await sharp(rawScanPng)
    .rotate(2.5, { background: '#d1d5db' })
    .blur(0.4)
    .jpeg({ quality: 68 })
    .toFile(path.join(OUT_DIR, '04-scanned-look.jpg'));

  // 5. Phone-photo-look JPG: small resolution, rotation/skew, shadow gradient overlay, low contrast
  const rawPhonePng = path.join(TMP_DIR, '05-phone-raw.png');
  renderHtmlToPng(buildInvoiceHtml({
    bgColor: '#ece9e1',
    textColor: '#374151',
    fontSize: '11px',
    invoiceNumberLabel: 'Invoice Number',
    invoiceNumber: '010/11/26',
    dateLabel: 'Invoice Date',
    invoiceDate: '19 Nov 2026',
    clientLabel: 'Buyer Name',
    clientName: 'Priya Sen',
    projectLabel: 'Project',
    projectName: 'Urbana',
    flatLabel: 'Unit',
    flatNumber: 'B-1203',
    taxableLabel: 'Taxable Amount',
    taxableText: 'Rs. 1,50,000',
    subtotalText: 'Rs. 1,50,000',
    cgstText: 'Rs. 13,500',
    sgstText: 'Rs. 13,500',
    totalLabel: 'Grand Total',
    totalText: 'Rs. 1,77,000',
  }), rawPhonePng, 760, 680);

  const shadowOverlay = Buffer.from(
    `<svg width="760" height="680">
      <defs>
        <linearGradient id="sh" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#000000" stop-opacity="0.30"/>
          <stop offset="55%" stop-color="#000000" stop-opacity="0.06"/>
          <stop offset="100%" stop-color="#000000" stop-opacity="0.22"/>
        </linearGradient>
      </defs>
      <rect width="760" height="680" fill="url(#sh)"/>
    </svg>`
  );

  await sharp(rawPhonePng)
    .composite([{ input: shadowOverlay, blend: 'multiply' }])
    .affine([[1, 0.03], [-0.02, 1]], { background: '#9ca3af' })
    .blur(0.6)
    .jpeg({ quality: 62 })
    .toFile(path.join(OUT_DIR, '05-phone-photo-look.jpg'));

  const expected = {
    '01-clean-digital.png': {
      invoiceNumber: '006/11/26',
      invoiceDate: '2026-11-06',
      clientName: 'Goutam Bhattacharya',
      projectName: 'Vayu',
      flatNumber: 'A-402',
      taxableAmount: 125000,
      finalTotal: 147500,
    },
    '02-serif-multiline.png': {
      invoiceNumber: '007/11/26',
      invoiceDate: '2026-11-14',
      clientName: 'Somdatta Roy',
      projectName: 'Merlin Elements',
      flatNumber: 'B-901',
      taxableAmount: 200000,
      finalTotal: 236000,
    },
    '03-mon-date-compact.png': {
      invoiceNumber: '008/11/26',
      invoiceDate: '2026-11-22',
      clientName: 'Aparajita Das',
      projectName: '21 Acres',
      flatNumber: 'T2-804',
      taxableAmount: 103448,
      finalTotal: 122069,
    },
    '04-scanned-look.jpg': {
      invoiceNumber: '009/11/26',
      invoiceDate: '2026-11-08',
      clientName: 'Rahul Chatterjee',
      projectName: 'Solaris Joka',
      flatNumber: 'C-104',
      taxableAmount: 85000,
      finalTotal: 100300,
    },
    '05-phone-photo-look.jpg': {
      invoiceNumber: '010/11/26',
      invoiceDate: '2026-11-19',
      clientName: 'Priya Sen',
      projectName: 'Urbana',
      flatNumber: 'B-1203',
      taxableAmount: 150000,
      finalTotal: 177000,
    },
  };

  fs.writeFileSync(path.join(OUT_DIR, 'expected.json'), JSON.stringify(expected, null, 2), 'utf8');
  console.log('Generated 5 synthetic eval fixtures + expected.json in:', OUT_DIR);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
