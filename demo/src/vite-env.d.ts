/// <reference types="vite/client" />

declare module 'virtual:cybercore-css' {
  /** Accent themes the bundled cybercore-css declares with `[data-theme]`. */
  export const themes: string[];
}

declare module 'cybercore-css';

declare module 'virtual:options-reference' {
  /** Options, types and defaults parsed from the library's sources. */
  export const reference: import('./lib/reference-types').OptionsReference;
}
