-- Paid invoices count as income.
--
-- The dashboard's money figures (Net Activity Today, Corporate Net Account
-- Balance) are sums over the transactions ledger. Marking an invoice Paid used
-- to leave the ledger untouched, so the payment never showed up anywhere.
--
-- Now save_invoice keeps exactly one Income row per Paid invoice, linked by
-- transactions.invoice_id — the same way payroll already posts its Expense
-- rows. Un-marking Paid removes the row; deleting the invoice removes it too.
--
-- Run once against the live database, BEFORE deploying the matching API:
--   psql "$DATABASE_URL" -f backend/invoice_income_pg.sql
-- Safe to re-run.

ALTER TABLE transactions
    ADD COLUMN IF NOT EXISTS invoice_id INTEGER REFERENCES invoices(id) ON DELETE CASCADE;

-- At most one ledger row per invoice.
CREATE UNIQUE INDEX IF NOT EXISTS uq_transactions_invoice
    ON transactions (invoice_id) WHERE invoice_id IS NOT NULL;

-- Invoice totals, by the same rule as invoice_totals() in manager_api.php:
-- VAT applies to section 2 (contract service charges) only.
CREATE TEMP VIEW invoice_totals_v AS
SELECT i.id,
       ROUND(t.s1 + t.s2 + ROUND(t.s2 * i.vat_rate / 100, 2), 2) AS total
FROM invoices i
CROSS JOIN LATERAL (
    SELECT COALESCE(SUM(CASE WHEN it.section = 1 THEN COALESCE(it.qty, 0) * COALESCE(it.rate, 0) END), 0) AS s1,
           COALESCE(SUM(CASE WHEN it.section = 2 THEN COALESCE(it.qty, 0) * COALESCE(it.rate, 0) END), 0) AS s2
    FROM invoice_items it WHERE it.invoice_id = i.id
) t;

-- Invoices already marked Paid: nothing outstanding...
UPDATE invoices i SET deposit = v.total
FROM invoice_totals_v v
WHERE v.id = i.id AND i.status = 'Paid' AND i.deposit < v.total;

-- ...and their income goes into the ledger, dated when the invoice was last saved.
INSERT INTO transactions (type, amount, category, reference_no, bill_of_lading, notes, date_logged, invoice_id)
SELECT 'Income', v.total, 'Invoice Payment', i.invoice_no, NULLIF(i.bl_no, ''),
       'Recorded automatically from invoice ' || i.invoice_no || ' (' || i.client_name || ').',
       COALESCE(i.updated_at, i.created_at), i.id
FROM invoices i
JOIN invoice_totals_v v ON v.id = i.id
WHERE i.status = 'Paid' AND v.total > 0
  AND NOT EXISTS (SELECT 1 FROM transactions x WHERE x.invoice_id = i.id);

DROP VIEW invoice_totals_v;
