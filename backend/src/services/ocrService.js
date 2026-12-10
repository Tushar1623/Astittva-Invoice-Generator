const crypto = require('crypto');
const pdfParse = require('pdf-parse');
const sharp = require('sharp');
const { createWorker } = require('tesseract.js');
const engData = require('@tesseract.js-data/eng');

/**
 * Calculate SHA-256 hash of a file buffer to detect duplicate uploads.
 */
function calculateFileHash(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function preprocessImageBuffer(buffer, variant = 'standard') {
  const img = sharp(buffer, { failOn: 'none' }).rotate();
  const meta = await img.metadata().catch(() => ({}));
  const width = meta.width || 1000;
  // Upscale small images so character height is >= ~30px for Tesseract
  const targetWidth = width < 1600 ? Math.min(2000, Math.round(width * 1.8)) : null;

  let pipeline = sharp(buffer, { failOn: 'none' }).rotate();
  if (targetWidth) {
    pipeline = pipeline.resize({ width: targetWidth, kernel: sharp.kernel.lanczos3 });
  }

  pipeline = pipeline.grayscale().normalise();

  if (variant === 'threshold') {
    pipeline = pipeline.linear(1.25, -25).threshold(160);
  } else {
    pipeline = pipeline.sharpen({ sigma: 0.8 });
  }

  return pipeline.png().toBuffer();
}

let sharedWorkerPromise = null;

async function getSharedWorker(psm = '6') {
  if (!sharedWorkerPromise) {
    sharedWorkerPromise = (async () => {
      const worker = await createWorker('eng', 1, {
        langPath: engData.langPath,
        gzip: engData.gzip !== false,
        logger: () => {},
      });
      await worker.setParameters({
        preserve_interword_spaces: '1',
        tessedit_pageseg_mode: String(psm),
      });
      return worker;
    })();
  }
  return sharedWorkerPromise;
}

async function terminateOcrWorker() {
  if (sharedWorkerPromise) {
    const p = sharedWorkerPromise;
    sharedWorkerPromise = null;
    const worker = await p.catch(() => null);
    if (worker) await worker.terminate().catch(() => {});
  }
}

function countParsedFields(parsed) {
  return ['invoiceNumber', 'invoiceDate', 'clientName', 'projectName', 'flatNumber', 'taxableAmount', 'finalTotal']
    .filter((k) => Boolean(parsed[k])).length;
}

function scoreOcrResult(text, confidence) {
  const parsed = parseInvoiceFieldsFromText(text || '');
  return Number(confidence || 0) + countParsedFields(parsed) * 4;
}

async function recognizeWithBestPass(worker, rawBuffer) {
  const startMs = Date.now();
  let best = { text: '', confidence: 0 };

  try {
    const standardBuf = await preprocessImageBuffer(rawBuffer, 'standard');
    const { data: d1 } = await worker.recognize(standardBuf);
    best = {
      text: d1?.text || '',
      confidence: typeof d1?.confidence === 'number' ? d1.confidence : 0,
    };

    const parsed1 = parseInvoiceFieldsFromText(best.text);
    // Second pass only if confidence is low (< 65) or fewer than 6 core fields found, within time budget
    if ((best.confidence < 65 || countParsedFields(parsed1) < 6) && Date.now() - startMs < 6000) {
      const threshBuf = await preprocessImageBuffer(rawBuffer, 'threshold');
      const { data: d2 } = await worker.recognize(threshBuf);
      const cand2 = {
        text: d2?.text || '',
        confidence: typeof d2?.confidence === 'number' ? d2.confidence : 0,
      };
      if (scoreOcrResult(cand2.text, cand2.confidence) > scoreOcrResult(best.text, best.confidence)) {
        best = cand2;
      }
    }
  } catch (prepErr) {
    const { data } = await worker.recognize(rawBuffer);
    best = {
      text: data?.text || '',
      confidence: typeof data?.confidence === 'number' ? data.confidence : 0,
    };
  }

  return best;
}

/**
 * Extract text with method & confidence metadata from PDF or image buffer.
 */
async function extractTextDetailed(buffer, mimeType) {
  if (!buffer || !Buffer.isBuffer(buffer)) {
    return { text: '', method: 'none', confidence: 0, error: 'Invalid buffer' };
  }

  if (mimeType === 'application/pdf') {
    try {
      const data = await pdfParse(buffer);
      const parsedText = (data?.text || '').trim();
      if (parsedText.length >= 20) {
        return { text: data.text, method: 'pdf-parse', confidence: 99, error: null };
      }
    } catch (err) {
      console.warn('[OCR] PDF text extraction error:', err.message);
    }

    // Fallback to PDF-to-image OCR for scanned PDFs (up to 3 pages at scale 2)
    try {
      const { pdf } = await import('pdf-to-img');
      const doc = await pdf(buffer, { scale: 2 });
      const worker = await getSharedWorker('6');
      const texts = [];
      const confidences = [];
      let pageCount = 0;
      for await (const pageBuffer of doc) {
        pageCount += 1;
        if (pageCount > 3) break;
        const res = await recognizeWithBestPass(worker, pageBuffer);
        if (res.text) texts.push(res.text);
        confidences.push(res.confidence);
      }
      const avgConf = confidences.length
        ? Math.round(confidences.reduce((a, b) => a + b, 0) / confidences.length)
        : 0;
      return {
        text: texts.join('\n'),
        method: 'pdf-ocr',
        confidence: avgConf,
        error: null,
      };
    } catch (err) {
      return { text: '', method: 'pdf-ocr', confidence: 0, error: err.message };
    }
  }

  if (mimeType && mimeType.startsWith('image/')) {
    try {
      const worker = await getSharedWorker('6');
      const res = await recognizeWithBestPass(worker, buffer);
      return {
        text: res.text,
        method: 'tesseract',
        confidence: Math.round(res.confidence),
        error: null,
      };
    } catch (err) {
      return { text: '', method: 'tesseract', confidence: 0, error: err.message };
    }
  }

  return { text: '', method: 'unsupported', confidence: 0, error: `Unsupported mimeType: ${mimeType}` };
}

/**
 * Extract text from PDF buffer or image.
 */
async function extractTextFromFile(buffer, mimeType) {
  const res = await extractTextDetailed(buffer, mimeType);
  return res.text || '';
}

const MONTHS = {
  jan: '01', january: '01',
  feb: '02', february: '02',
  mar: '03', march: '03',
  apr: '04', april: '04',
  may: '05',
  jun: '06', june: '06',
  jul: '07', july: '07',
  aug: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  oct: '10', october: '10',
  nov: '11', november: '11',
  dec: '12', december: '12',
};

function normalizeNumericOcr(str) {
  return String(str || '')
    .replace(/[Oo]/g, '0')
    .replace(/[lI]/g, '1')
    .replace(/[Ss]/g, '5')
    .replace(/B/g, '8');
}

function parseIndianAmount(rawStr) {
  if (!rawStr) return null;
  let cleaned = String(rawStr)
    .replace(/(?:Rs\.?|INR|Ra\.?|₹|¥|%)/gi, ' ')
    .replace(/\/-/g, '')
    .trim();
  // Extract the first number-like token (may contain OCR letters like O, l, S, B and commas/dots)
  const tokenMatch = cleaned.match(/([0-9OoIlSsB][0-9OoIlSsB,]*(?:\.[0-9OoIlSsB]{1,2})?)/);
  if (!tokenMatch) return null;
  const normalized = normalizeNumericOcr(tokenMatch[1]).replace(/,/g, '');
  const num = parseFloat(normalized);
  return Number.isFinite(num) ? num : null;
}

function parseFlexibleDate(rawStr) {
  if (!rawStr) return '';
  const text = String(rawStr).trim();

  // 1. Named month: DD-Mon-YYYY or DD Month YYYY
  const namedMatch = text.match(/([0-9OoIlSsB]{1,2})[\s\-\/\.]+([A-Za-z]{3,9})[\s\-\/\.,]+([0-9OoIlSsB]{2,4})/);
  if (namedMatch) {
    const dayNum = parseInt(normalizeNumericOcr(namedMatch[1]), 10);
    const monKey = namedMatch[2].toLowerCase();
    const mon = MONTHS[monKey];
    let yr = normalizeNumericOcr(namedMatch[3]);
    if (yr.length === 2) yr = '20' + yr;
    if (mon && dayNum >= 1 && dayNum <= 31 && yr.length === 4) {
      return `${yr}-${mon}-${String(dayNum).padStart(2, '0')}`;
    }
  }

  // 2. Numeric: YYYY-MM-DD or DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY (never match 3-digit serials like 007/11/26)
  const numMatches = text.matchAll(/(?:^|[^0-9OoIlSsB\/])([0-9OoIlSsB]{1,4})[\/\-\.]([0-9OoIlSsB]{1,2})[\/\-\.]([0-9OoIlSsB]{2,4})(?=$|[^0-9OoIlSsB\/])/g);
  for (const numMatch of numMatches) {
    const p0 = normalizeNumericOcr(numMatch[1]);
    const p1 = normalizeNumericOcr(numMatch[2]);
    const p2 = normalizeNumericOcr(numMatch[3]);
    if (p0.length === 4) {
      const m = parseInt(p1, 10);
      const d = parseInt(p2, 10);
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return `${p0}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
    } else if (p0.length <= 2) {
      let n1 = parseInt(p0, 10);
      let n2 = parseInt(p1, 10);
      const yr = p2.length === 2 ? '20' + p2 : p2;
      if (yr.length === 4 && n1 >= 1 && n2 >= 1) {
        let day = n1;
        let month = n2;
        if (n1 <= 12 && n2 > 12) {
          month = n1;
          day = n2;
        }
        if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
          return `${yr}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        }
      }
    }
  }

  return '';
}

