import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Check,
  ChevronRight,
  CircleHelp,
  LoaderCircle,
  Plus,
  ShieldCheck,
  SkipForward,
  UsersRound,
  X,
} from 'lucide-react';
import { moduleDetails, moduleGroups } from '../data/modules';
import AccountingWorkspace from './AccountingWorkspace';
import type { AuthUser } from './AuthDialog';

type Stage = 'selection' | 'profile' | 'verification' | 'activation' | 'invite' | 'dashboard';
type Profile = {
  display_name: string;
  company_name: string;
  phone: string | null;
  selected_modules: string[];
  email_verified_at: string | null;
  activated_at: string | null;
};
type Invite = { name: string; email: string };

type OnboardingProps = {
  user: AuthUser | null;
  onAuthenticated: (user: AuthUser) => void;
  onClose: () => void;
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
  const result = response.status === 204 ? null : await response.json();
  if (!response.ok) {
    throw new Error(
      (result as { message?: string } | null)?.message ??
        'We could not save this step. Please try again.',
    );
  }
  return result as T;
}

export default function OnboardingFlow({ user, onAuthenticated, onClose }: OnboardingProps) {
  const [stage, setStage] = useState<Stage>('selection');
  const [selected, setSelected] = useState<string[]>([]);
  const [activeGroup, setActiveGroup] = useState(moduleGroups[0].name);
  const [activeModule, setActiveModule] = useState<string | null>(null);
  const [profile, setProfile] = useState({ displayName: '', companyName: '', phone: '' });
  const [email, setEmail] = useState(user?.email ?? '');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [developmentCode, setDevelopmentCode] = useState('');
  const [invites, setInvites] = useState<Invite[]>([{ name: '', email: '' }]);
  const [events, setEvents] = useState<Array<{ event_type: string; created_at: string }>>([]);
  const [loading, setLoading] = useState(Boolean(user));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const skipNextHydrate = useRef(false);
  const activeGroupData = moduleGroups.find((group) => group.name === activeGroup) ?? moduleGroups[0];
  const activeModuleGroup = moduleGroups.find((group) => group.modules.includes(activeModule ?? '')) ?? activeGroupData;
  const selectedDetails = selected.map((name) => ({
    name,
    group: moduleGroups.find((group) => group.modules.includes(name))?.name ?? '',
    summary: moduleDetails[name]?.summary ?? '',
  }));
  const stepIndex = useMemo(
    () => ['selection', 'profile', 'verification', 'activation', 'invite', 'dashboard'].indexOf(stage),
    [stage],
  );

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    if (skipNextHydrate.current) {
      skipNextHydrate.current = false;
      return;
    }
    let active = true;
    request<{ onboarding: Profile | null }>('/v1/onboarding')
      .then(({ onboarding }) => {
        if (!active || !onboarding) return;
        setProfile({
          displayName: onboarding.display_name,
          companyName: onboarding.company_name,
          phone: onboarding.phone ?? '',
        });
        setSelected(onboarding.selected_modules);
        if (onboarding.activated_at) setStage('dashboard');
        else if (onboarding.email_verified_at) setStage('activation');
        else setStage('verification');
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load your workspace.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    if (!user || stage !== 'dashboard') return;
    let active = true;
    async function recordWorkspaceOpen() {
      try {
        await request('/v1/onboarding/activity', {
          method: 'POST',
          body: JSON.stringify({ event: 'dashboard_opened' }),
        });
        if (selected.length === 1) {
          setActiveModule(selected[0]);
          await request('/v1/onboarding/activity', {
            method: 'POST',
            body: JSON.stringify({ event: 'module_opened', module: selected[0] }),
          });
        } else setActiveModule(null);
        const result = await request<{ events: Array<{ event_type: string; created_at: string }> }>('/v1/onboarding/events');
        if (active) setEvents(result.events);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Could not load workspace activity.');
      }
    }
    void recordWorkspaceOpen();
    return () => {
      active = false;
    };
  }, [selected, stage]);

  function toggleModule(name: string) {
    setSelected((current) =>
      current.includes(name) ? current.filter((item) => item !== name) : [...current, name],
    );
    setActiveModule((current) => (current === name ? null : current));
  }

  async function saveProfile() {
    const result = await request<{ onboarding: Profile }>('/v1/onboarding', {
      method: 'PUT',
      body: JSON.stringify({
        displayName: profile.displayName,
        companyName: profile.companyName,
        phone: profile.phone,
        selectedModules: selected,
      }),
    });
    setSelected(result.onboarding.selected_modules);
    setStage(result.onboarding.email_verified_at ? 'activation' : 'verification');
  }

  async function submitProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      let account = user;
      if (!account) {
        const result = await request<{ user: AuthUser }>('/v1/auth/register', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        account = result.user;
        skipNextHydrate.current = true;
        onAuthenticated(account);
      }
      await saveProfile();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'We could not create your workspace.');
    } finally {
      setSaving(false);
    }
  }

  async function sendCode() {
    setError('');
    setSaving(true);
    try {
      const result = await request<{ developmentCode?: string }>('/v1/onboarding/verification/send', {
        method: 'POST',
      });
      setDevelopmentCode(result.developmentCode ?? '');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not request a verification code.');
    } finally {
      setSaving(false);
    }
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      await request('/v1/onboarding/verification/confirm', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      setStage('activation');
      setCode('');
      setDevelopmentCode('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The code could not be verified.');
    } finally {
      setSaving(false);
    }
  }

  async function activate() {
    setError('');
    setSaving(true);
    try {
      await request('/v1/onboarding/activate', { method: 'POST' });
      setStage('invite');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Workspace activation failed.');
    } finally {
      setSaving(false);
    }
  }

  async function skipInvites() {
    setError('');
    setSaving(true);
    try {
      await request('/v1/onboarding/invitations/skip', { method: 'POST' });
      setStage('dashboard');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save your choice.');
    } finally {
      setSaving(false);
    }
  }

  async function saveInvites(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const filledInvites = invites.filter((invite) => invite.name.trim() || invite.email.trim());
    if (!filledInvites.length) {
      setError('Add at least one teammate, or choose to do this later.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      await request('/v1/onboarding/invitations', {
        method: 'POST',
        body: JSON.stringify({ invitations: filledInvites }),
      });
      setStage('dashboard');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the invitations.');
    } finally {
      setSaving(false);
    }
  }

  async function openModule(name: string) {
    setActiveModule(name);
    try {
      await request('/v1/onboarding/activity', {
        method: 'POST',
        body: JSON.stringify({ event: 'module_opened', module: name }),
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not record this activity.');
    }
  }

  if (loading) {
    return <main className="onboarding-screen"><div className="onboarding-loading"><LoaderCircle className="spin" /> Loading your workspace…</div></main>;
  }

  return (
    <main className="onboarding-screen">
      <header className="onboarding-topbar">
        <a className="wordmark" href="#home" onClick={(event) => { event.preventDefault(); onClose(); }}>
          <span className="brand-mark" aria-hidden="true"><span /><span /><span /><span /></span>
          <span>charvix<span className="wordmark-light">one</span></span>
        </a>
        <div className="onboarding-top-actions">
          {user && <span className="onboarding-user">{user.email}</span>}
          <button type="button" className="onboarding-exit" onClick={onClose} aria-label="Close setup"><X size={18} /></button>
        </div>
      </header>

      <div className="onboarding-progress" aria-label="Workspace setup progress">
        {['Choose apps', 'Your details', 'Verify', 'Activate', 'Invite', 'Workspace'].map((label, index) => (
          <span className={index <= stepIndex ? 'progress-step progress-current' : 'progress-step'} key={label}>
            <i>{index < stepIndex ? <Check size={12} /> : index + 1}</i><small>{label}</small>
          </span>
        ))}
      </div>

      {error && <div className="onboarding-alert" role="alert">{error}<button type="button" onClick={() => setError('')} aria-label="Dismiss error"><X size={15} /></button></div>}

      {stage === 'selection' && (
        <section className="onboarding-content">
          <div className="onboarding-heading">
            <span className="section-kicker">A WORKSPACE THAT FITS</span>
            <h1>What would you like to bring together?</h1>
            <p>Pick one or more apps. You can change your choices as your business grows.</p>
          </div>
          <div className="app-picker">
            <div className="app-picker-main">
              <div className="group-tabs" role="tablist" aria-label="App categories">
                {moduleGroups.map((group) => (
                  <button
                    className={activeGroup === group.name ? 'group-tab group-tab-active' : 'group-tab'}
                    key={group.name}
                    onClick={() => setActiveGroup(group.name)}
                    role="tab"
                    aria-selected={activeGroup === group.name}
                    type="button"
                  >
                    <group.icon size={16} /><span>{group.name}</span>
                  </button>
                ))}
              </div>
              <div className="app-picker-grid">
                {activeGroupData.modules.map((name) => {
                  const detail = moduleDetails[name];
                  const checked = selected.includes(name);
                  return (
                    <div className={checked ? 'picker-app picker-app-selected' : 'picker-app'} key={name}>
                      <button
                        className="picker-app-toggle"
                        type="button"
                        onClick={() => toggleModule(name)}
                        aria-pressed={checked}
                      >
                        <span className="picker-check">{checked && <Check size={13} />}</span>
                        <strong>{name}</strong>
                        <span>{detail?.summary}</span>
                      </button>
                      <button type="button" className="picker-app-details" onClick={() => setActiveModule(name)}>
                        Details <ChevronRight size={13} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
            <aside className="selection-panel">
              <div className="selection-panel-heading">
                <span><BadgeCheck size={17} /> Your selection</span>
                <b>{selected.length}</b>
              </div>
              {selectedDetails.length ? (
                <div className="selected-app-list">
                  {selectedDetails.map(({ name, group }) => (
                    <div className="selected-app" key={name}>
                      <span><strong>{name}</strong><small>{group}</small></span>
                      <button type="button" aria-label={`Remove ${name}`} onClick={() => toggleModule(name)}><X size={14} /></button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="selection-empty">Choose the apps that match the work your team does.</p>
              )}
              {activeModule && !selected.includes(activeModule) && (
                <div className="app-detail-peek">
                  <button type="button" className="detail-peek-close" onClick={() => setActiveModule(null)} aria-label="Close details"><X size={14} /></button>
                  <small>APP OVERVIEW</small><strong>{activeModule}</strong>
                  <p>{moduleDetails[activeModule]?.detail}</p>
                  <button type="button" className="text-link" onClick={() => toggleModule(activeModule)}>Add this app <Plus size={14} /></button>
                </div>
              )}
              <button
                type="button"
                className="button button-dark picker-continue"
                disabled={!selected.length}
                onClick={() => { setError(''); setStage('profile'); }}
              >
                Continue <ArrowRight size={16} />
              </button>
              <p className="selection-footnote"><ShieldCheck size={13} /> You can add or remove apps later.</p>
            </aside>
          </div>
        </section>
      )}

      {stage === 'profile' && (
        <section className="onboarding-content onboarding-narrow">
          <button type="button" className="onboarding-back" onClick={() => setStage('selection')}><ArrowLeft size={15} /> Back to app selection</button>
          <div className="onboarding-heading">
            <span className="section-kicker">A FEW DETAILS</span>
            <h1>Let’s set up your workspace.</h1>
            <p>We’ll use these details to personalize your account.</p>
          </div>
          <div className="profile-summary"><strong>{selected.length} {selected.length === 1 ? 'app' : 'apps'} selected</strong><span>{selected.join(' · ')}</span></div>
          <form className="onboarding-form" onSubmit={submitProfile}>
            {!user && <>
              <label htmlFor="onboard-email">Work email</label>
              <input id="onboard-email" autoComplete="email" type="email" maxLength={254} required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@company.com" />
            </>}
            <div className="form-two-col">
              <div><label htmlFor="onboard-name">Your name</label><input id="onboard-name" autoComplete="name" maxLength={160} required value={profile.displayName} onChange={(event) => setProfile({ ...profile, displayName: event.target.value })} placeholder="Jordan Lee" /></div>
              <div><label htmlFor="onboard-company">Company name</label><input id="onboard-company" autoComplete="organization" maxLength={160} required value={profile.companyName} onChange={(event) => setProfile({ ...profile, companyName: event.target.value })} placeholder="Northstar Studio" /></div>
            </div>
            <label htmlFor="onboard-phone">Phone <span>(optional)</span></label>
            <input id="onboard-phone" autoComplete="tel" type="tel" maxLength={60} value={profile.phone} onChange={(event) => setProfile({ ...profile, phone: event.target.value })} placeholder="+1 555 010 2040" />
            {!user && <>
              <label htmlFor="onboard-password">Create a password</label>
              <input id="onboard-password" autoComplete="new-password" type="password" minLength={12} maxLength={128} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 12 characters" />
            </>}
            <button type="submit" className="button button-dark onboarding-submit" disabled={saving || !selected.length}>
              {saving ? 'Saving…' : 'Start now'} {!saving && <ArrowRight size={16} />}
            </button>
          </form>
        </section>
      )}

      {stage === 'verification' && (
        <section className="onboarding-content onboarding-narrow centered-step">
          <span className="step-emblem"><ShieldCheck size={28} /></span>
          <span className="section-kicker">ACCOUNT SECURITY</span>
          <h1>Verify your email address.</h1>
          <p>Confirm access to <strong>{user?.email}</strong> before activating your workspace.</p>
          <div className="demo-email-note">
            <CircleHelp size={17} />
            <span><strong>Local development mode</strong>Email delivery is not connected. A one-time code will be displayed here for this prototype. Production verification is blocked until an email provider is configured.</span>
          </div>
          {!developmentCode ? (
            <button type="button" className="button button-dark onboarding-submit" onClick={sendCode} disabled={saving}>
              {saving ? 'Preparing code…' : 'Generate verification code'} {!saving && <ArrowRight size={16} />}
            </button>
          ) : (
            <>
              <div className="development-code"><small>DEVELOPMENT-ONLY CODE</small><strong>{developmentCode}</strong></div>
              <form className="onboarding-form" onSubmit={verifyCode}>
                <label htmlFor="verification-code">Six-digit code</label>
                <input id="verification-code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" />
                <button type="submit" className="button button-dark onboarding-submit" disabled={saving || code.length !== 6}>
                  {saving ? 'Checking…' : 'Verify email'} {!saving && <ArrowRight size={16} />}
                </button>
              </form>
              <button type="button" className="onboarding-text-button" onClick={sendCode} disabled={saving}>Generate a new code</button>
            </>
          )}
        </section>
      )}

      {stage === 'activation' && (
        <section className="onboarding-content onboarding-narrow centered-step">
          <span className="step-emblem"><Check size={28} /></span>
          <span className="section-kicker">EMAIL CONFIRMED</span>
          <h1>Your workspace is ready to activate.</h1>
          <p>Activate {profile.companyName || 'your company workspace'} and open the apps you selected.</p>
          <div className="activation-summary"><strong>Your apps</strong><span>{selected.join(' · ')}</span></div>
          <button type="button" className="button button-dark onboarding-submit" onClick={activate} disabled={saving}>
            {saving ? 'Activating…' : 'Activate workspace'} {!saving && <ArrowRight size={16} />}
          </button>
        </section>
      )}

      {stage === 'invite' && (
        <section className="onboarding-content onboarding-narrow">
          <span className="section-kicker">MAKE IT A TEAM EFFORT</span>
          <h1>Bring a teammate along.</h1>
          <p className="invite-intro">Save teammate details now, or come back to this later from workspace settings.</p>
          <div className="demo-email-note"><CircleHelp size={17} /><span><strong>Email delivery is not configured</strong>Saved invitations will be listed for your workspace, but no email will be sent in this local prototype.</span></div>
          <form className="onboarding-form" onSubmit={saveInvites}>
            {invites.map((invite, index) => (
              <div className="invite-row" key={index}>
                <label><span>Teammate name</span><input autoComplete="name" maxLength={160} value={invite.name} onChange={(event) => setInvites((rows) => rows.map((row, i) => i === index ? { ...row, name: event.target.value } : row))} placeholder="Alex Morgan" /></label>
                <label><span>Work email</span><input autoComplete="email" type="email" maxLength={254} value={invite.email} onChange={(event) => setInvites((rows) => rows.map((row, i) => i === index ? { ...row, email: event.target.value } : row))} placeholder="alex@company.com" /></label>
                {invites.length > 1 && <button className="remove-invite" type="button" onClick={() => setInvites((rows) => rows.filter((_, i) => i !== index))} aria-label="Remove teammate"><X size={15} /></button>}
              </div>
            ))}
            {invites.length < 10 && <button type="button" className="add-invite" onClick={() => setInvites((rows) => [...rows, { name: '', email: '' }])}><Plus size={15} /> Add another teammate</button>}
            <button type="submit" className="button button-dark onboarding-submit" disabled={saving}>{saving ? 'Saving…' : 'Save invitations'} {!saving && <ArrowRight size={16} />}</button>
          </form>
          <button type="button" className="onboarding-text-button" onClick={skipInvites} disabled={saving}><SkipForward size={15} /> Skip for now</button>
        </section>
      )}

      {stage === 'dashboard' && (
        <section className="onboarding-content dashboard-home">
          <div className="workspace-welcome">
            <div><span className="section-kicker">YOUR WORKSPACE</span><h1>{profile.companyName || 'Welcome to your workspace'}<span> ✳</span></h1><p>Good to have you here, {profile.displayName || user?.email}.</p></div>
            <span className="workspace-status"><BadgeCheck size={16} /> Active</span>
          </div>
          {activeModule === 'Accounting' ? (
            <AccountingWorkspace onBack={() => setActiveModule(null)} />
          ) : (
          <div className="dashboard-welcome-grid">
            <div className="workspace-apps">
              <div className="workspace-section-heading"><div><h2>Your apps</h2><p>Choose an app to open its workspace.</p></div><b>{selected.length}</b></div>
              {activeModule ? (
                <div className="module-workspace">
                  <button type="button" className="onboarding-back" onClick={() => setActiveModule(null)}><ArrowLeft size={15} /> All apps</button>
                  <div className="module-workspace-mark"><activeModuleGroup.icon size={22} /></div>
                  <span className="section-kicker">{moduleGroups.find((group) => group.modules.includes(activeModule))?.name}</span>
                  <h2>{activeModule}</h2>
                  <p>{moduleDetails[activeModule]?.detail}</p>
                  <div className="workspace-empty-state"><span><activeModuleGroup.icon size={20} /></span><strong>Your {activeModule} workspace is ready.</strong><p>As this module is developed, its records and actions will appear here.</p></div>
                </div>
              ) : (
                <div className="workspace-app-grid">
                  {selected.map((name) => {
                    const group = moduleGroups.find((item) => item.modules.includes(name))!;
                    return <button type="button" className="workspace-app-card" key={name} onClick={() => openModule(name)}>
                      <span className={`workspace-app-icon accent-${group.accent}`}><group.icon size={18} /></span>
                      <strong>{name}</strong><small>{group.name}</small><ChevronRight size={16} />
                    </button>;
                  })}
                </div>
              )}
            </div>
            <aside className="workspace-activity">
              <div className="workspace-section-heading"><div><h2>Setup activity</h2><p>Recent workspace changes.</p></div><UsersRound size={18} /></div>
              {events.length ? <div className="setup-events">
                {events.slice(0, 7).map((event, index) => <div className="setup-event" key={`${event.event_type}-${event.created_at}-${index}`}>
                  <i /><span><strong>{event.event_type.replaceAll('_', ' ')}</strong><small>{new Date(event.created_at).toLocaleString()}</small></span>
                </div>)}
              </div> : <p className="selection-empty">Your workspace setup activity will appear here.</p>}
              <button type="button" className="workspace-add-app" onClick={() => { setActiveModule(null); setActiveGroup(moduleGroups[0].name); setStage('selection'); }}><Plus size={15} /> Add or change apps</button>
            </aside>
          </div>
          )}
        </section>
      )}
      <footer className="onboarding-footer"><span>Charvix One · A workspace built around your work</span><a href="#help" onClick={(event) => event.preventDefault()}>Need help? <CircleHelp size={14} /></a></footer>

      {activeModule && stage === 'selection' && selected.includes(activeModule) && (
        <div className="onboarding-detail-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setActiveModule(null); }}>
          <section className="onboarding-detail" role="dialog" aria-modal="true" aria-labelledby="selected-detail-title">
            <button type="button" className="detail-peek-close" onClick={() => setActiveModule(null)} aria-label="Close app details"><X size={17} /></button>
            <span className="section-kicker">{moduleGroups.find((group) => group.modules.includes(activeModule))?.name}</span>
            <h2 id="selected-detail-title">{activeModule}</h2>
            <p>{moduleDetails[activeModule]?.detail}</p>
            <div className="activation-summary"><strong>What it helps with</strong><span>{moduleDetails[activeModule]?.outcome}</span></div>
            <button type="button" className="button button-dark" onClick={() => setActiveModule(null)}>Done <Check size={15} /></button>
          </section>
        </div>
      )}
    </main>
  );
}
