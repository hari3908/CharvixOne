import { Fragment, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Add,
  AccountBalanceWalletOutlined,
  AssessmentOutlined,
  ArrowBack,
  CheckCircleOutlined,
  PostAdd,
  UndoOutlined,
  VisibilityOutlined,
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
import { DateRangeFilter, filterRowsByDateRangeAndQuery } from './DateRangeFilter';
import { WorkspaceActions } from './WorkspaceActions';
import { SearchFilter } from './SearchFilter';
import { TableStatus } from './TableStatus';

export type AccountingSection =
  | 'overview'
  | 'accounts'
  | 'journals'
  | 'trialBalance'
  | 'profitAndLoss'
  | 'balanceSheet'
  | 'cashFlow'
  | 'periodClose'
  | 'ledger';

export type TrialBalanceRow = {
  accountId: string;
  code: string;
  name: string;
  accountType: string;
  normalBalance: string;
  cashBank: boolean;
  debits: number;
  credits: number;
  balance: number;
};

type StatementRow = {
  accountId: string;
  code: string;
  name: string;
  amount: number;
};

type ProfitAndLossReport = {
  startsOn: string;
  endsOn: string;
  revenue: StatementRow[];
  expenses: StatementRow[];
  totalRevenue: number;
  totalExpenses: number;
  netProfit: number;
};

type BalanceSheetReport = {
  asOf: string;
  assets: StatementRow[];
  liabilities: StatementRow[];
  equity: StatementRow[];
  accumulatedEarnings: number;
  totalAssets: number;
  totalLiabilitiesAndEquity: number;
  balanced: boolean;
};

export type CashFlowReport = {
  startsOn: string;
  endsOn: string;
  openingCash: number;
  cashInflows: number;
  cashOutflows: number;
  netChange: number;
  closingCash: number;
  months: { month: string; inflows: number; outflows: number; netChange: number }[];
};

type FinancialYear = {
  id: string;
  name: string;
  startsOn: string;
  endsOn: string;
};

type Account = {
  id: string;
  code: string;
  name: string;
  accountType: string;
  normalBalance: string;
  cashBank: boolean;
  system: boolean;
  active: boolean;
};

type Journal = {
  id: string;
  reference: string;
  entryDate: string;
  description: string;
  amount: number;
  lineCount: number;
  entryKind: string;
  reversed: boolean;
  reversal: boolean;
};

type LedgerLine = {
  journalId: string;
  reference: string;
  entryDate: string;
  description: string;
  lineDescription: string | null;
  debit: number;
  credit: number;
  runningBalance: number;
  openingBalance: boolean;
};

type EntryDraftLine = {
  accountId: string;
  description: string;
  debit: string;
  credit: string;
  costCentreId: string;
  projectId: string;
};
type CostCentreOption = { id: string; code: string; name: string; active: boolean };
type ProjectOption = { id: string; code: string; name: string; status: string };

type SectionProps = {
  companyId: string;
  currencyCode: string;
};

const accountTypes = ['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'];

function money(value: number, currencyCode: string) {
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: currencyCode,
    maximumFractionDigits: 2,
  }).format(value);
}

function localDate() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

function errorMessage(result: unknown, fallback: string) {
  if (typeof result === 'object' && result !== null && 'error' in result && typeof result.error === 'string') {
    return result.error;
  }
  return fallback;
}

async function readResponse(response: Response, fallback: string): Promise<unknown> {
  const body = await response.text();
  let result: unknown = null;

  if (body.trim()) {
    try {
      result = JSON.parse(body);
    } catch {
      if (!response.ok) {
        throw new Error(`${fallback} (HTTP ${response.status}).`);
      }
      throw new Error('The server returned an unreadable response.');
    }
  }

  if (!response.ok) {
    throw new Error(errorMessage(result, `${fallback} (HTTP ${response.status}).`));
  }
  return result;
}

