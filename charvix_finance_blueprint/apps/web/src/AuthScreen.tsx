import { useState, type FormEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  ChevronRight,
  CircleHelp,
  LockKeyhole,
  Mail,
  ShieldCheck,
} from 'lucide-react'

export type AuthView = 'login' | 'forgot' | 'register' | 'invite' | 'workspaces'

type AuthScreenProps = {
  view: AuthView
  onViewChange: (view: AuthView) => void
  onEnterDemo: (company?: string) => void
}

const demoWorkspaces = [
  { name: 'Charvix Group', detail: '2 companies · Workspace admin', initials: 'CG', color: 'workspace-green', company: 'Charvix Technologies' },
  { name: 'Charvix Design Collective', detail: '1 company · Accountant', initials: 'CD', color: 'workspace-blue', company: 'Charvix Design Studio' },
]

export default function AuthScreen({ view, onViewChange, onEnterDemo }: AuthScreenProps) {
  const [notice, setNotice] = useState('')

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (view === 'forgot') {
      setNotice('Password reset is a preview only. No email was sent.')
      return
    }
    if (view === 'register') {
      setNotice('Workspace registration is a preview only. No account or workspace was created.')
      return
    }
    if (view === 'invite') {
      setNotice('Invitation acceptance is a preview only. No membership was created.')
      return
    }
    onViewChange('workspaces')
  }

  return (
    <main className="auth-page">
      <section className="auth-brand-panel">
        <div className="auth-brand">
          <span className="auth-brand-mark">C</span>
          <span>CharvixONE<small>FINANCE</small></span>
        </div>
        <div className="auth-brand-content">
          <span className="auth-overline">FINANCE, IN GOOD ORDER</span>
          <h1>Clarity for your books.<br /><em>Confidence</em> for what’s next.</h1>
          <p>One calm place to manage companies, understand your numbers, and keep your business moving.</p>
          <div className="auth-proof"><span><Check size={14} /> Multiple companies</span><span><Check size={14} /> A clearer view of your finances</span></div>
        </div>
        <div className="auth-brand-foot"><ShieldCheck size={15} /> Thoughtfully designed for business finance</div>
        <div className="auth-decoration decoration-one" />
        <div className="auth-decoration decoration-two" />
      </section>

      <section className="auth-form-panel">
        <div className="auth-form-wrap">
          {view === 'workspaces' ? (
            <WorkspacePicker onViewChange={onViewChange} onEnterDemo={onEnterDemo} />
          ) : (
            <AuthForm
              view={view}
              notice={notice}
              onClearNotice={() => setNotice('')}
              onSubmit={handleSubmit}
              onViewChange={onViewChange}
              onEnterDemo={() => onViewChange('workspaces')}
            />
          )}
          <p className="auth-legal">By continuing, you agree to our Terms and Privacy Policy.</p>
        </div>
      </section>
    </main>
  )
}

