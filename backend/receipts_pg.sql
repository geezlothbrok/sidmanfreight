-- Payment receipts: proof that money was received from a client.
--
-- A receipt can stand alone (a walk-in payment) or point at the invoice it
-- settles. The link is informational only: saving a receipt does not touch the
-- invoice's deposit or status, which the manager still keeps by hand. If an
-- invoice is deleted, its receipts survive with the link cleared.
--
-- Run once against the live database:
--   psql "$DATABASE_URL" -f backend/receipts_pg.sql
-- Safe to re-run (IF NOT EXISTS throughout).

CREATE TABLE IF NOT EXISTS receipts (
    id                SERIAL PRIMARY KEY,
    receipt_no        VARCHAR(60)   NOT NULL UNIQUE,      -- SIDMANRCT001, …
    receipt_date      DATE          NOT NULL DEFAULT CURRENT_DATE,

    -- RECEIVED FROM
    received_from     VARCHAR(200)  NOT NULL,
    client_phone      VARCHAR(60),

    amount            NUMERIC(12,2) NOT NULL CHECK (amount > 0),
    payment_method    VARCHAR(30)   NOT NULL DEFAULT 'Cash'
                      CHECK (payment_method IN ('Cash', 'Bank Transfer', 'Mobile Money', 'Cheque')),
    -- cheque number, bank transaction ID or MoMo reference
    payment_reference VARCHAR(150),

    -- "Being payment for …"
    description       TEXT,
    invoice_id        INTEGER REFERENCES invoices(id) ON DELETE SET NULL,

    created_by        VARCHAR(150),
    created_at        TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_by        VARCHAR(150),
    updated_at        TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_receipts_no      ON receipts (UPPER(receipt_no));
CREATE INDEX IF NOT EXISTS idx_receipts_created ON receipts (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_receipts_invoice ON receipts (invoice_id);
