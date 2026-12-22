import { Fragment } from 'react';

import { Link } from 'react-router';

import { anchorOf, typeParts } from '../lib/reference';

import RichText from './RichText';
import ScrollTable from './ScrollTable';

import type { OptionRow } from '../lib/reference';

/** A type as written in the sources; names the reference documents are links. */
export function TypeText({ type }: { type: string }) {
  return (
    <code className="site-type">
      {typeParts(type).map((part) =>
        part.known ? (
          <Link key={part.at} to={`/docs/options#${anchorOf(part.text)}`}>
            {part.text}
          </Link>
        ) : (
          <Fragment key={part.at}>{part.text}</Fragment>
        )
      )}
    </code>
  );
}

interface OptionsTableProps {
  /** Names the scrollable region for screen readers. */
  label: string;
  rows: OptionRow[];
  /** Gives each row its anchor. Only the reference page does; ids are unique per page. */
  anchors?: boolean;
  /** Heading of the first column: "Option", "Field", "Method". */
  noun?: string;
}

/** Options, fields or methods as the library's TSDoc describes them. */
function OptionsTable({ label, rows, anchors = false, noun = 'Option' }: OptionsTableProps) {
  const hasDefaults = rows.some((row) => row.default !== undefined || row.required);

  return (
    <ScrollTable label={label}>
      <table className="cyber-table cyber-table--compact site-table">
        <thead>
          <tr>
            <th scope="col">{noun}</th>
            <th scope="col">Type</th>
            {hasDefaults ? <th scope="col">Default</th> : null}
            <th scope="col">What it does</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={anchorOf(row.owner, row.name)}
              id={anchors ? anchorOf(row.owner, row.name) : undefined}
              className="site-table__row"
            >
              <th scope="row" className="site-table__key">
                {row.name}
              </th>
              <td className="site-table__value">
                <TypeText type={row.type} />
              </td>
              {hasDefaults ? (
                <td className="site-table__value site-table__value--default">
                  {row.required ? 'required' : row.default ? <RichText text={row.default} /> : ''}
                </td>
              ) : null}
              <td className="site-table__doc">
                <RichText text={row.doc} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  );
}

export default OptionsTable;
