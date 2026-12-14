// Keep private and public app links on the terminal's origin. No cross-origin session sharing.
const site = import.meta.env.VITE_SITE_ORIGIN;
const terminal = import.meta.env.VITE_TERMINAL_ORIGIN;
const terminalOrigin = terminal ? new URL(terminal).origin : location.origin;
export const homeURL = site ? new URL(site).origin + '/' : '/';
export const appURL = terminal ? terminalOrigin + '/app' : '/app';
export const isTerminal =
  location.pathname !== '/' ||
  Boolean(site && terminal && terminalOrigin === location.origin && homeURL !== location.origin + '/');
export const signInURL = appURL + '?mode=login';
