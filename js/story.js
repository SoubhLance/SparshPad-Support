/* "It started with an old phone": the comet draws a large F on the dark screen, then the
   screen lights up. Like teach.js, everything is a function of the scroll position. */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = t => { t = clamp(t); return t * t * (3 - 2 * t); };
// the F, in the units of the phone drawing in index.html (200 wide)
const X = 64, RIGHT = 138, TOP = 118, LOW = 264, MID = 186, BAR = 124, ROUND = 20;

export function makeStory({ H, phone, small }) {
  const box = phone.getBoundingClientRect(), k = box.width / 200, left = box.left, top = box.top + scrollY, y = top + box.height / 2;
  const from = y - H * (small ? .73 : .79), to = y - H * (small ? .47 : .51), lit = H * .1;
  const place = (x, v) => [left + x * k, top + v * k];
  // first stroke: along the top, round the corner, down. Second stroke: the short bar.
  const a = RIGHT - X - ROUND, b = ROUND * Math.PI / 2, c = LOW - TOP - ROUND, one = a + b + c, up = LOW - MID, two = BAR - X, all = one + up + two;
  const first = u => {
    const d = u * one;
    if (d < a) return place(RIGHT - d, TOP);
    if (d > a + b) return place(X, TOP + ROUND + d - a - b);
    const t = (d - a) / ROUND; return place(X + ROUND - Math.sin(t) * ROUND, TOP + ROUND - Math.cos(t) * ROUND);
  };
  const second = u => place(X + u * two, MID);
  const tip = clamp(box.width * .075, 11, 22), out = { x: 0, y: 0, r: 0, hold: 1 };
  const way = s => clamp((s - from) / (to - from)) * all;
  let was = -1;
  return {
    from, to, done: to + lit, first, second, tip, len: [one * k, two * k], right: box.right, y,
    at(s) { // between the strokes it goes back up along the line it has just drawn
      const d = way(s), back = clamp((d - one) / up);
      const p = d < one ? first(d / one) : back < 1 ? place(X, LOW - up * ease(back)) : second((d - one - up) / two);
      out.x = p[0]; out.y = p[1] - s; out.r = tip;
      return out;
    },
    drawn(s) { const d = way(s); return [clamp(d / one), clamp((d - one - up) / two)]; },
    paint(s) { const v = Math.round(ease((s - to) / lit) * 200) / 200; if (v !== was) phone.style.setProperty('--lit', was = v); }
  };
}