function cleanLineEdge(str) {
  return String(str || '')
    .replace(/^[\s\|\[\]\(\)\-—:;‘’'"`]+/, '')
    .replace(/[\s\|\[\]\(\)\-—:;‘’'"`]+$/, '')
    .trim();
}

/**
 * Parse extracted text to identify invoice fields.
 */
function parseInvoiceFieldsFromText(text) {
  if (!text || typeof text !== 'string') {
    return {
      invoiceNumber: '',
      invoiceDate: '',
      clientName: '',
      customerName: '',
      projectName: '',
      flatNumber: '',
      taxableAmount: 0,
      finalTotal: 0
    };
  }

  const fields = {};
  const lines = text.replace(/\r\n/g, '\n').split('\n').map(l => l.trim()).filter(Boolean);

  // Helper: find value on same line after label, or on the next non-empty line
  const extractByLabel = (labelRegex, valueValidator = null) => {
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const m = line.match(labelRegex);
      if (!m) continue;
      const afterLabel = cleanLineEdge(line.slice(m.index + m[0].length));
      if (afterLabel && (!valueValidator || valueValidator(afterLabel))) {
        return afterLabel;
      }
      if (!afterLabel && i + 1 < lines.length) {
        const nextVal = cleanLineEdge(lines[i + 1]);
        if (nextVal && (!valueValidator || valueValidator(nextVal))) {
          return nextVal;
        }
      }
    }
    return '';
  };

  // 1. Invoice Number (e.g. 006/11/26, o07/11/26, 010/11/26)
  const invRaw = extractByLabel(/(?:Invoice\s*(?:No\.?|Number)|Inv\s*#?)\s*[:\|]*/i, (v) => /[0-9OoIlSsB]{2,4}\/[0-9OoIlSsB]{1,2}\/[0-9OoIlSsB]{2,4}/.test(v));
  const invTokenMatch = (invRaw || text).match(/([0-9OoIlSsB]{2,4}\s*\/\s*[0-9OoIlSsB]{1,2}\s*\/\s*[0-9OoIlSsB]{2,4})/);
  if (invTokenMatch) {
    fields.invoiceNumber = normalizeNumericOcr(invTokenMatch[1]).replace(/\s+/g, '');
  }

  // 2. Invoice Date (supports DD-MM-YYYY, DD/MM/YYYY, DD.MM.YYYY, DD-Mon-YYYY, DD Month YYYY, YYYY-MM-DD)
  const dateRaw = extractByLabel(/(?:Invoice\s*Date|Date)\s*[:\|]*/i, (v) => Boolean(parseFlexibleDate(v)));
  const parsedDate = parseFlexibleDate(dateRaw) || parseFlexibleDate(text);
  if (parsedDate) {
    fields.invoiceDate = parsedDate;
  }

  // 3. Client / Buyer Name
  const clientRaw = extractByLabel(/(?:Cll?ient|Buyer)\s*Name\s*[:\|]*/i, (v) => /[A-Za-z]{2,}/.test(v));
  if (clientRaw) {
    fields.clientName = clientRaw.replace(/\s*(?:Property|Unit|Project|Flat).*$/i, '').trim();
  } else {
    const descClient = text.match(/Real\s+Estate\s+Brokerage\s+Services?\s+for\s+([A-Za-z][A-Za-z\s\.]+?)\s*\(/i) ||
                       text.match(/by\s+([A-Za-z\s\.]+?)\s+of\s+₹/i);
    if (descClient) {
      fields.clientName = descClient[1].trim();
    }
  }

  // 4. Customer / Bill To Name
  for (let i = 0; i < lines.length; i += 1) {
    const m = lines[i].match(/(?:Bill\s*To|Customer\s*Details|Customer\s*Name)\s*[:\|]*/i);
    if (m) {
      let candidate = cleanLineEdge(lines[i].slice(m.index + m[0].length));
      if (!candidate || /INVOICE\s*DETAILS/i.test(candidate)) {
        candidate = i + 1 < lines.length ? cleanLineEdge(lines[i + 1]) : '';
      }
      if (candidate && !/^(?:INVOICE|BILL)/i.test(candidate)) {
        fields.customerName = candidate.replace(/\s+(?:Invoice\s*(?:No|Number)|Inv\s*#).*$/i, '').trim();
        break;
      }
    }
  }

  // 5. Project Name
  const projRaw = extractByLabel(/Project(?:\s*Name)?\s*[:\|]*/i, (v) => /[A-Za-z0-9]{2,}/.test(v) && !/^(?:Name|Unit|Flat)$/i.test(v));
  if (projRaw) {
    fields.projectName = projRaw;
  } else {
    const descProj = text.match(/\(\s*([A-Za-z0-9][A-Za-z0-9\s]+?)\s*,\s*Unit\s+/i) ||
                     text.match(/at\s+([A-Za-z0-9\s]+?)\s+by/i);
    if (descProj) {
      fields.projectName = descProj[1].trim();
    }
  }

  // 6. Flat / Unit Number (anchor label to start of line or after '|' so description "Unit X)" isn't matched as label)
  const flatRaw = extractByLabel(/(?:^|\|\s*)(?:Property\s*\/\s*Unit|Flat\s*No\.?|Unit\s*No\.?|Flat|Unit)\s*[:\|;]*/i, (v) => /[A-Za-z0-9]/.test(v));
  if (flatRaw) {
    fields.flatNumber = flatRaw;
  } else {
    const descFlat = text.match(/Unit\s+([A-Za-z0-9\-]+)\s*\)/i);
    if (descFlat) {
      fields.flatNumber = descFlat[1].trim();
    }
  }

  // 7. Taxable Amount (must appear on a line with a real amount, skipping table header lines)
  for (const line of lines) {
    if (/(?:Taxable\s*(?:Amount|Value|Base))/i.test(line)) {
      const after = line.replace(/^.*?Taxable\s*(?:Amount|Value|Base)\s*[:\|]*/i, '');
      const amt = parseIndianAmount(after);
      if (amt !== null && amt > 0) {
        fields.taxableAmount = amt;
        break;
      }
    }
  }

  // 8. Final Total (prefer Final Total / Grand Total / Total Payable; never Subtotal or Taxable Amount)
  let foundTotal = null;
  for (const line of lines) {
    if (/(?:Final\s*Total|Grand\s*Total|Total\s*Payable)/i.test(line)) {
      const after = line.replace(/^.*?(?:Final\s*Total|Grand\s*Total|Total\s*Payable)\s*[:\|]*/i, '');
      const amt = parseIndianAmount(after);
      if (amt !== null && amt > 0) {
        foundTotal = amt;
        break;
      }
    }
  }
  if (foundTotal === null) {
    for (const line of lines) {
      if (/\bTotal\b/i.test(line) && !/(?:Subtotal|Sub\s*Total|Taxable|CGST|SGST|IGST)/i.test(line)) {
        const after = line.replace(/^.*?\bTotal(?:\s*Amount)?\s*[:\|]*/i, '');
        const amt = parseIndianAmount(after);
        if (amt !== null && amt > 0) {
          foundTotal = amt;
          break;
        }
      }
    }
  }
  if (foundTotal !== null) {
    fields.finalTotal = foundTotal;
  }

  return fields;
}

module.exports = {
  calculateFileHash,
  extractTextDetailed,
  extractTextFromFile,
  parseInvoiceFieldsFromText,
  terminateOcrWorker
};
