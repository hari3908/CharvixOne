import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  Bell,
  BookOpen,
  Building2,
  CalendarDays,
  CalendarClock,
  Check,
  ChevronDown,
  CircleHelp,
  Clock3,
  Download,
  FileText,
  LayoutDashboard,
  Landmark,
  Menu,
  MoreHorizontal,
  Pencil,
  Plus,
  ReceiptText,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Users,
  WalletCards,
  X,
} from 'lucide-react'
import AuthScreen, { type AuthView } from './AuthScreen'
import './App.css'

type PageId =
  | 'dashboard'
  | 'vouchers'
  | 'ledgers'
  | 'sales'
  | 'purchases'
  | 'banking'
  | 'reports'
  | 'companies'
  | 'settings'

type VoucherStatus = 'Draft' | 'Pending' | 'Sample'
type Voucher = {
  number: string
  description: string
  party: string
  date: string
  amount: number
  type: string
  status: VoucherStatus
}

type CompanyRecord = {
  name: string
  suffix: string
  initials: string
  industry: string
  fy: string
  color: string
  currency: string
  country: string
  address: string
}

const navigation: { id: PageId; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { id: 'vouchers', label: 'Vouchers', icon: FileText },
  { id: 'ledgers', label: 'Masters', icon: BookOpen },
  { id: 'sales', label: 'Sales', icon: ShoppingBag },
  { id: 'purchases', label: 'Purchases', icon: WalletCards },
  { id: 'banking', label: 'Bank & cash', icon: Landmark },
  { id: 'reports', label: 'Reports', icon: Activity },
]

const initialVouchers: Voucher[] = [
  { number: 'PV-2025-041', description: 'Office rent · May', party: 'Apex Properties', date: '18 May 2025', amount: 42000, type: 'Payment', status: 'Sample' },
  { number: 'SV-2025-118', description: 'Consulting services', party: 'Northstar Labs', date: '18 May 2025', amount: 86500, type: 'Sales', status: 'Pending' },
  { number: 'RV-2025-083', description: 'Invoice settlement', party: 'Bluebird Retail', date: '17 May 2025', amount: 125000, type: 'Receipt', status: 'Sample' },
  { number: 'JV-2025-026', description: 'Monthly depreciation', party: 'Fixed assets', date: '16 May 2025', amount: 18750, type: 'Journal', status: 'Draft' },
  { number: 'CV-2025-019', description: 'Cash deposited', party: 'HDFC Bank · 4821', date: '15 May 2025', amount: 35000, type: 'Contra', status: 'Sample' },
]

const initialLedgerRows = [
  { name: 'HDFC Current Account', group: 'Bank Accounts', code: '1001', balance: 842650, nature: 'Debit' },
  { name: 'Cash in Hand', group: 'Cash-in-hand', code: '1002', balance: 18450, nature: 'Debit' },
  { name: 'Northstar Labs', group: 'Sundry Debtors', code: '1204', balance: 86500, nature: 'Debit' },
  { name: 'Apex Properties', group: 'Sundry Creditors', code: '2108', balance: 42000, nature: 'Credit' },
  { name: 'Professional Services', group: 'Direct Income', code: '4002', balance: 486000, nature: 'Credit' },
  { name: 'Office & Admin Expenses', group: 'Indirect Expenses', code: '5103', balance: 128400, nature: 'Debit' },
]

const invoiceRows = [
  { number: 'INV-2025-118', party: 'Northstar Labs', date: '18 May 2025', due: '01 Jun 2025', amount: 86500, status: 'Awaiting payment' },
  { number: 'INV-2025-117', party: 'Bluebird Retail', date: '16 May 2025', due: '30 May 2025', amount: 125000, status: 'Part-paid' },
  { number: 'INV-2025-116', party: 'Juniper Works', date: '14 May 2025', due: '28 May 2025', amount: 47200, status: 'Overdue' },
]

const purchaseRows = [
  { number: 'BILL-2025-072', party: 'Apex Properties', date: '18 May 2025', due: '01 Jun 2025', amount: 42000, status: 'Due soon' },
  { number: 'BILL-2025-071', party: 'Paper & Co.', date: '16 May 2025', due: '30 May 2025', amount: 12800, status: 'Awaiting payment' },
  { number: 'BILL-2025-070', party: 'Cloudnine Hosting', date: '13 May 2025', due: '27 May 2025', amount: 9600, status: 'Paid' },
]

const accountGroupRows = [
  { name: 'Capital Account', category: 'Equity', nature: 'Credit', ledgers: 3 },
  { name: 'Current Assets', category: 'Assets', nature: 'Debit', ledgers: 8 },
  { name: 'Bank Accounts', category: 'Assets', nature: 'Debit', ledgers: 3 },
  { name: 'Sundry Debtors', category: 'Assets', nature: 'Debit', ledgers: 18 },
  { name: 'Fixed Assets', category: 'Assets', nature: 'Debit', ledgers: 6 },
  { name: 'Sundry Creditors', category: 'Liabilities', nature: 'Credit', ledgers: 12 },
  { name: 'Direct Income', category: 'Income', nature: 'Credit', ledgers: 5 },
  { name: 'Indirect Expenses', category: 'Expenses', nature: 'Debit', ledgers: 11 },
]

const initialCostCentres = [
  { name: 'Bengaluru Office', code: 'CC-001', manager: 'Arjun Shah', ledgers: 12, status: 'Active' },
  { name: 'Product & Engineering', code: 'CC-002', manager: 'Meera Kapoor', ledgers: 8, status: 'Active' },
  { name: 'Client Services', code: 'CC-003', manager: 'Rohan Das', ledgers: 6, status: 'Active' },
]

const customerRows = [
  { name: 'Northstar Labs', contact: 'finance@northstar.example', phone: '+91 80 5550 0182', balance: 86500, status: 'Active' },
  { name: 'Bluebird Retail', contact: 'accounts@bluebird.example', phone: '+91 80 5550 0134', balance: 125000, status: 'Active' },
  { name: 'Juniper Works', contact: 'billing@juniper.example', phone: '+91 80 5550 0146', balance: 47200, status: 'Active' },
  { name: 'Cedar Systems', contact: 'payables@cedar.example', phone: '+91 80 5550 0161', balance: 0, status: 'Active' },
]

const supplierRows = [
  { name: 'Apex Properties', contact: 'accounts@apex.example', phone: '+91 80 5550 0210', balance: 42000, status: 'Active' },
  { name: 'Paper & Co.', contact: 'billing@paperco.example', phone: '+91 80 5550 0222', balance: 12800, status: 'Active' },
  { name: 'Cloudnine Hosting', contact: 'finance@cloudnine.example', phone: '+91 80 5550 0241', balance: 9600, status: 'Active' },
  { name: 'Metro Office Supply', contact: 'accounts@metro.example', phone: '+91 80 5550 0256', balance: 0, status: 'Active' },
]

const initialSalesNotes = [
  { number: 'CN-2025-014', party: 'Bluebird Retail', date: '12 May 2025', amount: 6400, status: 'Sample' },
  { number: 'CN-2025-013', party: 'Juniper Works', date: '08 May 2025', amount: 2850, status: 'Draft' },
]

const initialPurchaseNotes = [
  { number: 'DN-2025-009', party: 'Paper & Co.', date: '12 May 2025', amount: 6400, status: 'Sample' },
  { number: 'DN-2025-008', party: 'Apex Properties', date: '08 May 2025', amount: 2850, status: 'Draft' },
]

const initialCompanies: CompanyRecord[] = [
  { name: 'Charvix Technologies', suffix: 'Pvt. Ltd.', initials: 'CT', industry: 'Technology & consulting', fy: '2025–26', color: 'company-blue', currency: 'INR', country: 'India', address: '12, Crescent Road, Bengaluru, Karnataka 560001' },
  { name: 'Charvix Design Studio', suffix: 'LLP', initials: 'CD', industry: 'Design services', fy: '2025–26', color: 'company-violet', currency: 'INR', country: 'India', address: '48, Indiranagar, Bengaluru, Karnataka 560038' },
]

const formatMoney = (amount: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount)

