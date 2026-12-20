import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { DescriptionOutlined, Inventory2Outlined, PaymentsOutlined, PersonAddAlt1Outlined, ShoppingCartOutlined } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import { ResponsiveTableContainer as TableContainer } from './ResponsiveTableContainer';
import { WorkspaceDialog as Dialog } from './WorkspaceDialog';
import { usePaginatedRows } from './usePaginatedRows';
import { DateRangeFilter, filterRowsByDateRangeAndQuery } from './DateRangeFilter';
import { SearchFilter } from './SearchFilter';
import { TableStatus } from './TableStatus';

type Supplier = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  billingAddress: string | null;
  active: boolean;
};
type PurchaseBill = {
  id: string;
  supplierId: string;
  supplierName: string;
  billNumber: string;
  supplierReference: string | null;
  issueDate: string;
  dueDate: string;
  total: number;
  balanceDue: number;
  status: string;
};
type Payable = {
  id: string;
  billNumber: string;
  supplierName: string;
  issueDate: string;
  dueDate: string;
  total: number;
  amountPaid: number;
  balanceDue: number;
};
type PurchaseOrder = {
  id: string;
  supplierId: string;
  supplierName: string;
  orderNumber: string;
  orderedOn: string;
  expectedOn: string;
  notes: string | null;
  total: number;
  status: string;
  billNumber: string | null;
};
type PurchaseReturn = {
  id: string;
  billId: string;
  returnNumber: string;
  returnedOn: string;
  reason: string;
  amount: number;
  taxTotal: number;
};
type Account = {
  id: string;
  code: string;
  name: string;
  accountType: string;
  cashBank: boolean;
  active: boolean;
};
type TaxCode = {
  id: string;
  code: string;
  name: string;
  scope: 'SALES' | 'PURCHASE';
  rate: number;
  accountId: string;
  accountCode: string;
  accountName: string;
  active: boolean;
};
type InventoryItem = {
  id: string;
  sku: string;
  name: string;
  unitOfMeasure: string;
  revenueAccountId: string;
  inventoryAccountId: string;
  cogsAccountId: string;
  active: boolean;
  quantityOnHand: number;
  inventoryValue: number;
};
type Warehouse = { id: string; code: string; name: string; active: boolean };
export type PurchasesPage = 'bills' | 'suppliers' | 'payables' | 'orders' | 'returns';

function localDate() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: 'include',
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });
  const text = await response.text();
  let payload: unknown;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      throw new Error(response.ok ? 'The server returned an unreadable response.' : `Request failed (HTTP ${response.status}).`);
    }
  }
  if (!response.ok) {
    const message = typeof payload === 'object' && payload !== null && 'error' in payload &&
      typeof payload.error === 'string' ? payload.error : `Request failed (HTTP ${response.status}).`;
    throw new Error(message);
  }
  return payload as T;
}

