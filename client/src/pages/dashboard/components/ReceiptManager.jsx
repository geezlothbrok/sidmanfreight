import { useCallback, useEffect, useState } from 'react';
import { FiPlus, FiEdit2, FiTrash2, FiPrinter, FiSave } from 'react-icons/fi';
import {
  Card, CardHeader, CardTitle, CardActions, Button, Badge,
  Table, TableHeader, TableSearch, TableContent, TableFooter, TablePagination, useTableState,
  Field, FieldLabel, FieldControl, Input, Textarea, Dropdown, Combobox,
  Dialog, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription,
} from '@rfdtech/components';

import { authFetch } from '../../../utils/authFetch';
import { amountOrZero } from '../../../utils/amount';
import {
  PAYMENT_METHODS, REFERENCE_LABEL, amountInWords, money, printReceipt,
} from '../../../utils/receiptDocument';
import { pageRows, sortRows, sortableColumns } from './tableSorting';

const METHOD_BADGE = { Cash: 'success', 'Bank Transfer': 'primary', 'Mobile Money': 'warning', Cheque: 'default' };

const blank = () => ({
  id: '', receipt_no: '', receipt_date: new Date().toISOString().slice(0, 10),
  received_from: '', client_phone: '', amount: '',
  payment_method: 'Cash', payment_reference: '', description: '', invoice_id: '',
});

