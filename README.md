# Photo measure

A PWA that measures real things with a phone. Plain HTML, CSS and JS: no build step, no backend, photos never leave the device.

| Mode | For | How |
|---|---|---|
| Flat | Ropes, sticks, branches on the ground | Photo with an A4 sheet (or known rectangle) beside it, then tap along the object |
| Wall | People, doors, furniture | Same, with the sheet taped to the wall |
| Aim | Trees, poles, buildings | Tilt from base to top; needs the phone's height or the distance |

No reading appears until all four scale dots have been placed and confirmed.

## Run
- Computer: double-click `index.html`. Flat, Wall and the Aim practice scene all work.
- Phone: host the folder on any HTTPS address. Live aiming needs HTTPS for the camera and tilt sensors.
- Tests: `node --test`

## Files
- `js/maths.js` all calculations, no page access
- `js/photo.js` Flat and Wall
- `js/aim.js` Aim
- `js/samples.js` the drawn samples
- `js/app.js` mode switching, units, saving
- `sw.js` offline cache. **Bump `CACHE` on every deploy**, or phones keep the old version.

## Limits
- Flat and Wall: the object must be on the same surface as the scale. A head 10 cm off the wall, seen from 3 m, reads about 3% too tall.
- The "give or take" figure covers placing dots and holding the phone, not objects off the surface, lens distortion or sloping ground.
