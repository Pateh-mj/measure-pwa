import { measure, format, isConvex, longSideFirst, dist } from './measure.js';

const $ = id => document.getElementById(id);
const REFS = { card: [85.6, 53.98], a4: [297, 210] };
const UNITS = ['cm', 'mm', 'in'];
const photo = document.createElement('canvas');
const view = $('view'), ctx = view.getContext('2d');

let stream = null, camToken = 0;
let mode = 'ref', ref = REFS.card, swapped = false;
let quad = [], lines = [], drag = null, armed = false, unit = 'cm';
let fit = { s: 1, x: 0, y: 0 };
try { const u = localStorage.getItem('unit'); if (UNITS.includes(u)) unit = u; } catch {}

function show(id) { for (const s of ['home', 'camera', 'editor']) $(s).hidden = s !== id; }
function say(t) { $('homeMsg').textContent = t; }

/* ---------- photo input ---------- */
function readRef() {
  const v = document.querySelector('[name=ref]:checked').value;
  if (v !== 'custom') { ref = REFS[v]; return true; }
  const a = +$('cl').value, b = +$('cs').value;
  if (!(a > 0 && b > 0)) { say('Enter both sides of your rectangle in mm.'); return false; }
  ref = [Math.max(a, b), Math.min(a, b)];
  return true;
}

function stopCam() {
  camToken++;
  stream?.getTracks().forEach(t => t.stop());
  stream = null; $('video').srcObject = null;
}

async function openCam() {
  say(''); if (!readRef()) return;
  if (!navigator.mediaDevices?.getUserMedia) {
    say('The camera needs an https:// address. You can still choose a photo.'); return;
  }
  stopCam();
  const token = camToken;
  $('shutter').disabled = true; show('camera');
  try {
    const s = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } }
    });
    if (token !== camToken) { s.getTracks().forEach(t => t.stop()); return; } // user went back
    stream = s; $('video').srcObject = s; await $('video').play();
    $('shutter').disabled = false;
  } catch (e) {
    if (token !== camToken) return;
    stopCam(); show('home');
    say(e.name === 'NotAllowedError' ? 'Camera access is blocked. Allow it in your browser settings, or choose a photo.'
      : e.name === 'NotFoundError' ? 'No camera found. Choose a photo instead.'
      : 'The camera could not start. Close other apps using it, or choose a photo.');
  }
}

function load(src, w, h) {
  const k = Math.min(1, 3000 / Math.max(w, h));
  photo.width = Math.round(w * k); photo.height = Math.round(h * k);
  photo.getContext('2d').drawImage(src, 0, 0, photo.width, photo.height);
  const cx = photo.width / 2, cy = photo.height / 2, r = Math.min(cx, cy) * .4, q = r * ref[1] / ref[0];
  quad = [{ x: cx - r, y: cy - q }, { x: cx + r, y: cy - q }, { x: cx + r, y: cy + q }, { x: cx - r, y: cy + q }];
  lines = []; swapped = false; drag = null;
  show('editor'); setMode('ref');
}

$('openCam').onclick = openCam;
$('camBack').onclick = () => { stopCam(); show('home'); };
$('shutter').onclick = () => {
  const v = $('video'); if (!v.videoWidth) return;
  load(v, v.videoWidth, v.videoHeight); stopCam();
};
$('pick').onclick = () => { say(''); if (readRef()) $('file').click(); };
$('file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const url = URL.createObjectURL(f), img = new Image();
  try { img.src = url; await img.decode(); load(img, img.naturalWidth, img.naturalHeight); }
  catch { say('That file could not be opened as a photo. Try a JPG or PNG.'); }
  finally { URL.revokeObjectURL(url); }
};
document.querySelectorAll('[name=ref]').forEach(r => r.onchange = () => $('custom').hidden = r.value !== 'custom');
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !$('camera').hidden) { stopCam(); show('home'); }
});

