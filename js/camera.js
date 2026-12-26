import { t } from './i18n.js';
// Live in-app camera. There is deliberately no "choose from gallery" option:
// a check-in photo has to be taken right now.
// Drawing the frame onto a canvas and re-encoding also drops all EXIF data (GPS, phone model).
import { PHOTO_MAX_PX, PHOTO_QUALITY, THUMB_MAX_PX, THUMB_QUALITY, CHAT_PHOTO_MAX_PX, CHAT_PHOTO_QUALITY, CHAT_THUMB_MAX_PX, CHAT_THUMB_QUALITY } from './config.js';

// facing: 'environment' = back camera, 'user' = front (selfie)
export async function openCamera(videoEl, facing = 'environment') {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser has no camera access. Open the app in Chrome.');
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    audio: false
  });
  videoEl.srcObject = stream;
  // don't wait on play(): if the screen was left meanwhile it never settles, and the caller must still get the stream to stop it
  videoEl.play().catch(() => {});
  return stream;
}

export function stopCamera(stream) { stream?.getTracks().forEach(t => t.stop()); }

// more than one camera means there's a front one to flip to (labels/ids need permission first)
export async function cameraCount() {
  try { return (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput').length; } catch { return 1; }
}

function encode(source, w, h, maxPx, quality) {
  const scale = Math.min(1, maxPx / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * scale); c.height = Math.round(h * scale);
  c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
  return new Promise((ok, fail) => c.toBlob(b => (b ? ok(b) : fail(new Error('Could not take photo'))), 'image/jpeg', quality));
}

// Returns two JPEGs from the same frame: the full photo, and a small one for the feed
// (the feed is most of the download traffic, and Supabase free allows 5 GB a month).
export async function snap(videoEl) {
  const w = videoEl.videoWidth, h = videoEl.videoHeight;
  if (!w || !h) throw new Error('Camera not ready yet');
  const [full, thumb] = await Promise.all([
    encode(videoEl, w, h, PHOTO_MAX_PX, PHOTO_QUALITY),
    encode(videoEl, w, h, THUMB_MAX_PX, THUMB_QUALITY)
  ]);
  return { full, thumb };
}

// Samsung phones and iPhones can save photos as HEIC, which the gallery shows but Chrome can't open. Those are
// converted here on the phone; the converter (3 MB, js/vendor/heic-to.js) is fetched only the first time one turns up.
const HEIC = /^ftyp(heic|heix|heim|heis|hevc|hevx|mif1|msf1)/;
async function openPhoto(file) {
  let bytes; try { bytes = await file.arrayBuffer(); if (!bytes.byteLength) throw 0; }
  catch { throw new Error(t('The phone didn’t hand over that photo. If it’s only in the cloud, open it in your gallery first, then try again.', '部電話交唔到張相出嚟。如果張相只喺雲端，先喺相簿開一開佢，再試。')); }
  const blob = new Blob([bytes], { type: file.type });
  if (HEIC.test(String.fromCharCode(...new Uint8Array(bytes, 4, Math.min(8, Math.max(0, bytes.byteLength - 4)))))) {
    let mod; try { mod = await import('./vendor/heic-to.js'); } catch { throw new Error(t('This is a HEIC photo and the converter couldn’t load. Check your signal and try again.', '呢張係 HEIC 相，載入唔到轉換器。檢查網絡再試。')); }
    try { return await mod.heicTo({ blob, type: 'bitmap' }); }
    catch { /* some browsers can open HEIC themselves: fall through */ }
  } else if (file.type && !file.type.startsWith('image/')) throw new Error(t('That isn’t a photo', '呢個唔係相'));
  try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch { /* try the older way */ }
  const url = URL.createObjectURL(blob);
  return new Promise((ok, fail) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => { URL.revokeObjectURL(url); fail(new Error(t(`Couldn’t open that photo (${file.type || 'unknown type'}). Try a screenshot of it.`, `開唔到呢張相（${file.type || '格式不明'}）。可以截圖再試。`))); }; im.src = url; });
}

// A photo picked from the gallery for the chat: turned the right way up, shrunk (960 px, plus a 360 px
// preview) and re-encoded, which also drops its EXIF (GPS, phone model). Usually 60–150 KB.
export async function shrinkPhoto(file) {
  const src = await openPhoto(file);
  const w = src.width || src.naturalWidth, h = src.height || src.naturalHeight;
  let full = await encode(src, w, h, CHAT_PHOTO_MAX_PX, CHAT_PHOTO_QUALITY);
  if (full.size > 400 * 1024) full = await encode(src, w, h, CHAT_PHOTO_MAX_PX, 0.5);   // very busy photos
  const thumb = await encode(src, w, h, CHAT_THUMB_MAX_PX, CHAT_THUMB_QUALITY);
  src.close?.();
  return { full, thumb, w, h };
}

// For the story-style editor: grab the frame once at full photo size, edit on top, then encode.
// mirror: selfies are saved the way you saw them on screen (like Instagram)
export function grabFrame(videoEl, mirror = false) {
  const w = videoEl.videoWidth, h = videoEl.videoHeight;
  if (!w || !h) throw new Error('Camera not ready yet');
  const scale = Math.min(1, PHOTO_MAX_PX / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * scale); c.height = Math.round(h * scale);
  const x = c.getContext('2d');
  if (mirror) { x.translate(c.width, 0); x.scale(-1, 1); }
  x.drawImage(videoEl, 0, 0, c.width, c.height);
  return c;
}
export async function encodeCanvas(c) {
  const [full, thumb] = await Promise.all([
    encode(c, c.width, c.height, PHOTO_MAX_PX, PHOTO_QUALITY),
    encode(c, c.width, c.height, THUMB_MAX_PX, THUMB_QUALITY)
  ]);
  return { full, thumb };
}
