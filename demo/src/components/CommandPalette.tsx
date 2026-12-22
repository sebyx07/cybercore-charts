import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { Link } from 'react-router';

import { paletteItems, searchPalette } from '../lib/palette';

import Dialog from './Dialog';

import type { KeyboardEvent, Ref } from 'react';

interface CommandPaletteProps {
  onClose: () => void;
}

/**
 * Search over charts, options, docs, recipes and commands in a modal dialog.
 * The input keeps focus and points at the active option (WAI-ARIA combobox
 * with a listbox popup).
 */
function CommandPalette({ onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const activeRef = useRef<HTMLElement>(null);
  const id = useId();

  const items = useMemo(() => paletteItems(), []);
  const results = useMemo(() => searchPalette(items, query), [items, query]);
  const groups = useMemo(() => [...new Set(results.map((item) => item.group))], [results]);
  const current = results[Math.min(active, results.length - 1)];

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Enter and the arrows belong to the input method while it composes. In Safari `isComposing`
    // is already false on the Enter that takes the word: 229 is the only sign.
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      return;
    }
    const last = results.length - 1;
    const at = Math.min(active, last);
    const moves: Record<string, number> = {
      ArrowDown: at === last ? 0 : at + 1,
      ArrowUp: at === 0 ? last : at - 1,
      PageDown: Math.min(last, at + 8),
      PageUp: Math.max(0, at - 8),
    };
    const target = moves[event.key];
    if (target !== undefined) {
      event.preventDefault();
      setActive(Math.max(0, target));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      activeRef.current?.click();
    }
  };

  return (
    <Dialog label="Search the site" className="site-palette" onClose={onClose}>
      <div className="site-palette__box">
        <div className="site-palette__field">
          <span className="site-palette__prompt" aria-hidden="true">
            &gt;
          </span>
          <input
            className="site-palette__input"
            type="text"
            role="combobox"
            aria-label="Search charts, options and docs"
            aria-expanded={results.length > 0}
            aria-controls={`${id}-list`}
            aria-activedescendant={current ? `${id}-${current.id}` : undefined}
            aria-autocomplete="list"
            placeholder="Search charts, options, docs"
            autoComplete="off"
            autoCapitalize="none"
            enterKeyHint="go"
            spellCheck={false}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
          />
          <button
            type="button"
            className="cyber-btn cyber-btn--sm cyber-btn--ghost"
            onClick={onClose}
          >
            Close
          </button>
        </div>

        <div id={`${id}-list`} className="site-palette__list" role="listbox" aria-label="Results">
          {groups.map((group) => (
            <div key={group} role="group" aria-labelledby={`${id}-group-${group}`}>
              <p className="site-palette__group" id={`${id}-group-${group}`}>
                {group}
              </p>
              {results
                .filter((item) => item.group === group)
                .map((item) => {
                  const selected = item === current;
                  // Reached through aria-activedescendant: the input keeps the focus.
                  const option = {
                    id: `${id}-${item.id}`,
                    role: 'option',
                    'aria-selected': selected,
                    tabIndex: -1,
                    className: 'site-palette__item',
                    onPointerMove: () => setActive(results.indexOf(item)),
                  };
                  const content = (
                    <>
                      <span className="site-palette__label">{item.label}</span>
                      <span className="site-palette__hint">{item.hint}</span>
                    </>
                  );
                  return 'to' in item ? (
                    <Link
                      key={item.id}
                      {...option}
                      ref={selected ? (activeRef as Ref<HTMLAnchorElement>) : null}
                      to={item.to}
                      onClick={onClose}
                    >
                      {content}
                    </Link>
                  ) : (
                    <button
                      key={item.id}
                      {...option}
                      ref={selected ? (activeRef as Ref<HTMLButtonElement>) : null}
                      type="button"
                      onClick={() => {
                        onClose();
                        item.run();
                      }}
                    >
                      {content}
                    </button>
                  );
                })}
            </div>
          ))}
        </div>

        <p className="site-palette__status" role="status">
          {results.length === 0
            ? `Nothing matches "${query}". Try a chart, an option or a page name.`
            : query
              ? `${results.length} ${results.length === 1 ? 'result' : 'results'}`
              : ''}
        </p>
        <p className="site-palette__keys" aria-hidden="true">
          <span>
            <kbd>&uarr;</kbd> <kbd>&darr;</kbd> move
          </span>
          <span>
            <kbd>Enter</kbd> open
          </span>
          <span>
            <kbd>Esc</kbd> close
          </span>
        </p>
      </div>
    </Dialog>
  );
}

export default CommandPalette;