function App() {
  const [authComplete, setAuthComplete] = useState(false)
  const [authView, setAuthView] = useState<AuthView>('login')
  const [page, setPage] = useState<PageId>('dashboard')
  const [company, setCompany] = useState('Charvix Technologies')
  const [companies, setCompanies] = useState(initialCompanies)
  const [financialYear, setFinancialYear] = useState('2025–26')
  const [ledgers, setLedgers] = useState(initialLedgerRows)
  const [costCentres, setCostCentres] = useState(initialCostCentres)
  const [search, setSearch] = useState('')
  const [vouchers, setVouchers] = useState(initialVouchers)
  const [voucherModal, setVoucherModal] = useState(false)
  const [companyModal, setCompanyModal] = useState(false)
  const [ledgerModal, setLedgerModal] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [toast, setToast] = useState('')
  const searchInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchInput.current?.focus()
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [])

  const filteredVouchers = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return vouchers
    return vouchers.filter((row) =>
      [row.number, row.description, row.party, row.type, row.status]
        .join(' ')
        .toLowerCase()
        .includes(query),
    )
  }, [search, vouchers])

  const showToast = (message: string) => {
    setToast(message)
    window.setTimeout(() => setToast(''), 2600)
  }

  const activePage = navigation.find((item) => item.id === page)?.label
    ?? (page === 'companies' ? 'Company & users' : 'Settings')
  const selectedCompany = companies.find((item) => item.name === company)
  const companyLegalName = [selectedCompany?.name ?? company, selectedCompany?.suffix]
    .filter(Boolean)
    .join(' ')

  const changePage = (nextPage: PageId) => {
    setPage(nextPage)
    setSearch('')
    setSidebarOpen(false)
  }

  const exportCsv = (rows = filteredVouchers) => {
    const csv = [
      ['Number', 'Description', 'Party', 'Date', 'Type', 'Amount (INR)', 'Display status'],
      ...rows.map((row) => [row.number, row.description, row.party, row.date, row.type, row.amount, row.status]),
    ]
      .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
      .join('\r\n')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    link.download = 'charvix-demo-vouchers.csv'
    link.click()
    URL.revokeObjectURL(link.href)
  }

  if (!authComplete) {
    return (
      <AuthScreen
        view={authView}
        onViewChange={setAuthView}
        onEnterDemo={(selectedCompany) => {
          if (selectedCompany) setCompany(selectedCompany)
          setAuthComplete(true)
        }}
      />
    )
  }

  return (
    <div className="app-shell">
      {sidebarOpen && <button className="mobile-backdrop" aria-label="Close menu" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}>
        <div className="brand">
          <div className="brand-mark">C</div>
          <div className="brand-name">CharvixONE<span>FINANCE</span></div>
          <button className="sidebar-close icon-button" aria-label="Close menu" onClick={() => setSidebarOpen(false)}><X size={18} /></button>
        </div>

        <div className="sidebar-navigation">
          <div className="workspace-label">WORKSPACE</div>
          <button className="workspace-select" onClick={() => changePage('companies')}>
            <span className="workspace-avatar">CT</span>
            <span className="workspace-copy"><strong>{company}</strong><small>Business workspace</small></span>
            <ChevronDown size={15} />
          </button>

          <div className="nav-section-label">MENU</div>
          <nav className="primary-nav" aria-label="Main navigation">
            {navigation.map(({ id, label, icon: Icon }) => (
              <button key={id} className={`nav-item ${page === id ? 'nav-active' : ''}`} onClick={() => changePage(id)}>
                <Icon size={18} strokeWidth={1.8} /><span>{label}</span>
                {id === 'vouchers' && <span className="nav-count">5</span>}
              </button>
            ))}
          </nav>

          <div className="sidebar-divider" />
          <div className="nav-section-label">WORKSPACE</div>
          <nav className="primary-nav" aria-label="Workspace navigation">
            <button className={`nav-item ${page === 'companies' ? 'nav-active' : ''}`} onClick={() => changePage('companies')}><Building2 size={18} strokeWidth={1.8} /><span>Company & users</span></button>
            <button className={`nav-item ${page === 'settings' ? 'nav-active' : ''}`} onClick={() => changePage('settings')}><Settings size={18} strokeWidth={1.8} /><span>Settings</span></button>
          </nav>
        </div>

        <div className="sidebar-bottom">
          <div className="help-card">
            <div className="help-icon"><CircleHelp size={17} /></div>
            <strong>Need a hand?</strong>
            <p>Explore guides to get started with your books.</p>
            <button onClick={() => showToast('Help guides are part of the demo prototype.')}>Visit help centre <ArrowRight size={14} /></button>
          </div>
          <button className="profile-button" onClick={() => changePage('settings')}>
            <span className="profile-avatar">AS</span>
            <span className="profile-copy"><strong>Arjun Shah</strong><small>Workspace admin</small></span>
            <MoreHorizontal size={19} />
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <button className="mobile-menu icon-button" aria-label="Open menu" onClick={() => setSidebarOpen(true)}><Menu size={20} /></button>
          <div className="breadcrumb"><span>Workspace</span><span className="crumb-slash">/</span><strong>{activePage}</strong></div>
          <div className="topbar-actions">
            <label className="search-box">
              <Search size={16} />
              <input ref={searchInput} aria-label="Search current view" placeholder="Search this view..." value={search} onChange={(event) => setSearch(event.target.value)} />
              <kbd>⌘ K</kbd>
            </label>
            <button className="icon-button notification-button" aria-label="Notifications" onClick={() => setNotificationsOpen(!notificationsOpen)}>
              <Bell size={18} /><span className="notification-dot" />
            </button>
            {notificationsOpen && <div className="notification-popover"><strong>You're all caught up</strong><p>New activity and reminders will appear here.</p><span>DEMO WORKSPACE</span></div>}
            <div className="topbar-divider" />
            <label className="year-select"><CalendarDays size={15} /><select aria-label="Financial year" value={financialYear} onChange={(event) => setFinancialYear(event.target.value)}><option>2025–26</option><option>2024–25</option><option>2023–24</option></select><ChevronDown size={13} /></label>
          </div>
        </header>

        <div className="content-area">
          <div className="demo-banner"><span className="demo-dot" /><span><strong>Demo workspace</strong> · All figures are sample data. No accounting entries are being recorded.</span><button aria-label="Dismiss demo notice" onClick={(event) => event.currentTarget.parentElement?.remove()}><X size={15} /></button></div>
          {page === 'dashboard' && <Dashboard companyLegalName={companyLegalName} financialYear={financialYear} onCreate={() => setVoucherModal(true)} onNavigate={changePage} onRowAction={showToast} vouchers={vouchers.slice(0, 4)} />}
          {page === 'vouchers' && <VoucherPage vouchers={filteredVouchers} onCreate={() => setVoucherModal(true)} onExport={exportCsv} onRowAction={showToast} search={search} />}
          {page === 'ledgers' && <MastersPage search={search} companyName={companyLegalName} financialYear={financialYear} ledgers={ledgers} costCentres={costCentres} onAddLedger={() => setLedgerModal(true)} onEditLedger={(updated) => setLedgers((current) => current.map((ledger) => ledger.code === updated.code ? updated : ledger))} onAddCostCentre={(item) => setCostCentres((current) => [...current, item])} onAction={showToast} />}
          {page === 'sales' && <InvoicesPage kind="sales" search={search} onAction={(message) => showToast(message)} />}
          {page === 'purchases' && <InvoicesPage kind="purchases" search={search} onAction={(message) => showToast(message)} />}
          {page === 'banking' && <BankingPage onAction={showToast} />}
          {page === 'reports' && <ReportsPage company={company} financialYear={financialYear} onCompanyChange={setCompany} onFinancialYearChange={setFinancialYear} onAction={showToast} />}
          {page === 'companies' && <CompaniesPage company={company} companies={companies} onSelect={setCompany} onAdd={() => setCompanyModal(true)} onAction={showToast} />}
          {page === 'settings' && <SettingsPage companyName={companyLegalName} financialYear={financialYear} onFinancialYearChange={setFinancialYear} onNotify={showToast} />}
        </div>
      </main>
      {voucherModal && <VoucherModal onClose={() => setVoucherModal(false)} onSave={(voucher) => { setVouchers((current) => [voucher, ...current]); setVoucherModal(false); showToast('Demo draft added to this session only.') }} />}
      {companyModal && <CompanyModal onClose={() => setCompanyModal(false)} onSave={(newCompany) => { setCompanies((current) => [...current, newCompany]); setCompany(newCompany.name); setCompanyModal(false); showToast('Demo company added to this session only.') }} />}
      {ledgerModal && <LedgerModal onClose={() => setLedgerModal(false)} onSave={(newLedger) => { setLedgers((current) => [newLedger, ...current]); setLedgerModal(false); showToast('Demo ledger added to this session only.') }} />}
      {toast && <div className="toast"><Check size={16} />{toast}</div>}
    </div>
  )
}

function PageHeading({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: React.ReactNode }) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action && <div className="heading-action">{action}</div>}</div>
}

function Dashboard({ companyLegalName, financialYear, onCreate, onNavigate, onRowAction, vouchers }: { companyLegalName: string; financialYear: string; onCreate: () => void; onNavigate: (page: PageId) => void; onRowAction: (message: string) => void; vouchers: Voucher[] }) {
  const [chartRange, setChartRange] = useState('Last 6 months')
  return (
    <>
      <PageHeading eyebrow="SUNDAY, 18 MAY 2025" title="Good morning, Arjun" description="Here’s what’s happening with your books today." action={<button className="button button-primary" onClick={onCreate}><Plus size={16} /> New voucher</button>} />
      <section className="overview-row">
        <div className="company-context"><span className="context-icon"><Building2 size={17} /></span><span><small>COMPANY</small><strong>{companyLegalName}</strong></span><span className="context-separator" /><span><small>FINANCIAL YEAR</small><strong>{financialYear}</strong></span></div>
        <span className="as-of"><Clock3 size={14} /> Updated just now</span>
      </section>
      <section className="metrics-grid" aria-label="Sample financial summary">
        <MetricCard label="Cash & bank" amount="₹8,61,100" change="+4.8%" tone="green" icon={<Banknote size={18} />} detail="vs. last month" />
        <MetricCard label="Receivables" amount="₹2,58,700" change="12 invoices" tone="blue" icon={<ArrowDownLeft size={18} />} detail="₹86,500 overdue" />
        <MetricCard label="Payables" amount="₹1,14,400" change="8 bills" tone="orange" icon={<ArrowUpRight size={18} />} detail="₹42,000 due soon" />
        <MetricCard label="Income this month" amount="₹4,86,000" change="+12.6%" tone="purple" icon={<Activity size={18} />} detail="vs. last month" />
        <MetricCard label="Expenses this month" amount="₹2,18,450" change="+6.2%" tone="red" icon={<ArrowUpRight size={18} />} detail="vs. last month" />
      </section>

      <section className="dashboard-grid">
        <div className="panel cashflow-panel">
          <div className="panel-heading"><div><h2>Cash flow</h2><p>Income and expenses over time</p></div><label className="select-button"><select aria-label="Cash flow chart range" value={chartRange} onChange={(event) => setChartRange(event.target.value)}><option>Last 6 months</option><option>Last 3 months</option><option>This financial year</option></select><ChevronDown size={14} /></label></div>
          <div className="chart-legend"><span><i className="legend-income" /> Income</span><span><i className="legend-expense" /> Expenses</span></div>
          <div className="chart-wrap">
            <div className="chart-y-labels"><span>₹6L</span><span>₹4L</span><span>₹2L</span><span>₹0</span></div>
            <div className="chart">
              <div className="chart-gridlines"><i /><i /><i /><i /></div>
              {[
                ['Jan', 56, 35], ['Feb', 72, 39], ['Mar', 60, 42], ['Apr', 83, 54], ['May', 76, 43], ['Jun', 92, 48],
              ].map(([month, income, expenses]) => <div className="chart-column" key={month}><div className="bar-stack"><i className="bar-income" style={{ height: `${income}%` }} /><i className="bar-expense" style={{ height: `${expenses}%` }} /></div><span>{month}</span></div>)}
            </div>
          </div>
          <div className="chart-note">Sample overview · Values shown in INR</div>
        </div>

        <div className="panel attention-panel">
          <div className="panel-heading"><div><h2>Needs your attention</h2><p>A few things to review</p></div><button className="icon-button subtle-button" aria-label="More attention options" onClick={() => onRowAction('Attention reminders are based on illustrative sample data.')}><MoreHorizontal size={19} /></button></div>
          <button className="attention-item" onClick={() => onNavigate('sales')}><span className="attention-symbol overdue-symbol"><Clock3 size={16} /></span><span><strong>3 overdue invoices</strong><small>Follow up on pending payments</small></span><b>₹1,24,500</b></button>
          <button className="attention-item" onClick={() => onNavigate('purchases')}><span className="attention-symbol due-symbol"><CalendarDays size={16} /></span><span><strong>2 bills due this week</strong><small>Keep your suppliers in the loop</small></span><b>₹54,800</b></button>
          <button className="attention-item" onClick={() => onNavigate('vouchers')}><span className="attention-symbol review-symbol"><FileText size={16} /></span><span><strong>1 voucher to review</strong><small>Waiting for your approval</small></span><b>Review <ArrowRight size={13} /></b></button>
          <div className="attention-footer"><ShieldCheck size={15} /> Reminders are based on sample data</div>
        </div>
      </section>

      <section className="panel recent-panel">
        <div className="panel-heading"><div><h2>Recent vouchers</h2><p>Your latest activity at a glance</p></div><button className="text-button" onClick={() => onNavigate('vouchers')}>View all <ArrowRight size={14} /></button></div>
        <VoucherTable vouchers={vouchers} compact onRowAction={onRowAction} />
      </section>
      <section className="panel activity-panel">
        <div className="panel-heading"><div><h2>Recent activity</h2><p>Sample activity from this workspace</p></div><span className="sample-context"><ShieldCheck size={14} /> Demo activity</span></div>
        <div className="activity-list">
          <div className="activity-entry"><span className="activity-icon activity-voucher"><FileText size={15} /></span><span><strong>Arjun Shah created a payment voucher</strong><small>PV-2025-041 · Office rent · May</small></span><time>10 min ago</time></div>
          <div className="activity-entry"><span className="activity-icon activity-invoice"><ReceiptText size={15} /></span><span><strong>Sales invoice is awaiting review</strong><small>SV-2025-118 · Northstar Labs</small></span><time>42 min ago</time></div>
          <div className="activity-entry"><span className="activity-icon activity-company"><Building2 size={15} /></span><span><strong>Meera Kapoor updated a ledger</strong><small>Professional Services · Direct Income</small></span><time>Yesterday</time></div>
        </div>
      </section>
    </>
  )
}

