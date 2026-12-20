import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircleOutlined,
  CreditCardOutlined,
  DescriptionOutlined,
  EventRepeatOutlined,
  PaymentsOutlined,
  PauseCircleOutlined,
  PersonAddAlt1Outlined,
  PlayArrowOutlined,
  ReceiptLongOutlined,
  SaveOutlined,
  SendOutlined,
  TransformOutlined,
} from '@mui/icons-material';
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
  TextField,
  Typography,
} from '@mui/material';
import { ResponsiveTableContainer as TableContainer } from './ResponsiveTableContainer';
import { WorkspaceDialog as Dialog } from './WorkspaceDialog';
import { usePaginatedRows } from './usePaginatedRows';
import { DateRangeFilter, filterRowsByDateRange, filterRowsByDateRangeAndQuery } from './DateRangeFilter';
import { SearchFilter } from './SearchFilter';
import { TableStatus } from './TableStatus';

export type SalesSection = 'customers' | 'invoices' | 'receivables' | 'quotes' | 'recurring' | 'advances';

type Customer = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  billingAddress: string | null;
  active: boolean;
};

type Invoice = {
  id: string;
  customerId: string;
  customerName: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  total: number;
  balanceDue: number;
  status: string;
};

type Receivable = {
  id: string;
  invoiceNumber: string;
  customerName: string;
  issueDate: string;
  dueDate: string;
  total: number;
  amountPaid: number;
  balanceDue: number;
  status: string;
};

type Quote = {
  id: string;
  customerId: string;
  customerName: string;
  quoteNumber: string;
  issuedOn: string;
  expiresOn: string;
  total: number;
  status: string;
};

type RecurringInvoice = {
  id: string;
  customerId: string;
  customerName: string;
  name: string;
  nextIssueOn: string;
  intervalMonths: number;
  dueDays: number;
  active: boolean;
};

