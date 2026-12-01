const basisPoints = /\b(?:bps?|pb|basis[\s-]+points?|pontos?[\s-]+base)\b/i;

export function changeUnit(unit = '') {
  // A yield row can express its level in % and its change in basis points.
  const change = String(unit).split(/varia[cç][aã]o|change/i).at(-1);
  return basisPoints.test(change) ? 'bps' : '%';
}

export function parseMarketChange(value) {
  const text = String(value ?? '').trim().replace(/\s*(?:bps?|pb|basis[\s-]+points?|pontos?[\s-]+base)$/i, '')
    .replace(/^[~≈]\s*/, '').replace(/^\+/, '').replace(/%$/, '').replace(/,/g, '').trim();
  return /^-?\d+(?:\.\d+)?$/.test(text) ? Number(text) : NaN;
}

export function formatMarketChange(value, unit) {
  const suffix = changeUnit(unit) === 'bps' ? ' pb' : '%';
  const digits = suffix === ' pb' && Number.isInteger(value) ? 0 : 2;
  return (value >= 0 ? '+' : '') + value.toFixed(digits).replace('.', ',') + suffix;
}
