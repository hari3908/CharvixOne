import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  CircleHelp,
  Download,
  FilePlus2,
  Landmark,
  LoaderCircle,
  Plus,
  Search,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';

type AccountType = 'asset' | 'liability' | 'equity' | 'income' | 'expense';
type AccountingAccount = {
  id: string;
  code: string;
  name: string;
  accountType: AccountType;
  balance: number;
  isSystem: boolean;
  isActive: boolean;
};
type JournalEntry = {
  id: string;
  entryDate: string;
  description: string;
  reference: string | null;
  debitCode: string;
  debitAccount: string;
  creditCode: string;
  creditAccount: string;
  amount: number;
  createdAt: string;
};
type LedgerLine = {
  entryId: string;
  entryDate: string;
  description: string;
  reference: string | null;
  side: 'debit' | 'credit';
  amount: number;
  accountId: string;
  accountCode: string;
  accountName: string;
  counterAccount: string;
};
type Overview = {
  accounts: AccountingAccount[];
  entries: JournalEntry[];
  summary: {
    cash: number;
    receivables: number;
    payables: number;
    income: number;
    expenses: number;
    netIncome: number;
    accountCount: number;
    entryCount: number;
  };
};
type Page = 'overview' | 'journal' | 'accounts' | 'ledger' | 'reports';
type EntryForm = {
  entryDate: string;
  description: string;
  reference: string;
  debitAccountId: string;
  creditAccountId: string;
  amount: string;
};

const accountTypes: Array<{ value: AccountType; label: string }> = [
  { value: 'asset', label: 'Asset' },
  { value: 'liability', label: 'Liability' },
  { value: 'equity', label: 'Equity' },
  { value: 'income', label: 'Income' },
  { value: 'expense', label: 'Expense' },
];

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const displayDate = (value: string) =>
  new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: 'include',
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });
  const payload = response.status === 204 ? null : await response.json();
  if (!response.ok) {
    throw new Error(
      (payload as { message?: string } | null)?.message ??
        'The accounting request could not be completed.',
    );
  }
  return payload as T;
}

function emptyEntryForm(accounts: AccountingAccount[]): EntryForm {
  const cash = accounts.find((account) => account.code === '1000')?.id ?? '';
  const income = accounts.find((account) => account.accountType === 'income')?.id ?? '';
  return {
    entryDate: new Date().toISOString().slice(0, 10),
    description: '',
    reference: '',
    debitAccountId: cash,
    creditAccountId: income,
    amount: '',
  };
}

