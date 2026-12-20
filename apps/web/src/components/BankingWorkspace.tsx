import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AccountBalanceOutlined, AutorenewOutlined, CheckCircleOutlined, ReceiptLongOutlined, UploadFileOutlined } from '@mui/icons-material';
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
import { DateRangeFilter, filterRowsByDateRangeAndQuery } from './DateRangeFilter';
import { WorkspaceActions } from './WorkspaceActions';
import { SearchFilter } from './SearchFilter';

type BankAccount = {
  id: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  displayName: string;
  accountLastFour: string;
  active: boolean;
  statementLineCount: number;
  reconciledCount: number;
};
type Account = {
  id: string;
  code: string;
  name: string;
  accountType: string;
  cashBank: boolean;
  active: boolean;
};
type StatementLine = {
  id: string;
  transactionDate: string;
  description: string;
  reference: string | null;
  amount: number;
  reconciled: boolean;
  journalReference: string | null;
  journalDescription: string | null;
};
type BookTransaction = {
  journalLineId: string;
  journalId: string;
  entryDate: string;
  reference: string;
  description: string;
  amount: number;
};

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

export function BankingWorkspace({
  companyId,
  currencyCode,
}: {
  companyId: string;
  currencyCode: string;
}) {
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [accountQuery, setAccountQuery] = useState('');
  const [chartAccounts, setChartAccounts] = useState<Account[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [statementLines, setStatementLines] = useState<StatementLine[]>([]);
  const [bookTransactions, setBookTransactions] = useState<BookTransaction[]>([]);
  const [selectedMatches, setSelectedMatches] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [statementQuery, setStatementQuery] = useState('');
  const [accountDialog, setAccountDialog] = useState(false);
  const [statementDialog, setStatementDialog] = useState(false);
  const [importing, setImporting] = useState(false);
  const importInput = useRef<HTMLInputElement>(null);
  const [accountForm, setAccountForm] = useState({ accountId: '', displayName: '', accountLastFour: '' });
  const [statementForm, setStatementForm] = useState({
    transactionDate: localDate(),
    description: '',
    reference: '',
    amount: '',
  });
  const cashAccounts = useMemo(
    () => chartAccounts.filter((account) => account.active && account.cashBank),
    [chartAccounts],
  );
  const formatMoney = (value: number) => new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: currencyCode,
  }).format(value);

  async function loadAccounts() {
    const [bankRows, accountRows] = await Promise.all([
      request<BankAccount[]>(`/v1/companies/${companyId}/bank-accounts`),
      request<Account[]>(`/v1/companies/${companyId}/accounts`),
    ]);
    setAccounts(bankRows);
    setChartAccounts(accountRows);
    setSelectedAccountId((current) => current || bankRows[0]?.id || '');
    setAccountForm((current) => ({
      ...current,
      accountId: current.accountId || accountRows.find((account) => account.cashBank && account.active)?.id || '',
    }));
  }

  async function loadReconciliation(bankAccountId: string, isCurrent: () => boolean = () => true) {
    const [lines, candidates] = await Promise.all([
      request<StatementLine[]>(`/v1/companies/${companyId}/bank-accounts/${bankAccountId}/statement-lines`),
      request<BookTransaction[]>(`/v1/companies/${companyId}/bank-accounts/${bankAccountId}/unmatched-book-transactions`),
    ]);
    if (!isCurrent()) return;
    setStatementLines(lines);
    setBookTransactions(candidates);
  }

  useEffect(() => {
    let active = true;
    loadAccounts()
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load bank accounts.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [companyId]);

  useEffect(() => {
    if (!selectedAccountId) {
      setStatementLines([]);
      setBookTransactions([]);
      return;
    }
    let active = true;
    loadReconciliation(selectedAccountId, () => active)
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load reconciliation.');
      });
    return () => { active = false; };
  }, [companyId, selectedAccountId]);

  async function submitAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const created = await request<BankAccount>(`/v1/companies/${companyId}/bank-accounts`, {
        method: 'POST',
        body: JSON.stringify(accountForm),
      });
      await loadAccounts();
      setSelectedAccountId(created.id);
      setAccountDialog(false);
      setAccountForm({ accountId: '', displayName: '', accountLastFour: '' });
      setNotice('Bank account added.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not add bank account.');
    } finally {
      setSaving(false);
    }
  }

  async function submitStatementLine(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedAccountId) return;
    setSaving(true);
    setError('');
    try {
      await request(`/v1/companies/${companyId}/bank-accounts/${selectedAccountId}/statement-lines`, {
        method: 'POST',
        body: JSON.stringify({ ...statementForm, amount: Number(statementForm.amount) }),
      });
      await loadReconciliation(selectedAccountId);
      await loadAccounts();
      setStatementForm({ transactionDate: localDate(), description: '', reference: '', amount: '' });
      setStatementDialog(false);
      setNotice('Statement transaction added. Match it against a posted book transaction.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not add statement transaction.');
    } finally {
      setSaving(false);
    }
  }

  async function importStatementCsv(file: File) {
    if (!selectedAccountId) return;
    if (file.size > 1_000_000) {
      setError('Choose a CSV file smaller than 1 MB.');
      return;
    }
    setImporting(true);
    setError('');
    try {
      const csv = await file.text();
      const result = await request<{ importedLineCount: number }>(
        `/v1/companies/${companyId}/bank-accounts/${selectedAccountId}/statement-imports?fileName=${encodeURIComponent(file.name)}`,
        { method: 'POST', headers: { 'Content-Type': 'text/csv' }, body: csv },
      );
      await loadReconciliation(selectedAccountId);
      await loadAccounts();
      setNotice(`${result.importedLineCount} statement transaction${result.importedLineCount === 1 ? '' : 's'} imported.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not import statement CSV.');
    } finally {
      setImporting(false);
    }
  }

  async function matchLine(statementLineId: string) {
    const journalLineId = selectedMatches[statementLineId];
    if (!journalLineId) return;
    setSaving(true);
    setError('');
    try {
      await request(`/v1/companies/${companyId}/bank-statement-lines/${statementLineId}/match`, {
        method: 'POST',
        body: JSON.stringify({ journalLineId }),
      });
      await loadReconciliation(selectedAccountId);
      await loadAccounts();
      setSelectedMatches((current) => {
        const next = { ...current };
        delete next[statementLineId];
        return next;
      });
      setNotice('Statement transaction reconciled.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not reconcile transaction.');
    } finally {
      setSaving(false);
    }
  }

  const selectedAccount = accounts.find((account) => account.id === selectedAccountId);
  const filteredAccounts = accounts.filter((account) =>
    `${account.displayName} ${account.accountCode} ${account.accountName} ${account.accountLastFour} ${account.statementLineCount} ${account.reconciledCount}`
      .toLowerCase()
      .includes(accountQuery.trim().toLowerCase()),
  );
  const pendingCount = statementLines.filter((line) => !line.reconciled).length;
  const filteredStatementLines = filterRowsByDateRangeAndQuery(
    statementLines, (line) => line.transactionDate, dateFrom, dateTo, statementQuery,
  );
  const statementPage = usePaginatedRows(
    filteredStatementLines,
    `${selectedAccountId}:${dateFrom}:${dateTo}:${statementQuery}`,
  );

  if (loading) {
    return <Box sx={{ display: 'grid', minHeight: 260, placeItems: 'center' }}><CircularProgress /></Box>;
  }

  return (
    <Box>
      <input
        ref={importInput}
        type="file"
        accept=".csv,text/csv"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void importStatementCsv(file);
          event.target.value = '';
        }}
      />
      <Box className="welcome-row">
        <Box>
          <Typography className="page-eyebrow">CASH MANAGEMENT</Typography>
          <Typography component="h1" variant="h4" sx={{ fontWeight: 740 }}>Banking</Typography>
          <Typography color="text.secondary" sx={{ mt: 0.75 }}>
            Record statement transactions and match them with posted ledger entries.
          </Typography>
        </Box>
        <WorkspaceActions>
          <Box className="banking-actions">
            {!accounts.length && <Button variant="outlined" startIcon={<AccountBalanceOutlined />} onClick={() => setAccountDialog(true)}>Add bank account</Button>}
          </Box>
        </WorkspaceActions>
      </Box>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {notice && <Alert severity="success" onClose={() => setNotice('')} sx={{ mb: 2 }}>{notice}</Alert>}
      {!accounts.length ? (
        <Paper className="dashboard-panel banking-empty" elevation={0}>
          <AccountBalanceOutlined />
          <Typography variant="subtitle1" sx={{ fontWeight: 650 }}>Add a bank account</Typography>
          <Typography color="text.secondary" variant="body2">Choose a cash/bank ledger account and link its last four digits.</Typography>
        </Paper>
      ) : (
        <>
          <SearchFilter
            label="Bank accounts"
            value={accountQuery}
            onChange={setAccountQuery}
            total={accounts.length}
            visible={filteredAccounts.length}
            actions={<Button variant="contained" startIcon={<AccountBalanceOutlined />} onClick={() => setAccountDialog(true)}>Add bank account</Button>}
          />
          <Box className="banking-account-list">
            {filteredAccounts.map((account) => (
              <Button
                key={account.id}
                className={`banking-account-card${selectedAccountId === account.id ? ' selected' : ''}`}
                onClick={() => setSelectedAccountId(account.id)}
              >
                <AccountBalanceOutlined />
                <Box>
                  <Typography variant="body2" sx={{ fontWeight: 650 }}>{account.displayName}</Typography>
                  <Typography variant="caption">{account.accountCode} · {account.accountName} · •••• {account.accountLastFour}</Typography>
                </Box>
                <span>{account.reconciledCount}/{account.statementLineCount} matched</span>
              </Button>
            ))}
            {!filteredAccounts.length && <Typography color="text.secondary">No bank accounts match your search.</Typography>}
          </Box>
          <Paper className="dashboard-panel banking-table-panel" elevation={0}>
            <Box className="panel-heading">
              <Box>
                <Typography variant="subtitle1" sx={{ fontWeight: 680 }}>Reconciliation</Typography>
                <Typography variant="body2" color="text.secondary">
                  {pendingCount} statement {pendingCount === 1 ? 'transaction' : 'transactions'} need matching
                </Typography>
              </Box>
            </Box>
            <DateRangeFilter
              label="Bank statement"
              from={dateFrom}
              to={dateTo}
              onFromChange={setDateFrom}
              onToChange={setDateTo}
              total={statementLines.length}
              visible={filteredStatementLines.length}
              query={statementQuery}
              onQueryChange={setStatementQuery}
              searchLabel="statement transactions"
              actions={
                <Box className="banking-actions">
                  <Button variant="outlined" startIcon={<UploadFileOutlined />} onClick={() => importInput.current?.click()} disabled={!selectedAccount || importing}>
                    {importing ? 'Importing…' : 'Import CSV'}
                  </Button>
                  <Button variant="outlined" startIcon={<AutorenewOutlined />} onClick={() => void loadReconciliation(selectedAccountId)}>
                    Refresh
                  </Button>
                  <Button variant="contained" startIcon={<ReceiptLongOutlined />} onClick={() => setStatementDialog(true)} disabled={!selectedAccount}>Add statement line</Button>
                </Box>
              }
            />
            <TableContainer>
              <Table size="small" aria-label="Bank statement reconciliation">
                <TableHead><TableRow><TableCell>Date</TableCell><TableCell>Description</TableCell><TableCell>Reference</TableCell><TableCell align="right">Statement amount</TableCell><TableCell>Book transaction</TableCell><TableCell /></TableRow></TableHead>
                <TableBody>
                  {statementPage.visibleRows.map((line) => (
                    <TableRow key={line.id}>
                      <TableCell>{line.transactionDate}</TableCell><TableCell>{line.description}</TableCell>
                      <TableCell>{line.reference || '—'}</TableCell><TableCell align="right">{formatMoney(line.amount)}</TableCell>
                      <TableCell>
                        {line.reconciled
                          ? `${line.journalReference ?? 'Matched'} · ${line.journalDescription ?? ''}`
                          : <TextField
                              select
                              size="small"
                              fullWidth
                              label="Matching book transaction"
                              value={selectedMatches[line.id] ?? ''}
                              onChange={(event) => setSelectedMatches({ ...selectedMatches, [line.id]: event.target.value })}
                              slotProps={{ select: { displayEmpty: true } }}
                            >
                              <MenuItem value=""><em>Select exact amount match</em></MenuItem>
                              {bookTransactions.filter((transaction) => Number(transaction.amount) === Number(line.amount)).map((transaction) => (
                                <MenuItem key={transaction.journalLineId} value={transaction.journalLineId}>
                                  {transaction.entryDate} · {transaction.reference} · {formatMoney(transaction.amount)}
                                </MenuItem>
                              ))}
                            </TextField>}
                      </TableCell>
                      <TableCell align="right">{!line.reconciled && <Button size="small" startIcon={<CheckCircleOutlined />} disabled={!selectedMatches[line.id] || saving} onClick={() => void matchLine(line.id)}>Match</Button>}</TableCell>
                    </TableRow>
                  ))}
                  {!filteredStatementLines.length && <TableRow><TableCell colSpan={6}>{statementLines.length ? 'No transactions match these filters.' : 'No statement transactions yet.'}</TableCell></TableRow>}
                </TableBody>
              </Table>
            </TableContainer>
            {statementPage.pagination}
            {!bookTransactions.length && statementLines.some((line) => !line.reconciled) && (
              <Alert severity="info" sx={{ m: 2 }}>No unmatched book transactions exist for this ledger account.</Alert>
            )}
          </Paper>
        </>
      )}
      <Dialog open={accountDialog} onClose={() => setAccountDialog(false)} fullWidth maxWidth="sm">
        <Box component="form" onSubmit={submitAccount}>
          <DialogTitle>Add bank account</DialogTitle>
          <DialogContent className="purchases-form">
            <TextField required label="Display name" value={accountForm.displayName} onChange={(event) => setAccountForm({ ...accountForm, displayName: event.target.value })} />
            <TextField select required label="Chart account" value={accountForm.accountId} onChange={(event) => setAccountForm({ ...accountForm, accountId: event.target.value })}>
              {cashAccounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>)}
            </TextField>
            <TextField required label="Account number (last 4 digits)" slotProps={{ htmlInput: { maxLength: 4, inputMode: 'numeric' } }} value={accountForm.accountLastFour} onChange={(event) => setAccountForm({ ...accountForm, accountLastFour: event.target.value.replace(/\D/g, '').slice(0, 4) })} />
          </DialogContent>
          <DialogActions><Button onClick={() => setAccountDialog(false)}>Cancel</Button><Button type="submit" variant="contained" startIcon={<AccountBalanceOutlined />} disabled={saving || !cashAccounts.length}>{saving ? 'Saving…' : 'Add account'}</Button></DialogActions>
        </Box>
      </Dialog>
      <Dialog open={statementDialog} onClose={() => setStatementDialog(false)} fullWidth maxWidth="sm">
        <Box component="form" onSubmit={submitStatementLine}>
          <DialogTitle>Add statement transaction</DialogTitle>
          <DialogContent className="purchases-form">
            <TextField required type="date" label="Transaction date" slotProps={{ inputLabel: { shrink: true } }} value={statementForm.transactionDate} onChange={(event) => setStatementForm({ ...statementForm, transactionDate: event.target.value })} />
            <TextField required label="Description" value={statementForm.description} onChange={(event) => setStatementForm({ ...statementForm, description: event.target.value })} />
            <TextField label="Reference" value={statementForm.reference} onChange={(event) => setStatementForm({ ...statementForm, reference: event.target.value })} />
            <TextField required type="number" label={`Amount (${currencyCode})`} helperText="Deposits are positive; withdrawals are negative." slotProps={{ htmlInput: { step: '0.01' } }} value={statementForm.amount} onChange={(event) => setStatementForm({ ...statementForm, amount: event.target.value })} />
          </DialogContent>
          <DialogActions><Button onClick={() => setStatementDialog(false)}>Cancel</Button><Button type="submit" variant="contained" startIcon={<ReceiptLongOutlined />} disabled={saving}>{saving ? 'Saving…' : 'Add transaction'}</Button></DialogActions>
        </Box>
      </Dialog>
    </Box>
  );
}
