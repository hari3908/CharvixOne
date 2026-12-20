import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AssessmentOutlined, DeleteOutlineOutlined, PrecisionManufacturingOutlined, TrendingDownOutlined } from '@mui/icons-material';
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
  accountType: string;
  active: boolean;
};
type FinancialYear = { startsOn: string; endsOn: string };
type FixedAsset = {
  id: string;
  assetNumber: string;
  name: string;
  acquiredOn: string;
  cost: number;
  residualValue: number;
  usefulLifeMonths: number;
  assetAccountId: string;
  assetAccount: string;
  accumulatedDepreciationAccountId: string;
  accumulatedDepreciationAccount: string;
  depreciationExpenseAccountId: string;
  depreciationExpenseAccount: string;
  fundingAccountId: string;
  fundingAccount: string;
  accumulatedDepreciation: number;
  bookValue: number;
  disposedOn: string | null;
  disposalProceeds: number | null;
  disposalJournalId: string | null;
  disposed: boolean;
};
type DepreciationEntry = {
  id: string;
  assetId: string;
  assetNumber: string;
  assetName: string;
  periodStart: string;
  amount: number;
  journalEntryId: string;
  journalReference: string;
};
type DraftAsset = {
  assetNumber: string;
  name: string;
  acquiredOn: string;
  cost: string;
  residualValue: string;
  usefulLifeMonths: string;
  assetAccountId: string;
  accumulatedDepreciationAccountId: string;
  depreciationExpenseAccountId: string;
  fundingAccountId: string;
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

function currentMonth() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function localDate() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

const blankDraft = (): DraftAsset => ({
  assetNumber: '',
  name: '',
  acquiredOn: localDate(),
  cost: '',
  residualValue: '0',
  usefulLifeMonths: '36',
  assetAccountId: '',
  accumulatedDepreciationAccountId: '',
  depreciationExpenseAccountId: '',
  fundingAccountId: '',
});

export function FixedAssetsWorkspace({
  companyId,
  currencyCode,
}: {
  companyId: string;
  currencyCode: string;
}) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [assets, setAssets] = useState<FixedAsset[]>([]);
  const [entries, setEntries] = useState<DepreciationEntry[]>([]);
  const [financialYear, setFinancialYear] = useState<FinancialYear | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [assetFrom, setAssetFrom] = useState('');
  const [assetTo, setAssetTo] = useState('');
  const [assetQuery, setAssetQuery] = useState('');
  const [entryFrom, setEntryFrom] = useState('');
  const [entryTo, setEntryTo] = useState('');
  const [entryQuery, setEntryQuery] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [draft, setDraft] = useState<DraftAsset>(blankDraft);
  const [disposalAsset, setDisposalAsset] = useState<FixedAsset | null>(null);
  const [disposalDate, setDisposalDate] = useState(localDate());
  const [disposalProceeds, setDisposalProceeds] = useState('0');
  const [proceedsAccountId, setProceedsAccountId] = useState('');
  const [gainAccountId, setGainAccountId] = useState('');
  const [lossAccountId, setLossAccountId] = useState('');
  const [disposing, setDisposing] = useState(false);
  const [throughMonth, setThroughMonth] = useState(currentMonth());

  const activeAccounts = useMemo(() => accounts.filter((account) => account.active), [accounts]);
  const fixedAssetAccounts = activeAccounts.filter((account) => account.accountType === 'ASSET');
  const fundingAccounts = activeAccounts.filter((account) =>
    account.accountType === 'ASSET' || account.accountType === 'LIABILITY');
  const expenseAccounts = activeAccounts.filter((account) => account.accountType === 'EXPENSE');
  const formatMoney = (value: number) => new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: currencyCode,
  }).format(value);

  async function loadData() {
    const [accountRows, assetRows, depreciationRows, year] = await Promise.all([
      request<Account[]>(`/v1/companies/${companyId}/accounts`),
      request<FixedAsset[]>(`/v1/companies/${companyId}/fixed-assets`),
      request<DepreciationEntry[]>(`/v1/companies/${companyId}/fixed-assets/depreciation`),
      request<FinancialYear>(`/v1/companies/${companyId}/financial-year`),
    ]);
    setAccounts(accountRows);
    setAssets(assetRows);
    setEntries(depreciationRows);
    setFinancialYear(year);
    setDraft((current) => ({
      ...current,
      assetAccountId: current.assetAccountId || accountRows.find((account) =>
        account.code === '1500' && account.active)?.id || '',
      accumulatedDepreciationAccountId: current.accumulatedDepreciationAccountId ||
        accountRows.find((account) => account.code === '1590' && account.active)?.id || '',
      depreciationExpenseAccountId: current.depreciationExpenseAccountId ||
        accountRows.find((account) => account.code === '6310' && account.active)?.id || '',
      fundingAccountId: current.fundingAccountId || accountRows.find((account) =>
        account.code === '1010' && account.active)?.id || '',
    }));
    setProceedsAccountId((current) => current || accountRows.find((account) =>
      account.code === '1010' && account.active)?.id || '');
    setGainAccountId((current) => current || accountRows.find((account) =>
      account.code === '4000' && account.active)?.id || '');
    setLossAccountId((current) => current || accountRows.find((account) =>
      account.code === '6300' && account.active)?.id || '');
  }

  useEffect(() => {
    let active = true;
    loadData()
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load fixed assets.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [companyId]);

  async function createAsset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await request<FixedAsset>(`/v1/companies/${companyId}/fixed-assets`, {
        method: 'POST',
        body: JSON.stringify({
          ...draft,
          assetNumber: draft.assetNumber.trim(),
          name: draft.name.trim(),
          cost: Number(draft.cost),
          residualValue: Number(draft.residualValue),
          usefulLifeMonths: Number(draft.usefulLifeMonths),
        }),
      });
      await loadData();
      setDraft(blankDraft());
      setDialogOpen(false);
      setNotice('Asset recorded and its acquisition posted to the general ledger.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save this asset.');
    } finally {
      setSaving(false);
    }
  }

  async function runDepreciation() {
    if (!throughMonth) {
      setError('Choose a month for the depreciation run.');
      return;
    }
    setRunning(true);
    setError('');
    setNotice('');
    try {
      const result = await request<{
        entriesCreated: number;
        totalAmount: number;
      }>(`/v1/companies/${companyId}/fixed-assets/depreciation/run`, {
        method: 'POST',
        body: JSON.stringify({ throughDate: `${throughMonth}-01` }),
      });
      await loadData();
      setNotice(result.entriesCreated
        ? `Posted ${result.entriesCreated} depreciation ${result.entriesCreated === 1 ? 'entry' : 'entries'} totaling ${formatMoney(result.totalAmount)}.`
        : 'No new depreciation was due through the selected month.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not run depreciation.');
    } finally {
      setRunning(false);
    }
  }

  async function disposeAsset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!disposalAsset) return;
    setDisposing(true);
    setError('');
    setNotice('');
    try {
      await request<FixedAsset>(`/v1/companies/${companyId}/fixed-assets/${disposalAsset.id}/dispose`, {
        method: 'POST',
        body: JSON.stringify({
          disposedOn: disposalDate,
          proceeds: Number(disposalProceeds),
          proceedsAccountId,
          gainAccountId,
          lossAccountId,
        }),
      });
      await loadData();
      setDisposalAsset(null);
      setNotice(`Asset ${disposalAsset.assetNumber} was disposed and its book value was cleared from the ledger.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not dispose of this asset.');
    } finally {
      setDisposing(false);
    }
  }

  const filteredAssets = filterRowsByDateRangeAndQuery(assets, (asset) => asset.acquiredOn, assetFrom, assetTo, assetQuery);
  const filteredEntries = filterRowsByDateRangeAndQuery(entries, (entry) => entry.periodStart, entryFrom, entryTo, entryQuery);
  const assetsPage = usePaginatedRows(filteredAssets, `${assetFrom}:${assetTo}:${assetQuery}`);
  const entriesPage = usePaginatedRows(filteredEntries, `${entryFrom}:${entryTo}:${entryQuery}`);

  if (loading) {
    return <Box className="accounting-loading"><CircularProgress size={26} /></Box>;
  }

  return (
    <Box className="fixed-assets-workspace">
      <Box className="accounting-page-heading">
        <Box>
          <Typography className="accounting-kicker">ASSET REGISTER</Typography>
          <Typography component="h1" variant="h4">Fixed assets</Typography>
          <Typography color="text.secondary">
            Record capital purchases, track book value, and post straight-line depreciation
            {financialYear ? ` · ${financialYear.startsOn} to ${financialYear.endsOn}` : ''}.
          </Typography>
        </Box>
        <WorkspaceActions>
          {!assets.length && (
            <Button variant="contained" startIcon={<PrecisionManufacturingOutlined />} onClick={() => {
              setError('');
              setDraft(blankDraft());
              setDialogOpen(true);
            }}>
              Add asset
            </Button>
          )}
        </WorkspaceActions>
      </Box>

      {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" onClose={() => setNotice('')}>{notice}</Alert>}

      <Paper className="fixed-assets-panel" elevation={0}>
        <Box className="fixed-assets-toolbar">
          <Box>
            <Typography variant="subtitle1">Depreciation run</Typography>
            <Typography variant="body2" color="text.secondary">
              Posts any unrecorded straight-line depreciation through the selected month.
            </Typography>
          </Box>
          <Box className="fixed-assets-run-controls">
            <TextField
              label="Through month"
              type="month"
              value={throughMonth}
              onChange={(event) => setThroughMonth(event.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
              size="small"
            />
            <Button variant="outlined" startIcon={<AssessmentOutlined />} onClick={() => void runDepreciation()}
              disabled={running || !assets.length}>
              {running ? 'Posting…' : 'Run depreciation'}
            </Button>
          </Box>
        </Box>
        {!assets.length ? (
          <Box className="accounting-empty-state">
            <PrecisionManufacturingOutlined />
            <Typography component="h2" variant="h6">No fixed assets yet</Typography>
            <Typography color="text.secondary">
              Add a capital asset to post its acquisition and start tracking depreciation.
            </Typography>
          </Box>
        ) : (
          <>
            <DateRangeFilter label="Fixed assets" from={assetFrom} to={assetTo}
              onFromChange={setAssetFrom} onToChange={setAssetTo}
              total={assets.length} visible={filteredAssets.length}
              query={assetQuery} onQueryChange={setAssetQuery} searchLabel="fixed assets"
              actions={
                <Button variant="contained" startIcon={<PrecisionManufacturingOutlined />} onClick={() => {
                  setError('');
                  setDraft(blankDraft());
                  setDialogOpen(true);
                }}>
                  Add asset
                </Button>
              } />
            <TableContainer>
              <Table size="small" aria-label="Fixed asset register">
              <TableHead>
                <TableRow>
                  <TableCell>Asset</TableCell>
                  <TableCell>Acquired</TableCell>
                  <TableCell>Life</TableCell>
                  <TableCell align="right">Cost</TableCell>
                  <TableCell align="right">Accum. depreciation</TableCell>
                  <TableCell align="right">Book value</TableCell>
                  <TableCell>Accounts</TableCell>
                  <TableCell>Action</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {assetsPage.visibleRows.map((asset) => (
                  <TableRow key={asset.id}>
                    <TableCell>
                      <strong>{asset.assetNumber}</strong>
                      <span className="fixed-asset-name">{asset.name}</span>
                      {asset.disposedOn && <span className="fixed-asset-account">Disposed {asset.disposedOn}</span>}
                    </TableCell>
                    <TableCell>{new Date(`${asset.acquiredOn}T12:00:00`).toLocaleDateString()}</TableCell>
                    <TableCell>{asset.usefulLifeMonths} months</TableCell>
                    <TableCell align="right">{formatMoney(asset.cost)}</TableCell>
                    <TableCell align="right">{formatMoney(asset.accumulatedDepreciation)}</TableCell>
                    <TableCell align="right"><strong>{formatMoney(asset.bookValue)}</strong></TableCell>
                    <TableCell>
                      <span className="fixed-asset-account">{asset.assetAccount}</span>
                      <span className="fixed-asset-account">{asset.accumulatedDepreciationAccount}</span>
                    </TableCell>
                    <TableCell>
                      {!asset.disposed && (
                        <Button size="small" variant="outlined" startIcon={<DeleteOutlineOutlined />} onClick={() => {
                          setError('');
                          setDisposalDate(localDate());
                          setDisposalProceeds('0');
                          setDisposalAsset(asset);
                        }}>
                          Dispose
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {!filteredAssets.length && <TableRow><TableCell colSpan={8}>No assets match these filters.</TableCell></TableRow>}
              </TableBody>
              </Table>
            </TableContainer>
            {assetsPage.pagination}
          </>
        )}
      </Paper>

      {!!entries.length && (
        <Paper className="fixed-assets-panel" elevation={0}>
          <Box className="fixed-assets-section-heading">
            <Typography variant="subtitle1">Depreciation history</Typography>
            <Typography variant="body2" color="text.secondary">{entries.length} posted journal entries</Typography>
          </Box>
          <DateRangeFilter label="Depreciation history" from={entryFrom} to={entryTo}
            onFromChange={setEntryFrom} onToChange={setEntryTo}
            total={entries.length} visible={filteredEntries.length}
            query={entryQuery} onQueryChange={setEntryQuery} searchLabel="depreciation history" />
          <TableContainer>
            <Table size="small" aria-label="Posted depreciation history">
              <TableHead>
                <TableRow>
                  <TableCell>Month</TableCell>
                  <TableCell>Asset</TableCell>
                  <TableCell>Journal reference</TableCell>
                  <TableCell align="right">Amount</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {entriesPage.visibleRows.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell>{new Date(`${entry.periodStart}T12:00:00`).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}</TableCell>
                    <TableCell>{entry.assetNumber} · {entry.assetName}</TableCell>
                    <TableCell>{entry.journalReference}</TableCell>
                    <TableCell align="right">{formatMoney(entry.amount)}</TableCell>
                  </TableRow>
                ))}
                {!filteredEntries.length && <TableRow><TableCell colSpan={4}>No depreciation entries match these filters.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </TableContainer>
          {entriesPage.pagination}
        </Paper>
      )}

      <Dialog open={dialogOpen} onClose={() => { if (!saving) setDialogOpen(false); }} fullWidth maxWidth="md">
        <Box component="form" onSubmit={(event: FormEvent<HTMLFormElement>) => void createAsset(event)}>
          <DialogTitle>Record a fixed asset</DialogTitle>
          <DialogContent className="fixed-asset-dialog-content">
            <Typography color="text.secondary">
              The acquisition is posted immediately. Add the accumulated-depreciation and depreciation-expense accounts to your chart first if needed.
            </Typography>
            <Box className="fixed-asset-form-grid">
              <TextField label="Asset number" value={draft.assetNumber} onChange={(event) =>
                setDraft((current) => ({ ...current, assetNumber: event.target.value }))} required
                slotProps={{ htmlInput: { maxLength: 30 } }} />
              <TextField label="Asset name" value={draft.name} onChange={(event) =>
                setDraft((current) => ({ ...current, name: event.target.value }))} required
                slotProps={{ htmlInput: { maxLength: 120 } }} />
              <TextField label="Acquisition date" type="date" value={draft.acquiredOn} onChange={(event) =>
                setDraft((current) => ({ ...current, acquiredOn: event.target.value }))} required
                slotProps={{ inputLabel: { shrink: true } }} />
              <TextField label="Cost" type="number" value={draft.cost} onChange={(event) =>
                setDraft((current) => ({ ...current, cost: event.target.value }))} required
                slotProps={{ htmlInput: { min: '0.0001', step: '0.0001' } }} />
              <TextField label="Residual value" type="number" value={draft.residualValue} onChange={(event) =>
                setDraft((current) => ({ ...current, residualValue: event.target.value }))} required
                slotProps={{ htmlInput: { min: 0, step: '0.0001' } }} />
              <TextField label="Useful life (months)" type="number" value={draft.usefulLifeMonths} onChange={(event) =>
                setDraft((current) => ({ ...current, usefulLifeMonths: event.target.value }))} required
                slotProps={{ htmlInput: { min: 1, max: 1200, step: 1 } }} />
              <TextField select label="Fixed-asset account" value={draft.assetAccountId} onChange={(event) =>
                setDraft((current) => ({ ...current, assetAccountId: event.target.value }))} required>
                {fixedAssetAccounts.map((account) => (
                  <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>
                ))}
              </TextField>
              <TextField select label="Accumulated-depreciation account" value={draft.accumulatedDepreciationAccountId} onChange={(event) =>
                setDraft((current) => ({ ...current, accumulatedDepreciationAccountId: event.target.value }))} required>
                {fixedAssetAccounts.map((account) => (
                  <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>
                ))}
              </TextField>
              <TextField select label="Depreciation-expense account" value={draft.depreciationExpenseAccountId} onChange={(event) =>
                setDraft((current) => ({ ...current, depreciationExpenseAccountId: event.target.value }))} required>
                {expenseAccounts.map((account) => (
                  <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>
                ))}
              </TextField>
              <TextField select label="Funding account" value={draft.fundingAccountId} onChange={(event) =>
                setDraft((current) => ({ ...current, fundingAccountId: event.target.value }))} required>
                {fundingAccounts.map((account) => (
                  <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>
                ))}
              </TextField>
            </Box>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" startIcon={<PrecisionManufacturingOutlined />} disabled={saving || !draft.assetNumber.trim() || !draft.name.trim()}>
              {saving ? 'Saving…' : 'Record asset'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
      <Dialog open={Boolean(disposalAsset)} onClose={() => { if (!disposing) setDisposalAsset(null); }} fullWidth maxWidth="sm">
        <Box component="form" onSubmit={(event: FormEvent<HTMLFormElement>) => void disposeAsset(event)}>
          <DialogTitle>Dispose of {disposalAsset?.assetNumber}</DialogTitle>
          <DialogContent className="fixed-asset-dialog-content">
            <Typography color="text.secondary">
              The system posts any eligible depreciation through the prior month, removes the asset and accumulated depreciation, and records proceeds and gain or loss.
            </Typography>
            <TextField label="Disposal date" type="date" value={disposalDate}
              onChange={(event) => setDisposalDate(event.target.value)} required
              slotProps={{ inputLabel: { shrink: true } }} />
            <TextField label="Proceeds" type="number" value={disposalProceeds}
              onChange={(event) => setDisposalProceeds(event.target.value)} required
              slotProps={{ htmlInput: { min: 0, step: '0.0001' } }} />
            {Number(disposalProceeds) > 0 && (
              <TextField select label="Proceeds account" value={proceedsAccountId}
                onChange={(event) => setProceedsAccountId(event.target.value)} required>
                {activeAccounts.filter((account) => account.accountType === 'ASSET').map((account) => (
                  <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>
                ))}
              </TextField>
            )}
            <Box className="fixed-asset-form-grid">
              <TextField select label="Gain account" value={gainAccountId}
                onChange={(event) => setGainAccountId(event.target.value)}>
                <MenuItem value="">Not applicable</MenuItem>
                {activeAccounts.filter((account) => account.accountType === 'REVENUE').map((account) => (
                  <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>
                ))}
              </TextField>
              <TextField select label="Loss account" value={lossAccountId}
                onChange={(event) => setLossAccountId(event.target.value)}>
                <MenuItem value="">Not applicable</MenuItem>
                {expenseAccounts.map((account) => (
                  <MenuItem key={account.id} value={account.id}>{account.code} · {account.name}</MenuItem>
                ))}
              </TextField>
            </Box>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setDisposalAsset(null)} disabled={disposing}>Cancel</Button>
            <Button type="submit" variant="contained" startIcon={<TrendingDownOutlined />} disabled={disposing || !disposalDate || Number(disposalProceeds) < 0}>
              {disposing ? 'Posting…' : 'Post disposal'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </Box>
  );
}
