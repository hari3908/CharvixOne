import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AssessmentOutlined, EditOutlined, PercentOutlined } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Switch,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import { ResponsiveTableContainer as TableContainer } from './ResponsiveTableContainer';
import { WorkspaceDialog as Dialog } from './WorkspaceDialog';
import { usePaginatedRows } from './usePaginatedRows';
import { SearchFilter } from './SearchFilter';
import { DateRangeFilter, filterRowsByQuery } from './DateRangeFilter';
import { TableStatus } from './TableStatus';

type TaxScope = 'SALES' | 'PURCHASE';
type TaxCode = {
  id: string;
  code: string;
  name: string;
  scope: TaxScope;
  rate: number;
  accountId: string;
  accountCode: string;
  accountName: string;
  active: boolean;
};
type Account = {
  id: string;
  code: string;
  name: string;
  accountType: string;
  cashBank: boolean;
  active: boolean;
};
type TaxRegisterRow = {
  transactionDate: string;
  documentType: string;
  documentNumber: string;
  counterparty: string;
  taxCode: string;
  description: string;
  taxableAmount: number;
  taxAmount: number;
};
export type TaxPage = 'codes' | 'register';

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

function localDate() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

export function TaxCodesWorkspace({
  companyId,
  currencyCode,
  page,
  onPageChange,
}: {
  companyId: string;
  currencyCode: string;
  page: TaxPage;
  onPageChange: (page: TaxPage) => void;
}) {
  const [taxCodes, setTaxCodes] = useState<TaxCode[]>([]);
  const [taxCodeQuery, setTaxCodeQuery] = useState('');
  const [registerRows, setRegisterRows] = useState<TaxRegisterRow[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [registerScope, setRegisterScope] = useState<TaxScope>('SALES');
  const [registerFrom, setRegisterFrom] = useState(`${new Date().getFullYear()}-01-01`);
  const [registerTo, setRegisterTo] = useState(localDate());
  const [registerQuery, setRegisterQuery] = useState('');
  const [form, setForm] = useState({
    code: '',
    name: '',
    scope: 'SALES' as TaxScope,
    rate: '0',
    accountId: '',
    active: true,
  });
  const [editingTaxCode, setEditingTaxCode] = useState<TaxCode | null>(null);
  const availableAccounts = useMemo(
    () => accounts.filter((account) => account.active &&
      (form.scope === 'SALES'
        ? account.accountType === 'LIABILITY'
        : account.accountType === 'ASSET' && !account.cashBank)),
    [accounts, form.scope],
  );
  const formatMoney = (value: number) => new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: currencyCode,
  }).format(value);

  async function loadData() {
    const [taxCodeRows, accountRows] = await Promise.all([
      request<TaxCode[]>(`/v1/companies/${companyId}/tax-codes`),
      request<Account[]>(`/v1/companies/${companyId}/accounts`),
    ]);
    setTaxCodes(taxCodeRows);
    setAccounts(accountRows);
    setForm((current) => ({
      ...current,
      accountId: current.accountId || (current.scope === 'SALES'
        ? accountRows.find((account) => account.accountType === 'LIABILITY' && account.active)?.id
        : accountRows.find((account) => account.accountType === 'ASSET' && account.active && !account.cashBank)?.id) || '',
    }));
  }

  async function loadRegister() {
    setSaving(true);
    setError('');
    try {
      const params = new URLSearchParams({
        scope: registerScope,
        from: registerFrom,
        to: registerTo,
      });
      const rows = await request<TaxRegisterRow[]>(
        `/v1/companies/${companyId}/reports/tax-register?${params.toString()}`,
      );
      setRegisterRows(rows);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load the tax register.');
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    let active = true;
    loadData()
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load tax settings.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [companyId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await request(editingTaxCode
        ? `/v1/companies/${companyId}/tax-codes/${editingTaxCode.id}`
        : `/v1/companies/${companyId}/tax-codes`, {
        method: editingTaxCode ? 'PUT' : 'POST',
        body: JSON.stringify(editingTaxCode
          ? { name: form.name, rate: Number(form.rate), accountId: form.accountId, active: form.active }
          : { ...form, rate: Number(form.rate) }),
      });
      await loadData();
      setForm({ code: '', name: '', scope: 'SALES', rate: '0', accountId: '', active: true });
      setEditingTaxCode(null);
      setDialogOpen(false);
      setNotice(editingTaxCode ? 'Tax code updated.' : 'Tax code created.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save tax code.');
    } finally {
      setSaving(false);
    }
  }

  function openCreateDialog() {
    setEditingTaxCode(null);
    setForm({ code: '', name: '', scope: 'SALES', rate: '0', accountId: '', active: true });
    setDialogOpen(true);
  }

  function openEditDialog(taxCode: TaxCode) {
    setEditingTaxCode(taxCode);
    setForm({
      code: taxCode.code,
      name: taxCode.name,
      scope: taxCode.scope,
      rate: String(taxCode.rate),
      accountId: taxCode.accountId,
      active: taxCode.active,
    });
    setDialogOpen(true);
  }

  const filteredRegisterRows = filterRowsByQuery(registerRows, registerQuery);
  const registerPage = usePaginatedRows(
    filteredRegisterRows,
    `${registerFrom}:${registerTo}:${registerScope}:${registerQuery}`,
  );
  const filteredTaxCodes = taxCodes.filter((taxCode) =>
    `${taxCode.code} ${taxCode.name} ${taxCode.scope} ${taxCode.rate} ${taxCode.accountCode} ${taxCode.accountName} ${taxCode.active ? 'active' : 'inactive'}`
      .toLowerCase()
      .includes(taxCodeQuery.trim().toLowerCase()),
  );
  const taxCodesPage = usePaginatedRows(filteredTaxCodes, taxCodeQuery);

  if (loading) {
    return <Box sx={{ display: 'grid', minHeight: 260, placeItems: 'center' }}><CircularProgress /></Box>;
  }

  return (
    <Box>
      <Box className="welcome-row">
        <Box>
          <Typography className="page-eyebrow">CONFIGURATION</Typography>
          <Typography component="h1" variant="h4" sx={{ fontWeight: 740 }}>
            {page === 'codes' ? 'Tax codes' : 'Tax register'}
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 0.75 }}>
            {page === 'codes'
              ? 'Configure tax-exclusive rates and the ledger accounts used for posting.'
              : 'Review tax amounts from posted invoices, bills, credit notes, and returns.'}
          </Typography>
        </Box>
      </Box>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {notice && <Alert severity="success" onClose={() => setNotice('')} sx={{ mb: 2 }}>{notice}</Alert>}
      <Tabs className="tax-codes-tabs purchases-tabs" value={page} onChange={(_, value: TaxPage) => onPageChange(value)}
        aria-label="Tax views">
        <Tab id="tax-tab-codes" aria-controls="tax-tabpanel" value="codes" label="Tax codes" />
        <Tab id="tax-tab-register" aria-controls="tax-tabpanel" value="register" label="Tax register" />
      </Tabs>
      <Box role="tabpanel" id="tax-tabpanel" aria-labelledby={`tax-tab-${page}`} tabIndex={0}>
      {page === 'codes' && (
        <SearchFilter
          label="Tax codes"
          value={taxCodeQuery}
          onChange={setTaxCodeQuery}
          total={taxCodes.length}
          visible={filteredTaxCodes.length}
          actions={<Button variant="contained" startIcon={<PercentOutlined />} onClick={openCreateDialog}>Add tax code</Button>}
        />
      )}
      {page === 'register' ? (
        <>
          <DateRangeFilter
            label="Tax register"
            from={registerFrom}
            to={registerTo}
            onFromChange={setRegisterFrom}
            onToChange={setRegisterTo}
            total={registerRows.length}
            visible={filteredRegisterRows.length}
            query={registerQuery}
            onQueryChange={setRegisterQuery}
            searchLabel="tax register"
            showClear={false}
            extraFilters={
              <TextField select size="small" label="Tax scope" value={registerScope} onChange={(event) => setRegisterScope(event.target.value as TaxScope)}>
                <MenuItem value="SALES">Sales tax</MenuItem>
                <MenuItem value="PURCHASE">Purchase tax</MenuItem>
              </TextField>
            }
            actions={
              <Button variant="contained" startIcon={<AssessmentOutlined />} disabled={saving || !registerFrom || !registerTo} onClick={() => void loadRegister()}>
                {saving ? 'Loading…' : 'Run register'}
              </Button>
            }
          />
          <Paper className="dashboard-panel tax-codes-panel" elevation={0}>
            <TableContainer>
              <Table size="small" aria-label="Tax register transactions">
                <TableHead><TableRow><TableCell>Date</TableCell><TableCell>Document</TableCell><TableCell>Counterparty</TableCell><TableCell>Tax code</TableCell><TableCell>Description</TableCell><TableCell align="right">Taxable</TableCell><TableCell align="right">Tax</TableCell></TableRow></TableHead>
                <TableBody>
                  {registerPage.visibleRows.map((row, index) => (
                    <TableRow key={`${row.documentNumber}-${index}`}>
                      <TableCell>{row.transactionDate}</TableCell>
                      <TableCell>{row.documentType} · {row.documentNumber}</TableCell>
                      <TableCell>{row.counterparty}</TableCell>
                      <TableCell>{row.taxCode}</TableCell>
                      <TableCell>{row.description}</TableCell>
                      <TableCell align="right">{formatMoney(row.taxableAmount)}</TableCell>
                      <TableCell align="right">{formatMoney(row.taxAmount)}</TableCell>
                    </TableRow>
                  ))}
                  {!filteredRegisterRows.length && <TableRow><TableCell colSpan={7}>{registerRows.length ? 'No tax transactions match your search.' : 'Run the register to view transactions in this date range.'}</TableCell></TableRow>}
                  {!!filteredRegisterRows.length && <TableRow>
                    <TableCell colSpan={5} sx={{ fontWeight: 700 }}>Register totals</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>{formatMoney(filteredRegisterRows.reduce((total, row) => total + row.taxableAmount, 0))}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>{formatMoney(filteredRegisterRows.reduce((total, row) => total + row.taxAmount, 0))}</TableCell>
                  </TableRow>}
                </TableBody>
              </Table>
            </TableContainer>
            {registerPage.pagination}
          </Paper>
        </>
      ) : (
      <Paper className="dashboard-panel tax-codes-panel" elevation={0}>
        {!taxCodes.length ? (
          <Box className="banking-empty">
            <PercentOutlined />
            <Typography variant="subtitle1" sx={{ fontWeight: 650 }}>No tax codes configured</Typography>
            <Typography color="text.secondary" variant="body2">Invoices and purchase bills can stay tax-free or use configured rates.</Typography>
          </Box>
        ) : (
          <>
            <TableContainer>
              <Table size="small" aria-label="Configured tax codes">
              <TableHead><TableRow><TableCell>Code</TableCell><TableCell>Name</TableCell><TableCell>Applies to</TableCell><TableCell align="right">Rate</TableCell><TableCell>Posting account</TableCell><TableCell>Status</TableCell><TableCell /></TableRow></TableHead>
              <TableBody>
                {taxCodesPage.visibleRows.map((taxCode) => (
                  <TableRow key={taxCode.id}>
                    <TableCell className="account-code">{taxCode.code}</TableCell>
                    <TableCell>{taxCode.name}</TableCell>
                    <TableCell>{taxCode.scope === 'SALES' ? 'Sales' : 'Purchases'}</TableCell>
                    <TableCell align="right">{taxCode.rate}%</TableCell>
                    <TableCell>{taxCode.accountCode} · {taxCode.accountName}</TableCell>
                    <TableCell><TableStatus status={taxCode.active ? 'ACTIVE' : 'INACTIVE'} /></TableCell>
                    <TableCell align="right"><Button size="small" startIcon={<EditOutlined />} onClick={() => openEditDialog(taxCode)}>Edit</Button></TableCell>
                  </TableRow>
                ))}
                {!filteredTaxCodes.length && <TableRow><TableCell colSpan={7}>{taxCodes.length ? 'No tax codes match your search.' : 'No tax codes configured yet.'}</TableCell></TableRow>}
              </TableBody>
              </Table>
            </TableContainer>
            {taxCodesPage.pagination}
          </>
        )}
      </Paper>
      )}
      </Box>
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="sm">
        <Box component="form" onSubmit={submit}>
          <DialogTitle>{editingTaxCode ? `Edit ${editingTaxCode.code}` : 'Add tax code'}</DialogTitle>
          <DialogContent className="purchases-form">
            {!editingTaxCode && <TextField required label="Code" slotProps={{ htmlInput: { maxLength: 24 } }} value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} />}
            <TextField required label="Name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
            {!editingTaxCode && <TextField select required label="Applies to" value={form.scope} onChange={(event) => setForm({
              ...form,
              scope: event.target.value as TaxScope,
              accountId: '',
            })}>
              <MenuItem value="SALES">Sales invoices (tax payable)</MenuItem>
              <MenuItem value="PURCHASE">Purchase bills (input tax)</MenuItem>
            </TextField>}
            <TextField required type="number" label="Rate (%)" slotProps={{ htmlInput: { min: '0', max: '100', step: '0.0001' } }} value={form.rate} onChange={(event) => setForm({ ...form, rate: event.target.value })} />
            <TextField select required label="Tax posting account" value={form.accountId} onChange={(event) => setForm({ ...form, accountId: event.target.value })}>
              {availableAccounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>)}
            </TextField>
            {editingTaxCode && <FormControlLabel control={<Switch checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} />} label="Tax code active" />}
            {!availableAccounts.length && <Alert severity="warning">Create an active {form.scope === 'SALES' ? 'liability' : 'non-cash asset'} account before adding this tax code.</Alert>}
          </DialogContent>
          <DialogActions><Button onClick={() => setDialogOpen(false)}>Cancel</Button><Button type="submit" variant="contained" startIcon={editingTaxCode ? <EditOutlined /> : <PercentOutlined />} disabled={saving || !availableAccounts.length}>{saving ? 'Saving…' : editingTaxCode ? 'Save changes' : 'Add tax code'}</Button></DialogActions>
        </Box>
      </Dialog>
    </Box>
  );
}
