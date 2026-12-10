export const ALLOWED_PLACEHOLDERS = [
  'clientName',
  'bookingDate',
  'unitNo',
  'brokeragePercent',
  'cvAmount',
];

export function renderItemDescription(pattern = '', values = {}) {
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
