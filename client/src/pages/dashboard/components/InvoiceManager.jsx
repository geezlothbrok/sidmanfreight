import { useCallback, useEffect, useMemo, useState } from 'react';
import { FiPlus, FiEdit2, FiTrash2, FiPrinter, FiSave, FiX } from 'react-icons/fi';
import {
  Card, CardHeader, CardTitle, CardActions, Button, Badge,
  Table, TableHeader, TableSearch, TableContent, TableFooter, TablePagination, useTableState,
  Field, FieldLabel, FieldControl, FieldDescription, Input, Dropdown, Combobox,
  Dialog, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription,
} from '@rfdtech/components';

import { authFetch, fetchList, postForm } from '../../../utils/authFetch';
import { amountOrZero, parseAmount } from '../../../utils/amount';
import ConfirmDelete from './ConfirmDelete';
import {
  DEFAULT_ITEMS, SECTION_LABELS, computeTotals, printInvoice,
} from '../../../utils/invoiceDocument';
import { pageRows, sortRows, sortableColumns } from './tableSorting';

const money = (n) =>
  Number(n || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const shortDate = (ts) => {
  const d = ts ? new Date(String(ts).replace(' ', 'T')) : null;
  return d && !Number.isNaN(d.getTime())
    ? d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    : '';
};

/** One line per shipment in the picker: who, which B/L, when, and any warning. */
const shipmentLabel = (s) => {
  const flags = [];
  if (s.invoice_no) flags.push(`already on ${s.invoice_no}`);
  else if (!Number(s.approved)) flags.push('awaiting approval');
  return [
    s.clientName,
    s.containerNo,
    shortDate(s.timestamp),
  ].filter(Boolean).join(' — ') + (flags.length ? ` (${flags.join(', ')})` : '');
};

const blank = () => ({
  id: '', invoice_no: '', invoice_date: new Date().toISOString().slice(0, 10),
  client_name: '', client_address: '', client_phone: '', subject: '',
  mode: 'INBOUND - SEA', bl_no: '', consolidation: 'CONSO',
  vat_rate: 20, deposit: 0, status: 'Draft', notes: '',
  items: DEFAULT_ITEMS.map((i) => ({ ...i })),
});

const SORT_ACCESSORS = {
  invoice_no: (r) => r.invoice_no || '',
  client_name: (r) => r.client_name || '',
};

export default function InvoiceManager({ apiUrl, onToast }) {
  const [invoices, setInvoices] = useState([]);
  const [shipments, setShipments] = useState([]);
  const [shipmentId, setShipmentId] = useState('');
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [deleting, setDeleting] = useState(null);

  const table = useTableState({ paramPrefix: 'invoices', defaultPageSize: 10 });

  const load = useCallback(async () => {
    try {
      setInvoices(await fetchList(`${apiUrl}?action=get_invoices`));
      setLoadError('');
    } catch (err) {
      setLoadError(err.message);
    }
  }, [apiUrl]);

  useEffect(() => { load(); }, [load]);

  // Refetched each time the form opens, so a shipment logged a minute ago is
  // already in the list.
  const loadShipments = useCallback(async () => {
    try {
      const res = await authFetch(`${apiUrl}?action=get_invoice_shipments`);
      const data = await res.json().catch(() => []);
      if (Array.isArray(data)) setShipments(data);
    } catch {
      /* the picker just stays empty; typing the details still works */
    }
  }, [apiUrl]);

  const openForm = (draft) => {
    setShipmentId('');
    setError('');
    setEditing(draft);
    loadShipments();
  };

  /** Fills the client block from a logged shipment. Subject stays the manager's to write. */
  const pickShipment = (value) => {
    const id = value ?? '';
    setShipmentId(id);
    const s = shipments.find((x) => String(x.id) === String(id));
    if (!s) return;
    setEditing((v) => {
      const next = { ...v, client_name: s.clientName || v.client_name };
      if (s.client_phone) next.client_phone = s.client_phone;
      if (s.client_location) next.client_address = s.client_location;
      if (s.containerNo) next.bl_no = s.containerNo;
      if (s.regime === 'Export') next.mode = (v.mode || 'INBOUND - SEA').replace(/^INBOUND/i, 'OUTBOUND');
      if (s.regime === 'Import') next.mode = (v.mode || 'INBOUND - SEA').replace(/^OUTBOUND/i, 'INBOUND');
      return next;
    });
  };

  const shipmentOptions = useMemo(
    () => shipments.map((s) => ({ value: String(s.id), label: shipmentLabel(s) })),
    [shipments]
  );
  const pickedShipment = shipments.find((x) => String(x.id) === String(shipmentId));

  // Totals recompute as the user types, using the same rule the server applies.
  const totals = useMemo(
    () => (editing ? computeTotals(editing.items, editing.vat_rate, editing.deposit) : null),
    [editing]
  );

  const setField = (k) => (e) =>
    setEditing((v) => ({ ...v, [k]: e?.target ? e.target.value : e }));

  const setItem = (index, key) => (e) =>
    setEditing((v) => {
      const items = v.items.map((it, i) =>
        i === index ? { ...it, [key]: e.target.value } : it
      );
      return { ...v, items };
    });

  const addRow = (section) =>
    setEditing((v) => ({ ...v, items: [...v.items, { section, description: '', qty: '', rate: '' }] }));

  const removeRow = (index) =>
    setEditing((v) => ({ ...v, items: v.items.filter((_, i) => i !== index) }));

  /** Pre-fills the next number in the SIDMANFCL### series. */
  const newInvoice = async () => {
    const draft = blank();
    try {
      const res = await authFetch(`${apiUrl}?action=next_invoice_no`);
      const data = await res.json().catch(() => ({}));
      if (data.invoice_no) draft.invoice_no = data.invoice_no;
    } catch {
      /* leave it blank for the user to type */
    }
    openForm(draft);
  };

  /** What the server would refuse, said before the round trip. */
  const validate = (inv) => {
    if (!String(inv.invoice_no || '').trim()) return 'Enter an invoice number.';
    if (!String(inv.client_name || '').trim()) return 'Enter the client name.';
    for (const it of inv.items) {
      const desc = String(it.description || '').trim();
      const label = desc || 'a charge line';
      if (Number.isNaN(parseAmount(it.qty))) return `The quantity for ${label} is not a number.`;
      if (Number.isNaN(parseAmount(it.rate))) return `The rate for ${label} is not a number.`;
      if (!desc && parseAmount(it.qty) * parseAmount(it.rate) !== 0) {
        return 'One of the charge lines has an amount but no description. Add a description or remove the line.';
      }
    }
    if (Number.isNaN(parseAmount(inv.vat_rate))) return 'The VAT rate is not a number.';
    if (Number.isNaN(parseAmount(inv.deposit))) return 'The deposit is not a number.';
    return '';
  };

  const save = async () => {
    const problem = validate(editing);
    if (problem) { setError(problem); return; }
    setSaving(true); setError('');
    try {
      const { items, totals: _totals, ...fields } = editing;
      await postForm(`${apiUrl}?action=save_invoice`, { ...fields, items: JSON.stringify(items) });
      onToast?.({ title: `Invoice ${editing.invoice_no} saved`, variant: 'success' });
      setEditing(null);
      load();
    } catch (err) {
      setError(err.message);
    }
    setSaving(false);
  };

  const confirmDelete = async () => {
    const row = deleting;
    setDeleting(null);
    try {
      await postForm(`${apiUrl}?action=delete_invoice`, { id: row.id });
      onToast?.({ title: `Invoice ${row.invoice_no} deleted`, variant: 'success' });
    } catch (err) {
      onToast?.({ title: err.message, variant: 'error' });
    }
    load();
  };

  const editRow = (row) => openForm({
    ...row,
    items: (row.items || []).map((i) => ({ ...i, qty: i.qty ?? '', rate: i.rate ?? '' })),
  });

  // Managers click the invoice number or the status expecting to change it
  // (the pencil sits at the far right, off-screen on a laptop), so both open
  // the edit form too.
  const columns = [
    {
      id: 'invoice_no', header: 'Invoice #', sortable: true, cell: ({ row }) => (
        <button type="button" className="inv-cell-link" onClick={() => editRow(row)} title="Edit invoice">
          <strong>{row.invoice_no}</strong>
        </button>
      ),
    },
    { id: 'client_name', header: 'Client', sortable: true, cell: ({ row }) => row.client_name },
    { id: 'subject', header: 'Subject', cell: ({ row }) => row.subject || '—' },
    { id: 'bl_no', header: 'B/L no.', cell: ({ row }) => row.bl_no || '—' },
    {
      id: 'total', header: 'Total', cell: ({ row }) =>
        <span className="inv-amount">GH₵{money(row.totals?.total)}</span>,
    },
    {
      id: 'balance', header: 'Outstanding', cell: ({ row }) =>
        <span className="inv-amount">GH₵{money(row.totals?.balance)}</span>,
    },
    {
      id: 'status', header: 'Status', cell: ({ row }) => (
        <button
          type="button" className="inv-cell-link"
          onClick={() => editRow(row)}
          title="Change status"
          aria-label={`Status ${row.status}. Edit invoice ${row.invoice_no} to change it`}
        >
          <Badge variant={row.status === 'Paid' ? 'success' : row.status === 'Issued' ? 'primary' : 'default'}>
            {row.status}
          </Badge>
        </button>
      ),
    },
    {
      id: 'actions', header: '', cell: ({ row }) => (
        <div className="inv-row-actions">
          <Button variant="ghost" size="sm" aria-label="Print invoice" onClick={() => printInvoice(row)}>
            <FiPrinter />
          </Button>
          <Button
            variant="ghost" size="sm" aria-label="Edit invoice"
            onClick={() => editRow(row)}
          >
            <FiEdit2 />
          </Button>
          <Button variant="ghost" size="sm" aria-label="Delete invoice" onClick={() => setDeleting(row)}>
            <FiTrash2 />
          </Button>
        </div>
      ),
    },
  ];

  const filtered = invoices.filter((i) =>
    !table.search ||
    `${i.invoice_no} ${i.client_name} ${i.subject} ${i.bl_no}`.toLowerCase().includes(table.search.toLowerCase())
  );
  const { paged, totalPages } = pageRows(sortRows(filtered, table.sort, SORT_ACCESSORS), table);

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Client Invoices</CardTitle>
          <CardActions>
            <Button variant="primary" size="sm" onClick={newInvoice}>
              <FiPlus /> New Invoice
            </Button>
          </CardActions>
        </CardHeader>
        {loadError ? <p className="mgr-inline-error rct-load-error">{loadError}</p> : null}
        <Table variant="soft" paramPrefix="invoices">
          <TableHeader><TableSearch placeholder="Search invoices..." /></TableHeader>
          <TableContent variant="soft" columns={sortableColumns(columns, table)} data={paged} rowKey={(r) => r.id} />
          <TableFooter>
            <TablePagination
              totalPages={totalPages}
              totalItems={filtered.length}
            />
          </TableFooter>
        </Table>
      </Card>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogPortal>
          <DialogOverlay />
          <DialogContent className="inv-dialog">
            <DialogTitle>{editing?.id ? `Edit invoice ${editing.invoice_no}` : 'New invoice'}</DialogTitle>
            <DialogDescription>
              Every field is editable. VAT is charged on the contract service
              charges only — third-party payments pass through untaxed. Saving an
              invoice as Paid records its total as income in Finances.
            </DialogDescription>

            {editing ? (
              <div className="inv-form">
                <Field>
                  <FieldLabel>From logged shipment</FieldLabel>
                  <FieldControl>
                    <Combobox
                      aria-label="From logged shipment"
                      value={shipmentId}
                      onValueChange={pickShipment}
                      options={shipmentOptions}
                      placeholder="Pick a shipment to fill in the client details"
                      searchPlaceholder="Search by client or B/L no..."
                      emptyMessage="No logged shipments yet."
                      clearable
                    />
                  </FieldControl>
                  <FieldDescription>
                    {pickedShipment?.invoice_no
                      ? `Heads up: this B/L is already on invoice ${pickedShipment.invoice_no}.`
                      : pickedShipment && !pickedShipment.client_phone
                        ? 'No phone or address on file for this client. Link the shipment to a customer, or type them below.'
                        : 'Fills in the client name, phone, address and B/L no. You can still edit everything.'}
                  </FieldDescription>
                </Field>

                <div className="inv-grid">
                  <Field><FieldLabel>Invoice #</FieldLabel><FieldControl>
                    <Input value={editing.invoice_no} onChange={setField('invoice_no')} placeholder="SIDMANFCL003" />
                  </FieldControl></Field>
                  <Field><FieldLabel>Date</FieldLabel><FieldControl>
                    <Input type="date" value={editing.invoice_date?.slice(0, 10) || ''} onChange={setField('invoice_date')} />
                  </FieldControl></Field>
                  <Field><FieldLabel>Status</FieldLabel><FieldControl>
                    <Dropdown
                      aria-label="Status"
                      value={editing.status}
                      onValueChange={(v) => setEditing((s) => {
                        const status = v ?? 'Draft';
                        // Paid means fully paid: fill the deposit so Outstanding reads 0.
                        if (status === 'Paid') {
                          const { total } = computeTotals(s.items, s.vat_rate, s.deposit);
                          if (amountOrZero(s.deposit) < total) return { ...s, status, deposit: String(total) };
                        }
                        return { ...s, status };
                      })}
                      options={['Draft', 'Issued', 'Paid'].map((v) => ({ value: v, label: v }))}
                    />
                  </FieldControl></Field>
                </div>

                <div className="inv-grid">
                  <Field><FieldLabel>Client name</FieldLabel><FieldControl>
                    <Input value={editing.client_name} onChange={setField('client_name')} />
                  </FieldControl></Field>
                  <Field><FieldLabel>Client phone</FieldLabel><FieldControl>
                    <Input value={editing.client_phone} onChange={setField('client_phone')} />
                  </FieldControl></Field>
                  <Field><FieldLabel>Address</FieldLabel><FieldControl>
                    <Input value={editing.client_address} onChange={setField('client_address')} />
                  </FieldControl></Field>
                </div>

                <div className="inv-grid">
                  <Field><FieldLabel>Subject</FieldLabel><FieldControl>
                    <Input value={editing.subject} onChange={setField('subject')} placeholder="2019 HAVAL H6" />
                  </FieldControl></Field>
                  <Field><FieldLabel>Mode</FieldLabel><FieldControl>
                    <Input value={editing.mode} onChange={setField('mode')} />
                  </FieldControl></Field>
                  <Field><FieldLabel>B/L no.</FieldLabel><FieldControl>
                    <Input value={editing.bl_no} onChange={setField('bl_no')} />
                  </FieldControl></Field>
                </div>

                {[1, 2].map((section) => (
                  <div key={section} className="inv-section">
                    <p className="inv-section-title">{SECTION_LABELS[section]}</p>
                    <table className="inv-edit-table">
                      <thead>
                        <tr><th>Description</th><th>Qty</th><th>Rate</th><th>Amount</th><th /></tr>
                      </thead>
                      <tbody>
                        {editing.items.map((it, i) =>
                          Number(it.section) !== section ? null : (
                            <tr key={i}>
                              <td><Input value={it.description} onChange={setItem(i, 'description')} /></td>
                              <td><Input value={it.qty} onChange={setItem(i, 'qty')} inputMode="decimal" /></td>
                              <td><Input value={it.rate} onChange={setItem(i, 'rate')} inputMode="decimal" /></td>
                              <td className="inv-amount-cell">
                                {money(amountOrZero(it.qty) * amountOrZero(it.rate))}
                              </td>
                              <td>
                                <Button variant="ghost" size="sm" aria-label="Remove line" onClick={() => removeRow(i)}>
                                  <FiX />
                                </Button>
                              </td>
                            </tr>
                          )
                        )}
                      </tbody>
                    </table>
                    <Button variant="secondary" size="sm" onClick={() => addRow(section)}>
                      <FiPlus /> Add line
                    </Button>
                  </div>
                ))}

                <div className="inv-grid inv-grid--narrow">
                  <Field><FieldLabel>VAT rate (%)</FieldLabel><FieldControl>
                    <Input value={editing.vat_rate} onChange={setField('vat_rate')} inputMode="decimal" />
                  </FieldControl></Field>
                </div>

                {totals ? (
                  <dl className="inv-totals">
                    <div><dt>Sub total 1 (3rd party)</dt><dd>{money(totals.subTotal1)}</dd></div>
                    <div><dt>Sub total 2 (services)</dt><dd>{money(totals.subTotal2)}</dd></div>
                    <div><dt>Subtotal</dt><dd>{money(totals.subtotal)}</dd></div>
                    <div><dt>VAT {amountOrZero(editing.vat_rate)}% on services</dt><dd>{money(totals.vat)}</dd></div>
                    <div className="tot"><dt>Total bill</dt><dd>GH₵{money(totals.total)}</dd></div>
                    {/* Entered right here: this is where managers look for it, and
                        Outstanding updates as they type. */}
                    <div className="dep">
                      <dt><label htmlFor="inv-deposit">Deposit paid</label></dt>
                      <dd>
                        <Input
                          id="inv-deposit"
                          className="inv-deposit-input"
                          value={editing.deposit}
                          onChange={(e) =>
                            setEditing((v) => ({ ...v, deposit: e.target.value.replace(/[^\d.]/g, '') }))
                          }
                          onFocus={(e) => e.target.select()}
                          inputMode="decimal"
                          placeholder="0.00"
                        />
                      </dd>
                    </div>
                    <div className="bal"><dt>Outstanding</dt><dd>GH₵{money(totals.balance)}</dd></div>
                  </dl>
                ) : null}

                {error ? <p className="mgr-inline-error">{error}</p> : null}

                <div className="inv-actions">
                  <Button variant="primary" onClick={save} disabled={saving}>
                    <FiSave /> {saving ? 'Saving…' : 'Save invoice'}
                  </Button>
                  <Button variant="secondary" onClick={() => printInvoice(editing)}>
                    <FiPrinter /> Save as PDF
                  </Button>
                  <Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                </div>
              </div>
            ) : null}
          </DialogContent>
        </DialogPortal>
      </Dialog>

      <ConfirmDelete
        title={deleting ? `Delete invoice ${deleting.invoice_no}?` : ''}
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      >
        This permanently removes the GH₵{money(deleting?.totals?.total)} invoice for{' '}
        {deleting?.client_name}
        {deleting?.status === 'Paid' ? ', and takes its income out of Finances' : ''}. It cannot be undone.
      </ConfirmDelete>
    </>
  );
}
