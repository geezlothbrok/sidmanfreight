/**
 * Reads a figure the way people type it: "5,000", "GH₵ 1,250.50", "1 200".
 * Returns NaN for anything that still isn't a number. Same rule as
 * read_amount() in backend/manager_api.php.
 */
export function parseAmount(value) {
  const clean = String(value ?? '').replace(/GHS|GHC|GH₵|₵|[,\s]/gi, '');
  return clean === '' ? 0 : Number(clean);
}

/** parseAmount for arithmetic: an unreadable figure counts as 0. */
export function amountOrZero(value) {
  const n = parseAmount(value);
  return Number.isFinite(n) ? n : 0;
}
