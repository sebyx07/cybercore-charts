import { useState } from 'react';

import { NavLink, Outlet, useLocation } from 'react-router';

import { CHART_ROUTES, DOC_ROUTES, normalizePath } from '../routes';
import { API_URL, CHANGELOG_URL } from '../site';

function linkClass({ isActive }: { isActive: boolean }): string {
  return isActive ? 'site-side__link site-side__link--active' : 'site-side__link';
}

/** Sidebar plus content column shared by every documentation page. */
function DocsShell() {
  const { pathname } = useLocation();
  // Open only for the page it was opened on, so following a link closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const current = DOC_ROUTES.find((route) => route.path === normalizePath(pathname));

  return (
    <div className="site-wrap site-docs">
      <aside className="site-side">
        <button
          type="button"
          className="cyber-btn cyber-btn--sm site-side__toggle"
          aria-expanded={open}
          aria-controls="docs-nav"
          onClick={() => setOpenOn(open ? null : pathname)}
        >
          Browse docs
        </button>
        <nav id="docs-nav" className="site-side__nav" aria-label="Documentation" data-open={open}>
          <p className="site-side__heading">Docs</p>
          <ul className="site-side__list">
            {DOC_ROUTES.map((route) => (
              <li key={route.path}>
                <NavLink to={route.path} end className={linkClass}>
                  {route.name}
                </NavLink>
                {route === current ? (
                  <ul className="site-side__sections" aria-label={`On this page: ${route.name}`}>
                    {route.sections.map((section) => (
                      <li key={section.id}>
                        <a className="site-side__section" href={`#${section.id}`}>
                          {section.title}
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>

          <p className="site-side__heading">Charts</p>
          <ul className="site-side__list site-side__list--columns">
            {CHART_ROUTES.map((route) => (
              <li key={route.slug}>
                <NavLink to={route.path} className={linkClass}>
                  {route.name}
                </NavLink>
              </li>
            ))}
          </ul>

          <p className="site-side__heading">More</p>
          <ul className="site-side__list">
            <li>
              <a className="site-side__link" href={API_URL}>
                README
              </a>
            </li>
            <li>
              <a className="site-side__link" href={CHANGELOG_URL}>
                Changelog
              </a>
            </li>
          </ul>
        </nav>
      </aside>

      <article className="site-page site-docs__content">
        <Outlet />
      </article>
    </div>
  );
}

export default DocsShell;
