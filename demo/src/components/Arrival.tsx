import { useEffect } from 'react';

import { useLocation } from 'react-router';

/** False until the first page has been shown: a reload keeps focus where the browser put it. */
let visited = false;

/**
 * Lands a visitor on the page or the anchor a link named: scrolled there, with
 * keyboard and screen reader focus in the same place. Sits next to the page
 * inside its Suspense boundary, so it runs once a lazy page is really there.
 * A navigation with `state: { stay: true }` only renames the address: the
 * visitor keeps their place.
 */
function Arrival() {
  const location = useLocation();
  const { pathname, hash, key } = location;
  const stay = (location.state as { stay?: boolean } | null)?.stay === true;

  useEffect(() => {
    if (stay && visited) {
      return;
    }
    const target = hash ? document.getElementById(decodeURIComponent(hash.slice(1))) : null;
    if (target) {
      target.scrollIntoView();
    } else if (visited) {
      window.scrollTo(0, 0);
    }
    const focus = target ?? (visited ? document.getElementById('main') : null);
    if (focus) {
      if (!focus.hasAttribute('tabindex')) {
        focus.tabIndex = -1;
      }
      focus.focus({ preventScroll: true });
    }
    visited = true;
  }, [pathname, hash, key, stay]);

  return null;
}

export default Arrival;
