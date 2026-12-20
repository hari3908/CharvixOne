import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { PaidOutlined, PersonAddAlt1Outlined } from '@mui/icons-material';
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
  Tab,
  Tabs,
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
import { SearchFilter } from './SearchFilter';
import { TableStatus } from './TableStatus';

type Account = { id: string; code: string; name: string; accountType: string; cashBank: boolean; active: boolean };
type CostCentre = { id: string; code: string; name: string; active: boolean };
type Employee = {
  id: string;
  code: string;
  name: string;
  monthlyGrossPay: number;
  costCentreId: string | null;
  costCentreCode: string | null;
  costCentreName: string | null;
  active: boolean;
};
type PayrollRun = {
  id: string;
  reference: string;
  runDate: string;
  grossTotal: number;
  deductionTotal: number;
  netTotal: number;
  status: string;
  payrollJournalId: string;
  paymentJournalId: string | null;
  employeeCount: number;
};
type DraftRunLine = { employeeId: string; grossPay: string; deductions: string };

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

export function PayrollWorkspace({ companyId, currencyCode }: { companyId: string; currencyCode: string }) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [centres, setCentres] = useState<CostCentre[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [runs, setRuns] = useState<PayrollRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [runFrom, setRunFrom] = useState('');
  const [runTo, setRunTo] = useState('');
  const [runQuery, setRunQuery] = useState('');
  const [employeeQuery, setEmployeeQuery] = useState('');
  const [tab, setTab] = useState(0);
  const [dialog, setDialog] = useState<'employee' | 'run' | 'pay' | null>(null);
  const [employeeCode, setEmployeeCode] = useState('');
  const [employeeName, setEmployeeName] = useState('');
  const [employeeGross, setEmployeeGross] = useState('');
  const [employeeCentre, setEmployeeCentre] = useState('');
  const [reference, setReference] = useState('');
  const [runDate, setRunDate] = useState(localDate());
  const [expenseAccountId, setExpenseAccountId] = useState('');
  const [withholdingAccountId, setWithholdingAccountId] = useState('');
  const [payableAccountId, setPayableAccountId] = useState('');
  const [runLines, setRunLines] = useState<DraftRunLine[]>([]);
  const [selectedRun, setSelectedRun] = useState<PayrollRun | null>(null);
  const [paymentDate, setPaymentDate] = useState(localDate());
  const [fundingAccountId, setFundingAccountId] = useState('');

  const formatMoney = useMemo(() => new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: currencyCode,
  }), [currencyCode]);
  const activeEmployees = employees.filter((employee) => employee.active);
  const expenseAccounts = accounts.filter((account) => account.active && account.accountType === 'EXPENSE');
  const liabilityAccounts = accounts.filter((account) => account.active && account.accountType === 'LIABILITY');
  const cashAccounts = accounts.filter((account) => account.active && account.accountType === 'ASSET' && account.cashBank);

  async function loadData() {
    const [accountRows, centreRows, employeeRows, runRows] = await Promise.all([
      request<Account[]>(`/v1/companies/${companyId}/accounts`),
      request<CostCentre[]>(`/v1/companies/${companyId}/cost-centres`),
      request<Employee[]>(`/v1/companies/${companyId}/payroll/employees`),
      request<PayrollRun[]>(`/v1/companies/${companyId}/payroll/runs`),
    ]);
    setAccounts(accountRows);
    setCentres(centreRows);
    setEmployees(employeeRows);
    setRuns(runRows);
    setExpenseAccountId((current) => current || accountRows.find((account) => account.code === '6100')?.id || '');
    setWithholdingAccountId((current) => current || accountRows.find((account) => account.code === '2310')?.id || '');
    setPayableAccountId((current) => current || accountRows.find((account) => account.code === '2300')?.id || '');
    setFundingAccountId((current) => current || accountRows.find((account) => account.code === '1010')?.id || '');
  }

  useEffect(() => {
    let active = true;
    loadData().catch((cause) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Could not load payroll.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [companyId]);

  function closeDialog() {
    setDialog(null);
    setEmployeeCode('');
    setEmployeeName('');
    setEmployeeGross('');
    setEmployeeCentre('');
    setReference('');
    setRunDate(localDate());
    setRunLines([]);
    setSelectedRun(null);
  }

  function openRunDialog() {
    setError('');
    setReference(`PAY-${localDate().replaceAll('-', '')}`);
    setRunLines(activeEmployees.map((employee) => ({
      employeeId: employee.id,
      grossPay: String(employee.monthlyGrossPay),
      deductions: '0',
    })));
    setDialog('run');
  }

  async function createEmployee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await request<Employee>(`/v1/companies/${companyId}/payroll/employees`, {
        method: 'POST',
        body: JSON.stringify({
          code: employeeCode.trim(),
          name: employeeName.trim(),
          monthlyGrossPay: Number(employeeGross),
          costCentreId: employeeCentre || null,
        }),
      });
      await loadData();
      closeDialog();
      setNotice('Employee added to the company payroll register.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save this employee.');
    } finally { setSaving(false); }
  }

  async function createRun(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const activeLines = runLines.filter((line) => Number(line.grossPay) > 0);
      if (!activeLines.length) throw new Error('Add at least one employee with positive gross pay.');
      await request<PayrollRun>(`/v1/companies/${companyId}/payroll/runs`, {
        method: 'POST',
        body: JSON.stringify({
          reference: reference.trim(),
          runDate,
          payrollExpenseAccountId: expenseAccountId,
          withholdingLiabilityAccountId: withholdingAccountId,
          wagesPayableAccountId: payableAccountId,
          lines: activeLines.map((line) => ({
            employeeId: line.employeeId,
            grossPay: Number(line.grossPay),
            deductions: Number(line.deductions),
          })),
        }),
      });
      await loadData();
      closeDialog();
      setNotice('Payroll posted to the general ledger. Verify user-entered deductions before paying the net wages.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not post payroll.');
    } finally { setSaving(false); }
  }

  async function payRun(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedRun) return;
    setSaving(true);
    setError('');
    try {
      await request<PayrollRun>(`/v1/companies/${companyId}/payroll/runs/${selectedRun.id}/pay`, {
        method: 'POST',
        body: JSON.stringify({ paymentDate, fundingAccountId }),
      });
      await loadData();
      closeDialog();
      setNotice('Net payroll paid and the wages-payable balance cleared.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not pay this payroll run.');
    } finally { setSaving(false); }
  }

  const filteredRuns = filterRowsByDateRangeAndQuery(runs, (run) => run.runDate, runFrom, runTo, runQuery);
  const runsPage = usePaginatedRows(filteredRuns, `${runFrom}:${runTo}:${runQuery}`);
  const filteredEmployees = employees.filter((employee) =>
    `${employee.code} ${employee.name} ${employee.costCentreCode ?? ''} ${employee.costCentreName ?? ''} ${employee.active ? 'active' : 'inactive'} ${employee.monthlyGrossPay}`
      .toLowerCase()
      .includes(employeeQuery.trim().toLowerCase()),
  );
  const employeesPage = usePaginatedRows(filteredEmployees, employeeQuery);

  if (loading) return <Box className="accounting-loading"><CircularProgress size={26} /></Box>;

  return (
    <Box className="payroll-workspace">
      <Box className="accounting-page-heading">
        <Box>
          <Typography className="accounting-kicker">PEOPLE &amp; PAY</Typography>
          <Typography component="h1" variant="h4">Payroll</Typography>
          <Typography color="text.secondary">
            Manage employees, post gross pay and user-entered deductions, then record net payroll payment.
          </Typography>
        </Box>
      </Box>
      <Alert severity="info">
        Jurisdiction-neutral workflow: deduction amounts are entered by your payroll administrator. Statutory tax calculations and filings are not provided.
      </Alert>
      {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" onClose={() => setNotice('')}>{notice}</Alert>}
      <Paper className="payroll-panel" elevation={0}>
        <Tabs value={tab} onChange={(_, value: number) => setTab(value)} aria-label="Payroll views">
          <Tab label={`Payroll runs (${runs.length})`} />
          <Tab label={`Employees (${employees.length})`} />
        </Tabs>
        {tab === 0 && <DateRangeFilter label="Payroll runs" from={runFrom} to={runTo}
          onFromChange={setRunFrom} onToChange={setRunTo}
          total={runs.length} visible={filteredRuns.length}
          query={runQuery} onQueryChange={setRunQuery} searchLabel="payroll runs"
          actions={<Button variant="contained" startIcon={<PaidOutlined />} disabled={!activeEmployees.length} onClick={openRunDialog}>New payroll run</Button>} />}
        {tab === 0 && (filteredRuns.length ? <TableContainer><Table size="small" aria-label="Payroll runs">
          <TableHead><TableRow><TableCell>Reference</TableCell><TableCell>Date</TableCell><TableCell>Employees</TableCell>
            <TableCell align="right">Gross pay</TableCell><TableCell align="right">Deductions</TableCell>
            <TableCell align="right">Net pay</TableCell><TableCell>Status</TableCell><TableCell /></TableRow></TableHead>
          <TableBody>{runsPage.visibleRows.map((run) => <TableRow key={run.id}>
            <TableCell>{run.reference}</TableCell><TableCell>{run.runDate}</TableCell><TableCell>{run.employeeCount}</TableCell>
            <TableCell align="right">{formatMoney.format(run.grossTotal)}</TableCell>
            <TableCell align="right">{formatMoney.format(run.deductionTotal)}</TableCell>
            <TableCell align="right"><strong>{formatMoney.format(run.netTotal)}</strong></TableCell>
            <TableCell><TableStatus status={run.status} /></TableCell>
            <TableCell>{run.status === 'UNPAID' && <Button size="small" startIcon={<PaidOutlined />}
              onClick={() => { setSelectedRun(run); setPaymentDate(localDate()); setDialog('pay'); }}>Pay</Button>}</TableCell>
          </TableRow>)}</TableBody></Table></TableContainer> :
          <Box className="payroll-empty"><Typography variant="subtitle1">{runs.length ? 'No payroll runs match these filters' : 'No payroll runs yet'}</Typography>
            <Typography color="text.secondary">{runs.length ? 'Adjust the dates or search terms and try again.' : 'Create an employee, then post a payroll run.'}</Typography></Box>)}
        {tab === 0 && runsPage.pagination}
        {tab === 1 && <>
          <SearchFilter
            label="Employees"
            value={employeeQuery}
            onChange={setEmployeeQuery}
            total={employees.length}
            visible={filteredEmployees.length}
            actions={<Button variant="contained" startIcon={<PersonAddAlt1Outlined />} onClick={() => setDialog('employee')}>Add employee</Button>}
          />
          <TableContainer><Table size="small" aria-label="Payroll employees">
          <TableHead><TableRow><TableCell>Code</TableCell><TableCell>Employee</TableCell><TableCell>Cost centre</TableCell>
            <TableCell align="right">Monthly gross pay</TableCell><TableCell>Status</TableCell></TableRow></TableHead>
          <TableBody>{employeesPage.visibleRows.map((employee) => <TableRow key={employee.id}>
            <TableCell>{employee.code}</TableCell><TableCell>{employee.name}</TableCell>
            <TableCell>{employee.costCentreCode ? `${employee.costCentreCode} · ${employee.costCentreName}` : '—'}</TableCell>
            <TableCell align="right">{formatMoney.format(employee.monthlyGrossPay)}</TableCell>
            <TableCell><TableStatus status={employee.active ? 'ACTIVE' : 'INACTIVE'} /></TableCell>
          </TableRow>)}
            {!filteredEmployees.length && <TableRow><TableCell colSpan={5}>{employees.length ? 'No employees match your search.' : 'No employees yet.'}</TableCell></TableRow>}
          </TableBody></Table></TableContainer>
          {employeesPage.pagination}</>}
      </Paper>

      <Dialog open={dialog === 'employee'} onClose={() => { if (!saving) closeDialog(); }} fullWidth maxWidth="sm">
        <Box component="form" onSubmit={(event: FormEvent<HTMLFormElement>) => void createEmployee(event)}>
          <DialogTitle>Add employee</DialogTitle>
          <DialogContent className="payroll-form">
            <TextField label="Employee code" value={employeeCode} onChange={(event) => setEmployeeCode(event.target.value)} required />
            <TextField label="Employee name" value={employeeName} onChange={(event) => setEmployeeName(event.target.value)} required />
            <TextField label="Monthly gross pay" type="number" value={employeeGross}
              onChange={(event) => setEmployeeGross(event.target.value)} required
              slotProps={{ htmlInput: { min: '0.0001', step: '0.0001' } }} />
            <TextField select label="Cost centre" value={employeeCentre} onChange={(event) => setEmployeeCentre(event.target.value)}>
              <MenuItem value="">No cost centre</MenuItem>
              {centres.filter((centre) => centre.active).map((centre) =>
                <MenuItem key={centre.id} value={centre.id}>{centre.code} · {centre.name}</MenuItem>)}
            </TextField>
          </DialogContent>
          <DialogActions><Button onClick={closeDialog} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" startIcon={<PersonAddAlt1Outlined />} disabled={saving || !employeeCode.trim() || !employeeName.trim() || !employeeGross}>
              {saving ? 'Saving…' : 'Add employee'}</Button></DialogActions>
        </Box>
      </Dialog>

      <Dialog open={dialog === 'run'} onClose={() => { if (!saving) closeDialog(); }} fullWidth maxWidth="md">
        <Box component="form" onSubmit={(event: FormEvent<HTMLFormElement>) => void createRun(event)}>
          <DialogTitle>Post payroll run</DialogTitle>
          <DialogContent className="payroll-form">
            <Typography color="text.secondary">Enter each employee’s gross pay and verified deductions for this run.</Typography>
            <Box className="payroll-run-fields">
              <TextField label="Reference" value={reference} onChange={(event) => setReference(event.target.value)} required />
              <TextField label="Payroll date" type="date" value={runDate} onChange={(event) => setRunDate(event.target.value)}
                required slotProps={{ inputLabel: { shrink: true } }} />
            </Box>
            <Box className="payroll-run-fields">
              <TextField select label="Wage expense" value={expenseAccountId} onChange={(event) => setExpenseAccountId(event.target.value)} required>
                {expenseAccounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>)}
              </TextField>
              <TextField select label="Deductions payable" value={withholdingAccountId} onChange={(event) => setWithholdingAccountId(event.target.value)} required>
                {liabilityAccounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>)}
              </TextField>
              <TextField select label="Wages payable" value={payableAccountId} onChange={(event) => setPayableAccountId(event.target.value)} required>
                {liabilityAccounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>)}
              </TextField>
            </Box>
            <Box className="payroll-draft-lines">
              {runLines.map((line, index) => {
                const employee = activeEmployees.find((row) => row.id === line.employeeId);
                return <Box className="payroll-draft-line" key={line.employeeId}>
                  <strong>{employee?.code} · {employee?.name}</strong>
                  <TextField size="small" label="Gross" type="number" value={line.grossPay}
                    onChange={(event) => setRunLines((current) => current.map((item, itemIndex) =>
                      itemIndex === index ? { ...item, grossPay: event.target.value } : item))}
                    slotProps={{ htmlInput: { min: 0, step: '0.0001' } }} />
                  <TextField size="small" label="Deductions" type="number" value={line.deductions}
                    onChange={(event) => setRunLines((current) => current.map((item, itemIndex) =>
                      itemIndex === index ? { ...item, deductions: event.target.value } : item))}
                    slotProps={{ htmlInput: { min: 0, step: '0.0001' } }} />
                </Box>;
              })}
            </Box>
          </DialogContent>
          <DialogActions><Button onClick={closeDialog} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" startIcon={<PaidOutlined />} disabled={saving || !reference.trim() || !runLines.length}>
              {saving ? 'Posting…' : 'Post payroll'}</Button></DialogActions>
        </Box>
      </Dialog>

      <Dialog open={dialog === 'pay'} onClose={() => { if (!saving) closeDialog(); }} fullWidth maxWidth="xs">
        <Box component="form" onSubmit={(event: FormEvent<HTMLFormElement>) => void payRun(event)}>
          <DialogTitle>Pay payroll run</DialogTitle>
          <DialogContent className="payroll-form">
            <Typography color="text.secondary">
              Pay {selectedRun ? formatMoney.format(selectedRun.netTotal) : ''} from an active cash or bank account.
            </Typography>
            <TextField label="Payment date" type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)}
              required slotProps={{ inputLabel: { shrink: true } }} />
            <TextField select label="Funding account" value={fundingAccountId} onChange={(event) => setFundingAccountId(event.target.value)} required>
              {cashAccounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>)}
            </TextField>
          </DialogContent>
          <DialogActions><Button onClick={closeDialog} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" startIcon={<PaidOutlined />} disabled={saving || !fundingAccountId}>{saving ? 'Paying…' : 'Confirm payment'}</Button></DialogActions>
        </Box>
      </Dialog>
    </Box>
  );
}
