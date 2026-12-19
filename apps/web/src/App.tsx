import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  AccountBalanceOutlined,
  AccountBalanceWalletOutlined,
  AccountTreeOutlined,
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
  LogoutOutlined,
  MenuBookOutlined,
  MoreHoriz,
  NotificationsNoneOutlined,
  PaymentsOutlined,
  PercentOutlined,
  PointOfSaleOutlined,
  PrecisionManufacturingOutlined,
  ReceiptLongOutlined,
  ShowChartOutlined,
  SettingsOutlined,
  ShoppingCartOutlined,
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
  Tab,
  Tabs,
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
import { PurchasesWorkspace } from './components/PurchasesWorkspace';
import { BankingWorkspace } from './components/BankingWorkspace';
import { InventoryWorkspace } from './components/InventoryWorkspace';
import { TaxCodesWorkspace } from './components/TaxCodesWorkspace';
import { BudgetsWorkspace } from './components/BudgetsWorkspace';
import { FixedAssetsWorkspace } from './components/FixedAssetsWorkspace';
import { ProjectAccountingWorkspace } from './components/ProjectAccountingWorkspace';
import { PayrollWorkspace } from './components/PayrollWorkspace';
import { PersonalFinanceWorkspace } from './components/PersonalFinanceWorkspace';
import { SettingsWorkspace } from './components/SettingsWorkspace';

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
    primary: { main: '#bd4d35', dark: '#9e3b28', light: '#fff0e9' },
    background: { default: '#f3f6fc', paper: '#ffffff' },
    text: { primary: '#18243a', secondary: '#63718a' },
    divider: '#e4eaf3',
    success: { main: '#168568' },
  },
  shape: { borderRadius: 10 },
  typography: {
    fontFamily: '"Segoe UI Variable", "Segoe UI", -apple-system, BlinkMacSystemFont, sans-serif',
    button: { fontWeight: 650, textTransform: 'none', letterSpacing: '.005em' },
    h1: { fontWeight: 720, letterSpacing: '-.045em' },
    h2: { fontWeight: 700, letterSpacing: '-.035em' },
    h3: { fontWeight: 680, letterSpacing: '-.025em' },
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
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(() => (
    window.localStorage.getItem(`charvix-selected-company:${user.id}`)
  ));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showSetup, setShowSetup] = useState(false);

  async function reloadCompanies() {
    const response = await fetch('/v1/companies', { credentials: 'include' });
    if (!response.ok) throw new Error('The financial year closed, but company details could not be refreshed.');
    const loadedCompanies = await response.json() as Company[];
    setCompanies(loadedCompanies);
    const storedCompanyId = window.localStorage.getItem(`charvix-selected-company:${user.id}`);
    const preferredCompany = loadedCompanies.find((item) => item.id === storedCompanyId)
      ?? loadedCompanies[0];
    setSelectedCompanyId(preferredCompany?.id ?? null);
    if (preferredCompany) {
      window.localStorage.setItem(`charvix-selected-company:${user.id}`, preferredCompany.id);
    }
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
        const loadedCompanies = await response.json() as Company[];
        setCompanies(loadedCompanies);
        const storedCompanyId = window.localStorage.getItem(`charvix-selected-company:${user.id}`);
        const preferredCompany = loadedCompanies.find((item) => item.id === storedCompanyId)
          ?? loadedCompanies[0];
        setSelectedCompanyId(preferredCompany?.id ?? null);
        if (preferredCompany) {
          window.localStorage.setItem(`charvix-selected-company:${user.id}`, preferredCompany.id);
        }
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
          setCompanies((existing) => [...(existing ?? []), company]);
          setSelectedCompanyId(company.id);
          window.localStorage.setItem(`charvix-selected-company:${user.id}`, company.id);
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
      companies={companies ?? []}
      company={companies?.find((item) => item.id === selectedCompanyId) ?? null}
      onCompanySelect={(companyId) => {
        setSelectedCompanyId(companyId);
        window.localStorage.setItem(`charvix-selected-company:${user.id}`, companyId);
      }}
      onSetup={() => setShowSetup(true)}
      onLogout={onLogout}
      onFinancialYearClosed={reloadCompanies}
      onCompanyUpdated={(updatedCompany) => setCompanies((existing) => (
        (existing ?? []).map((item) => item.id === updatedCompany.id ? updatedCompany : item)
      ))}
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
  { title: 'Purchases', icon: Inventory2Outlined, section: 'purchases' as const, available: true },
  { title: 'Inventory', icon: Inventory2Outlined, section: 'inventory' as const, available: true },
  { title: 'Budgets', icon: AssessmentOutlined, section: 'budgets' as const, available: true },
  { title: 'Fixed assets', icon: PrecisionManufacturingOutlined, section: 'fixedAssets' as const, available: true },
  { title: 'Projects & cost centres', icon: AccountTreeOutlined, section: 'projectAccounting' as const, available: true },
  { title: 'Payroll', icon: GroupsOutlined, section: 'payroll' as const, available: true },
  { title: 'Personal finances', icon: AccountBalanceWalletOutlined, section: 'personalFinance' as const, available: true },
  { title: 'Banking', icon: AccountBalanceOutlined, section: 'banking' as const, available: true },
  { title: 'Tax codes', icon: PercentOutlined, section: 'taxCodes' as const, available: true },
];

