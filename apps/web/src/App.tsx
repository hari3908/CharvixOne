import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  AccountBalanceOutlined,
  AccountCircleOutlined,
  AssessmentOutlined,
  ArrowForward,
  AutoGraphOutlined,
  BusinessOutlined,
  CalendarMonthOutlined,
  ChevronRight,
  DashboardOutlined,
  DescriptionOutlined,
  EmailOutlined,
  ExpandMore,
  GroupsOutlined,
  Inventory2Outlined,
  LockOutlined,
  MenuBookOutlined,
  MoreHoriz,
  NotificationsNoneOutlined,
  PaymentsOutlined,
  ReceiptLongOutlined,
  ShowChartOutlined,
  Visibility,
  VisibilityOff,
} from '@mui/icons-material';
import {
  Alert,
  Avatar,
  Box,
  Button,
  ButtonBase,
  CircularProgress,
  CssBaseline,
  Divider,
  IconButton,
  InputAdornment,
  LinearProgress,
  Menu,
  MenuItem,
  Paper,
  Stack,
  TextField,
  ThemeProvider,
  Tooltip,
  Typography,
  createTheme,
} from '@mui/material';
import {
  AccountingCore,
  type AccountingSection,
  type CashFlowReport,
  type TrialBalanceRow,
} from './components/AccountingCore';
import { SalesWorkspace, type SalesSection } from './components/SalesWorkspace';

type AuthUser = { id: string; email: string };
type AuthMode = 'login' | 'register';
type Company = {
  id: string;
  name: string;
  currencyCode: string;
  branchName: string;
  financialYearName: string;
  financialYearStart: string;
  financialYearEnd: string;
  role: string;
};

const theme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: '#ad4b37', dark: '#963d2d', light: '#fff0e8' },
    background: { default: '#fffaf6', paper: '#ffffff' },
    text: { primary: '#24231f', secondary: '#6d675f' },
    divider: '#eee8e2',
    success: { main: '#627a60' },
  },
  shape: { borderRadius: 12 },
  typography: {
    fontFamily: '"Inter", "Segoe UI", Arial, sans-serif',
    button: { fontWeight: 650, textTransform: 'none' },
  },
});

export default function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <AuthenticationGate />
    </ThemeProvider>
  );
}

function AuthenticationGate() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [serviceUnavailable, setServiceUnavailable] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/v1/auth/session', { credentials: 'include', signal: controller.signal })
      .then(async (response) => {
        if (response.status === 401) return;
        if (!response.ok) {
          setServiceUnavailable(true);
          return;
        }
        const result = (await response.json()) as { user?: AuthUser };
        if (result.user) setUser(result.user);
      })
      .catch((error: unknown) => {
        if (error instanceof Error && error.name !== 'AbortError') setServiceUnavailable(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setCheckingSession(false);
      });
    return () => controller.abort();
  }, []);

  async function logout() {
    const response = await fetch('/v1/auth/logout', {
      method: 'POST',
      credentials: 'include',
    });
    if (!response.ok) throw new Error('Sign out could not be completed. Please try again.');
    setUser(null);
  }

  if (checkingSession) {
    return (
      <Box className="loading-screen" aria-label="Loading your workspace">
        <CircularProgress size={28} />
      </Box>
    );
  }

  if (user) {
    return <CompanyGate user={user} onLogout={logout} />;
  }

  return authMode
    ? (
      <AuthScreen
        initialMode={authMode}
        onAuthenticated={setUser}
        onBack={() => setAuthMode(null)}
        serviceUnavailable={serviceUnavailable}
      />
    )
    : <LandingPage onOpenAuth={setAuthMode} serviceUnavailable={serviceUnavailable} />;
}

