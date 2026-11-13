// The app's clock: real time, unless the owner moved it on the dashboard (development, to see how the board
// and check-ins change on another day). The server keeps the offset and sends it with its replies; the page
// applies the same offset to its own clock. Shared by the server and the page.
let offsetMs = 0;
export const appNow = () => Date.now() + offsetMs;
export const clockOffset = () => offsetMs;
export function setClockOffset(ms) { offsetMs = Number.isFinite(ms) ? Math.round(ms) : 0; return offsetMs; }
// the app's date in Korea, e.g. 2026-11-06
export const appToday = () => new Date(appNow()).toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