const navigationGroups = [
  { title: 'Accounting', icon: AccountBalanceOutlined, defaultSection: 'accounts' as const, sections: ['accounts', 'journals'] as const },
  { title: 'Sales & Receivables', icon: PointOfSaleOutlined, defaultSection: 'customers' as const, sections: ['customers', 'invoices', 'receivables', 'quotes', 'recurring', 'advances'] as const },
  { title: 'Purchases', icon: ShoppingCartOutlined, defaultSection: 'purchases' as const, sections: ['purchases'] as const },
  { title: 'Operations', icon: Inventory2Outlined, defaultSection: 'inventory' as const, sections: ['inventory', 'budgets', 'fixedAssets', 'projectAccounting', 'payroll'] as const },
  { title: 'Cash & tax', icon: PaymentsOutlined, defaultSection: 'banking' as const, sections: ['banking', 'taxCodes'] as const },
  { title: 'Reports', icon: AssessmentOutlined, defaultSection: 'trialBalance' as const, sections: ['trialBalance', 'profitAndLoss', 'balanceSheet', 'cashFlow', 'periodClose'] as const },
  { title: 'Personal', icon: AccountBalanceWalletOutlined, defaultSection: 'personalFinance' as const, sections: ['personalFinance'] as const },
];

type WorkspaceSection = AccountingSection | SalesSection | 'purchases' | 'inventory' | 'budgets' | 'fixedAssets' | 'projectAccounting' | 'payroll' | 'personalFinance' | 'banking' | 'taxCodes' | 'settings';
type MobileMenuGroup = 'accounting' | 'sales' | 'purchases' | 'modules';

function isSalesSection(section: WorkspaceSection): section is SalesSection {
  return ['customers', 'invoices', 'receivables', 'quotes', 'recurring', 'advances'].includes(section);
}

