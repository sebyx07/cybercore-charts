/** What vite/options-reference.ts reads out of the library's sources. */

export interface MemberDoc {
  name: string;
  /** The type as written in src/types.ts. */
  type: string;
  required: boolean;
  /** TSDoc of the member, on one line. */
  doc: string;
  /** Default stated in the TSDoc, when there is one. */
  default?: string;
}

export interface TypeDoc {
  kind: 'interface' | 'alias';
  doc: string;
  /** Right-hand side of a type alias. */
  type?: string;
  /** Interfaces it extends, as written: "BaseChartOptions". */
  extends: string[];
  members: MemberDoc[];
}

export interface OptionsReference {
  /** Exported interfaces and aliases of src/types.ts, by name. */
  types: Record<string, TypeDoc>;
  /** Defaults per chart class and option path: defaults.LineChart['xAxis.showGrid']. */
  defaults: Record<string, Record<string, string>>;
}