function MetricCard({ label, amount, change, tone, icon, detail }: { label: string; amount: string; change: string; tone: string; icon: React.ReactNode; detail: string }) {
  return <article className="metric-card"><div className="metric-top"><span>{label}</span><span className={`metric-icon ${tone}`}>{icon}</span></div><strong className="metric-amount">{amount}</strong><div className="metric-bottom"><span className={`metric-change ${tone}`}>{change}</span><span>{detail}</span></div></article>
}

function VoucherPage({ vouchers, onCreate, onExport, onRowAction, search }: { vouchers: Voucher[]; onCreate: () => void; onExport: (rows: Voucher[]) => void; onRowAction: (message: string) => void; search: string }) {
  const [statusFilter, setStatusFilter] = useState<'All' | VoucherStatus>('All')
  const visibleVouchers = statusFilter === 'All' ? vouchers : vouchers.filter((row) => row.status === statusFilter)
  return <>
    <PageHeading eyebrow="ACCOUNTING" title="Vouchers" description="Create and review the activity in your books." action={<button className="button button-primary" onClick={onCreate}><Plus size={16} /> New voucher</button>} />
    <div className="list-toolbar"><div className="tab-list"><button className={statusFilter === 'All' ? 'tab-active' : ''} onClick={() => setStatusFilter('All')}>All vouchers <span>{vouchers.length}</span></button><button className={statusFilter === 'Draft' ? 'tab-active' : ''} onClick={() => setStatusFilter('Draft')}>Drafts <span>{vouchers.filter((row) => row.status === 'Draft').length}</span></button><button className={statusFilter === 'Pending' ? 'tab-active' : ''} onClick={() => setStatusFilter('Pending')}>Needs review <span>{vouchers.filter((row) => row.status === 'Pending').length}</span></button><button className={statusFilter === 'Sample' ? 'tab-active' : ''} onClick={() => setStatusFilter('Sample')}>Samples <span>{vouchers.filter((row) => row.status === 'Sample').length}</span></button></div><div className="toolbar-actions"><button className="button button-outline" onClick={() => onExport(visibleVouchers)}><Download size={15} /> Export CSV</button></div></div>
    <div className="panel table-panel"><div className="table-caption"><strong>{search ? `${visibleVouchers.length} matching vouchers` : 'Recent activity'}</strong><span>Sample data · 18 May 2025</span></div><VoucherTable vouchers={visibleVouchers} onRowAction={onRowAction} /></div>
    <div className="prototype-note"><ShieldCheck size={16} /><span><strong>Prototype only.</strong> Sample vouchers are for display. Saving a new voucher adds a temporary demo draft to this browser session; it does not post accounting entries.</span></div>
  </>
}

function VoucherTable({ vouchers, compact = false, onRowAction }: { vouchers: Voucher[]; compact?: boolean; onRowAction?: (message: string) => void }) {
  if (!vouchers.length) return <div className="empty-state"><Search size={21} /><strong>No matching vouchers</strong><span>Try a different search term.</span></div>
  return <div className={`table-scroll ${compact ? 'compact-table' : ''}`}><table><thead><tr><th>VOUCHER</th><th>PARTICULARS</th><th>DATE</th><th>TYPE</th><th className="align-right">AMOUNT</th><th>STATUS</th><th aria-label="Actions" /></tr></thead><tbody>{vouchers.map((row) => <tr key={row.number}><td><strong className="voucher-number">{row.number}</strong></td><td><span className="table-primary">{row.description}</span><small className="table-secondary">{row.party}</small></td><td>{row.date}</td><td><span className="type-pill">{row.type}</span></td><td className="align-right amount-cell">{formatMoney(row.amount)}</td><td><StatusBadge status={row.status} /></td><td><button className="row-more" aria-label={`More options for ${row.number}`} onClick={() => onRowAction?.(`${row.number} is sample-only and cannot be opened from a live ledger.`)}><MoreHorizontal size={18} /></button></td></tr>)}</tbody></table></div>
}

function StatusBadge({ status }: { status: string }) {
  const cls = status.toLowerCase().replaceAll(' ', '-')
  return <span className={`status-badge status-${cls}`}><i />{status}</span>
}