function Workspace({
  user,
  companies,
  company,
  onCompanySelect,
  onSetup,
  onLogout,
  onFinancialYearClosed,
  onCompanyUpdated,
}: {
  user: AuthUser;
  companies: Company[];
  company: Company | null;
  onCompanySelect: (companyId: string) => void;
  onSetup: () => void;
  onLogout: () => Promise<void>;
  onFinancialYearClosed: () => Promise<void>;
  onCompanyUpdated: (company: Company) => void;
}) {
  const [logoutError, setLogoutError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const [activeSection, setActiveSection] = useState<WorkspaceSection>('overview');
  const workspaceContentRef = useRef<HTMLDivElement>(null);
  const [mobileMenu, setMobileMenu] = useState<{
    group: MobileMenuGroup;
    anchorPosition: { top: number; left: number };
  } | null>(null);
  const [companyMenuAnchor, setCompanyMenuAnchor] = useState<HTMLElement | null>(null);
  const [profileMenuAnchor, setProfileMenuAnchor] = useState<HTMLElement | null>(null);
  const [ledgerAccountId, setLedgerAccountId] = useState<string>();
  const [trialBalance, setTrialBalance] = useState<TrialBalanceRow[] | null>(null);
  const [cashFlow, setCashFlow] = useState<CashFlowReport | null>(null);
  const [cashFlowError, setCashFlowError] = useState('');
  const [reportError, setReportError] = useState('');
  const [chartReady, setChartReady] = useState(!company);
  const firstLetter = user.email.charAt(0).toUpperCase();

  useEffect(() => {
    workspaceContentRef.current?.scrollTo({ top: 0 });
  }, [activeSection]);

  useEffect(() => {
    const timers = new Map<HTMLElement, number>();
    const revealScrollbar = (event: Event) => {
      const scroller = event.target instanceof HTMLElement ? event.target : document.documentElement;
      scroller.classList.add('scrollbar-visible');
      const currentTimer = timers.get(scroller);
      if (currentTimer !== undefined) window.clearTimeout(currentTimer);
      timers.set(scroller, window.setTimeout(() => {
        scroller.classList.remove('scrollbar-visible');
        timers.delete(scroller);
      }, 800));
    };

    document.addEventListener('scroll', revealScrollbar, { capture: true, passive: true });
    return () => {
      document.removeEventListener('scroll', revealScrollbar, true);
      timers.forEach((timer, scroller) => {
        window.clearTimeout(timer);
        scroller.classList.remove('scrollbar-visible');
      });
    };
  }, []);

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
    setProfileMenuAnchor(null);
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

  function selectCompany(companyId: string) {
    onCompanySelect(companyId);
    setActiveSection('overview');
    setCompanyMenuAnchor(null);
    setProfileMenuAnchor(null);
  }

  function openMobileMenu(
    trigger: HTMLElement,
    group: MobileMenuGroup
  ) {
    const bounds = trigger.getBoundingClientRect();
    const menuWidth = Math.min(292, window.innerWidth - 24);
    const center = Math.max(menuWidth / 2 + 12, Math.min(window.innerWidth - menuWidth / 2 - 12, bounds.left + bounds.width / 2));
    setMobileMenu({
      group,
      anchorPosition: { top: Math.max(72, bounds.top - 8), left: center },
    });
  }

  const activeNavigationGroup = navigationGroups.find(
    (group) => group.sections.some((section) => section === activeSection),
  ) ?? (activeSection === 'ledger' ? navigationGroups[0] : null);
  const activeHeaderTitle = activeNavigationGroup?.title
    ?? (activeSection === 'overview' ? 'Dashboard' : 'Settings');
  const ActiveHeaderIcon = activeNavigationGroup?.icon
    ?? (activeSection === 'overview' ? DashboardOutlined : SettingsOutlined);
  const activeTabSection = activeNavigationGroup?.sections.find(
    (section) => section === activeSection,
  ) ?? activeNavigationGroup?.defaultSection;
  const hasWorkspaceModuleToolbar = Boolean(
    activeNavigationGroup && activeNavigationGroup.sections.length > 1 && activeTabSection,
  );

  return (
    <Box className="workspace-layout">
      <a className="workspace-skip-link" href="#workspace-main">Skip to main content</a>
      <Box component="aside" className="workspace-sidebar">
        <Box className="sidebar-brand">
          <BrandMark inverse />
          <Typography variant="h6" sx={{ fontWeight: 750 }}>CharvixOne</Typography>
        </Box>
        <Stack component="nav" aria-label="Workspace navigation" className="sidebar-nav" spacing={0.65}>
          <ButtonBase
            className={`sidebar-link sidebar-link-dashboard${activeSection === 'overview' ? ' selected' : ''}`}
            aria-current={activeSection === 'overview' ? 'page' : undefined}
            onClick={() => setActiveSection('overview')}
          >
            <DashboardOutlined fontSize="small" />
            <span className="sidebar-link-label">Dashboard</span>
          </ButtonBase>
          {navigationGroups.map((group) => {
            const selected = group.sections.some((section) => section === activeSection) ||
              (activeSection === 'ledger' && group.title === 'Accounting');
            const Icon = group.icon;
            return (
              <ButtonBase
                key={group.title}
                className={`sidebar-link sidebar-module-link${selected ? ' selected' : ''}`}
                aria-current={selected ? 'page' : undefined}
                onClick={() => {
                  const section = group.sections.find((item) => item === activeSection) ?? group.defaultSection;
                  setActiveSection(section);
                  workspaceContentRef.current?.scrollTo({ top: 0 });
                }}
              >
                <Icon fontSize="small" />
                <span className="sidebar-link-label">{group.title}</span>
              </ButtonBase>
            );
          })}
        </Stack>
        <Box className="sidebar-bottom">
          <Divider />
          <ButtonBase
            className={`sidebar-link sidebar-settings-link${activeSection === 'settings' ? ' selected' : ''}`}
            aria-current={activeSection === 'settings' ? 'page' : undefined}
            onClick={() => setActiveSection('settings')}
          >
            <SettingsOutlined fontSize="small" />
            <span className="sidebar-link-label">Settings</span>
          </ButtonBase>
        </Box>
      </Box>

      <Box component="main" id="workspace-main" className="workspace-main">
        <Box component="header" className="workspace-topbar">
          <Box className="topbar-breadcrumb" aria-label="Current module">
            <ActiveHeaderIcon className="topbar-module-icon" fontSize="small" />
            <Typography className="topbar-page-title">{activeHeaderTitle}</Typography>
          </Box>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Box className="topbar-date"><CalendarMonthOutlined fontSize="small" /> {new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</Box>
            <IconButton aria-label="Notifications" disabled><NotificationsNoneOutlined /></IconButton>
            <ButtonBase
              className="topbar-company-switcher"
              aria-label={`Current workspace: ${company?.name ?? 'Personal workspace'}. Switch workspace`}
              aria-haspopup="menu"
              aria-expanded={Boolean(companyMenuAnchor)}
              onClick={(event) => setCompanyMenuAnchor(event.currentTarget)}
            >
              <Avatar className="company-avatar"><BusinessOutlined /></Avatar>
              <Box className="topbar-company-details">
                <Typography variant="body2">{company?.name ?? 'Personal workspace'}</Typography>
                <Typography variant="caption">{company ? `${company.currencyCode} · ${company.branchName}` : 'Company setup optional'}</Typography>
              </Box>
              <ExpandMore className={companyMenuAnchor ? 'company-switcher-open' : ''} fontSize="small" />
            </ButtonBase>
            <IconButton
              className="profile-menu-trigger"
              aria-label="Open account and workspace menu"
              aria-haspopup="menu"
              aria-expanded={Boolean(profileMenuAnchor)}
              onClick={(event) => setProfileMenuAnchor(event.currentTarget)}
              size="small"
            >
              <Avatar className="topbar-avatar">{firstLetter}</Avatar>
            </IconButton>
          </Stack>
        </Box>
        <Menu
          anchorEl={companyMenuAnchor}
          open={Boolean(companyMenuAnchor)}
          onClose={() => setCompanyMenuAnchor(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          slotProps={{ paper: { className: 'company-switcher-menu' } }}
        >
          <Typography className="company-switcher-menu-heading">Your workspaces</Typography>
          {companies.map((item) => (
            <MenuItem
              key={item.id}
              selected={item.id === company?.id}
              onClick={() => selectCompany(item.id)}
            >
              <Box className="company-menu-item">
                <Avatar className="company-menu-avatar"><BusinessOutlined /></Avatar>
                <Box>
                  <Typography variant="body2">{item.name}</Typography>
                  <Typography variant="caption">{item.currencyCode} · {item.branchName}</Typography>
                </Box>
              </Box>
            </MenuItem>
          ))}
          {companies.length === 0 && <MenuItem disabled>No company workspaces yet</MenuItem>}
          <Divider className="profile-menu-divider" />
          <MenuItem onClick={() => { setCompanyMenuAnchor(null); onSetup(); }}>
            <BusinessOutlined className="profile-menu-action-icon" />
            <span>Create workspace</span>
          </MenuItem>
        </Menu>
        <Menu
          anchorEl={profileMenuAnchor}
          open={Boolean(profileMenuAnchor)}
          onClose={() => setProfileMenuAnchor(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          slotProps={{ paper: { className: 'profile-menu' } }}
        >
          <Box className="profile-menu-account">
            <Avatar className="profile-menu-avatar">{firstLetter}</Avatar>
            <Box>
              <Typography className="profile-menu-label">Signed in as</Typography>
              <Typography className="profile-menu-email">{user.email}</Typography>
            </Box>
          </Box>
          <Divider className="profile-menu-divider" />
          <MenuItem onClick={() => { setProfileMenuAnchor(null); onSetup(); }}>
            <BusinessOutlined className="profile-menu-action-icon" />
            <span>Create workspace</span>
          </MenuItem>
          <Divider className="profile-menu-divider" />
          <MenuItem className="profile-menu-logout" disabled={loggingOut} onClick={() => void handleLogout()}>
            <LogoutOutlined className="profile-menu-action-icon" />
            <span>{loggingOut ? 'Signing out…' : 'Sign out'}</span>
          </MenuItem>
        </Menu>

        <Box
          ref={workspaceContentRef}
          className={`workspace-content${activeSection === 'personalFinance' ? ' workspace-content-personal' : ''}${hasWorkspaceModuleToolbar ? ' workspace-content-with-module-tabs' : ''}`}
        >
          {logoutError && <Alert severity="error" sx={{ mb: 2 }}>{logoutError}</Alert>}
          {hasWorkspaceModuleToolbar && activeNavigationGroup && activeTabSection && (
            <Box className="workspace-module-toolbar">
              <Box className="workspace-module-tabs">
                <Tabs
                  value={activeTabSection}
                  onChange={(_, value) => {
                    const section = activeNavigationGroup.sections.find((item) => item === value);
                    if (section) setActiveSection(section);
                  }}
                  variant="scrollable"
                  scrollButtons="auto"
                  allowScrollButtonsMobile
                  aria-label={`${activeNavigationGroup.title} pages`}
                >
                  {activeNavigationGroup.sections.map((section) => {
                    const item = navigation.find((entry) => entry.section === section);
                    if (!item) return null;
                    const Icon = item.icon;
                    return (
                      <Tab
                        key={item.section}
                        value={item.section}
                        label={item.title}
                        icon={<Icon fontSize="small" />}
                        iconPosition="start"
                      />
                    );
                  })}
                </Tabs>
              </Box>
            </Box>
          )}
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
              <Button
                size="small"
                variant="outlined"
                startIcon={<ShowChartOutlined />}
                onClick={() => setActiveSection('cashFlow')}
              >
                View report
              </Button>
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
              <Button size="small" variant="outlined" startIcon={<ArrowForward />} disabled>
                View all
              </Button>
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
          </Box>
            </>
          ) : activeSection === 'personalFinance' ? (
            <PersonalFinanceWorkspace />
          ) : activeSection === 'settings' ? (
            <SettingsWorkspace
              company={company}
              onCompanyUpdated={onCompanyUpdated}
              onCreateCompany={onSetup}
              onManageFinancialYear={() => setActiveSection('periodClose')}
            />
          ) : activeSection === 'banking' ? (
            company
              ? <BankingWorkspace companyId={company.id} currencyCode={company.currencyCode} />
              : <CompanyRequiredState title="Banking" onSetup={onSetup} />
          ) : activeSection === 'taxCodes' ? (
            company
              ? <TaxCodesWorkspace companyId={company.id} currencyCode={company.currencyCode} />
              : <CompanyRequiredState title="Tax codes" onSetup={onSetup} />
          ) : company ? (
            activeSection === 'purchases' ? (
              <PurchasesWorkspace
                companyId={company.id}
                currencyCode={company.currencyCode}
              />
            ) : activeSection === 'inventory' ? (
              <InventoryWorkspace companyId={company.id} currencyCode={company.currencyCode} />
            ) : activeSection === 'budgets' ? (
              <BudgetsWorkspace companyId={company.id} currencyCode={company.currencyCode} />
            ) : activeSection === 'fixedAssets' ? (
              <FixedAssetsWorkspace companyId={company.id} currencyCode={company.currencyCode} />
            ) : activeSection === 'projectAccounting' ? (
              <ProjectAccountingWorkspace companyId={company.id} currencyCode={company.currencyCode} />
            ) : activeSection === 'payroll' ? (
              <PayrollWorkspace companyId={company.id} currencyCode={company.currencyCode} />
            ) : isSalesSection(activeSection) ? (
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
            <CompanyRequiredState title={activeHeaderTitle} onSetup={onSetup} />
          )}
        </Box>
      </Box>
      <Box component="nav" className="mobile-bottom-nav" aria-label="Primary navigation">
        <ButtonBase className={`mobile-nav-item${activeSection === 'overview' ? ' active' : ''}`} onClick={() => setActiveSection('overview')}><DashboardOutlined /><span>Dashboard</span></ButtonBase>
        <ButtonBase className={`mobile-nav-item${['accounts', 'journals'].includes(activeSection) ? ' active' : ''}`} onClick={(event) => openMobileMenu(event.currentTarget, 'accounting')} disabled={!company}><MenuBookOutlined /><span>Accounting</span></ButtonBase>
        <ButtonBase className={`mobile-nav-item${isSalesSection(activeSection) ? ' active' : ''}`} onClick={(event) => openMobileMenu(event.currentTarget, 'sales')} disabled={!company}><ReceiptLongOutlined /><span>Sales</span></ButtonBase>
        <ButtonBase className={`mobile-nav-item${activeSection === 'purchases' ? ' active' : ''}`} onClick={(event) => openMobileMenu(event.currentTarget, 'purchases')} disabled={!company}><Inventory2Outlined /><span>Purchases</span></ButtonBase>
        <ButtonBase className={`mobile-nav-item${['inventory', 'budgets', 'fixedAssets', 'projectAccounting', 'payroll', 'personalFinance', 'banking', 'taxCodes', 'trialBalance', 'profitAndLoss', 'balanceSheet', 'cashFlow', 'periodClose', 'settings'].includes(activeSection) ? ' active' : ''}`} onClick={(event) => openMobileMenu(event.currentTarget, 'modules')}><MoreHoriz /><span>More</span></ButtonBase>
      </Box>
      <Menu
        className="mobile-nav-menu"
        anchorReference="anchorPosition"
        anchorPosition={mobileMenu?.anchorPosition ?? undefined}
        open={Boolean(mobileMenu)}
        onClose={() => setMobileMenu(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        slotProps={{ paper: { sx: { maxHeight: 'min(70vh, 560px)', width: 'min(292px, calc(100vw - 24px))' } } }}
      >
        {(mobileMenu?.group === 'modules'
          ? navigationGroups.filter((group) => group.title !== 'Accounting' && group.title !== 'Sales & Receivables' && group.title !== 'Purchases')
          : navigationGroups.filter((group) => group.title === (
            mobileMenu?.group === 'sales'
              ? 'Sales & Receivables'
              : mobileMenu?.group === 'purchases'
                ? 'Purchases'
                : 'Accounting'
          ))
        ).map((group) => (
          <Box key={group.title} className="mobile-nav-menu-group">
            <Typography className="mobile-nav-menu-heading">{group.title}</Typography>
            {group.sections.map((section) => {
              const item = navigation.find((entry) => entry.section === section);
              if (!item) return null;
              const Icon = item.icon;
              return (
                <MenuItem
                  key={item.section}
                  selected={activeSection === item.section}
                  onClick={() => {
                    setActiveSection(item.section);
                    setMobileMenu(null);
                  }}
                >
                  <Box className="mobile-nav-menu-icon"><Icon fontSize="small" /></Box>
                  <span>{item.title}</span>
                </MenuItem>
              );
            })}
          </Box>
        ))}
        {mobileMenu?.group === 'modules' && (
          <Box className="mobile-nav-menu-group">
            <Typography className="mobile-nav-menu-heading">Workspace</Typography>
            <MenuItem
              selected={activeSection === 'settings'}
              onClick={() => { setActiveSection('settings'); setMobileMenu(null); }}
            >
              <Box className="mobile-nav-menu-icon"><SettingsOutlined fontSize="small" /></Box>
              <span>Settings</span>
            </MenuItem>
          </Box>
        )}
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

function CompanyRequiredState({ title, onSetup }: { title: string; onSetup: () => void }) {
  return (
    <Paper className="accounting-empty-state" elevation={0}>
      <BusinessOutlined />
      <Typography component="h1">Set up your company first</Typography>
      <Typography color="text.secondary">Create a company workspace to open {title.toLowerCase()}.</Typography>
      <Button variant="contained" startIcon={<BusinessOutlined />} onClick={onSetup}>Set up a company</Button>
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
