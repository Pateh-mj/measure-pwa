// Drawn scenes of known size, so every mode can be tried without a photo.
const Samples = (() => {
  const { dist, homography, project, curve, RAD } = Maths;
  const P = a => a.map(([x, y]) => ({ x, y }));
  const random = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647;

  // Drawing helpers for a w x h mm surface that appears in the photo as `corners`.
  const surface = (c, w, h, corners) => {
    const G = homography(P([[0, 0], [w, 0], [w, h], [0, h]]), P(corners));
    const at = p => project(G, p);
    const poly = (pts, col) => { c.fillStyle = col; c.beginPath(); pts.map(at).forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](p.x, p.y)); c.closePath(); c.fill(); };
    const band = (pts, r0, r1, col, ox = 0, oy = 0) => {
      const m = curve(pts, 24), L = [], R = [];
      m.forEach((p, i) => {
        const a = m[Math.max(0, i - 1)], b = m[Math.min(m.length - 1, i + 1)], l = dist(a, b), r = r0 + (r1 - r0) * i / m.length;
        const nx = -(b.y - a.y) / l * r, ny = (b.x - a.x) / l * r;
        L.push({ x: p.x + nx + ox, y: p.y + ny + oy }); R.unshift({ x: p.x - nx + ox, y: p.y - ny + oy });
      });
      poly([...L, ...R], col); return m;
    };
    const oval = (x, y, rx, ry, col) => poly(Array.from({ length: 40 }, (_, i) => ({ x: x + rx * Math.cos(i * Math.PI / 20), y: y + ry * Math.sin(i * Math.PI / 20) })), col);
    const mark = p => ({ ...(({ x, y }) => ({ x, y }))(at(p)), e: 1.2, set: true });
    return { at, poly, band, oval, mark };
  };
  const shade = 'rgba(40,25,10,.3)';

  const flat = canvas => {
    canvas.width = 1500; canvas.height = 1700;
    const c = canvas.getContext('2d'), rnd = random(7);
    const s = surface(c, 2400, 2700, [[150, 70], [1350, 70], [1560, 1740], [-60, 1740]]);
    c.fillStyle = '#a88a62'; c.fillRect(0, 0, 1500, 1700);
    for (let i = 0; i < 9000; i++) { const y = rnd() * 1700, r = 1 + rnd() * 3 * (.5 + y / 1700); c.fillStyle = ['#94774f', '#b99c74', '#8a6e49', '#c4a981'][i % 4]; c.fillRect(rnd() * 1500, y, r * 1.6, r); }
    const rope = P([[330, 620], [700, 330], [1150, 470], [1500, 780], [1950, 640], [2050, 300]]);
    const branch = P([[380, 2240], [900, 2130], [1450, 2170], [2080, 1960]]);
    const a4 = P([[930, 1220], [1225, 1255], [1200.3, 1463.5], [905.3, 1428.5]]);
    s.poly(a4.map(p => ({ x: p.x + 10, y: p.y + 12 })), shade); s.poly(a4, '#fbfbf7');
    s.band(rope, 17, 17, shade, 12, 14); s.band(rope, 17, 17, '#e9dcb9');
    for (const t of [P([[900, 2130], [1010, 1990], [1080, 1840]]), P([[1450, 2170], [1600, 2290], [1780, 2340]])]) { s.band(t, 15, 5, shade, 12, 14); s.band(t, 15, 5, '#5b3d26'); }
    s.band(branch, 38, 14, shade, 14, 18); s.band(branch, 38, 14, '#5b3d26'); s.band(branch, 14, 4, '#7b573a', -4, -10);
    return { quad: a4.map(s.mark), paths: [branch.map(s.mark), rope.map(s.mark)] };
  };

  const wall = canvas => {
    canvas.width = 1400; canvas.height = 1700;
    const c = canvas.getContext('2d'), s = surface(c, 2400, 2700, [[60, -40], [1370, 40], [1340, 1690], [40, 1760]]);
    const box = (x, y, w, h, col) => s.poly(P([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]), col);
    box(-400, -400, 3200, 2700, '#d9c7a4'); box(-400, 2300, 3200, 900, '#7c4a32'); box(-400, 2210, 3200, 90, '#f2eadb');
    for (let x = -400; x < 2800; x += 400) box(x, 2300, 8, 900, '#64392a');
    box(1560, 230, 760, 2070, '#8d3b2a'); box(1610, 280, 660, 2020, '#a94b35');
    for (const [y, h] of [[380, 760], [1260, 860]]) { box(1700, y, 480, h, '#8d3b2a'); box(1716, y + 16, 448, h - 16, '#b65942'); }
    s.oval(2205, 1300, 26, 26, '#e8c45a');
    // a person, 1.72 m from floor (y 2300) to the book (y 580)
    const x = 560, skin = '#6b4128', shirt = '#1f6f8b', legs = '#26323d';
    for (const d of [-75, 75]) { s.band(P([[x + d * .8, 1440], [x + d, 2250]]), 74, 50, legs); box(x + d - (d < 0 ? 90 : 50), 2235, 140, 65, '#201a17'); }
    for (const d of [-1, 1]) { s.band(P([[x + d * 175, 930], [x + d * 215, 1180], [x + d * 205, 1460]]), 50, 34, skin); s.band(P([[x + d * 165, 920], [x + d * 205, 1130]]), 64, 58, shirt); }
    s.poly(P([[x - 200, 880], [x + 200, 880], [x + 160, 1500], [x - 160, 1500]]), shirt); s.oval(x, 895, 200, 55, shirt);
    s.band(P([[x, 760], [x, 890]]), 52, 58, skin); s.oval(x, 700, 88, 118, skin); s.oval(x, 645, 94, 65, '#1b1311');
    box(x - 130, 545, 330, 35, '#e0a526');
    const a4 = P([[1010, 1000], [1307, 1000], [1307, 1210], [1010, 1210]]);
    s.poly(a4.map(p => ({ x: p.x + 8, y: p.y + 10 })), shade); s.poly(a4, '#fdfdfa');
    return { quad: a4.map(s.mark), paths: [P([[860, 2300], [860, 580]]).map(s.mark)] };
  };

  // Practice scene for Aim: a 4.20 m tree, 6 m away, seen from a phone held at 1.50 m.
  const TREE = { height: 4200, away: 6000, phone: 1500 };
  const tree = (canvas, pitch) => {
    const W = canvas.clientWidth, H = canvas.clientHeight, d = window.devicePixelRatio || 1, c = canvas.getContext('2d'), f = Math.min(H, 900) * .95;
    if (canvas.width !== Math.round(W * d) || canvas.height !== Math.round(H * d)) { canvas.width = Math.round(W * d); canvas.height = Math.round(H * d); }
    c.setTransform(d, 0, 0, d, 0, 0);
    const y = z => H / 2 - f * Math.tan(Math.atan((z - TREE.phone) / TREE.away) - pitch), hor = H / 2 + f * Math.tan(pitch), k = f / TREE.away, x = m => W / 2 + m * k;
    c.fillStyle = '#9fd0e6'; c.fillRect(0, 0, W, H);
    c.fillStyle = '#6d8f5a'; c.beginPath(); c.moveTo(0, H + 9); for (let i = 0; i <= W + 8; i += 8) c.lineTo(i, hor - 16 - 12 * Math.sin(i / 70) - 7 * Math.sin(i / 31)); c.lineTo(W + 9, H + 9); c.fill();
    c.fillStyle = '#c0935a'; c.fillRect(0, hor, W, Math.max(0, H - hor));
    c.fillStyle = 'rgba(60,35,10,.3)'; c.beginPath(); c.ellipse(W / 2 + 500 * k, y(0), 1300 * k, 100 * k, 0, 0, 7); c.fill();
    c.fillStyle = '#5b3d26'; c.beginPath(); c.moveTo(x(-150), y(0)); c.lineTo(x(-80), y(2600)); c.lineTo(x(80), y(2600)); c.lineTo(x(150), y(0)); c.fill();
    for (const [mx, z, r, col] of [[-750, 2500, 650, '#2f6a35'], [750, 2550, 620, '#2f6a35'], [0, 2700, 850, '#3a7d3f'], [-350, 3250, 640, '#468f4a'], [380, 3200, 620, '#468f4a'], [0, 3600, 600, '#56a255']]) {
      c.fillStyle = col; c.beginPath(); c.ellipse(x(mx), (y(z + r) + y(z - r)) / 2, r * k, Math.abs(y(z - r) - y(z + r)) / 2, 0, 0, 7); c.fill();
    }
    return f;
  };
  return { flat, wall, tree, TREE, startPitch: -4 * RAD };
})();
