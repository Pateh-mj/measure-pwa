// Ties the modes together: switching, units, the big reading, saving.
{
  const $ = id => document.getElementById(id), UNITS = ['m', 'cm', 'ft'];
  const store = { get(k) { try { return localStorage.getItem('measure-' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('measure-' + k, v); } catch {} } };
  let mode = null, unit = UNITS.includes(store.get('unit')) ? store.get('unit') : 'm', downloads = null;
  const embedded = !!window.claude; // running inside a Claude artifact

  const reading = (text, err) => {
    const el = $('read'); el.textContent = text;
    if (text && Number.isFinite(err)) el.append(Object.assign(document.createElement('small'), { textContent: 'give or take ' + Maths.fmtErr(err, unit) }));
  };
  const saveFile = async (blob, name) => {
    if (!blob) throw new Error('empty');
    if (embedded) return downloads.save({ filename: name, data: blob });
    const file = new File([blob], name, { type: blob.type });
    if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try { return await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };
  const showUnit = () => document.querySelectorAll('.unit').forEach(b => { b.textContent = unit; });
  const setMode = m => {
    mode = m; store.set('mode', m);
    document.querySelectorAll('#modes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === m));
    $('steps').hidden = m === 'aim'; $('view').hidden = m === 'aim';
    if (m === 'aim') { Photo.close(); Aim.open(); } else { Aim.close(); Photo.open(m); }
  };

  const host = { store, embedded, reading, saveFile, unit: () => unit, mode: () => mode };
  Photo.init(host); Aim.init(host); showUnit();
  document.querySelectorAll('#modes button').forEach(b => b.onclick = () => { if (b.dataset.mode !== mode) setMode(b.dataset.mode); });
  document.querySelectorAll('.unit').forEach(b => b.onclick = () => {
    unit = UNITS[(UNITS.indexOf(unit) + 1) % 3]; store.set('unit', unit); showUnit(); mode === 'aim' ? Aim.sync() : Photo.draw();
  });
  if (embedded) { $('save').hidden = true; window.claude.use('downloads').then(d => { downloads = d; $('save').hidden = !d; }).catch(() => {}); }
  setMode(['flat', 'wall', 'aim'].includes(store.get('mode')) ? store.get('mode') : 'flat');
}
