import { lazy, Suspense, useCallback, useEffect, useState } from 'react';

import { createPortal } from 'react-dom';

const CommandPalette = lazy(() => import('./CommandPalette'));

/** Opens the command palette, as does Ctrl+K or Cmd+K anywhere on the site. */
function SearchButton() {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey) && !event.altKey) {
        event.preventDefault();
        setOpen((current) => !current);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <>
      <button
        type="button"
        className="site-search"
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K"
        onClick={() => setOpen(true)}
      >
        <span className="site-search__label">Search</span>
        <kbd className="site-search__key" aria-hidden="true">
          Ctrl K
        </kbd>
      </button>
      {/* On the body: this button sits in a menu that narrow windows hide, dialog included. */}
      {open
        ? createPortal(
            <Suspense fallback={null}>
              <CommandPalette onClose={close} />
            </Suspense>,
            document.body
          )
        : null}
    </>
  );
}

export default SearchButton;
