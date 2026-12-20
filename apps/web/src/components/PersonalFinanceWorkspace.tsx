import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AccountBalanceOutlined,
  AccountBalanceWalletOutlined,
  AddCardOutlined,
  AssessmentOutlined,
  ArrowForward,
  CheckCircleOutlined,
  CloseOutlined,
  EventAvailableOutlined,
  EventRepeatOutlined,
  FileDownloadOutlined,
  FileUploadOutlined,
  NotificationsActiveOutlined,
  ReceiptLongOutlined,
  SavingsOutlined,
  TrendingDownOutlined,
  TrendingUpOutlined,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TablePagination,
  TableRow,
  Tab,
  Tabs,
  TextField,
  Select,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { ResponsiveTableContainer as TableContainer } from './ResponsiveTableContainer';
import { WorkspaceDialog as Dialog } from './WorkspaceDialog';
import { DateRangeFilter, filterRowsByDateRangeAndQuery } from './DateRangeFilter';
import { SearchFilter } from './SearchFilter';

type Overview = {
  currencyCode: string;
  assets: number;
  liabilities: number;
  netWorth: number;
  monthIncome: number;
  monthExpenses: number;
  accountCount: number;
};
type Account = { id: string; name: string; accountType: 'ASSET' | 'LIABILITY'; openingBalance: number; balance: number };
type Transaction = {
  id: string; accountId: string; accountName: string; transactionDate: string;
  direction: 'INCOME' | 'EXPENSE'; amount: number; category: string; description: string;
};
type Budget = { id: string; monthStart: string; category: string; limitAmount: number; spent: number; remaining: number };
type Goal = { id: string; name: string; targetAmount: number; savedAmount: number; dueDate: string | null };
type RecurringTransaction = {
  id: string; accountId: string; accountName: string; nextRunDate: string;
  direction: 'INCOME' | 'EXPENSE'; amount: number; category: string;
  description: string; intervalMonths: number; active: boolean;
};
type Reminder = { id: string; title: string; dueDate: string; completed: boolean };
type PersonalCard = {
  id: string; accountId: string; displayName: string; issuer: string; lastFour: string;
  creditLimit: number; outstandingBalance: number; availableCredit: number;
  statementDay: number; paymentDueDay: number;
};
type PersonalLoan = {
  id: string; accountId: string; name: string; lender: string; originalPrincipal: number;
  annualInterestRate: number; termMonths: number; monthlyPayment: number;
  outstandingPrincipal: number; interestPaid: number; nextPaymentDate: string | null;
  paymentsMade: number; closed: boolean;
};
type PersonalImportSummary = { importedCount: number; duplicateFile: boolean };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: 'include',
    headers: { ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...init?.headers },
  });
  const text = await response.text();
  let payload: unknown;
  if (text) {
    try { payload = JSON.parse(text); }
    catch { throw new Error(response.ok ? 'The server returned an unreadable response.' : `Request failed (HTTP ${response.status}).`); }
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
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function PersonalFinanceWorkspace({
  activeTab,
  onActiveTabChange,
}: {
  activeTab: number;
  onActiveTabChange: (tab: number) => void;
}) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [recurringTransactions, setRecurringTransactions] = useState<RecurringTransaction[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [cards, setCards] = useState<PersonalCard[]>([]);
  const [loans, setLoans] = useState<PersonalLoan[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [accountName, setAccountName] = useState('');
  const [accountType, setAccountType] = useState<'ASSET' | 'LIABILITY'>('ASSET');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [accountDialogOpen, setAccountDialogOpen] = useState(false);
  const [accountId, setAccountId] = useState('');
  const [date, setDate] = useState(localDate());
  const [direction, setDirection] = useState<'INCOME' | 'EXPENSE'>('EXPENSE');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [transactionDialogOpen, setTransactionDialogOpen] = useState(false);
  const [budgetMonth, setBudgetMonth] = useState(`${localDate().slice(0, 7)}-01`);
  const [budgetCategory, setBudgetCategory] = useState('');
  const [budgetLimit, setBudgetLimit] = useState('');
  const [budgetDialogOpen, setBudgetDialogOpen] = useState(false);
  const [cardDialogOpen, setCardDialogOpen] = useState(false);
  const [loanDialogOpen, setLoanDialogOpen] = useState(false);
  const [recurringDialogOpen, setRecurringDialogOpen] = useState(false);
  const [reminderDialogOpen, setReminderDialogOpen] = useState(false);
  const [goalName, setGoalName] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalDueDate, setGoalDueDate] = useState('');
  const [goalDialogOpen, setGoalDialogOpen] = useState(false);
  const [currencyCode, setCurrencyCode] = useState('USD');
  const [recurringDate, setRecurringDate] = useState(localDate());
  const [recurringDirection, setRecurringDirection] = useState<'INCOME' | 'EXPENSE'>('EXPENSE');
  const [recurringAmount, setRecurringAmount] = useState('');
  const [recurringCategory, setRecurringCategory] = useState('');
  const [recurringDescription, setRecurringDescription] = useState('');
  const [recurringInterval, setRecurringInterval] = useState('1');
  const [reminderTitle, setReminderTitle] = useState('');
  const [reminderDate, setReminderDate] = useState(localDate());
  const [cardName, setCardName] = useState('');
  const [cardIssuer, setCardIssuer] = useState('');
  const [cardLastFour, setCardLastFour] = useState('');
  const [cardLimit, setCardLimit] = useState('');
  const [cardStatementDay, setCardStatementDay] = useState('15');
  const [cardDueDay, setCardDueDay] = useState('28');
  const [loanName, setLoanName] = useState('');
  const [loanLender, setLoanLender] = useState('');
  const [loanPrincipal, setLoanPrincipal] = useState('');
  const [loanAnnualRate, setLoanAnnualRate] = useState('');
  const [loanTermMonths, setLoanTermMonths] = useState('36');
  const [loanFirstPaymentDate, setLoanFirstPaymentDate] = useState(localDate());
  const [loanProceedsAccountId, setLoanProceedsAccountId] = useState('');
  const [loanPaymentAccountId, setLoanPaymentAccountId] = useState('');
  const [transactionPage, setTransactionPage] = useState(0);
  const [budgetPage, setBudgetPage] = useState(0);
  const [transactionFrom, setTransactionFrom] = useState('');
  const [transactionTo, setTransactionTo] = useState('');
  const [transactionQuery, setTransactionQuery] = useState('');
  const [budgetFrom, setBudgetFrom] = useState('');
  const [budgetTo, setBudgetTo] = useState('');
  const [budgetQuery, setBudgetQuery] = useState('');
  const [accountsQuery, setAccountsQuery] = useState('');
  const [goalsQuery, setGoalsQuery] = useState('');
  const [scheduleQuery, setScheduleQuery] = useState('');
  const isCardLayout = useMediaQuery('(max-width: 766px)');
  const rowsPerPage = isCardLayout ? 5 : 10;
  useEffect(() => {
    setTransactionPage(0);
    setBudgetPage(0);
  }, [rowsPerPage]);
  const filteredTransactions = useMemo(
    () => filterRowsByDateRangeAndQuery(transactions, (transaction) => transaction.transactionDate, transactionFrom, transactionTo, transactionQuery),
    [transactions, transactionFrom, transactionTo, transactionQuery],
  );
  const filteredBudgets = useMemo(
    () => filterRowsByDateRangeAndQuery(budgets, (budget) => budget.monthStart, budgetFrom, budgetTo, budgetQuery),
    [budgets, budgetFrom, budgetTo, budgetQuery],
  );
  const normalizedAccountsQuery = accountsQuery.trim().toLowerCase();
  const filteredPersonalAccounts = accounts.filter((account) =>
    `${account.name} ${account.accountType} ${account.openingBalance} ${account.balance}`.toLowerCase().includes(normalizedAccountsQuery),
  );
  const filteredCards = cards.filter((card) =>
    `${card.displayName} ${card.issuer} ${card.lastFour} ${card.creditLimit} ${card.outstandingBalance} ${card.availableCredit} ${card.statementDay} ${card.paymentDueDay}`
      .toLowerCase().includes(normalizedAccountsQuery),
  );
  const filteredLoans = loans.filter((loan) =>
    `${loan.name} ${loan.lender} ${loan.originalPrincipal} ${loan.annualInterestRate} ${loan.termMonths} ${loan.monthlyPayment} ${loan.outstandingPrincipal} ${loan.interestPaid} ${loan.paymentsMade}`
      .toLowerCase().includes(normalizedAccountsQuery),
  );
  const filteredGoals = goals.filter((goal) =>
    `${goal.name} ${goal.dueDate ?? ''} ${goal.targetAmount} ${goal.savedAmount}`
      .toLowerCase().includes(goalsQuery.trim().toLowerCase()),
  );
  const filteredRecurringTransactions = recurringTransactions.filter((row) =>
    `${row.description} ${row.category} ${row.accountName} ${row.nextRunDate} ${row.direction} ${row.amount} ${row.intervalMonths}`
      .toLowerCase()
      .includes(scheduleQuery.trim().toLowerCase()),
  );
  const filteredReminders = reminders.filter((reminder) =>
    `${reminder.title} ${reminder.dueDate} ${reminder.completed ? 'completed' : 'open'}`
      .toLowerCase()
      .includes(scheduleQuery.trim().toLowerCase()),
  );

  const formatMoney = useMemo(() => new Intl.NumberFormat(undefined, {
    style: 'currency', currency: overview?.currencyCode ?? currencyCode,
  }), [overview?.currencyCode, currencyCode]);

  async function loadData() {
    const [summary, accountRows, transactionRows, budgetRows, goalRows, settings, recurringRows, reminderRows, cardRows, loanRows] = await Promise.all([
      request<Overview>('/v1/personal/overview'),
      request<Account[]>('/v1/personal/accounts'),
      request<Transaction[]>('/v1/personal/transactions'),
      request<Budget[]>('/v1/personal/budgets'),
      request<Goal[]>('/v1/personal/goals'),
      request<{ currencyCode: string }>('/v1/personal/settings'),
      request<RecurringTransaction[]>('/v1/personal/recurring-transactions'),
      request<Reminder[]>('/v1/personal/reminders'),
      request<PersonalCard[]>('/v1/personal/cards'),
      request<PersonalLoan[]>('/v1/personal/loans'),
    ]);
    setOverview(summary);
    setAccounts(accountRows);
    setTransactions(transactionRows);
    setBudgets(budgetRows);
    setGoals(goalRows);
    setRecurringTransactions(recurringRows);
    setReminders(reminderRows);
    setCards(cardRows);
    setLoans(loanRows);
    setCurrencyCode(settings.currencyCode);
    if (!accountId && accountRows.length) setAccountId(accountRows[0].id);
    const firstAsset = accountRows.find((account) => account.accountType === 'ASSET');
    if (firstAsset) {
      if (!loanProceedsAccountId) setLoanProceedsAccountId(firstAsset.id);
      if (!loanPaymentAccountId) setLoanPaymentAccountId(firstAsset.id);
    }
  }

  useEffect(() => {
    let active = true;
    loadData().catch((cause) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Could not load personal finances.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => { setTransactionPage(0); }, [transactionFrom, transactionTo]);
  useEffect(() => { setBudgetPage(0); }, [budgetFrom, budgetTo]);

  async function submit(action: () => Promise<unknown>, success: string): Promise<boolean> {
    setSaving(true);
    setError('');
    setNotice('');
    let saved = false;
    try {
      await action();
      saved = true;
      await loadData();
      setNotice(success);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'The change could not be saved.';
      setError(saved ? `Saved, but the latest data could not be refreshed: ${message}` : message);
    } finally {
      setSaving(false);
    }
    return saved;
  }

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const saved = await submit(() => request('/v1/personal/accounts', {
      method: 'POST',
      body: JSON.stringify({ name: accountName.trim(), accountType, openingBalance: Number(openingBalance) }),
    }), 'Personal account added.');
    if (!saved) return;
    setAccountName('');
    setOpeningBalance('0');
    setAccountDialogOpen(false);
  }

  async function createTransaction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const saved = await submit(() => request('/v1/personal/transactions', {
      method: 'POST',
      body: JSON.stringify({
        accountId, transactionDate: date, direction, amount: Number(amount),
        category: category.trim(), description: description.trim(),
      }),
    }), 'Transaction recorded.');
    if (!saved) return;
    setAmount('');
    setCategory('');
    setDescription('');
    setTransactionDialogOpen(false);
  }

  async function createBudget(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const saved = await submit(() => request('/v1/personal/budgets', {
      method: 'POST',
      body: JSON.stringify({ monthStart: budgetMonth, category: budgetCategory.trim(), limitAmount: Number(budgetLimit) }),
    }), 'Monthly category budget saved.');
    if (!saved) return;
    setBudgetCategory('');
    setBudgetLimit('');
    setBudgetDialogOpen(false);
  }

  async function createGoal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const saved = await submit(() => request('/v1/personal/goals', {
      method: 'POST',
      body: JSON.stringify({
        name: goalName.trim(), targetAmount: Number(goalTarget), savedAmount: 0,
        dueDate: goalDueDate || null,
      }),
    }), 'Savings goal created.');
    if (!saved) return;
    setGoalName('');
    setGoalTarget('');
    setGoalDueDate('');
    setGoalDialogOpen(false);
  }

  async function createRecurringTransaction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const saved = await submit(() => request('/v1/personal/recurring-transactions', {
      method: 'POST',
      body: JSON.stringify({
        accountId, startDate: recurringDate, direction: recurringDirection,
        amount: Number(recurringAmount), category: recurringCategory.trim(),
        description: recurringDescription.trim(), intervalMonths: Number(recurringInterval),
      }),
    }), 'Recurring transaction scheduled.');
    if (!saved) return;
    setRecurringAmount('');
    setRecurringCategory('');
    setRecurringDescription('');
    setRecurringDialogOpen(false);
  }

  async function createReminder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const saved = await submit(() => request('/v1/personal/reminders', {
      method: 'POST',
      body: JSON.stringify({ title: reminderTitle.trim(), dueDate: reminderDate }),
    }), 'Reminder created.');
    if (!saved) return;
    setReminderTitle('');
    setReminderDialogOpen(false);
  }

  async function createCard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const saved = await submit(() => request('/v1/personal/cards', {
      method: 'POST',
      body: JSON.stringify({
        displayName: cardName.trim(), issuer: cardIssuer.trim(), lastFour: cardLastFour,
        creditLimit: Number(cardLimit), statementDay: Number(cardStatementDay),
        paymentDueDay: Number(cardDueDay),
      }),
    }), 'Credit card added. Record card charges as expenses and repayments as income on its liability account.');
    if (!saved) return;
    setCardName('');
    setCardIssuer('');
    setCardLastFour('');
    setCardLimit('');
    setCardDialogOpen(false);
  }

  async function createLoan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const saved = await submit(() => request('/v1/personal/loans', {
      method: 'POST',
      body: JSON.stringify({
        name: loanName.trim(), lender: loanLender.trim(), principal: Number(loanPrincipal),
        annualInterestRate: Number(loanAnnualRate), termMonths: Number(loanTermMonths),
        firstPaymentDate: loanFirstPaymentDate, proceedsAccountId: loanProceedsAccountId,
      }),
    }), 'Loan added with a monthly EMI schedule. Record each due EMI manually.');
    if (!saved) return;
    setLoanName('');
    setLoanLender('');
    setLoanPrincipal('');
    setLoanAnnualRate('');
    setLoanDialogOpen(false);
  }

  function recordLoanPayment(loan: PersonalLoan) {
    void submit(() => request(`/v1/personal/loans/${loan.id}/payments`, {
      method: 'POST',
      body: JSON.stringify({ paymentAccountId: loanPaymentAccountId }),
    }), 'EMI recorded; principal and interest were applied to your personal accounts.');
  }

  async function addGoalSavings(goal: Goal) {
    const increment = Number(window.prompt(`How much would you like to add to “${goal.name}”?`, '50'));
    if (!Number.isFinite(increment) || increment <= 0) return;
    await submit(() => request(`/v1/personal/goals/${goal.id}`, {
      method: 'PUT',
      body: JSON.stringify({ savedAmount: goal.savedAmount + increment }),
    }), 'Savings goal progress updated.');
  }

  async function importTransactionsCsv(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv') || file.size > 2_000_000) {
      setError('Choose a CSV file smaller than 2 MB.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await request<PersonalImportSummary>('/v1/personal/transactions/imports', {
        method: 'POST',
        headers: { 'Content-Type': 'text/csv' },
        body: await file.text(),
      });
      await loadData();
      setNotice(result.duplicateFile
        ? 'This CSV was already imported; no duplicate transactions were created.'
        : `${result.importedCount} personal transaction(s) imported.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The CSV import could not be completed.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <Box className="accounting-loading"><CircularProgress size={26} /></Box>;

  return (
    <Box className="personal-finance-workspace">
      <Box className="accounting-page-heading">
        <Box>
          <Typography className="accounting-kicker">PRIVATE PERSONAL WORKSPACE</Typography>
          <Typography component="h1" variant="h4">Personal finances</Typography>
          <Typography color="text.secondary">Your personal accounts and budgets are separate from company books.</Typography>
        </Box>
      </Box>
      {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" onClose={() => setNotice('')}>{notice}</Alert>}
      <Box className="workspace-module-toolbar personal-finance-module-toolbar">
        <Box className="workspace-module-tabs">
          <Tabs value={activeTab} onChange={(_, value: number) => onActiveTabChange(value)} variant="scrollable" scrollButtons="auto" aria-label="Personal finance sections" className="personal-finance-tabs">
            <Tab icon={<AccountBalanceWalletOutlined />} iconPosition="start" label="Dashboard" />
            <Tab icon={<AccountBalanceOutlined />} iconPosition="start" label="Accounts & loans" />
            <Tab icon={<ReceiptLongOutlined />} iconPosition="start" label="Transactions" />
            <Tab icon={<SavingsOutlined />} iconPosition="start" label="Budgets & goals" />
            <Tab icon={<EventRepeatOutlined />} iconPosition="start" label="Schedules & reminders" />
          </Tabs>
        </Box>
        <Box className="personal-currency-control">
          <Typography variant="caption">Currency</Typography>
          <FormControl size="small" className="personal-currency-select">
            <Select
              value={currencyCode}
              onChange={(event) => {
                const next = event.target.value;
                void submit(() => request('/v1/personal/settings', {
                  method: 'PUT', body: JSON.stringify({ currencyCode: next }),
                }), 'Personal currency updated.');
              }}
            >
              {['USD', 'INR', 'EUR', 'GBP', 'CAD', 'AUD'].map((code) => <MenuItem key={code} value={code}>{code}</MenuItem>)}
            </Select>
          </FormControl>
        </Box>
      </Box>
      <Box className="personal-finance-tab-content">
        {activeTab === 0 && (
          <>
            <Box className="overview-metrics personal-metrics">
              <Metric title="Net worth" value={formatMoney.format(overview?.netWorth ?? 0)} icon={<AccountBalanceWalletOutlined />} />
              <Metric title="Assets" value={formatMoney.format(overview?.assets ?? 0)} icon={<TrendingUpOutlined />} />
              <Metric title="Liabilities" value={formatMoney.format(overview?.liabilities ?? 0)} icon={<TrendingDownOutlined />} />
              <Metric title="This month" value={`${formatMoney.format(overview?.monthIncome ?? 0)} in · ${formatMoney.format(overview?.monthExpenses ?? 0)} out`} icon={<SavingsOutlined />} />
            </Box>
            <Box className="personal-finance-grid">
              <Paper className="personal-finance-panel" elevation={0}>
                <Typography variant="subtitle1">Account balances</Typography>
                <Stack className="personal-account-list">
                  {accounts.slice(0, 5).map((account) => (
                    <Box className="personal-account-row" key={account.id}>
                      <Box><strong>{account.name}</strong><span>{account.accountType === 'ASSET' ? 'Asset' : 'Liability'}</span></Box>
                      <strong>{formatMoney.format(account.balance)}</strong>
                    </Box>
                  ))}
                  {!accounts.length && <Typography color="text.secondary">Add an account to begin tracking balances.</Typography>}
                </Stack>
                {accounts.length > 5 && <Button size="small" startIcon={<ArrowForward />} onClick={() => onActiveTabChange(1)}>View all accounts</Button>}
              </Paper>
              <Paper className="personal-finance-panel" elevation={0}>
                <Typography variant="subtitle1">Recent transactions</Typography>
                <Stack className="personal-account-list">
                  {transactions.slice(0, 5).map((transaction) => (
                    <Box className="personal-account-row" key={transaction.id}>
                      <Box><strong>{transaction.description}</strong><span>{transaction.transactionDate} · {transaction.category}</span></Box>
                      <strong className={transaction.direction === 'INCOME' ? 'personal-income' : 'personal-expense'}>
                        {transaction.direction === 'INCOME' ? '+' : '−'}{formatMoney.format(transaction.amount)}
                      </strong>
                    </Box>
                  ))}
                  {!transactions.length && <Typography color="text.secondary">Your recorded transactions will appear here.</Typography>}
                </Stack>
                {transactions.length > 5 && <Button size="small" startIcon={<ArrowForward />} onClick={() => onActiveTabChange(2)}>View all transactions</Button>}
              </Paper>
            </Box>
          </>
        )}

        {activeTab === 1 && (
          <>
            <SearchFilter
              label="Accounts, cards, and loans"
              value={accountsQuery}
              onChange={setAccountsQuery}
              total={accounts.length + cards.length + loans.length}
              visible={filteredPersonalAccounts.length + filteredCards.length + filteredLoans.length}
            />
            <Box className="personal-finance-grid">
              <Paper className="personal-finance-panel" elevation={0}>
                <Box className="personal-panel-heading">
                  <Typography variant="subtitle1">Accounts</Typography>
                  <Button variant="contained" size="small" startIcon={<AccountBalanceWalletOutlined />} onClick={() => setAccountDialogOpen(true)}>Add account</Button>
                </Box>
                <Stack className="personal-account-list">
                  {filteredPersonalAccounts.map((account) => (
                    <Box className="personal-account-row" key={account.id}>
                      <Box><strong>{account.name}</strong><span>{account.accountType === 'ASSET' ? 'Asset' : 'Liability'}</span></Box>
                      <strong>{formatMoney.format(account.balance)}</strong>
                    </Box>
                  ))}
                  {!filteredPersonalAccounts.length && <Typography color="text.secondary">{accounts.length ? 'No accounts match your search.' : 'Add an account to begin tracking balances.'}</Typography>}
                </Stack>
              </Paper>
              <Paper className="personal-finance-panel" elevation={0}>
                <Box className="personal-panel-heading">
                  <Typography variant="subtitle1">Credit cards</Typography>
                  <Button variant="contained" size="small" startIcon={<AddCardOutlined />} onClick={() => setCardDialogOpen(true)}>Add card</Button>
                </Box>
                <Stack className="personal-account-list">
                  {filteredCards.map((card) => (
                    <Box className="personal-account-row" key={card.id}>
                      <Box><strong>{card.displayName} ···· {card.lastFour}</strong>
                        <span>{card.issuer} · due day {card.paymentDueDay} · statement day {card.statementDay}</span>
                        <span>{formatMoney.format(card.outstandingBalance)} outstanding · {formatMoney.format(card.availableCredit)} available</span>
                      </Box>
                    </Box>
                  ))}
                  {!filteredCards.length && <Typography color="text.secondary">{cards.length ? 'No cards match your search.' : 'Add a card using only its last four digits; never enter a full card number.'}</Typography>}
                </Stack>
              </Paper>
            </Box>
            <Paper className="personal-finance-panel" elevation={0}>
              <Box className="personal-panel-heading">
                <Typography variant="subtitle1">Loans and EMI schedule</Typography>
                <Button variant="contained" size="small" startIcon={<AccountBalanceOutlined />} onClick={() => setLoanDialogOpen(true)}>Add loan</Button>
              </Box>
              <Typography color="text.secondary" variant="body2">
                EMIs use a reducing-balance monthly rate. Recording a due payment debits the selected asset account and reduces loan principal; payments are never posted automatically.
              </Typography>
              {loans.length > 0 && <Box sx={{ mt: 2, maxWidth: 320 }}>
                <TextField select label="Pay EMI from" value={loanPaymentAccountId} onChange={(event) => setLoanPaymentAccountId(event.target.value)} size="small" fullWidth>
                  {accounts.filter((account) => account.accountType === 'ASSET').map((account) => <MenuItem key={account.id} value={account.id}>{account.name}</MenuItem>)}
                </TextField>
              </Box>}
              <Stack className="personal-account-list">
                {filteredLoans.map((loan) => (
                  <Box className="personal-account-row" key={loan.id}>
                    <Box><strong>{loan.name} · {loan.lender}</strong>
                      <span>{formatMoney.format(loan.outstandingPrincipal)} principal remaining · {loan.annualInterestRate}% APR</span>
                      <span>{loan.closed ? 'Paid off' : `EMI ${formatMoney.format(loan.monthlyPayment)} · due ${loan.nextPaymentDate} · ${loan.paymentsMade} paid`}</span>
                      {loan.interestPaid > 0 && <span>{formatMoney.format(loan.interestPaid)} interest paid to date</span>}
                    </Box>
                    {!loan.closed && <Button size="small" startIcon={<EventAvailableOutlined />} disabled={saving || !loanPaymentAccountId || !loan.nextPaymentDate || loan.nextPaymentDate > localDate()} onClick={() => recordLoanPayment(loan)}>Record due EMI</Button>}
                  </Box>
                ))}
                {!filteredLoans.length && <Typography color="text.secondary">{loans.length ? 'No loans match your search.' : 'Track a personal loan and record its EMIs when due.'}</Typography>}
              </Stack>
            </Paper>
          </>
        )}

        {activeTab === 2 && (
          <>
            <Paper className="personal-finance-panel" elevation={0}>
              <Box className="personal-panel-heading">
                <Typography variant="subtitle1">Transactions</Typography>
                <Stack direction="row" className="personal-heading-actions">
                  <Button variant="contained" size="small" startIcon={<ReceiptLongOutlined />} onClick={() => setTransactionDialogOpen(true)} disabled={!accounts.length}>
                    Record income or expense
                  </Button>
                  <Button component="a" href="/v1/personal/transactions/export" variant="outlined" size="small" startIcon={<FileDownloadOutlined />}>Export CSV</Button>
                  <Button component="label" variant="contained" size="small" startIcon={<FileUploadOutlined />} disabled={saving}>
                    Import CSV
                    <input hidden type="file" accept=".csv,text/csv" onChange={(event) => void importTransactionsCsv(event)} />
                  </Button>
                </Stack>
              </Box>
              <DateRangeFilter
                label="Personal transactions"
                from={transactionFrom}
                to={transactionTo}
                onFromChange={(value) => { setTransactionFrom(value); setTransactionPage(0); }}
                onToChange={(value) => { setTransactionTo(value); setTransactionPage(0); }}
                total={transactions.length}
                visible={filteredTransactions.length}
                query={transactionQuery}
                onQueryChange={(value) => { setTransactionQuery(value); setTransactionPage(0); }}
                searchLabel="transactions"
              />
              <Typography className="personal-import-note" variant="caption" color="text.secondary">
                CSV imports require account_id, transaction_date, direction, amount, category, and description columns. Re-importing the same file will not create duplicates.
              </Typography>
              <TableContainer><Table size="small" aria-label="Personal transactions">
                <TableHead><TableRow><TableCell>Date</TableCell><TableCell>Description</TableCell><TableCell>Category</TableCell><TableCell>Account</TableCell><TableCell>Type</TableCell><TableCell align="right">Amount</TableCell></TableRow></TableHead>
                <TableBody>{filteredTransactions.slice(transactionPage * rowsPerPage, (transactionPage + 1) * rowsPerPage).map((transaction) => (
                  <TableRow key={transaction.id}>
                    <TableCell>{transaction.transactionDate}</TableCell><TableCell>{transaction.description}</TableCell>
                    <TableCell>{transaction.category}</TableCell><TableCell>{transaction.accountName}</TableCell>
                    <TableCell>{transaction.direction.toLowerCase()}</TableCell>
                    <TableCell align="right">{formatMoney.format(transaction.amount)}</TableCell>
                  </TableRow>
                ))}
                {!filteredTransactions.length && <TableRow><TableCell colSpan={6}>{transactions.length ? 'No transactions match these filters.' : 'No transactions yet.'}</TableCell></TableRow>}</TableBody>
              </Table></TableContainer>
              <ListPagination count={filteredTransactions.length} page={transactionPage} onPageChange={setTransactionPage} rowsPerPage={rowsPerPage} />
            </Paper>
          </>
        )}

        {activeTab === 3 && (
          <Box className="personal-finance-grid">
            <Paper className="personal-finance-panel" elevation={0}>
              <Box className="personal-panel-heading">
                <Typography variant="subtitle1">Monthly budgets</Typography>
              </Box>
              <DateRangeFilter
                label="Monthly budgets"
                from={budgetFrom}
                to={budgetTo}
                onFromChange={(value) => { setBudgetFrom(value); setBudgetPage(0); }}
                onToChange={(value) => { setBudgetTo(value); setBudgetPage(0); }}
                total={budgets.length}
                visible={filteredBudgets.length}
                query={budgetQuery}
                onQueryChange={(value) => { setBudgetQuery(value); setBudgetPage(0); }}
                searchLabel="monthly budgets"
                actions={<Button size="small" variant="contained" startIcon={<AssessmentOutlined />} onClick={() => setBudgetDialogOpen(true)}>Add budget</Button>}
              />
              <TableContainer><Table size="small" aria-label="Monthly budgets">
                <TableHead><TableRow><TableCell>Month</TableCell><TableCell>Category</TableCell><TableCell align="right">Limit</TableCell><TableCell align="right">Spent</TableCell><TableCell align="right">Remaining</TableCell></TableRow></TableHead>
                <TableBody>{filteredBudgets.slice(budgetPage * rowsPerPage, (budgetPage + 1) * rowsPerPage).map((budget) => (
                  <TableRow key={budget.id}>
                    <TableCell>{budget.monthStart.slice(0, 7)}</TableCell><TableCell>{budget.category}</TableCell>
                    <TableCell align="right">{formatMoney.format(budget.limitAmount)}</TableCell>
                    <TableCell align="right">{formatMoney.format(budget.spent)}</TableCell>
                    <TableCell align="right">{formatMoney.format(budget.remaining)}</TableCell>
                  </TableRow>
                ))}
                  {!filteredBudgets.length && <TableRow><TableCell colSpan={5}>{budgets.length ? 'No budgets match these filters.' : 'No monthly budgets yet.'}</TableCell></TableRow>}
                </TableBody>
              </Table></TableContainer>
              <ListPagination count={filteredBudgets.length} page={budgetPage} onPageChange={setBudgetPage} rowsPerPage={rowsPerPage} />
            </Paper>
            <Paper className="personal-finance-panel" elevation={0}>
              <Box className="personal-panel-heading">
                <Typography variant="subtitle1">Savings goals</Typography>
              </Box>
              <SearchFilter
                label="Savings goals"
                value={goalsQuery}
                onChange={setGoalsQuery}
                total={goals.length}
                visible={filteredGoals.length}
                actions={<Button variant="contained" startIcon={<SavingsOutlined />} onClick={() => setGoalDialogOpen(true)}>Create goal</Button>}
              />
              <Stack className="personal-account-list">
                {filteredGoals.map((goal) => (
                  <Box className="personal-goal-row" key={goal.id}>
                    <Box><strong>{goal.name}</strong><span>{formatMoney.format(goal.savedAmount)} of {formatMoney.format(goal.targetAmount)}{goal.dueDate ? ` · ${goal.dueDate}` : ''}</span></Box>
                    <Button size="small" startIcon={<SavingsOutlined />} onClick={() => void addGoalSavings(goal)}>Add savings</Button>
                  </Box>
                ))}
                {!filteredGoals.length && <Typography color="text.secondary">{goals.length ? 'No savings goals match your search.' : 'Create a savings goal to start tracking progress.'}</Typography>}
              </Stack>
            </Paper>
          </Box>
        )}

        {activeTab === 4 && (
          <Box className="personal-finance-grid">
            <Paper className="personal-finance-panel" elevation={0}>
              <Box className="personal-panel-heading">
                <Typography variant="subtitle1">Recurring transactions</Typography>
                <Button variant="contained" size="small" startIcon={<EventRepeatOutlined />} onClick={() => setRecurringDialogOpen(true)} disabled={!accounts.length}>Add schedule</Button>
              </Box>
              <SearchFilter
                label="Recurring transactions"
                value={scheduleQuery}
                onChange={setScheduleQuery}
                total={recurringTransactions.length}
                visible={filteredRecurringTransactions.length}
              />
              <Stack className="personal-account-list">
                {filteredRecurringTransactions.map((row) => (
                  <Box className="personal-account-row" key={row.id}>
                    <Box><strong>{row.description}</strong><span>{row.nextRunDate} · every {row.intervalMonths} month(s) · {row.accountName}</span></Box>
                    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                      <strong>{formatMoney.format(row.amount)}</strong>
                      <Button size="small" startIcon={<EventAvailableOutlined />} disabled={saving || !row.active || row.nextRunDate > localDate()} onClick={() => {
                        void submit(() => request(`/v1/personal/recurring-transactions/${row.id}/record`, { method: 'POST' }), 'Due transaction recorded.');
                      }}>Record due</Button>
                    </Stack>
                  </Box>
                ))}
                {!filteredRecurringTransactions.length && <Typography color="text.secondary">{recurringTransactions.length ? 'No recurring transactions match your search.' : 'Set up recurring income or expenses to track due dates.'}</Typography>}
              </Stack>
            </Paper>
            <Paper className="personal-finance-panel" elevation={0}>
              <Box className="personal-panel-heading">
                <Typography variant="subtitle1">Reminders</Typography>
                <Button variant="contained" size="small" startIcon={<NotificationsActiveOutlined />} onClick={() => setReminderDialogOpen(true)}>Add reminder</Button>
              </Box>
              <SearchFilter
                label="Reminders"
                value={scheduleQuery}
                onChange={setScheduleQuery}
                total={reminders.length}
                visible={filteredReminders.length}
              />
              <Stack className="personal-account-list">
                {filteredReminders.map((reminder) => (
                  <Box className="personal-account-row" key={reminder.id}>
                    <Box><strong>{reminder.title}</strong><span>{reminder.dueDate}{reminder.dueDate < localDate() && !reminder.completed ? ' · overdue' : ''}</span></Box>
                    {!reminder.completed && <Button size="small" startIcon={<CheckCircleOutlined />} disabled={saving} onClick={() => {
                      void submit(() => request(`/v1/personal/reminders/${reminder.id}/complete`, { method: 'PUT' }), 'Reminder completed.');
                    }}>Complete</Button>}
                    {reminder.completed && <Typography color="text.secondary" variant="body2">Done</Typography>}
                  </Box>
                ))}
                {!filteredReminders.length && <Typography color="text.secondary">{reminders.length ? 'No reminders match your search.' : 'Add reminders for upcoming personal finance tasks.'}</Typography>}
              </Stack>
            </Paper>
          </Box>
        )}
      </Box>
      <Dialog open={accountDialogOpen} onClose={() => { if (!saving) setAccountDialogOpen(false); }} fullWidth maxWidth="xs" aria-labelledby="personal-account-dialog-title">
        <Box component="form" onSubmit={createAccount}>
          <DialogTitle id="personal-account-dialog-title">Add a personal account</DialogTitle>
          <DialogContent className="personal-dialog-form">
            {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
            <TextField label="Account name" value={accountName} onChange={(event) => setAccountName(event.target.value)} required fullWidth size="small" />
            <TextField select label="Type" value={accountType} onChange={(event) => setAccountType(event.target.value as 'ASSET' | 'LIABILITY')} fullWidth size="small">
              <MenuItem value="ASSET">Asset</MenuItem><MenuItem value="LIABILITY">Liability</MenuItem>
            </TextField>
            <TextField label="Opening balance" type="number" value={openingBalance} onChange={(event) => setOpeningBalance(event.target.value)} slotProps={{ htmlInput: { min: 0, step: '0.01' } }} required fullWidth size="small" />
          </DialogContent>
          <DialogActions>
            <Button startIcon={<CloseOutlined />} onClick={() => setAccountDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving} startIcon={<AccountBalanceWalletOutlined />}>{saving ? 'Saving…' : 'Add account'}</Button>
          </DialogActions>
        </Box>
      </Dialog>
      <Dialog open={cardDialogOpen} onClose={() => { if (!saving) setCardDialogOpen(false); }} fullWidth maxWidth="sm" aria-labelledby="personal-card-dialog-title">
        <Box component="form" onSubmit={createCard}>
          <DialogTitle id="personal-card-dialog-title">Add a credit card</DialogTitle>
          <DialogContent className="personal-dialog-form">
            {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
            <Box className="personal-dialog-grid">
              <TextField label="Card name" value={cardName} onChange={(event) => setCardName(event.target.value)} required size="small" />
              <TextField label="Issuer" value={cardIssuer} onChange={(event) => setCardIssuer(event.target.value)} required size="small" />
              <TextField label="Last four digits" value={cardLastFour} onChange={(event) => setCardLastFour(event.target.value.replace(/\D/g, '').slice(0, 4))} required size="small" slotProps={{ htmlInput: { inputMode: 'numeric', maxLength: 4, pattern: '\\d{4}' } }} />
              <TextField label="Credit limit" type="number" value={cardLimit} onChange={(event) => setCardLimit(event.target.value)} required size="small" slotProps={{ htmlInput: { min: '0.01', step: '0.01' } }} />
              <TextField label="Statement day (1–28)" type="number" value={cardStatementDay} onChange={(event) => setCardStatementDay(event.target.value)} required size="small" slotProps={{ htmlInput: { min: 1, max: 28 } }} />
              <TextField label="Payment due day (1–28)" type="number" value={cardDueDay} onChange={(event) => setCardDueDay(event.target.value)} required size="small" slotProps={{ htmlInput: { min: 1, max: 28 } }} />
            </Box>
          </DialogContent>
          <DialogActions>
            <Button startIcon={<CloseOutlined />} onClick={() => setCardDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving} startIcon={<AddCardOutlined />}>{saving ? 'Saving…' : 'Add credit card'}</Button>
          </DialogActions>
        </Box>
      </Dialog>
      <Dialog open={loanDialogOpen} onClose={() => { if (!saving) setLoanDialogOpen(false); }} fullWidth maxWidth="sm" aria-labelledby="personal-loan-dialog-title">
        <Box component="form" onSubmit={createLoan}>
          <DialogTitle id="personal-loan-dialog-title">Add a personal loan</DialogTitle>
          <DialogContent className="personal-dialog-form">
            {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
            <Box className="personal-dialog-grid">
              <TextField label="Loan name" value={loanName} onChange={(event) => setLoanName(event.target.value)} required size="small" />
              <TextField label="Lender" value={loanLender} onChange={(event) => setLoanLender(event.target.value)} required size="small" />
              <TextField label="Principal" type="number" value={loanPrincipal} onChange={(event) => setLoanPrincipal(event.target.value)} required size="small" slotProps={{ htmlInput: { min: '0.01', step: '0.01' } }} />
              <TextField label="Annual interest rate (%)" type="number" value={loanAnnualRate} onChange={(event) => setLoanAnnualRate(event.target.value)} required size="small" slotProps={{ htmlInput: { min: 0, max: 100, step: '0.01' } }} />
              <TextField label="Term (months)" type="number" value={loanTermMonths} onChange={(event) => setLoanTermMonths(event.target.value)} required size="small" slotProps={{ htmlInput: { min: 1, max: 600, step: 1 } }} />
              <TextField label="First EMI due" type="date" value={loanFirstPaymentDate} onChange={(event) => setLoanFirstPaymentDate(event.target.value)} required size="small" slotProps={{ inputLabel: { shrink: true } }} />
              <TextField select label="Deposit proceeds into" value={loanProceedsAccountId} onChange={(event) => setLoanProceedsAccountId(event.target.value)} required size="small">
                {accounts.filter((account) => account.accountType === 'ASSET').map((account) => <MenuItem key={account.id} value={account.id}>{account.name}</MenuItem>)}
              </TextField>
            </Box>
          </DialogContent>
          <DialogActions>
            <Button startIcon={<CloseOutlined />} onClick={() => setLoanDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving || !accounts.some((account) => account.accountType === 'ASSET')} startIcon={<AccountBalanceOutlined />}>{saving ? 'Saving…' : 'Add loan'}</Button>
          </DialogActions>
        </Box>
      </Dialog>
      <Dialog open={transactionDialogOpen} onClose={() => { if (!saving) setTransactionDialogOpen(false); }} fullWidth maxWidth="sm" aria-labelledby="personal-transaction-dialog-title">
        <Box component="form" onSubmit={createTransaction}>
          <DialogTitle id="personal-transaction-dialog-title">Record income or expense</DialogTitle>
          <DialogContent className="personal-dialog-form">
            {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
            <Box className="personal-dialog-grid">
              <TextField select label="Account" value={accountId} onChange={(event) => setAccountId(event.target.value)} required size="small">
                {accounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.name}</MenuItem>)}
              </TextField>
              <TextField select label="Type" value={direction} onChange={(event) => setDirection(event.target.value as 'INCOME' | 'EXPENSE')} size="small">
                <MenuItem value="EXPENSE">Expense</MenuItem><MenuItem value="INCOME">Income</MenuItem>
              </TextField>
              <TextField label="Date" type="date" value={date} onChange={(event) => setDate(event.target.value)} required size="small" slotProps={{ inputLabel: { shrink: true } }} />
              <TextField label="Amount" type="number" value={amount} onChange={(event) => setAmount(event.target.value)} required size="small" slotProps={{ htmlInput: { min: '0.01', step: '0.01' } }} />
              <TextField label="Category" value={category} onChange={(event) => setCategory(event.target.value)} required size="small" />
              <TextField label="Description" value={description} onChange={(event) => setDescription(event.target.value)} required size="small" />
            </Box>
          </DialogContent>
          <DialogActions>
            <Button startIcon={<CloseOutlined />} onClick={() => setTransactionDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving || !accounts.length} startIcon={<ReceiptLongOutlined />}>{saving ? 'Saving…' : 'Record transaction'}</Button>
          </DialogActions>
        </Box>
      </Dialog>
      <Dialog open={recurringDialogOpen} onClose={() => { if (!saving) setRecurringDialogOpen(false); }} fullWidth maxWidth="sm" aria-labelledby="personal-recurring-dialog-title">
        <Box component="form" onSubmit={createRecurringTransaction}>
          <DialogTitle id="personal-recurring-dialog-title">Schedule a recurring transaction</DialogTitle>
          <DialogContent className="personal-dialog-form">
            {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
            <Box className="personal-dialog-grid">
              <TextField select label="Account" value={accountId} onChange={(event) => setAccountId(event.target.value)} required size="small">
                {accounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.name}</MenuItem>)}
              </TextField>
              <TextField select label="Type" value={recurringDirection} onChange={(event) => setRecurringDirection(event.target.value as 'INCOME' | 'EXPENSE')} size="small">
                <MenuItem value="EXPENSE">Expense</MenuItem><MenuItem value="INCOME">Income</MenuItem>
              </TextField>
              <TextField label="First due date" type="date" value={recurringDate} onChange={(event) => setRecurringDate(event.target.value)} required size="small" slotProps={{ inputLabel: { shrink: true } }} />
              <TextField label="Amount" type="number" value={recurringAmount} onChange={(event) => setRecurringAmount(event.target.value)} required size="small" slotProps={{ htmlInput: { min: '0.01', step: '0.01' } }} />
              <TextField label="Category" value={recurringCategory} onChange={(event) => setRecurringCategory(event.target.value)} required size="small" />
              <TextField label="Description" value={recurringDescription} onChange={(event) => setRecurringDescription(event.target.value)} required size="small" />
              <TextField label="Repeat every (months)" type="number" value={recurringInterval} onChange={(event) => setRecurringInterval(event.target.value)} required size="small" slotProps={{ htmlInput: { min: 1, max: 120, step: 1 } }} />
            </Box>
          </DialogContent>
          <DialogActions>
            <Button startIcon={<CloseOutlined />} onClick={() => setRecurringDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving || !accounts.length} startIcon={<EventRepeatOutlined />}>{saving ? 'Saving…' : 'Schedule transaction'}</Button>
          </DialogActions>
        </Box>
      </Dialog>
      <Dialog open={reminderDialogOpen} onClose={() => { if (!saving) setReminderDialogOpen(false); }} fullWidth maxWidth="xs" aria-labelledby="personal-reminder-dialog-title">
        <Box component="form" onSubmit={createReminder}>
          <DialogTitle id="personal-reminder-dialog-title">Add a reminder</DialogTitle>
          <DialogContent className="personal-dialog-form">
            {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
            <TextField label="Reminder" value={reminderTitle} onChange={(event) => setReminderTitle(event.target.value)} required fullWidth size="small" />
            <TextField label="Due date" type="date" value={reminderDate} onChange={(event) => setReminderDate(event.target.value)} required fullWidth size="small" slotProps={{ inputLabel: { shrink: true } }} />
          </DialogContent>
          <DialogActions>
            <Button startIcon={<CloseOutlined />} onClick={() => setReminderDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving} startIcon={<NotificationsActiveOutlined />}>{saving ? 'Saving…' : 'Add reminder'}</Button>
          </DialogActions>
        </Box>
      </Dialog>
      <Dialog
        open={budgetDialogOpen}
        onClose={() => { if (!saving) setBudgetDialogOpen(false); }}
        fullWidth
        maxWidth="xs"
        aria-labelledby="personal-budget-dialog-title"
      >
        <Box component="form" onSubmit={createBudget}>
          <DialogTitle id="personal-budget-dialog-title">Create a monthly budget</DialogTitle>
          <DialogContent className="personal-dialog-form">
            {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
            <TextField
              label="Month"
              type="date"
              value={budgetMonth}
              onChange={(event) => setBudgetMonth(event.target.value)}
              required
              fullWidth
              size="small"
              slotProps={{ inputLabel: { shrink: true } }}
            />
            <TextField
              label="Category"
              value={budgetCategory}
              onChange={(event) => setBudgetCategory(event.target.value)}
              required
              fullWidth
              size="small"
            />
            <TextField
              label="Limit"
              type="number"
              value={budgetLimit}
              onChange={(event) => setBudgetLimit(event.target.value)}
              required
              fullWidth
              size="small"
              slotProps={{ htmlInput: { min: '0.01', step: '0.01' } }}
            />
          </DialogContent>
          <DialogActions>
            <Button startIcon={<CloseOutlined />} onClick={() => setBudgetDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving} startIcon={<AssessmentOutlined />}>
              {saving ? 'Saving…' : 'Save budget'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
      <Dialog
        open={goalDialogOpen}
        onClose={() => { if (!saving) setGoalDialogOpen(false); }}
        fullWidth
        maxWidth="xs"
        aria-labelledby="personal-goal-dialog-title"
      >
        <Box component="form" onSubmit={createGoal}>
          <DialogTitle id="personal-goal-dialog-title">Create a savings goal</DialogTitle>
          <DialogContent className="personal-dialog-form">
            {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
            <TextField
              label="Goal"
              value={goalName}
              onChange={(event) => setGoalName(event.target.value)}
              required
              fullWidth
              size="small"
            />
            <TextField
              label="Target"
              type="number"
              value={goalTarget}
              onChange={(event) => setGoalTarget(event.target.value)}
              required
              fullWidth
              size="small"
              slotProps={{ htmlInput: { min: '0.01', step: '0.01' } }}
            />
            <TextField
              label="Target date"
              type="date"
              value={goalDueDate}
              onChange={(event) => setGoalDueDate(event.target.value)}
              fullWidth
              size="small"
              slotProps={{ inputLabel: { shrink: true } }}
            />
          </DialogContent>
          <DialogActions>
            <Button startIcon={<CloseOutlined />} onClick={() => setGoalDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={saving} startIcon={<SavingsOutlined />}>
              {saving ? 'Saving…' : 'Create goal'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </Box>
  );
}

function ListPagination({ count, page, onPageChange, rowsPerPage }: {
  count: number;
  page: number;
  onPageChange: (page: number) => void;
  rowsPerPage: number;
}) {
  if (count <= rowsPerPage) return null;
  return (
    <TablePagination
      component="div"
      count={count}
      page={page}
      onPageChange={(_, nextPage) => onPageChange(nextPage)}
      rowsPerPage={rowsPerPage}
      rowsPerPageOptions={[rowsPerPage]}
      labelRowsPerPage="Rows per page:"
      getItemAriaLabel={(type) => `Go to ${type} page`}
    />
  );
}

function Metric({ title, value, icon }: { title: string; value: string; icon: React.ReactNode }) {
  return (
    <Paper className="metric-card" elevation={0}>
      <Box className="metric-heading"><Typography variant="body2" color="text.secondary">{title}</Typography><Box className="metric-icon">{icon}</Box></Box>
      <Typography className="metric-value">{value}</Typography>
    </Paper>
  );
}
