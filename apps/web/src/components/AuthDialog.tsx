import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff, X } from 'lucide-react';

export type AuthUser = { id: string; email: string };
export type AuthMode = 'login' | 'register';

type AuthDialogProps = {
  mode: AuthMode;
  onClose: () => void;
  onSuccess: (user: AuthUser) => void;
  onModeChange: (mode: AuthMode) => void;
};

export default function AuthDialog({
  mode,
  onClose,
  onSuccess,
  onModeChange,
}: AuthDialogProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const response = await fetch(`/v1/auth/${mode}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const result = (await response.json()) as {
        user?: AuthUser;
        message?: string;
      };
      if (!response.ok || !result.user) {
        setError(result.message ?? 'We could not complete your request. Please try again.');
        return;
      }
      onSuccess(result.user);
    } catch {
      setError('The sign-in service is unavailable. Check that the API is running and try again.');
    } finally {
      setSubmitting(false);
    }
  }

  const isLogin = mode === 'login';

  return (
    <div
      className="auth-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="auth-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-title"
      >
        <button className="auth-close" type="button" aria-label="Close dialog" onClick={onClose}>
          <X size={19} />
        </button>
        <span className="auth-mark" aria-hidden="true">✳</span>
        <span className="section-kicker">YOUR WORKSPACE, YOUR WAY</span>
        <h2 id="auth-title">{isLogin ? 'Welcome back.' : 'Make room for more.'}</h2>
        <p className="auth-intro">
          {isLogin
            ? 'Sign in to pick up where your team left off.'
            : 'Create your Charvix One account to get started.'}
        </p>
        <form onSubmit={submit}>
          <label htmlFor="auth-email">Work email</label>
          <input
            autoComplete="email"
            autoFocus
            id="auth-email"
            maxLength={254}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@company.com"
            required
            type="email"
            value={email}
          />
          <label htmlFor="auth-password">Password</label>
          <div className="password-field">
            <input
              autoComplete={isLogin ? 'current-password' : 'new-password'}
              id="auth-password"
              maxLength={128}
              minLength={isLogin ? undefined : 12}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={isLogin ? 'Your password' : 'At least 12 characters'}
              required
              type={showPassword ? 'text' : 'password'}
              value={password}
            />
            <button
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword(!showPassword)}
            >
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="button button-dark auth-submit" disabled={submitting} type="submit">
            {submitting ? 'One moment…' : isLogin ? 'Sign in' : 'Create account'}
            {!submitting && <ArrowRight size={16} />}
          </button>
        </form>
        <p className="auth-switch">
          {isLogin ? 'New to Charvix One?' : 'Already have a workspace?'}{' '}
          <button type="button" onClick={() => onModeChange(isLogin ? 'register' : 'login')}>
            {isLogin ? 'Create an account' : 'Sign in'}
          </button>
        </p>
      </section>
    </div>
  );
}
