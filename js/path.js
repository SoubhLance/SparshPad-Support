/* The flight path. It is measured from the page: for every scroll position it says
   where the comet is on screen (x, y) and how big it looks (r), all in pixels.
   One swipe per gap between two sections, the finger work on the large pad (teach.js),
   one large letter C around the app picture, and the F on the old phone (story.js). */
const SWEEP = 4.78, FIRST = -.75; // the same C as in the touchpad demo

export function makePath({ W, H, small, spot, sections, art, land, teach, tale }) {
  const doc = el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + scrollY + r.height / 2, top: r.top + scrollY, w: r.width, h: r.height }; };
  const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
  const home = doc(spot), homeR = Math.min(home.w / 2.4, home.h / 2);
  const tops = sections.map(s => doc(s).top), gap = tops.map(t => t - H * .5); // scroll position with this section's top edge mid screen
  const size = small ? { near: 44, mid: 27, far: 17, c: 17 } : { near: Math.min(W * .115, H * .19), mid: Math.min(W * .05, H * .074), far: Math.min(W * .024, H * .04), c: Math.min(W * .03, H * .05) };
  const R = small ? .985 : .84, L = small ? .015 : .155; // where it rests: the empty side
  const pts = [];
  // hold: 1 keeps the comet at its place on the page, also while it is still catching up with a fast scroll
  const add = (s, x, y, r, hold = 0) => pts.push([s, x * W, y * H, r, hold]);
  // crosses the empty space above section i, so it never meets a heading. List: [when, x, size]
  const cross = (i, list, dy = 0) => list.forEach(([d, x, r]) => add(gap[i] + d * H, x, .5 - d + dy, r, 1));
  const aside = i => { if (small) add(gap[i] + H * .17, -.05, .33, size.far, 1); }; // on a phone it leaves over the edge before the text arrives

  add(0, home.x / W, home.y / H, homeR);
  const [trailer, how, apps, story, faq, end] = gap;
  const big = small ? .62 : 1, edge = small ? .03 : .028;

  // 1. right to left, from the headline into the distance, then it waits small beside the video
  add(trailer * .36, small ? .93 : .955, .47, homeR * .5);
  cross(0, [[-.15, .84, size.mid], [-.01, .52, size.mid], [.11, small ? .1 : .24, size.mid * .8]]); aside(0);
  if (small) add(Math.max(trailer + H * .24, how - H * .36), -.05, .6, size.far);
  else {
    add(trailer + H * .30, edge, .34, size.far);
    add(Math.max(trailer + H * .5, how - H * .42), edge, .56, size.far, 1);
  }

  // 2. left to right, then it shrinks to a fingertip and works on the large pad
  cross(1, [[-.19, .1, size.mid], [-.03, .42, size.mid * 1.1], [.11, .72, size.mid * 1.15]]);
  if (teach) {
    const f0 = teach.from, f1 = teach.to;
    if (small) add(Math.min(how + H * .2, f0 - H * .1), 1.01, .36, size.mid * .8, .5); // down the very edge, past the heading
    else add(Math.min(how + H * .27, f0 - H * .12), .945, .34, size.mid * 1.25);
    for (let s = f0; s <= f1; s += 9) { const p = teach.finger(s); add(s, p.x / W, p.y / H, p.r, p.hold); }
  } else {
    add(how + H * .17, .78, .31, size.near);
    add(how + H * .34, R + .02, .36, size.near * big);
    add(apps - H * .34, R + .02, .5, size.near * big);
  }

  // 3. right to left, down the empty left side, and into the large C around the app picture
  const a = doc(art), rx = a.w * .4615, ry = a.h * .4615, from = a.y - H * .74, to = a.y - H * .4;
  const letter = { from, to, r: size.c, points: u => { const t = FIRST - u * SWEEP; return [a.x + Math.cos(t) * rx, a.y + Math.sin(t) * ry]; }, y: a.y, len: SWEEP * (rx + ry) / 2 };
  cross(2, [[-.13, .8, size.mid], [-.01, .48, size.mid], [.11, small ? .1 : .2, size.mid]], -.015); aside(2);
  const turn = Math.min(apps + H * .28, from - H * .2), above = s => (a.top + a.h * .02 - s) / H, k = f => turn + (from - turn) * f;
  add(turn, small ? -.04 : .11, small ? .4 : .46, small ? size.far : size.mid);
  add(k(.4), .3, above(k(.4)) - .03, size.mid * .8, .6);
  add(k(.72), .64, above(k(.72)) - .05, size.c * 1.1, .8);
  const c0 = letter.points(0); add(k(.93), (c0[0] + W * .035) / W, (c0[1] - k(.93)) / H - .015, size.c, 1);
  for (let i = 0; i <= 20; i++) { const u = i / 20, p = letter.points(u), s = from + (to - from) * u; add(s, p[0] / W, (p[1] - s) / H, size.c, 1); }

  // 4. out of the C, under the picture, left to right
  const st = Math.max(story, to + H * .3);
  add(Math.max(to + H * .1, st - H * .3), .4, (tops[3] - Math.max(to + H * .1, st - H * .3)) / H - (small ? .05 : .11), size.mid * .8, 1);
  cross(3, [[-.18, .17, size.mid], [-.03, .44, size.mid * 1.1], [.1, .72, size.mid * 1.2]]);
  if (small) add(Math.min(story + H * .24, tale.from - H * .2), 1.05, .36, size.mid * .8); // down the very edge, past the text
  for (let i = 0; i <= 40; i++) { const s = tale.from + (tale.to - tale.from) * i / 40, p = tale.at(s); add(s, p.x / W, p.y / H, p.r, 1); }
  const off = tale.to + H * (small ? .05 : .1); // the F is done: out to the right, so the lit screen can be seen
  add(off, Math.min(small ? .93 : .965, (tale.right + W * .035) / W), (tale.y - off) / H + (small ? .17 : .1), size.far * 1.2, 1);

  // 5. right to left, far and small
  cross(4, [[small ? -.11 : -.17, .8, small ? size.far * 1.2 : size.mid], [-.01, .46, size.far * 1.2], [.11, small ? .1 : .18, size.far * 1.2]]); aside(4);
  add(faq + H * .32, L - .01, .33, size.mid * .8);
  add(end - H * .34, L - .01, .53, size.mid * .9, 1);

  // 6. left to right, a turn at the far side, then it lands beside the button
  const l = doc(land), rest = max - end, at = [l.x / W, (l.y - max) / H, Math.min(l.w / 2.4, l.h / 2)];
  cross(5, [[-.19, .2, size.mid], [-.03, .5, size.mid * 1.1], [.09, .76, size.mid * 1.2]]);
  add(Math.max(end + rest * .42, end + H * .16), .9, .32, size.mid * 1.4);
  add(end + rest * .62, .91, (at[1] + .32) / 2 + .05, at[2] * .74, 1);
  if (!small) add(end + rest * .76, .83, at[1] + .05, at[2] * .88, 1);
  const touch = max - Math.min(H * .05, rest * .12); // landed just before the page ends, then it stays beside the button
  add(touch, at[0], at[1] + (max - touch) / H, at[2], 1);
  add(max, ...at, 1);

  // keep only points that really move forward, so short pages stay smooth too
  const p = [pts[0]];
  for (const q of pts.slice(1, -1)) if (q[0] > p.at(-1)[0] + 6 && q[0] < max - 12) p.push(q);
  p.push([Math.max(max, p.at(-1)[0] + 30), ...pts.at(-1).slice(1)]);

  // smooth curve through all points
  const n = p.length, tan = p.map((q, i) => [1, 2, 3, 4].map(c => {
    if (!i || i === n - 1) return 0;
    const h0 = q[0] - p[i - 1][0], h1 = p[i + 1][0] - q[0], d0 = (q[c] - p[i - 1][c]) / h0, d1 = (p[i + 1][c] - q[c]) / h1;
    return c > 2 && d0 * d1 <= 0 ? 0 : (d0 * h1 + d1 * h0) / (h0 + h1);
  }));
  tan[0] = [1, 2, 3, 4].map(c => (p[1][c] - p[0][c]) / (p[1][0] - p[0][0]) * .6);
  const out = { x: 0, y: 0, r: 0, hold: 0 };
  const at3 = (i, t, h, c) => {
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p[i][c] + (t3 - 2 * t2 + t) * h * tan[i][c - 1] + (3 * t2 - 2 * t3) * p[i + 1][c] + (t3 - t2) * h * tan[i + 1][c - 1];
  };
  return {
    max, letter, touch, away: end - H * .15,
    at(s) {
      s = Math.min(Math.max(s, 0), p[n - 1][0]);
      let i = 0, j = n - 2; while (i < j) { const m = (i + j + 1) >> 1; if (p[m][0] <= s) i = m; else j = m - 1; }
      const h = p[i + 1][0] - p[i][0], t = (s - p[i][0]) / h;
      out.x = at3(i, t, h, 1); out.y = at3(i, t, h, 2); out.r = Math.max(8, at3(i, t, h, 3)); out.hold = at3(i, t, h, 4);
      return out;
    }
  };
}
