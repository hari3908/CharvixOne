import { useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  BadgeHelp,
  BadgeDollarSign,
  Grid2X2,
  House,
  Layers3,
  Megaphone,
  UserRound,
} from 'lucide-react';
import { moduleGroups } from '../data/modules';
import type { AuthMode, AuthUser } from './AuthDialog';

type HeaderProps = {
  user: AuthUser | null;
  onOpenAuth: (mode: AuthMode) => void;
  onStartOnboarding: () => void;
  onLogout: () => void;
};

export default function Header({ user, onOpenAuth, onStartOnboarding, onLogout }: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  const closeMenus = () => {
    setMenuOpen(false);
  };

  return (
    <header className="site-header">
      <div className="announcement-ribbon">
        <span className="ribbon-message"><span className="ribbon-spark">✳</span> Meet the tools that make room for great work.</span>
        <a href="#modules" onClick={closeMenus}>Explore 30 tools <ArrowRight size={14} /></a>
      </div>
      <div className="header-main">
        <a className="wordmark" href="#home" aria-label="Charvix One home" onClick={closeMenus}>
          <span className="brand-mark" aria-hidden="true"><span /><span /><span /><span /></span>
          <span>charvix<span className="wordmark-light">one</span></span>
        </a>
        <button
          className="mobile-account-button"
          type="button"
          aria-label={user ? `Sign out ${user.email}` : 'Sign in or create an account'}
          onClick={user ? onLogout : () => onOpenAuth('login')}
        >
          <UserRound size={20} />
        </button>
        <nav className="main-nav" aria-label="Main navigation">
          <div className="products-nav">
            <button
              type="button"
              className={`nav-link products-trigger ${menuOpen ? 'nav-active' : ''}`}
              aria-expanded={menuOpen}
              aria-controls="products-menu"
              onClick={() => setMenuOpen(!menuOpen)}
            >
              Products <ArrowDown size={14} className={menuOpen ? 'arrow-up' : ''} />
            </button>
            {menuOpen && (
              <div className="products-menu" id="products-menu">
                <div className="menu-heading">
                  <span>One platform, all connected</span>
                  <a href="#modules" onClick={closeMenus}>
                    Explore all products <ArrowRight size={14} />
                  </a>
                </div>
                <div className="menu-groups">
                  {moduleGroups.map((group) => (
                    <a
                      className="menu-group"
                      href={`#${group.name.toLowerCase().replaceAll(' ', '-')}`}
                      key={group.name}
                      onClick={closeMenus}
                    >
                      <span className={`menu-icon accent-${group.accent}`}><group.icon size={17} /></span>
                      <span><strong>{group.name}</strong><small>{group.modules.slice(0, 3).join(' · ')}</small></span>
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
          <a className="nav-link" href="#why-charvix" onClick={closeMenus}>Why Charvix</a>
          <a className="nav-link" href="#modules" onClick={closeMenus}>Solutions</a>
          <a className="nav-link" href="#contact" onClick={closeMenus}>Resources</a>
          {user ? (
            <button className="nav-signin nav-user" type="button" onClick={onLogout} title="Sign out">
              {user.email} · Sign out
            </button>
          ) : (
            <button className="nav-signin" type="button" onClick={() => onOpenAuth('login')}>Sign in</button>
          )}
          {!user && (
            <button className="button button-small button-dark nav-cta" type="button" onClick={onStartOnboarding}>
              Get started <ArrowRight size={15} />
            </button>
          )}
        </nav>
      </div>
      {menuOpen && <button className="menu-dismiss" aria-label="Close products menu" onClick={closeMenus} />}
    </header>
  );
}

export function MobileBottomNav() {
  return (
    <nav className="mobile-bottom-nav" aria-label="Quick navigation">
      <a className="mobile-nav-item" href="#home"><House size={21} /><span>Home</span></a>
      <a className="mobile-nav-item" href="#modules"><Grid2X2 size={21} /><span>Modules</span></a>
      <a className="mobile-nav-item" href="#finance"><BadgeDollarSign size={21} /><span>Finance</span></a>
      <a className="mobile-nav-item" href="#sales"><Layers3 size={21} /><span>Sales</span></a>
      <a className="mobile-nav-item" href="#marketing"><Megaphone size={21} /><span>Marketing</span></a>
      <a className="mobile-nav-item" href="#contact"><BadgeHelp size={21} /><span>Support</span></a>
    </nav>
  );
}
