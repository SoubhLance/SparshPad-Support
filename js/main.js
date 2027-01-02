/* The touchpad demo. It works by itself; the 3D comet joins in when it is ready. */
(() => {
const $ = i => document.getElementById(i), root = document.documentElement;
const still = matchMedia('(prefers-reduced-motion:reduce)');
let comet = null;

/* ---------- the two edge sliders ---------- */
for (const el of [$('bri'), $('vol')]) {
  const set = v => { v = Math.max(0, Math.min(100, Math.round(v))); el.style.setProperty('--v', v + '%'); el.children[1].textContent = v; el.setAttribute('aria-valuenow', v); };
  let y0, v0;
  el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); y0 = e.clientY; v0 = +el.getAttribute('aria-valuenow'); });
  el.addEventListener('pointermove', e => { if (el.hasPointerCapture(e.pointerId)) set(v0 + (y0 - e.clientY) / el.clientHeight * 110); });
  el.addEventListener('keydown', e => { const d = { ArrowUp: 5, ArrowRight: 5, ArrowDown: -5, ArrowLeft: -5 }[e.key]; if (d) { e.preventDefault(); set(+el.getAttribute('aria-valuenow') + d); } });
}

/* ---------- drawing ---------- */
const demo = $('demo'), mid = $('mid'), cv = $('cv'), c = cv.getContext('2d'), hint = $('hint'), tile = $('tile');
const BASE = 24; // grey level of the pad behind the line
let p = [], draw = false, timer, ghost = 0, raf, turnNo = 0;
const size = () => { const r = window.devicePixelRatio || 1; cv.width = mid.clientWidth * r; cv.height = mid.clientHeight * r; c.setTransform(r, 0, 0, r, 0, 0); if (p.length) line(p, 1); else example(1); };
function line(a, alpha) {
  c.clearRect(0, 0, mid.clientWidth, mid.clientHeight); if (!a.length) return;
  c.lineCap = 'round'; c.lineWidth = 7;
  const grey = k => { const g = Math.round(BASE + (255 - BASE) * k); return `rgb(${g},${g},${g})`; };
  for (let i = 1; i < a.length; i++) { c.strokeStyle = grey((.3 + .7 * i / a.length) * alpha); c.beginPath(); c.moveTo(...a[i - 1]); c.lineTo(...a[i]); c.stroke(); }
  const e = a.at(-1); c.fillStyle = grey(alpha); c.beginPath(); c.arc(e[0], e[1], 9, 0, 7); c.fill();
}
function shape(q, sweep = 4.78) { const W = mid.clientWidth, H = mid.clientHeight, r = Math.min(W, H) * .27, a = []; for (let i = 0; i <= 60 * q; i++) { const t = -.75 - i / 60 * sweep; a.push([W / 2 + Math.cos(t) * r, H * .44 + Math.sin(t) * r]); } return a; }
function example(q) { line(shape(q), .38); }
function intro(t) { if (draw || p.length) return; ghost ||= t; const q = Math.min(1, (t - ghost) / 1100); example(q); if (q < 1) raf = requestAnimationFrame(intro); }

function read(a) { // C: an open round stroke with the gap on the right. O: a closed one.
  if (a.length < 8) return ''; const xs = a.map(v => v[0]), ys = a.map(v => v[1]), w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys); if (Math.max(w, h) < 36 || w / h < .4 || w / h > 2.1) return '';
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2, n = v => Math.hypot((v[0] - cx) / (w / 2), (v[1] - cy) / (h / 2));
  const rs = a.map(n), m = rs.reduce((s, v) => s + v) / rs.length, dev = Math.sqrt(rs.reduce((s, v) => s + (v - m) ** 2, 0) / rs.length); if (dev > .2 || m < .75) return '';
  let turn = 0; for (let i = 1; i < a.length; i++) { let d = Math.atan2((a[i][1] - cy) / h, (a[i][0] - cx) / w) - Math.atan2((a[i - 1][1] - cy) / h, (a[i - 1][0] - cx) / w); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; turn += d; }
  const T = Math.abs(turn), s = a[0], e = a.at(-1), gap = Math.hypot(s[0] - e[0], s[1] - e[1]) / Math.max(w, h); if (T > 5.4 && gap < .35) return 'O';
  return T > 2.7 && T < 5.7 && s[0] > cx && e[0] > cx ? 'C' : '';
}

