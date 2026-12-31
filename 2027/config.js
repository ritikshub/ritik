// The Worker's address, no trailing slash. While it is empty the planner
// saves on this device only.
const LIVE = '';

export const API = ['localhost', '127.0.0.1'].includes(location.hostname)
  ? 'http://127.0.0.1:8787'
  : LIVE;
