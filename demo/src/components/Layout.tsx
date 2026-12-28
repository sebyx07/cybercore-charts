import { Suspense, useEffect, useRef, useState } from 'react';

import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';

import { usePageMeta } from '../lib/usePageMeta';
import { legacyPath } from '../routes';
import { CHANGELOG_URL, CSS_URL, MAINTAINER_URL, NPM_URL, OWNER_URL, REPO_URL } from '../site';

import Arrival from './Arrival';
import PageFallback from './PageFallback';
import SearchButton from './SearchButton';
import ThemeSwitcher from './ThemeSwitcher';

const NAV = [
  { to: '/charts', label: 'Charts' },
  { to: '/gallery', label: 'Gallery' },
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/docs', label: 'Docs' },
];

function Layout() {
  const { pathname, hash } = useLocation();
  // Open only for the page it was opened on, so following a link closes it.
  const [menuOpenOn, setMenuOpenOn] = useState<string | null>(null);
  const menuOpen = menuOpenOn === pathname;
  const navigate = useNavigate();
  const navRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  usePageMeta();

  // Old hash routes (/#/line-charts) clicked while the site is already open.
  useEffect(() => {
    if (hash.startsWith('#/')) {
      void navigate(legacyPath(hash.slice(1)), { replace: true });
    }
  }, [hash, navigate]);

  useEffect(() => {
    if (!menuOpen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      // An Escape in the search dialog, which opens over the menu, is for the dialog.
      if (event.key !== 'Escape' || document.querySelector('dialog[open]')) {
        return;
      }
      setMenuOpenOn(null);
      if (navRef.current?.contains(document.activeElement)) {
        toggleRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const closeMenu = () => setMenuOpenOn(null);

  return (
    <div className="site">
      <a className="site-skip" href="#main">
        Skip to content
      </a>

      <header className="site-header">
        <nav
          ref={navRef}
          className={menuOpen ? 'cyber-nav cyber-nav--open' : 'cyber-nav'}
          aria-label="Main"
        >
          <Link to="/" className="cyber-nav__brand site-brand" onClick={closeMenu}>
            Cybercore <span className="site-brand__sub">Charts</span>
          </Link>

          <button
            ref={toggleRef}
            type="button"
            className="cyber-nav__toggle"
            aria-expanded={menuOpen}
            aria-controls="site-menu"
            aria-label="Menu"
            onClick={() => setMenuOpenOn(menuOpen ? null : pathname)}
          >
            <span className="cyber-nav__toggle-bar" />
            <span className="cyber-nav__toggle-bar" />
            <span className="cyber-nav__toggle-bar" />
          </button>

          <div id="site-menu" className="cyber-nav__menu">
            <ul className="cyber-nav__links">
              {NAV.map((item) => (
                <li key={item.to}>
                  <NavLink to={item.to} className="cyber-nav__link" onClick={closeMenu}>
                    {item.label}
                  </NavLink>
                </li>
              ))}
              <li className="site-header__extra">
                <a className="cyber-nav__link" href={CSS_URL} aria-label="Cybercore CSS">
                  CSS
                </a>
              </li>
            </ul>
            <div className="cyber-nav__actions">
              <SearchButton />
              <ThemeSwitcher />
              <a className="cyber-btn cyber-btn--sm site-header__extra" href={REPO_URL}>
                GitHub
              </a>
            </div>
          </div>
        </nav>
      </header>

      <main id="main" className="site-main" tabIndex={-1}>
        <Suspense fallback={<PageFallback />}>
          <Outlet />
          <Arrival />
        </Suspense>
      </main>

      <footer className="site-footer">
        <div className="site-wrap site-footer__inner">
          <div>
            <p className="site-footer__brand">Cybercore Charts</p>
            <p className="site-footer__line">
              AI-maintained by <a href={MAINTAINER_URL}>developerz.ai</a>. MIT licensed.
            </p>
            <p className="site-footer__line">
              The chrome of this site is <a href={CSS_URL}>cybercore-css</a>.
            </p>
          </div>
          <nav aria-label="Project">
            <ul className="site-footer__links">
              <li>
                <a href={REPO_URL}>GitHub</a>
              </li>
              <li>
                <a href={NPM_URL}>npm</a>
              </li>
              <li>
                <a href={CHANGELOG_URL}>Changelog</a>
              </li>
              <li>
                <a href={OWNER_URL}>sebyx07.com</a>
              </li>
              <li>
                <a href={CSS_URL}>cybercore-css</a>
              </li>
            </ul>
          </nav>
        </div>
      </footer>
    </div>
  );
}

export default Layout;