/* Where the comet writes the big letter: around the pad, clear of the headline and the screen edge */
function stage() {
  const r = mid.getBoundingClientRect(), t = $('copy').getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  const beside = t.right <= r.left;
  const room = Math.min(innerWidth - x, x - (beside ? t.right : 0), innerHeight - y, y - (beside ? 0 : t.bottom)) - 34;
  return { x, y, r: Math.max(Math.min(r.width, r.height) * .42, Math.min(room, 330)) };
}

const at = e => { const r = mid.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
function begin() { turnNo++; cancelAnimationFrame(raf); clearTimeout(timer); tile.classList.remove('on'); demo.classList.remove('flying'); comet?.cancel(); hint.textContent = ''; }
async function finish() {
  const r = read(p), me = turnNo;
  if (r) {
    if (comet?.ready && !still.matches) { demo.classList.add('flying'); await Promise.race([comet.fly(p, stage()), new Promise(f => setTimeout(f, 3500))]); if (me !== turnNo) return; }
    tile.innerHTML = `<b>${r}</b> Opening ${r == 'C' ? 'your browser' : 'Calculator'}`; tile.classList.add('on'); hint.textContent = '';
  } else hint.textContent = 'Not quite. Start at the top right and draw a C.';
  timer = setTimeout(() => { tile.classList.remove('on'); demo.classList.remove('flying'); p = []; example(1); hint.textContent = r == 'C' ? 'Nice. Now try an O' : 'Draw a C here'; }, r ? 2100 : 1900);
}
mid.addEventListener('pointerdown', e => { begin(); mid.setPointerCapture(e.pointerId); draw = true; p = [at(e)]; line(p, 1); });
mid.addEventListener('pointermove', e => { if (!draw) return; const q = at(e), l = p.at(-1); if (Math.hypot(q[0] - l[0], q[1] - l[1]) > 3) { p.push(q); line(p, 1); } });
const end = () => { if (draw) { draw = false; finish(); } };
mid.addEventListener('pointerup', end); mid.addEventListener('pointercancel', end);

/* Keyboard and anyone who would rather watch: the letter draws itself */
for (const b of document.querySelectorAll('[data-draw]')) b.addEventListener('click', () => {
  begin(); draw = false; const me = turnNo, full = shape(1, b.dataset.draw === 'O' ? 6.1 : 4.78);
  if (still.matches) { p = full; line(p, 1); finish(); return; }
  const t0 = performance.now(), go = t => { const q = Math.max(0, Math.min(1, (t - t0) / 520)); p = full.slice(0, 1 + Math.round(60 * q)); line(p, 1); if (q < 1) raf = requestAnimationFrame(go); else if (me === turnNo) finish(); };
  raf = requestAnimationFrame(go);
});

addEventListener('resize', size); size();
if (!still.matches) { c.clearRect(0, 0, 9999, 9999); raf = requestAnimationFrame(intro); }

/* ---------- the comet: 3D when possible, a still picture when not ---------- */
const picture = () => { comet = null; root.classList.remove('fly'); root.classList.add('still'); };
const webgl = () => { try { const g = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true }); g?.getExtension('WEBGL_lose_context')?.loseContext(); return !!g; } catch { return false; } };
const js = document.currentScript.src;
if (still.matches || !webgl()) picture();
else {
  root.classList.add('fly'); // room for the scroll flight, decided before the first picture is painted
  import(new URL('comet.js', js)).then(m => m.createComet({ canvas: $('space'), spot: $('spot'), pad: $('pad'), text: $('copy'), sections: [...document.querySelectorAll('main>section')], how: $('how'), art: $('art'), phone: $('phone'), land: $('land'), onLost: picture })).then(x => { comet = $('space').comet = x; root.classList.add('live'); }, e => { console.warn('3D comet not available:', e); picture(); });
}
still.addEventListener('change', () => location.reload());
})();
