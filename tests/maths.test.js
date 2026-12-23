const test = require('node:test'), assert = require('node:assert');
const M = require('../js/maths.js');
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);
// A camera with focal length f looking at a surface tilted by `tilt`, `away` mm off.
const camera = (tilt, away, f = 1200) => (x, y) => { const c = Math.cos(tilt), s = Math.sin(tilt), z = away + y * s; return { x: 750 + f * x / z, y: 1000 + f * y * c / z, e: 1 }; };
const a4 = at => [at(-148.5, -105), at(148.5, -105), at(148.5, 105), at(-148.5, 105)];

test('the same stick reads the same from near and far', () => {
  for (const away of [1200, 2500, 5000]) for (const tilt of [0, .4, .8]) {
    const at = camera(tilt, away); near(M.measure(a4(at), 297, 210, [at(-500, 300), at(500, 300)]).mm, 1000, .01);
  }
});
test('curves are measured along the curve', () => {
  const at = camera(.3, 2500), arc = Array.from({ length: 9 }, (_, i) => at(600 * Math.cos(i * Math.PI / 8), 600 * Math.sin(i * Math.PI / 8)));
  near(M.measure(a4(at), 297, 210, arc).mm, Math.PI * 600, 15);
});
test('misfit accepts the right rectangle and flags the wrong one', () => {
  const q = a4(camera(.1, 1500));
  assert.ok(M.misfit(q, 297, 210, 1500, 2000) < .02); assert.ok(M.misfit(q, 210, 297, 1500, 2000) > .12);
});
test('elevation of the back camera', () => {
  near(M.elevation(90, 0), 0, 1e-9); near(M.elevation(120, 0), 30 * M.RAD, 1e-9); near(M.elevation(60, 0), -30 * M.RAD, 1e-9);
  near(M.elevation(0, 90), 0, 1e-9); // landscape
});
test('aim gives the height from either known value', () => {
  const base = Math.atan(-1500 / 6000), top = Math.atan(2700 / 6000);
  near(M.aim('phone', 1500, base, top).mm, 4200, .01); near(M.aim('distance', 6000, base, top).mm, 4200, .01);
  near(M.aim('phone', 1500, base, Math.atan(-500 / 6000)).mm, 1000, .01); // shorter than the phone height
  assert.ok(M.aim('phone', 1500, .01, top).error); assert.ok(M.aim('phone', 1500, base, base).error);
});
test('feet and inches never show 12 inches', () => { assert.equal(M.fmt(304.79, 'ft'), '1 ft 0.0 in'); assert.equal(M.fmt(1720, 'ft'), '5 ft 7.7 in'); });
