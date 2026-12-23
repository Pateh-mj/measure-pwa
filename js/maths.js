// All measuring maths. No page access, so `node --test` can check it.
const Maths = (() => {
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  /* ---------- photo: perspective on one flat surface ---------- */
  // 3x3 homography taking 4 src points to 4 dst points. Null if degenerate.
  const homography = (src, dst) => {
    const M = [];
    for (let i = 0; i < 4; i++) {
      const { x, y } = src[i], { x: u, y: v } = dst[i];
      M.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
    }
    for (let c = 0; c < 8; c++) {
      let p = c;
      for (let r = c + 1; r < 8; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-12) return null;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r < 8; r++) {
        if (r === c) continue;
        const f = M[r][c] / M[c][c];
        for (let k = c; k < 9; k++) M[r][k] -= f * M[c][k];
      }
    }
    return [...M.map((row, i) => row[8] / row[i]), 1];
  };
  const project = (h, p) => {
    const w = h[6] * p.x + h[7] * p.y + h[8];
    return { x: (h[0] * p.x + h[1] * p.y + h[2]) / w, y: (h[3] * p.x + h[4] * p.y + h[5]) / w, w };
  };
  const isConvex = q => {
    let sign = 0;
    for (let i = 0; i < 4; i++) {
      const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
      const z = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      if (Math.abs(z) < 1 || (sign && Math.sign(z) !== sign)) return false;
      sign = Math.sign(z);
    }
    return true;
  };
  const rect = (w, h) => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];

  // How badly `quad` fits a w x h rectangle seen by an ordinary camera.
  // 0 = perfect, 0.1 = about 10% out of shape. Tries a range of lens lengths.
  const misfit = (quad, w, h, W, H) => {
    const G = homography(rect(w, h), quad.map(p => ({ x: p.x - W / 2, y: p.y - H / 2 })));
    if (!G) return Infinity;
    let best = Infinity;
    for (let k = .6; k < 4; k *= 1.08) {
      const f = k * Math.max(W, H), a = [G[0] / f, G[3] / f, G[6]], b = [G[1] / f, G[4] / f, G[7]];
      const la = Math.hypot(...a), lb = Math.hypot(...b);
      best = Math.min(best, Math.max(Math.abs(Math.log(la / lb)), Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (la * lb)));
    }
    return best;
  };

  // Centripetal Catmull-Rom: a smooth curve through every tapped point.
  const curve = (P, n = 12) => {
    P = P.filter((p, i) => !i || dist(p, P[i - 1]) > 1e-6);
    if (P.length < 3) return P;
    const mirror = (a, b) => ({ x: 2 * a.x - b.x, y: 2 * a.y - b.y });
    const Q = [mirror(P[0], P[1]), ...P, mirror(P.at(-1), P.at(-2))], out = [P[0]];
    const mix = (a, b, ta, tb, t) => { const k = (t - ta) / (tb - ta); return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }; };
    for (let i = 0; i < P.length - 1; i++) {
      const [a, b, c, d] = Q.slice(i, i + 4);
      const t1 = Math.sqrt(dist(a, b)), t2 = t1 + Math.sqrt(dist(b, c)), t3 = t2 + Math.sqrt(dist(c, d));
      for (let j = 1; j <= n; j++) {
        const t = t1 + (t2 - t1) * j / n;
        const A = mix(a, b, 0, t1, t), B = mix(b, c, t1, t2, t), C = mix(c, d, t2, t3, t);
        out.push(mix(mix(A, B, 0, t2, t), mix(B, C, t1, t3, t), t1, t2, t));
      }
    }
    return out;
  };

  const pathMm = (quad, w, h, pts) => {
    const H = homography(quad, rect(w, h));
    if (!H) return NaN;
    const side = project(H, quad[0]).w, m = curve(pts).map(p => project(H, p));
    if (m.some(p => p.w * side <= 0)) return NaN; // beyond the horizon
    let s = 0;
    for (let i = 1; i < m.length; i++) s += dist(m[i], m[i - 1]);
    return s;
  };
  // Length in mm, with the margin from every point being off by its own p.e photo pixels.
  const measure = (quad, w, h, pts) => {
    const mm = pathMm(quad, w, h, pts);
    const nudge = (arr, i, k) => arr.map((p, j) => j === i ? { ...p, [k]: p[k] + p.e } : p);
    let v = 0;
    for (const k of ['x', 'y']) {
      for (let i = 0; i < 4; i++) v += (pathMm(nudge(quad, i, k), w, h, pts) - mm) ** 2;
      for (let i = 0; i < pts.length; i++) v += (pathMm(quad, w, h, nudge(pts, i, k)) - mm) ** 2;
    }
    return { mm, err: Math.sqrt(v) };
  };

  /* ---------- aim: height from tilt ---------- */
  const RAD = Math.PI / 180;
  // Angle of the back camera above the horizon, from deviceorientation. Works however the screen is turned.
  const elevation = (beta, gamma) => Math.asin(-Math.cos(beta * RAD) * Math.cos(gamma * RAD));
  // known: 'phone' (value = phone height, mm) or 'distance' (value = distance to the base, mm). Angles in radians.
  const aimMm = (known, value, base, top) => known === 'distance'
    ? value * (Math.tan(top) - Math.tan(base))
    : value + value / Math.tan(-base) * Math.tan(top);
  const aim = (known, value, base, top) => {
    if (known === 'phone' && base > -3 * RAD) return { error: 'The base must be below the phone. Move closer or use the distance instead.' };
    if (top <= base) return { error: 'The top must be above the base. Start again.' };
    if (top > 80 * RAD) return { error: 'That is too steep. Move further back.' };
    const mm = aimMm(known, value, base, top), d = .7 * RAD, dv = known === 'phone' ? 30 : value * .02;
    const err = Math.hypot(aimMm(known, value, base - d, top) - mm, aimMm(known, value, base, top + d) - mm, aimMm(known, value + dv, base, top) - mm);
    return { mm, err };
  };

  /* ---------- text ---------- */
  const fmt = (mm, u) => {
    if (u === 'm') return (mm / 1000).toFixed(2) + ' m';
    if (u === 'cm') return (mm / 10).toFixed(1) + ' cm';
    const t = Math.round(mm / 2.54) / 10, ft = Math.floor(t / 12);
    return (ft ? ft + ' ft ' : '') + (t - ft * 12).toFixed(1) + ' in';
  };
  const fmtErr = (mm, u) => u === 'm' ? Math.max(.01, mm / 1000).toFixed(2) + ' m' : u === 'cm' ? (mm / 10).toFixed(1) + ' cm' : (mm / 25.4).toFixed(1) + ' in';

  return { dist, homography, project, isConvex, misfit, curve, measure, elevation, aim, fmt, fmtErr, RAD };
})();
if (typeof module !== 'undefined') module.exports = Maths;