export function AccountingCore({
  companyId,
  currencyCode,
  section,
  accountId,
  onOpenLedger,
  onBackToAccounts,
  onFinancialYearClosed,
}: SectionProps & {
  section: Exclude<AccountingSection, 'overview'>;
  accountId?: string;
  onOpenLedger: (id: string) => void;
  onBackToAccounts: () => void;
  onFinancialYearClosed: () => Promise<void>;
}) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [journals, setJournals] = useState<Journal[]>([]);
  const [trialBalance, setTrialBalance] = useState<TrialBalanceRow[]>([]);
  const [profitAndLoss, setProfitAndLoss] = useState<ProfitAndLossReport | null>(null);
  const [balanceSheet, setBalanceSheet] = useState<BalanceSheetReport | null>(null);
  const [cashFlow, setCashFlow] = useState<CashFlowReport | null>(null);
  const [financialYear, setFinancialYear] = useState<FinancialYear | null>(null);
  const [ledger, setLedger] = useState<LedgerLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [accountDialogOpen, setAccountDialogOpen] = useState(false);
  const [journalDialogOpen, setJournalDialogOpen] = useState(false);
  const [journalToReverse, setJournalToReverse] = useState<Journal | null>(null);
  const [closingYear, setClosingYear] = useState(false);
  const [closeDialogOpen, setCloseDialogOpen] = useState(false);
  const [periodNotice, setPeriodNotice] = useState('');
  const [journalFrom, setJournalFrom] = useState('');
  const [journalTo, setJournalTo] = useState('');
  const [journalQuery, setJournalQuery] = useState('');
  const [accountQuery, setAccountQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const selectedAccount = accounts.find((account) => account.id === accountId);

  async function loadData(signal?: AbortSignal) {
    setLoading(true);
    setError('');
    try {
      const endpoints: Record<Exclude<AccountingSection, 'overview'>, string> = {
        accounts: `/v1/companies/${companyId}/accounts`,
        journals: `/v1/companies/${companyId}/journals`,
        trialBalance: `/v1/companies/${companyId}/reports/trial-balance`,
        profitAndLoss: `/v1/companies/${companyId}/reports/profit-and-loss`,
        balanceSheet: `/v1/companies/${companyId}/reports/balance-sheet`,
        cashFlow: `/v1/companies/${companyId}/reports/cash-flow`,
        periodClose: `/v1/companies/${companyId}/financial-year`,
        ledger: `/v1/companies/${companyId}/accounts/${accountId ?? ''}/ledger`,
      };
      const response = await fetch(endpoints[section], { credentials: 'include', signal });
      const result = await readResponse(response, 'Could not load accounting records.');
      if (result === null) throw new Error('The server returned no accounting data.');
      if (section === 'accounts') setAccounts(result as Account[]);
      if (section === 'journals') setJournals(result as Journal[]);
      if (section === 'trialBalance') setTrialBalance(result as TrialBalanceRow[]);
      if (section === 'profitAndLoss') setProfitAndLoss(result as ProfitAndLossReport);
      if (section === 'balanceSheet') setBalanceSheet(result as BalanceSheetReport);
      if (section === 'cashFlow') setCashFlow(result as CashFlowReport);
      if (section === 'periodClose') setFinancialYear(result as FinancialYear);
      if (section === 'ledger') setLedger(result as LedgerLine[]);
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
  }, [companyId, section, accountId]);

  const title = section === 'accounts'
    ? 'Chart of accounts'
    : section === 'journals'
      ? 'Journal entries'
      : section === 'trialBalance'
        ? 'Trial balance'
        : section === 'profitAndLoss'
          ? 'Profit & loss'
          : section === 'balanceSheet'
            ? 'Balance sheet'
            : section === 'cashFlow'
              ? 'Cash flow'
              : section === 'periodClose'
                ? 'Financial year close'
                : selectedAccount?.name ?? 'Account ledger';
  const filteredAccounts = accounts.filter((account) =>
    `${account.code} ${account.name} ${account.accountType} ${account.normalBalance} ${account.active ? 'active' : 'inactive'}`
      .toLowerCase()
      .includes(accountQuery.trim().toLowerCase()),
  );
  const accountsPage = usePaginatedRows(filteredAccounts, accountQuery);
  const filteredJournals = filterRowsByDateRangeAndQuery(journals, (journal) => journal.entryDate, journalFrom, journalTo, journalQuery);
  const journalsPage = usePaginatedRows(filteredJournals, `${journalFrom}:${journalTo}:${journalQuery}`);

  if (loading) {
    return <Box className="accounting-loading"><CircularProgress size={26} /></Box>;
  }

  return (
    <Box className="accounting-core">
      <Box className="accounting-page-heading">
        <Box>
          <Typography className="accounting-kicker">ACCOUNTING</Typography>
          <Typography component="h1">{title}</Typography>
          <Typography color="text.secondary">
            {section === 'accounts' && 'Organize your books with a clear, company-specific account list.'}
            {section === 'journals' && 'Review posted entries. Every entry is balanced before it reaches your books.'}
            {section === 'trialBalance' && 'A balanced summary of account activity for the active financial year.'}
            {section === 'profitAndLoss' && profitAndLoss && `Income and expenses from ${profitAndLoss.startsOn} to ${profitAndLoss.endsOn}.`}
            {section === 'balanceSheet' && balanceSheet && `Assets, liabilities, and equity as of ${balanceSheet.asOf}.`}
            {section === 'cashFlow' && cashFlow && `Cash movements from ${cashFlow.startsOn} to ${cashFlow.endsOn}.`}
            {section === 'periodClose' && financialYear && `${financialYear.name} · ${financialYear.startsOn} to ${financialYear.endsOn}.`}
            {section === 'ledger' && `Posted activity in ${selectedAccount?.code ?? ''} for the active financial year.`}
          </Typography>
        </Box>
        <WorkspaceActions>
          {section === 'ledger' && <Button className="accounting-back" startIcon={<ArrowBack />} onClick={onBackToAccounts}>Accounts</Button>}
        </WorkspaceActions>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}
      {periodNotice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setPeriodNotice('')}>{periodNotice}</Alert>}

      {section === 'accounts' && (
        <SearchFilter
          label="Accounts"
          value={accountQuery}
          onChange={setAccountQuery}
          total={accounts.length}
          visible={filteredAccounts.length}
          actions={<Button variant="contained" startIcon={<AccountBalanceWalletOutlined />} onClick={() => setAccountDialogOpen(true)}>Add account</Button>}
        />
      )}
      {section === 'accounts' && (
        <Paper className="accounting-table-panel" elevation={0}>
          <TableContainer>
            <Table size="small" aria-label="Chart of accounts">
              <TableHead><TableRow><TableCell>Code</TableCell><TableCell>Account</TableCell><TableCell>Type</TableCell><TableCell>Normal balance</TableCell><TableCell>Status</TableCell><TableCell align="right">Ledger</TableCell></TableRow></TableHead>
              <TableBody>
                {accountsPage.visibleRows.map((account) => (
                  <TableRow key={account.id} hover>
                    <TableCell className="account-code">{account.code}</TableCell>
                    <TableCell>
                      <span className="account-name-with-system">
                        {account.name}
                        {account.system && <span className="account-system-label">Default</span>}
                      </span>
                    </TableCell>
                    <TableCell>{account.accountType}</TableCell>
                    <TableCell>{account.normalBalance.toLowerCase()}</TableCell>
                    <TableCell><TableStatus status={account.active ? 'ACTIVE' : 'INACTIVE'} /></TableCell>
                    <TableCell align="right"><Button size="small" startIcon={<VisibilityOutlined />} onClick={() => onOpenLedger(account.id)}>View</Button></TableCell>
                  </TableRow>
                ))}
                {!filteredAccounts.length && <TableRow><TableCell colSpan={6}>{accounts.length ? 'No accounts match your search.' : 'No accounts have been set up yet.'}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </TableContainer>
          {accountsPage.pagination}
        </Paper>
      )}

      {section === 'journals' && (
        <Paper className="accounting-table-panel" elevation={0}>
          <DateRangeFilter label="Journal entries" from={journalFrom} to={journalTo}
            onFromChange={setJournalFrom} onToChange={setJournalTo}
            total={journals.length} visible={filteredJournals.length}
            query={journalQuery} onQueryChange={setJournalQuery} searchLabel="journal entries"
            actions={<Button variant="contained" startIcon={<PostAdd />} onClick={() => setJournalDialogOpen(true)}>New journal</Button>} />
          <TableContainer>
            <Table size="small" aria-label="Posted journal entries">
              <TableHead><TableRow><TableCell>Date</TableCell><TableCell>Reference</TableCell><TableCell>Description</TableCell><TableCell>Status</TableCell><TableCell align="right">Amount</TableCell><TableCell align="right">Lines</TableCell><TableCell align="right">Actions</TableCell></TableRow></TableHead>
              <TableBody>
                {journalsPage.visibleRows.map((journal) => (
                  <TableRow key={journal.id}>
                    <TableCell>{journal.entryDate}</TableCell><TableCell className="account-code">{journal.reference}</TableCell>
                    <TableCell>{journal.description}</TableCell>
                    <TableCell><TableStatus status={journal.entryKind === 'YEAR_CLOSE' ? 'YEAR_CLOSE' : journal.reversal ? 'REVERSAL' : journal.reversed ? 'REVERSED' : 'POSTED'} /></TableCell>
                    <TableCell align="right">{money(journal.amount, currencyCode)}</TableCell>
                    <TableCell align="right">{journal.lineCount}</TableCell>
                    <TableCell align="right">
                      {journal.entryKind === 'STANDARD' && !journal.reversed && !journal.reversal &&
                        <Button size="small" startIcon={<UndoOutlined />} onClick={() => setJournalToReverse(journal)}>Reverse</Button>}
                    </TableCell>
                  </TableRow>
                ))}
                {!filteredJournals.length && <TableRow><TableCell colSpan={7}>{journals.length ? 'No journal entries match these filters.' : 'No journal entries posted yet. Create a balanced entry to start your ledger.'}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </TableContainer>
          {journalsPage.pagination}
        </Paper>
      )}

      {section === 'trialBalance' && (
        <TrialBalanceTable rows={trialBalance} currencyCode={currencyCode} />
      )}

      {section === 'profitAndLoss' && profitAndLoss && (
        <ProfitAndLossTable report={profitAndLoss} currencyCode={currencyCode} />
      )}

      {section === 'balanceSheet' && balanceSheet && (
        <BalanceSheetTable report={balanceSheet} currencyCode={currencyCode} />
      )}

      {section === 'cashFlow' && cashFlow && (
        <CashFlowTable report={cashFlow} currencyCode={currencyCode} />
      )}

      {section === 'periodClose' && financialYear && (
        <PeriodClosePanel
          companyId={companyId}
          year={financialYear}
          closing={closingYear}
          closeDialogOpen={closeDialogOpen}
          onOpenDialog={() => setCloseDialogOpen(true)}
          onCloseDialog={() => setCloseDialogOpen(false)}
          onClosingChange={setClosingYear}
          onClosed={(result) => {
            setFinancialYear({
              id: result.activeFinancialYearId,
              name: result.activeFinancialYearName,
              startsOn: result.activeStartsOn,
              endsOn: result.activeEndsOn,
            });
            setPeriodNotice(`${result.closedFinancialYearName} is closed. ${result.activeFinancialYearName} is now active.`);
            void onFinancialYearClosed().catch((cause: unknown) => {
              setError(cause instanceof Error
                ? cause.message
                : 'The financial year closed, but company details could not be refreshed.');
            });
          }}
          onError={setError}
        />
      )}

      {section === 'ledger' && (
        <LedgerTable rows={ledger} currencyCode={currencyCode} normalBalance={selectedAccount?.normalBalance ?? 'DEBIT'} />
      )}

      <AccountDialog
        open={accountDialogOpen}
        companyId={companyId}
        onClose={() => setAccountDialogOpen(false)}
        onSaved={(account) => {
          setAccounts((current) => [...current, account].sort((a, b) => a.code.localeCompare(b.code)));
          setAccountDialogOpen(false);
          setNotice('Account added to your chart.');
        }}
      />
      <JournalDialog
        open={journalDialogOpen}
        accounts={accounts.filter((account) => account.active)}
        companyId={companyId}
        currencyCode={currencyCode}
        onClose={() => setJournalDialogOpen(false)}
        onSaved={() => {
          setJournalDialogOpen(false);
          setNotice('Journal entry posted. Your ledger and trial balance are updated.');
          void loadData();
        }}
      />
      {journalToReverse && (
        <ReverseJournalDialog
          companyId={companyId}
          journal={journalToReverse}
          onClose={() => setJournalToReverse(null)}
          onSaved={() => {
            setJournalToReverse(null);
            setNotice('Reversal posted. Reports and account balances have been updated.');
            void loadData();
          }}
        />
      )}
    </Box>
  );
}