function MastersPage({ search, companyName, financialYear, ledgers, costCentres, onAddLedger, onEditLedger, onAddCostCentre, onAction }: { search: string; companyName: string; financialYear: string; ledgers: typeof initialLedgerRows; costCentres: typeof initialCostCentres; onAddLedger: () => void; onEditLedger: (ledger: (typeof initialLedgerRows)[number]) => void; onAddCostCentre: (item: (typeof initialCostCentres)[number]) => void; onAction: (message: string) => void }) {
  const [activeTab, setActiveTab] = useState<'Ledgers' | 'Account groups' | 'Cost centres' | 'Opening balances'>('Ledgers')
  const [query, setQuery] = useState('')
  const [costCentreModal, setCostCentreModal] = useState(false)
  const [ledgerToEdit, setLedgerToEdit] = useState<(typeof initialLedgerRows)[number] | null>(null)
  const [openingBalances, setOpeningBalances] = useState<Record<string, string>>({})
  const [openingSaved, setOpeningSaved] = useState(false)
  const matchesSearch = (text: string) => [search, query].filter(Boolean).every((term) => text.toLowerCase().includes(term.trim().toLowerCase()))
  const visibleLedgers = ledgers.filter((row) => matchesSearch(`${row.name} ${row.group} ${row.code}`))
  const visibleGroups = accountGroupRows.filter((row) => matchesSearch(`${row.name} ${row.category}`))
  const visibleCostCentres = costCentres.filter((row) => matchesSearch(`${row.name} ${row.code} ${row.manager}`))
  const openingDebitTotal = visibleLedgers.reduce((total, row) => total + Number(openingBalances[`${row.code}-debit`] || 0), 0)
  const openingCreditTotal = visibleLedgers.reduce((total, row) => total + Number(openingBalances[`${row.code}-credit`] || 0), 0)
  const hasOpeningValues = Object.values(openingBalances).some((amount) => amount !== '')
  const tabs = ['Ledgers', 'Account groups', 'Cost centres', 'Opening balances'] as const
  const title = activeTab === 'Ledgers' ? 'Ledgers' : activeTab
  const onSaveBalances = () => {
    if (!hasOpeningValues || openingDebitTotal !== openingCreditTotal) {
      setOpeningSaved(false)
      return
    }
    setOpeningSaved(true)
  }

  return <>
    <PageHeading eyebrow="ACCOUNTING MASTERS" title={title} description="Manage accounts and the dimensions used to organise your books." action={activeTab === 'Ledgers' ? <button className="button button-primary" onClick={onAddLedger}><Plus size={16} /> Add ledger</button> : activeTab === 'Cost centres' ? <button className="button button-primary" onClick={() => setCostCentreModal(true)}><Plus size={16} /> Add cost centre</button> : activeTab === 'Account groups' ? <button className="button button-primary" onClick={() => onAction('Account group creation is a static preview in this prototype.')}><Plus size={16} /> Add group</button> : <button className="button button-primary" onClick={onSaveBalances}><Check size={15} /> Save demo balances</button>} />
    <div className="metrics-strip"><div><span>All ledgers</span><strong>{ledgers.length}</strong></div><div><span>Account groups</span><strong>{accountGroupRows.length}</strong></div><div><span>Cost centres</span><strong>{costCentres.length}</strong></div><div><span>Financial year</span><strong>{financialYear}</strong></div></div>
    <div className="master-tabs" role="tablist" aria-label="Accounting masters">{tabs.map((tab) => <button key={tab} role="tab" aria-selected={activeTab === tab} className={activeTab === tab ? 'master-tab active' : 'master-tab'} onClick={() => setActiveTab(tab)}>{tab}{tab === 'Ledgers' && <span>{ledgers.length}</span>}</button>)}</div>
    <div className="panel table-panel">
      <div className="list-toolbar embedded-toolbar">
        <label className="inline-search"><Search size={15} /><input placeholder={`Search ${activeTab.toLowerCase()}...`} value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <span className="sample-context"><CalendarDays size={14} /> {companyName} · FY {financialYear}</span>
      </div>
      {activeTab === 'Ledgers' && <div className="table-scroll"><table><thead><tr><th>LEDGER NAME</th><th>GROUP</th><th>CODE</th><th>OPENING BALANCE</th><th>NATURE</th><th /></tr></thead><tbody>{visibleLedgers.map((row) => <tr key={row.code}><td><span className="ledger-avatar">{row.name.slice(0, 1)}</span><strong className="ledger-name">{row.name}</strong></td><td>{row.group}</td><td className="muted-mono">{row.code}</td><td className="amount-cell">{formatMoney(row.balance)}</td><td><span className={`nature-pill ${row.nature.toLowerCase()}`}>{row.nature}</span></td><td><button className="row-more" aria-label={`Edit ${row.name}`} onClick={() => setLedgerToEdit(row)}><Pencil size={15} /></button></td></tr>)}</tbody></table>{visibleLedgers.length === 0 && <div className="empty-state">No ledgers match this search.</div>}</div>}
      {activeTab === 'Account groups' && <div className="table-scroll"><table><thead><tr><th>GROUP NAME</th><th>CLASSIFICATION</th><th>NORMAL BALANCE</th><th>LEDGERS</th><th /></tr></thead><tbody>{visibleGroups.map((row) => <tr key={row.name}><td><span className="ledger-avatar"><BookOpen size={14} /></span><strong className="ledger-name">{row.name}</strong></td><td>{row.category}</td><td><span className={`nature-pill ${row.nature.toLowerCase()}`}>{row.nature}</span></td><td>{row.ledgers}</td><td><button className="row-more" aria-label={`Edit ${row.name}`} onClick={() => onAction(`${row.name} is a sample account group; editing is not connected in this preview.`)}><Pencil size={15} /></button></td></tr>)}</tbody></table>{visibleGroups.length === 0 && <div className="empty-state">No account groups match this search.</div>}</div>}
      {activeTab === 'Cost centres' && <div className="table-scroll"><table><thead><tr><th>COST CENTRE</th><th>CODE</th><th>MANAGER</th><th>LEDGERS</th><th>STATUS</th><th /></tr></thead><tbody>{visibleCostCentres.map((row) => <tr key={row.code}><td><strong className="ledger-name">{row.name}</strong></td><td className="muted-mono">{row.code}</td><td>{row.manager}</td><td>{row.ledgers}</td><td><StatusBadge status={row.status} /></td><td><button className="row-more" aria-label={`Edit ${row.name}`} onClick={() => onAction(`${row.name} is a sample cost centre; editing is not connected in this preview.`)}><Pencil size={15} /></button></td></tr>)}</tbody></table>{visibleCostCentres.length === 0 && <div className="empty-state">No cost centres match this search.</div>}</div>}
      {activeTab === 'Opening balances' && <div className="table-scroll"><table><thead><tr><th>LEDGER</th><th>GROUP</th><th className="align-right">DEBIT (INR)</th><th className="align-right">CREDIT (INR)</th></tr></thead><tbody>{visibleLedgers.map((row) => <tr key={row.code}><td><strong className="ledger-name">{row.name}</strong></td><td>{row.group}</td><td className="align-right"><input aria-label={`${row.name} opening debit`} className="balance-input" inputMode="decimal" placeholder={row.nature === 'Debit' ? String(row.balance) : '0'} value={openingBalances[`${row.code}-debit`] ?? ''} onChange={(event) => { setOpeningSaved(false); setOpeningBalances((current) => ({ ...current, [`${row.code}-debit`]: event.target.value })) }} /></td><td className="align-right"><input aria-label={`${row.name} opening credit`} className="balance-input" inputMode="decimal" placeholder={row.nature === 'Credit' ? String(row.balance) : '0'} value={openingBalances[`${row.code}-credit`] ?? ''} onChange={(event) => { setOpeningSaved(false); setOpeningBalances((current) => ({ ...current, [`${row.code}-credit`]: event.target.value })) }} /></td></tr>)}</tbody><tfoot><tr><td colSpan={2}><strong>Demo opening total</strong></td><td className="align-right">{formatMoney(openingDebitTotal)}</td><td className="align-right">{formatMoney(openingCreditTotal)}</td></tr></tfoot></table><div className={`opening-balance-check ${!hasOpeningValues ? '' : openingDebitTotal === openingCreditTotal ? 'balanced-check' : 'unbalanced-check'}`}>{!hasOpeningValues ? <>Enter sample debit and credit balances to preview the opening check.</> : openingDebitTotal === openingCreditTotal ? <><Check size={14} /> Opening balances are in balance</> : <>Debits and credits differ by {formatMoney(Math.abs(openingDebitTotal - openingCreditTotal))}</>}{openingSaved && <strong> Demo values held in memory.</strong>}</div></div>}
    </div>
    <div className="prototype-note"><ShieldCheck size={16} /><span>Master records and opening balances are sample-only. Changes are held in memory and do not update the books.</span></div>
    {costCentreModal && <CostCentreModal onClose={() => setCostCentreModal(false)} onSave={(item) => { onAddCostCentre(item); setCostCentreModal(false) }} />}
    {ledgerToEdit && <LedgerModal key={ledgerToEdit.code} initial={ledgerToEdit} onClose={() => setLedgerToEdit(null)} onSave={(updated) => { onEditLedger(updated); setLedgerToEdit(null) }} />}
  </>
}

function CostCentreModal({ onClose, onSave }: { onClose: () => void; onSave: (item: (typeof initialCostCentres)[number]) => void }) {
  const [name, setName] = useState('')
  const [manager, setManager] = useState('')
  const [error, setError] = useState('')
  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!name.trim() || !manager.trim()) {
      setError('Enter both a cost centre name and a manager.')
      return
    }
    onSave({ name: name.trim(), manager: manager.trim(), code: `CC-${String(Date.now()).slice(-3)}`, ledgers: 0, status: 'Active' })
  }
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="voucher-modal" role="dialog" aria-modal="true" aria-labelledby="cost-centre-title"><div className="modal-header"><div><span className="eyebrow">DEMO MASTER</span><h2 id="cost-centre-title">Add cost centre</h2></div><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={19} /></button></div><div className="modal-demo-note"><ShieldCheck size={15} /> This cost centre is temporary demo data and will not be persisted.</div><form onSubmit={save}><div className="modal-body"><label>Cost centre name<input value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Western Region" required /></label><label>Manager<input value={manager} onChange={(event) => setManager(event.target.value)} placeholder="e.g. Rohan Das" required /></label>{error && <div className="form-error" role="alert">{error}</div>}</div><div className="modal-footer"><button className="button button-outline" type="button" onClick={onClose}>Cancel</button><button className="button button-primary" type="submit">Add demo cost centre</button></div></form></section></div>
}

function LedgerModal({ initial, onClose, onSave }: { initial?: (typeof initialLedgerRows)[number]; onClose: () => void; onSave: (ledger: (typeof initialLedgerRows)[number]) => void }) {
  const [name, setName] = useState(initial?.name ?? '')
  const [group, setGroup] = useState(initial?.group ?? 'Sundry Debtors')
  const [nature, setNature] = useState(initial?.nature ?? 'Debit')
  const [balance, setBalance] = useState(String(initial?.balance ?? 0))
  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    onSave({ name: trimmed, group, code: initial?.code ?? `L-${String(Date.now()).slice(-4)}`, balance: Number(balance) || 0, nature })
  }
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="voucher-modal" role="dialog" aria-modal="true" aria-labelledby="ledger-modal-title"><div className="modal-header"><div><span className="eyebrow">DEMO MASTER</span><h2 id="ledger-modal-title">{initial ? 'Edit ledger' : 'Add ledger'}</h2></div><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={19} /></button></div><div className="modal-demo-note"><ShieldCheck size={15} /> This ledger is temporary demo data. It cannot be used to post transactions.</div><form onSubmit={save}><div className="modal-body"><label>Ledger name<input value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Travel expenses" required /></label><label>Account group<select value={group} onChange={(event) => setGroup(event.target.value)}>{accountGroupRows.map((item) => <option key={item.name}>{item.name}</option>)}</select><ChevronDown size={14} /></label><div className="amount-fields"><label>Opening balance<input type="number" min="0" step="0.01" value={balance} onChange={(event) => setBalance(event.target.value)} /></label><label>Balance nature<select value={nature} onChange={(event) => setNature(event.target.value)}><option>Debit</option><option>Credit</option></select><ChevronDown size={14} /></label></div></div><div className="modal-footer"><button className="button button-outline" type="button" onClick={onClose}>Cancel</button><button className="button button-primary" type="submit">{initial ? 'Save demo changes' : 'Add demo ledger'}</button></div></form></section></div>
}

