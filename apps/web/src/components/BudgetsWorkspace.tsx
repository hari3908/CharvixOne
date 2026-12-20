import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Add, AssessmentOutlined, Close, EditOutlined, InsightsOutlined } from '@mui/icons-material';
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

type Account = {
  id: string;
  code: string;
  name: string;
  accountType: 'REVENUE' | 'EXPENSE' | string;
  active: boolean;
};
type FinancialYear = { id: string; name: string; startsOn: string; endsOn: string };
type BudgetLine = {
  accountId: string;
  accountCode: string;
  accountName: string;
  accountType: string;
  periodStart: string;
  budgetAmount: number;
  actualAmount: number;
  variance: number;
};
type BudgetPlan = {
  id: string;
  name: string;
  financialYearId: string;
  financialYearName: string;
  lines: BudgetLine[];
};
type DraftLine = { accountId: string; periodStart: string; amount: string };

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

function currentMonth() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function BudgetsWorkspace({
  companyId,
  currencyCode,
}: {
  companyId: string;
  currencyCode: string;
}) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [plans, setPlans] = useState<BudgetPlan[]>([]);
  const [financialYear, setFinancialYear] = useState<FinancialYear | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [lineForm, setLineForm] = useState<DraftLine>({
    accountId: '',
    periodStart: currentMonth(),
    amount: '',
  });
  const [draftLines, setDraftLines] = useState<DraftLine[]>([]);

  const budgetAccounts = useMemo(
    () => accounts.filter((account) => account.active &&
      (account.accountType === 'REVENUE' || account.accountType === 'EXPENSE')),
    [accounts],
  );
  const formatMoney = (value: number) => new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: currencyCode,
  }).format(value);

  async function loadData() {
    const [accountRows, planRows, year] = await Promise.all([
      request<Account[]>(`/v1/companies/${companyId}/accounts`),
      request<BudgetPlan[]>(`/v1/companies/${companyId}/budgets`),
      request<FinancialYear>(`/v1/companies/${companyId}/financial-year`),
    ]);
    setAccounts(accountRows);
    setPlans(planRows);
    setFinancialYear(year);
    setLineForm((current) => ({
      ...current,
      accountId: current.accountId || accountRows.find((account) =>
        account.accountType === 'EXPENSE' && account.active)?.id || '',
    }));
  }

  useEffect(() => {
    let active = true;
    loadData()
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load budgets.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [companyId]);

  function addLine() {
    const amount = Number(lineForm.amount);
    if (!lineForm.accountId || !lineForm.periodStart || !Number.isFinite(amount) || amount < 0) {
      setError('Choose an account, month, and non-negative budget amount.');
      return;
    }
    const periodStart = `${lineForm.periodStart}-01`;
    if (draftLines.some((line) => line.accountId === lineForm.accountId && line.periodStart === periodStart)) {
      setError('That account already has an amount for this month in this budget.');
      return;
    }
    setError('');
    setDraftLines((current) => [...current, {
      accountId: lineForm.accountId,
      periodStart,
      amount: lineForm.amount,
    }]);
    setLineForm((current) => ({ ...current, amount: '' }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await request<BudgetPlan>(`/v1/companies/${companyId}/budgets${editingPlanId ? `/${editingPlanId}` : ''}`, {
        method: editingPlanId ? 'PUT' : 'POST',
        body: JSON.stringify({
          name: name.trim(),
          lines: draftLines.map((line) => ({
            ...line,
            amount: Number(line.amount),
          })),
        }),
      });
      await loadData();
      setName('');
      setDraftLines([]);
      setEditingPlanId(null);
      setDialogOpen(false);
      setNotice(`Budget ${editingPlanId ? 'updated' : 'saved'}. Actuals and variance update from posted journal entries.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save budget.');
    } finally {
      setSaving(false);
    }
  }

  const accountName = (accountId: string) => {
    const account = accounts.find((row) => row.id === accountId);
    return account ? `${account.code} · ${account.name}` : accountId;
  };

  if (loading) {
    return <Box className="accounting-loading"><CircularProgress size={26} /></Box>;
  }

  return (
    <Box className="budgets-workspace">
      <Box className="accounting-page-heading">
        <Box>
          <Typography className="accounting-kicker">PLAN AND TRACK</Typography>
          <Typography component="h1" variant="h4">Budgets</Typography>
          <Typography color="text.secondary">
            Compare monthly revenue and expense targets with posted actuals
            {financialYear ? ` · ${financialYear.name}` : ''}.
          </Typography>
        </Box>
        <WorkspaceActions>
          {!plans.length && (
            <Button variant="contained" startIcon={<AssessmentOutlined />} onClick={() => {
              setError('');
              setName('');
              setDraftLines([]);
              setEditingPlanId(null);
              setDialogOpen(true);
            }}>
              New budget
            </Button>
          )}
        </WorkspaceActions>
      </Box>

      {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" onClose={() => setNotice('')}>{notice}</Alert>}
      {!plans.length ? (
        <Paper className="accounting-empty-state" elevation={0}>
          <InsightsOutlined />
          <Typography component="h2" variant="h6">No budgets yet</Typography>
          <Typography color="text.secondary">
            Add monthly targets for revenue or expense accounts in the active financial year.
          </Typography>
        </Paper>
      ) : plans.map((plan, index) => (
        <Paper className="budget-plan-panel" key={plan.id} elevation={0}>
          <Box className="budget-plan-heading">
            <Box>
              <Typography variant="subtitle1">{plan.name}</Typography>
              <Typography variant="body2" color="text.secondary">{plan.financialYearName}</Typography>
            </Box>
            <Box className="budget-plan-actions">
              <Typography className="budget-plan-total">
                {formatMoney(plan.lines.reduce((sum, line) => sum + line.budgetAmount, 0))}
                <span>planned total</span>
              </Typography>
              {plan.financialYearId === financialYear?.id && (
                <Button
                  size="small"
                  startIcon={<EditOutlined />}
                  onClick={() => {
                    setError('');
                    setEditingPlanId(plan.id);
                    setName(plan.name);
                    setDraftLines(plan.lines.map((line) => ({
                      accountId: line.accountId,
                      periodStart: line.periodStart,
                      amount: String(line.budgetAmount),
                    })));
                    setLineForm((current) => ({
                      ...current,
                      accountId: plan.lines[0]?.accountId ?? current.accountId,
                      periodStart: plan.lines[0]?.periodStart.slice(0, 7) ?? currentMonth(),
                      amount: '',
                    }));
                    setDialogOpen(true);
                  }}
                >
                  Edit
                </Button>
              )}
            </Box>
          </Box>
          <BudgetPlanTable
            plan={plan}
            formatMoney={formatMoney}
            actions={index === 0 && (
              <Button variant="contained" startIcon={<AssessmentOutlined />} onClick={() => {
                setError('');
                setName('');
                setDraftLines([]);
                setEditingPlanId(null);
                setDialogOpen(true);
              }}>
                New budget
              </Button>
            )}
          />
        </Paper>
      ))}

      <Dialog
        open={dialogOpen}
        onClose={() => { if (!saving) setDialogOpen(false); }}
        fullWidth
        maxWidth="sm"
      >
        <Box component="form" onSubmit={(event: FormEvent<HTMLFormElement>) => void submit(event)}>
          <DialogTitle>{editingPlanId ? 'Edit monthly budget' : 'Create a monthly budget'}</DialogTitle>
          <DialogContent className="budget-dialog-content">
            <Typography color="text.secondary">
              Plan amounts for active revenue and expense accounts. Each account can have one amount per month.
            </Typography>
            <TextField
              label="Budget name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              slotProps={{ htmlInput: { maxLength: 120 } }}
            />
            <Box className="budget-line-inputs">
              <TextField
                select
                label="Account"
                value={lineForm.accountId}
                onChange={(event) => setLineForm((current) => ({ ...current, accountId: event.target.value }))}
                required
              >
                {budgetAccounts.map((account) => (
                  <MenuItem key={account.id} value={account.id}>
                    {account.code} · {account.name} ({account.accountType.toLowerCase()})
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                label="Month"
                type="month"
                value={lineForm.periodStart}
                onChange={(event) => setLineForm((current) => ({ ...current, periodStart: event.target.value }))}
                required
                slotProps={{ inputLabel: { shrink: true } }}
              />
              <TextField
                label="Budget amount"
                type="number"
                value={lineForm.amount}
                onChange={(event) => setLineForm((current) => ({ ...current, amount: event.target.value }))}
                slotProps={{ htmlInput: { min: 0, step: '0.01' } }}
                required
              />
              <Button variant="outlined" startIcon={<Add />} onClick={addLine} type="button">Add line</Button>
            </Box>
            {!!draftLines.length && (
              <Box className="budget-draft-lines">
                {draftLines.map((line) => (
                  <Box key={`${line.accountId}:${line.periodStart}`} className="budget-draft-line">
                    <span>{line.periodStart.slice(0, 7)} · {accountName(line.accountId)}</span>
                    <strong>{formatMoney(Number(line.amount))}</strong>
                    <Button
                      type="button"
                      size="small"
                      aria-label={`Remove ${accountName(line.accountId)} for ${line.periodStart.slice(0, 7)}`}
                      onClick={() => setDraftLines((current) => current.filter((entry) => entry !== line))}
                    >
                      <Close fontSize="small" />
                    </Button>
                  </Box>
                ))}
              </Box>
            )}
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" startIcon={<AssessmentOutlined />} disabled={saving || !name.trim() || !draftLines.length}>
              {saving ? 'Saving…' : editingPlanId ? 'Update budget' : 'Save budget'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </Box>
  );
}

function BudgetPlanTable({ plan, formatMoney, actions }: {
  plan: BudgetPlan;
  formatMoney: (value: number) => string;
  actions?: ReactNode;
}) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [query, setQuery] = useState('');
  const filteredLines = filterRowsByDateRangeAndQuery(plan.lines, (line) => line.periodStart, from, to, query);
  const rows = usePaginatedRows(filteredLines, `${from}:${to}:${query}`);
  return (
    <>
      <DateRangeFilter label="Budget performance" from={from} to={to}
        onFromChange={setFrom} onToChange={setTo}
        total={plan.lines.length} visible={filteredLines.length}
        query={query} onQueryChange={setQuery} searchLabel="budget entries" actions={actions} />
      <TableContainer>
        <Table size="small" aria-label={`${plan.name} budget performance`}>
          <TableHead>
            <TableRow>
              <TableCell>Month</TableCell>
              <TableCell>Account</TableCell>
              <TableCell>Type</TableCell>
              <TableCell align="right">Budget</TableCell>
              <TableCell align="right">Actual</TableCell>
              <TableCell align="right">Variance</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.visibleRows.map((line) => (
              <TableRow key={`${line.accountId}:${line.periodStart}`}>
                <TableCell>{new Date(`${line.periodStart}T12:00:00`).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}</TableCell>
                <TableCell>{line.accountCode} · {line.accountName}</TableCell>
                <TableCell>{line.accountType.toLowerCase()}</TableCell>
                <TableCell align="right">{formatMoney(line.budgetAmount)}</TableCell>
                <TableCell align="right">{formatMoney(line.actualAmount)}</TableCell>
                <TableCell align="right" className={line.variance < 0 ? 'budget-variance-negative' : 'budget-variance-positive'}>
                  {formatMoney(line.variance)}
                </TableCell>
              </TableRow>
            ))}
            {!filteredLines.length && <TableRow><TableCell colSpan={6}>No budget entries match these filters.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </TableContainer>
      {rows.pagination}
    </>
  );
}