const formatDate = (v) => {
  if (!v) return '—';
  const d = new Date(String(v).slice(0, 10));
  return Number.isNaN(d.getTime())
    ? String(v)
    : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const SORT_ACCESSORS = {
  receipt_no: (r) => r.receipt_no || '',
  received_from: (r) => r.received_from || '',
};

export default function ReceiptManager({ apiUrl, onToast }) {
  const [receipts, setReceipts] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');

  const table = useTableState({ paramPrefix: 'receipts', defaultPageSize: 10 });

  const load = useCallback(async () => {
    try {
      const res = await authFetch(`${apiUrl}?action=get_receipts`);
      const data = await res.json().catch(() => null);
      if (Array.isArray(data)) {
        setReceipts(data);
        setLoadError('');
      } else {
        setLoadError(data?.error || 'Could not load receipts.');
      }
    } catch {
      setLoadError('Could not load receipts.');
    }
  }, [apiUrl]);

  // Invoices feed the "Against invoice" picker. Failure is non-fatal: the
  // picker is simply empty and a receipt can still be saved on its own.
  const loadInvoices = useCallback(async () => {
    try {
      const res = await authFetch(`${apiUrl}?action=get_invoices`);
      const data = await res.json().catch(() => []);
      setInvoices(Array.isArray(data) ? data : []);
    } catch {
      setInvoices([]);
    }
  }, [apiUrl]);

  useEffect(() => { load(); loadInvoices(); }, [load, loadInvoices]);

  const setField = (k) => (e) =>
    setEditing((v) => ({ ...v, [k]: e?.target ? e.target.value : e }));

  /** Linking an invoice fills in whatever the manager has not typed yet. */
  const pickInvoice = (value) => {
    const id = value ?? '';
    setEditing((v) => {
      const next = { ...v, invoice_id: id };
      const inv = invoices.find((i) => String(i.id) === String(id));
      if (inv) {
        if (!v.received_from) next.received_from = inv.client_name || '';
        if (!v.client_phone) next.client_phone = inv.client_phone || '';
        if (!v.amount && Number(inv.totals?.balance) > 0) next.amount = String(inv.totals.balance);
        if (!v.description) {
          next.description = [inv.subject, inv.bl_no ? `B/L ${inv.bl_no}` : ''].filter(Boolean).join(' — ');
        }
      }
      return next;
    });
  };

  const invoiceNoFor = (id) => invoices.find((i) => String(i.id) === String(id))?.invoice_no || '';

  const newReceipt = async () => {
    const draft = blank();
    try {
      const res = await authFetch(`${apiUrl}?action=next_receipt_no`);
      const data = await res.json().catch(() => ({}));
      if (data.receipt_no) draft.receipt_no = data.receipt_no;
    } catch {
      /* leave it blank for the manager to type */
    }
    setError('');
    setEditing(draft);
  };

  const validate = (r) => {
    if (!String(r.receipt_no).trim()) return 'Enter a receipt number.';
    if (!String(r.received_from).trim()) return 'Enter who the payment was received from.';
    if (!(amountOrZero(r.amount) > 0)) return 'Enter an amount greater than zero.';
    return '';
  };

  const save = async () => {
    const problem = validate(editing);
    if (problem) { setError(problem); return; }
    setSaving(true); setError('');
    try {
      const fd = new FormData();
      ['id', 'receipt_no', 'receipt_date', 'received_from', 'client_phone', 'amount',
        'payment_method', 'payment_reference', 'description', 'invoice_id']
        .forEach((k) => fd.append(k, editing[k] ?? ''));
      const res = await authFetch(`${apiUrl}?action=save_receipt`, { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        onToast?.({ title: `Receipt ${editing.receipt_no} saved`, variant: 'success' });
        setEditing(null);
        load();
      } else {
        setError(data.error || 'Could not save the receipt.');
      }
    } catch {
      setError('Could not reach the portal.');
    }
    setSaving(false);
  };

  const confirmDelete = async () => {
    const row = deleting;
    setDeleting(null);
    const fd = new FormData();
    fd.append('id', row.id);
    try {
      const res = await authFetch(`${apiUrl}?action=delete_receipt`, { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        onToast?.({ title: `Receipt ${row.receipt_no} deleted`, variant: 'success' });
      } else {
        onToast?.({ title: data.error || 'Could not delete the receipt.', variant: 'error' });
      }
    } catch {
      onToast?.({ title: 'Could not reach the portal.', variant: 'error' });
    }
    load();
  };

  const columns = [
    { id: 'receipt_no', header: 'Receipt #', sortable: true, cell: ({ row }) => <strong>{row.receipt_no}</strong> },
    { id: 'receipt_date', header: 'Date', cell: ({ row }) => formatDate(row.receipt_date) },
    { id: 'received_from', header: 'Received from', sortable: true, cell: ({ row }) => row.received_from },
    { id: 'invoice_no', header: 'Invoice', cell: ({ row }) => row.invoice_no || '—' },
    {
      id: 'payment_method', header: 'Method', cell: ({ row }) => (
        <Badge variant={METHOD_BADGE[row.payment_method] || 'default'}>{row.payment_method}</Badge>
      ),
    },
    {
      id: 'amount', header: 'Amount', cell: ({ row }) =>
        <span className="inv-amount">GH₵{money(row.amount)}</span>,
    },
    {
      id: 'actions', header: '', cell: ({ row }) => (
        <div className="inv-row-actions">
          <Button variant="ghost" size="sm" aria-label="Print receipt" onClick={() => printReceipt(row)}>
            <FiPrinter />
          </Button>
          <Button
            variant="ghost" size="sm" aria-label="Edit receipt"
            onClick={() => {
              setError('');
              setEditing({
                ...row,
                receipt_date: String(row.receipt_date || '').slice(0, 10),
                invoice_id: row.invoice_id ? String(row.invoice_id) : '',
                client_phone: row.client_phone || '',
                payment_reference: row.payment_reference || '',
                description: row.description || '',
              });
            }}
          >
            <FiEdit2 />
          </Button>
          <Button variant="ghost" size="sm" aria-label="Delete receipt" onClick={() => setDeleting(row)}>
            <FiTrash2 />
          </Button>
        </div>
      ),
    },
  ];

  const q = (table.search || '').toLowerCase();
  const filtered = receipts.filter((r) =>
    !q ||
    `${r.receipt_no} ${r.received_from} ${r.invoice_no || ''} ${r.description || ''} ${r.payment_reference || ''}`
      .toLowerCase().includes(q)
  );
  const { paged, totalPages } = pageRows(sortRows(filtered, table.sort, SORT_ACCESSORS), table);
  const filteredTotal = filtered.reduce((sum, r) => sum + Number(r.amount || 0), 0);

  const invoiceOptions = invoices.map((i) => ({
    value: String(i.id),
    label: `${i.invoice_no} — ${i.client_name}${Number(i.totals?.balance) > 0 ? ` (GH₵${money(i.totals.balance)} outstanding)` : ''}`,
  }));

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Payment Receipts</CardTitle>
          <CardActions>
            <Button variant="primary" size="sm" onClick={newReceipt}>
              <FiPlus /> New Receipt
            </Button>
          </CardActions>
        </CardHeader>
        {loadError ? <p className="mgr-inline-error rct-load-error">{loadError}</p> : null}
        <Table variant="soft" paramPrefix="receipts">
          <TableHeader><TableSearch placeholder="Search receipts..." /></TableHeader>
          <TableContent
            variant="soft" columns={sortableColumns(columns, table)} data={paged} rowKey={(r) => r.id}
            emptyText="No receipts yet. Use New Receipt to record a payment."
          />
          <TableFooter>
            <TablePagination
              totalPages={totalPages}
              totalItems={filtered.length}
            />
          </TableFooter>
        </Table>
        {filtered.length ? (
          <p className="rct-total">
            {q ? 'Total of matching receipts' : 'Total received'}: <strong>GH₵{money(filteredTotal)}</strong>
          </p>
        ) : null}
      </Card>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogPortal>
          <DialogOverlay />
          <DialogContent className="inv-dialog rct-dialog">
            <DialogTitle>{editing?.id ? `Edit receipt ${editing.receipt_no}` : 'New receipt'}</DialogTitle>
            <DialogDescription>
              Record money received from a client. Linking an invoice fills in the
              client and outstanding balance; it does not change the invoice itself.
            </DialogDescription>

            {editing ? (
              <div className="inv-form">
                <div className="inv-grid">
                  <Field><FieldLabel>Receipt #</FieldLabel><FieldControl>
                    <Input value={editing.receipt_no} onChange={setField('receipt_no')} placeholder="SIDMANRCT001" />
                  </FieldControl></Field>
                  <Field><FieldLabel>Date</FieldLabel><FieldControl>
                    <Input type="date" value={editing.receipt_date || ''} onChange={setField('receipt_date')} />
                  </FieldControl></Field>
                </div>

                <Field><FieldLabel>Against invoice (optional)</FieldLabel><FieldControl>
                  <Combobox
                    aria-label="Against invoice"
                    value={editing.invoice_id || ''}
                    onValueChange={pickInvoice}
                    options={invoiceOptions}
                    placeholder="Link to an invoice"
                    searchPlaceholder="Search invoices..."
                    emptyMessage="No invoices yet."
                    clearable
                  />
                </FieldControl></Field>

                <div className="inv-grid">
                  <Field><FieldLabel>Received from</FieldLabel><FieldControl>
                    <Input value={editing.received_from} onChange={setField('received_from')} placeholder="Client or company name" />
                  </FieldControl></Field>
                  <Field><FieldLabel>Client phone</FieldLabel><FieldControl>
                    <Input value={editing.client_phone} onChange={setField('client_phone')} />
                  </FieldControl></Field>
                </div>

                <div className="inv-grid">
                  <Field><FieldLabel>Amount (GH₵)</FieldLabel><FieldControl>
                    <Input value={editing.amount} onChange={setField('amount')} inputMode="decimal" placeholder="0.00" />
                  </FieldControl></Field>
                  <Field><FieldLabel>Payment method</FieldLabel><FieldControl>
                    <Dropdown
                      aria-label="Payment method"
                      value={editing.payment_method}
                      onValueChange={(v) => setEditing((s) => ({ ...s, payment_method: v ?? 'Cash' }))}
                      options={PAYMENT_METHODS.map((m) => ({ value: m, label: m }))}
                    />
                  </FieldControl></Field>
                  <Field><FieldLabel>{REFERENCE_LABEL[editing.payment_method] || 'Reference'}</FieldLabel><FieldControl>
                    <Input value={editing.payment_reference} onChange={setField('payment_reference')} />
                  </FieldControl></Field>
                </div>

                {amountOrZero(editing.amount) > 0 ? (
                  <p className="rct-words">{amountInWords(editing.amount)}</p>
                ) : null}

                <Field><FieldLabel>Being payment for</FieldLabel><FieldControl>
                  <Textarea
                    value={editing.description}
                    onChange={setField('description')}
                    rows={2}
                    placeholder="e.g. Clearing charges — 2019 HAVAL H6"
                  />
                </FieldControl></Field>

                {error ? <p className="mgr-inline-error">{error}</p> : null}

                <div className="inv-actions">
                  <Button variant="primary" onClick={save} disabled={saving}>
                    <FiSave /> {saving ? 'Saving…' : 'Save receipt'}
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      const problem = validate(editing);
                      if (problem) { setError(problem); return; }
                      printReceipt({ ...editing, invoice_no: invoiceNoFor(editing.invoice_id) });
                    }}
                  >
                    <FiPrinter /> Save as PDF
                  </Button>
                  <Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                </div>
              </div>
            ) : null}
          </DialogContent>
        </DialogPortal>
      </Dialog>

      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogPortal>
          <DialogOverlay />
          <DialogContent>
            <DialogTitle>Delete receipt {deleting?.receipt_no}?</DialogTitle>
            <DialogDescription>
              This permanently removes the GH₵{money(deleting?.amount)} receipt from{' '}
              {deleting?.received_from}. It cannot be undone.
            </DialogDescription>
            <div className="inv-actions" style={{ marginTop: '1rem' }}>
              <Button variant="destructive" onClick={confirmDelete}><FiTrash2 /> Delete</Button>
              <Button variant="ghost" onClick={() => setDeleting(null)}>Cancel</Button>
            </div>
          </DialogContent>
        </DialogPortal>
      </Dialog>
    </>
  );
}
