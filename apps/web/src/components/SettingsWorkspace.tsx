import { useEffect, useState, type FormEvent } from 'react';
import { BusinessOutlined, CalendarMonthOutlined, SaveOutlined } from '@mui/icons-material';
import { Alert, Box, Button, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';

type CompanySettings = {
  id: string;
  name: string;
  currencyCode: string;
  branchName: string;
  financialYearName: string;
  financialYearStart: string;
  financialYearEnd: string;
  role: string;
};

const currencies = ['USD', 'INR', 'EUR', 'GBP', 'CAD', 'AUD'];

function isCompanySettings(value: unknown): value is CompanySettings {
  if (typeof value !== 'object' || value === null) return false;
  return ['id', 'name', 'currencyCode', 'branchName', 'financialYearName', 'financialYearStart', 'financialYearEnd', 'role']
    .every((key) => key in value && typeof value[key as keyof typeof value] === 'string');
}

export function SettingsWorkspace({
  company,
  onCompanyUpdated,
  onCreateCompany,
  onManageFinancialYear,
}: {
  company: CompanySettings | null;
  onCompanyUpdated: (company: CompanySettings) => void;
  onCreateCompany: () => void;
  onManageFinancialYear: () => void;
}) {
  const [companyName, setCompanyName] = useState(company?.name ?? '');
  const [branchName, setBranchName] = useState(company?.branchName ?? '');
  const [currencyCode, setCurrencyCode] = useState(company?.currencyCode ?? 'USD');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const canEdit = company?.role === 'OWNER';

  useEffect(() => {
    setCompanyName(company?.name ?? '');
    setBranchName(company?.branchName ?? '');
    setCurrencyCode(company?.currencyCode ?? 'USD');
  }, [company?.id, company?.name, company?.branchName, company?.currencyCode]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!company || !canEdit) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch(`/v1/companies/${company.id}/settings`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyName: companyName.trim(),
          branchName: branchName.trim(),
          currencyCode,
        }),
      });
      const body = await response.text();
      let result: unknown;
      if (body) {
        try {
          result = JSON.parse(body);
        } catch {
          throw new Error(response.ok
            ? 'The server returned an unreadable response.'
            : `Company settings could not be saved (HTTP ${response.status}).`);
        }
      }
      if (!response.ok) {
        const message = typeof result === 'object' && result !== null && 'error' in result &&
          typeof result.error === 'string' ? result.error : `Company settings could not be saved (HTTP ${response.status}).`;
        throw new Error(message);
      }
      if (!isCompanySettings(result)) {
        throw new Error('The server returned an invalid company settings response.');
      }
      onCompanyUpdated(result);
      setNotice('Workspace settings saved.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Company settings could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Box className="settings-workspace">
      <Box className="accounting-page-heading">
        <Box>
          <Typography className="accounting-kicker">WORKSPACE PREFERENCES</Typography>
          <Typography component="h1" variant="h4">Settings</Typography>
          <Typography color="text.secondary">Manage your company profile, currency, and financial year.</Typography>
        </Box>
      </Box>
      {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" onClose={() => setNotice('')}>{notice}</Alert>}
      {!company ? (
        <Paper className="settings-panel" elevation={0}>
          <BusinessOutlined />
          <Typography variant="h6">No company workspace yet</Typography>
          <Typography color="text.secondary">Create a company workspace to configure its profile and accounting preferences.</Typography>
          <Button variant="contained" startIcon={<BusinessOutlined />} onClick={onCreateCompany}>Create workspace</Button>
        </Paper>
      ) : (
        <>
          <Paper className="settings-panel" elevation={0}>
            <Stack className="settings-panel-heading">
              <Box className="settings-panel-icon"><BusinessOutlined /></Box>
              <Box>
                <Typography variant="subtitle1">Company profile</Typography>
                <Typography variant="body2" color="text.secondary">Workspace name, head office, and reporting currency.</Typography>
              </Box>
            </Stack>
            {!canEdit && <Alert severity="info">Only the workspace owner can change company settings.</Alert>}
            <Box component="form" className="settings-form" onSubmit={(event) => void save(event)}>
              <TextField
                label="Company name"
                value={companyName}
                onChange={(event) => setCompanyName(event.target.value)}
                required
                disabled={!canEdit || saving}
                slotProps={{ htmlInput: { maxLength: 160 } }}
              />
              <TextField
                label="Head office / branch"
                value={branchName}
                onChange={(event) => setBranchName(event.target.value)}
                required
                disabled={!canEdit || saving}
                slotProps={{ htmlInput: { maxLength: 120 } }}
              />
              <TextField
                select
                label="Reporting currency"
                value={currencyCode}
                onChange={(event) => setCurrencyCode(event.target.value)}
                disabled={!canEdit || saving}
              >
                {currencies.map((currency) => <MenuItem key={currency} value={currency}>{currency}</MenuItem>)}
              </TextField>
              {currencyCode !== company.currencyCode && (
                <Alert className="settings-currency-warning" severity="warning">
                  Currency can only be changed before the first journal entry. Existing account balances are not converted.
                </Alert>
              )}
              {canEdit && (
                <Box className="settings-form-actions">
                  <Button type="submit" variant="contained" disabled={saving} startIcon={<SaveOutlined />}>
                    {saving ? 'Saving…' : 'Save changes'}
                  </Button>
                </Box>
              )}
            </Box>
          </Paper>
          <Paper className="settings-panel" elevation={0}>
            <Stack className="settings-panel-heading">
              <Box className="settings-panel-icon"><CalendarMonthOutlined /></Box>
              <Box>
                <Typography variant="subtitle1">Financial year</Typography>
                <Typography variant="body2" color="text.secondary">Review the active accounting period and manage year-end closing.</Typography>
              </Box>
            </Stack>
            <Box className="settings-financial-year">
              <Box><Typography variant="caption">Active period</Typography><Typography variant="body2">{company.financialYearName}</Typography></Box>
              <Box><Typography variant="caption">Starts</Typography><Typography variant="body2">{company.financialYearStart}</Typography></Box>
              <Box><Typography variant="caption">Ends</Typography><Typography variant="body2">{company.financialYearEnd}</Typography></Box>
              <Button variant="outlined" startIcon={<CalendarMonthOutlined />} onClick={onManageFinancialYear}>Manage financial year</Button>
            </Box>
          </Paper>
        </>
      )}
    </Box>
  );
}
