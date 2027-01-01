/* The flight path. It is measured from the page: for every scroll position it says
   where the comet is on screen (x, y) and how big it looks (r), all in pixels.
   One swipe per gap between two sections, and one large letter C around the app picture. */
const SWEEP = 4.78, FIRST = -.75; // the same C as in the touchpad demo

export function makePath({ W, H, small, spot, sections, art, land }) {
  const doc = el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + scrollY + r.height / 2, top: r.top + scrollY, w: r.width, h: r.height }; };
  const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
  const home = doc(spot), homeR = Math.min(home.w / 2.4, home.h / 2);
  const gap = sections.map(s => doc(s).top - H * .5); // scroll position with this section's top edge mid screen
  const size = small ? { near: 44, mid: 30, far: 17, c: 17 } : { near: Math.min(W * .115, H * .19), mid: Math.min(W * .055, H * .09), far: Math.min(W * .024, H * .04), c: Math.min(W * .034, H * .055) };
  const R = small ? .985 : .84, L = small ? .015 : .155; // where it rests: the empty side
  const pts = [];
  const add = (s, x, y, r) => pts.push([s, x * W, y * H, r]);

  add(0, home.x / W, home.y / H, homeR);
  const [trailer, areas, apps, story, faq, end] = gap;

  // At a gap's own scroll position the gap is mid screen. Just before it is lower, just after it is higher,
  // so a comet that rises while it crosses stays in the empty space between the sections.
  const big = small ? .62 : 1, edge = small ? .03 : .028;

  // 1. right to left, from the headline into the distance, then it waits small beside the video
  add(trailer * .4, small ? .93 : .955, .47, homeR * .55);
  add(trailer * .7, small ? .8 : .83, .71, size.mid);
  if (small) { add(trailer + H * .02, .5, .5, size.mid * 1.1); add(trailer + H * .22, .16, .36, size.mid); }
  else { // over the heading, then through the empty space on its left, above the video
    const t = doc(sections[0].querySelector('h2')).y, y = s => (t - s) / H;
    add(trailer - H * .05, .62, y(trailer - H * .05) - .13, size.mid * 1.15);
    add(trailer + H * .09, .36, y(trailer + H * .09) - .02, size.mid * 1.1);
    add(trailer + H * .24, .15, y(trailer + H * .24) - .02, size.mid);
  }
  add(trailer + H * .40, edge, .36, size.far);
  add(Math.max(trailer + H * .5, areas - H * .42), edge, .56, size.far);

  // 2. left to right, close and large
  add(areas - H * .2, small ? .13 : .12, .64, size.mid * 1.1);
  add(areas - H * .01, .46, .46, size.near * .75);
  add(areas + H * .17, .78, .31, size.near);
  add(areas + H * .34, R + .02, .36, size.near * big);

  // 3. right to left, and straight into the large C around the app picture
  const a = doc(art), rad = Math.min(a.w * .47, H * .36), from = a.y - H * .72, to = a.y - H * .34;
  const letter = { from, to, r: size.c, points: u => { const t = FIRST - u * SWEEP; return [a.x + Math.cos(t) * rad, a.y + Math.sin(t) * rad]; }, y: a.y, rad };
  add(Math.max(areas + H * .42, apps - H * .34), R + .02, .5, size.near * big);
  add(apps - H * .17, .78, .62, size.mid * 1.3);
  add(Math.min(apps + H * .02, from - H * .12), .56, .52, size.mid);
  for (let i = 0; i <= 16; i++) { const u = i / 16, p = letter.points(u), s = from + (to - from) * u; add(s, p[0] / W, (p[1] - s) / H, size.c); }

  // 4. out of the C, left to right
  add(Math.max(to + H * .14, story + H * .02), small ? .55 : .6, .52, size.mid * 1.2);
  add(Math.max(to + H * .28, story + H * .18), .76, .29, size.near * .9);
  add(Math.max(to + H * .4, story + H * .33), R + .02, .37, size.near * (small ? .62 : 1.05));
  add(faq - H * .33, R + .01, .52, size.near * (small ? .62 : .95));

  // 5. right to left, far and small
  add(faq - H * .16, .77, .62, size.mid);
  add(faq + H * .01, .46, .45, size.far);
  add(faq + H * .18, .2, .32, size.far * 1.1);
  add(faq + H * .34, L - .01, .33, size.mid * .8);
  add(end - H * .32, L - .01, .53, size.mid * .9);

  // 6. left to right, a turn at the far side, then it lands beside the button
  const l = doc(land), rest = max - end, at = [l.x / W, (l.y - max) / H, Math.min(l.w / 2.4, l.h / 2)];
  add(end - H * .16, small ? .2 : .22, .63, size.mid * 1.1);
  add(end + rest * .02, .55, .43, size.mid * 1.5);
  add(end + rest * .32, .83, .3, size.mid * 1.5);
  add(end + rest * .6, .9, (at[1] + .3) / 2 + .02, at[2] * .8);
  add(max, ...at);

  // keep only points that really move forward, so short pages stay smooth too
  const p = [pts[0]];
  for (const q of pts.slice(1, -1)) if (q[0] > p.at(-1)[0] + 6 && q[0] < max - 30) p.push(q);
  p.push([Math.max(max, p.at(-1)[0] + 30), ...pts.at(-1).slice(1)]);

  // smooth curve through all points
  const n = p.length, tan = p.map((q, i) => [1, 2, 3].map(c => {
    if (!i || i === n - 1) return 0;
    const h0 = q[0] - p[i - 1][0], h1 = p[i + 1][0] - q[0], d0 = (q[c] - p[i - 1][c]) / h0, d1 = (p[i + 1][c] - q[c]) / h1;
    return c === 3 && d0 * d1 <= 0 ? 0 : (d0 * h1 + d1 * h0) / (h0 + h1);
  }));
  tan[0] = [1, 2, 3].map(c => (p[1][c] - p[0][c]) / (p[1][0] - p[0][0]) * .6);
  const out = { x: 0, y: 0, r: 0 };
  const at3 = (i, t, h, c) => {
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p[i][c] + (t3 - 2 * t2 + t) * h * tan[i][c - 1] + (3 * t2 - 2 * t3) * p[i + 1][c] + (t3 - t2) * h * tan[i + 1][c - 1];
  };
  return {
    max, letter,
    at(s) {
      s = Math.min(Math.max(s, 0), p[n - 1][0]);
      let i = 0; while (i < n - 2 && p[i + 1][0] <= s) i++;
      const h = p[i + 1][0] - p[i][0], t = (s - p[i][0]) / h;
      out.x = at3(i, t, h, 1); out.y = at3(i, t, h, 2); out.r = Math.max(8, at3(i, t, h, 3));
      return out;
    }
  };
}