function AuthScreen({
  initialMode,
  onAuthenticated,
  onBack,
  serviceUnavailable,
}: {
  initialMode: AuthMode;
  onAuthenticated: (user: AuthUser) => void;
  onBack: () => void;
  serviceUnavailable: boolean;
}) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const isLogin = mode === 'login';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const response = await fetch(`/v1/auth/${mode}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const result = (await response.json()) as { user?: AuthUser; message?: string; error?: string };
      if (!response.ok || !result.user) {
        setError(result.message ?? result.error ?? 'We could not complete your request. Please try again.');
        return;
      }
      onAuthenticated(result.user);
    } catch {
      setError('The account service is unavailable. Please try again when it is back online.');
    } finally {
      setSubmitting(false);
    }
  }

  function changeMode(nextMode: AuthMode) {
    setMode(nextMode);
    setError('');
    setPassword('');
  }

  return (
    <Box className="auth-page">
      <Box className="auth-brand-mobile">
        <ButtonBase className="auth-mobile-home" onClick={onBack} aria-label="Back to home">
          <BrandMark />
          <Typography variant="h6" sx={{ fontWeight: 750 }}>CharvixOne</Typography>
        </ButtonBase>
        <Button className="auth-mobile-back" onClick={onBack}>Home</Button>
      </Box>
      <Box className="auth-story">
        <Box className="auth-story-content">
          <ButtonBase className="auth-brand-link" onClick={onBack} aria-label="Back to CharvixOne home">
            <BrandMark />
            <Typography className="brand-name" variant="h6">CharvixOne</Typography>
          </ButtonBase>
          <Typography className="story-eyebrow">BUSINESS FINANCE, MADE CLEAR</Typography>
          <Typography className="story-heading">
            A clearer view
            <br />
            <span>starts here.</span>
          </Typography>
          <Typography className="story-copy">
            One thoughtful workspace for your business finances, with room to grow.
          </Typography>
        </Box>
        <Typography className="auth-copyright">© {new Date().getFullYear()} CharvixOne</Typography>
      </Box>

      <Box className="auth-form-side">
        <Box className="auth-form-wrap">
          <Box className="auth-form-heading">
            <Typography className="form-eyebrow">{isLogin ? 'WELCOME BACK' : 'GET STARTED'}</Typography>
            <Typography component="h1" variant="h4" sx={{ fontWeight: 760 }}>
              {isLogin ? 'Sign in to your account' : 'Create your account'}
            </Typography>
            <Typography color="text.secondary">
              {isLogin
                ? 'Enter your details to continue to your workspace.'
                : 'Start with a secure account. Set up your workspace next.'}
            </Typography>
          </Box>

          {serviceUnavailable && (
            <Alert severity="warning" sx={{ mb: 2.5 }}>
              The account service could not be reached. You can try again once it is available.
            </Alert>
          )}

          <form onSubmit={submit} className="auth-form">
            <TextField
              autoComplete="email"
              autoFocus
              fullWidth
              id="auth-email"
              label="Email address"
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@company.com"
              required
              type="email"
              value={email}
              slotProps={{
                htmlInput: { maxLength: 254 },
                input: {
                  startAdornment: <InputAdornment position="start"><EmailOutlined fontSize="small" /></InputAdornment>,
                },
              }}
            />
            <Box>
              <Box className="field-label-row">
                <Typography component="label" htmlFor="auth-password">Password</Typography>
                {isLogin && <Typography className="form-hint">Secure account access</Typography>}
              </Box>
              <TextField
                autoComplete={isLogin ? 'current-password' : 'new-password'}
                fullWidth
                id="auth-password"
                onChange={(event) => setPassword(event.target.value)}
                placeholder={isLogin ? 'Enter your password' : 'At least 12 characters'}
                required
                type={showPassword ? 'text' : 'password'}
                value={password}
                slotProps={{
                  htmlInput: { maxLength: 128, minLength: isLogin ? undefined : 12 },
                  input: {
                    startAdornment: <InputAdornment position="start"><LockOutlined fontSize="small" /></InputAdornment>,
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          edge="end"
                          onClick={() => setShowPassword((visible) => !visible)}
                          size="small"
                        >
                          {showPassword ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  },
                }}
              />
            </Box>
            {error && <Alert severity="error">{error}</Alert>}
            <Button
              className="auth-submit"
              disabled={submitting}
              endIcon={!submitting && <ArrowForward />}
              fullWidth
              type="submit"
              variant="contained"
            >
              {submitting ? 'Please wait…' : isLogin ? 'Sign in' : 'Create account'}
            </Button>
          </form>

          <Divider className="auth-divider"><span>SECURE ACCESS</span></Divider>
          <Typography className="auth-security-note">
            Your account is protected with encrypted credentials and a private session.
          </Typography>
          <Typography className="auth-mode-switch">
            {isLogin ? 'New to CharvixOne?' : 'Already have an account?'}{' '}
            <button type="button" onClick={() => changeMode(isLogin ? 'register' : 'login')}>
              {isLogin ? 'Create an account' : 'Sign in'}
            </button>
          </Typography>
          <Button className="auth-back-home" onClick={onBack}>Back to home</Button>
          <Typography className="auth-recovery-note">
            Password recovery will be available when account email delivery is configured.
          </Typography>
        </Box>
      </Box>
    </Box>
  );
}

function LandingPage({
  onOpenAuth,
  serviceUnavailable,
}: {
  onOpenAuth: (mode: AuthMode) => void;
  serviceUnavailable: boolean;
}) {
  return (
    <Box className="landing-page">
      <Box className="landing-announcement">
        <span>One connected workspace for every part of your finances</span>
        <ArrowForward aria-hidden="true" />
      </Box>
      <Box component="header" className="landing-header">
        <Box className="landing-nav-wrap">
          <a className="landing-brand" href="#home">
            <BrandMark />
            <Typography variant="h6" sx={{ fontWeight: 760 }}>CharvixOne</Typography>
          </a>
          <Box className="landing-actions">
            <Button className="landing-signin" onClick={() => onOpenAuth('login')}>Sign in</Button>
            <Button variant="contained" onClick={() => onOpenAuth('register')}>Get started</Button>
          </Box>
        </Box>
      </Box>

      <Box component="main">
        {serviceUnavailable && (
          <Alert severity="warning" className="landing-service-alert">
            Sign in is temporarily unavailable while the account service reconnects.
          </Alert>
        )}
        <Box component="section" id="home" className="landing-hero">
          <Box className="landing-hero-inner">
            <Box className="landing-hero-copy">
              <Box className="landing-kicker"><span /> YOUR FINANCIAL HOME</Box>
              <Typography component="h1">
                Run your finances
                <br />
                <span>in one clear view.</span>
              </Typography>
              <Typography className="landing-lead">
                Bring accounting, operations, and personal money into one calm, connected workspace.
              </Typography>
              <Stack className="landing-hero-actions" direction="row" spacing={1.5}>
                <Button
                  variant="contained"
                  endIcon={<ArrowForward />}
                  onClick={() => onOpenAuth('register')}
                >
                  Create your account
                </Button>
                <Button className="landing-secondary-action" onClick={() => onOpenAuth('login')}>
                  Sign in
                </Button>
              </Stack>
            </Box>

            <Box className="landing-hero-art" aria-hidden="true">
              <Box className="hero-art-orbit">
                <Box className="hero-art-sun" />
                <Box className="hero-art-card">
                  <Box className="hero-art-card-heading"><BrandMark /><span>Financial overview</span><i /></Box>
                  <Box className="hero-art-card-body">
                    <span>YOUR WORKSPACE</span>
                    <strong>A clear picture,<br />at a glance.</strong>
                    <Box className="hero-art-bars"><i /><i /><i /><i /><i /><i /><i /></Box>
                    <Box className="hero-art-card-footer"><span>Income</span><span>Expenses</span></Box>
                  </Box>
                </Box>
                <Box className="hero-art-spark hero-art-spark-one">✳</Box>
                <Box className="hero-art-spark hero-art-spark-two">✳</Box>
              </Box>
            </Box>
          </Box>
          <Box component="section" className="landing-features" aria-labelledby="landing-features-title">
            <Box className="landing-features-heading">
              <Typography className="landing-features-kicker">ONE WORKSPACE. EVERYTHING IN SYNC.</Typography>
              <Typography id="landing-features-title" component="h2">
                All the tools to move forward.
              </Typography>
            </Box>
            <Box className="landing-features-grid">
              <Paper className="landing-feature-card" elevation={0}>
                <Box className="landing-feature-icon"><MenuBookOutlined /></Box>
                <Box className="landing-feature-title">
                  <Typography component="h3">Business accounting</Typography>
                  <span>Available</span>
                </Box>
                <Typography color="text.secondary">
                  Organize accounts, understand cash flow, and get a clearer picture of business performance.
                </Typography>
              </Paper>
              <Paper className="landing-feature-card" elevation={0}>
                <Box className="landing-feature-icon"><ReceiptLongOutlined /></Box>
                <Box className="landing-feature-title">
                  <Typography component="h3">Sales &amp; expenses</Typography>
                  <span>Available</span>
                </Box>
                <Typography color="text.secondary">
                  Keep invoices, purchases, and everyday spending connected in one workspace.
                </Typography>
              </Paper>
              <Paper className="landing-feature-card" elevation={0}>
                <Box className="landing-feature-icon"><AutoGraphOutlined /></Box>
                <Box className="landing-feature-title">
                  <Typography component="h3">Personal finance</Typography>
                  <span>Available</span>
                </Box>
                <Typography color="text.secondary">
                  Make room for personal budgets, savings goals, and a view of your finances over time.
                </Typography>
              </Paper>
            </Box>
          </Box>
        </Box>
      </Box>
      <Box component="footer" className="landing-footer">
        <a className="landing-brand" href="#home"><BrandMark /><Typography sx={{ fontWeight: 760 }}>CharvixOne</Typography></a>
        <Typography>© {new Date().getFullYear()} CharvixOne</Typography>
        <Button onClick={() => onOpenAuth('login')}>Sign in</Button>
      </Box>
    </Box>
  );
}

function CompanyGate({ user, onLogout }: { user: AuthUser; onLogout: () => Promise<void> }) {
  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showSetup, setShowSetup] = useState(false);

  async function reloadCompanies() {
    const response = await fetch('/v1/companies', { credentials: 'include' });
    if (!response.ok) throw new Error('The financial year closed, but company details could not be refreshed.');
    setCompanies(await response.json() as Company[]);
  }

  useEffect(() => {
    const controller = new AbortController();
    fetch('/v1/companies', { credentials: 'include', signal: controller.signal })
      .then(async (response) => {
        if (response.status === 401) {
          await onLogout();
          return;
        }
        if (!response.ok) {
          const result = await response.json() as { error?: string };
          throw new Error(result.error ?? 'Could not load your companies.');
        }
        setCompanies(await response.json() as Company[]);
      })
      .catch((cause: unknown) => {
        if (cause instanceof Error && cause.name !== 'AbortError') setError(cause.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  if (loading) {
    return <Box className="loading-screen" aria-label="Loading your company"><CircularProgress size={28} /></Box>;
  }
  if (error) {
    return (
      <Box className="company-gate-error">
        <Alert severity="error">{error}</Alert>
        <Button onClick={() => window.location.reload()}>Try again</Button>
      </Box>
    );
  }
  if (showSetup) {
    return (
      <CompanySetup
        user={user}
        onCreated={(company) => {
          setCompanies([company]);
          setShowSetup(false);
        }}
        onCancel={() => setShowSetup(false)}
        onLogout={onLogout}
      />
    );
  }
  return (
    <Workspace
      user={user}
      company={companies?.[0] ?? null}
      onSetup={() => setShowSetup(true)}
      onLogout={onLogout}
      onFinancialYearClosed={reloadCompanies}
    />
  );
}

function CompanySetup({
  user,
  onCreated,
  onCancel,
  onLogout,
}: {
  user: AuthUser;
  onCreated: (company: Company) => void;
  onCancel: () => void;
  onLogout: () => Promise<void>;
}) {
  const today = new Date();
  const fiscalStartYear = today.getMonth() < 3 ? today.getFullYear() - 1 : today.getFullYear();
  const [companyName, setCompanyName] = useState('');
  const [branchName, setBranchName] = useState('Head office');
  const [currencyCode, setCurrencyCode] = useState('INR');
  const [financialYearStart, setFinancialYearStart] = useState(`${fiscalStartYear}-04-01`);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function signOut() {
    try {
      await onLogout();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Sign out could not be completed.');
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const response = await fetch('/v1/companies', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companyName, branchName, currencyCode, financialYearStart }),
      });
      const result = await response.json() as Company & { error?: string };
      if (!response.ok) {
        setError(result.error ?? 'We could not set up your company. Please try again.');
        return;
      }
      onCreated(result);
    } catch {
      setError('The company service is unavailable. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Box className="company-setup-page">
      <Box className="company-setup-topbar">
        <ButtonBase className="landing-brand" onClick={onCancel} aria-label="Return to dashboard">
          <BrandMark /><Typography sx={{ fontWeight: 760 }}>CharvixOne</Typography>
        </ButtonBase>
        <Stack direction="row" spacing={1}>
          <Button onClick={onCancel}>Dashboard</Button>
          <Button onClick={signOut}>Sign out</Button>
        </Stack>
      </Box>
      <Box className="company-setup-card">
        <Box className="setup-step">01 <span>OF 01 · YOUR BUSINESS</span></Box>
        <Typography component="h1">Let’s set up your workspace.</Typography>
        <Typography color="text.secondary">Add your company basics. You can update these details as your business grows.</Typography>
        <Box className="setup-user"><Avatar>{user.email.charAt(0).toUpperCase()}</Avatar><span>Signed in as <strong>{user.email}</strong></span></Box>
        <form className="company-setup-form" onSubmit={submit}>
          <TextField
            autoFocus
            fullWidth
            required
            label="Company name"
            placeholder="Your business name"
            value={companyName}
            onChange={(event) => setCompanyName(event.target.value)}
            slotProps={{ htmlInput: { maxLength: 160 } }}
          />
          <Box className="company-setup-row">
            <TextField
              fullWidth
              required
              label="Main branch"
              value={branchName}
              onChange={(event) => setBranchName(event.target.value)}
              slotProps={{ htmlInput: { maxLength: 120 } }}
            />
            <TextField
              select
              fullWidth
              label="Base currency"
              value={currencyCode}
              onChange={(event) => setCurrencyCode(event.target.value)}
            >
              <MenuItem value="INR">INR · Indian rupee</MenuItem>
              <MenuItem value="USD">USD · US dollar</MenuItem>
              <MenuItem value="EUR">EUR · Euro</MenuItem>
              <MenuItem value="GBP">GBP · Pound sterling</MenuItem>
              <MenuItem value="CAD">CAD · Canadian dollar</MenuItem>
              <MenuItem value="AUD">AUD · Australian dollar</MenuItem>
            </TextField>
          </Box>
          <TextField
            fullWidth
            required
            type="date"
            label="Financial year starts"
            value={financialYearStart}
            onChange={(event) => setFinancialYearStart(event.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
            helperText="Choose your accounting year start date. You can change the default."
          />
          {error && <Alert severity="error">{error}</Alert>}
          <Button className="setup-submit" variant="contained" endIcon={<ArrowForward />} disabled={submitting} type="submit">
            {submitting ? 'Setting up…' : 'Create my workspace'}
          </Button>
        </form>
        <Typography className="setup-privacy">Your company records are private to your workspace.</Typography>
      </Box>
    </Box>
  );
}

function BrandMark({ inverse = false }: { inverse?: boolean }) {
  return (
    <Box className={`brand-mark${inverse ? ' brand-mark-inverse' : ''}`} aria-hidden="true">
      <ShowChartOutlined />
    </Box>
  );
}

const navigation = [
  { title: 'Dashboard', icon: DashboardOutlined, section: 'overview' as const, available: true },
  { title: 'Chart of accounts', icon: MenuBookOutlined, section: 'accounts' as const, available: true },
  { title: 'Journal entries', icon: ReceiptLongOutlined, section: 'journals' as const, available: true },
  { title: 'Trial balance', icon: AssessmentOutlined, section: 'trialBalance' as const, available: true },
  { title: 'Profit & loss', icon: AssessmentOutlined, section: 'profitAndLoss' as const, available: true },
  { title: 'Balance sheet', icon: AssessmentOutlined, section: 'balanceSheet' as const, available: true },
  { title: 'Cash flow', icon: ShowChartOutlined, section: 'cashFlow' as const, available: true },
  { title: 'Close financial year', icon: CalendarMonthOutlined, section: 'periodClose' as const, available: true },
  { title: 'Customers', icon: GroupsOutlined, section: 'customers' as const, available: true },
  { title: 'Sales invoices', icon: ReceiptLongOutlined, section: 'invoices' as const, available: true },
  { title: 'Receivables', icon: PaymentsOutlined, section: 'receivables' as const, available: true },
  { title: 'Quotes', icon: DescriptionOutlined, section: 'quotes' as const, available: true },
  { title: 'Recurring invoices', icon: CalendarMonthOutlined, section: 'recurring' as const, available: true },
  { title: 'Customer advances', icon: AccountBalanceOutlined, section: 'advances' as const, available: true },
  { title: 'Purchases', icon: Inventory2Outlined, section: 'overview' as const, available: false },
  { title: 'Banking', icon: AccountBalanceOutlined, section: 'overview' as const, available: false },
];

type WorkspaceSection = AccountingSection | SalesSection;

function isSalesSection(section: WorkspaceSection): section is SalesSection {
  return ['customers', 'invoices', 'receivables', 'quotes', 'recurring', 'advances'].includes(section);
}

function isReportSection(
  section: WorkspaceSection
): section is Extract<WorkspaceSection, 'trialBalance' | 'profitAndLoss' | 'balanceSheet' | 'cashFlow' | 'periodClose'> {
  return ['trialBalance', 'profitAndLoss', 'balanceSheet', 'cashFlow', 'periodClose'].includes(section);
}

function Workspace({
  user,
  company,
  onSetup,
  onLogout,
  onFinancialYearClosed,
}: {
  user: AuthUser;
  company: Company | null;
  onSetup: () => void;
  onLogout: () => Promise<void>;
  onFinancialYearClosed: () => Promise<void>;
}) {
  const [logoutError, setLogoutError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const [activeSection, setActiveSection] = useState<WorkspaceSection>('overview');
  const [mobileReportsAnchor, setMobileReportsAnchor] = useState<HTMLElement | null>(null);
  const [mobileSalesAnchor, setMobileSalesAnchor] = useState<HTMLElement | null>(null);
  const [ledgerAccountId, setLedgerAccountId] = useState<string>();
  const [trialBalance, setTrialBalance] = useState<TrialBalanceRow[] | null>(null);
  const [cashFlow, setCashFlow] = useState<CashFlowReport | null>(null);
  const [cashFlowError, setCashFlowError] = useState('');
  const [reportError, setReportError] = useState('');
  const [chartReady, setChartReady] = useState(!company);
  const firstLetter = user.email.charAt(0).toUpperCase();

  useEffect(() => {
    if (!company) {
      setChartReady(true);
      setTrialBalance(null);
      setCashFlow(null);
      setCashFlowError('');
      setReportError('');
      return;
    }
    const controller = new AbortController();
    fetch(`/v1/companies/${company.id}/accounts/initialize`, {
      method: 'POST',
      credentials: 'include',
      signal: controller.signal,
    })
      .then(async (response) => {
        const result = await response.json() as { error?: string };
        if (!response.ok) throw new Error(result.error ?? 'Could not initialize the company chart of accounts.');
        setChartReady(true);
      })
      .catch((cause: unknown) => {
        if (cause instanceof Error && cause.name !== 'AbortError') {
          setReportError(cause.message);
          setChartReady(false);
        }
      });
    return () => controller.abort();
  }, [company?.id]);

  useEffect(() => {
    if (!company || !chartReady || activeSection !== 'overview') return;
    const controller = new AbortController();
    fetch(`/v1/companies/${company.id}/reports/trial-balance`, {
      credentials: 'include',
      signal: controller.signal,
    })
      .then(async (response) => {
        const result = await response.json() as TrialBalanceRow[] | { error?: string };
        if (!response.ok) throw new Error('error' in result ? result.error : 'Could not load financial summary.');
        setTrialBalance(result as TrialBalanceRow[]);
        setReportError('');
      })
      .catch((cause: unknown) => {
        if (cause instanceof Error && cause.name !== 'AbortError') setReportError(cause.message);
      });
    return () => controller.abort();
  }, [company?.id, chartReady, activeSection]);

  useEffect(() => {
    if (!company || !chartReady || activeSection !== 'overview') return;
    const controller = new AbortController();
    setCashFlow(null);
    setCashFlowError('');
    fetch(`/v1/companies/${company.id}/reports/cash-flow`, {
      credentials: 'include',
      signal: controller.signal,
    })
      .then(async (response) => {
        const result: unknown = await response.json();
        const message = typeof result === 'object' && result !== null && 'error' in result && typeof result.error === 'string'
          ? result.error
          : 'Could not load cash flow.';
        if (!response.ok) throw new Error(message);
        setCashFlow(result as CashFlowReport);
      })
      .catch((cause: unknown) => {
        if (cause instanceof Error && cause.name !== 'AbortError') setCashFlowError(cause.message);
      });
    return () => controller.abort();
  }, [company?.id, chartReady, activeSection]);

  const revenueTotal = trialBalance?.filter((row) => row.accountType === 'REVENUE')
    .reduce((sum, row) => sum - row.balance, 0) ?? 0;
  const expenseTotal = trialBalance?.filter((row) => row.accountType === 'EXPENSE')
    .reduce((sum, row) => sum + row.balance, 0) ?? 0;
  const cashTotal = trialBalance?.filter((row) => row.cashBank)
    .reduce((sum, row) => sum + row.balance, 0) ?? 0;
  const cashFlowMaximum = Math.max(...(cashFlow?.months.flatMap((month) => [month.inflows, month.outflows]) ?? []), 1);
  const formatMoney = (value: number) => company
    ? new Intl.NumberFormat(undefined, { style: 'currency', currency: company.currencyCode, maximumFractionDigits: 2 }).format(value)
    : '—';

  async function handleLogout() {
    setLoggingOut(true);
    setLogoutError('');
    try {
      await onLogout();
    } catch (error) {
      setLogoutError(error instanceof Error ? error.message : 'Sign out failed.');
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <Box className="workspace-layout">
      <Box component="aside" className="workspace-sidebar">
        <Box className="sidebar-brand">
          <BrandMark inverse />
          <Typography variant="h6" sx={{ fontWeight: 750 }}>CharvixOne</Typography>
        </Box>
        <Box className="company-switcher">
          <Avatar className="company-avatar"><BusinessOutlined /></Avatar>
          <Box className="company-details">
            <Typography variant="body2" sx={{ fontWeight: 650 }}>{company?.name ?? 'Personal workspace'}</Typography>
            <Typography variant="caption">{company ? `${company.currencyCode} · ${company.role.toLowerCase()}` : 'Company setup optional'}</Typography>
          </Box>
          <ExpandMore fontSize="small" />
        </Box>
        <Typography className="sidebar-section-label">WORKSPACE</Typography>
        <Stack className="sidebar-nav" spacing={0.45}>
          {navigation.map(({ title, icon: Icon, section, available }) => (
            <Tooltip key={title} title={available ? '' : 'Planned for a later phase'} placement="right">
              <span>
                <ButtonBase
                  className={`sidebar-link${activeSection === section && available ? ' selected' : ''}`}
                  disabled={!available}
                  onClick={() => setActiveSection(section)}
                >
                  <Icon fontSize="small" />
                  <span className="sidebar-link-label">{title}</span>
                  {!available && <span className="nav-soon">SOON</span>}
                </ButtonBase>
              </span>
            </Tooltip>
          ))}
        </Stack>
        <Box className="sidebar-bottom">
          <Divider />
          <ButtonBase className="sidebar-link" disabled>
            <AccountCircleOutlined fontSize="small" />
            <span className="sidebar-link-label">Settings</span>
            <span className="nav-soon">SOON</span>
          </ButtonBase>
          <Box className="sidebar-profile">
            <Avatar>{firstLetter}</Avatar>
            <Box className="profile-details">
              <Typography variant="body2" sx={{ fontWeight: 600 }}>{user.email}</Typography>
              <Typography variant="caption">Account</Typography>
            </Box>
            <IconButton aria-label="Sign out" disabled={loggingOut} onClick={handleLogout} size="small">
              <MoreHoriz fontSize="small" />
            </IconButton>
          </Box>
        </Box>
      </Box>

      <Box component="main" className="workspace-main">
        <Box component="header" className="workspace-topbar">
          <Box className="mobile-brand"><BrandMark /><Typography sx={{ fontWeight: 750 }}>CharvixOne</Typography></Box>
          <Box className="topbar-breadcrumb">
            <Typography color="text.secondary">Workspace</Typography>
            <ChevronRight fontSize="small" />
            <Typography sx={{ fontWeight: 650 }}>
              {activeSection === 'overview'
                ? 'Dashboard'
                : activeSection === 'accounts'
                  ? 'Chart of accounts'
                  : activeSection === 'journals'
                    ? 'Journal entries'
                    : activeSection === 'trialBalance'
                      ? 'Trial balance'
                      : activeSection === 'profitAndLoss'
                        ? 'Profit & loss'
                        : activeSection === 'balanceSheet'
                          ? 'Balance sheet'
                          : activeSection === 'cashFlow'
                            ? 'Cash flow'
                            : activeSection === 'periodClose'
                              ? 'Close financial year'
                              : navigation.find((item) => item.section === activeSection)?.title ?? 'General ledger'}
            </Typography>
          </Box>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
            <Box className="topbar-date"><CalendarMonthOutlined fontSize="small" /> {new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</Box>
            <IconButton aria-label="Notifications" disabled><NotificationsNoneOutlined /></IconButton>
            <Avatar className="topbar-avatar">{firstLetter}</Avatar>
          </Stack>
        </Box>

        <Box className="workspace-content">
          {logoutError && <Alert severity="error" sx={{ mb: 2 }}>{logoutError}</Alert>}
          {activeSection === 'overview' ? (
            <>
          <Box className="welcome-row">
            <Box>
              <Typography className="page-eyebrow">YOUR FINANCIAL HOME</Typography>
              <Typography component="h1" variant="h4" sx={{ fontWeight: 740 }}>
                {company ? `Welcome to ${company.name}` : 'Welcome to your workspace'}
              </Typography>
              <Typography color="text.secondary" sx={{ mt: 0.75 }}>
                {company
                  ? `${company.branchName} · ${company.financialYearName}. Your dashboard will take shape as you add records.`
                  : 'Your dashboard is ready. Add a company whenever you want to get started with business accounting.'}
              </Typography>
            </Box>
            {company
              ? <Button variant="contained" onClick={() => setActiveSection('invoices')} startIcon={<DescriptionOutlined />}>Create invoice</Button>
              : <Button variant="contained" onClick={onSetup} startIcon={<BusinessOutlined />}>Set up a company</Button>}
          </Box>

          {reportError && <Alert severity="error" sx={{ mb: 2 }}>{reportError}</Alert>}
          {cashFlowError && <Alert severity="error" sx={{ mb: 2 }}>{cashFlowError}</Alert>}
          <Box className="overview-metrics">
            <MetricCard title="Total revenue" icon={<ShowChartOutlined />} value={company && trialBalance ? formatMoney(revenueTotal) : '—'} detail="From posted ledger entries" />
            <MetricCard title="Total expenses" icon={<PaymentsOutlined />} value={company && trialBalance ? formatMoney(expenseTotal) : '—'} detail="From posted ledger entries" />
            <MetricCard title="Net profit" icon={<AutoGraphOutlined />} value={company && trialBalance ? formatMoney(revenueTotal - expenseTotal) : '—'} detail="Revenue less expenses" />
            <MetricCard title="Cash & bank" icon={<AccountBalanceOutlined />} value={company && trialBalance ? formatMoney(cashTotal) : '—'} detail="Cash and bank accounts" />
          </Box>

          <Box className="overview-grid">
            <Paper className="dashboard-panel cashflow-panel" elevation={0}>
              <Box className="panel-heading">
                <Box>
                  <Typography variant="subtitle1" sx={{ fontWeight: 680 }}>Cash flow</Typography>
                  <Typography variant="body2" color="text.secondary">Money moving in and out</Typography>
                </Box>
              <Button size="small" onClick={() => setActiveSection('cashFlow')}>View report</Button>
              </Box>
              <Box className="cashflow-dashboard-chart" aria-label="Monthly cash inflows and outflows">
              {!company
                ? <Typography variant="body2">Set up a company to review cash activity.</Typography>
                : !cashFlow
                  ? <Typography variant="body2">Loading cash activity…</Typography>
                    : cashFlow.cashInflows === 0 && cashFlow.cashOutflows === 0
                    ? <Typography variant="body2">Post journals that affect cash or bank accounts to see monthly activity.</Typography>
                    : cashFlow.months.map((month) => {
                      const monthDate = new Date(`${month.month}-01T12:00:00`);
                      return (
                        <Box className="cashflow-dashboard-month" key={month.month} title={`${month.month}: ${formatMoney(month.inflows)} in, ${formatMoney(month.outflows)} out`}>
                          <Box className="cashflow-dashboard-bars">
                            <i className="cashflow-in-bar" style={{ height: month.inflows ? `${Math.max(2, (month.inflows / cashFlowMaximum) * 100)}%` : '0%' }} />
                            <i className="cashflow-out-bar" style={{ height: month.outflows ? `${Math.max(2, (month.outflows / cashFlowMaximum) * 100)}%` : '0%' }} />
                          </Box>
                          <span>{monthDate.toLocaleDateString(undefined, { month: 'short' })}</span>
                        </Box>
                      );
                    })}
              </Box>
              <Box className="chart-legend">
              <span><i className="legend-income" /> Money in</span>
              <span><i className="legend-expense" /> Money out</span>
              </Box>
            </Paper>
            <Paper className="dashboard-panel tasks-panel" elevation={0}>
              <Box className="panel-heading">
                <Box>
                  <Typography variant="subtitle1" sx={{ fontWeight: 680 }}>Get started</Typography>
                  <Typography variant="body2" color="text.secondary">Your first steps in CharvixOne</Typography>
                </Box>
                <GroupsOutlined color="primary" />
              </Box>
              <Stack className="starter-list" spacing={1}>
                <StarterItem
                  icon={<BusinessOutlined />}
                  title={company ? 'Company setup complete' : 'Set up your company'}
                  detail={company ? company.name : 'Add your business details'}
                  onClick={company ? undefined : onSetup}
                />
                <StarterItem icon={<MenuBookOutlined />} title="Review your chart of accounts" detail="Your default accounts are ready" onClick={() => setActiveSection('accounts')} />
                <StarterItem icon={<ReceiptLongOutlined />} title="Post a journal entry" detail="Record a balanced transaction" onClick={() => setActiveSection('journals')} />
              </Stack>
              <LinearProgress variant="determinate" value={company ? 33 : 0} className="setup-progress" />
              <Typography className="setup-caption">{company ? 'Company ready · accounting is available' : 'Set up a company to start accounting'}</Typography>
            </Paper>
          </Box>

          <Paper className="dashboard-panel activity-panel" elevation={0}>
            <Box className="panel-heading">
              <Box>
                <Typography variant="subtitle1" sx={{ fontWeight: 680 }}>Recent activity</Typography>
                <Typography variant="body2" color="text.secondary">The latest updates across your workspace</Typography>
              </Box>
              <Button size="small" endIcon={<ArrowForward />} disabled>View all</Button>
            </Box>
            <Box className="activity-empty">
              <Box className="activity-icon"><ReceiptLongOutlined /></Box>
              <Typography variant="body2" sx={{ fontWeight: 620 }}>No activity to show yet</Typography>
              <Typography variant="caption">When you add records, they’ll show up here.</Typography>
            </Box>
          </Paper>

          <Box className="workspace-footer">
            <span>CharvixOne</span>
            <span>Business finance, made clear.</span>
            <Button size="small" onClick={handleLogout} disabled={loggingOut}>
              {loggingOut ? 'Signing out…' : 'Sign out'}
            </Button>
          </Box>
            </>
          ) : company ? (
            isSalesSection(activeSection) ? (
              <SalesWorkspace
                companyId={company.id}
                currencyCode={company.currencyCode}
                section={activeSection}
              />
            ) : (
              <AccountingCore
                companyId={company.id}
                currencyCode={company.currencyCode}
                section={activeSection}
                accountId={activeSection === 'ledger' ? ledgerAccountId : undefined}
                onOpenLedger={(accountId) => {
                  setLedgerAccountId(accountId);
                  setActiveSection('ledger');
                }}
                onBackToAccounts={() => setActiveSection('accounts')}
                onFinancialYearClosed={onFinancialYearClosed}
              />
            )
          ) : (
            <Paper className="accounting-empty-state" elevation={0}>
              <BusinessOutlined />
              <Typography component="h1">Set up your company first</Typography>
              <Typography color="text.secondary">Create a company workspace to open its chart of accounts and accounting reports.</Typography>
              <Button variant="contained" onClick={onSetup}>Set up a company</Button>
            </Paper>
          )}
        </Box>
      </Box>
      <Box component="nav" className="mobile-bottom-nav" aria-label="Primary navigation">
        <ButtonBase className={`mobile-nav-item${activeSection === 'overview' ? ' active' : ''}`} onClick={() => setActiveSection('overview')}><DashboardOutlined /><span>Dashboard</span></ButtonBase>
        <ButtonBase className={`mobile-nav-item${activeSection === 'accounts' ? ' active' : ''}`} onClick={() => setActiveSection('accounts')} disabled={!company}><MenuBookOutlined /><span>Accounts</span></ButtonBase>
        <ButtonBase className={`mobile-nav-item${['customers', 'invoices', 'receivables', 'quotes', 'recurring', 'advances'].includes(activeSection) ? ' active' : ''}`} onClick={(event) => setMobileSalesAnchor(event.currentTarget)} disabled={!company}><ReceiptLongOutlined /><span>Sales</span></ButtonBase>
        <ButtonBase className={`mobile-nav-item${['trialBalance', 'profitAndLoss', 'balanceSheet', 'cashFlow', 'periodClose'].includes(activeSection) ? ' active' : ''}`} onClick={(event) => setMobileReportsAnchor(event.currentTarget)} disabled={!company}><AssessmentOutlined /><span>Reports</span></ButtonBase>
        <ButtonBase className="mobile-nav-item" disabled><AccountCircleOutlined /><span>Profile</span></ButtonBase>
      </Box>
      <Menu
        anchorEl={mobileReportsAnchor}
        open={Boolean(mobileReportsAnchor)}
        onClose={() => setMobileReportsAnchor(null)}
      >
        {navigation
          .filter((item) => isReportSection(item.section))
          .map(({ title, section }) => (
            <MenuItem
              key={title}
              selected={activeSection === section}
              onClick={() => {
                setActiveSection(section);
                setMobileReportsAnchor(null);
              }}
            >
              {title}
            </MenuItem>
          ))}
      </Menu>
      <Menu
        anchorEl={mobileSalesAnchor}
        open={Boolean(mobileSalesAnchor)}
        onClose={() => setMobileSalesAnchor(null)}
      >
        {navigation
          .filter((item) => isSalesSection(item.section))
          .map(({ title, section }) => (
            <MenuItem
              key={section}
              selected={activeSection === section}
              onClick={() => {
                setActiveSection(section);
                setMobileSalesAnchor(null);
              }}
            >
              {title}
            </MenuItem>
          ))}
      </Menu>
    </Box>
  );
}

function MetricCard({ title, icon, value, detail }: { title: string; icon: ReactNode; value: string; detail: string }) {
  return (
    <Paper className="metric-card" elevation={0}>
      <Box className="metric-heading">
        <Typography variant="body2" color="text.secondary">{title}</Typography>
        <Box className="metric-icon">{icon}</Box>
      </Box>
      <Typography className="metric-value">{value}</Typography>
      <Typography className="metric-detail">{detail}</Typography>
    </Paper>
  );
}

function StarterItem({ icon, title, detail, onClick }: { icon: ReactNode; title: string; detail: string; onClick?: () => void }) {
  return (
    <ButtonBase className="starter-item" onClick={onClick}>
      <Box className="starter-icon">{icon}</Box>
      <Box className="starter-copy">
        <Typography variant="body2" sx={{ fontWeight: 620 }}>{title}</Typography>
        <Typography variant="caption">{detail}</Typography>
      </Box>
      <ChevronRight fontSize="small" />
    </ButtonBase>
  );
}
