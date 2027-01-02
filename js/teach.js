/* "Every part of the pad does one thing": the comet is the finger.
   For every scroll position this says where the finger is on the large pad, and paints the
   pad to match. Everything is a function of the scroll position, so it also runs backwards. */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = t => { t = clamp(t); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const GO = .26, DONE = .8; // inside each area: fly to the spot, do the gesture, rest

export function makeTeach({ H, root }) {
  const $ = s => root.querySelector(s), pad = $('.pad'), cell = $('.bench'), areas = [...root.querySelectorAll('.areas>div')];
  const style = getComputedStyle(pad);
  if (style.position !== 'sticky') return null;
  const base = pad.getBoundingClientRect(), c = cell.getBoundingClientRect();
  const top0 = c.top + scrollY, end = c.bottom + scrollY - base.height, stick = parseFloat(style.top);
  const padTop = s => Math.min(Math.max(top0 - s, stick), end - s); // where position: sticky puts the pad
  const part = q => { const r = $(q).getBoundingClientRect(); return { x: r.left, y: r.top - base.top, w: r.width, h: r.height }; };
  const bri = part('.l-bri'), vol = part('.l-vol'), bar = part('.seek'), spot = part('.spot2'), mid = part('.mid');
  const stacked = matchMedia('(max-width:860px)').matches, line = stacked ? (stick + base.height + H) / 2 : H / 2;
  const tip = clamp(base.width * .034, 11, 24);

  const boxes = areas.map(a => { const r = a.getBoundingClientRect(); return { top: r.top + scrollY, y: r.top + scrollY + r.height / 2, h: r.height }; });
  const at = boxes.map((b, i) => i ? (boxes[i - 1].y + b.y) / 2 - line : b.y - b.h / 2 - line);
  at.push(boxes[5].y + boxes[5].h / 2 - line);
  const span = i => at[i + 1] - at[i];
  const work = (i, s) => clamp((s - at[i] - GO * span(i)) / ((DONE - GO) * span(i))); // 0..1 through gesture i

  const level = { bri: u => mix(.3, .8, ease(u)), vol: u => mix(.2, .72, ease(u)), seek: u => mix(.16, .74, ease(u)) };
  const rad = Math.min(mid.w, mid.h) * .33, cx = mid.x + mid.w / 2, cy = mid.y + mid.h / 2;
  const letterAt = u => { const t = -.75 - u * 4.78; return [cx + Math.cos(t) * rad, cy + Math.sin(t) * rad]; };
  const WRITE = .72; // the C takes this part of its gesture, then the tile comes
  const press = (u, t) => Math.exp(-Math.pow((u - t) / .085, 2)); // one tap, centred on t
  const aside = (a, b, t, r) => [mix(a[0], b[0], t), mix(a[1], b[1], t), r];
  const gesture = [
    u => [bri.x + bri.w / 2, bri.y + bri.h * (1 - level.bri(u)), 1],
    u => [vol.x + vol.w / 2, vol.y + vol.h * (1 - level.vol(u)), 1],
    u => [bar.x + bar.w * level.seek(u), bar.y + bar.h / 2, 1],
    u => aside([spot.x + spot.w / 2, spot.y + spot.h / 2], [spot.x + spot.w * 1.04, spot.y + spot.h * 1.35], ease((u - .56) / .26), 1.3 - .5 * press(u, .4)), // steps aside, so the lit icon shows
    u => aside(letterAt(clamp(u / WRITE)), [mid.x + mid.w * .93, mid.y + mid.h * .88], ease((u - WRITE) / .2), 1), // then it makes room for the tile
    u => aside([cx, mid.y + mid.h * .2], [mid.x + mid.w * .935, mid.y + mid.h * .2], ease((u - .58) / .2), .95 - .15 * (press(u, .2) + press(u, .46))) // and for the window
  ];

  const from = at[0] + GO * span(0) * .7, to = at[5] + mix(DONE, 1, .5) * span(5), out = { x: 0, y: 0, r: 0, hold: 0 };
  function finger(s) {
    let i = 0; while (i < 5 && s >= at[i + 1]) i++;
    const t = (s - at[i]) / span(i);
    let a, b, q; // on the way from the end of one gesture to the start of the next
    if (t < GO && i) { a = gesture[i - 1](1); b = gesture[i](0); q = ((1 - DONE) * span(i - 1) + t * span(i)) / ((1 - DONE) * span(i - 1) + GO * span(i)); }
    else if (t > DONE && i < 5) { a = gesture[i](1); b = gesture[i + 1](0); q = (t - DONE) * span(i) / ((1 - DONE) * span(i) + GO * span(i + 1)); }
    else { a = b = gesture[i](work(i, s)); q = 0; }
    const e = ease(q), lift = Math.sin(Math.PI * e); // a finger lifts off between two gestures
    out.x = mix(a[0], b[0], e); out.y = padTop(s) + mix(a[1], b[1], e) - lift * tip * .9;
    out.r = tip * mix(a[2], b[2], e) * (1 + lift * .5);
    out.hold = padTop(s) === stick ? 0 : 1; // the pad is moving with the page
    return out;
  }

  /* ---------- painting the pad ---------- */
  const el = { bri: $('.l-bri'), vol: $('.l-vol'), seek: $('.seek'), spot: $('.spot2'), ring: $('.spot2 i'), tile: $('.tile'), win: $('.window'), dots: $('.dots') };
  const was = new Map(), put = (key, v, f) => { v = Math.round(v * 400) / 400; if (was.get(key) !== v) { was.set(key, v); f(v); } };
  let active = -2;
  function paint(s, y) {
    const on = s < at[0] - span(0) * .4 ? -1 : s > at[6] ? 6 : Math.max(0, at.findIndex((a, i) => s < at[i + 1]));
    if (on !== active) { active = on; areas.forEach((a, i) => a.classList.toggle('on', i === on)); root.classList.toggle('teaching', on >= 0 && on < 6); }
    const u = at.slice(0, 6).map((_, i) => work(i, s));
    const fill = (e, v) => { e.style.setProperty('--v', v * 100 + '%'); e.children[1].textContent = Math.round(v * 100); };
    put('bri', level.bri(u[0]), v => { fill(el.bri, v); pad.style.filter = `brightness(${(.86 + v * .32).toFixed(3)})`; });
    put('vol', level.vol(u[1]), v => fill(el.vol, v));
    put('seek', level.seek(u[2]), v => el.seek.style.setProperty('--p', v * 100 + '%'));
    const leave = i => 1 - ease((s - at[i + 1]) / (GO * .55 * span(Math.min(5, i + 1)))); // gone before the next gesture starts
    put('spot', ease((u[3] - .36) / .1) * leave(3), v => el.spot.style.setProperty('--on', v));
    put('ring', clamp((u[3] - .38) / .5), v => { el.ring.style.opacity = v > 0 && v < 1 ? (1 - v) * .9 : 0; el.ring.style.transform = `scale(${.35 + v * 1.25})`; });
    const tile = ease((u[4] - WRITE - .03) / .14) * leave(4);
    put('tile', tile, v => { el.tile.style.opacity = v; });
    const dots = ease(u[5] / .1) * (1 - ease((u[5] - .62) / .14));
    put('dots', dots, v => { el.dots.style.opacity = v; });
    put('tap', press(u[5], .2) + press(u[5], .46), v => el.dots.style.setProperty('--tap', v));
    put('tapr', u[5] < .33 ? clamp((u[5] - .18) / .15) : clamp((u[5] - .44) / .17), v => el.dots.style.setProperty('--ring', v));
    put('win', ease((u[5] - .66) / .2), v => { el.win.style.opacity = v; el.win.style.transform = `scale(${.9 + v * .1})`; });
    if (stacked) { // the pad stays on top: a text is gone before it would slide under it
      const edge = padTop(y) + base.height;
      boxes.forEach((b, i) => put('t' + i, ease((b.top + b.h / 2 - textHalf[i] - y - edge - 6) / 46), v => { areas[i].style.opacity = v; }));
    }
    return { write: clamp(u[4] / WRITE), show: (1 - tile) * leave(4) };
  }
  const textHalf = areas.map(a => { const g = document.createRange(); g.selectNodeContents(a); return g.getBoundingClientRect().height / 2; });
  const ranges = at.slice(0, 6).map((a, i) => [a + GO * span(i), a + DONE * span(i)]);
  const writes = [at[4] + GO * span(4), at[4] + (GO + (DONE - GO) * WRITE) * span(4)];
  return { from, to, ranges, stops: at.slice(0, 6).map((a, i) => (u => a + (GO + (DONE - GO) * u) * span(i))), finger, paint, padTop, tip, points: letterAt, writes, hides: (el, top, y) => stacked && areas.includes(el) && top - y < padTop(y) + base.height + 30 }; // text already faded out under the pad
}
