// Printable payment receipt. Uses the invoice's letterhead details and colours
// so the two documents look like they come from the same office. It prints in
// the top half of an A4 sheet, the usual size for a receipt.

import logoUrl from '../assets/images/logo-trimmed.jpg';
import { COMPANY } from './invoiceDocument';

export const PAYMENT_METHODS = ['Cash', 'Bank Transfer', 'Mobile Money', 'Cheque'];

/** Label for the reference field, which means something different per method. */
export const REFERENCE_LABEL = {
  Cash: 'Reference (optional)',
  'Bank Transfer': 'Bank transaction ID',
  'Mobile Money': 'MoMo transaction ID',
  Cheque: 'Cheque number',
};

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export const money = (n) =>
  num(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const esc = (s) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function formatDate(value) {
  if (!value) return '';
  const d = new Date(String(value).slice(0, 10));
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
}

const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function below1000(n) {
  const h = Math.floor(n / 100);
  const r = n % 100;
  const parts = [];
  if (h) parts.push(`${ONES[h]} hundred`);
  if (r) {
    const words = r < 20 ? ONES[r] : TENS[Math.floor(r / 10)] + (r % 10 ? `-${ONES[r % 10]}` : '');
    parts.push(h ? `and ${words}` : words);
  }
  return parts.join(' ');
}

function integerToWords(n) {
  if (n === 0) return 'zero';
  const scales = [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']];
  const parts = [];
  let rest = n;
  for (const [size, name] of scales) {
    if (rest >= size) {
      parts.push(`${below1000(Math.floor(rest / size))} ${name}`);
      rest %= size;
    }
  }
  if (rest) parts.push(rest < 100 && parts.length ? `and ${below1000(rest)}` : below1000(rest));
  return parts.join(' ');
}

/** 1250.5 → "One thousand, two hundred and fifty Ghana cedis, fifty pesewas only" */
export function amountInWords(amount) {
  const pesewasTotal = Math.round(num(amount) * 100);
  const cedis = Math.floor(pesewasTotal / 100);
  const pesewas = pesewasTotal % 100;
  let text = `${integerToWords(cedis)} Ghana ${cedis === 1 ? 'cedi' : 'cedis'}`;
  if (pesewas) text += `, ${integerToWords(pesewas)} ${pesewas === 1 ? 'pesewa' : 'pesewas'}`;
  text += ' only';
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function buildReceiptHtml(r) {
  const method = r.payment_method || 'Cash';
  const ref = r.payment_reference ? ` — ${esc(r.payment_reference)}` : '';

  return `
  <div class="rct">
    <div class="rct-head">
      <div class="rct-brand">
        <img src="${logoUrl}" alt="">
        <div class="rct-brand-lines">
          <strong>${esc(COMPANY.name)}</strong>
          <span>${esc(COMPANY.address)} · ${esc(COMPANY.gps)}</span>
          <span>Phone: ${esc(COMPANY.phone)} · ${esc(COMPANY.email)}</span>
        </div>
      </div>
      <div class="rct-title">
        <span>OFFICIAL RECEIPT</span>
        <dl>
          <div><dt>No.</dt><dd>${esc(r.receipt_no)}</dd></div>
          <div><dt>Date</dt><dd>${esc(formatDate(r.receipt_date))}</dd></div>
        </dl>
      </div>
    </div>

    <table class="rct-body">
      <tr><th>Received from</th><td>${esc(r.received_from)}${r.client_phone ? ` <span class="muted">(${esc(r.client_phone)})</span>` : ''}</td></tr>
      <tr><th>The sum of</th><td class="words">${esc(amountInWords(r.amount))}</td></tr>
      <tr><th>Being payment for</th><td>${esc(r.description) || '&nbsp;'}</td></tr>
      ${r.invoice_no ? `<tr><th>Against invoice</th><td>${esc(r.invoice_no)}</td></tr>` : ''}
      <tr><th>Payment method</th><td>${esc(method)}${ref}</td></tr>
    </table>

    <div class="rct-foot">
      <div class="rct-amount"><span>GH₵</span>${money(r.amount)}</div>
      <div class="rct-sign">
        <div><span class="line"></span>Received by</div>
        <div><span class="line"></span>Authorised signature</div>
      </div>
    </div>

    <p class="rct-tagline">${esc(COMPANY.tagline)}</p>
  </div>`;
}

const RECEIPT_CSS = `
  #sfc-receipt-root { display: none; }
  @media print {
    @page { size: A4 portrait; margin: 12mm; }
    body > *:not(#sfc-receipt-root) { display: none !important; }
    #sfc-receipt-root { display: block !important; }

    .rct { font-family: Arial, Helvetica, sans-serif; color: #000; font-size: 10pt;
           border: 1.5px solid #1F5C99; padding: 8mm; }
    .rct-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;
                border-bottom: 2px solid #1F5C99; padding-bottom: 8px; }
    .rct-brand { display: flex; gap: 10px; align-items: center; }
    .rct-brand img { height: 46px; width: auto; }
    .rct-brand-lines { line-height: 1.45; font-size: 8pt; }
    .rct-brand-lines strong { display: block; font-size: 10pt; color: #1F5C99; }
    .rct-brand-lines span { display: block; }
    .rct-title { text-align: right; }
    .rct-title > span { display: inline-block; background: #1F5C99; color: #fff; font-weight: 700;
                        letter-spacing: 0.08em; padding: 4px 10px; font-size: 11pt; }
    .rct-title dl { margin: 6px 0 0; }
    .rct-title dl > div { display: flex; justify-content: flex-end; gap: 8px; font-size: 9pt; }
    .rct-title dt { color: #555; }
    .rct-title dd { margin: 0; font-weight: 700; min-width: 7.5rem; text-align: left; }
    .rct-title dl > div:first-child dd { color: #C00000; }

    .rct-body { width: 100%; border-collapse: collapse; margin-top: 10px; }
    .rct-body th { text-align: left; width: 9.5rem; font-weight: 700; color: #1F5C99;
                   padding: 7px 8px 7px 0; vertical-align: bottom; white-space: nowrap; }
    .rct-body td { border-bottom: 1px dotted #555; padding: 7px 4px; }
    .rct-body td.words { font-style: italic; font-weight: 600; }
    .rct-body .muted { color: #555; font-weight: 400; }

    .rct-foot { display: flex; justify-content: space-between; align-items: flex-end;
                gap: 16px; margin-top: 14px; }
    .rct-amount { border: 2px solid #2E9B57; background: #EAF6EF; padding: 8px 14px;
                  font-size: 15pt; font-weight: 700; font-variant-numeric: tabular-nums; }
    .rct-amount span { font-size: 10pt; margin-right: 6px; color: #2E9B57; }
    .rct-sign { display: flex; gap: 22px; font-size: 8.5pt; color: #333; }
    .rct-sign > div { text-align: center; width: 11rem; }
    .rct-sign .line { display: block; border-bottom: 1px solid #000; height: 26px; margin-bottom: 3px; }

    .rct-tagline { margin: 10px 0 0; text-align: center; color: #C00000; font-weight: 700; font-size: 9pt; }
  }
`;

/** Renders into a hidden node and opens the print dialog (Save as PDF). */
export function printReceipt(receipt) {
  if (!receipt) return false;

  // Another document's print stylesheet would hide this one's root, so only one
  // may be active at a time (invoice, receipt, report, period summary).
  document.querySelectorAll('style[id^="sfc-"][id$="-style"]').forEach((s) => { if (s.id !== 'sfc-receipt-style') s.remove(); });

  let style = document.getElementById('sfc-receipt-style');
  if (!style) {
    style = document.createElement('style');
    style.id = 'sfc-receipt-style';
    document.head.appendChild(style);
  }
  style.textContent = RECEIPT_CSS;

  let root = document.getElementById('sfc-receipt-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'sfc-receipt-root';
    document.body.appendChild(root);
  }
  root.innerHTML = buildReceiptHtml(receipt);

  const go = () => window.print();
  const img = root.querySelector('img');
  if (img && !img.complete) {
    img.addEventListener('load', go, { once: true });
    img.addEventListener('error', go, { once: true });
  } else {
    go();
  }
  return true;
}
