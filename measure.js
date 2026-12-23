// Perspective-correct measuring on a flat plane. No DOM, so it can be unit tested.

// 3x3 homography taking 4 src points to 4 dst points (h33 = 1). Null if degenerate.
export function homography(src, dst) {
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
}

export function project(h, p) {
  const w = h[6] * p.x + h[7] * p.y + h[8];
  return { x: (h[0] * p.x + h[1] * p.y + h[2]) / w, y: (h[3] * p.x + h[4] * p.y + h[5]) / w, w };
}

// Points must be in order round the rectangle.
export function isConvex(q) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
    const z = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(z) < 1) return false;
    if (sign && Math.sign(z) !== sign) return false;
    sign = Math.sign(z);
  }
  return true;
}

export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// True when edge 0-1 looks like the long side in the photo.
export const longSideFirst = q => dist(q[0], q[1]) + dist(q[2], q[3]) >= dist(q[1], q[2]) + dist(q[3], q[0]);

// Real length (mm) of a-b. w = size of edge 0-1, h = size of edge 1-2.
export function lengthMm(quad, w, h, a, b) {
  const H = homography(quad, [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }]);
  if (!H) return NaN;
  const A = project(H, a), B = project(H, b), s = project(H, quad[0]).w;
  if (A.w * s <= 0 || B.w * s <= 0) return NaN; // beyond the horizon
  return dist(A, B);
}

// Length plus the uncertainty from placing each point up to `err` pixels off.
export function measure(quad, w, h, a, b, err) {
  const mm = lengthMm(quad, w, h, a, b);
  const pts = [...quad, a, b];
  let sum = 0;
  for (let i = 0; i < 6; i++) for (const k of ['x', 'y']) {
    const p = pts.map(q => ({ x: q.x, y: q.y }));
    p[i][k] += err;
    sum += (lengthMm(p.slice(0, 4), w, h, p[4], p[5]) - mm) ** 2;
  }
  return { mm, err: Math.sqrt(sum) };
}

export function format(mm, unit) {
  if (!Number.isFinite(mm)) return 'out of range';
  if (unit === 'in') return (mm / 25.4).toFixed(2) + ' in';
  if (unit === 'mm') return mm.toFixed(0) + ' mm';
  return (mm / 10).toFixed(1) + ' cm';
}
