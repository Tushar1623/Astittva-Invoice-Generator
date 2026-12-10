const ALLOWED_PLACEHOLDERS = [
  'clientName',
  'bookingDate',
  'unitNo',
  'brokeragePercent',
  'cvAmount',
];

function extractPlaceholders(pattern = '') {
  const matches = [];
  const re = /\{([^}]+)\}/g;
  let m;
  while ((m = re.exec(String(pattern || ''))) !== null) {
    matches.push(m[1]);
  }
  return matches;
}

function validatePatternPlaceholders(pattern = '') {
  const tokens = extractPlaceholders(pattern);
  const unknownPlaceholders = [...new Set(tokens.filter((t) => !ALLOWED_PLACEHOLDERS.includes(t)))];
  return {
    valid: unknownPlaceholders.length === 0,
    unknownPlaceholders,
  };
}

/**
 * Render item description by replacing allowed placeholders with values.
 * Unknown placeholders are left visible and flagged, never silently removed.
 */
function renderItemDescription(pattern = '', values = {}) {
  const str = String(pattern || '');
  const unknownSet = new Set();

  const text = str.replace(/\{([^}]+)\}/g, (full, key) => {
    if (!ALLOWED_PLACEHOLDERS.includes(key)) {
      unknownSet.add(key);
      return full;
    }
    const val = values[key];
    return val !== undefined && val !== null ? String(val) : '';
  });

  const unknownPlaceholders = [...unknownSet];
  return {
    text,
    unknownPlaceholders,
    hasUnknownPlaceholders: unknownPlaceholders.length > 0,
  };
}

module.exports = {
  ALLOWED_PLACEHOLDERS,
  extractPlaceholders,
  validatePatternPlaceholders,
  renderItemDescription,
};
