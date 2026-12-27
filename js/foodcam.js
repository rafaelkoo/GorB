// A camera inside the app for food photos. The phone's own camera app is a separate, heavy app: on a phone short
// of memory Android closes Chrome while it is open, and the photo is lost on the way back. This never leaves the page.
import { openCamera, stopCamera, snap } from './camera.js';
import { t } from './i18n.js';

// → the photo as a Blob, or null if closed. Throws { code: 'blocked' | 'none' } when there is no camera to use.
export async function foodCam() {
  const el = document.createElement('div'); el.className = 'sheet foodcam'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', t('Take photo', '影相'));
  el.innerHTML = `<section class="cam"><video playsinline muted></video>
    <div class="cam-top"><button type="button" class="cam-close" aria-label="${t('Close', '關閉')}">✕</button></div>
    <div class="cam-bottom"><p>${t('Fit the whole plate in, with a fork, spoon or hand beside it', '影晒成隻碟，旁邊擺隻匙羹、叉或者隻手')}</p><button type="button" class="shutter" aria-label="${t('Take photo', '影相')}" disabled></button></div></section>`;
  document.body.append(el);
  const v = el.querySelector('video'), btn = el.querySelector('.shutter'); let stream = null, finish;
  const done = new Promise(r => { finish = r; });
  // however it goes away (close, the phone's back button, another page), the camera is switched off
  const watch = new MutationObserver(() => { if (!el.isConnected) { watch.disconnect(); stopCamera(stream); document.removeEventListener('visibilitychange', wake); finish(null); } });
  watch.observe(document.body, { childList: true });
  const start = async () => { const s = await openCamera(v); if (!el.isConnected) { stopCamera(s); return; } stopCamera(stream); stream = s; };
  // the phone may switch the camera off while the app is in the background
  const wake = () => { if (!document.hidden && stream?.getVideoTracks()[0]?.readyState === 'ended') start().catch(() => el.remove()); };
  document.addEventListener('visibilitychange', wake);
  el.querySelector('.cam-close').onclick = () => el.remove();
  v.addEventListener('loadeddata', () => { btn.disabled = false; });
  btn.onclick = async () => {
    btn.disabled = true;
    try { const { full } = await snap(v); finish(full); el.remove(); } catch { btn.disabled = false; }
  };
  try { await start(); }
  catch (e) { el.remove(); throw Object.assign(new Error(e.name), { code: e.name === 'NotAllowedError' ? 'blocked' : 'none' }); }
  return done;
}