export default function AccountingWorkspace({ onBack }: { onBack: () => void }) {
  const [page, setPage] = useState<Page>('overview');
  const [overview, setOverview] = useState<Overview | null>(null);
  const [ledger, setLedger] = useState<LedgerLine[]>([]);
  const [ledgerAccountId, setLedgerAccountId] = useState('');
  const [entrySearch, setEntrySearch] = useState('');
  const [showEntryForm, setShowEntryForm] = useState(false);
  const [showAccountForm, setShowAccountForm] = useState(false);
  const [entryForm, setEntryForm] = useState<EntryForm>(() => emptyEntryForm([]));
  const [accountForm, setAccountForm] = useState({ code: '', name: '', accountType: 'asset' as AccountType });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const accounts = overview?.accounts ?? [];
  const summary = overview?.summary;
  const filteredEntries = useMemo(() => {
    const query = entrySearch.trim().toLowerCase();
    if (!query) return overview?.entries ?? [];
    return (overview?.entries ?? []).filter((entry) =>
      [
        entry.description,
        entry.reference ?? '',
        entry.debitAccount,
        entry.creditAccount,
        entry.debitCode,
        entry.creditCode,
      ]
        .join(' ')
        .toLowerCase()
        .includes(query),
    );
  }, [entrySearch, overview?.entries]);

  async function loadOverview() {
    const result = await apiRequest<Overview>('/v1/accounting/overview');
    setOverview(result);
    setEntryForm((current) =>
      current.debitAccountId && current.creditAccountId
        ? current
        : emptyEntryForm(result.accounts),
    );
  }

  useEffect(() => {
    let active = true;
    apiRequest<Overview>('/v1/accounting/overview')
      .then((result) => {
        if (!active) return;
        setOverview(result);
        setEntryForm(emptyEntryForm(result.accounts));
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load Accounting.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (page !== 'ledger') return;
    let active = true;
    const query = ledgerAccountId ? `?accountId=${encodeURIComponent(ledgerAccountId)}` : '';
    apiRequest<{ ledger: LedgerLine[] }>(`/v1/accounting/ledger${query}`)
      .then((result) => {
        if (active) setLedger(result.ledger);
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load the ledger.');
      });
    return () => {
      active = false;
    };
  }, [ledgerAccountId, page]);

  async function submitEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      await apiRequest('/v1/accounting/entries', {
        method: 'POST',
        body: JSON.stringify({
          ...entryForm,
          amount: Number(entryForm.amount),
          reference: entryForm.reference || null,
        }),
      });
      await loadOverview();
      setPage('journal');
      setShowEntryForm(false);
      setEntryForm(emptyEntryForm(accounts));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not post this journal entry.');
    } finally {
      setSaving(false);
    }
  }

  async function submitAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      await apiRequest('/v1/accounting/accounts', {
        method: 'POST',
        body: JSON.stringify(accountForm),
      });
      await loadOverview();
      setShowAccountForm(false);
      setAccountForm({ code: '', name: '', accountType: 'asset' });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create this account.');
    } finally {
      setSaving(false);
    }
  }

  function exportJournal() {
    const rows = [
      ['Date', 'Description', 'Reference', 'Debit account', 'Credit account', 'Amount'],
      ...filteredEntries.map((entry) => [
        entry.entryDate.slice(0, 10),
        entry.description,
        entry.reference ?? '',
        `${entry.debitCode} ${entry.debitAccount}`,
        `${entry.creditCode} ${entry.creditAccount}`,
        entry.amount.toFixed(2),
      ]),
    ];
    const csv = rows
      .map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(','))
      .join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'charvix-accounting-journal.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  if (loading) {
    return (
      <div className="accounting-loading">
        <LoaderCircle className="spin" size={19} /> Loading your books…
      </div>
    );
  }

  if (!overview) {
    return (
      <section className="accounting-workspace">
        <button className="onboarding-back" type="button" onClick={onBack}>
          <ArrowLeft size={15} /> All apps
        </button>
        <div className="accounting-error" role="alert">{error || 'Accounting could not be loaded.'}</div>
      </section>
    );
  }

  return (
    <section className="accounting-workspace" aria-labelledby="accounting-title">
      <div className="accounting-header">
        <div>
          <button className="accounting-back" type="button" onClick={onBack}>
            <ArrowLeft size={14} /> All apps
          </button>
          <span className="section-kicker">FINANCE · ACCOUNTING</span>
          <h2 id="accounting-title">Books at a glance</h2>
          <p>Keep a clear record of what came in, what went out, and where it belongs.</p>
        </div>
        <button className="button button-dark accounting-primary" type="button" onClick={() => { setError(''); setShowEntryForm(true); }}>
          <Plus size={16} /> Record transaction
        </button>
      </div>

      {error && (
        <div className="accounting-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="Dismiss error"><X size={15} /></button>
        </div>
      )}

      <nav className="accounting-tabs" aria-label="Accounting sections">
        {([
          ['overview', 'Overview'],
          ['journal', 'Journal'],
          ['accounts', 'Chart of accounts'],
          ['ledger', 'Ledger'],
          ['reports', 'Reports'],
        ] as Array<[Page, string]>).map(([id, label]) => (
          <button
            type="button"
            className={page === id ? 'accounting-tab accounting-tab-active' : 'accounting-tab'}
            key={id}
            onClick={() => { setError(''); setPage(id); }}
            aria-current={page === id ? 'page' : undefined}
          >
            {label}
          </button>
        ))}
      </nav>

      {page === 'overview' && (
        <>
          <div className="accounting-metrics">
            <Metric icon={<Wallet size={17} />} label="Cash and bank" amount={summary!.cash} tone="green" />
            <Metric icon={<ArrowDownLeft size={17} />} label="Income to date" amount={summary!.income} tone="blue" />
            <Metric icon={<ArrowUpRight size={17} />} label="Expenses to date" amount={summary!.expenses} tone="amber" />
            <Metric icon={<TrendingUp size={17} />} label="Net income" amount={summary!.netIncome} tone={summary!.netIncome < 0 ? 'red' : 'violet'} />
          </div>
          <div className="accounting-content-grid">
            <section className="accounting-card accounting-journal-preview">
              <div className="accounting-card-heading">
                <div><h3>Recent journal entries</h3><p>Every transaction records equal debits and credits.</p></div>
                <button type="button" className="accounting-link" onClick={() => setPage('journal')}>View journal <ArrowRight size={14} /></button>
              </div>
              <JournalTable entries={overview.entries.slice(0, 6)} emptyLabel="Your posted transactions will appear here." />
            </section>
            <section className="accounting-card accounting-snapshot">
              <div className="accounting-card-heading">
                <div><h3>Account snapshot</h3><p>{summary!.accountCount} active accounts</p></div>
                <Landmark size={18} />
              </div>
              {accounts.slice(0, 6).map((account) => (
                <button
                  type="button"
                  className="accounting-snapshot-row"
                  key={account.id}
                  onClick={() => { setLedgerAccountId(account.id); setPage('ledger'); }}
                >
                  <span><small>{account.code}</small><strong>{account.name}</strong></span>
                  <b>{currency.format(account.balance)}</b>
                </button>
              ))}
              <button type="button" className="accounting-link accounting-snapshot-link" onClick={() => setPage('accounts')}>
                Open chart of accounts <ArrowRight size={14} />
              </button>
            </section>
          </div>
          <div className="accounting-note"><CircleHelp size={15} /><span>Starting chart is ready to use. Add accounts or post your first transaction to build your books.</span></div>
        </>
      )}

      {page === 'journal' && (
        <section className="accounting-card accounting-full-card">
          <div className="accounting-card-heading accounting-journal-toolbar">
            <div><h3>Journal</h3><p>{summary!.entryCount} posted {summary!.entryCount === 1 ? 'entry' : 'entries'}</p></div>
            <div className="accounting-actions">
              <label className="accounting-search"><Search size={15} /><input value={entrySearch} onChange={(event) => setEntrySearch(event.target.value)} placeholder="Search journal" aria-label="Search journal entries" /></label>
              <button type="button" className="accounting-secondary-button" onClick={exportJournal}><Download size={15} /> Export CSV</button>
              <button type="button" className="button button-dark accounting-primary" onClick={() => setShowEntryForm(true)}><Plus size={15} /> Record</button>
            </div>
          </div>
          <JournalTable entries={filteredEntries} emptyLabel={entrySearch ? 'No entries match your search.' : 'No entries yet. Record your first transaction to start the journal.'} />
        </section>
      )}

      {page === 'accounts' && (
        <section className="accounting-card accounting-full-card">
          <div className="accounting-card-heading accounting-journal-toolbar">
            <div><h3>Chart of accounts</h3><p>Accounts are grouped by how they affect your books.</p></div>
            <button type="button" className="button button-dark accounting-primary" onClick={() => setShowAccountForm(true)}><Plus size={15} /> New account</button>
          </div>
          <AccountTable accounts={accounts} onOpenLedger={(id) => { setLedgerAccountId(id); setPage('ledger'); }} />
        </section>
      )}

      {page === 'ledger' && (
        <section className="accounting-card accounting-full-card">
          <div className="accounting-card-heading accounting-journal-toolbar">
            <div><h3>General ledger</h3><p>Review every debit and credit by account.</p></div>
            <label className="accounting-select-wrap">
              <span>Account</span>
              <select value={ledgerAccountId} onChange={(event) => setLedgerAccountId(event.target.value)}>
                <option value="">All accounts</option>
                {accounts.map((account) => <option value={account.id} key={account.id}>{account.code} · {account.name}</option>)}
              </select>
              <ChevronDown size={14} />
            </label>
          </div>
          <LedgerTable ledger={ledger} />
        </section>
      )}

      {page === 'reports' && (
        <section className="accounting-report-grid">
          <section className="accounting-card accounting-report-card">
            <div className="accounting-card-heading"><div><h3>Income statement</h3><p>Activity recorded in your books</p></div><TrendingUp size={18} /></div>
            <ReportRow label="Income" value={summary!.income} />
            <ReportRow label="Expenses" value={-summary!.expenses} />
            <ReportRow label="Net income" value={summary!.netIncome} strong />
          </section>
          <section className="accounting-card accounting-report-card">
            <div className="accounting-card-heading"><div><h3>Balance sheet snapshot</h3><p>Current account balances</p></div><BookOpen size={18} /></div>
            <ReportRow label="Assets" value={accounts.filter((account) => account.accountType === 'asset').reduce((sum, account) => sum + account.balance, 0)} />
            <ReportRow label="Liabilities" value={summary!.payables} />
            <ReportRow label="Equity" value={accounts.filter((account) => account.accountType === 'equity').reduce((sum, account) => sum + account.balance, 0)} />
            <ReportRow label="Net income to date" value={summary!.netIncome} strong />
          </section>
          <p className="accounting-report-footnote"><CalendarDays size={14} /> Reports reflect all posted entries to date. Export the journal to work with your accountant.</p>
        </section>
      )}

      {showEntryForm && (
        <div className="accounting-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setShowEntryForm(false); }}>
          <section className="accounting-modal" role="dialog" aria-modal="true" aria-labelledby="entry-modal-title">
            <div className="accounting-modal-heading"><div><span className="section-kicker">DOUBLE-ENTRY JOURNAL</span><h3 id="entry-modal-title">Record a transaction</h3><p>Choose the account to debit and the account to credit.</p></div><button type="button" onClick={() => setShowEntryForm(false)} aria-label="Close transaction form"><X size={18} /></button></div>
            <form className="accounting-form" onSubmit={submitEntry}>
              <div className="accounting-form-two">
                <label>Date<input type="date" required value={entryForm.entryDate} onChange={(event) => setEntryForm({ ...entryForm, entryDate: event.target.value })} /></label>
                <label>Amount (USD)<input type="number" min="0.01" max="999999999999.99" step="0.01" required value={entryForm.amount} onChange={(event) => setEntryForm({ ...entryForm, amount: event.target.value })} placeholder="0.00" /></label>
              </div>
              <label>Description<input maxLength={240} required value={entryForm.description} onChange={(event) => setEntryForm({ ...entryForm, description: event.target.value })} placeholder="e.g. Client payment received" /></label>
              <label>Reference <span>(optional)</span><input maxLength={80} value={entryForm.reference} onChange={(event) => setEntryForm({ ...entryForm, reference: event.target.value })} placeholder="Invoice, receipt, or note number" /></label>
              <div className="accounting-form-two">
                <label>Debit account<select required value={entryForm.debitAccountId} onChange={(event) => setEntryForm({ ...entryForm, debitAccountId: event.target.value })}><option value="" disabled>Choose an account</option>{accounts.map((account) => <option value={account.id} key={account.id}>{account.code} · {account.name}</option>)}</select></label>
                <label>Credit account<select required value={entryForm.creditAccountId} onChange={(event) => setEntryForm({ ...entryForm, creditAccountId: event.target.value })}><option value="" disabled>Choose an account</option>{accounts.map((account) => <option value={account.id} key={account.id}>{account.code} · {account.name}</option>)}</select></label>
              </div>
              <div className="accounting-balance-hint"><Check size={14} /> This entry will post equal debit and credit amounts.</div>
              {error && <p className="accounting-form-error" role="alert">{error}</p>}
              <div className="accounting-modal-actions"><button type="button" className="accounting-cancel-button" disabled={saving} onClick={() => setShowEntryForm(false)}>Cancel</button><button type="submit" className="button button-dark accounting-primary" disabled={saving}>{saving ? 'Posting…' : 'Post entry'} {!saving && <ArrowRight size={15} />}</button></div>
            </form>
          </section>
        </div>
      )}

      {showAccountForm && (
        <div className="accounting-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setShowAccountForm(false); }}>
          <section className="accounting-modal accounting-account-modal" role="dialog" aria-modal="true" aria-labelledby="account-modal-title">
            <div className="accounting-modal-heading"><div><span className="section-kicker">CHART OF ACCOUNTS</span><h3 id="account-modal-title">Add an account</h3><p>Choose a unique code and accounting category.</p></div><button type="button" onClick={() => setShowAccountForm(false)} aria-label="Close account form"><X size={18} /></button></div>
            <form className="accounting-form" onSubmit={submitAccount}>
              <label>Account code<input inputMode="numeric" pattern="[0-9]{3,8}" maxLength={8} required value={accountForm.code} onChange={(event) => setAccountForm({ ...accountForm, code: event.target.value.replace(/\D/g, '') })} placeholder="e.g. 1200" /></label>
              <label>Account name<input maxLength={120} required value={accountForm.name} onChange={(event) => setAccountForm({ ...accountForm, name: event.target.value })} placeholder="e.g. Prepaid expenses" /></label>
              <label>Account type<select value={accountForm.accountType} onChange={(event) => setAccountForm({ ...accountForm, accountType: event.target.value as AccountType })}>{accountTypes.map((type) => <option value={type.value} key={type.value}>{type.label}</option>)}</select></label>
              {error && <p className="accounting-form-error" role="alert">{error}</p>}
              <div className="accounting-modal-actions"><button type="button" className="accounting-cancel-button" disabled={saving} onClick={() => setShowAccountForm(false)}>Cancel</button><button type="submit" className="button button-dark accounting-primary" disabled={saving}>{saving ? 'Saving…' : 'Create account'} {!saving && <ArrowRight size={15} />}</button></div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}

function Metric({
  icon,
  label,
  amount,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  amount: number;
  tone: string;
}) {
  return (
    <article className="accounting-metric-card">
      <span className={`accounting-metric-icon metric-${tone}`}>{icon}</span>
      <span className="accounting-metric-label">{label}</span>
      <strong>{currency.format(amount)}</strong>
      <small><span className="accounting-live-dot" /> Updated from posted journal entries</small>
    </article>
  );
}

function JournalTable({ entries, emptyLabel }: { entries: JournalEntry[]; emptyLabel: string }) {
  if (!entries.length) return <div className="accounting-empty"><FilePlus2 size={21} /><p>{emptyLabel}</p></div>;
  return (
    <div className="accounting-table-scroll">
      <table className="accounting-table">
        <thead><tr><th>Date</th><th>Description</th><th>Debit</th><th>Credit</th><th className="accounting-number">Amount</th></tr></thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.id}>
              <td className="accounting-date">{displayDate(entry.entryDate)}</td>
              <td><strong>{entry.description}</strong>{entry.reference && <small className="accounting-reference">{entry.reference}</small>}</td>
              <td><small className="accounting-code">{entry.debitCode}</small> {entry.debitAccount}</td>
              <td><small className="accounting-code">{entry.creditCode}</small> {entry.creditAccount}</td>
              <td className="accounting-number accounting-amount">{currency.format(entry.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AccountTable({
  accounts,
  onOpenLedger,
}: {
  accounts: AccountingAccount[];
  onOpenLedger: (id: string) => void;
}) {
  return (
    <div className="accounting-table-scroll">
      <table className="accounting-table accounting-account-table">
        <thead><tr><th>Code</th><th>Account</th><th>Type</th><th className="accounting-number">Balance (USD)</th><th>Source</th></tr></thead>
        <tbody>
          {accounts.map((account) => (
            <tr key={account.id} onClick={() => onOpenLedger(account.id)} tabIndex={0} onKeyDown={(event) => { if (event.key === 'Enter') onOpenLedger(account.id); }}>
              <td className="accounting-code">{account.code}</td><td><strong>{account.name}</strong></td>
              <td><span className={`accounting-type-badge type-${account.accountType}`}>{accountTypes.find((type) => type.value === account.accountType)?.label}</span></td>
              <td className="accounting-number accounting-amount">{currency.format(account.balance)}</td>
              <td><span className="accounting-source">{account.isSystem ? 'Starting account' : 'Custom'}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
      {!accounts.length && <div className="accounting-empty"><BookOpen size={21} /><p>No accounts are available yet.</p></div>}
    </div>
  );
}

function LedgerTable({ ledger }: { ledger: LedgerLine[] }) {
  if (!ledger.length) return <div className="accounting-empty"><BookOpen size={21} /><p>No posted entries for this account yet.</p></div>;
  return (
    <div className="accounting-table-scroll">
      <table className="accounting-table">
        <thead><tr><th>Date</th><th>Account</th><th>Description</th><th>Counter account</th><th className="accounting-number">Debit</th><th className="accounting-number">Credit</th></tr></thead>
        <tbody>
          {ledger.map((line) => (
            <tr key={`${line.entryId}-${line.side}`}>
              <td className="accounting-date">{displayDate(line.entryDate)}</td>
              <td><small className="accounting-code">{line.accountCode}</small> {line.accountName}</td>
              <td><strong>{line.description}</strong>{line.reference && <small className="accounting-reference">{line.reference}</small>}</td>
              <td>{line.counterAccount}</td>
              <td className="accounting-number">{line.side === 'debit' ? currency.format(line.amount) : '—'}</td>
              <td className="accounting-number">{line.side === 'credit' ? currency.format(line.amount) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReportRow({ label, value, strong = false }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className={strong ? 'accounting-report-row accounting-report-total' : 'accounting-report-row'}>
      <span>{label}</span><strong>{currency.format(value)}</strong>
    </div>
  );
}
