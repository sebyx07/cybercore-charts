import { createElement, useCallback, useEffect, useState } from 'react';

import { createPortal } from 'react-dom';

type Palette = typeof import('./CommandPalette').default;

let loading: Promise<Palette> | null = null;

/** The palette's code. A failed load is forgotten, so the next call asks the network again. */
function loadPalette(): Promise<Palette> {
  loading ??= import('./CommandPalette').then(
    (module) => module.default,
    (error: unknown) => {
      loading = null;
      throw error;
    }
  );
  return loading;
}

/** Opens the command palette, as does Ctrl+K or Cmd+K anywhere on the site. */
function SearchButton() {
  const [palette, setPalette] = useState<Palette | null>(null);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  const show = useCallback(() => {
    loadPalette().then(
      (loaded) => {
        setPalette(() => loaded);
        setFailed(false);
        setOpen(true);
      },
      () => setFailed(true)
    );
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey) && !event.altKey) {
        event.preventDefault();
        if (open) {
          close();
        } else {
          show();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, close, show]);

  return (
    <>
      <button
        type="button"
        className="site-search"
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K"
        aria-label={failed ? 'Retry search' : undefined}
        onClick={show}
      >
        <span className="site-search__label">{failed ? 'Retry' : 'Search'}</span>
        <kbd className="site-search__key" aria-hidden="true">
          Ctrl K
        </kbd>
      </button>
      <span className="cyber-sr-only" role="status">
        {failed ? 'Search did not load. Check the connection and try again.' : ''}
      </span>
      {/* On the body: this button sits in a menu that narrow windows hide, dialog included. */}
      {open && palette
        ? createPortal(createElement(palette, { onClose: close }), document.body)
        : null}
    </>
  );
}

export default SearchButton;