type CustomerAdvance = {
  id: string;
  customerId: string;
  advanceNumber: string;
  receivedOn: string;
  amount: number;
  available: number;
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

function today() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

function defaultDueDate() {
  const date = new Date();
  date.setDate(date.getDate() + 30);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

async function responseData<T>(response: Response, fallback: string): Promise<T> {
  const text = await response.text();
  let value: unknown = null;
  if (text.trim()) {
    try {
      value = JSON.parse(text);
    } catch {
      throw new Error(response.ok ? 'The server returned an unreadable response.' : `${fallback} (HTTP ${response.status}).`);
    }
  }
  if (!response.ok) {
    const message = typeof value === 'object' && value !== null && 'error' in value && typeof value.error === 'string'
      ? value.error
      : `${fallback} (HTTP ${response.status}).`;
    throw new Error(message);
  }
  return value as T;
}

export function SalesWorkspace({
  companyId,
  currencyCode,
  section,
}: {
  companyId: string;
  currencyCode: string;
  section: SalesSection;
}) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [receivables, setReceivables] = useState<Receivable[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [recurringInvoices, setRecurringInvoices] = useState<RecurringInvoice[]>([]);
  const [advances, setAdvances] = useState<CustomerAdvance[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [taxCodes, setTaxCodes] = useState<TaxCode[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [customerDialogOpen, setCustomerDialogOpen] = useState(false);
  const [invoiceDialogOpen, setInvoiceDialogOpen] = useState(false);
  const [receiptInvoice, setReceiptInvoice] = useState<Invoice | Receivable | null>(null);
  const [quoteDialogOpen, setQuoteDialogOpen] = useState(false);
  const [recurringDialogOpen, setRecurringDialogOpen] = useState(false);
  const [advanceDialogOpen, setAdvanceDialogOpen] = useState(false);
  const [creditInvoice, setCreditInvoice] = useState<Invoice | null>(null);
  const [advanceInvoice, setAdvanceInvoice] = useState<Invoice | null>(null);
  const [historyInvoice, setHistoryInvoice] = useState<Invoice | null>(null);
  const [rangeFrom, setRangeFrom] = useState('');
  const [rangeTo, setRangeTo] = useState('');
  const [listQuery, setListQuery] = useState('');
  const [customerQuery, setCustomerQuery] = useState('');
  const filteredCustomers = customers.filter((customer) =>
    `${customer.name} ${customer.email ?? ''} ${customer.phone ?? ''} ${customer.billingAddress ?? ''} ${customer.active ? 'active' : 'inactive'}`
      .toLowerCase()
      .includes(customerQuery.trim().toLowerCase()),
  );
  const customerPage = usePaginatedRows(filteredCustomers, customerQuery);
  const filteredInvoices = filterRowsByDateRangeAndQuery(invoices, (row) => row.issueDate, rangeFrom, rangeTo, listQuery);
  const filteredReceivables = filterRowsByDateRangeAndQuery(receivables, (row) => row.issueDate, rangeFrom, rangeTo, listQuery);
  const filteredQuotes = filterRowsByDateRangeAndQuery(quotes, (row) => row.issuedOn, rangeFrom, rangeTo, listQuery);
  const filteredRecurring = filterRowsByDateRangeAndQuery(recurringInvoices, (row) => row.nextIssueOn, rangeFrom, rangeTo, listQuery);
  const filteredAdvances = filterRowsByDateRangeAndQuery(advances, (row) => row.receivedOn, rangeFrom, rangeTo, listQuery);
  const pageFilter = `${rangeFrom}:${rangeTo}:${listQuery}`;
  const invoicePage = usePaginatedRows(filteredInvoices, pageFilter);
  const receivablePage = usePaginatedRows(filteredReceivables, pageFilter);
  const quotePage = usePaginatedRows(filteredQuotes, pageFilter);
  const recurringPage = usePaginatedRows(filteredRecurring, pageFilter);
  const advancePage = usePaginatedRows(filteredAdvances, pageFilter);

  async function loadData(signal?: AbortSignal) {
    setLoading(true);
    setError('');
    try {
      const [customerRows, invoiceRows, accountRows, receivableRows, quoteRows, recurringRows, advanceRows, taxCodeRows, itemRows, warehouseRows] = await Promise.all([
        fetch(`/v1/companies/${companyId}/customers`, { credentials: 'include', signal })
          .then((response) => responseData<Customer[]>(response, 'Could not load customers.')),
        fetch(`/v1/companies/${companyId}/invoices`, { credentials: 'include', signal })
          .then((response) => responseData<Invoice[]>(response, 'Could not load invoices.')),
        fetch(`/v1/companies/${companyId}/accounts`, { credentials: 'include', signal })
          .then((response) => responseData<Account[]>(response, 'Could not load accounts.')),
        fetch(`/v1/companies/${companyId}/reports/receivables`, { credentials: 'include', signal })
          .then((response) => responseData<Receivable[]>(response, 'Could not load receivables.')),
        fetch(`/v1/companies/${companyId}/quotes`, { credentials: 'include', signal })
          .then((response) => responseData<Quote[]>(response, 'Could not load quotes.')),
        fetch(`/v1/companies/${companyId}/recurring-invoices`, { credentials: 'include', signal })
          .then((response) => responseData<RecurringInvoice[]>(response, 'Could not load recurring invoices.')),
        fetch(`/v1/companies/${companyId}/customer-advances`, { credentials: 'include', signal })
          .then((response) => responseData<CustomerAdvance[]>(response, 'Could not load customer advances.')),
        fetch(`/v1/companies/${companyId}/tax-codes`, { credentials: 'include', signal })
          .then((response) => responseData<TaxCode[]>(response, 'Could not load tax codes.')),
        fetch(`/v1/companies/${companyId}/inventory/items`, { credentials: 'include', signal })
          .then((response) => responseData<InventoryItem[]>(response, 'Could not load inventory items.')),
        fetch(`/v1/companies/${companyId}/warehouses`, { credentials: 'include', signal })
          .then((response) => responseData<Warehouse[]>(response, 'Could not load warehouses.')),
      ]);
      setCustomers(customerRows);
      setInvoices(invoiceRows);
      setAccounts(accountRows);
      setReceivables(receivableRows);
      setQuotes(quoteRows);
      setRecurringInvoices(recurringRows);
      setAdvances(advanceRows);
      setTaxCodes(taxCodeRows);
      setInventoryItems(itemRows);
      setWarehouses(warehouseRows);
    } catch (cause) {
      if (cause instanceof Error && cause.name !== 'AbortError') setError(cause.message);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void loadData(controller.signal);
    return () => controller.abort();
  }, [companyId]);

  const titles: Record<SalesSection, string> = {
    customers: 'Customers',
    invoices: 'Sales invoices',
    receivables: 'Receivables',
    quotes: 'Quotes',
    recurring: 'Recurring invoices',
    advances: 'Customer advances',
  };
  const subtitles: Record<SalesSection, string> = {
    customers: 'Keep customer details ready for quotes, invoices, and follow-up.',
    invoices: 'Create invoices that post to your accounts and keep balances current.',
    receivables: 'Track unpaid invoice balances and record customer payments.',
    quotes: 'Prepare customer quotes and turn accepted work into posted invoices.',
    recurring: 'Schedule repeat invoices and issue them when they are due.',
    advances: 'Record customer prepayments and apply them to open invoices.',
  };
  const title = titles[section];
  const subtitle = subtitles[section];
  const money = (amount: number) => new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: currencyCode,
    maximumFractionDigits: 2,
  }).format(amount);

  async function refresh() {
    await loadData();
  }

  async function updateQuoteStatus(quote: Quote, status: string) {
    try {
      const response = await fetch(`/v1/companies/${companyId}/quotes/${quote.id}/status`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      await responseData<Quote>(response, 'Could not update quote.');
      setNotice(`Quote ${quote.quoteNumber} marked ${status.toLowerCase()}.`);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update quote.');
    }
  }

  async function convertQuote(quote: Quote) {
    try {
      const response = await fetch(`/v1/companies/${companyId}/quotes/${quote.id}/convert`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ issueDate: today(), dueDate: defaultDueDate() }),
      });
      const invoice = await responseData<Invoice>(response, 'Could not convert quote.');
      setNotice(`Quote converted to invoice ${invoice.invoiceNumber}.`);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not convert quote.');
    }
  }

  async function issueRecurring(recurring: RecurringInvoice) {
    try {
      const response = await fetch(`/v1/companies/${companyId}/recurring-invoices/${recurring.id}/issue`, {
        method: 'POST',
        credentials: 'include',
      });
      const invoice = await responseData<Invoice>(response, 'Could not issue recurring invoice.');
      setNotice(`Invoice ${invoice.invoiceNumber} issued.`);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not issue recurring invoice.');
    }
  }

  async function setRecurringActive(recurring: RecurringInvoice, active: boolean) {
    try {
      const response = await fetch(`/v1/companies/${companyId}/recurring-invoices/${recurring.id}/active`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active }),
      });
      await responseData<RecurringInvoice>(response, 'Could not update recurring invoice.');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update recurring invoice.');
    }
  }

  return (
    <Box className="sales-workspace">
      <Box className="accounting-page-heading">
        <Box>
          <Typography className="accounting-kicker">SALES &amp; RECEIVABLES</Typography>
          <Typography component="h1">{title}</Typography>
          <Typography color="text.secondary">{subtitle}</Typography>
        </Box>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}
      {section === 'invoices' && (
        <DateRangeFilter label="Sales invoices" from={rangeFrom} to={rangeTo}
          onFromChange={setRangeFrom} onToChange={setRangeTo} total={invoices.length} visible={filteredInvoices.length}
          query={listQuery} onQueryChange={setListQuery} searchLabel="sales invoices"
          actions={<Button variant="contained" startIcon={<ReceiptLongOutlined />} onClick={() => setInvoiceDialogOpen(true)} disabled={!customers.length}>Create invoice</Button>} />
      )}
      {section === 'quotes' && (
        <DateRangeFilter label="Sales quotes" from={rangeFrom} to={rangeTo}
          onFromChange={setRangeFrom} onToChange={setRangeTo} total={quotes.length} visible={filteredQuotes.length}
          query={listQuery} onQueryChange={setListQuery} searchLabel="sales quotes"
          actions={<Button variant="contained" startIcon={<DescriptionOutlined />} onClick={() => setQuoteDialogOpen(true)} disabled={!customers.length}>Create quote</Button>} />
      )}
      {section === 'recurring' && (
        <DateRangeFilter label="Recurring invoices" from={rangeFrom} to={rangeTo}
          onFromChange={setRangeFrom} onToChange={setRangeTo} total={recurringInvoices.length} visible={filteredRecurring.length}
          query={listQuery} onQueryChange={setListQuery} searchLabel="recurring invoices"
          actions={<Button variant="contained" startIcon={<EventRepeatOutlined />} onClick={() => setRecurringDialogOpen(true)} disabled={!customers.length}>Add schedule</Button>} />
      )}
      {section === 'advances' && (
        <DateRangeFilter label="Customer advances" from={rangeFrom} to={rangeTo}
          onFromChange={setRangeFrom} onToChange={setRangeTo} total={advances.length} visible={filteredAdvances.length}
          query={listQuery} onQueryChange={setListQuery} searchLabel="customer advances"
          actions={<Button variant="contained" startIcon={<PaymentsOutlined />} onClick={() => setAdvanceDialogOpen(true)} disabled={!customers.length}>Record advance</Button>} />
      )}
      {section === 'receivables' && (
        <DateRangeFilter label="Receivables" from={rangeFrom} to={rangeTo}
          onFromChange={setRangeFrom} onToChange={setRangeTo} total={receivables.length} visible={filteredReceivables.length}
          query={listQuery} onQueryChange={setListQuery} searchLabel="receivables" />
      )}
      {section === 'customers' && !loading && (
        <SearchFilter
          label="Customers"
          value={customerQuery}
          onChange={setCustomerQuery}
          total={customers.length}
          visible={filteredCustomers.length}
          actions={<Button variant="contained" startIcon={<PersonAddAlt1Outlined />} onClick={() => setCustomerDialogOpen(true)}>Add customer</Button>}
        />
      )}
      {loading ? (
        <Box className="accounting-loading"><CircularProgress size={26} /></Box>
      ) : section === 'customers' ? (
        <Paper className="sales-table-panel" elevation={0}>
          <TableContainer>
            <Table size="small" aria-label="Customers">
              <TableHead><TableRow><TableCell>Customer</TableCell><TableCell>Email</TableCell><TableCell>Phone</TableCell><TableCell>Status</TableCell></TableRow></TableHead>
              <TableBody>
                {customerPage.visibleRows.map((customer) => (
                  <TableRow key={customer.id} hover>
                    <TableCell>{customer.name}</TableCell>
                    <TableCell>{customer.email || '—'}</TableCell>
                    <TableCell>{customer.phone || '—'}</TableCell>
                    <TableCell><TableStatus status={customer.active ? 'ACTIVE' : 'INACTIVE'} /></TableCell>
                  </TableRow>
                ))}
                {!filteredCustomers.length && <TableRow><TableCell colSpan={4}>{customers.length ? 'No customers match this search.' : 'No customers yet. Add a customer to start invoicing.'}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </TableContainer>
          {customerPage.pagination}
        </Paper>
      ) : section === 'invoices' ? (
        <Paper className="sales-table-panel" elevation={0}>
          <TableContainer>
            <Table size="small" aria-label="Sales invoices">
              <TableHead><TableRow><TableCell>Invoice</TableCell><TableCell>Customer</TableCell><TableCell>Issued</TableCell><TableCell>Due</TableCell><TableCell>Status</TableCell><TableCell align="right">Total</TableCell><TableCell align="right">Balance</TableCell><TableCell>Payment</TableCell></TableRow></TableHead>
              <TableBody>
                {invoicePage.visibleRows.map((invoice) => (
                  <TableRow key={invoice.id} hover>
                    <TableCell className="account-code">{invoice.invoiceNumber}</TableCell>
                    <TableCell>{invoice.customerName}</TableCell>
                    <TableCell>{invoice.issueDate}</TableCell>
                    <TableCell>{invoice.dueDate}</TableCell>
                    <TableCell><TableStatus status={invoice.status} /></TableCell>
                    <TableCell align="right">{money(invoice.total)}</TableCell>
                    <TableCell align="right">{money(invoice.balanceDue)}</TableCell>
                    <TableCell>
                      {invoice.balanceDue > 0 && (
                        <>
                          <Button size="small" startIcon={<PaymentsOutlined />} onClick={() => setReceiptInvoice(invoice)}>Record</Button>
                          <Button size="small" startIcon={<CreditCardOutlined />} onClick={() => setCreditInvoice(invoice)}>Credit</Button>
                          {advances.some((advance) => advance.customerId === invoice.customerId && advance.available > 0)
                            && <Button size="small" startIcon={<PaymentsOutlined />} onClick={() => setAdvanceInvoice(invoice)}>Apply advance</Button>}
                        </>
                      )}
                      <Button size="small" startIcon={<ReceiptLongOutlined />} onClick={() => setHistoryInvoice(invoice)}>Receipts</Button>
                    </TableCell>
                  </TableRow>
                ))}
                {!filteredInvoices.length && <TableRow><TableCell colSpan={8}>{invoices.length ? 'No invoices match these filters.' : 'No invoices yet. Create your first invoice for a customer.'}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </TableContainer>
          {invoicePage.pagination}
        </Paper>
      ) : section === 'quotes' ? (
        <Paper className="sales-table-panel" elevation={0}>
          <TableContainer>
            <Table size="small" aria-label="Customer quotes">
              <TableHead><TableRow><TableCell>Quote</TableCell><TableCell>Customer</TableCell><TableCell>Issued</TableCell><TableCell>Expires</TableCell><TableCell>Status</TableCell><TableCell align="right">Total</TableCell><TableCell>Next step</TableCell></TableRow></TableHead>
              <TableBody>
                {quotePage.visibleRows.map((quote) => (
                  <TableRow key={quote.id} hover>
                    <TableCell className="account-code">{quote.quoteNumber}</TableCell>
                    <TableCell>{quote.customerName}</TableCell>
                    <TableCell>{quote.issuedOn}</TableCell>
                    <TableCell>{quote.expiresOn}</TableCell>
                    <TableCell><TableStatus status={quote.status} /></TableCell>
                    <TableCell align="right">{money(quote.total)}</TableCell>
                    <TableCell>
                      {quote.status === 'DRAFT' && <Button size="small" startIcon={<SendOutlined />} onClick={() => void updateQuoteStatus(quote, 'SENT')}>Mark sent</Button>}
                      {quote.status === 'SENT' && <Button size="small" startIcon={<CheckCircleOutlined />} onClick={() => void updateQuoteStatus(quote, 'ACCEPTED')}>Accept</Button>}
                      {quote.status === 'ACCEPTED' && <Button size="small" startIcon={<TransformOutlined />} onClick={() => void convertQuote(quote)}>Convert</Button>}
                      {quote.status === 'CONVERTED' && 'Invoiced'}
                      {quote.status === 'EXPIRED' && '—'}
                    </TableCell>
                  </TableRow>
                ))}
                {!filteredQuotes.length && <TableRow><TableCell colSpan={7}>{quotes.length ? 'No quotes match these filters.' : 'No quotes yet. Create a quote to begin a sales conversation.'}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </TableContainer>
          {quotePage.pagination}
        </Paper>
      ) : section === 'recurring' ? (
        <Paper className="sales-table-panel" elevation={0}>
          <TableContainer>
            <Table size="small" aria-label="Recurring invoices">
              <TableHead><TableRow><TableCell>Schedule</TableCell><TableCell>Customer</TableCell><TableCell>Next issue</TableCell><TableCell>Interval</TableCell><TableCell>Status</TableCell><TableCell>Actions</TableCell></TableRow></TableHead>
              <TableBody>
                {recurringPage.visibleRows.map((recurring) => (
                  <TableRow key={recurring.id} hover>
                    <TableCell>{recurring.name}</TableCell>
                    <TableCell>{recurring.customerName}</TableCell>
                    <TableCell>{recurring.nextIssueOn}</TableCell>
                    <TableCell>{recurring.intervalMonths === 1 ? 'Monthly' : `Every ${recurring.intervalMonths} months`}</TableCell>
                    <TableCell><TableStatus status={recurring.active ? 'ACTIVE' : 'PAUSED'} /></TableCell>
                    <TableCell>
                      {recurring.active && <Button size="small" startIcon={<ReceiptLongOutlined />} onClick={() => void issueRecurring(recurring)}>Issue now</Button>}
                      <Button size="small" startIcon={recurring.active ? <PauseCircleOutlined /> : <PlayArrowOutlined />} onClick={() => void setRecurringActive(recurring, !recurring.active)}>
                        {recurring.active ? 'Pause' : 'Resume'}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {!filteredRecurring.length && <TableRow><TableCell colSpan={6}>{recurringInvoices.length ? 'No schedules match these filters.' : 'No recurring invoices. Add a schedule to prepare repeat billing.'}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </TableContainer>
          {recurringPage.pagination}
        </Paper>
      ) : section === 'advances' ? (
        <Paper className="sales-table-panel" elevation={0}>
          <TableContainer>
            <Table size="small" aria-label="Customer advances">
              <TableHead><TableRow><TableCell>Advance</TableCell><TableCell>Customer</TableCell><TableCell>Received</TableCell><TableCell align="right">Amount</TableCell><TableCell align="right">Available</TableCell></TableRow></TableHead>
              <TableBody>
                {advancePage.visibleRows.map((advance) => (
                  <TableRow key={advance.id} hover>
                    <TableCell className="account-code">{advance.advanceNumber}</TableCell>
                    <TableCell>{customers.find((customer) => customer.id === advance.customerId)?.name ?? 'Customer'}</TableCell>
                    <TableCell>{advance.receivedOn}</TableCell>
                    <TableCell align="right">{money(advance.amount)}</TableCell>
                    <TableCell align="right">{money(advance.available)}</TableCell>
                  </TableRow>
                ))}
                {!filteredAdvances.length && <TableRow><TableCell colSpan={5}>{advances.length ? 'No advances match these filters.' : 'No customer advances recorded yet.'}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </TableContainer>
          {advancePage.pagination}
        </Paper>
      ) : (
        <Paper className="sales-table-panel" elevation={0}>
          <TableContainer>
            <Table size="small" aria-label="Outstanding receivables">
              <TableHead><TableRow><TableCell>Invoice</TableCell><TableCell>Customer</TableCell><TableCell>Issued</TableCell><TableCell>Due</TableCell><TableCell>Status</TableCell><TableCell align="right">Total</TableCell><TableCell align="right">Paid</TableCell><TableCell align="right">Balance due</TableCell><TableCell align="right">Payment</TableCell></TableRow></TableHead>
              <TableBody>
                {receivablePage.visibleRows.map((item) => (
                  <TableRow key={item.id} hover>
                    <TableCell className="account-code">{item.invoiceNumber}</TableCell>
                    <TableCell>{item.customerName}</TableCell>
                    <TableCell>{item.issueDate}</TableCell>
                    <TableCell>{item.dueDate}</TableCell>
                    <TableCell><TableStatus status={item.status} /></TableCell>
                    <TableCell align="right">{money(item.total)}</TableCell>
                    <TableCell align="right">{money(item.amountPaid)}</TableCell>
                    <TableCell align="right">{money(item.balanceDue)}</TableCell>
                    <TableCell align="right">
                      <Button size="small" startIcon={<PaymentsOutlined />} onClick={() => setReceiptInvoice(item)}>
                        Record
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {!filteredReceivables.length && <TableRow><TableCell colSpan={9}>{receivables.length ? 'No receivables match these filters.' : 'No outstanding customer balances.'}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </TableContainer>
          {receivablePage.pagination}
        </Paper>
      )}

      <CustomerDialog
        open={customerDialogOpen}
        companyId={companyId}
        onClose={() => setCustomerDialogOpen(false)}
        onSaved={async () => {
          setCustomerDialogOpen(false);
          setNotice('Customer added.');
          await refresh();
        }}
      />
      <InvoiceDialog
        open={invoiceDialogOpen}
        companyId={companyId}
        customers={customers.filter((customer) => customer.active)}
        accounts={accounts.filter((account) => account.active && account.accountType === 'REVENUE')}
        taxCodes={taxCodes.filter((taxCode) => taxCode.active && taxCode.scope === 'SALES')}
        inventoryItems={inventoryItems.filter((item) => item.active)}
        warehouses={warehouses.filter((warehouse) => warehouse.active)}
        onClose={() => setInvoiceDialogOpen(false)}
        onSaved={async () => {
          setInvoiceDialogOpen(false);
          setNotice('Invoice created and posted to your accounts.');
          await refresh();
        }}
      />
      <ReceiptDialog
        invoice={receiptInvoice}
        companyId={companyId}
        currencyCode={currencyCode}
        accounts={accounts.filter((account) => account.active && account.cashBank)}
        onClose={() => setReceiptInvoice(null)}
        onSaved={async () => {
          setReceiptInvoice(null);
          setNotice('Payment recorded and the invoice balance updated.');
          await refresh();
        }}
      />
      <QuoteDialog
        open={quoteDialogOpen}
        companyId={companyId}
        customers={customers.filter((customer) => customer.active)}
        accounts={accounts.filter((account) => account.active && account.accountType === 'REVENUE')}
        taxCodes={taxCodes.filter((taxCode) => taxCode.active && taxCode.scope === 'SALES')}
        onClose={() => setQuoteDialogOpen(false)}
        onSaved={async () => {
          setQuoteDialogOpen(false);
          setNotice('Quote created.');
          await refresh();
        }}
      />
      <RecurringDialog
        open={recurringDialogOpen}
        companyId={companyId}
        customers={customers.filter((customer) => customer.active)}
        accounts={accounts.filter((account) => account.active && account.accountType === 'REVENUE')}
        taxCodes={taxCodes.filter((taxCode) => taxCode.active && taxCode.scope === 'SALES')}
        onClose={() => setRecurringDialogOpen(false)}
        onSaved={async () => {
          setRecurringDialogOpen(false);
          setNotice('Recurring invoice schedule created.');
          await refresh();
        }}
      />
      <AdvanceDialog
        open={advanceDialogOpen}
        companyId={companyId}
        customers={customers.filter((customer) => customer.active)}
        accounts={accounts.filter((account) => account.active && account.cashBank)}
        onClose={() => setAdvanceDialogOpen(false)}
        onSaved={async () => {
          setAdvanceDialogOpen(false);
          setNotice('Customer advance recorded.');
          await refresh();
        }}
      />
      <CreditNoteDialog
        invoice={creditInvoice}
        companyId={companyId}
        accounts={accounts.filter((account) => account.active && account.accountType === 'REVENUE')}
        inventoryItems={inventoryItems.filter((item) => item.active)}
        warehouses={warehouses.filter((warehouse) => warehouse.active)}
        onClose={() => setCreditInvoice(null)}
        onSaved={async () => {
          setCreditInvoice(null);
          setNotice('Credit note posted and invoice balance updated.');
          await refresh();
        }}
      />
      <ApplyAdvanceDialog
        invoice={advanceInvoice}
        companyId={companyId}
        advances={advances}
        onClose={() => setAdvanceInvoice(null)}
        onSaved={async () => {
          setAdvanceInvoice(null);
          setNotice('Customer advance applied to the invoice.');
          await refresh();
        }}
      />
      <ReceiptHistoryDialog
        invoice={historyInvoice}
        companyId={companyId}
        currencyCode={currencyCode}
        accounts={accounts.filter((account) => account.active && account.cashBank)}
        onClose={() => setHistoryInvoice(null)}
        onSaved={async () => {
          setNotice('Refund recorded.');
          await refresh();
        }}
      />
    </Box>
  );
}

function QuoteDialog(props: Omit<SalesSetupDialogProps, 'mode'>) {
  return <SalesSetupDialog {...props} mode="quote" />;
}

function RecurringDialog(props: Omit<SalesSetupDialogProps, 'mode'>) {
  return <SalesSetupDialog {...props} mode="recurring" />;
}

type SalesSetupDialogProps = {
  open: boolean;
  companyId: string;
  customers: Customer[];
  accounts: Account[];
  taxCodes: TaxCode[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  mode: 'quote' | 'recurring';
};

function SalesSetupDialog({
  open,
  companyId,
  customers,
  accounts,
  taxCodes,
  onClose,
  onSaved,
  mode,
}: SalesSetupDialogProps) {
  const [customerId, setCustomerId] = useState('');
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState(today());
  const [endDate, setEndDate] = useState(defaultDueDate());
  const [intervalMonths, setIntervalMonths] = useState(1);
  const [dueDays, setDueDays] = useState(30);
  const [revenueAccountId, setRevenueAccountId] = useState('');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('');
  const [taxCodeId, setTaxCodeId] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!customerId && customers[0]) setCustomerId(customers[0].id);
  }, [customers, customerId]);
  useEffect(() => {
    if (!revenueAccountId && accounts[0]) setRevenueAccountId(accounts[0].id);
  }, [accounts, revenueAccountId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSaving(true);
    const line = {
      revenueAccountId,
      description,
      quantity: Number(quantity),
      unitPrice: Number(unitPrice),
      taxCodeId: taxCodeId || null,
    };
    const payload = mode === 'quote'
      ? { customerId, issuedOn: startDate, expiresOn: endDate, lines: [line] }
      : {
        customerId, name: name.trim(), nextIssueOn: startDate,
        intervalMonths, dueDays, lines: [line],
      };
    try {
      const response = await fetch(`/v1/companies/${companyId}/${mode === 'quote' ? 'quotes' : 'recurring-invoices'}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      await responseData<unknown>(response, `Could not create ${mode}.`);
      setName('');
      setDescription('');
      setQuantity('1');
      setUnitPrice('');
      await onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `Could not create ${mode}.`);
    } finally {
      setSaving(false);
    }
  }

  const isQuote = mode === 'quote';
  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} fullWidth maxWidth="sm">
      <form onSubmit={submit}>
        <DialogTitle>{isQuote ? 'Create a customer quote' : 'Create a recurring invoice'}</DialogTitle>
        <DialogContent className="accounting-dialog-content">
          <Typography color="text.secondary">
            {isQuote ? 'Quotes are drafts until sent and accepted.' : 'Schedules create invoices only when you choose Issue now.'}
          </Typography>
          {error && <Alert severity="error">{error}</Alert>}
          {(!customers.length || !accounts.length) && (
            <Alert severity="warning">
              {!customers.length ? 'Add an active customer first. ' : ''}
              {!accounts.length ? 'An active revenue account is required.' : ''}
            </Alert>
          )}
          <TextField select required fullWidth label="Customer" value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
            {customers.map((customer) => <MenuItem key={customer.id} value={customer.id}>{customer.name}</MenuItem>)}
          </TextField>
          {isQuote ? (
            <Box className="sales-form-pair">
              <TextField required fullWidth type="date" label="Quote date" value={startDate} onChange={(event) => setStartDate(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
              <TextField required fullWidth type="date" label="Expires on" value={endDate} onChange={(event) => setEndDate(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            </Box>
          ) : (
            <>
              <TextField required fullWidth label="Schedule name" value={name} onChange={(event) => setName(event.target.value)} />
              <Box className="sales-form-pair">
                <TextField required fullWidth type="date" label="Next issue date" value={startDate} onChange={(event) => setStartDate(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
                <TextField select required fullWidth label="Interval" value={intervalMonths} onChange={(event) => setIntervalMonths(Number(event.target.value))}>
                  {[1, 2, 3, 6, 12].map((months) => <MenuItem key={months} value={months}>{months === 1 ? 'Monthly' : `Every ${months} months`}</MenuItem>)}
                </TextField>
              </Box>
              <TextField required fullWidth type="number" label="Days until due" value={dueDays} onChange={(event) => setDueDays(Number(event.target.value))} slotProps={{ htmlInput: { min: 0, max: 365, step: 1 } }} />
            </>
          )}
          <TextField select required fullWidth label="Revenue account" value={revenueAccountId} onChange={(event) => setRevenueAccountId(event.target.value)}>
            {accounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>)}
          </TextField>
          <TextField required fullWidth label="Line description" value={description} onChange={(event) => setDescription(event.target.value)} />
          <Box className="sales-form-pair">
            <TextField required fullWidth type="number" label="Quantity" value={quantity} onChange={(event) => setQuantity(event.target.value)} slotProps={{ htmlInput: { min: '0.0001', step: '0.0001' } }} />
            <TextField required fullWidth type="number" label="Unit price" value={unitPrice} onChange={(event) => setUnitPrice(event.target.value)} slotProps={{ htmlInput: { min: '0.0001', step: '0.0001' } }} />
          </Box>
          <TextField select fullWidth label="Tax code" value={taxCodeId} onChange={(event) => setTaxCodeId(event.target.value)}>
            <MenuItem value="">No tax</MenuItem>
            {taxCodes.map((taxCode) => <MenuItem key={taxCode.id} value={taxCode.id}>{taxCode.code} · {taxCode.name} · {taxCode.rate}%</MenuItem>)}
          </TextField>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" variant="contained" startIcon={isQuote ? <DescriptionOutlined /> : <EventRepeatOutlined />} disabled={saving || !customers.length || !accounts.length}>
            {saving ? 'Saving…' : isQuote ? 'Create quote' : 'Create schedule'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

function AdvanceDialog({
  open,
  companyId,
  customers,
  accounts,
  onClose,
  onSaved,
}: {
  open: boolean;
  companyId: string;
  customers: Customer[];
  accounts: Account[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [customerId, setCustomerId] = useState('');
  const [cashAccountId, setCashAccountId] = useState('');
  const [receivedOn, setReceivedOn] = useState(today());
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!customerId && customers[0]) setCustomerId(customers[0].id);
  }, [customers, customerId]);
  useEffect(() => {
    if (!cashAccountId && accounts[0]) setCashAccountId(accounts[0].id);
  }, [accounts, cashAccountId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      const response = await fetch(`/v1/companies/${companyId}/customers/${customerId}/advances`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ receivedOn, cashAccountId, amount: Number(amount) }),
      });
      await responseData<CustomerAdvance>(response, 'Could not record customer advance.');
      setAmount('');
      await onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not record customer advance.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} fullWidth maxWidth="xs">
      <form onSubmit={submit}>
        <DialogTitle>Record customer advance</DialogTitle>
        <DialogContent className="accounting-dialog-content">
          <Typography color="text.secondary">Record a prepayment to apply against this customer’s future invoices.</Typography>
          {error && <Alert severity="error">{error}</Alert>}
          {!accounts.length && <Alert severity="warning">Add an active cash or bank account first.</Alert>}
          <TextField select required fullWidth label="Customer" value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
            {customers.map((customer) => <MenuItem key={customer.id} value={customer.id}>{customer.name}</MenuItem>)}
          </TextField>
          <TextField select required fullWidth label="Deposit to" value={cashAccountId} onChange={(event) => setCashAccountId(event.target.value)}>
            {accounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>)}
          </TextField>
          <TextField required fullWidth type="date" label="Received on" value={receivedOn} onChange={(event) => setReceivedOn(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
          <TextField required fullWidth type="number" label="Amount received" value={amount} onChange={(event) => setAmount(event.target.value)} slotProps={{ htmlInput: { min: '0.01', step: '0.01' } }} />
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" variant="contained" startIcon={<PaymentsOutlined />} disabled={saving || !accounts.length || !customers.length}>
            {saving ? 'Saving…' : 'Record advance'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

function CreditNoteDialog({
  invoice,
  companyId,
  accounts,
  inventoryItems,
  warehouses,
  onClose,
  onSaved,
}: {
  invoice: Invoice | null;
  companyId: string;
  accounts: Account[];
  inventoryItems: InventoryItem[];
  warehouses: Warehouse[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [issuedOn, setIssuedOn] = useState(today());
  const [revenueAccountId, setRevenueAccountId] = useState('');
  const [reason, setReason] = useState('');
  const [amount, setAmount] = useState('');
  const [inventoryItemId, setInventoryItemId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [returnQuantity, setReturnQuantity] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (accounts[0]) setRevenueAccountId(accounts[0].id);
  }, [accounts, invoice?.id]);
  useEffect(() => {
    if (invoice) {
      setAmount(String(invoice.balanceDue));
      setInventoryItemId('');
      setWarehouseId('');
      setReturnQuantity('');
    }
  }, [invoice?.id, invoice?.balanceDue]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!invoice) return;
    setError('');
    setSaving(true);
    try {
      const response = await fetch(`/v1/companies/${companyId}/invoices/${invoice.id}/credit-notes`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          issuedOn,
          revenueAccountId,
          reason,
          amount: Number(amount),
          inventoryReturnLines: inventoryItemId
            ? [{ inventoryItemId, warehouseId, quantity: Number(returnQuantity) }]
            : [],
        }),
      });
      await responseData<unknown>(response, 'Could not create credit note.');
      await onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create credit note.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={Boolean(invoice)} onClose={saving ? undefined : onClose} fullWidth maxWidth="xs">
      <form onSubmit={submit}>
        <DialogTitle>Issue a credit note</DialogTitle>
        <DialogContent className="accounting-dialog-content">
          <Typography color="text.secondary">{invoice?.invoiceNumber} · balance {invoice?.balanceDue}</Typography>
          {error && <Alert severity="error">{error}</Alert>}
          {!accounts.length && <Alert severity="warning">An active revenue account is required.</Alert>}
          <TextField required fullWidth type="date" label="Credit note date" value={issuedOn} onChange={(event) => setIssuedOn(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
          <TextField select required fullWidth label="Revenue account" value={revenueAccountId} onChange={(event) => setRevenueAccountId(event.target.value)}>
            {accounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>)}
          </TextField>
          <TextField required fullWidth label="Reason" value={reason} onChange={(event) => setReason(event.target.value)} />
          <TextField required fullWidth type="number" label="Credit amount" value={amount} onChange={(event) => setAmount(event.target.value)} slotProps={{ htmlInput: { min: '0.01', max: invoice?.balanceDue, step: '0.01' } }} />
          <Typography variant="subtitle2" sx={{ mt: 1 }}>Restock returned inventory (optional)</Typography>
          <Typography variant="body2" color="text.secondary">Only select an item and warehouse that were issued on this invoice.</Typography>
          <TextField select fullWidth label="Inventory item" value={inventoryItemId} onChange={(event) => {
            setInventoryItemId(event.target.value);
            setWarehouseId('');
            setReturnQuantity('');
          }}>
            <MenuItem value="">No inventory restock</MenuItem>
            {inventoryItems.map((item) => <MenuItem key={item.id} value={item.id}>{item.sku} · {item.name}</MenuItem>)}
          </TextField>
          {inventoryItemId && <>
            <TextField select required fullWidth label="Return to warehouse" value={warehouseId} onChange={(event) => setWarehouseId(event.target.value)}>
              {warehouses.map((warehouse) => <MenuItem key={warehouse.id} value={warehouse.id}>{warehouse.code} · {warehouse.name}</MenuItem>)}
            </TextField>
            <TextField required fullWidth type="number" label="Quantity to restock" value={returnQuantity} onChange={(event) => setReturnQuantity(event.target.value)} slotProps={{ htmlInput: { min: '0.0001', step: '0.0001' } }} />
          </>}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" variant="contained" startIcon={<ReceiptLongOutlined />} disabled={saving || !accounts.length || (Boolean(inventoryItemId) && (!warehouseId || !returnQuantity))}>{saving ? 'Posting…' : 'Post credit note'}</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

function ApplyAdvanceDialog({
  invoice,
  companyId,
  advances,
  onClose,
  onSaved,
}: {
  invoice: Invoice | null;
  companyId: string;
  advances: CustomerAdvance[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const availableAdvances = advances.filter((advance) => advance.customerId === invoice?.customerId && advance.available > 0);
  const [advanceId, setAdvanceId] = useState('');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (availableAdvances[0]) {
      setAdvanceId(availableAdvances[0].id);
      setAmount(String(Math.min(availableAdvances[0].available, invoice?.balanceDue ?? 0)));
    }
  }, [invoice?.id, availableAdvances.length]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!invoice) return;
    setError('');
    setSaving(true);
    try {
      const response = await fetch(`/v1/companies/${companyId}/invoices/${invoice.id}/advance-applications`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ advanceId, amount: Number(amount) }),
      });
      await responseData<Invoice>(response, 'Could not apply customer advance.');
      await onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not apply customer advance.');
    } finally {
      setSaving(false);
    }
  }

  const selectedAdvance = availableAdvances.find((advance) => advance.id === advanceId);
  return (
    <Dialog open={Boolean(invoice)} onClose={saving ? undefined : onClose} fullWidth maxWidth="xs">
      <form onSubmit={submit}>
        <DialogTitle>Apply customer advance</DialogTitle>
        <DialogContent className="accounting-dialog-content">
          <Typography color="text.secondary">{invoice?.invoiceNumber} · balance {invoice?.balanceDue}</Typography>
          {error && <Alert severity="error">{error}</Alert>}
          {!availableAdvances.length && <Alert severity="warning">No available advances for this customer.</Alert>}
          <TextField select required fullWidth label="Customer advance" value={advanceId} onChange={(event) => {
            const selected = availableAdvances.find((advance) => advance.id === event.target.value);
            setAdvanceId(event.target.value);
            if (selected) setAmount(String(Math.min(selected.available, invoice?.balanceDue ?? 0)));
          }}>
            {availableAdvances.map((advance) => <MenuItem key={advance.id} value={advance.id}>
              {advance.advanceNumber} · available {advance.available}
            </MenuItem>)}
          </TextField>
          <TextField required fullWidth type="number" label="Amount to apply" value={amount} onChange={(event) => setAmount(event.target.value)} slotProps={{ htmlInput: { min: '0.01', max: Math.min(selectedAdvance?.available ?? 0, invoice?.balanceDue ?? 0), step: '0.01' } }} />
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" variant="contained" startIcon={<PaymentsOutlined />} disabled={saving || !availableAdvances.length}>{saving ? 'Applying…' : 'Apply advance'}</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

type Receipt = {
  id: string;
  receiptNumber: string;
  receivedOn: string;
  amount: number;
  balanceDue: number;
};

function ReceiptHistoryDialog({
  invoice,
  companyId,
  currencyCode,
  accounts,
  onClose,
  onSaved,
}: {
  invoice: Invoice | null;
  companyId: string;
  currencyCode: string;
  accounts: Account[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [selectedReceipt, setSelectedReceipt] = useState<Receipt | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [receiptFrom, setReceiptFrom] = useState('');
  const [receiptTo, setReceiptTo] = useState('');
  const [receiptQuery, setReceiptQuery] = useState('');
  const filteredReceipts = filterRowsByDateRangeAndQuery(receipts, (receipt) => receipt.receivedOn, receiptFrom, receiptTo, receiptQuery);
  const receiptsPage = usePaginatedRows(filteredReceipts, `${receiptFrom}:${receiptTo}:${receiptQuery}`);

  async function loadReceipts(signal?: AbortSignal) {
    if (!invoice) return;
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`/v1/companies/${companyId}/invoices/${invoice.id}/receipts`, {
        credentials: 'include',
        signal,
      });
      setReceipts(await responseData<Receipt[]>(response, 'Could not load receipts.'));
    } catch (cause) {
      if (cause instanceof Error && cause.name !== 'AbortError') setError(cause.message);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void loadReceipts(controller.signal);
    return () => controller.abort();
  }, [invoice?.id]);

  const money = (amount: number) => new Intl.NumberFormat(undefined, {
    style: 'currency', currency: currencyCode, maximumFractionDigits: 2,
  }).format(amount);

  return (
    <>
      <Dialog open={Boolean(invoice)} onClose={onClose} fullWidth maxWidth="sm">
        <DialogTitle>Receipts · {invoice?.invoiceNumber}</DialogTitle>
        <DialogContent className="accounting-dialog-content">
          {error && <Alert severity="error">{error}</Alert>}
          {loading ? <CircularProgress size={24} /> : (
            <>
              <DateRangeFilter label="Invoice receipts" from={receiptFrom} to={receiptTo}
                onFromChange={setReceiptFrom} onToChange={setReceiptTo}
                total={receipts.length} visible={filteredReceipts.length}
                query={receiptQuery} onQueryChange={setReceiptQuery} searchLabel="invoice receipts" />
              <Table size="small" aria-label="Invoice receipts">
                <TableHead><TableRow><TableCell>Receipt</TableCell><TableCell>Received</TableCell><TableCell align="right">Amount</TableCell><TableCell align="right">Refundable</TableCell><TableCell /></TableRow></TableHead>
                <TableBody>
                  {receiptsPage.visibleRows.map((receipt) => (
                    <TableRow key={receipt.id}>
                      <TableCell>{receipt.receiptNumber}</TableCell>
                      <TableCell>{receipt.receivedOn}</TableCell>
                      <TableCell align="right">{money(receipt.amount)}</TableCell>
                      <TableCell align="right">{money(receipt.balanceDue)}</TableCell>
                      <TableCell>
                        {receipt.balanceDue > 0 && <Button size="small" startIcon={<PaymentsOutlined />} onClick={() => setSelectedReceipt(receipt)}>Refund</Button>}
                      </TableCell>
                    </TableRow>
                  ))}
                  {!receipts.length && !loading && <TableRow><TableCell colSpan={5}>No receipts have been recorded.</TableCell></TableRow>}
                  {!filteredReceipts.length && <TableRow><TableCell colSpan={5}>{receipts.length ? 'No receipts match these filters.' : 'No receipts have been recorded.'}</TableCell></TableRow>}
                </TableBody>
              </Table>
              {receiptsPage.pagination}
            </>
          )}
        </DialogContent>
        <DialogActions><Button onClick={onClose}>Close</Button></DialogActions>
      </Dialog>
      <RefundDialog
        receipt={selectedReceipt}
        companyId={companyId}
        currencyCode={currencyCode}
        accounts={accounts}
        onClose={() => setSelectedReceipt(null)}
        onSaved={async () => {
          setSelectedReceipt(null);
          await loadReceipts();
          await onSaved();
        }}
      />
    </>
  );
}

function RefundDialog({
  receipt,
  companyId,
  currencyCode,
  accounts,
  onClose,
  onSaved,
}: {
  receipt: Receipt | null;
  companyId: string;
  currencyCode: string;
  accounts: Account[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [cashAccountId, setCashAccountId] = useState('');
  const [refundedOn, setRefundedOn] = useState(today());
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (accounts[0]) setCashAccountId(accounts[0].id);
  }, [accounts, receipt?.id]);
  useEffect(() => {
    if (receipt) setAmount(String(receipt.balanceDue));
  }, [receipt?.id, receipt?.balanceDue]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!receipt) return;
    setError('');
    setSaving(true);
    try {
      const response = await fetch(`/v1/companies/${companyId}/receipts/${receipt.id}/refunds`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refundedOn, cashAccountId, amount: Number(amount) }),
      });
      await responseData<unknown>(response, 'Could not record refund.');
      await onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not record refund.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={Boolean(receipt)} onClose={saving ? undefined : onClose} fullWidth maxWidth="xs">
      <form onSubmit={submit}>
        <DialogTitle>Refund receipt</DialogTitle>
        <DialogContent className="accounting-dialog-content">
          <Typography color="text.secondary">
            {receipt?.receiptNumber} · refundable {new Intl.NumberFormat(undefined, { style: 'currency', currency: currencyCode }).format(receipt?.balanceDue ?? 0)}
          </Typography>
          {error && <Alert severity="error">{error}</Alert>}
          {!accounts.length && <Alert severity="warning">An active cash or bank account is required.</Alert>}
          <TextField select required fullWidth label="Refund from" value={cashAccountId} onChange={(event) => setCashAccountId(event.target.value)}>
            {accounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>)}
          </TextField>
          <TextField required fullWidth type="date" label="Refund date" value={refundedOn} onChange={(event) => setRefundedOn(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
          <TextField required fullWidth type="number" label="Refund amount" value={amount} onChange={(event) => setAmount(event.target.value)} slotProps={{ htmlInput: { min: '0.01', max: receipt?.balanceDue, step: '0.01' } }} />
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" variant="contained" startIcon={<PaymentsOutlined />} disabled={saving || !accounts.length}>{saving ? 'Saving…' : 'Record refund'}</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

function CustomerDialog({
  open,
  companyId,
  onClose,
  onSaved,
}: {
  open: boolean;
  companyId: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      const response = await fetch(`/v1/companies/${companyId}/customers`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          email: email.trim() || null,
          phone: phone.trim() || null,
          billingAddress: billingAddress.trim() || null,
        }),
      });
      await responseData<Customer>(response, 'Could not add customer.');
      setName('');
      setEmail('');
      setPhone('');
      setBillingAddress('');
      await onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not add customer.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} fullWidth maxWidth="sm">
      <form onSubmit={submit}>
        <DialogTitle>Add a customer</DialogTitle>
        <DialogContent className="accounting-dialog-content">
          <Typography color="text.secondary">Add the customer details used on your sales invoices.</Typography>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField autoFocus required fullWidth label="Customer name" value={name} onChange={(event) => setName(event.target.value)} />
          <TextField fullWidth type="email" label="Email" value={email} onChange={(event) => setEmail(event.target.value)} />
          <TextField fullWidth label="Phone" value={phone} onChange={(event) => setPhone(event.target.value)} />
          <TextField fullWidth multiline minRows={2} label="Billing address" value={billingAddress} onChange={(event) => setBillingAddress(event.target.value)} />
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" variant="contained" startIcon={<SaveOutlined />} disabled={saving}>{saving ? 'Saving…' : 'Save customer'}</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

function InvoiceDialog({
  open,
  companyId,
  customers,
  accounts,
  taxCodes,
  inventoryItems,
  warehouses,
  onClose,
  onSaved,
}: {
  open: boolean;
  companyId: string;
  customers: Customer[];
  accounts: Account[];
  taxCodes: TaxCode[];
  inventoryItems: InventoryItem[];
  warehouses: Warehouse[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [customerId, setCustomerId] = useState('');
  const [issueDate, setIssueDate] = useState(today());
  const [dueDate, setDueDate] = useState(defaultDueDate());
  const [revenueAccountId, setRevenueAccountId] = useState('');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('');
  const [taxCodeId, setTaxCodeId] = useState('');
  const [inventoryItemId, setInventoryItemId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const validCustomers = customers.length > 0;
  const validAccounts = accounts.length > 0;
  const selectedItem = inventoryItems.find((item) => item.id === inventoryItemId);

  useEffect(() => {
    if (!customerId && customers[0]) setCustomerId(customers[0].id);
  }, [customers, customerId]);
  useEffect(() => {
    if (!revenueAccountId && accounts[0]) setRevenueAccountId(accounts[0].id);
  }, [accounts, revenueAccountId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      const response = await fetch(`/v1/companies/${companyId}/invoices`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId,
          issueDate,
          dueDate,
          notes: notes.trim() || null,
          lines: [{
            revenueAccountId, description, quantity: Number(quantity), unitPrice: Number(unitPrice),
            taxCodeId: taxCodeId || null,
            inventoryItemId: inventoryItemId || null,
            warehouseId: inventoryItemId ? warehouseId || null : null,
          }],
        }),
      });
      await responseData<Invoice>(response, 'Could not create invoice.');
      setDescription('');
      setQuantity('1');
      setUnitPrice('');
      setInventoryItemId('');
      setWarehouseId('');
      setNotes('');
      await onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create invoice.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} fullWidth maxWidth="sm">
      <form onSubmit={submit}>
        <DialogTitle>Create sales invoice</DialogTitle>
        <DialogContent className="accounting-dialog-content">
          <Typography color="text.secondary">Invoices post to receivables and the revenue account you select.</Typography>
          <Alert severity="info">Prices are tax-exclusive. Tax is added using the selected tax code.</Alert>
          {error && <Alert severity="error">{error}</Alert>}
          {(!validCustomers || !validAccounts) && (
            <Alert severity="warning">
              {!validCustomers ? 'Add an active customer before creating an invoice. ' : ''}
              {!validAccounts ? 'An active revenue account is required.' : ''}
            </Alert>
          )}
          <TextField select required fullWidth label="Customer" value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
            {customers.map((customer) => <MenuItem key={customer.id} value={customer.id}>{customer.name}</MenuItem>)}
          </TextField>
          <Box className="sales-form-pair">
            <TextField required fullWidth type="date" label="Invoice date" value={issueDate} onChange={(event) => setIssueDate(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField required fullWidth type="date" label="Due date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
          </Box>
          <TextField select fullWidth label="Inventory item (optional)" value={inventoryItemId} onChange={(event) => {
            const item = inventoryItems.find((candidate) => candidate.id === event.target.value);
            setInventoryItemId(event.target.value);
            setWarehouseId('');
            if (item) {
              setRevenueAccountId(item.revenueAccountId);
              setDescription(item.name);
            }
          }}>
            <MenuItem value="">Service / non-inventory line</MenuItem>
            {inventoryItems.map((item) => <MenuItem key={item.id} value={item.id}>{item.sku} · {item.name}</MenuItem>)}
          </TextField>
          {selectedItem ? (
            <TextField select required fullWidth label="Warehouse to issue stock from" value={warehouseId} onChange={(event) => setWarehouseId(event.target.value)}>
              {warehouses.map((warehouse) => <MenuItem key={warehouse.id} value={warehouse.id}>{warehouse.code} · {warehouse.name}</MenuItem>)}
            </TextField>
          ) : (
            <TextField select required fullWidth label="Revenue account" value={revenueAccountId} onChange={(event) => setRevenueAccountId(event.target.value)}>
              {accounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>)}
            </TextField>
          )}
          <TextField required fullWidth label="Line description" value={description} onChange={(event) => setDescription(event.target.value)} />
          <Box className="sales-form-pair">
              <TextField required fullWidth type="number" label="Quantity" value={quantity} onChange={(event) => setQuantity(event.target.value)} slotProps={{ htmlInput: { min: '0.0001', step: '0.0001' } }} />
              <TextField required fullWidth type="number" label="Unit price" value={unitPrice} onChange={(event) => setUnitPrice(event.target.value)} slotProps={{ htmlInput: { min: '0.0001', step: '0.0001' } }} />
          </Box>
          <TextField select fullWidth label="Tax code" value={taxCodeId} onChange={(event) => setTaxCodeId(event.target.value)}>
            <MenuItem value="">No tax</MenuItem>
            {taxCodes.map((taxCode) => <MenuItem key={taxCode.id} value={taxCode.id}>{taxCode.code} · {taxCode.name} · {taxCode.rate}%</MenuItem>)}
          </TextField>
          <TextField fullWidth label="Notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" variant="contained" startIcon={<ReceiptLongOutlined />} disabled={saving || !validCustomers || (!selectedItem && !validAccounts) || (Boolean(selectedItem) && !warehouses.length)}>
            {saving ? 'Creating…' : 'Create invoice'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

function ReceiptDialog({
  invoice,
  companyId,
  currencyCode,
  accounts,
  onClose,
  onSaved,
}: {
  invoice: Invoice | Receivable | null;
  companyId: string;
  currencyCode: string;
  accounts: Account[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [cashAccountId, setCashAccountId] = useState('');
  const [receivedOn, setReceivedOn] = useState(today());
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const balanceDue = invoice?.balanceDue ?? 0;

  useEffect(() => {
    if (accounts[0]) setCashAccountId(accounts[0].id);
  }, [accounts, invoice?.id]);
  useEffect(() => {
    if (invoice) setAmount(String(invoice.balanceDue));
  }, [invoice?.id, invoice?.balanceDue]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!invoice) return;
    setError('');
    setSaving(true);
    try {
      const response = await fetch(`/v1/companies/${companyId}/invoices/${invoice.id}/receipts`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cashAccountId, receivedOn, amount: Number(amount) }),
      });
      await responseData<unknown>(response, 'Could not record payment.');
      await onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not record payment.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={Boolean(invoice)} onClose={saving ? undefined : onClose} fullWidth maxWidth="xs">
      <form onSubmit={submit}>
        <DialogTitle>Record customer payment</DialogTitle>
        <DialogContent className="accounting-dialog-content">
          <Typography color="text.secondary">
            {invoice ? `${invoice.invoiceNumber} · balance ${new Intl.NumberFormat(undefined, { style: 'currency', currency: currencyCode }).format(balanceDue)}` : ''}
          </Typography>
          {error && <Alert severity="error">{error}</Alert>}
          {!accounts.length && <Alert severity="warning">Add an active cash or bank account before recording a payment.</Alert>}
          <TextField select required fullWidth label="Deposit to" value={cashAccountId} onChange={(event) => setCashAccountId(event.target.value)}>
            {accounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>)}
          </TextField>
          <TextField required fullWidth type="date" label="Received on" value={receivedOn} onChange={(event) => setReceivedOn(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
          <TextField required fullWidth type="number" label="Amount received" value={amount} onChange={(event) => setAmount(event.target.value)} slotProps={{ htmlInput: { min: '0.01', max: balanceDue, step: '0.01' } }} />
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" variant="contained" startIcon={<PaymentsOutlined />} disabled={saving || !accounts.length}>{saving ? 'Saving…' : 'Record payment'}</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