function InvoicesPage({ kind, search, onAction }: { kind: 'sales' | 'purchases'; search: string; onAction: (message: string) => void }) {
  const isSales = kind === 'sales'
  const [activeTab, setActiveTab] = useState(isSales ? 'Invoices' : 'Bills')
  const [statusFilter, setStatusFilter] = useState('All')
  const [query, setQuery] = useState('')
  const [formType, setFormType] = useState<string | null>(null)
  const [documents, setDocuments] = useState(isSales ? invoiceRows : purchaseRows)
  const [parties, setParties] = useState(isSales ? customerRows : supplierRows)
  const [notes, setNotes] = useState(isSales ? initialSalesNotes : initialPurchaseNotes)
  const [partyModalOpen, setPartyModalOpen] = useState(false)
  const partyLabel = isSales ? 'Customer' : 'Supplier'
  const documentTab = isSales ? 'Invoices' : 'Bills'
  const noteTab = isSales ? 'Credit notes' : 'Debit notes'
  const tabs = [isSales ? 'Customers' : 'Suppliers', documentTab, noteTab]
  const searchTerms = [search, query].filter(Boolean).map((term) => term.trim().toLowerCase())
  const searchTerm = searchTerms.join(' ')
  const matchesSearch = (text: string) => searchTerms.every((term) => text.toLowerCase().includes(term))
  const filteredDocs = documents.filter((row) => matchesSearch(`${row.number} ${row.party} ${row.status}`))
  const filteredDirectory = parties.filter((row) => matchesSearch(`${row.name} ${row.contact} ${row.phone}`))
  const filteredNotes = notes.filter((row) => matchesSearch(`${row.number} ${row.party} ${row.status}`))
  const visibleDocs = filteredDocs.filter((row) => {
    if (statusFilter === 'All') return true
    if (statusFilter === 'Open') return !['Paid'].includes(row.status)
    if (statusFilter === 'Paid') return row.status === 'Paid'
    return row.status === 'Overdue'
  })
  const newLabel = activeTab === noteTab ? `New ${isSales ? 'credit' : 'debit'} note` : isSales ? 'New invoice' : 'Add bill'

  const createDocument = (record: { party: string; date: string; due: string; amount: number }) => {
    if (formType?.toLowerCase().includes('note')) {
      const row = {
        number: `${isSales ? 'DEMO-CN' : 'DEMO-DN'}-${String(Date.now()).slice(-4)}`,
        party: record.party,
        date: record.date,
        amount: record.amount,
        status: 'Draft',
      }
      setNotes((current) => [row, ...current])
      onAction(`Demo ${activeTab.toLowerCase()} draft added for this session only.`)
      return
    }
    const row = {
      number: `${isSales ? 'DEMO-INV' : 'DEMO-BILL'}-${String(Date.now()).slice(-4)}`,
      party: record.party,
      date: record.date,
      due: record.due,
      amount: record.amount,
      status: 'Draft',
    }
    setDocuments((current) => [row, ...current])
    onAction(`Demo ${activeTab.toLowerCase()} draft added for this session only.`)
  }

  const exportRows = () => {
    const rows = activeTab === documentTab ? visibleDocs : activeTab === noteTab ? filteredNotes : filteredDirectory
    const csv = rows.map((row) => Object.values(row).map((value) => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\r\n')
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    link.download = `charvix-demo-${kind}.csv`
    link.click()
    URL.revokeObjectURL(link.href)
  }

  return <>
    <PageHeading eyebrow={isSales ? 'SALES' : 'PURCHASES'} title={isSales ? 'Sales' : 'Purchases'} description={isSales ? 'Manage customer accounts, invoices, and credit notes.' : 'Manage supplier accounts, bills, and debit notes.'} action={<button className="button button-primary" onClick={() => activeTab === tabs[0] ? setPartyModalOpen(true) : setFormType(newLabel)}><Plus size={16} /> {activeTab === tabs[0] ? `Add ${partyLabel.toLowerCase()}` : newLabel}</button>} />
    {activeTab === documentTab && <section className="metrics-grid invoice-metrics"><MetricCard label={isSales ? 'Outstanding' : 'To pay'} amount={isSales ? '₹2,58,700' : '₹1,14,400'} change={isSales ? '12 invoices' : '8 bills'} tone="blue" icon={<ArrowDownLeft size={18} />} detail="sample balance" /><MetricCard label="Overdue" amount={isSales ? '₹1,24,500' : '₹18,200'} change="Needs follow-up" tone="orange" icon={<Clock3 size={18} />} detail="sample balance" /><MetricCard label="Paid this month" amount="₹3,42,800" change="+8.2%" tone="green" icon={<Check size={18} />} detail="vs. last month" /></section>}
    <div className="list-toolbar"><div className="tab-list">{tabs.map((tab) => <button key={tab} className={activeTab === tab ? 'tab-active' : ''} onClick={() => { setActiveTab(tab); setStatusFilter('All') }}>{tab}{tab === documentTab && <span>{documents.length}</span>}</button>)}</div><div className="toolbar-actions"><button className="button button-outline" onClick={exportRows}><Download size={15} /> Export CSV</button><button className="button button-outline" onClick={() => window.print()}><Download size={15} /> Print</button></div></div>
    {activeTab === documentTab && <div className="list-toolbar document-filters"><div className="tab-list">{['All', 'Open', 'Paid', 'Overdue'].map((status) => <button key={status} className={statusFilter === status ? 'tab-active' : ''} onClick={() => setStatusFilter(status)}>{status}</button>)}</div><label className="inline-search"><Search size={15} /><input placeholder={`Search ${activeTab.toLowerCase()}...`} value={query} onChange={(event) => setQuery(event.target.value)} /></label></div>}
    {activeTab === documentTab ? <div className="panel table-panel"><div className="table-caption"><strong>{visibleDocs.length} {activeTab.toLowerCase()}</strong><span>Sample data · 18 May 2025</span></div><div className="table-scroll"><table><thead><tr><th>REFERENCE</th><th>{partyLabel.toUpperCase()}</th><th>ISSUE DATE</th><th>DUE DATE</th><th className="align-right">AMOUNT</th><th>STATUS</th><th /></tr></thead><tbody>{visibleDocs.map((row) => <tr key={row.number}><td><strong className="voucher-number">{row.number}</strong></td><td><span className="table-primary">{row.party}</span><small className="table-secondary">{partyLabel}</small></td><td>{row.date}</td><td>{row.due}</td><td className="align-right amount-cell">{formatMoney(row.amount)}</td><td><StatusBadge status={row.status} /></td><td><button className="row-more" aria-label={`Open ${row.number}`} onClick={() => onAction(`${row.number} is sample-only and cannot be opened from a live ledger.`)}><MoreHorizontal size={18} /></button></td></tr>)}</tbody></table>{visibleDocs.length === 0 && <div className="empty-state">No documents match this filter.</div>}</div></div> : activeTab === noteTab ? <NoteList isSales={isSales} rows={filteredNotes} onCreate={() => setFormType(newLabel)} /> : <PartyDirectory isSales={isSales} rows={filteredDirectory} searchTerm={searchTerm} onCreate={() => setPartyModalOpen(true)} onAction={onAction} />}
    <div className="prototype-note"><ShieldCheck size={16} /><span>All {partyLabel.toLowerCase()} and document data is illustrative. New entries remain temporary demo drafts and are never posted.</span></div>
    {formType && <DocumentModal type={formType} isSales={isSales} onClose={() => setFormType(null)} onSave={(record) => { createDocument(record); setFormType(null) }} />}
    {partyModalOpen && <PartyModal isSales={isSales} onClose={() => setPartyModalOpen(false)} onSave={(record) => { setParties((current) => [record, ...current]); setPartyModalOpen(false); onAction(`Demo ${partyLabel.toLowerCase()} added for this session only.`) }} />}
  </>
}

function PartyDirectory({ isSales, rows, searchTerm, onCreate, onAction }: { isSales: boolean; rows: typeof customerRows; searchTerm: string; onCreate: () => void; onAction: (message: string) => void }) {
  const label = isSales ? 'customer' : 'supplier'
  return <div className="panel table-panel"><div className="table-caption"><strong>{rows.length} {isSales ? 'customers' : 'suppliers'}</strong><span>Directory · Demo data</span></div><div className="table-scroll"><table><thead><tr><th>{isSales ? 'CUSTOMER' : 'SUPPLIER'}</th><th>EMAIL</th><th>PHONE</th><th className="align-right">OUTSTANDING</th><th>STATUS</th><th /></tr></thead><tbody>{rows.map((row) => <tr key={row.name}><td><span className="ledger-avatar">{row.name.slice(0, 1)}</span><strong className="ledger-name">{row.name}</strong></td><td>{row.contact}</td><td>{row.phone}</td><td className="align-right amount-cell">{formatMoney(row.balance)}</td><td><StatusBadge status={row.status} /></td><td><button className="row-more" aria-label={`Edit ${row.name}`} onClick={() => onAction(`${row.name} is sample contact data; editing is not connected in this preview.`)}><Pencil size={15} /></button></td></tr>)}</tbody></table>{rows.length === 0 && <div className="empty-state">No {label}s match “{searchTerm}”.</div>}</div><div className="directory-footer"><span>Showing {rows.length} demo {isSales ? 'customers' : 'suppliers'}</span><button className="text-button" onClick={onCreate}><Plus size={14} /> Add {label}</button></div></div>
}

function PartyModal({ isSales, onClose, onSave }: { isSales: boolean; onClose: () => void; onSave: (party: (typeof customerRows)[number]) => void }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [balance, setBalance] = useState('0')
  const [address, setAddress] = useState('')
  const [error, setError] = useState('')
  const label = isSales ? 'customer' : 'supplier'
  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!name.trim() || !email.trim()) {
      setError(`Enter a ${label} name and email address.`)
      return
    }
    onSave({ name: name.trim(), contact: email.trim(), phone: phone.trim() || 'Not provided', balance: Number(balance) || 0, status: 'Active' })
  }
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="voucher-modal" role="dialog" aria-modal="true" aria-labelledby="party-modal-title"><div className="modal-header"><div><span className="eyebrow">DEMO DIRECTORY</span><h2 id="party-modal-title">Add {label}</h2></div><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={19} /></button></div><div className="modal-demo-note"><ShieldCheck size={15} /> This contact is temporary demo data and will not be saved.</div><form onSubmit={save}><div className="modal-body"><label>{isSales ? 'Customer' : 'Supplier'} name<input value={name} onChange={(event) => setName(event.target.value)} placeholder={isSales ? 'e.g. Cedar Systems' : 'e.g. Metro Office Supply'} required /></label><label>Billing email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="accounts@company.com" required /></label><label>Phone<input type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+91 80 5550 0000" /></label><label>Opening balance (INR)<input type="number" min="0" step="0.01" value={balance} onChange={(event) => setBalance(event.target.value)} /></label><label>Address<textarea value={address} onChange={(event) => setAddress(event.target.value)} rows={2} placeholder="Optional" /></label>{error && <div className="form-error" role="alert">{error}</div>}</div><div className="modal-footer"><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary">Add demo {label}</button></div></form></section></div>
}

