// Aim mode: height from how far the phone tilts between the base and the top.
const Aim = (() => {
  const $ = id => document.getElementById(id);
  const { RAD, elevation, aim } = Maths;
  const scene = $('scene'), video = $('video');
  let app = null, state = 'setup', practice = false, stream = null, token = 0;
  let samples = [], pitch = 0, base = null, res = null, known = 'phone', value = 0, note = '';

  const onTilt = e => {
    if (e.beta === null || e.gamma === null) return;
    const now = performance.now(); samples.push({ t: now, a: elevation(e.beta, e.gamma) });
    while (samples.length && now - samples[0].t > 1200) samples.shift();
    $('tilt').textContent = (samples.at(-1).a / RAD).toFixed(1) + '°';
  };
  const stop = () => {
    token++; removeEventListener('deviceorientation', onTilt); samples = [];
    stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null;
  };

  const show = st => {
    state = st; const live = st !== 'setup';
    $('aimSet').hidden = live; $('aimLive').hidden = !live; $('fAim').hidden = !live;
    video.hidden = practice; scene.hidden = !practice; $('cross').hidden = $('tilt').hidden = st === 'done' && !practice;
    $('aimTap').textContent = { base: 'Set base', top: 'Set top', done: 'Again' }[st] || '';
    sync(); if (live && practice) paint();
  };
  const sync = () => {
    $('hint').textContent = note || { setup: 'For trees, poles and buildings',
      base: practice ? 'Drag to tilt until the cross is where the trunk meets the ground, then tap Set base.' : 'Put the cross where it meets the ground. Hold still, then tap Set base.',
      top: practice ? 'Now drag until the cross is on the very top of the tree, then tap Set top.' : 'Tilt up to the very top. Hold still, then tap Set top.',
      done: practice ? `This tree was drawn ${Maths.fmt(Samples.TREE.height, app.unit())} tall. How close did you get?` : 'Measure it two or three times and compare.' }[state];
    app.reading(res ? Maths.fmt(res.mm, app.unit()) : '', res?.err);
  };
  const paint = () => { if (state !== 'setup' && practice) { Samples.tree(scene, pitch); $('tilt').textContent = (pitch / RAD).toFixed(1) + '°'; } };
  const begin = () => { base = res = null; note = ''; samples = []; show('base'); };

  const labels = () => {
    known = document.querySelector('[name=known]:checked').value;
    $('kvLabel').textContent = known === 'phone' ? 'Height of the phone above the ground, cm' : 'Distance to the base, m';
    $('kv').value = app.store.get('aim-' + known) || '';
  };
  const start = async () => {
    const say = t => { stop(); note = ''; show('setup'); $('aimMsg').textContent = t; };
    $('aimMsg').textContent = '';
    value = +$('kv').value * (known === 'phone' ? 10 : 1000);
    if (!(value > 0)) return say(known === 'phone' ? 'Measure how high you hold the phone and enter it in cm.' : 'Enter the distance in metres.');
    if (app.embedded) return say('Aiming needs the camera and tilt sensors, which this preview cannot use. Open the app from your own https:// address on a phone. The practice scene works here.');
    if (!window.isSecureContext || !navigator.mediaDevices) return say('Aiming needs an https:// address on a phone. The practice scene works here.');
    stop(); const mine = token;
    let refused = false; // iPhone asks for this, and only straight after a tap. Elsewhere, go by whether readings arrive.
    try { if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) refused = await DeviceOrientationEvent.requestPermission() !== 'granted'; }
    catch { refused = true; }
    if (mine !== token) return;
    addEventListener('deviceorientation', onTilt);
    try {
      const got = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } });
      if (mine !== token) { got.getTracks().forEach(t => t.stop()); return; }
      stream = got; video.srcObject = got; practice = false; begin(); await video.play().catch(() => {});
    } catch { if (mine === token) say('The camera could not start. Allow it in your browser settings and try again.'); return; }
    setTimeout(() => { if (mine === token && state === 'base' && !samples.length) say(refused ? 'Motion access was not allowed. Reload the page and allow it.' : 'This device has no tilt sensor. Open the app on a phone.'); }, 1800);
  };

  // Average from just before the tap, because the tap itself shakes the phone.
  const steady = () => {
    if (practice) return pitch;
    const now = performance.now(), a = samples.filter(x => now - x.t > 80 && now - x.t < 550).map(x => x.a);
    if (a.length < 3) return null;
    return Math.max(...a) - Math.min(...a) > 2 * RAD ? null : a.reduce((x, y) => x + y) / a.length;
  };
  const tap = () => {
    if (state === 'done') return begin();
    const a = steady(); note = '';
    if (a === null) { note = 'The phone was moving. Hold still for a second, then tap again.'; return sync(); }
    if (state === 'base') { base = a; return show('top'); }
    const r = practice ? aim('phone', Samples.TREE.phone, base, a) : aim(known, value, base, a);
    if (r.error) { begin(); note = r.error; return sync(); }
    res = r; show('done');
  };

  const init = host => {
    app = host;
    document.querySelectorAll('[name=known]').forEach(r => r.onchange = labels);
    $('kv').oninput = () => app.store.set('aim-' + known, $('kv').value);
    $('aimGo').onclick = start; $('aimTap').onclick = tap;
    $('aimDemo').onclick = () => { stop(); practice = true; pitch = Samples.startPitch; begin(); };
    $('aimBack').onclick = () => { stop(); base = res = null; note = ''; show('setup'); };
    let y = null;
    const tilt = d => { if (state === 'done') return; pitch = Math.min(1.2, Math.max(-1.2, pitch + d)); paint(); };
    scene.onpointerdown = e => { y = e.clientY; scene.setPointerCapture(e.pointerId); };
    scene.onpointermove = e => { if (y === null) return; tilt((e.clientY - y) / (Math.min(scene.clientHeight, 900) * .95)); y = e.clientY; };
    scene.onpointerup = scene.onpointercancel = () => { y = null; };
    scene.addEventListener('wheel', e => { e.preventDefault(); tilt(-e.deltaY * .0006); }, { passive: false });
    scene.onkeydown = e => { const k = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (k) { e.preventDefault(); tilt(k * .25 * RAD); } };
    document.addEventListener('visibilitychange', () => { if (document.hidden && stream) { stop(); base = res = null; note = ''; show('setup'); } });
    new ResizeObserver(paint).observe(scene);
    labels();
  };
  const open = () => { $('aimMsg').textContent = ''; note = ''; base = res = null; show('setup'); };
  const close = () => { stop(); state = 'setup'; for (const id of ['aimSet', 'aimLive', 'fAim']) $(id).hidden = true; };
  return { init, open, close, sync };
})();
