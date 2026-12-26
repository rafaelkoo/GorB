// Dark or light, chosen per phone (Me › Settings). Dark is the default. index.html applies the choice before
// the first paint; this keeps it right as you move around.
const KEY = 'gob_theme';
export const theme = () => { try { return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; } };
// the pixel art is drawn for a dark page and the camera is easier to use on one, so those pages stay dark
const DARK_ONLY = /^#\/(game|tower|pets|shop|lair|dex|moves|battle|checkin)\b/;
export function applyTheme() {
  const light = theme() === 'light' && !DARK_ONLY.test(location.hash);
  document.documentElement.classList.toggle('light', light);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#ecedef' : '#222428');
}
export function setTheme(v) { try { v === 'light' ? localStorage.setItem(KEY, 'light') : localStorage.removeItem(KEY); } catch { /* private mode: lasts until you close the app */ } applyTheme(); }
