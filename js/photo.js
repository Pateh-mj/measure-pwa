// Flat and Wall modes: load a photo, set the scale, tap out a length.
const Photo = (() => {
  const { dist, homography, isConvex, misfit, curve, measure } = Maths;
  const $ = id => document.getElementById(id);
  const REFS = { card: [85.6, 53.98], a4: [297, 210] };
  const view = $('view'), ctx = view.getContext('2d');
  const touches = new Map();
  let s = null, drag = null, pinch = null, app = null;

  // Each mode keeps its own photo and marks.
  const blank = kind => ({ kind, canvas: document.createElement('canvas'), step: 'trace', refKey: 'a4', ref: REFS.a4, swapped: false, quad: [], paths: [[]], ready: false, sample: false, base: 1, zoom: 1, pan: { x: 0, y: 0 } });
  const all = { flat: blank('flat'), wall: blank('wall') };

  const TEXT = {
    flat: { about: 'Ropes, sticks and branches lying on the ground. Curves are measured too.', ref: 'What is lying beside it for scale?', big: 'Best for long ropes: a table top, floor tiles or four marks on the ground',
      tips: ['Lay everything flat on the same ground.', 'Bend a long rope back and forth around the sheet so it all fits close up.', 'Stand over the middle and point the phone straight down.'],
      start: 'Tap one end, then keep tapping along it to the other end. Pinch or scroll to zoom.', next: 'Now tap along it. Add more taps where it bends.' },
    wall: { about: 'People, doors and furniture standing against a wall.', ref: 'What is taped flat to the wall for scale?', big: 'More accurate: a door or window frame you have measured',
      tips: ['Rest a book flat on the head, touching the wall, and mark that spot. Measure up to the mark, not to the hair.', 'Shoes off, heels to the wall.', 'Stand back and hold the phone level with the middle of the person.'],
      start: 'Tap the floor at the wall, then tap the mark at the top.', next: 'Now tap the mark at the top.' }
  };

  /* ---------- scale ---------- */
  const placed = () => s.quad.filter(p => p.set).length;
  const fitOf = r => misfit(s.quad, r[0], r[1], s.canvas.width, s.canvas.height);
  const dims = () => {
    const a = s.ref, b = [a[1], a[0]], q = s.quad;
    // Go by the longer edge on screen. Seen from a low angle both ways round can fit equally well,
    // so only overrule that when it clearly cannot be right. The person confirms the thick edge.
    let first = dist(q[0], q[1]) + dist(q[2], q[3]) >= dist(q[1], q[2]) + dist(q[3], q[0]);
    if (placed() === 4 && isConvex(q)) { const [now, other] = first ? [fitOf(a), fitOf(b)] : [fitOf(b), fitOf(a)]; if (now > .12 && other < .05) first = !first; }
    return first !== s.swapped ? a : b;
  };
  const readRef = () => {
    const key = document.querySelector('[name=ref]:checked').value;
    let ref = REFS[key];
    if (key === 'custom') {
      const a = +$('cl').value * 10, b = +$('cs').value * 10;
      if (!(a > 0 && b > 0)) { $('msg').textContent = 'Enter both sides of the rectangle in cm.'; return false; }
      ref = [Math.max(a, b), Math.min(a, b)];
    }
    $('msg').textContent = '';
    if (!s.sample && (ref[0] !== s.ref[0] || ref[1] !== s.ref[1])) s.ready = false; // a new size means checking the scale again
    if (!s.sample) { s.ref = ref; s.refKey = key; }
    return { key, ref };
  };

  const loadPhoto = (src, w, h) => {
    const r = readRef(); if (!r) return;
    const k = Math.min(1, 3500 / Math.max(w, h)), c = s.canvas;
    c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    const cx = c.width / 2, cy = c.height / 2, q = Math.min(cx, cy) * .35, p = q * .7;
    // Starting positions only. No dot counts until the person has placed it.
    const quad = [[-q, -p], [q, -p], [q, p], [-q, p]].map(([x, y]) => ({ x: cx + x, y: cy + y, e: 5, set: false }));
    Object.assign(s, { ref: r.ref, refKey: r.key, quad, paths: [[]], swapped: false, sample: false, ready: false, zoom: 1 });
    setStep('scale');
  };
  const onFile = async ev => {
    const f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
    const url = URL.createObjectURL(f), img = new Image();
    try { img.src = url; await img.decode(); loadPhoto(img, img.naturalWidth, img.naturalHeight); }
    catch { $('msg').textContent = 'That file could not be opened as a photo. Try a JPG or PNG.'; }
    finally { URL.revokeObjectURL(url); }
  };
  const loadSample = () => {
    Object.assign(s, Samples[s.kind](s.canvas), { ref: REFS.a4, refKey: 'a4', swapped: false, sample: true, ready: true, zoom: 1 });
    showRef(); setStep('trace');
  };

  /* ---------- view ---------- */
  const S = () => s.base * s.zoom;
  const toView = p => ({ x: p.x * S() + s.pan.x, y: p.y * S() + s.pan.y });
  // The magnifier lets a point be placed to about one screen pixel.
  const toImg = p => ({ x: Math.min(s.canvas.width, Math.max(0, (p.x - s.pan.x) / S())), y: Math.min(s.canvas.height, Math.max(0, (p.y - s.pan.y) / S())), e: 1 / S(), set: true });

  const stroke = (c, pts, w, col) => {
    if (pts.length < 2) return;
    c.lineCap = c.lineJoin = 'round';
    for (const [lw, st] of [[w + 2.5, 'rgba(0,0,0,.6)'], [w, col]]) { c.lineWidth = lw; c.strokeStyle = st; c.beginPath(); pts.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](p.x, p.y)); c.stroke(); }
  };
  const result = p => s.ready && p.length > 1 && isConvex(s.quad) ? measure(s.quad, ...dims(), p) : null;
  const text = r => !r ? '' : Number.isFinite(r.mm + r.err) ? Maths.fmt(r.mm, app.unit()) : 'Out of range';
  const drawPath = (c, path, map, k, W, H, dots) => {
    const pts = curve(path).map(map); stroke(c, pts, 3 * k, '#ff7a33');
    path.forEach((p, i) => { if (!dots && i && i < path.length - 1) return; const v = map(p); c.beginPath(); c.arc(v.x, v.y, 6 * k, 0, 7); c.fillStyle = '#ff7a33'; c.fill(); c.lineWidth = 2 * k; c.strokeStyle = '#fff'; c.stroke(); });
    const t = text(result(path)); if (!t) return;
    c.font = `700 ${16 * k}px system-ui,sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    const a = pts[0], b = pts.at(-1), m = pts.length < 3 ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : pts[Math.floor(pts.length / 2)];
    const w = c.measureText(t).width + 16 * k, h = 28 * k;
    const x = Math.min(W - w / 2 - 3, Math.max(w / 2 + 3, m.x)), y = Math.min(H - h / 2 - 3, Math.max(h / 2 + 3, m.y - 28 * k));
    c.fillStyle = '#ff7a33'; c.fillRect(x - w / 2, y - h / 2, w, h); c.fillStyle = '#1d0d03'; c.fillText(t, x, y);
  };
  const loupe = (p, W) => { // magnifier in the top corner furthest from the finger
    const R = 62, z = Math.max(3 * S(), 1), cx = toView(p).x < W / 2 ? W - R - 10 : R + 10, cy = R + 10;
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fillStyle = '#000'; ctx.fill(); ctx.clip();
    ctx.drawImage(s.canvas, cx - p.x * z, cy - p.y * z, s.canvas.width * z, s.canvas.height * z); ctx.restore();
    ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
    stroke(ctx, [{ x: cx - 14, y: cy }, { x: cx + 14, y: cy }], 1, '#ff7a33'); stroke(ctx, [{ x: cx, y: cy - 14 }, { x: cx, y: cy + 14 }], 1, '#ff7a33');
  };
  const draw = () => {
    if (!s) return;
    const W = view.clientWidth, H = view.clientHeight, c = s.canvas;
    for (const [k, v, i] of [['x', W, c.width], ['y', H, c.height]]) { const z = i * S(), pad = 14; s.pan[k] = z + 2 * pad <= v ? (v - z) / 2 : Math.min(pad, Math.max(v - z - pad, s.pan[k])); }
    ctx.clearRect(0, 0, W, H); ctx.drawImage(c, s.pan.x, s.pan.y, c.width * S(), c.height * S());
    const q = s.quad.map(toView), long = dims() === s.ref, scale = s.step === 'scale';
    for (let i = 0; i < 4; i++) stroke(ctx, [q[i], q[(i + 1) % 4]], scale ? ((i % 2 === 0) === long ? 5 : 1.5) : 1, '#6fe0ff');
    if (scale) q.forEach((p, i) => { ctx.beginPath(); ctx.arc(p.x, p.y, 11, 0, 7); ctx.fillStyle = s.quad[i].set ? 'rgba(111,224,255,.35)' : '#ff7a33'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke(); });
    if (s.step === 'trace') for (const p of s.paths) drawPath(ctx, p, toView, 1, W, H, true);
    if (drag) loupe(drag.arr[drag.i], W);
    sync();
  };
  const hint = r => {
    const n = placed(), cur = s.paths.at(-1).length, t = TEXT[s.kind];
    if (s.step === 'photo') return 'Photos stay on this device';
    if (s.step === 'scale') {
      if (n < 4) return `Drag every dot onto a corner of the ${s.refKey === 'a4' ? 'sheet' : s.refKey === 'card' ? 'card' : 'rectangle'}. ${n} of 4 placed.`;
      if (!isConvex(s.quad)) return 'The corners are crossed. Put them back in order.';
      if (!drag && fitOf(dims()) > .12) return 'This does not look like the shape you chose. Zoom in and check each corner.';
      return 'Is the thick edge the long side? If not, tap Swap sides. Zoom in to check the corners.';
    }
    if (s.sample) return 'Sample drawing. Drag a dot to see it change, or tap Photo to use yours.';
    if (!cur) return t.start;
    if (cur === 1) return t.next;
    if (r && !(r.err / r.mm < .1)) return 'Rough reading: the scale is small in this photo. Get closer or use a bigger rectangle.';
    return 'Drag any dot to correct it, or keep tapping to go further.';
  };
  const sync = () => {
    const cur = s.paths.at(-1), r = s.step === 'trace' ? result(cur) : null;
    $('done').disabled = placed() < 4 || !isConvex(s.quad);
    document.querySelector('[data-step=trace]').disabled = !s.ready;
    $('undo').disabled = s.paths.length < 2 && !cur.length; $('add').disabled = cur.length < 2; $('save').disabled = !s.paths.some(p => p.length > 1);
    $('hint').textContent = hint(r); app.reading(text(r), r?.err);
  };
  const resize = () => {
    const w = view.clientWidth, h = view.clientHeight, d = window.devicePixelRatio || 1; if (!s || !w || !h) return;
    view.width = w * d; view.height = h * d; ctx.setTransform(d, 0, 0, d, 0, 0);
    s.base = Math.min((w - 28) / s.canvas.width, (h - 28) / s.canvas.height); draw();
  };
  const setStep = step => {
    s.step = step; drag = null; $('msg').textContent = '';
    $('photo').hidden = step !== 'photo'; $('fScale').hidden = step !== 'scale'; $('fTrace').hidden = step !== 'trace';
    document.querySelectorAll('#steps button').forEach(b => b.dataset.step === step ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'));
    resize();
  };
  const showRef = () => { document.querySelector(`[name=ref][value=${s.refKey}]`).checked = true; $('custom').hidden = s.refKey !== 'custom'; };

  /* ---------- touch and mouse ---------- */
  const pos = e => { const r = view.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const zoomAt = (z, from, to) => { // keep the photo point under `from` at `to`
    const k = S(), ix = (from.x - s.pan.x) / k, iy = (from.y - s.pan.y) / k;
    s.zoom = Math.min(12, Math.max(1, z)); s.pan = { x: to.x - ix * S(), y: to.y - iy * S() };
  };
  const pair = () => { const [a, b] = [...touches.values()]; return { d: dist(a, b) || 1, c: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }; };
  const down = e => {
    if (e.button) return;
    const p = pos(e); touches.set(e.pointerId, p); view.setPointerCapture(e.pointerId);
    if (touches.size === 2) { // second finger: this is a zoom, so take back what the first one did
      if (drag) { drag.fresh ? drag.arr.pop() : drag.arr[drag.i] = drag.was; drag = null; }
      pinch = pair(); draw(); return;
    }
    if (touches.size > 2 || pinch) return;
    const scale = s.step === 'scale', fresh = !scale && !s.paths.at(-1).length;
    let best = null, bd = scale ? 44 : e.pointerType === 'mouse' ? 12 : 22;
    if (!fresh) for (const arr of scale ? [s.quad] : s.paths) arr.forEach((q, i) => { const d = dist(toView(q), p); if (d < bd) { bd = d; best = { arr, i, was: q }; } });
    if (!best) { if (scale) return; const arr = s.paths.at(-1); arr.push(toImg(p)); best = { arr, i: arr.length - 1, fresh: true }; }
    const h = toView(best.arr[best.i]); drag = { ...best, id: e.pointerId, dx: h.x - p.x, dy: h.y - p.y }; draw();
  };
  const move = e => {
    if (!touches.has(e.pointerId)) return;
    const p = pos(e); touches.set(e.pointerId, p);
    if (pinch && touches.size === 2) { const n = pair(); zoomAt(s.zoom * n.d / pinch.d, pinch.c, n.c); pinch = n; draw(); return; }
    if (drag?.id === e.pointerId) { drag.arr[drag.i] = toImg({ x: p.x + drag.dx, y: p.y + drag.dy }); if (s.step === 'scale') s.ready = false; draw(); }
  };
  const up = e => {
    touches.delete(e.pointerId); if (!touches.size) pinch = null;
    if (drag?.id === e.pointerId) { if (s.step === 'scale' && e.type === 'pointerup') drag.arr[drag.i] = { ...drag.arr[drag.i], set: true }; drag = null; }
    draw();
  };

  const save = () => {
    const c = document.createElement('canvas'), o = s.canvas; c.width = o.width; c.height = o.height;
    const x = c.getContext('2d'); x.drawImage(o, 0, 0);
    for (const p of s.paths) drawPath(x, p, q => q, 1 / s.base, c.width, c.height, false);
    c.toBlob(b => app.saveFile(b, `measurement-${Date.now()}.jpg`).catch(() => { $('hint').textContent = 'The picture was not saved.'; }), 'image/jpeg', .92);
  };

  const init = host => {
    app = host;
    view.onpointerdown = down; view.onpointermove = move; view.onpointerup = view.onpointercancel = up;
    view.addEventListener('wheel', e => { e.preventDefault(); const p = pos(e); zoomAt(s.zoom * Math.exp(-e.deltaY * .0015), p, p); draw(); }, { passive: false });
    document.querySelectorAll('#steps button').forEach(b => b.onclick = () => { if (s.step !== 'photo' || b.dataset.step === 'photo' || s.sample || readRef()) if (b.dataset.step !== 'trace' || s.ready) setStep(b.dataset.step); });
    $('take').hidden = !matchMedia('(pointer:coarse)').matches; // computers go straight to choosing a file
    // Size is read before the picker opens, so a missing size is caught early.
    $('take').onclick = () => { if (readRef()) $('camfile').click(); };
    $('pick').onclick = () => { if (readRef()) $('file').click(); };
    $('camfile').onchange = $('file').onchange = onFile;
    $('sample').onclick = loadSample;
    document.querySelectorAll('[name=ref]').forEach(r => r.onchange = () => { $('custom').hidden = r.value !== 'custom'; if (r.value !== 'custom') readRef(); sync(); });
    for (const id of ['cl', 'cs']) { $(id).value = app.store.get(id) || ''; $(id).oninput = () => { app.store.set(id, $(id).value); if (!s.sample) { s.ready = false; sync(); } }; }
    $('swap').onclick = () => { s.swapped = !s.swapped; s.ready = false; draw(); };
    $('done').onclick = () => { s.ready = true; setStep('trace'); };
    $('undo').onclick = () => { if (!s.paths.at(-1).length && s.paths.length > 1) s.paths.pop(); else s.paths.at(-1).pop(); draw(); };
    $('add').onclick = () => { s.paths.push([]); s.sample = false; draw(); };
    $('save').onclick = save;
    new ResizeObserver(() => { if (app.mode() !== 'aim') resize(); }).observe(view);
  };
  const open = kind => {
    s = all[kind]; drag = pinch = null; touches.clear();
    const t = TEXT[kind];
    $('about').textContent = t.about; $('refTitle').textContent = t.ref; $('bigNote').textContent = t.big;
    $('tips').replaceChildren(...t.tips.map(x => Object.assign(document.createElement('li'), { textContent: x })));
    showRef(); s.quad.length ? setStep(s.step) : loadSample();
  };
  const close = () => { for (const id of ['photo', 'fScale', 'fTrace']) $(id).hidden = true; };
  return { init, open, close, draw };
})();