/* ---------- measuring ---------- */
const longFirst = () => longSideFirst(quad) !== swapped;
const dims = () => longFirst() ? ref : [ref[1], ref[0]];
function result(l) {
  const [w, h] = dims();
  // Assume each point is placed within about 1 screen pixel, thanks to the magnifier.
  return measure(quad, w, h, l.a, l.b, 1 / fit.s);
}
function label(l) {
  const { mm, err } = result(l);
  return Number.isFinite(mm + err) ? `${format(mm, unit)} ±${format(err, unit).split(' ')[0]}` : 'out of range';
}

function setMode(m) {
  mode = m; armed = false; $('refBar').hidden = m !== 'ref'; $('mBar').hidden = m !== 'measure'; resize();
}
function sync() {
  const ok = isConvex(quad);
  $('lock').disabled = !ok; $('undo').disabled = !lines.length; $('save').disabled = !lines.length;
  $('unit').textContent = unit;
  $('add').disabled = !lines.length; $('add').setAttribute('aria-pressed', armed);
  $('hint').textContent = mode === 'ref'
    ? (ok ? 'Drag dots to the corners. Thick = long side.' : 'The corners are crossed. Put them back in order.')
    : armed ? 'Drag to draw the new line'
    : lines.length ? 'Drag an end to adjust it, or add a line' : 'Drag across the object to measure it';
}

const toImg = p => ({ x: (p.x - fit.x) / fit.s, y: (p.y - fit.y) / fit.s });
const toView = p => ({ x: p.x * fit.s + fit.x, y: p.y * fit.s + fit.y });
const clamp = p => ({ x: Math.min(photo.width, Math.max(0, p.x)), y: Math.min(photo.height, Math.max(0, p.y)) });

function resize() {
  const r = $('stage').getBoundingClientRect(), d = devicePixelRatio || 1;
  if (!r.width || !photo.width) return;
  view.width = r.width * d; view.height = r.height * d; ctx.setTransform(d, 0, 0, d, 0, 0);
  const pad = 14, s = Math.min((r.width - 2 * pad) / photo.width, (r.height - 2 * pad) / photo.height);
  fit = { s, x: (r.width - photo.width * s) / 2, y: (r.height - photo.height * s) / 2 };
  draw();
}
new ResizeObserver(resize).observe($('stage'));