function TrialBalanceTable({ rows, currencyCode }: { rows: TrialBalanceRow[]; currencyCode: string }) {
  const [query, setQuery] = useState('');
  const filteredRows = rows.filter((row) =>
    `${row.code} ${row.name} ${row.accountType} ${row.debits} ${row.credits} ${row.balance}`
      .toLowerCase().includes(query.trim().toLowerCase()),
  );
  const rowsPage = usePaginatedRows(filteredRows, query);
  const totals = useMemo(() => rows.reduce(
    (result, row) => ({ debits: result.debits + row.debits, credits: result.credits + row.credits }),
    { debits: 0, credits: 0 },
  ), [rows]);
  const balanced = Math.abs(totals.debits - totals.credits) < 0.0001;
  return (
    <>
      <SearchFilter label="Trial balance accounts" value={query} onChange={setQuery} total={rows.length} visible={filteredRows.length} />
      {!balanced && <Alert severity="error" sx={{ mb: 2 }}>The trial balance is out of balance. Do not rely on these totals until the issue is resolved.</Alert>}
      <Paper className="accounting-table-panel" elevation={0}>
        <TableContainer>
          <Table size="small" aria-label="Trial balance report">
            <TableHead><TableRow><TableCell>Code</TableCell><TableCell>Account</TableCell><TableCell>Type</TableCell><TableCell align="right">Debits</TableCell><TableCell align="right">Credits</TableCell><TableCell align="right">Balance</TableCell></TableRow></TableHead>
            <TableBody>
              {rowsPage.visibleRows.map((row) => (
                <TableRow key={row.accountId}>
                  <TableCell className="account-code">{row.code}</TableCell><TableCell>{row.name}</TableCell><TableCell>{row.accountType}</TableCell>
                  <TableCell align="right">{money(row.debits, currencyCode)}</TableCell>
                  <TableCell align="right">{money(row.credits, currencyCode)}</TableCell>
                  <TableCell align="right">{money(Math.abs(row.balance), currencyCode)} {row.balance < 0 ? 'Cr' : 'Dr'}</TableCell>
                </TableRow>
              ))}
              {!filteredRows.length && <TableRow><TableCell colSpan={6}>No accounts match your search.</TableCell></TableRow>}
              <TableRow className="accounting-total-row">
                <TableCell colSpan={3}>Totals</TableCell>
                <TableCell align="right">{money(totals.debits, currencyCode)}</TableCell>
                <TableCell align="right">{money(totals.credits, currencyCode)}</TableCell>
                <TableCell align="right"><CheckCircleOutlined sx={{ color: balanced ? '#627a60' : '#ad4b37', fontSize: 17 }} /> {balanced ? 'Balanced' : 'Check'}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </TableContainer>
        {rowsPage.pagination}
      </Paper>
    </>
  );
}