function NoteList({ isSales, rows, onCreate }: { isSales: boolean; rows: typeof initialSalesNotes; onCreate: () => void }) {
  const title = isSales ? 'Credit notes' : 'Debit notes'
  return <div className="panel table-panel"><div className="table-caption"><strong>{title}</strong><button className="text-button" onClick={onCreate}><Plus size={14} /> Create note</button></div><div className="table-scroll"><table><thead><tr><th>REFERENCE</th><th>{isSales ? 'CUSTOMER' : 'SUPPLIER'}</th><th>DATE</th><th className="align-right">AMOUNT</th><th>STATUS</th></tr></thead><tbody>{rows.map((row) => <tr key={row.number}><td><strong className="voucher-number">{row.number}</strong></td><td>{row.party}</td><td>{row.date}</td><td className="align-right amount-cell">{formatMoney(row.amount)}</td><td><StatusBadge status={row.status} /></td></tr>)}</tbody></table>{rows.length === 0 && <div className="empty-state">No notes match this search.</div>}</div></div>
}

function DocumentModal({ type, isSales, onClose, onSave }: { type: string; isSales: boolean; onClose: () => void; onSave: (record: { party: string; date: string; due: string; amount: number }) => void }) {
  const [party, setParty] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState('2025-05-18')
  const [due, setDue] = useState('2025-06-01')
  const [description, setDescription] = useState('')
  const [error, setError] = useState('')
  const partyLabel = isSales ? 'Customer' : 'Supplier'
  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!party.trim() || !description.trim() || Number(amount) <= 0) {
      setError('Enter a party, description, and a positive amount.')
      return
    }
    onSave({ party: party.trim(), date: new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }), due: new Date(`${due}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }), amount: Number(amount) })
  }
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="voucher-modal" role="dialog" aria-modal="true" aria-labelledby="document-modal-title"><div className="modal-header"><div><span className="eyebrow">DEMO DOCUMENT</span><h2 id="document-modal-title">{type}</h2></div><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={19} /></button></div><div className="modal-demo-note"><ShieldCheck size={15} /> This creates an in-memory demo draft only. It will not affect customer or supplier balances.</div><form onSubmit={save}><div className="modal-body"><label>{partyLabel}<input value={party} onChange={(event) => setParty(event.target.value)} placeholder={`Choose ${partyLabel.toLowerCase()}`} required /></label><label>Description<input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Items or services" required /></label><div className="amount-fields"><label>Issue date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label><label>Due date<input type="date" value={due} onChange={(event) => setDue(event.target.value)} required /></label></div><label>Amount (INR)<input type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" required /></label>{error && <div className="form-error" role="alert">{error}</div>}</div><div className="modal-footer"><button className="button button-outline" type="button" onClick={onClose}>Cancel</button><button className="button button-primary" type="submit">Save demo draft</button></div></form></section></div>
}

function BankingPage({ onAction }: { onAction: (message: string) => void }) {
  return <>
    <PageHeading eyebrow="CASH MANAGEMENT" title="Bank & cash" description="See your sample balances and reconciliation activity." action={<button className="button button-primary" onClick={() => onAction('Bank account setup is a static mockup in this prototype.')}><Plus size={16} /> Add account</button>} />
    <div className="bank-account-grid"><article className="bank-card"><div className="bank-card-top"><span className="bank-logo hdfc">H</span><button className="account-menu" aria-label="HDFC account options" onClick={() => onAction('Bank account actions are not connected in this prototype.')}><MoreHorizontal size={19} /></button></div><span className="bank-name">HDFC Current Account</span><small>•••• 4821 · Current account</small><strong>₹8,42,650</strong><div className="bank-card-bottom"><span><i className="balance-dot" /> Sample balance</span><span>Updated today</span></div></article><article className="bank-card"><div className="bank-card-top"><span className="bank-logo cash-icon"><Banknote size={19} /></span><button className="account-menu" aria-label="Cash account options" onClick={() => onAction('Cash account actions are not connected in this prototype.')}><MoreHorizontal size={19} /></button></div><span className="bank-name">Cash in Hand</span><small>Primary cash account</small><strong>₹18,450</strong><div className="bank-card-bottom"><span><i className="balance-dot" /> Sample balance</span><span>Updated today</span></div></article><button className="add-bank-card" onClick={() => onAction('Bank account setup is a static mockup in this prototype.')}><span><Plus size={18} /></span><strong>Connect an account</strong><small>Add bank or cash account</small></button></div>
    <div className="panel reconciliation-panel"><div className="panel-heading"><div><h2>Reconciliation</h2><p>Sample reconciliation status</p></div><button className="text-button" onClick={() => onAction('Bank reconciliation is not connected in this prototype.')}>View activity <ArrowRight size={14} /></button></div><div className="reconciliation-row"><span className="recon-icon"><Landmark size={17} /></span><span><strong>HDFC Current Account</strong><small>Last reconciled 15 May 2025</small></span><span className="recon-status"><Check size={14} /> Up to date</span><span className="recon-amount">₹8,42,650</span></div><div className="reconciliation-row"><span className="recon-icon cash-recon"><Banknote size={17} /></span><span><strong>Cash in Hand</strong><small>Manual account · no statement import</small></span><span className="recon-status recon-manual">Manual</span><span className="recon-amount">₹18,450</span></div></div>
    <div className="prototype-note"><ShieldCheck size={16} /><span>Balances are sample data. No bank connection or live reconciliation is configured.</span></div>
  </>
}

function ReportsPage({ company, financialYear, onCompanyChange, onFinancialYearChange, onAction }: { company: string; financialYear: string; onCompanyChange: (company: string) => void; onFinancialYearChange: (year: string) => void; onAction: (message: string) => void }) {
  const [selectedReport, setSelectedReport] = useState<string | null>(null)
  const reports = [
    { title: 'Day Book', description: 'All transactions by date', icon: CalendarDays, updated: 'Daily activity' },
    { title: 'Ledger statement', description: 'Account-wise transaction details', icon: BookOpen, updated: 'Account activity' },
    { title: 'Trial Balance', description: 'Debits and credits across ledgers', icon: Activity, updated: 'As of 18 May 2025' },
    { title: 'Profit & Loss', description: 'Income and expenses for a period', icon: Activity, updated: financialYear },
    { title: 'Balance Sheet', description: 'Assets, liabilities and equity', icon: FileText, updated: 'As of 18 May 2025' },
    { title: 'Cash & bank book', description: 'Movements across cash accounts', icon: Landmark, updated: 'Account activity' },
  ]
  return <>
    <PageHeading eyebrow={selectedReport ? 'REPORT PREVIEW · SAMPLE DATA' : 'INSIGHTS'} title={selectedReport ?? 'Reports'} description={selectedReport ? `${company} · FY ${financialYear}` : 'A clear picture of where your business stands.'} action={selectedReport ? <><button className="button button-outline" onClick={() => setSelectedReport(null)}><ArrowRight className="back-arrow" size={15} /> All reports</button><button className="button button-outline" onClick={() => window.print()}><Download size={15} /> Print</button></> : <button className="button button-outline" onClick={() => window.print()}><Download size={15} /> Print report</button>} />
    <div className="report-filters"><label><span>COMPANY</span><select value={company} onChange={(event) => onCompanyChange(event.target.value)}><option>Charvix Technologies</option><option>Charvix Design Studio</option></select><ChevronDown size={14} /></label><label><span>PERIOD</span><select value={financialYear} onChange={(event) => onFinancialYearChange(event.target.value)}><option>2025–26</option><option>2024–25</option><option>2023–24</option></select><ChevronDown size={14} /></label><button className="button button-outline" onClick={() => onAction('Custom report dates are not connected in this preview.')}><CalendarDays size={15} /> Custom dates</button></div>
    {selectedReport ? <ReportPreview title={selectedReport} financialYear={financialYear} /> : <div className="report-grid">{reports.map(({ title, description, icon: Icon, updated }) => <button className="report-card" key={title} onClick={() => setSelectedReport(title)}><span className="report-icon"><Icon size={19} /></span><span className="report-arrow"><ArrowRight size={16} /></span><strong>{title}</strong><small>{description}</small><span className="report-foot">{updated}<span>Open preview</span></span></button>)}</div>}
    <div className="prototype-note"><ShieldCheck size={16} /><span>Report previews and figures are not yet connected to posted journal entries.</span></div>
  </>
}

function ReportPreview({ title, financialYear }: { title: string; financialYear: string }) {
  const isTrialBalance = title === 'Trial Balance'
  const isBalanceSheet = title === 'Balance Sheet'
  const isProfitLoss = title === 'Profit & Loss'
  const rows = isTrialBalance ? [
    { account: 'HDFC Current Account', debit: 842650, credit: 0 },
    { account: 'Cash in Hand', debit: 18450, credit: 0 },
    { account: 'Sundry Debtors', debit: 258700, credit: 0 },
    { account: 'Sundry Creditors', debit: 0, credit: 114400 },
    { account: 'Professional Services', debit: 0, credit: 486000 },
    { account: 'Office & Admin Expenses', debit: 218450, credit: 0 },
    { account: 'Capital Account', debit: 0, credit: 723400 },
  ] : isBalanceSheet ? [
    { account: 'Cash and bank balances', debit: 861100, credit: 0 },
    { account: 'Trade receivables', debit: 258700, credit: 0 },
    { account: 'Fixed assets', debit: 441000, credit: 0 },
    { account: 'Trade payables', debit: 0, credit: 114400 },
    { account: 'Owner’s equity', debit: 0, credit: 723400 },
    { account: 'Retained earnings', debit: 0, credit: 723000 },
  ] : isProfitLoss ? [
    { account: 'Professional services income', debit: 0, credit: 486000 },
    { account: 'Other operating income', debit: 0, credit: 58400 },
    { account: 'Office and administration', debit: 128400, credit: 0 },
    { account: 'Salaries and benefits', debit: 248000, credit: 0 },
    { account: 'Rent and utilities', debit: 84000, credit: 0 },
    { account: 'Net profit (sample)', debit: 84000, credit: 0 },
  ] : [
    { account: 'PV-2025-041 · Office rent · Apex Properties', debit: 42000, credit: 42000 },
    { account: 'SV-2025-118 · Consulting · Northstar Labs', debit: 86500, credit: 86500 },
    { account: 'RV-2025-083 · Invoice settlement', debit: 125000, credit: 125000 },
    { account: 'JV-2025-026 · Monthly depreciation', debit: 18750, credit: 18750 },
  ]
  const totalDebit = rows.reduce((total, row) => total + row.debit, 0)
  const totalCredit = rows.reduce((total, row) => total + row.credit, 0)
  return <section className="panel report-preview-panel"><div className="report-preview-head"><div><span className="eyebrow">{isTrialBalance ? 'AS AT 18 MAY' : 'PERIOD'}</span><strong>{isTrialBalance || isBalanceSheet ? `As of 18 May 2025 · ${financialYear}` : `01 Apr 2025 – 18 May 2025 · ${financialYear}`}</strong></div><span className="report-sample-badge"><ShieldCheck size={13} /> DEMO VALUES</span></div><div className="table-scroll"><table><thead><tr><th>{isTrialBalance || isBalanceSheet || isProfitLoss ? 'ACCOUNT' : 'PARTICULARS'}</th>{!isTrialBalance && !isBalanceSheet && !isProfitLoss && <th>REFERENCE</th>}<th className="align-right">DEBIT (INR)</th><th className="align-right">CREDIT (INR)</th></tr></thead><tbody>{rows.map((row) => <tr key={row.account}><td><strong className="table-primary">{row.account}</strong></td>{!isTrialBalance && !isBalanceSheet && !isProfitLoss && <td className="muted-mono">Demo entry</td>}<td className="align-right amount-cell">{row.debit ? formatMoney(row.debit) : '—'}</td><td className="align-right amount-cell">{row.credit ? formatMoney(row.credit) : '—'}</td></tr>)}</tbody><tfoot><tr><td colSpan={isTrialBalance || isBalanceSheet || isProfitLoss ? 1 : 2}><strong>Sample total</strong></td><td className="align-right amount-cell"><strong>{formatMoney(totalDebit)}</strong></td><td className="align-right amount-cell"><strong>{formatMoney(totalCredit)}</strong></td></tr></tfoot></table></div><div className="report-preview-footer"><span>{rows.length} illustrative lines</span><span>Not reconciled to a journal</span></div></section>
}

function CompaniesPage({ company, companies, onSelect, onAdd, onAction }: { company: string; companies: CompanyRecord[]; onSelect: (company: string) => void; onAdd: () => void; onAction: (message: string) => void }) {
  const [profileName, setProfileName] = useState<string | null>(null)
  const profileCompany = companies.find((item) => item.name === profileName)
  return <>
    <PageHeading eyebrow="WORKSPACE" title="Companies & access" description="Manage the companies in your workspace." action={<button className="button button-primary" onClick={onAdd}><Plus size={16} /> Add company</button>} />
    <div className="workspace-summary"><span className="summary-icon"><Building2 size={20} /></span><span><small>YOUR WORKSPACE</small><strong>Charvix Group</strong></span><span className="summary-members"><Users size={15} /> 4 members</span></div>
    <div className="company-grid">{companies.map((item) => <article className="company-card" key={item.name}><div className="company-card-head"><span className={`company-avatar ${item.color}`}>{item.initials}</span><button className="row-more" aria-label={`View profile for ${item.name}`} onClick={() => setProfileName(profileName === item.name ? null : item.name)}><MoreHorizontal size={18} /></button></div><strong>{item.name} {item.suffix}</strong><small>{item.industry}</small><div className="company-meta"><span><CalendarDays size={14} /> FY {item.fy}</span><span>{item.currency} · {item.country}</span></div><div className="company-card-actions"><button className={`company-open ${company === item.name ? 'selected-company' : ''}`} onClick={() => { onSelect(item.name); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>{company === item.name ? <><Check size={14} /> Current company</> : <>Switch to company <ArrowRight size={14} /></>}</button><button className="company-profile-button" onClick={() => setProfileName(profileName === item.name ? null : item.name)}>View profile</button></div></article>)}</div>
    {profileCompany && <div className="panel company-profile-panel"><div className="panel-heading"><div><h2>{profileCompany.name} {profileCompany.suffix}</h2><p>Company profile · Demo information</p></div><button className="icon-button" aria-label="Close company profile" onClick={() => setProfileName(null)}><X size={18} /></button></div><div className="company-profile-grid"><div><small>INDUSTRY</small><strong>{profileCompany.industry}</strong></div><div><small>FINANCIAL YEAR</small><strong>{profileCompany.fy}</strong></div><div><small>BASE CURRENCY</small><strong>{profileCompany.currency} · {profileCompany.country}</strong></div><div><small>REGISTERED ADDRESS</small><strong>{profileCompany.address}</strong></div></div><div className="profile-demo-note">Profile values are sample data and are not saved.</div></div>}
    <div className="panel member-panel"><div className="panel-heading"><div><h2>Workspace members</h2><p>People with access to one or more companies</p></div><button className="button button-outline" onClick={() => onAction('Member invitations are a static mockup in this prototype.')}><Plus size={15} /> Invite member</button></div><div className="member-row"><span className="profile-avatar">AS</span><span><strong>Arjun Shah</strong><small>arjun@charvix.example</small></span><span className="role-pill">Workspace admin</span><span className="member-access">All companies</span><button className="row-more" aria-label="Arjun Shah member options" onClick={() => onAction('Member access controls are a static preview.')}><MoreHorizontal size={18} /></button></div><div className="member-row"><span className="profile-avatar member-teal">MK</span><span><strong>Meera Kapoor</strong><small>meera@charvix.example</small></span><span className="role-pill accountant-role">Accountant</span><span className="member-access">1 company</span><button className="row-more" aria-label="Meera Kapoor member options" onClick={() => onAction('Member access controls are a static preview.')}><MoreHorizontal size={18} /></button></div></div>
    <div className="prototype-note"><ShieldCheck size={16} /><span>Company switching changes the displayed workspace context only. Access control is not implemented in this prototype.</span></div>
  </>
}

function CompanyModal({ onClose, onSave }: { onClose: () => void; onSave: (company: CompanyRecord) => void }) {
  const [name, setName] = useState('')
  const [suffix, setSuffix] = useState('Pvt. Ltd.')
  const [industry, setIndustry] = useState('')
  const [financialYear, setFinancialYear] = useState('2025–26')
  const [address, setAddress] = useState('')

  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmedName = name.trim()
    if (!trimmedName) return
    onSave({
      name: trimmedName,
      suffix: suffix === 'Other' ? '' : suffix,
      initials: trimmedName.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join(''),
      industry: industry.trim() || 'Other',
      fy: financialYear,
      color: 'company-blue',
      currency: 'INR',
      country: 'India',
      address: address.trim() || 'Address not provided',
    })
  }

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="voucher-modal company-modal" role="dialog" aria-modal="true" aria-labelledby="company-modal-title"><div className="modal-header"><div><span className="eyebrow">DEMO WORKSPACE</span><h2 id="company-modal-title">Add a company</h2></div><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={19} /></button></div><div className="modal-demo-note"><ShieldCheck size={15} /> This adds a temporary sample company to this browser session only.</div><form onSubmit={save}><div className="modal-body">  <label>Company name<input value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Acme Industries" required /></label><label>Legal entity type<select value={suffix} onChange={(event) => setSuffix(event.target.value)}><option>Pvt. Ltd.</option><option>LLP</option><option>Partnership</option><option>Proprietorship</option><option>Other</option></select><ChevronDown size={14} /></label><label>Industry<input value={industry} onChange={(event) => setIndustry(event.target.value)} placeholder="e.g. Retail, consulting" /></label><label>Financial year<select value={financialYear} onChange={(event) => setFinancialYear(event.target.value)}><option>2025–26</option><option>2024–25</option><option>2023–24</option></select><ChevronDown size={14} /></label><label>Registered address<textarea value={address} onChange={(event) => setAddress(event.target.value)} rows={2} placeholder="Optional" /></label><p className="auth-demo-disclaimer"><ShieldCheck size={14} /> Base currency and country are set to INR and India for this demo.</p></div><div className="modal-footer"><button className="button button-outline" type="button" onClick={onClose}>Cancel</button><button className="button button-primary" type="submit">Add demo company</button></div></form></section></div>
}

function SettingsPage({ companyName, financialYear, onFinancialYearChange, onNotify }: { companyName: string; financialYear: string; onFinancialYearChange: (year: string) => void; onNotify: (message: string) => void }) {
  const [active, setActive] = useState('Company profile')
  const [companyDraft, setCompanyDraft] = useState(companyName)
  const [industry, setIndustry] = useState('Technology & consulting')
  const [address, setAddress] = useState('12, Crescent Road, Bengaluru, Karnataka 560001')
  const [years, setYears] = useState(['2025–26', '2024–25', '2023–24'])
  const [inviteOpen, setInviteOpen] = useState(false)
  const [preferences, setPreferences] = useState({ keyboard: true, reminders: true, weeklyDigest: false })
  const options = ['Company profile', 'Financial years', 'Users & permissions', 'Preferences']

  const savePreference = (key: keyof typeof preferences) => setPreferences((current) => ({ ...current, [key]: !current[key] }))
  const saveYear = (year: string) => {
    setYears((current) => current.includes(year) ? current : [year, ...current])
    onFinancialYearChange(year)
    onNotify(`FY ${year} selected in this demo session.`)
  }

  return <>
    <PageHeading eyebrow="PREFERENCES" title="Settings" description="Manage company details, financial periods, and workspace access." />
    <div className="settings-layout"><nav className="settings-nav" aria-label="Settings sections">{options.map((option) => <button key={option} className={active === option ? 'settings-active' : ''} onClick={() => setActive(option)}>{option}</button>)}</nav><section className="panel settings-panel"><div className="settings-heading"><h2>{active}</h2><p>{active === 'Company profile' ? 'Basic information for the selected company.' : active === 'Financial years' ? 'Select the current books period and review available years.' : active === 'Users & permissions' ? 'Review sample roles and access for this workspace.' : 'Choose how the prototype workspace behaves.'}</p></div>
      {active === 'Company profile' && <form className="settings-form" onSubmit={(event) => { event.preventDefault(); onNotify('Company profile is preview-only and was not persisted.') }}><label>Company name<input value={companyDraft} onChange={(event) => setCompanyDraft(event.target.value)} required /></label><label>Industry<select value={industry} onChange={(event) => setIndustry(event.target.value)}><option>Technology & consulting</option><option>Retail</option><option>Professional services</option><option>Design services</option></select></label><div className="settings-two-col"><label>Base currency<select defaultValue="INR · Indian Rupee"><option>INR · Indian Rupee</option><option>USD · US Dollar</option></select></label><label>Country<select defaultValue="India"><option>India</option><option>United States</option></select></label></div><label>Registered address<textarea value={address} onChange={(event) => setAddress(event.target.value)} rows={3} /></label><div className="form-footer"><span>Demo values · Not persisted</span><button className="button button-primary" type="submit">Save preview</button></div></form>}
      {active === 'Financial years' && <div className="settings-content"><div className="current-year-card"><span className="year-card-icon"><CalendarClock size={18} /></span><span><small>SELECTED FINANCIAL YEAR</small><strong>FY {financialYear}</strong><small>01 April {financialYear.slice(0, 4)} – 31 March {Number(financialYear.slice(0, 4)) + 1}</small></span><span className="current-year-badge"><Check size={13} /> Current</span></div><div className="settings-section-head"><strong>Available financial years</strong><button className="button button-outline" onClick={() => { const latest = Number(years[0].slice(0, 4)) + 1; const next = `${latest}–${String(latest + 1).slice(-2)}`; saveYear(next) }}><Plus size={14} /> Add next year</button></div><div className="year-list">{years.map((year) => <div className="year-row" key={year}><span><CalendarDays size={15} /> FY {year}</span><small>01 Apr {year.slice(0, 4)} – 31 Mar {Number(year.slice(0, 4)) + 1}</small>{year === financialYear ? <span className="current-year-badge"><Check size={13} /> Current</span> : <button className="text-button" onClick={() => saveYear(year)}>Set current</button>}</div>)}</div><p className="settings-help">Financial-year changes only update the prototype context; they do not close or modify books.</p></div>}
      {active === 'Users & permissions' && <div className="settings-content"><div className="settings-section-head"><strong>Workspace members</strong><button className="button button-outline" onClick={() => setInviteOpen(true)}><Plus size={14} /> Invite member</button></div><div className="access-table-wrap"><table className="access-table"><thead><tr><th>MEMBER</th><th>ROLE</th><th>COMPANY ACCESS</th><th>STATUS</th></tr></thead><tbody><tr><td><span className="member-cell"><span className="profile-avatar">AS</span><span><strong>Arjun Shah</strong><small>arjun@charvix.example</small></span></span></td><td>Workspace admin</td><td>All companies</td><td><StatusBadge status="Active" /></td></tr><tr><td><span className="member-cell"><span className="profile-avatar member-teal">MK</span><span><strong>Meera Kapoor</strong><small>meera@charvix.example</small></span></span></td><td>Accountant</td><td>Charvix Technologies</td><td><StatusBadge status="Active" /></td></tr><tr><td><span className="member-cell"><span className="profile-avatar member-violet">RD</span><span><strong>Rohan Das</strong><small>rohan@charvix.example</small></span></span></td><td>Read-only</td><td>Charvix Design Studio</td><td><StatusBadge status="Active" /></td></tr></tbody></table></div><div className="permission-matrix"><strong>Role overview</strong><div><span>Role</span><span>View</span><span>Create</span><span>Approve</span><span>Manage</span></div><div><span>Workspace admin</span><Check size={14} /><Check size={14} /><Check size={14} /><Check size={14} /></div><div><span>Accountant</span><Check size={14} /><Check size={14} /><Check size={14} /><span>—</span></div><div><span>Read-only</span><Check size={14} /><span>—</span><span>—</span><span>—</span></div></div><p className="settings-help">Role permissions are illustrative and are not enforced by this prototype.</p></div>}
      {active === 'Preferences' && <div className="settings-content"><div className="preference-row"><span><strong>Keyboard-friendly data entry</strong><small>Show shortcuts and keep forms easy to navigate.</small></span><button className={`toggle ${preferences.keyboard ? 'toggle-on' : ''}`} role="switch" aria-checked={preferences.keyboard} aria-label="Keyboard-friendly data entry" onClick={() => savePreference('keyboard')}><i /></button></div><div className="preference-row"><span><strong>Workspace reminders</strong><small>Display due-date and review reminders on the overview.</small></span><button className={`toggle ${preferences.reminders ? 'toggle-on' : ''}`} role="switch" aria-checked={preferences.reminders} aria-label="Workspace reminders" onClick={() => savePreference('reminders')}><i /></button></div><div className="preference-row"><span><strong>Weekly activity digest</strong><small>Preview a summary of workspace activity.</small></span><button className={`toggle ${preferences.weeklyDigest ? 'toggle-on' : ''}`} role="switch" aria-checked={preferences.weeklyDigest} aria-label="Weekly activity digest" onClick={() => savePreference('weeklyDigest')}><i /></button></div><p className="settings-help">Preferences are held in memory and reset when this page is refreshed.</p></div>}
    </section></div>
    <div className="prototype-note"><ShieldCheck size={16} /><span>Settings, member roles, and financial periods are demo views. Changes are not persisted or used for authorization.</span></div>
    {inviteOpen && <InviteMemberModal onClose={() => setInviteOpen(false)} onSave={() => { setInviteOpen(false); onNotify('Invitation is a preview only; no email was sent.') }} />}
  </>
}

function InviteMemberModal({ onClose, onSave }: { onClose: () => void; onSave: () => void }) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('Accountant')
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="voucher-modal" role="dialog" aria-modal="true" aria-labelledby="invite-member-title"><div className="modal-header"><div><span className="eyebrow">WORKSPACE ACCESS</span><h2 id="invite-member-title">Invite a member</h2></div><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={19} /></button></div><div className="modal-demo-note"><ShieldCheck size={15} /> Invitation is a preview only. No email will be sent.</div><form onSubmit={(event) => { event.preventDefault(); onSave() }}><div className="modal-body"><label>Work email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@company.com" required /></label><label>Workspace role<select value={role} onChange={(event) => setRole(event.target.value)}><option>Accountant</option><option>Read-only</option><option>Approver</option><option>Workspace admin</option></select><ChevronDown size={14} /></label><label>Company access<select defaultValue="All companies"><option>All companies</option><option>Charvix Technologies</option><option>Charvix Design Studio</option></select><ChevronDown size={14} /></label></div><div className="modal-footer"><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary">Preview invitation</button></div></form></section></div>
}

function VoucherModal({ onClose, onSave }: { onClose: () => void; onSave: (voucher: Voucher) => void }) {
  const [type, setType] = useState('Payment')
  const [description, setDescription] = useState('')
  const [debitLedger, setDebitLedger] = useState('Office & Admin Expenses')
  const [creditLedger, setCreditLedger] = useState('HDFC Current Account')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState('2025-05-18')
  const [error, setError] = useState('')

  const saveDraft = () => {
    if (!description.trim() || !debitLedger || !creditLedger) {
      setError('Add a description and select both ledger accounts.')
      return
    }
    if (!Number.isFinite(Number(amount)) || Number(amount) <= 0) {
      setError('Enter an amount greater than zero.')
      return
    }
    onSave({
      number: `DEMO-${String(Date.now()).slice(-5)}`,
      description: description.trim(),
      party: `${debitLedger} / ${creditLedger}`,
      date: new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      amount: Number(amount),
      type,
      status: 'Draft',
    })
  }

  const accountOptions = ['HDFC Current Account', 'Cash in Hand', 'Northstar Labs', 'Apex Properties', 'Office & Admin Expenses', 'Professional Services', 'Fixed Assets']
  const defaultAccounts: Record<string, [string, string]> = {
    Payment: ['Office & Admin Expenses', 'HDFC Current Account'],
    Receipt: ['HDFC Current Account', 'Northstar Labs'],
    Contra: ['HDFC Current Account', 'Cash in Hand'],
    Journal: ['Office & Admin Expenses', 'Professional Services'],
  }
  const chooseType = (nextType: string) => {
    setType(nextType)
    const accounts = defaultAccounts[nextType]
    if (accounts) {
      setDebitLedger(accounts[0])
      setCreditLedger(accounts[1])
    }
    setError('')
  }
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="voucher-modal voucher-entry-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-header"><div><span className="eyebrow">DEMO ENTRY · FY 2025–26</span><h2 id="modal-title">Create a {type.toLowerCase()} voucher</h2></div><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={19} /></button></div><div className="modal-demo-note"><ShieldCheck size={15} /> This creates a temporary draft only. It is not posted or saved to a database.</div><div className="modal-body"><div className="amount-fields"><label>Voucher type<select value={type} onChange={(event) => chooseType(event.target.value)}><option>Payment</option><option>Receipt</option><option>Contra</option><option>Journal</option></select></label><label>Voucher date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label></div><label>Narration<input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Describe the reason for this entry" required /></label><div className="entry-lines-heading"><span>ACCOUNTING ENTRIES</span><span>DEBIT = CREDIT</span></div><div className="voucher-entry-line debit-line"><label>Debit account<select value={debitLedger} onChange={(event) => setDebitLedger(event.target.value)}>{accountOptions.map((item) => <option key={item}>{item}</option>)}</select></label><label>Debit (INR)<input inputMode="decimal" type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" /></label></div><div className="voucher-entry-line credit-line"><label>Credit account<select value={creditLedger} onChange={(event) => setCreditLedger(event.target.value)}>{accountOptions.map((item) => <option key={item}>{item}</option>)}</select></label><label>Credit (INR)<input inputMode="decimal" type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" /></label></div><div className="balance-check"><span>Demo balance check · {amount ? formatMoney(Number(amount)) : '—'}</span>{Number(amount) > 0 ? <strong className="balanced"><Check size={14} /> Balanced</strong> : <strong className="unbalanced">Enter an amount</strong>}</div>{error && <div className="form-error" role="alert">{error}</div>}</div><div className="modal-footer"><button className="button button-outline" onClick={onClose}>Cancel</button><button className="button button-primary" onClick={saveDraft}>Save demo draft</button></div></section></div>
}

export default App
