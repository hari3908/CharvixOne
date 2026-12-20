import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AccountTreeOutlined, CategoryOutlined } from '@mui/icons-material';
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
import { SearchFilter } from './SearchFilter';
import { TableStatus } from './TableStatus';

type CostCentre = { id: string; code: string; name: string; active: boolean };
type Project = {
  id: string;
  code: string;
  name: string;
  costCentreId: string | null;
  costCentreCode: string | null;
  costCentreName: string | null;
  startsOn: string | null;
  endsOn: string | null;
  status: string;
};
type Allocation = {
  costCentreId: string;
  costCentreCode: string;
  costCentreName: string;
  projectId: string | null;
  projectCode: string | null;
  projectName: string | null;
  accountType: string;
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

export function ProjectAccountingWorkspace({
  companyId,
  currencyCode,
  tab,
  onTabChange,
}: {
  companyId: string;
  currencyCode: string;
  tab: number;
  onTabChange: (tab: number) => void;
}) {
  const [centres, setCentres] = useState<CostCentre[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState<'centre' | 'project' | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [costCentreId, setCostCentreId] = useState('');
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [saving, setSaving] = useState(false);

  const formatMoney = useMemo(() => new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: currencyCode,
  }), [currencyCode]);

  async function loadData() {
    const [centreRows, projectRows, reportRows] = await Promise.all([
      request<CostCentre[]>(`/v1/companies/${companyId}/cost-centres`),
      request<Project[]>(`/v1/companies/${companyId}/projects`),
      request<Allocation[]>(`/v1/companies/${companyId}/reports/project-accounting`),
    ]);
    setCentres(centreRows);
    setProjects(projectRows);
    setAllocations(reportRows);
  }

  useEffect(() => {
    let active = true;
    loadData()
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Could not load projects.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [companyId]);

  function closeDialog() {
    setDialog(null);
    setCode('');
    setName('');
    setCostCentreId('');
    setStartsOn('');
    setEndsOn('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dialog) return;
    setSaving(true);
    setError('');
    try {
      if (dialog === 'centre') {
        await request<CostCentre>(`/v1/companies/${companyId}/cost-centres`, {
          method: 'POST',
          body: JSON.stringify({ code: code.trim(), name: name.trim() }),
        });
      } else {
        await request<Project>(`/v1/companies/${companyId}/projects`, {
          method: 'POST',
          body: JSON.stringify({
            code: code.trim(),
            name: name.trim(),
            costCentreId: costCentreId || null,
            startsOn: startsOn || null,
            endsOn: endsOn || null,
          }),
        });
      }
      await loadData();
      closeDialog();
      setNotice(dialog === 'centre' ? 'Cost centre created.' : 'Project created. Journals can now be allocated to it.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save this record.');
    } finally {
      setSaving(false);
    }
  }

  const normalizedQuery = query.trim().toLowerCase();
  const filteredAllocations = allocations.filter((row) =>
    `${row.costCentreCode} ${row.costCentreName} ${row.projectCode ?? ''} ${row.projectName ?? ''} ${row.accountType} ${row.amount}`
      .toLowerCase()
      .includes(normalizedQuery),
  );
  const filteredProjects = projects.filter((project) =>
    `${project.code} ${project.name} ${project.costCentreCode ?? ''} ${project.costCentreName ?? ''} ${project.status}`
      .toLowerCase()
      .includes(normalizedQuery),
  );
  const filteredCentres = centres.filter((centre) =>
    `${centre.code} ${centre.name} ${centre.active ? 'active' : 'inactive'}`
      .toLowerCase()
      .includes(normalizedQuery),
  );
  const allocationsPage = usePaginatedRows(filteredAllocations, query);
  const projectsPage = usePaginatedRows(filteredProjects, query);
  const centresPage = usePaginatedRows(filteredCentres, query);

  if (loading) return <Box className="accounting-loading"><CircularProgress size={26} /></Box>;

  return (
    <Box className="project-accounting-workspace">
      <Box className="accounting-page-heading">
        <Box>
          <Typography className="accounting-kicker">PROJECT PERFORMANCE</Typography>
          <Typography component="h1" variant="h4">Projects &amp; cost centres</Typography>
          <Typography color="text.secondary">
            Track journal activity by team, department, or project. Allocate individual journal lines when posting.
          </Typography>
        </Box>
      </Box>

      {error && <Alert severity="error" onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" onClose={() => setNotice('')}>{notice}</Alert>}

      <Paper className="project-accounting-panel" elevation={0}>
        <Tabs className="project-accounting-tabs" value={tab} onChange={(_, value: number) => onTabChange(value)} aria-label="Project accounting views">
          <Tab label={`Allocation report (${allocations.length})`} />
          <Tab label={`Projects (${projects.length})`} />
          <Tab label={`Cost centres (${centres.length})`} />
        </Tabs>
        {tab === 0 && (
          <SearchFilter label="Project allocations" value={query} onChange={setQuery}
            total={allocations.length} visible={filteredAllocations.length}
            actions={<Box className="project-accounting-actions">
              <Button variant="outlined" startIcon={<CategoryOutlined />} onClick={() => setDialog('centre')}>Cost centre</Button>
              <Button variant="contained" startIcon={<AccountTreeOutlined />} onClick={() => setDialog('project')}>Project</Button>
            </Box>} />
        )}
        {tab === 1 && (
          <SearchFilter label="Projects" value={query} onChange={setQuery}
            total={projects.length} visible={filteredProjects.length}
            actions={<Button variant="contained" startIcon={<AccountTreeOutlined />} onClick={() => setDialog('project')}>Project</Button>} />
        )}
        {tab === 2 && (
          <SearchFilter label="Cost centres" value={query} onChange={setQuery}
            total={centres.length} visible={filteredCentres.length}
            actions={<Button variant="contained" startIcon={<CategoryOutlined />} onClick={() => setDialog('centre')}>Cost centre</Button>} />
        )}
        {tab === 0 && (
          allocations.length ? (
            <>
              <TableContainer>
                <Table size="small" aria-label="Project and cost centre performance">
                <TableHead><TableRow>
                  <TableCell>Cost centre</TableCell><TableCell>Project</TableCell>
                  <TableCell>Account type</TableCell><TableCell align="right">Net activity</TableCell>
                </TableRow></TableHead>
                <TableBody>{allocationsPage.visibleRows.map((row, index) => (
                  <TableRow key={`${row.costCentreId}:${row.projectId}:${row.accountType}:${index}`}>
                    <TableCell>{row.costCentreCode ? `${row.costCentreCode} · ${row.costCentreName}` : '—'}</TableCell>
                    <TableCell>{row.projectCode ? `${row.projectCode} · ${row.projectName}` : '—'}</TableCell>
                    <TableCell>{row.accountType.toLowerCase()}</TableCell>
                    <TableCell align="right">{formatMoney.format(row.amount)}</TableCell>
                  </TableRow>
                ))}
                  {!filteredAllocations.length && <TableRow><TableCell colSpan={4}>No allocations match your search.</TableCell></TableRow>}
                </TableBody>
                </Table>
              </TableContainer>
              {allocationsPage.pagination}
            </>
          ) : (
            <Box className="project-accounting-empty">
              <AccountTreeOutlined />
              <Typography variant="subtitle1">No allocated journal lines</Typography>
              <Typography color="text.secondary">Create a project or cost centre, then select it on journal lines to see activity here.</Typography>
            </Box>
          )
        )}
        {tab === 1 && <><TableContainer><Table size="small" aria-label="Projects"><TableHead><TableRow>
          <TableCell>Code</TableCell><TableCell>Project</TableCell><TableCell>Cost centre</TableCell>
          <TableCell>Start</TableCell><TableCell>End</TableCell><TableCell>Status</TableCell>
        </TableRow></TableHead><TableBody>{projectsPage.visibleRows.map((project) => (
          <TableRow key={project.id}>
            <TableCell>{project.code}</TableCell><TableCell>{project.name}</TableCell>
            <TableCell>{project.costCentreCode ? `${project.costCentreCode} · ${project.costCentreName}` : '—'}</TableCell>
            <TableCell>{project.startsOn ?? '—'}</TableCell><TableCell>{project.endsOn ?? '—'}</TableCell>
            <TableCell><TableStatus status={project.status} /></TableCell>
          </TableRow>
        ))}
            {!filteredProjects.length && <TableRow><TableCell colSpan={6}>No projects match your search.</TableCell></TableRow>}
        </TableBody></Table></TableContainer>{projectsPage.pagination}</>}
        {tab === 2 && <><TableContainer><Table size="small" aria-label="Cost centres"><TableHead><TableRow>
          <TableCell>Code</TableCell><TableCell>Name</TableCell><TableCell>Status</TableCell>
        </TableRow></TableHead><TableBody>{centresPage.visibleRows.map((centre) => (
          <TableRow key={centre.id}><TableCell>{centre.code}</TableCell><TableCell>{centre.name}</TableCell>
            <TableCell><TableStatus status={centre.active ? 'ACTIVE' : 'INACTIVE'} /></TableCell></TableRow>
        ))}
          {!filteredCentres.length && <TableRow><TableCell colSpan={3}>No cost centres match your search.</TableCell></TableRow>}
        </TableBody></Table></TableContainer>{centresPage.pagination}</>}
      </Paper>

      <Dialog open={dialog !== null} onClose={() => { if (!saving) closeDialog(); }} fullWidth maxWidth="sm">
        <Box component="form" onSubmit={(event: FormEvent<HTMLFormElement>) => void submit(event)}>
          <DialogTitle>{dialog === 'centre' ? 'Create a cost centre' : 'Create a project'}</DialogTitle>
          <DialogContent className="project-accounting-form">
            <TextField label="Code" value={code} onChange={(event) => setCode(event.target.value)} required
              slotProps={{ htmlInput: { maxLength: 30 } }} />
            <TextField label="Name" value={name} onChange={(event) => setName(event.target.value)} required
              slotProps={{ htmlInput: { maxLength: 120 } }} />
            {dialog === 'project' && <>
              <TextField select label="Cost centre" value={costCentreId}
                onChange={(event) => setCostCentreId(event.target.value)}>
                <MenuItem value="">No cost centre</MenuItem>
                {centres.filter((centre) => centre.active).map((centre) => (
                  <MenuItem key={centre.id} value={centre.id}>{centre.code} · {centre.name}</MenuItem>
                ))}
              </TextField>
              <Box className="project-date-fields">
                <TextField label="Start date" type="date" value={startsOn}
                  onChange={(event) => setStartsOn(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
                <TextField label="End date" type="date" value={endsOn}
                  onChange={(event) => setEndsOn(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
              </Box>
            </>}
          </DialogContent>
          <DialogActions>
            <Button onClick={closeDialog} disabled={saving}>Cancel</Button>
            <Button type="submit" variant="contained" startIcon={dialog === 'project' ? <AccountTreeOutlined /> : <CategoryOutlined />} disabled={saving || !code.trim() || !name.trim()}>
              {saving ? 'Saving…' : 'Create'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </Box>
  );
}