function CashFlowTable({ report, currencyCode }: { report: CashFlowReport; currencyCode: string }) {
  const [query, setQuery] = useState('');
  const filteredMonths = report.months.filter((month) =>
    `${month.month} ${new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(new Date(`${month.month}-01T12:00:00`))} ${month.inflows} ${month.outflows} ${month.netChange}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const months = usePaginatedRows(filteredMonths, query);
  const summary = [
    { title: 'Opening cash', amount: report.openingCash },
    { title: 'Cash inflows', amount: report.cashInflows },
    { title: 'Cash outflows', amount: report.cashOutflows },
    { title: 'Net change', amount: report.netChange },
    { title: 'Closing cash', amount: report.closingCash },
  ];
  return (
    <Box className="cash-flow-report">
      <Box className="cash-flow-summary">
        {summary.map((item) => (
          <Paper key={item.title} elevation={0} className="cash-flow-summary-card">
            <Typography>{item.title}</Typography>
            <strong>{money(item.amount, currencyCode)}</strong>
          </Paper>
        ))}
      </Box>
      <Paper className="accounting-table-panel" elevation={0}>
        <SearchFilter label="Cash flow months" value={query} onChange={setQuery} total={report.months.length} visible={filteredMonths.length} />
        <TableContainer>
          <Table size="small" aria-label="Cash flow by month">
            <TableHead><TableRow><TableCell>Month</TableCell><TableCell align="right">Cash inflows</TableCell><TableCell align="right">Cash outflows</TableCell><TableCell align="right">Net change</TableCell></TableRow></TableHead>
            <TableBody>
              {months.visibleRows.map((month) => (
                <TableRow key={month.month}>
                  <TableCell>{new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(new Date(`${month.month}-01T12:00:00`))}</TableCell>
                  <TableCell align="right">{money(month.inflows, currencyCode)}</TableCell>
                  <TableCell align="right">{money(month.outflows, currencyCode)}</TableCell>
                  <TableCell align="right">{money(month.netChange, currencyCode)}</TableCell>
                </TableRow>
              ))}
              {!filteredMonths.length && <TableRow><TableCell colSpan={4}>No months match your search.</TableCell></TableRow>}
              <TableRow className="accounting-total-row">
                <TableCell>Total movement</TableCell>
                <TableCell align="right">{money(report.cashInflows, currencyCode)}</TableCell>
                <TableCell align="right">{money(report.cashOutflows, currencyCode)}</TableCell>
                <TableCell align="right">{money(report.netChange, currencyCode)}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </TableContainer>
        {months.pagination}
      </Paper>
      <Typography className="cash-flow-note" color="text.secondary">
        Cash movements are netted per journal across accounts marked as cash or bank, so transfers between those accounts do not inflate inflows or outflows.
      </Typography>
    </Box>
  );
}

function PeriodClosePanel({
  companyId,
  year,
  closing,
  closeDialogOpen,
  onOpenDialog,
  onCloseDialog,
  onClosingChange,
  onClosed,
  onError,
}: {
  companyId: string;
  year: FinancialYear;
  closing: boolean;
  closeDialogOpen: boolean;
  onOpenDialog: () => void;
  onCloseDialog: () => void;
  onClosingChange: (closing: boolean) => void;
  onClosed: (result: {
    closedFinancialYearName: string;
    activeFinancialYearId: string;
    activeFinancialYearName: string;
    activeStartsOn: string;
    activeEndsOn: string;
    retainedEarningsTransfer: number;
  }) => void;
  onError: (message: string) => void;
}) {
  async function closeYear() {
    onClosingChange(true);
    onError('');
    try {
      const response = await fetch(`/v1/companies/${companyId}/financial-year/close`, {
        method: 'POST',
        credentials: 'include',
      });
      const result = await readResponse(response, 'Could not close the financial year.');
      if (result === null) throw new Error('The server did not return the closed financial year.');
      onClosed(result as Parameters<typeof onClosed>[0]);
      onCloseDialog();
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : 'Could not close the financial year.');
    } finally {
      onClosingChange(false);
    }
  }

  const canClose = localDate() >= year.endsOn;
  return (
    <>
      <Paper className="period-close-panel" elevation={0}>
        <Box className="period-close-copy">
          <Typography className="accounting-kicker">ACTIVE PERIOD</Typography>
          <Typography component="h2">{year.name}</Typography>
          <Typography color="text.secondary">{year.startsOn} through {year.endsOn}</Typography>
          <Typography color="text.secondary">
            Closing posts a balanced year-end transfer of revenue and expenses to retained earnings, marks this financial year closed, and creates the next financial year. This action cannot be undone.
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<AssessmentOutlined />} disabled={!canClose || closing} onClick={onOpenDialog}>
          {closing ? 'Closing…' : canClose ? 'Close financial year' : 'Available after year end'}
        </Button>
      </Paper>
      <Dialog open={closeDialogOpen} onClose={closing ? undefined : onCloseDialog} fullWidth maxWidth="xs">
        <DialogTitle>Close {year.name}?</DialogTitle>
        <DialogContent className="accounting-dialog-content">
          <Typography color="text.secondary">
            The system will close income and expense accounts into retained earnings and open the next financial year. Confirm that all entries for this period are complete.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={onCloseDialog} disabled={closing}>Cancel</Button>
          <Button variant="contained" startIcon={<CheckCircleOutlined />} onClick={() => void closeYear()} disabled={closing}>
            {closing ? <CircularProgress size={18} /> : 'Close and roll forward'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

function ReverseJournalDialog({
  companyId,
  journal,
  onClose,
  onSaved,
}: {
  companyId: string;
  journal: Journal;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [reversalDate, setReversalDate] = useState(localDate());
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      const response = await fetch(`/v1/companies/${companyId}/journals/${journal.id}/reverse`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reversalDate, reason }),
      });
      await readResponse(response, 'Could not reverse this journal.');
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not reverse this journal.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onClose={saving ? undefined : onClose} fullWidth maxWidth="xs">
      <form onSubmit={submit}>
        <DialogTitle>Reverse {journal.reference}</DialogTitle>
        <DialogContent className="accounting-dialog-content">
          <Typography color="text.secondary">
            A new journal with the opposite debit and credit lines will be posted. The original entry remains in the audit trail.
          </Typography>
          <TextField required type="date" label="Reversal date" value={reversalDate} onChange={(event) => setReversalDate(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
          <TextField required fullWidth label="Reason" value={reason} onChange={(event) => setReason(event.target.value)} slotProps={{ htmlInput: { maxLength: 200 } }} />
          {error && <Alert severity="error">{error}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" variant="contained" startIcon={<UndoOutlined />} disabled={saving}>{saving ? 'Posting…' : 'Post reversal'}</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

function ProfitAndLossTable({ report, currencyCode }: { report: ProfitAndLossReport; currencyCode: string }) {
  const [query, setQuery] = useState('');
  const allRows = [
    ...report.revenue.map((row) => ({ section: 'Revenue', row })),
    ...report.expenses.map((row) => ({ section: 'Expenses', row })),
  ];
  const filteredRows = allRows.filter(({ section, row }) =>
    `${section} ${row.code} ${row.name} ${row.amount}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const rows = usePaginatedRows(filteredRows, query);
  return (
    <>
      <SearchFilter label="Profit and loss accounts" value={query} onChange={setQuery} total={allRows.length} visible={filteredRows.length} />
      <Paper className="accounting-table-panel" elevation={0}>
        <TableContainer>
          <Table size="small" aria-label="Profit and loss statement">
            <TableHead><TableRow><TableCell>Account</TableCell><TableCell align="right">Amount</TableCell></TableRow></TableHead>
            <TableBody>
              {rows.visibleRows.map(({ section, row }, index) => (
                <Fragment key={row.accountId}>
                  {(index === 0 || rows.visibleRows[index - 1].section !== section) && (
                    <TableRow className="accounting-total-row"><TableCell colSpan={2}>{section}</TableCell></TableRow>
                  )}
                  <TableRow><TableCell><span className="account-code">{row.code}</span> · {row.name}</TableCell><TableCell align="right">{money(row.amount, currencyCode)}</TableCell></TableRow>
                </Fragment>
              ))}
              {!filteredRows.length && <TableRow><TableCell colSpan={2}>No accounts match your search.</TableCell></TableRow>}
              <TableRow className="accounting-total-row"><TableCell>Total revenue</TableCell><TableCell align="right">{money(report.totalRevenue, currencyCode)}</TableCell></TableRow>
              <TableRow className="accounting-total-row"><TableCell>Total expenses</TableCell><TableCell align="right">{money(report.totalExpenses, currencyCode)}</TableCell></TableRow>
              <TableRow className="accounting-total-row"><TableCell>Net profit</TableCell><TableCell align="right">{money(report.netProfit, currencyCode)}</TableCell></TableRow>
            </TableBody>
          </Table>
        </TableContainer>
        {rows.pagination}
      </Paper>
    </>
  );
}

function BalanceSheetTable({ report, currencyCode }: { report: BalanceSheetReport; currencyCode: string }) {
  const [query, setQuery] = useState('');
  const allRows = [
    ...report.assets.map((row) => ({ section: 'Assets', row })),
    ...report.liabilities.map((row) => ({ section: 'Liabilities', row })),
    ...report.equity.map((row) => ({ section: 'Equity', row })),
  ];
  const filteredRows = allRows.filter(({ section, row }) =>
    `${section} ${row.code} ${row.name} ${row.amount}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const rows = usePaginatedRows(filteredRows, query);
  return (
    <>
      <SearchFilter label="Balance sheet accounts" value={query} onChange={setQuery} total={allRows.length} visible={filteredRows.length} />
      {!report.balanced && <Alert severity="error" sx={{ mb: 2 }}>The balance sheet is out of balance. Do not rely on these totals until the issue is resolved.</Alert>}
      <Paper className="accounting-table-panel" elevation={0}>
        <TableContainer>
          <Table size="small" aria-label="Balance sheet">
            <TableHead><TableRow><TableCell>Account</TableCell><TableCell align="right">Amount</TableCell></TableRow></TableHead>
            <TableBody>
              {rows.visibleRows.map(({ section, row }, index) => (
                <Fragment key={row.accountId}>
                  {(index === 0 || rows.visibleRows[index - 1].section !== section) && (
                    <TableRow className="accounting-total-row"><TableCell colSpan={2}>{section}</TableCell></TableRow>
                  )}
                  <TableRow><TableCell><span className="account-code">{row.code}</span> · {row.name}</TableCell><TableCell align="right">{money(row.amount, currencyCode)}</TableCell></TableRow>
                </Fragment>
              ))}
              {!filteredRows.length && <TableRow><TableCell colSpan={2}>No accounts match your search.</TableCell></TableRow>}
              <TableRow className="accounting-total-row"><TableCell>Total assets</TableCell><TableCell align="right">{money(report.totalAssets, currencyCode)}</TableCell></TableRow>
              <TableRow><TableCell>Accumulated earnings</TableCell><TableCell align="right">{money(report.accumulatedEarnings, currencyCode)}</TableCell></TableRow>
              <TableRow className="accounting-total-row"><TableCell>Total liabilities and equity</TableCell><TableCell align="right">{money(report.totalLiabilitiesAndEquity, currencyCode)}</TableCell></TableRow>
            </TableBody>
          </Table>
        </TableContainer>
        {rows.pagination}
      </Paper>
    </>
  );
}

function LedgerTable({ rows, currencyCode, normalBalance }: { rows: LedgerLine[]; currencyCode: string; normalBalance: string }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [query, setQuery] = useState('');
  const filteredRows = filterRowsByDateRangeAndQuery(rows, (row) => row.entryDate, from, to, query);
  const rowsPage = usePaginatedRows(filteredRows, `${from}:${to}:${query}`);
  return (
    <Paper className="accounting-table-panel" elevation={0}>
      <DateRangeFilter label="Account ledger" from={from} to={to}
        onFromChange={setFrom} onToChange={setTo} total={rows.length} visible={filteredRows.length}
        query={query} onQueryChange={setQuery} searchLabel="account ledger" />
      <TableContainer>
        <Table size="small" aria-label="Account ledger">
          <TableHead><TableRow><TableCell>Date</TableCell><TableCell>Reference</TableCell><TableCell>Description</TableCell><TableCell align="right">Debit</TableCell><TableCell align="right">Credit</TableCell><TableCell align="right">Running balance</TableCell></TableRow></TableHead>
          <TableBody>
            {rowsPage.visibleRows.map((row) => (
              <TableRow key={`${row.journalId}-${row.reference}`}>
                <TableCell>{row.entryDate}</TableCell><TableCell className="account-code">{row.reference}</TableCell>
                <TableCell>{row.lineDescription || row.description}</TableCell>
                <TableCell align="right">{row.openingBalance ? '—' : money(row.debit, currencyCode)}</TableCell><TableCell align="right">{row.openingBalance ? '—' : money(row.credit, currencyCode)}</TableCell>
                <TableCell align="right">{money(Math.abs(row.runningBalance), currencyCode)} {row.runningBalance < 0 ? (normalBalance === 'DEBIT' ? 'Cr' : 'Dr') : (normalBalance === 'DEBIT' ? 'Dr' : 'Cr')}</TableCell>
              </TableRow>
            ))}
            {!filteredRows.length && <TableRow><TableCell colSpan={6}>{rows.length ? 'No ledger entries match these filters.' : 'No posted activity for this account in the active financial year.'}</TableCell></TableRow>}
          </TableBody>
        </Table>
      </TableContainer>
      {rowsPage.pagination}
    </Paper>
  );
}

function AccountDialog({
  open,
  companyId,
  onClose,
  onSaved,
}: {
  open: boolean;
  companyId: string;
  onClose: () => void;
  onSaved: (account: Account) => void;
}) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [accountType, setAccountType] = useState('ASSET');
  const [cashBank, setCashBank] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      const response = await fetch(`/v1/companies/${companyId}/accounts`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, name, accountType, cashBank }),
      });
      const result = await readResponse(response, 'Could not add account.');
      if (typeof result !== 'object' || result === null) {
        throw new Error('The server did not return the new account.');
      }
      onSaved(result as Account);
      setCode('');
      setName('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not add account.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <form onSubmit={submit}>
        <DialogTitle>Add an account</DialogTitle>
        <DialogContent className="accounting-dialog-content">
          <Typography color="text.secondary">Create a new account for this company’s books.</Typography>
          <TextField autoFocus required fullWidth label="Account code" value={code} onChange={(event) => setCode(event.target.value)} />
          <TextField required fullWidth label="Account name" value={name} onChange={(event) => setName(event.target.value)} />
          <TextField select fullWidth label="Account type" value={accountType} onChange={(event) => setAccountType(event.target.value)}>
            {accountTypes.map((type) => <MenuItem key={type} value={type}>{type}</MenuItem>)}
          </TextField>
          <TextField select fullWidth label="Cash or bank account?" value={cashBank ? 'yes' : 'no'} onChange={(event) => setCashBank(event.target.value === 'yes')}>
            <MenuItem value="no">No</MenuItem><MenuItem value="yes">Yes</MenuItem>
          </TextField>
          {error && <Alert severity="error">{error}</Alert>}
        </DialogContent>
        <DialogActions><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="contained" startIcon={<AccountBalanceWalletOutlined />} disabled={saving}>{saving ? 'Saving…' : 'Add account'}</Button></DialogActions>
      </form>
    </Dialog>
  );
}

function JournalDialog({
  open,
  accounts,
  companyId,
  currencyCode,
  onClose,
  onSaved,
}: {
  open: boolean;
  accounts: Account[];
  companyId: string;
  currencyCode: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const defaultAccounts = useMemo(() => ({
    cash: accounts.find((account) => account.code === '1000')?.id ?? accounts[0]?.id ?? '',
    revenue: accounts.find((account) => account.code === '4000')?.id ?? accounts[1]?.id ?? '',
  }), [accounts]);
  const [reference, setReference] = useState('');
  const [entryDate, setEntryDate] = useState(localDate());
  const [description, setDescription] = useState('');
  const [lines, setLines] = useState<EntryDraftLine[]>([]);
  const [costCentres, setCostCentres] = useState<CostCentreOption[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const debitTotal = lines.reduce((sum, line) => sum + Number(line.debit || 0), 0);
  const creditTotal = lines.reduce((sum, line) => sum + Number(line.credit || 0), 0);
  const balanced = debitTotal > 0 && Math.abs(debitTotal - creditTotal) < 0.0001;

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    Promise.all([
      fetch(`/v1/companies/${companyId}/cost-centres`, { credentials: 'include', signal: controller.signal })
        .then((response) => readResponse(response, 'Could not load cost centres.') as Promise<CostCentreOption[]>),
      fetch(`/v1/companies/${companyId}/projects`, { credentials: 'include', signal: controller.signal })
        .then((response) => readResponse(response, 'Could not load projects.') as Promise<ProjectOption[]>),
    ])
      .then(([centreRows, projectRows]) => {
        setCostCentres(centreRows.filter((centre) => centre.active));
        setProjects(projectRows.filter((project) => project.status === 'ACTIVE'));
      })
      .catch((cause) => {
        if (cause instanceof Error && cause.name !== 'AbortError') setError(cause.message);
      });
    return () => controller.abort();
  }, [open, companyId]);

  useEffect(() => {
    if (open && !lines.length) {
      setLines([
        { accountId: defaultAccounts.cash, description: '', debit: '', credit: '', costCentreId: '', projectId: '' },
        { accountId: defaultAccounts.revenue, description: '', debit: '', credit: '', costCentreId: '', projectId: '' },
      ]);
    }
  }, [open, defaultAccounts, lines.length]);

  function updateLine(index: number, field: keyof EntryDraftLine, value: string) {
    setLines((current) => current.map((line, lineIndex) => lineIndex === index
      ? { ...line, [field]: value, ...(field === 'debit' && value ? { credit: '' } : {}), ...(field === 'credit' && value ? { debit: '' } : {}) }
      : line));
  }

  function close() {
    setLines([]);
    setReference('');
    setEntryDate(localDate());
    setDescription('');
    setError('');
    onClose();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (!balanced) {
      setError('Enter equal debit and credit totals before posting.');
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(`/v1/companies/${companyId}/journals`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reference,
          entryDate,
          description,
          lines: lines.map((line) => ({
            ...line,
            debit: Number(line.debit || 0),
            credit: Number(line.credit || 0),
          })),
        }),
      });
      await readResponse(response, 'Could not post this journal.');
      close();
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not post this journal.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onClose={close} fullWidth maxWidth="md">
      <form onSubmit={submit}>
        <DialogTitle>New journal entry</DialogTitle>
        <DialogContent className="accounting-dialog-content">
          <Typography color="text.secondary">Enter each side of the transaction. Debits must equal credits.</Typography>
          <Box className="journal-header-fields">
            <TextField required label="Reference" value={reference} onChange={(event) => setReference(event.target.value)} />
            <TextField required type="date" label="Entry date" value={entryDate} onChange={(event) => setEntryDate(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField required label="Description" value={description} onChange={(event) => setDescription(event.target.value)} />
          </Box>
          <Box className="journal-lines">
            <Box className="journal-line-head"><span>Account</span><span>Line details</span><span>Cost centre</span><span>Project</span><span>Debit</span><span>Credit</span></Box>
            {lines.map((line, index) => (
              <Box className="journal-line" key={index}>
                <TextField select required label="Account" value={line.accountId} onChange={(event) => updateLine(index, 'accountId', event.target.value)}>
                  {accounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>)}
                </TextField>
                <TextField label="Line details" value={line.description} onChange={(event) => updateLine(index, 'description', event.target.value)} />
                <TextField select label="Cost centre" value={line.costCentreId} onChange={(event) => updateLine(index, 'costCentreId', event.target.value)}>
                  <MenuItem value="">None</MenuItem>
                  {costCentres.map((centre) => <MenuItem key={centre.id} value={centre.id}>{centre.code} · {centre.name}</MenuItem>)}
                </TextField>
                <TextField select label="Project" value={line.projectId} onChange={(event) => updateLine(index, 'projectId', event.target.value)}>
                  <MenuItem value="">None</MenuItem>
                  {projects.map((project) => <MenuItem key={project.id} value={project.id}>{project.code} · {project.name}</MenuItem>)}
                </TextField>
                <TextField type="number" label="Debit" value={line.debit} onChange={(event) => updateLine(index, 'debit', event.target.value)} slotProps={{ htmlInput: { min: 0, step: '0.0001' } }} />
                <TextField type="number" label="Credit" value={line.credit} onChange={(event) => updateLine(index, 'credit', event.target.value)} slotProps={{ htmlInput: { min: 0, step: '0.0001' } }} />
              </Box>
            ))}
            <Button className="journal-add-line" startIcon={<Add />} onClick={() => setLines((current) => [...current, { accountId: accounts[0]?.id ?? '', description: '', debit: '', credit: '', costCentreId: '', projectId: '' }])}>Add line</Button>
          </Box>
          <Box className={`journal-balance${balanced ? ' balanced' : ''}`}>
            <span>Debits <strong>{money(debitTotal, currencyCode)}</strong></span>
            <span>Credits <strong>{money(creditTotal, currencyCode)}</strong></span>
            <span>{balanced ? 'Balanced' : 'Not balanced'}</span>
          </Box>
          {error && <Alert severity="error">{error}</Alert>}
        </DialogContent>
        <DialogActions><Button onClick={close}>Cancel</Button><Button type="submit" variant="contained" startIcon={<PostAdd />} disabled={saving || !balanced}>{saving ? 'Posting…' : 'Post journal'}</Button></DialogActions>
      </form>
    </Dialog>
  );
}