function stroke(c, a, b, w, col) {
  c.lineCap = 'round';
  for (const [lw, st] of [[w + 2.5, 'rgba(0,0,0,.65)'], [w, col]]) {
    c.lineWidth = lw; c.strokeStyle = st; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
  }
}
function drawLine(c, l, map, k, W, H) {
  const a = map(l.a), b = map(l.b);
  stroke(c, a, b, 2.5 * k, '#ffd021');
  const L = dist(a, b) || 1, nx = -(b.y - a.y) / L * 9 * k, ny = (b.x - a.x) / L * 9 * k;
  for (const p of [a, b]) stroke(c, { x: p.x - nx, y: p.y - ny }, { x: p.x + nx, y: p.y + ny }, 2.5 * k, '#ffd021');
  const t = label(l);
  c.font = `700 ${15 * k}px system-ui,sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  const tw = c.measureText(t).width + 14 * k, th = 26 * k;
  const x = Math.min(W - tw / 2 - 2, Math.max(tw / 2 + 2, (a.x + b.x) / 2));
  const y = Math.min(H - th / 2 - 2, Math.max(th / 2 + 2, (a.y + b.y) / 2));
  c.fillStyle = '#ffd021'; c.fillRect(x - tw / 2, y - th / 2, tw, th);
  c.fillStyle = '#17191c'; c.fillText(t, x, y);
}

function draw() {
  const W = view.clientWidth, H = view.clientHeight;
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(photo, fit.x, fit.y, photo.width * fit.s, photo.height * fit.s);
  const q = quad.map(toView), long = longFirst();
  for (let i = 0; i < 4; i++) {
    const thick = (i % 2 === 0) === long;
    stroke(ctx, q[i], q[(i + 1) % 4], mode === 'ref' ? (thick ? 5 : 1.5) : 1, '#4fd1ff');
  }
  if (mode === 'ref') for (const p of q) {
    ctx.beginPath(); ctx.arc(p.x, p.y, 11, 0, 7); ctx.fillStyle = 'rgba(79,209,255,.3)'; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
  }
  for (const l of lines) drawLine(ctx, l, toView, 1, W, H);
  if (drag) loupe(drag.obj[drag.key], W);
  sync();
}

// Magnifier in the corner furthest from the finger.
function loupe(p, W) {
  const R = 62, z = Math.max(3 * fit.s, 1), v = toView(p);
  const cx = v.x < W / 2 ? W - R - 10 : R + 10, cy = R + 10;
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fillStyle = '#000'; ctx.fill(); ctx.clip();
  ctx.drawImage(photo, cx - p.x * z, cy - p.y * z, photo.width * z, photo.height * z); ctx.restore();
  ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
  stroke(ctx, { x: cx - 14, y: cy }, { x: cx + 14, y: cy }, 1, '#ffd021');
  stroke(ctx, { x: cx, y: cy - 14 }, { x: cx, y: cy + 14 }, 1, '#ffd021');
}

const pos = e => { const r = view.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
view.onpointerdown = e => {
  if (drag) return;
  const p = pos(e);
  const hs = mode === 'ref' ? quad.map((_, i) => ({ obj: quad, key: i }))
    : armed ? [] : lines.flatMap(l => [{ obj: l, key: 'a' }, { obj: l, key: 'b' }]);
  let best = null, bd = mode === 'ref' ? 44 : 28;
  for (const h of hs) { const d = dist(toView(h.obj[h.key]), p); if (d < bd) { bd = d; best = h; } }
  if (!best) {
    if (mode === 'ref') return;
    const a = clamp(toImg(p)), l = { a, b: { ...a } };
    lines.push(l); armed = false; best = { obj: l, key: 'b', fresh: l };
  }
  const h = toView(best.obj[best.key]);
  drag = { ...best, id: e.pointerId, dx: h.x - p.x, dy: h.y - p.y };
  view.setPointerCapture(e.pointerId); draw();
};
view.onpointermove = e => {
  if (!drag || e.pointerId !== drag.id) return;
  const p = pos(e);
  drag.obj[drag.key] = clamp(toImg({ x: p.x + drag.dx, y: p.y + drag.dy })); draw();
};
view.onpointerup = view.onpointercancel = e => {
  if (!drag || e.pointerId !== drag.id) return;
  const l = drag.fresh; drag = null;
  if (l && dist(l.a, l.b) * fit.s < 12) lines = lines.filter(x => x !== l); // ignore stray taps
  draw();
};

$('retake').onclick = () => show('home');
$('swap').onclick = () => { swapped = !swapped; draw(); };
$('lock').onclick = () => setMode('measure');
$('adjust').onclick = () => setMode('ref');
$('add').onclick = () => { armed = !armed; draw(); };
$('undo').onclick = () => { armed = false; lines.pop(); draw(); };
$('unit').onclick = () => {
  unit = UNITS[(UNITS.indexOf(unit) + 1) % 3];
  try { localStorage.setItem('unit', unit); } catch {}
  draw();
};
$('save').onclick = () => {
  const c = document.createElement('canvas'); c.width = photo.width; c.height = photo.height;
  const x = c.getContext('2d'); x.drawImage(photo, 0, 0);
  for (const l of lines) drawLine(x, l, p => p, 1 / fit.s, c.width, c.height);
  c.toBlob(async blob => {
    if (!blob) { $('hint').textContent = 'The image could not be saved.'; return; }
    const file = new File([blob], `measurement-${Date.now()}.jpg`, { type: 'image/jpeg' });
    if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }, 'image/jpeg', .92);
};

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