function AuthForm({
  view,
  notice,
  onClearNotice,
  onSubmit,
  onViewChange,
  onEnterDemo,
}: {
  view: Exclude<AuthView, 'workspaces'>
  notice: string
  onClearNotice: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onViewChange: (view: AuthView) => void
  onEnterDemo: () => void
}) {
  if (view === 'forgot') {
    return (
      <>
        <button className="auth-back" onClick={() => { onClearNotice(); onViewChange('login') }}><ArrowLeft size={15} /> Back to sign in</button>
        <div className="auth-form-heading"><span className="auth-icon"><LockKeyhole size={19} /></span><h2>Reset your password</h2><p>Enter your work email and we’ll help you get back in.</p></div>
        <form className="auth-form" onSubmit={onSubmit}>
          <label>Work email<input type="email" placeholder="you@company.com" required autoComplete="email" /></label>
          {notice && <p className="auth-notice" role="status">{notice}</p>}
          <button className="auth-submit" type="submit">Continue <ArrowRight size={16} /></button>
        </form>
      </>
    )
  }

  if (view === 'register') {
    return (
      <>
        <button className="auth-back" onClick={() => onViewChange('login')}><ArrowLeft size={15} /> Back to sign in</button>
        <div className="auth-form-heading"><span className="auth-icon"><Building2 size={19} /></span><h2>Create your workspace</h2><p>Start with a workspace for your business.</p></div>
        <form className="auth-form" onSubmit={onSubmit}>
          <label>Your name<input placeholder="e.g. Ananya Rao" required autoComplete="name" /></label>
          <label>Work email<input type="email" placeholder="you@company.com" required autoComplete="email" /></label>
          <label>Workspace name<input placeholder="e.g. Acme Group" required /></label>
          <label>Create password<input type="password" placeholder="At least 8 characters" minLength={8} required autoComplete="new-password" /></label>
          <p className="auth-demo-disclaimer"><ShieldCheck size={14} /> Demo only. This will not create an account or store your information.</p>
          {notice && <p className="auth-notice" role="status">{notice}</p>}
          <button className="auth-submit" type="submit">Continue to workspace <ArrowRight size={16} /></button>
        </form>
        <p className="auth-switch">Already have an account? <button onClick={() => onViewChange('login')}>Sign in</button></p>
      </>
    )
  }

  if (view === 'invite') {
    return (
      <>
        <button className="auth-back" onClick={() => onViewChange('login')}><ArrowLeft size={15} /> Back to sign in</button>
        <div className="invite-preview"><span className="invite-avatar">CG</span><span><small>WORKSPACE INVITATION</small><strong>Charvix Group</strong></span></div>
        <div className="auth-form-heading invite-heading"><h2>You’re invited</h2><p>Join your team to work together in Charvix Finance.</p></div>
        <form className="auth-form" onSubmit={onSubmit}>
          <label>Your name<input placeholder="e.g. Ananya Rao" required autoComplete="name" /></label>
          <label>Invited email<input type="email" placeholder="you@company.com" required autoComplete="email" /></label>
          <label>Create password<input type="password" placeholder="At least 8 characters" minLength={8} required autoComplete="new-password" /></label>
          <p className="auth-demo-disclaimer"><ShieldCheck size={14} /> Preview invitation only. No membership or account will be created.</p>
          {notice && <p className="auth-notice" role="status">{notice}</p>}
          <button className="auth-submit" type="submit">Accept invitation <ArrowRight size={16} /></button>
        </form>
      </>
    )
  }

  return (
    <>
      <div className="auth-form-heading"><span className="auth-icon"><LockKeyhole size={19} /></span><h2>Welcome back</h2><p>Sign in to your CharvixONE workspace.</p></div>
      <form className="auth-form" onSubmit={onSubmit}>
        <label>Work email<span className="auth-input-wrap"><Mail size={15} /><input type="email" placeholder="you@company.com" required autoComplete="email" /></span></label>
        <label>Password<input type="password" placeholder="Enter your password" required autoComplete="current-password" /></label>
        <button className="auth-forgot-link" type="button" onClick={() => { onClearNotice(); onViewChange('forgot') }}>Forgot password?</button>
        <button className="auth-submit" type="submit">Sign in <ArrowRight size={16} /></button>
      </form>
      <p className="auth-demo-disclaimer login-disclaimer"><ShieldCheck size={14} /> Preview only. Sign-in does not verify or store credentials.</p>
      <div className="auth-or"><span />or<span /></div>
      <button className="auth-demo-button" onClick={onEnterDemo}><span className="demo-workspace-mark">C</span>Explore the demo workspace <ChevronRight size={16} /></button>
      <p className="auth-switch">New to CharvixONE? <button onClick={() => onViewChange('register')}>Create a workspace</button></p>
      <button className="auth-invite-link" onClick={() => onViewChange('invite')}><CircleHelp size={14} /> Have an invitation? Accept it here</button>
    </>
  )
}

function WorkspacePicker({ onViewChange, onEnterDemo }: { onViewChange: (view: AuthView) => void; onEnterDemo: (company?: string) => void }) {
  return (
    <>
      <button className="auth-back" onClick={() => onViewChange('login')}><ArrowLeft size={15} /> Back to sign in</button>
      <div className="auth-form-heading workspace-heading"><span className="auth-icon"><Building2 size={19} /></span><h2>Choose a workspace</h2><p>Select a workspace to continue to your books.</p></div>
      <div className="workspace-picker-list">
        {demoWorkspaces.map((workspace) => (
          <button className="workspace-picker-card" key={workspace.name} onClick={() => onEnterDemo(workspace.company)}>
            <span className={`workspace-picker-mark ${workspace.color}`}>{workspace.initials}</span>
            <span className="workspace-picker-copy"><strong>{workspace.name}</strong><small>{workspace.detail}</small></span>
            <ChevronRight size={17} />
          </button>
        ))}
      </div>
      <p className="workspace-demo-note"><ShieldCheck size={14} /> Demo workspaces only. No user identity is verified.</p>
      <button className="workspace-create-link" onClick={() => onViewChange('register')}><span><Building2 size={15} /> Create a new workspace</span><ArrowRight size={15} /></button>
    </>
  )
}
