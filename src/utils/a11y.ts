/**
 * CyberCore Charts - Accessibility Helpers
 * Screen-reader data table fallback.
 */

/**
 * Tabular view of a chart's data. `rows[n][0]` is the row header.
 */
export interface ChartDataTable {
  caption: string;
  headers: string[];
  rows: string[][];
}

/** Rows rendered at most; beyond this a table stops being usable by ear */
export const MAX_TABLE_ROWS = 500;

const VISUALLY_HIDDEN =
  'position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;' +
  'overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;';

/** Whether a key press belongs to the browser or the system: Alt+Left goes back in history */
export function isShortcut(event: KeyboardEvent): boolean {
  return event.altKey || event.ctrlKey || event.metaKey;
}

/** Adds a row of cells; `scope` tells which of them are headers */
function addRow(
  section: HTMLTableSectionElement,
  values: string[],
  scope: (column: number) => 'col' | 'row' | null
): void {
  const row = section.appendChild(document.createElement('tr'));
  values.forEach((value, column) => {
    const heads = scope(column);
    const cell = row.appendChild(document.createElement(heads ? 'th' : 'td'));
    if (heads) {
      cell.setAttribute('scope', heads);
    }
    cell.textContent = value;
  });
}

/**
 * Builds a visually hidden HTML table for assistive technology.
 * Long datasets are cut to MAX_TABLE_ROWS and the caption says so.
 */
export function createDataTable(data: ChartDataTable, className: string): HTMLTableElement {
  const table = document.createElement('table');
  table.className = className;
  table.style.cssText = VISUALLY_HIDDEN;

  const shown = data.rows.slice(0, MAX_TABLE_ROWS);
  table.appendChild(document.createElement('caption')).textContent =
    shown.length < data.rows.length
      ? `${data.caption} (first ${shown.length} of ${data.rows.length} rows)`
      : data.caption;

  const head = table.appendChild(document.createElement('thead'));
  addRow(head, data.headers, () => 'col');
  const body = table.appendChild(document.createElement('tbody'));
  shown.forEach((row) => addRow(body, row, (column) => (column === 0 ? 'row' : null)));
  return table;
}

/**
 * Box that takes a data table out of the page's layout. A table is laid out at
 * the size of its content whatever its own width and overflow say, so a wide or
 * long one would extend the page's scroll area; assistive technology still
 * reads it inside the box.
 */
export function hideTable(table: HTMLTableElement): HTMLDivElement {
  const box = document.createElement('div');
  box.style.cssText = VISUALLY_HIDDEN;
  box.appendChild(table);
  return box;
}