export function PurchasesWorkspace({
  companyId,
  currencyCode,
  page,
  onPageChange,
}: {
  companyId: string;
  currencyCode: string;
  page: PurchasesPage;
  onPageChange: (page: PurchasesPage) => void;
}) {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [bills, setBills] = useState<PurchaseBill[]>([]);
  const [payables, setPayables] = useState<Payable[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [purchaseReturns, setPurchaseReturns] = useState<PurchaseReturn[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [taxCodes, setTaxCodes] = useState<TaxCode[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [rangeFrom, setRangeFrom] = useState('');
  const [rangeTo, setRangeTo] = useState('');
  const [rangeQuery, setRangeQuery] = useState('');
  const [supplierQuery, setSupplierQuery] = useState('');
  const [supplierDialog, setSupplierDialog] = useState(false);
  const [billDialog, setBillDialog] = useState(false);
  const [orderDialog, setOrderDialog] = useState(false);
  const [paymentBill, setPaymentBill] = useState<PurchaseBill | null>(null);
  const [returnBill, setReturnBill] = useState<PurchaseBill | null>(null);
  const [supplierForm, setSupplierForm] = useState({ name: '', email: '', phone: '', billingAddress: '' });
  const [billForm, setBillForm] = useState({
    supplierId: '',
    issueDate: localDate(),
    dueDate: localDate(),
    supplierReference: '',
    notes: '',
    purchaseOrderId: '',
    expenseAccountId: '',
    inventoryItemId: '',
    warehouseId: '',
    taxCodeId: '',
    description: '',
    quantity: '1',
    unitPrice: '',
  });
  const [paymentForm, setPaymentForm] = useState({
    cashAccountId: '',
    paidOn: localDate(),
    amount: '',
  });
  const [orderForm, setOrderForm] = useState({
    supplierId: '',
    orderedOn: localDate(),
    expectedOn: localDate(),
    notes: '',
    expenseAccountId: '',
    description: '',
    quantity: '1',
    unitPrice: '',
  });
  const [returnForm, setReturnForm] = useState({
    returnedOn: localDate(),
    reason: '',
    amount: '',
    inventoryItemId: '',
    warehouseId: '',
    quantity: '',
  });

  const expenseAccounts = useMemo(
    () => accounts.filter((account) => account.active && account.accountType === 'EXPENSE'),
    [accounts],
  );
  const cashAccounts = useMemo(
    () => accounts.filter((account) => account.active && account.cashBank),
    [accounts],
  );
  const formatMoney = (value: number) => new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: currencyCode,
  }).format(value);

  async function loadData() {
    const [supplierRows, billRows, payableRows, accountRows, taxCodeRows, orderRows, returnRows, itemRows, warehouseRows] = await Promise.all([
      request<Supplier[]>(`/v1/companies/${companyId}/suppliers`),
      request<PurchaseBill[]>(`/v1/companies/${companyId}/purchase-bills`),
      request<Payable[]>(`/v1/companies/${companyId}/reports/payables`),
      request<Account[]>(`/v1/companies/${companyId}/accounts`),
      request<TaxCode[]>(`/v1/companies/${companyId}/tax-codes`),
      request<PurchaseOrder[]>(`/v1/companies/${companyId}/purchase-orders`),
      request<PurchaseReturn[]>(`/v1/companies/${companyId}/purchase-returns`),
      request<InventoryItem[]>(`/v1/companies/${companyId}/inventory/items`),
      request<Warehouse[]>(`/v1/companies/${companyId}/warehouses`),
    ]);
    setSuppliers(supplierRows);
    setBills(billRows);
    setPayables(payableRows);
    setAccounts(accountRows);
    setTaxCodes(taxCodeRows);
    setPurchaseOrders(orderRows);
    setPurchaseReturns(returnRows);
    setInventoryItems(itemRows);
    setWarehouses(warehouseRows);
    setBillForm((current) => ({
      ...current,
      supplierId: current.supplierId || supplierRows.find((supplier) => supplier.active)?.id || '',
      expenseAccountId: current.expenseAccountId || accountRows.find((account) => account.accountType === 'EXPENSE')?.id || '',
      taxCodeId: current.taxCodeId,
    }));
    setPaymentForm((current) => ({
      ...current,
      cashAccountId: current.cashAccountId || accountRows.find((account) => account.cashBank)?.id || '',
    }));
    setOrderForm((current) => ({
      ...current,
      supplierId: current.supplierId || supplierRows.find((supplier) => supplier.active)?.id || '',
      expenseAccountId: current.expenseAccountId || accountRows.find((account) => account.accountType === 'EXPENSE')?.id || '',
    }));
  }

  useEffect(() => {
    let active = true;
    loadData()
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load purchases.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [companyId]);

  async function submitSupplier(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await request(`/v1/companies/${companyId}/suppliers`, {
        method: 'POST',
        body: JSON.stringify(supplierForm),
      });
      await loadData();
      setSupplierForm({ name: '', email: '', phone: '', billingAddress: '' });
      setSupplierDialog(false);
      setNotice('Supplier added.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not add supplier.');
    } finally {
      setSaving(false);
    }
  }

  async function submitBill(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await request(`/v1/companies/${companyId}/purchase-bills`, {
        method: 'POST',
        body: JSON.stringify({
          supplierId: billForm.supplierId,
          issueDate: billForm.issueDate,
          dueDate: billForm.dueDate,
          supplierReference: billForm.supplierReference,
          notes: billForm.notes,
          purchaseOrderId: billForm.purchaseOrderId || null,
          lines: [{
            expenseAccountId: billForm.expenseAccountId,
            description: billForm.description,
            quantity: Number(billForm.quantity),
            unitPrice: Number(billForm.unitPrice),
            taxCodeId: billForm.taxCodeId || null,
            inventoryItemId: billForm.inventoryItemId || null,
            warehouseId: billForm.inventoryItemId ? billForm.warehouseId || null : null,
          }],
        }),
      });
      await loadData();
      setBillForm((current) => ({ ...current, inventoryItemId: '', warehouseId: '' }));
      setBillDialog(false);
      setNotice('Purchase bill posted to the books.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create purchase bill.');
    } finally {
      setSaving(false);
    }
  }

  async function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await request(`/v1/companies/${companyId}/purchase-orders`, {
        method: 'POST',
        body: JSON.stringify({
          supplierId: orderForm.supplierId,
          orderedOn: orderForm.orderedOn,
          expectedOn: orderForm.expectedOn,
          notes: orderForm.notes,
          lines: [{
            expenseAccountId: orderForm.expenseAccountId,
            description: orderForm.description,
            quantity: Number(orderForm.quantity),
            unitPrice: Number(orderForm.unitPrice),
          }],
        }),
      });
      await loadData();
      setOrderDialog(false);
      setOrderForm((current) => ({ ...current, description: '', unitPrice: '', notes: '' }));
      setNotice('Purchase order created.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create purchase order.');
    } finally {
      setSaving(false);
    }
  }

  async function submitReturn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!returnBill) return;
    setSaving(true);
    setError('');
    try {
      await request(`/v1/companies/${companyId}/purchase-bills/${returnBill.id}/returns`, {
        method: 'POST',
        body: JSON.stringify({
          returnedOn: returnForm.returnedOn,
          reason: returnForm.reason,
          amount: Number(returnForm.amount),
          inventoryReturnLines: returnForm.inventoryItemId
            ? [{
              inventoryItemId: returnForm.inventoryItemId,
              warehouseId: returnForm.warehouseId,
              quantity: Number(returnForm.quantity),
            }]
            : [],
        }),
      });
      await loadData();
      setReturnBill(null);
      setReturnForm({ returnedOn: localDate(), reason: '', amount: '', inventoryItemId: '', warehouseId: '', quantity: '' });
      setNotice('Supplier return posted and payable balance updated.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not record supplier return.');
    } finally {
      setSaving(false);
    }
  }

  async function submitPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!paymentBill) return;
    setSaving(true);
    setError('');
    try {
      await request(`/v1/companies/${companyId}/purchase-bills/${paymentBill.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          ...paymentForm,
          amount: Number(paymentForm.amount),
        }),
      });
      await loadData();
      setPaymentBill(null);
      setNotice('Supplier payment recorded.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not record payment.');
    } finally {
      setSaving(false);
    }
  }

  const filteredSuppliers = suppliers.filter((supplier) =>
    `${supplier.name} ${supplier.email ?? ''} ${supplier.phone ?? ''} ${supplier.billingAddress ?? ''} ${supplier.active ? 'active' : 'inactive'}`
      .toLowerCase()
      .includes(supplierQuery.trim().toLowerCase()),
  );
  const supplierPage = usePaginatedRows(filteredSuppliers, supplierQuery);
  const filteredOrders = filterRowsByDateRangeAndQuery(purchaseOrders, (row) => row.orderedOn, rangeFrom, rangeTo, rangeQuery);
  const filteredReturns = filterRowsByDateRangeAndQuery(purchaseReturns, (row) => row.returnedOn, rangeFrom, rangeTo, rangeQuery);
  const filteredPayables = filterRowsByDateRangeAndQuery(payables, (row) => row.dueDate, rangeFrom, rangeTo, rangeQuery);
  const filteredBills = filterRowsByDateRangeAndQuery(bills, (row) => row.issueDate, rangeFrom, rangeTo, rangeQuery);
  const pageFilter = `${rangeFrom}:${rangeTo}:${rangeQuery}`;
  const orderPage = usePaginatedRows(filteredOrders, pageFilter);
  const returnPage = usePaginatedRows(filteredReturns, pageFilter);
  const payablePage = usePaginatedRows(filteredPayables, pageFilter);
  const billPage = usePaginatedRows(filteredBills, pageFilter);

  if (loading) {
    return <Box sx={{ display: 'grid', minHeight: 260, placeItems: 'center' }}><CircularProgress /></Box>;
  }

  return (
    <Box className="purchases-workspace">
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {notice && <Alert severity="success" onClose={() => setNotice('')} sx={{ mb: 2 }}>{notice}</Alert>}
      <Box className="workspace-module-toolbar purchases-toolbar">
        <Tabs value={page} onChange={(_, value: PurchasesPage) => onPageChange(value)}
          className="purchases-tabs workspace-module-tabs" variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile
          aria-label="Purchases views">
          <Tab id="purchases-tab-bills" aria-controls="purchases-tabpanel" value="bills" label="Bills" />
          <Tab id="purchases-tab-suppliers" aria-controls="purchases-tabpanel" value="suppliers" label="Suppliers" />
          <Tab id="purchases-tab-payables" aria-controls="purchases-tabpanel" value="payables" label="Payables" />
          <Tab id="purchases-tab-orders" aria-controls="purchases-tabpanel" value="orders" label="Orders" />
          <Tab id="purchases-tab-returns" aria-controls="purchases-tabpanel" value="returns" label="Returns" />
        </Tabs>
      </Box>
      {page === 'suppliers' && (
        <SearchFilter
          label="Suppliers"
          value={supplierQuery}
          onChange={setSupplierQuery}
          total={suppliers.length}
          visible={filteredSuppliers.length}
          actions={<Button variant="contained" startIcon={<PersonAddAlt1Outlined />} onClick={() => { setError(''); setSupplierDialog(true); }}>Add supplier</Button>}
        />
      )}
      {page === 'orders' && <DateRangeFilter label="Purchase orders" from={rangeFrom} to={rangeTo}
        onFromChange={setRangeFrom} onToChange={setRangeTo} total={purchaseOrders.length} visible={filteredOrders.length}
        query={rangeQuery} onQueryChange={setRangeQuery} searchLabel="purchase orders"
        actions={<Button variant="contained" startIcon={<ShoppingCartOutlined />} onClick={() => { setError(''); setOrderDialog(true); }}>New order</Button>} />}
      {page === 'returns' && <DateRangeFilter label="Supplier returns" from={rangeFrom} to={rangeTo}
        onFromChange={setRangeFrom} onToChange={setRangeTo} total={purchaseReturns.length} visible={filteredReturns.length}
        query={rangeQuery} onQueryChange={setRangeQuery} searchLabel="supplier returns" />}
      {page === 'payables' && <DateRangeFilter label="Supplier payables" from={rangeFrom} to={rangeTo}
        onFromChange={setRangeFrom} onToChange={setRangeTo} total={payables.length} visible={filteredPayables.length}
        query={rangeQuery} onQueryChange={setRangeQuery} searchLabel="supplier payables" />}
      {page === 'bills' && <DateRangeFilter label="Purchase bills" from={rangeFrom} to={rangeTo}
        onFromChange={setRangeFrom} onToChange={setRangeTo} total={bills.length} visible={filteredBills.length}
        query={rangeQuery} onQueryChange={setRangeQuery} searchLabel="purchase bills"
        actions={<Button variant="contained" startIcon={<DescriptionOutlined />} onClick={() => { setError(''); setBillDialog(true); }}>New bill</Button>} />}
      <Paper className="dashboard-panel purchases-table-panel" elevation={0}
        role="tabpanel" id="purchases-tabpanel" aria-labelledby={`purchases-tab-${page}`} tabIndex={0}>
        {page === 'suppliers' ? (
          <TableContainer>
            <Table size="small" aria-label="Suppliers">
              <TableHead><TableRow><TableCell>Supplier</TableCell><TableCell>Email</TableCell><TableCell>Phone</TableCell><TableCell>Status</TableCell></TableRow></TableHead>
              <TableBody>
                {supplierPage.visibleRows.map((supplier) => (
                  <TableRow key={supplier.id}>
                    <TableCell>{supplier.name}</TableCell><TableCell>{supplier.email || '—'}</TableCell>
                    <TableCell>{supplier.phone || '—'}</TableCell><TableCell><TableStatus status={supplier.active ? 'ACTIVE' : 'INACTIVE'} /></TableCell>
                  </TableRow>
                ))}
                {!filteredSuppliers.length && <TableRow><TableCell colSpan={4}>{suppliers.length ? 'No suppliers match your search.' : 'No suppliers yet.'}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </TableContainer>
        ) : page === 'orders' ? (
          <TableContainer>
            <Table size="small" aria-label="Purchase orders">
              <TableHead><TableRow><TableCell>Order</TableCell><TableCell>Supplier</TableCell><TableCell>Ordered</TableCell><TableCell>Expected</TableCell><TableCell>Status</TableCell><TableCell align="right">Value</TableCell><TableCell /></TableRow></TableHead>
              <TableBody>
                {orderPage.visibleRows.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell>{order.orderNumber}</TableCell><TableCell>{order.supplierName}</TableCell>
                    <TableCell>{order.orderedOn}</TableCell><TableCell>{order.expectedOn}</TableCell>
                    <TableCell><TableStatus
                      status={order.billNumber ? 'BILLED' : order.status}
                      label={order.billNumber ? `Billed · ${order.billNumber}` : order.status}
                    /></TableCell>
                    <TableCell align="right">{formatMoney(order.total)}</TableCell>
                    <TableCell align="right">{order.status === 'OPEN' && <Button size="small" startIcon={<DescriptionOutlined />} onClick={() => {
                      setBillForm((current) => ({ ...current, supplierId: order.supplierId, purchaseOrderId: order.id }));
                      onPageChange('bills');
                      setBillDialog(true);
                    }}>Create bill</Button>}</TableCell>
                  </TableRow>
                ))}
                {!filteredOrders.length && <TableRow><TableCell colSpan={7}>{purchaseOrders.length ? 'No orders match these filters.' : 'No purchase orders recorded yet.'}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </TableContainer>
        ) : page === 'returns' ? (
          <TableContainer>
            <Table size="small" aria-label="Supplier returns">
              <TableHead><TableRow><TableCell>Return</TableCell><TableCell>Bill</TableCell><TableCell>Date</TableCell><TableCell>Reason</TableCell><TableCell align="right">Credit</TableCell><TableCell align="right">Tax reversed</TableCell></TableRow></TableHead>
              <TableBody>
                {returnPage.visibleRows.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>{item.returnNumber}</TableCell><TableCell>{bills.find((bill) => bill.id === item.billId)?.billNumber ?? '—'}</TableCell>
                    <TableCell>{item.returnedOn}</TableCell><TableCell>{item.reason}</TableCell>
                    <TableCell align="right">{formatMoney(item.amount)}</TableCell><TableCell align="right">{formatMoney(item.taxTotal)}</TableCell>
                  </TableRow>
                ))}
                {!filteredReturns.length && <TableRow><TableCell colSpan={6}>{purchaseReturns.length ? 'No returns match these filters.' : 'No supplier returns recorded yet.'}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </TableContainer>
        ) : page === 'payables' ? (
          <TableContainer>
            <Table size="small" aria-label="Supplier payables">
              <TableHead><TableRow><TableCell>Bill</TableCell><TableCell>Supplier</TableCell><TableCell>Due date</TableCell><TableCell align="right">Balance</TableCell></TableRow></TableHead>
              <TableBody>
                {payablePage.visibleRows.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>{item.billNumber}</TableCell><TableCell>{item.supplierName}</TableCell>
                    <TableCell>{item.dueDate}</TableCell><TableCell align="right">{formatMoney(item.balanceDue)}</TableCell>
                  </TableRow>
                ))}
                {!filteredPayables.length && <TableRow><TableCell colSpan={4}>{payables.length ? 'No payables match these filters.' : 'No outstanding payables.'}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </TableContainer>
        ) : (
          <TableContainer>
            <Table size="small" aria-label="Purchase bills">
              <TableHead><TableRow><TableCell>Bill</TableCell><TableCell>Supplier</TableCell><TableCell>Supplier ref.</TableCell><TableCell>Issue date</TableCell><TableCell>Status</TableCell><TableCell align="right">Total</TableCell><TableCell align="right">Due</TableCell><TableCell /></TableRow></TableHead>
              <TableBody>
                {billPage.visibleRows.map((bill) => (
                  <TableRow key={bill.id}>
                    <TableCell>{bill.billNumber}</TableCell><TableCell>{bill.supplierName}</TableCell>
                    <TableCell>{bill.supplierReference || '—'}</TableCell><TableCell>{bill.issueDate}</TableCell>
                    <TableCell><TableStatus status={bill.status} /></TableCell><TableCell align="right">{formatMoney(bill.total)}</TableCell>
                    <TableCell align="right">{formatMoney(bill.balanceDue)}</TableCell>
                    <TableCell align="right">
                      {bill.balanceDue > 0 && <Button size="small" startIcon={<PaymentsOutlined />} onClick={() => {
                        setPaymentForm((current) => ({ ...current, amount: bill.balanceDue.toFixed(2) }));
                        setPaymentBill(bill);
                      }}>Pay</Button>}
                      {bill.balanceDue > 0 && <Button size="small" startIcon={<Inventory2Outlined />} onClick={() => {
                        setReturnForm((current) => ({ ...current, amount: bill.balanceDue.toFixed(2) }));
                        setReturnBill(bill);
                      }}>Return</Button>}
                    </TableCell>
                  </TableRow>
                ))}
                {!filteredBills.length && <TableRow><TableCell colSpan={8}>{bills.length ? 'No bills match these filters.' : 'No bills recorded yet.'}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </TableContainer>
        )}
        {page === 'suppliers' ? supplierPage.pagination
          : page === 'orders' ? orderPage.pagination
            : page === 'returns' ? returnPage.pagination
              : page === 'payables' ? payablePage.pagination
                : billPage.pagination}
      </Paper>
      {!suppliers.length && page !== 'suppliers' && (
        <Paper className="dashboard-panel purchases-empty" elevation={0}>
          <Inventory2Outlined />
          <Typography variant="subtitle1" sx={{ fontWeight: 650 }}>Add a supplier to start</Typography>
          <Typography color="text.secondary" variant="body2">Supplier bills post to Accounts Payable and your expense accounts.</Typography>
          <Button startIcon={<PersonAddAlt1Outlined />} onClick={() => setSupplierDialog(true)}>Add supplier</Button>
        </Paper>
      )}
      <Dialog open={supplierDialog} onClose={() => setSupplierDialog(false)} fullWidth maxWidth="sm">
        <Box component="form" onSubmit={submitSupplier}>
          <DialogTitle>Add supplier</DialogTitle>
          <DialogContent className="purchases-form">
            <TextField autoFocus required label="Supplier name" value={supplierForm.name} onChange={(event) => setSupplierForm({ ...supplierForm, name: event.target.value })} />
            <TextField label="Email" type="email" value={supplierForm.email} onChange={(event) => setSupplierForm({ ...supplierForm, email: event.target.value })} />
            <TextField label="Phone" value={supplierForm.phone} onChange={(event) => setSupplierForm({ ...supplierForm, phone: event.target.value })} />
            <TextField label="Billing address" multiline minRows={2} value={supplierForm.billingAddress} onChange={(event) => setSupplierForm({ ...supplierForm, billingAddress: event.target.value })} />
          </DialogContent>
          <DialogActions><Button onClick={() => setSupplierDialog(false)}>Cancel</Button><Button type="submit" variant="contained" startIcon={<PersonAddAlt1Outlined />} disabled={saving}>{saving ? 'Saving…' : 'Add supplier'}</Button></DialogActions>
        </Box>
      </Dialog>
      <Dialog open={orderDialog} onClose={() => setOrderDialog(false)} fullWidth maxWidth="sm">
        <Box component="form" onSubmit={submitOrder}>
          <DialogTitle>New purchase order</DialogTitle>
          <DialogContent className="purchases-form">
            <TextField select required label="Supplier" value={orderForm.supplierId} onChange={(event) => setOrderForm({ ...orderForm, supplierId: event.target.value })}>
              {suppliers.filter((supplier) => supplier.active).map((supplier) => <MenuItem key={supplier.id} value={supplier.id}>{supplier.name}</MenuItem>)}
            </TextField>
            <Box className="purchases-form-row">
              <TextField required type="date" label="Order date" slotProps={{ inputLabel: { shrink: true } }} value={orderForm.orderedOn} onChange={(event) => setOrderForm({ ...orderForm, orderedOn: event.target.value })} />
              <TextField required type="date" label="Expected date" slotProps={{ inputLabel: { shrink: true } }} value={orderForm.expectedOn} onChange={(event) => setOrderForm({ ...orderForm, expectedOn: event.target.value })} />
            </Box>
            <TextField required label="Description" value={orderForm.description} onChange={(event) => setOrderForm({ ...orderForm, description: event.target.value })} />
            <TextField select required label="Expense account" value={orderForm.expenseAccountId} onChange={(event) => setOrderForm({ ...orderForm, expenseAccountId: event.target.value })}>
              {expenseAccounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>)}
            </TextField>
            <Box className="purchases-form-row">
              <TextField required type="number" label="Quantity" slotProps={{ htmlInput: { min: '0.0001', step: '0.0001' } }} value={orderForm.quantity} onChange={(event) => setOrderForm({ ...orderForm, quantity: event.target.value })} />
              <TextField required type="number" label={`Unit price (${currencyCode})`} slotProps={{ htmlInput: { min: '0.0001', step: '0.0001' } }} value={orderForm.unitPrice} onChange={(event) => setOrderForm({ ...orderForm, unitPrice: event.target.value })} />
            </Box>
            <TextField label="Notes" multiline minRows={2} value={orderForm.notes} onChange={(event) => setOrderForm({ ...orderForm, notes: event.target.value })} />
          </DialogContent>
          <DialogActions><Button onClick={() => setOrderDialog(false)}>Cancel</Button><Button type="submit" variant="contained" startIcon={<ShoppingCartOutlined />} disabled={saving || !suppliers.some((supplier) => supplier.active) || !expenseAccounts.length}>{saving ? 'Saving…' : 'Create order'}</Button></DialogActions>
        </Box>
      </Dialog>
      <Dialog open={billDialog} onClose={() => setBillDialog(false)} fullWidth maxWidth="sm">
        <Box component="form" onSubmit={submitBill}>
          <DialogTitle>New purchase bill</DialogTitle>
          <DialogContent className="purchases-form">
            <TextField select required label="Supplier" value={billForm.supplierId} onChange={(event) => setBillForm({ ...billForm, supplierId: event.target.value })}>
              {suppliers.filter((supplier) => supplier.active).map((supplier) => <MenuItem key={supplier.id} value={supplier.id}>{supplier.name}</MenuItem>)}
            </TextField>
            <Box className="purchases-form-row">
              <TextField required type="date" label="Bill date" slotProps={{ inputLabel: { shrink: true } }} value={billForm.issueDate} onChange={(event) => setBillForm({ ...billForm, issueDate: event.target.value })} />
              <TextField required type="date" label="Due date" slotProps={{ inputLabel: { shrink: true } }} value={billForm.dueDate} onChange={(event) => setBillForm({ ...billForm, dueDate: event.target.value })} />
            </Box>
            <TextField select label="Purchase order" value={billForm.purchaseOrderId} onChange={(event) => setBillForm({ ...billForm, purchaseOrderId: event.target.value })}>
              <MenuItem value="">No linked order</MenuItem>
              {purchaseOrders.filter((order) => order.status === 'OPEN' && order.supplierId === billForm.supplierId).map((order) => <MenuItem key={order.id} value={order.id}>{order.orderNumber} · {formatMoney(order.total)}</MenuItem>)}
            </TextField>
            <TextField select label="Tax code" value={billForm.taxCodeId} onChange={(event) => setBillForm({ ...billForm, taxCodeId: event.target.value })}>
              <MenuItem value="">No tax</MenuItem>
              {taxCodes.filter((taxCode) => taxCode.active && taxCode.scope === 'PURCHASE').map((taxCode) => <MenuItem key={taxCode.id} value={taxCode.id}>{taxCode.code} · {taxCode.name} · {taxCode.rate}%</MenuItem>)}
            </TextField>
            <TextField label="Supplier invoice number" value={billForm.supplierReference} onChange={(event) => setBillForm({ ...billForm, supplierReference: event.target.value })} />
            <TextField select label="Inventory item (optional)" value={billForm.inventoryItemId} onChange={(event) => {
              const selectedId = event.target.value;
              const item = inventoryItems.find((candidate) => candidate.id === selectedId);
              setBillForm({
                ...billForm,
                inventoryItemId: selectedId,
                warehouseId: '',
                expenseAccountId: item?.inventoryAccountId ?? expenseAccounts[0]?.id ?? '',
                description: item?.name ?? billForm.description,
              });
            }}>
              <MenuItem value="">Expense / non-inventory line</MenuItem>
              {inventoryItems.map((item) => <MenuItem key={item.id} value={item.id}>{item.sku} · {item.name}</MenuItem>)}
            </TextField>
            {billForm.inventoryItemId && (
              <TextField select required label="Warehouse to receive stock into" value={billForm.warehouseId} onChange={(event) => setBillForm({ ...billForm, warehouseId: event.target.value })}>
                {warehouses.map((warehouse) => <MenuItem key={warehouse.id} value={warehouse.id}>{warehouse.code} · {warehouse.name}</MenuItem>)}
              </TextField>
            )}
            <TextField required label="Description" value={billForm.description} onChange={(event) => setBillForm({ ...billForm, description: event.target.value })} />
            {billForm.inventoryItemId
              ? <TextField disabled label="Inventory asset account" value={accounts.find((account) => account.id === billForm.expenseAccountId)?.name ?? ''} />
              : <TextField select required label="Expense account" value={billForm.expenseAccountId} onChange={(event) => setBillForm({ ...billForm, expenseAccountId: event.target.value })}>
                  {expenseAccounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>)}
                </TextField>}
            <Box className="purchases-form-row">
              <TextField required type="number" label="Quantity" slotProps={{ htmlInput: { min: '0.0001', step: '0.0001' } }} value={billForm.quantity} onChange={(event) => setBillForm({ ...billForm, quantity: event.target.value })} />
                <TextField required type="number" label={`Unit price (${currencyCode})`} slotProps={{ htmlInput: { min: '0.0001', step: '0.0001' } }} value={billForm.unitPrice} onChange={(event) => setBillForm({ ...billForm, unitPrice: event.target.value })} />
            </Box>
            <TextField label="Notes" multiline minRows={2} value={billForm.notes} onChange={(event) => setBillForm({ ...billForm, notes: event.target.value })} />
          </DialogContent>
          <DialogActions><Button onClick={() => setBillDialog(false)}>Cancel</Button><Button type="submit" variant="contained" startIcon={<DescriptionOutlined />} disabled={saving || !suppliers.some((supplier) => supplier.active) || (!expenseAccounts.length && !billForm.inventoryItemId) || (Boolean(billForm.inventoryItemId) && !warehouses.length)}>{saving ? 'Posting…' : 'Post bill'}</Button></DialogActions>
        </Box>
      </Dialog>
      <Dialog open={Boolean(paymentBill)} onClose={() => setPaymentBill(null)} fullWidth maxWidth="xs">
        <Box component="form" onSubmit={submitPayment}>
          <DialogTitle>Pay {paymentBill?.billNumber}</DialogTitle>
          <DialogContent className="purchases-form">
            <TextField select required label="Cash or bank account" value={paymentForm.cashAccountId} onChange={(event) => setPaymentForm({ ...paymentForm, cashAccountId: event.target.value })}>
              {cashAccounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>)}
            </TextField>
            <TextField required type="date" label="Payment date" slotProps={{ inputLabel: { shrink: true } }} value={paymentForm.paidOn} onChange={(event) => setPaymentForm({ ...paymentForm, paidOn: event.target.value })} />
            <TextField required type="number" label={`Amount (${currencyCode})`} slotProps={{ htmlInput: { min: '0.01', step: '0.01', max: paymentBill?.balanceDue } }} value={paymentForm.amount} onChange={(event) => setPaymentForm({ ...paymentForm, amount: event.target.value })} />
          </DialogContent>
          <DialogActions><Button onClick={() => setPaymentBill(null)}>Cancel</Button><Button type="submit" variant="contained" startIcon={<PaymentsOutlined />} disabled={saving || !cashAccounts.length}>{saving ? 'Recording…' : 'Record payment'}</Button></DialogActions>
        </Box>
      </Dialog>
      <Dialog open={Boolean(returnBill)} onClose={() => setReturnBill(null)} fullWidth maxWidth="xs">
        <Box component="form" onSubmit={submitReturn}>
          <DialogTitle>Return against {returnBill?.billNumber}</DialogTitle>
          <DialogContent className="purchases-form">
            <Alert severity="info">This posts a supplier credit note and reverses the bill’s tax proportionally. Return value cannot exceed the unpaid balance.</Alert>
            <TextField required type="date" label="Return date" slotProps={{ inputLabel: { shrink: true } }} value={returnForm.returnedOn} onChange={(event) => setReturnForm({ ...returnForm, returnedOn: event.target.value })} />
            <TextField required label="Reason" value={returnForm.reason} onChange={(event) => setReturnForm({ ...returnForm, reason: event.target.value })} />
            <TextField required type="number" label={`Credit amount (${currencyCode})`} slotProps={{ htmlInput: { min: '0.01', step: '0.01', max: returnBill?.balanceDue } }} value={returnForm.amount} onChange={(event) => setReturnForm({ ...returnForm, amount: event.target.value })} />
            <Typography variant="subtitle2" sx={{ mt: 1 }}>Restock inventory returned to supplier (optional)</Typography>
            <Typography variant="body2" color="text.secondary">Only select an item and warehouse that were received on this bill.</Typography>
            <TextField select label="Inventory item" value={returnForm.inventoryItemId} onChange={(event) => setReturnForm({ ...returnForm, inventoryItemId: event.target.value, warehouseId: '', quantity: '' })}>
              <MenuItem value="">No inventory movement</MenuItem>
              {inventoryItems.filter((item) => item.active).map((item) => <MenuItem key={item.id} value={item.id}>{item.sku} · {item.name}</MenuItem>)}
            </TextField>
            {returnForm.inventoryItemId && <>
              <TextField select required label="Return from warehouse" value={returnForm.warehouseId} onChange={(event) => setReturnForm({ ...returnForm, warehouseId: event.target.value })}>
                {warehouses.filter((warehouse) => warehouse.active).map((warehouse) => <MenuItem key={warehouse.id} value={warehouse.id}>{warehouse.code} · {warehouse.name}</MenuItem>)}
              </TextField>
              <TextField required type="number" label="Quantity to return" slotProps={{ htmlInput: { min: '0.0001', step: '0.0001' } }} value={returnForm.quantity} onChange={(event) => setReturnForm({ ...returnForm, quantity: event.target.value })} />
            </>}
          </DialogContent>
          <DialogActions><Button onClick={() => setReturnBill(null)}>Cancel</Button><Button type="submit" variant="contained" startIcon={<Inventory2Outlined />} disabled={saving || (Boolean(returnForm.inventoryItemId) && (!returnForm.warehouseId || !returnForm.quantity))}>{saving ? 'Posting…' : 'Post return'}</Button></DialogActions>
        </Box>
      </Dialog>
    </Box>
  );
}
