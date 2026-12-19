<?php
// Brings the database up to the schema this version of the API needs.
//
// Runs when the API container starts (see Dockerfile / Dockerfile.vercel), and
// by hand with `php migrate.php`. In December 2026 an API release went live
// without its .sql files being applied: every invoice save failed on a missing
// transactions.invoice_id column, and receipts had no table at all. Running
// this on start means code and schema can no longer ship apart.
//
// Rules for anything added here: additive only, and safe to run on every start.
// Data backfills run once, at the moment their column is created.

if (PHP_SAPI !== 'cli') {   // php -S serves this folder; never run from the web
    http_response_code(404);
    exit();
}

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/db.php';

$conn = db_connect();

$hasColumn = function (string $table, string $column) use ($conn): bool {
    $st = $conn->prepare("SELECT 1 FROM information_schema.columns
                          WHERE table_schema = 'public' AND table_name = :t AND column_name = :c");
    $st->execute([':t' => $table, ':c' => $column]);
    return (bool)$st->fetchColumn();
};

try {
    $conn->beginTransaction();
    // Two containers starting together must not both run the backfill.
    $conn->exec('SELECT pg_advisory_xact_lock(72601219)');
    $done = [];

    // --- receipts (receipts_pg.sql) ---------------------------------------
    if (!$hasColumn('receipts', 'id')) { $done[] = 'receipts table'; }
    $conn->exec("CREATE TABLE IF NOT EXISTS receipts (
        id                SERIAL PRIMARY KEY,
        receipt_no        VARCHAR(60)   NOT NULL UNIQUE,
        receipt_date      DATE          NOT NULL DEFAULT CURRENT_DATE,
        received_from     VARCHAR(200)  NOT NULL,
        client_phone      VARCHAR(60),
        amount            NUMERIC(12,2) NOT NULL CHECK (amount > 0),
        payment_method    VARCHAR(30)   NOT NULL DEFAULT 'Cash'
                          CHECK (payment_method IN ('Cash', 'Bank Transfer', 'Mobile Money', 'Cheque')),
        payment_reference VARCHAR(150),
        description       TEXT,
        invoice_id        INTEGER REFERENCES invoices(id) ON DELETE SET NULL,
        created_by        VARCHAR(150),
        created_at        TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_by        VARCHAR(150),
        updated_at        TIMESTAMP
    )");
    $conn->exec('CREATE INDEX IF NOT EXISTS idx_receipts_no      ON receipts (UPPER(receipt_no))');
    $conn->exec('CREATE INDEX IF NOT EXISTS idx_receipts_created ON receipts (created_at DESC)');
    $conn->exec('CREATE INDEX IF NOT EXISTS idx_receipts_invoice ON receipts (invoice_id)');

    // --- paid invoices count as income (invoice_income_pg.sql) -------------
    if (!$hasColumn('transactions', 'invoice_id')) {
        $conn->exec('ALTER TABLE transactions ADD COLUMN invoice_id INTEGER REFERENCES invoices(id) ON DELETE CASCADE');
        // Same rule as invoice_totals() in manager_api.php: VAT on section 2 only.
        $conn->exec("CREATE TEMP TABLE _invoice_totals ON COMMIT DROP AS
            SELECT i.id, ROUND(t.s1 + t.s2 + ROUND(t.s2 * i.vat_rate / 100, 2), 2) AS total
            FROM invoices i
            CROSS JOIN LATERAL (
                SELECT COALESCE(SUM(CASE WHEN it.section = 1 THEN COALESCE(it.qty, 0) * COALESCE(it.rate, 0) END), 0) AS s1,
                       COALESCE(SUM(CASE WHEN it.section = 2 THEN COALESCE(it.qty, 0) * COALESCE(it.rate, 0) END), 0) AS s2
                FROM invoice_items it WHERE it.invoice_id = i.id
            ) t");
        $conn->exec("UPDATE invoices i SET deposit = v.total FROM _invoice_totals v
                     WHERE v.id = i.id AND i.status = 'Paid' AND i.deposit < v.total");
        $n = $conn->exec("INSERT INTO transactions (type, amount, category, reference_no, bill_of_lading, notes, date_logged, invoice_id)
            SELECT 'Income', v.total, 'Invoice Payment', i.invoice_no, NULLIF(i.bl_no, ''),
                   'Recorded automatically from invoice ' || i.invoice_no || ' (' || i.client_name || ').',
                   COALESCE(i.updated_at, i.created_at), i.id
            FROM invoices i JOIN _invoice_totals v ON v.id = i.id
            WHERE i.status = 'Paid' AND v.total > 0");
        $done[] = "transactions.invoice_id ($n paid invoice(s) added to income)";
    }
    $conn->exec('CREATE UNIQUE INDEX IF NOT EXISTS uq_transactions_invoice
                 ON transactions (invoice_id) WHERE invoice_id IS NOT NULL');

    // --- portal password changes (role_credentials_pg.sql) -----------------
    $conn->exec('CREATE TABLE IF NOT EXISTS role_credentials (
        email VARCHAR(150) PRIMARY KEY,
        password_hash TEXT NOT NULL,
        base_hash TEXT NOT NULL,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)');

    // --- payroll: which month a salary was last paid for -------------------
    if (!$hasColumn('employees', 'last_paid_on')) {
        $conn->exec('ALTER TABLE employees ADD COLUMN last_paid_on DATE');
        $done[] = 'employees.last_paid_on';
    }

    $conn->commit();
    echo 'migrate: ', $done ? 'added ' . implode(', ', $done) : 'schema already up to date', "\n";
} catch (Throwable $e) {
    if ($conn->inTransaction()) { $conn->rollBack(); }
    fwrite(STDERR, 'migrate: FAILED, nothing was changed: ' . $e->getMessage() . "\n");
    exit(1);
}
