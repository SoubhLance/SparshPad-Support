/* The comet: a lit 3D rock, its streaks, dust, glow, strokes and the stars behind it.
   Where it flies while you scroll comes from path.js, measured from the page itself. */
import * as THREE from '../media/vendor/three.module.min.js';
import { makePath } from './path.js';

const FOV = 30, TAN = Math.tan(FOV / 2 * Math.PI / 180), CAM_Z = 10;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = t => t * t * (3 - 2 * t);
const HOME_HEADING = V(.92, -.26, .3).normalize(); // where it flies while it rests beside the headline
const LIGHT = V(1, .62, .55).normalize();
const CRUISE = 2.1;

const ADD = { // adds light to the page below, also where the canvas is transparent
  transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor
};

// Text the comet passes behind: everything it draws gets dark around these boxes
const BOXES = 12;
const WORDS = `uniform vec4 uWords[${BOXES}];uniform float uSoft;
  float words(vec2 p){float m=1.;for(int i=0;i<${BOXES};i++){vec2 q=max(abs(p-uWords[i].xy)-uWords[i].zw,0.);m=min(m,smoothstep(0.,uSoft,length(q)));}return m;}
`;

const buildRock = n => new Promise((ok, no) => {
  const w = new Worker(new URL('./rock-worker.js', import.meta.url));
  w.onmessage = e => { ok(e.data); w.terminate(); };
  w.onerror = e => { no(new Error(e.message || 'rock worker failed')); w.terminate(); };
  w.postMessage({ n });
});

export async function createComet({ canvas, spot, pad, text, sections, art, land, onLost }) {
  const small = matchMedia('(max-width:700px),(pointer:coarse)').matches;
  const rockData = buildRock(small ? 84 : 168);
  rockData.catch(() => {});

  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
  renderer.setClearColor(0, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, .1, 400);
  camera.position.z = CAM_Z;

  const boxes = () => Array.from({ length: BOXES }, () => new THREE.Vector4(-1e5, -1e5, 0, 0));
  const uSoft = { value: 40 }, uWords = { value: boxes() }, uWordsHero = { value: boxes() }; // the second one also knows the headline

  /* ---------- rock ---------- */
  const data = await rockData;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(data.position, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(data.normal, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(data.color, 3));
  geo.setIndex(new THREE.BufferAttribute(data.index, 1));
  const stone = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  stone.onBeforeCompile = s => { // fine grain, finer than the mesh: bends the light per pixel
    s.uniforms.uWords = uWords; s.uniforms.uSoft = uSoft;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRock;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRock=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.rgb*=mix(.24,1.,words(gl_FragCoord.xy));').replace('#include <common>', `#include <common>
      ${WORDS}varying vec3 vRock;
      float rh(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
      float rn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
        return mix(mix(mix(rh(i),rh(i+vec3(1,0,0)),f.x),mix(rh(i+vec3(0,1,0)),rh(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(rh(i+vec3(0,0,1)),rh(i+vec3(1,0,1)),f.x),mix(rh(i+vec3(0,1,1)),rh(i+vec3(1,1,1)),f.x),f.y),f.z);}`)
      .replace('#include <normal_pars_fragment>', `#include <normal_pars_fragment>
      uniform mat3 normalMatrix;
      const mat3 RA=mat3(.36,.48,-.8,-.8,.6,0.,.48,.64,.6);
      float grain(vec3 p,vec3 k){p=RA*p;float g=rn(p*17.)*.034*k.x;p=RA*p;g+=rn(p*41.)*.017*k.y;if(k.z>0.)g+=rn(RA*p*93.)*.008*k.z;return g;}`)
      .replace('#include <normal_fragment_maps>', `
      {float px=length(fwidth(vRock));vec3 k=vec3(smoothstep(.06,.02,px),smoothstep(.028,.01,px),smoothstep(.012,.005,px));
       float g=grain(vRock,k);vec2 e=vec2(max(.004,px*.5),0.);
       vec3 d=normalMatrix*(vec3(grain(vRock+e.xyy,k),grain(vRock+e.yxy,k),grain(vRock+e.yyx,k))-g)/e.x;
       normal=normalize(normal-.85*(d-dot(d,normal)*normal));diffuseColor.rgb*=.9+g*3.;}`);
  };
  const rock = new THREE.Mesh(geo, stone);
  rock.castShadow = rock.receiveShadow = true;
  const tilt = new THREE.Group(); // holds the tilted axis
  tilt.rotation.set(.22, 0, -.3);
  tilt.add(rock);
  scene.add(tilt);

  const sun = new THREE.DirectionalLight(0xffffff, 3.5);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -1.5, right: 1.5, top: 1.5, bottom: -1.5, near: 1, far: 9 });
  sun.shadow.normalBias = .012; sun.shadow.bias = -.0006;
  const back = new THREE.DirectionalLight(0xffffff, .16); // the glow lights the dark side a little
  back.position.set(-1, .25, .5);
  scene.add(sun, sun.target, back, new THREE.AmbientLight(0xffffff, .03));

  /* ---------- glow ---------- */
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    ...ADD, uniforms: { uPower: { value: 0 }, uWords, uSoft },
    vertexShader: 'varying vec2 v;void main(){v=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `${WORDS}varying vec2 v;uniform float uPower;
      float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
      void main(){float r=length(v);float f=max(0.,1.-r);
        float g=(f*f*f*.9+pow(f,8.)*.5)*uPower*mix(.3,1.,words(gl_FragCoord.xy));
        gl_FragColor=vec4(vec3(g+(h(gl_FragCoord.xy)-.5)/255.*step(.002,g)),0.);}`
  }));
  glow.renderOrder = -1;
  scene.add(glow);

  /* ---------- stars ---------- */
  const starCount = small ? 420 : 1000, BOX = V(240, 110, 100);
  const starPos = new Float32Array(starCount * 3), starLook = new Float32Array(starCount * 2);
  for (let i = 0; i < starCount; i++) {
    starPos.set([Math.random() * BOX.x, Math.random() * BOX.y, Math.random() * BOX.z], i * 3);
    starLook.set([1 + Math.pow(Math.random(), 5) * 1.7, .12 + Math.pow(Math.random(), 2.5) * .7], i * 2);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('look', new THREE.BufferAttribute(starLook, 2));
  const starMat = new THREE.ShaderMaterial({
    ...ADD, uniforms: { uOff: { value: V() }, uBox: { value: BOX }, uDpr: { value: 1 }, uPad: { value: new THREE.Vector4() }, uIn: { value: 0 } },
    vertexShader: `attribute vec2 look;uniform vec3 uOff,uBox;uniform float uDpr;varying float a;
      void main(){vec3 p=mod(position+uOff,uBox)-uBox*.5;float e=abs(p.z)/(uBox.z*.5);p.z-=100.;
      a=look.y*(1.-smoothstep(.8,1.,e));gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);gl_PointSize=look.x*uDpr*1.25;}`,
    fragmentShader: `varying float a;uniform float uIn;uniform vec4 uPad;void main(){
      if(gl_FragCoord.x>uPad.x&&gl_FragCoord.x<uPad.z&&gl_FragCoord.y>uPad.y&&gl_FragCoord.y<uPad.w)discard; // no stars on the touchpad
      float d=length(gl_PointCoord-.5)*2.;
      gl_FragColor=vec4(vec3(a*uIn*(1.-smoothstep(.45,1.,d))),0.);}`
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false; stars.renderOrder = -2;
  scene.add(stars);

  /* ---------- streaks and dust ---------- */
  const STREAKS = small ? 240 : 780, N = STREAKS + (small ? 200 : 620);
  const ps = Array.from({ length: N }, (_, i) => ({ p: V(), v: V(), s: V(), age: 9, life: 0, dust: i >= STREAKS, a: 0, w: 1 }));
  const quad = new THREE.InstancedBufferGeometry();
  quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
  quad.setIndex([0, 1, 2, 0, 2, 3]);
  const inst = size => { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * size), size); a.setUsage(THREE.DynamicDrawUsage); return a; };
  const aPos = inst(3), aVec = inst(3), aLook = inst(2);
  quad.setAttribute('iPos', aPos); quad.setAttribute('iVec', aVec); quad.setAttribute('iLook', aLook);
  quad.instanceCount = N;
  const uRes = { value: new THREE.Vector2(1, 1) };
  const streaks = new THREE.Mesh(quad, new THREE.ShaderMaterial({
    ...ADD, side: THREE.DoubleSide, uniforms: { uRes, uWords, uSoft },
    vertexShader: `attribute vec3 iPos,iVec;attribute vec2 iLook;uniform vec2 uRes;varying float a,x;
      void main(){vec4 A=projectionMatrix*viewMatrix*vec4(iPos,1.),B=projectionMatrix*viewMatrix*vec4(iPos+iVec,1.);
      if(A.w<.3||B.w<.3||iLook.x<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
      vec2 sa=A.xy/A.w*uRes,sb=B.xy/B.w*uRes,d=sb-sa;float l=length(d);d=l>.01?d/l:vec2(1.,0.);
      if(l<iLook.y)sb=sa+d*iLook.y;
      vec2 s=mix(sa,sb,position.x)+vec2(-d.y,d.x)*position.y*iLook.y*.5;float w=mix(A.w,B.w,position.x),z=mix(A.z/A.w,B.z/B.w,position.x);
      gl_Position=vec4(s/uRes*w,z*w,w);a=iLook.x;x=position.x;}`,
    fragmentShader: WORDS + 'varying float a,x;void main(){gl_FragColor=vec4(vec3(a*(1.-.75*x)*mix(.22,1.,words(gl_FragCoord.xy))),0.);}'
  }));
  streaks.frustumCulled = false; streaks.renderOrder = 2;
  scene.add(streaks);

  /* ---------- letter trail ---------- */
  const TN = 260, tPos = new Float32Array(TN * 6), tDir = new Float32Array(TN * 6), tUv = new Float32Array(TN * 4), tIdx = [];
  for (let i = 0; i < TN; i++) {
    tUv.set([i / (TN - 1), -1, i / (TN - 1), 1], i * 4);
    if (i) { const a = i * 2 - 2; tIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
  trailGeo.setAttribute('dir', new THREE.BufferAttribute(tDir, 3));
  trailGeo.setAttribute('uvx', new THREE.BufferAttribute(tUv, 2));
  trailGeo.setIndex(tIdx);
  const trailMat = new THREE.ShaderMaterial({
    ...ADD, side: THREE.DoubleSide, uniforms: { uRes, uHead: { value: 0 }, uFade: { value: 0 }, uWide: { value: 30 } },
    vertexShader: `attribute vec3 dir;attribute vec2 uvx;uniform vec2 uRes;uniform float uWide;varying vec2 v;
      void main(){vec4 A=projectionMatrix*viewMatrix*vec4(position,1.),B=projectionMatrix*viewMatrix*vec4(position+dir,1.);
      vec2 d=normalize(B.xy/B.w*uRes-A.xy/A.w*uRes);A.xy+=vec2(-d.y,d.x)*uvx.y*uWide/uRes*A.w;gl_Position=A;v=uvx;}`,
    fragmentShader: `varying vec2 v;uniform float uHead,uFade;void main(){if(v.x>uHead)discard;
      float y=abs(v.y),near=exp(-(uHead-v.x)*7.);
      float core=1.-smoothstep(.09,.17,y),halo=pow(1.-y,3.)*.34;
      gl_FragColor=vec4(vec3((core*(.82+.18*near)+halo*(.6+near))*uFade*smoothstep(0.,.03,v.x)*(1.-smoothstep(uHead-.025,uHead,v.x))),0.);}`
  });
  const trail = new THREE.Mesh(trailGeo, trailMat);
  trail.frustumCulled = false; trail.visible = false; trail.renderOrder = 1;
  scene.add(trail);

  /* ---------- the swipe stroke: thick and bright at the comet, thin and faded at its tail ---------- */
  const SWIPE = { ...ADD, blendEquation: THREE.MaxEquation, side: THREE.DoubleSide }; // Max: bends never get brighter where they fold
  const strokeMesh = (n, low) => {
    const g = new THREE.BufferGeometry(), idx = [], uv = new Float32Array(n * 4);
    const at = { pos: new Float32Array(n * 6), dir: new Float32Array(n * 6), wide: new Float32Array(n * 2) };
    for (let i = 0; i < n; i++) { uv.set([i / (n - 1), -1, i / (n - 1), 1], i * 4); if (i) { const a = i * 2 - 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    const attr = (name, arr, size) => { const a = new THREE.BufferAttribute(arr, size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
    const parts = [attr('position', at.pos, 3), attr('dir', at.dir, 3), attr('wide', at.wide, 1)];
    attr('uvx', uv, 2); g.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      ...SWIPE, uniforms: { uRes, uSoft, uWords: uWordsHero, uHead: { value: 1 }, uPow: { value: 0 }, uLow: { value: low }, uCap: { value: .01 } },
      vertexShader: `attribute vec3 dir;attribute vec2 uvx;attribute float wide;uniform vec2 uRes;uniform float uHead;varying vec2 v;varying float t;
        void main(){vec4 A=projectionMatrix*modelViewMatrix*vec4(position,1.),B=projectionMatrix*modelViewMatrix*vec4(position+dir,1.);
        vec2 d=B.xy/B.w*uRes-A.xy/A.w*uRes;d/=max(length(d),1e-5);t=clamp(uvx.x/max(uHead,.001),0.,1.);
        A.xy+=vec2(-d.y,d.x)*uvx.y*wide*mix(.2,1.,pow(t,.85))/uRes*A.w;gl_Position=A;v=uvx;}`,
      fragmentShader: `${WORDS}varying vec2 v;varying float t;uniform float uHead,uPow,uLow,uCap;void main(){if(v.x>uHead)discard;
        float y=abs(v.y),e=fwidth(v.y)*1.2,cap=max(0.,1.-(uHead-v.x)/uCap),core=1.-smoothstep(.36-e,.36+e,length(vec2(y,cap*.36))),halo=pow(1.-y,2.4)*.34*(.4+.6*t)*(1.-cap*cap);
        float a=mix(uLow,1.,pow(t,1.25))*smoothstep(0.,.04,t);
        gl_FragColor=vec4(vec3((core*.93+halo*(1.-core))*a*uPow*mix(.1,1.,words(gl_FragCoord.xy))),0.);}`
    });
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 1; scene.add(mesh);
    return { mesh, u: mat.uniforms, n,
      set(i, x, y, z, dx, dy, dz, w) { for (const o of [0, 3]) { at.pos[i * 6 + o] = x; at.pos[i * 6 + o + 1] = y; at.pos[i * 6 + o + 2] = z; at.dir[i * 6 + o] = dx; at.dir[i * 6 + o + 1] = dy; at.dir[i * 6 + o + 2] = dz; } at.wide[i * 2] = at.wide[i * 2 + 1] = w; },
      done() { for (const p of parts) p.needsUpdate = true; } };
  };
  const swipe = strokeMesh(small ? 90 : 150, 0), big = strokeMesh(180, .3);

  /* ---------- places: page pixels to space ---------- */
  let W = 1, H = 1, dpr = 1, quality = 1;
  const toWorld = (x, y, dist, out = V()) => {
    const k = 2 * TAN * dist / H;
    return out.set((x - W / 2) * k, (H / 2 - y) * k, CAM_Z - dist);
  };
  const distFor = rpx => H / (2 * TAN * rpx); // how far away the rock has to be to look this big
  const pxPer = z => H / (2 * TAN * (CAM_Z - z)); // screen pixels per unit at this depth
  let path = null, words = [];
  const scroll = { to: 0, mid: 0, now: 0 }; // the page, and two soft steps behind it
  const home = V(), homeRaw = () => { const p = path.at(scroll.now); return toWorld(p.x, p.y, distFor(p.r), home); };

  function measure() { // reads the page layout once, not on every frame
    path = makePath({ W, H, small, spot, sections, art, land });
    const box = el => { const r = el.getBoundingClientRect(); return [r.left, r.top + scrollY, r.right, r.bottom + scrollY]; };
    const ink = el => { const g = document.createRange(); g.selectNodeContents(el); return box(g); }; // as wide as the letters, not the column
    words = [box(text), ...Array.from(document.querySelectorAll('h2,.intro,.words>p,dl>div,.faq,.last .btn,footer .words'), el => ink(el))];
    const c = path.letter, D = distFor(c.r), k = 2 * TAN * D / H, p = V(), q = V();
    for (let i = 0; i < big.n; i++) {
      const u = i / (big.n - 1); toWorld(...c.points(u), D, p); toWorld(...c.points(u + .004), D, q).sub(p);
      big.set(i, p.x, p.y, p.z, q.x, q.y, q.z, clamp(c.r * .95, 15, 46) * dpr);
    }
    big.done(); big.k = k; big.len = 4.78 * c.rad; big.w = clamp(c.r * .95, 15, 46);
  }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight, old = path && homeRaw().clone();
    const pr = Math.min(devicePixelRatio || 1, small ? 1.75 : 2) * quality;
    if (w !== W || h !== H || pr !== dpr) {
      W = w; H = h; dpr = pr;
      renderer.setPixelRatio(dpr);
      renderer.setSize(W, H, false);
      camera.aspect = W / H; camera.updateProjectionMatrix();
      uRes.value.set(W * dpr / 2, H * dpr / 2); // half size, because clip space runs from -1 to 1
      starMat.uniforms.uDpr.value = dpr;
      trailMat.uniforms.uWide.value = clamp(W * .026, 20, 34) * dpr;
      uSoft.value = (small ? 34 : 100) * dpr;
    }
    measure();
    if (old) slip.add(old.sub(homeRaw())); // the page changed (a question opened): glide to the new place
  }

  /* ---------- flight ---------- */
  const pos = V(), prev = V(), vel = V(), heading = HOME_HEADING.clone(), starOff = V();
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 }, slip = V(), chaseV = V();
  let legs = [], leg = null, chase = false, roll = .13, calm = 0, shade = 1, spin = -.45, time = 0, trailFade = 0, trailOn = false;

  const start = l => { l.t = 0; l.home0 = homeRaw().clone(); leg = l; };
  const next = () => { const done = leg; leg = null; if (legs.length) start(legs.shift()); done.end?.(); };
  const homeLeg = (from, tangent, dur, power = 3) => {
    const h = homeRaw().clone(), d = from.distanceTo(h);
    const curve = new THREE.CubicBezierCurve3(from.clone(), from.clone().addScaledVector(tangent, d * .3), h.clone().addScaledVector(HOME_HEADING, -d * .3), h);
    return { curve, dur, ease: t => 1 - Math.pow(1 - t, power), toHome: true };
  };
  function enter() {
    const curve = new THREE.CatmullRomCurve3([
      toWorld(W * .46, H * .92, 175), toWorld(W * .14, H * .62, 92), toWorld(W * .2, H * .19, 42),
      toWorld(W * .5, H * .12, 17), homeRaw().clone()
    ], false, 'centripetal');
    curve.arcLengthDivisions = 400;
    pos.copy(curve.getPoint(0)); prev.copy(pos);
    start({ curve, dur: 3.3, ease: t => 1 - Math.pow(1 - t, 3.2), toHome: true });
  }

  function cancel() { // the visitor started a new drawing: go home from wherever it is
    if (!leg || !legs.length && leg.toHome) return;
    legs = []; trailOn = false;
    start(homeLeg(pos, heading, 1.1));
  }

  /* points: the visitor's own stroke. box: { x, y, r } on screen, where the big letter goes */
  function fly(points, box) {
    return new Promise(done => {
      const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const k = 2 * box.r / Math.max(x1 - x0, y1 - y0), dist = distFor(clamp(box.r * .24, 26, 62));
      // even steps along the stroke, then a light smoothing that keeps its shape
      const len = [0]; for (let i = 1; i < points.length; i++) len.push(len[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]));
      let q = [], j = 1; const M = 72;
      for (let i = 0; i < M; i++) {
        const d = len.at(-1) * i / (M - 1); while (j < len.length - 1 && len[j] < d) j++;
        const f = (d - len[j - 1]) / (len[j] - len[j - 1] || 1);
        q.push([xs[j - 1] + (xs[j] - xs[j - 1]) * f, ys[j - 1] + (ys[j] - ys[j - 1]) * f]);
      }
      for (let n = 0; n < 5; n++) q = q.map((p, i) => i && i < M - 1 ? [(q[i - 1][0] + 2 * p[0] + q[i + 1][0]) / 4, (q[i - 1][1] + 2 * p[1] + q[i + 1][1]) / 4] : p);
      const path = new THREE.CatmullRomCurve3(q.map(p => toWorld(box.x + (p[0] - (x0 + x1) / 2) * k, box.y + (p[1] - (y0 + y1) / 2) * k, dist)));
      path.arcLengthDivisions = 400;
      for (let i = 0; i < TN; i++) {
        const u = i / (TN - 1), p = path.getPointAt(u), d = path.getTangentAt(u).multiplyScalar(.01);
        for (const o of [0, 3]) { tPos.set([p.x, p.y, p.z], i * 6 + o); tDir.set([d.x, d.y, d.z], i * 6 + o); }
      }
      trailGeo.attributes.position.needsUpdate = trailGeo.attributes.dir.needsUpdate = true;

      const a = path.getPointAt(0), ta = path.getTangentAt(0), b = path.getPointAt(1), tb = path.getTangentAt(1), d = pos.distanceTo(a);
      const stroke = {
        curve: path, dur: 1.15, ease: t => t, step: u => { trailMat.uniforms.uHead.value = u; },
        end: () => { trailMat.uniforms.uHead.value = 1; trailOn = false; done(); }
      };
      legs = [stroke];
      start({
        curve: new THREE.CubicBezierCurve3(pos.clone(), pos.clone().addScaledVector(heading, d * .25), a.clone().addScaledVector(ta, -d * .45), a),
        dur: .55, ease: t => t * t * (1.6 - .6 * t),
        end: () => { trailMat.uniforms.uHead.value = 0; trailFade = 1; trailOn = true; }
      });
      legs.push(homeLeg(b, tb, 1.9));
    });
  }

  /* ---------- one frame ---------- */
  const tmp = V(), tmp2 = V(), wind = V(), side = V();
  function particles(dt, speed) {
    wind.copy(heading).multiplyScalar(-CRUISE);
    for (let i = 0; i < N; i++) {
      const q = ps[i];
      q.age += dt;
      if (q.age >= q.life) { // born again on the rock, somewhere along the way it flew in this frame
        q.life = (q.dust ? 2.2 : 1.1) + Math.random() * (q.dust ? 3.2 : 2.3);
        q.age = speed < 4 && q.a === 0 ? Math.random() * q.life : 0;
        side.randomDirection();
        const back = side.dot(heading); if (back > .25) side.addScaledVector(heading, -1.3 * back).normalize();
        q.p.copy(prev).lerp(pos, Math.random()).addScaledVector(side, .55 + Math.random() * .45);
        q.v.copy(wind).multiplyScalar(q.dust ? .25 + Math.random() * .5 : .55 + Math.random() * .9).addScaledVector(side, (q.dust ? .2 : .38) * (.3 + Math.random()));
        q.v.addScaledVector(vel, .05);
        q.s.copy(vel).multiplyScalar(-(.02 + Math.random() * .05)).clampLength(0, 5.5);
        q.a = q.dust ? .18 + Math.random() * .4 : .25 + Math.pow(Math.random(), 1.6) * .75;
        q.w = q.dust ? 1 + Math.random() * .7 : .9 + Math.random() * .9;
        if (q.age) q.p.addScaledVector(q.v, q.age);
      }
      q.p.addScaledVector(q.v, dt);
      const u = q.age / q.life, cool = Math.exp(-q.age * 2.6), len = q.dust ? .012 : .062;
      aPos.setXYZ(i, q.p.x, q.p.y, q.p.z);
      const ss = q.dust ? cool * .12 : cool;
      aVec.setXYZ(i, q.s.x * ss + q.v.x * len, q.s.y * ss + q.v.y * len, q.s.z * ss + q.v.z * len);
      aLook.setXY(i, q.a * Math.min(1, q.age * 9) * (1 - u) * (1 - u * .4), q.w * dpr);
    }
    aPos.needsUpdate = aVec.needsUpdate = aLook.needsUpdate = true;
  }

  /* ---------- the swipe stroke follows the way the comet really flew ---------- */
  const LIFE = small ? .36 : .58, hist = [];
  const line = [0, 1, 2].map(() => new Float32Array(swipe.n)), sums = new Float64Array(swipe.n + 1);
  let power = 0;
  const bend = (a, b, c, d, t, k) => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
  function drawSwipe(dt, on, pxSpeed) {
    if (!on) hist.length = 0;
    else {
      const l = hist.at(-1), k = pxPer(pos.z);
      if (!l || Math.hypot(pos.x - l.x, pos.y - l.y) * k > 2.5) hist.push({ x: pos.x, y: pos.y, z: pos.z, t: time });
      while (hist.length && time - hist[0].t > LIFE) hist.shift();
    }
    power += ((on ? clamp(.42 + pxSpeed / 2200, 0, 1) : 0) - power) * (1 - Math.exp(-dt * (pxSpeed > 200 ? 14 : 4)));
    const pts = [...hist, { x: pos.x, y: pos.y, z: pos.z }], n = pts.length, len = [0];
    const X = p => p.x * pxPer(p.z), Y = p => p.y * pxPer(p.z);
    for (let i = n - 1; i > 0; i--) len.push(len.at(-1) + Math.hypot(X(pts[i]) - X(pts[i - 1]), Y(pts[i]) - Y(pts[i - 1])));
    // the oldest piece shrinks away bit by bit, so the tail never jumps
    let total = len.at(-1);
    if (n > 2 && time - pts[0].t > LIFE * .6) total -= (total - len[n - 2]) * clamp((time - pts[0].t) / LIFE, 0, 1);
    total = Math.min(total, W * (small ? .8 : .95));
    const show = smooth(clamp((total - 14) / 110, 0, 1)) * power;
    swipe.mesh.visible = on && n > 2 && show > .01;
    if (!swipe.mesh.visible) return 0;
    const M = swipe.n, gap = total / (M - 1);
    for (let i = M - 1, j = 1; i >= 0; i--) { // from the comet back to the tail, in even steps
      const d = gap * (M - 1 - i); while (j < n - 1 && len[j] < d) j++;
      const f = clamp((d - len[j - 1]) / (len[j] - len[j - 1] || 1), 0, 1), b = pts[n - j], c = pts[n - 1 - j], a = pts[n - j + 1] || b, e = pts[n - 2 - j] || c;
      line[0][i] = bend(a, b, c, e, f, 'x'); line[1][i] = bend(a, b, c, e, f, 'y'); line[2][i] = bend(a, b, c, e, f, 'z');
    }
    const reach = Math.min(M >> 2, Math.round((small ? 16 : 42) / gap)); // round every turn, like a finger does
    if (reach > 0) for (let pass = 0; pass < 2; pass++) for (const l of line) {
      sums[0] = 0; for (let i = 0; i < M; i++) sums[i + 1] = sums[i] + l[i];
      for (let i = 0; i < M; i++) { const h = Math.min(reach, i, M - 1 - i); l[i] = (sums[i + h + 1] - sums[i - h]) / (2 * h + 1); }
    }
    const [lx, ly, lz] = line;
    for (let i = 0; i < M; i++) {
      const p = Math.max(0, i - 1), q = Math.min(M - 1, i + 1);
      swipe.set(i, lx[i], ly[i], lz[i], lx[q] - lx[p], ly[q] - ly[p], lz[q] - lz[p], clamp(pxPer(lz[i]) * .8, small ? 11 : 14, small ? 30 : 84) * dpr);
    }
    swipe.done();
    swipe.u.uPow.value = show;
    return show;
  }

  function wordsInView() {
    const y = scrollY; let n = 0;
    for (const u of uWordsHero.value) u.x = -1e5;
    for (const u of uWords.value) u.x = -1e5;
    words.forEach((b, i) => {
      if (b[3] - y < -60 || b[1] - y > H + 60 || n >= BOXES) return;
      const put = v => v.set((b[0] + b[2]) / 2, H - (b[1] + b[3]) / 2 + y, (b[2] - b[0]) / 2, (b[3] - b[1]) / 2).multiplyScalar(dpr);
      put(uWordsHero.value[n]); if (i) put(uWords.value[n]); n++;
    });
  }

  function step(dt) {
    time += dt;
    const before = scroll.now;
    scroll.to = clamp(scrollY, 0, path.max);
    if (!leg && Math.abs(scroll.to - scroll.now) > H * 1.15 && !chase) { chase = true; chaseV.copy(vel); } // a big jump (End, Home, scrollbar): fly straight there
    if (chase) scroll.now = scroll.mid = scroll.to;
    else { const k = 1 - Math.exp(-dt * 13); scroll.mid += (scroll.to - scroll.mid) * k; scroll.now += (scroll.mid - scroll.now) * k; }
    homeRaw(); wordsInView();
    const r = pad.getBoundingClientRect();
    starMat.uniforms.uPad.value.set(r.left, H - r.bottom, r.right, H - r.top).multiplyScalar(dpr);
    prev.copy(pos);
    slip.multiplyScalar(Math.exp(-dt * 4));
    if (leg) {
      chase = false; slip.set(0, 0, 0);
      leg.t = Math.min(1, leg.t + dt / leg.dur);
      const u = clamp(leg.ease(leg.t), 0, 1);
      leg.curve.getPointAt(u, pos);
      if (leg.toHome) { pos.addScaledVector(tmp.copy(home).sub(leg.home0), u); calm = smooth(clamp((leg.t - .7) / .3, 0, 1)); } else calm *= Math.exp(-dt * 6);
      leg.step?.(u);
    } else if (chase) { // spring without bounce: starts with the speed it already had
      const w = 2 / .34, x = w * dt, e = 1 / (1 + x + .48 * x * x + .235 * x * x * x);
      tmp.copy(pos).sub(home); tmp2.copy(tmp).multiplyScalar(w).add(chaseV).multiplyScalar(dt);
      chaseV.addScaledVector(tmp2, -w).multiplyScalar(e);
      pos.copy(home).add(tmp.add(tmp2).multiplyScalar(e));
      if (tmp.length() * pxPer(pos.z) < 6) { chase = false; slip.copy(pos).sub(home); }
    } else { pos.copy(home).add(slip); calm += (1 - calm) * Math.min(1, dt * 2); }
    // keeps drifting a little
    if (!chase) { pos.x += Math.sin(time * .53) * .05 * calm; pos.y += Math.sin(time * .71 + 1) * .045 * calm; pos.z += Math.sin(time * .37) * .1 * calm; }
    if (leg && leg.t >= 1) next();

    mouse.x += (mouse.tx - mouse.x) * Math.min(1, dt * 3); mouse.y += (mouse.ty - mouse.y) * Math.min(1, dt * 3);
    camera.position.set(mouse.x * .22 * calm, -mouse.y * .16 * calm, CAM_Z);

    if (dt > 0) vel.copy(pos).sub(prev).divideScalar(dt);
    const speed = vel.length(), pxSpeed = speed * pxPer(pos.z), swiping = !leg;
    const fast = clamp(((swiping ? pxSpeed / 170 : speed) - .6) / 5, 0, 1); // on the scroll path, speed counts as it looks on screen
    if (pos.x * pxPer(pos.z) < -W * .1 && scroll.now > H * .3) tmp.set(-HOME_HEADING.x, HOME_HEADING.y, HOME_HEADING.z); else tmp.copy(HOME_HEADING);
    tmp.multiplyScalar(1 - fast); if (speed > .01) tmp.addScaledVector(tmp2.copy(vel).divideScalar(speed), fast);
    heading.lerp(tmp.normalize(), 1 - Math.exp(-dt * (4 + fast * 16))).normalize();

    const back = scroll.now < before - .01 ? -1 : 1; // scrolling up rolls it backwards
    roll += ((swiping ? .13 + back * Math.min(6.5, pxSpeed / 240) : .13 + Math.min(1.6, speed * .05)) - roll) * (swiping ? 1 - Math.exp(-dt * 7) : 1);
    spin += dt * roll;
    rock.rotation.y = spin;
    tilt.position.copy(pos);
    tilt.rotation.x = .22 + mouse.y * .12; tilt.rotation.z = -.3 - mouse.x * .1;
    sun.target.position.copy(pos); sun.position.copy(pos).addScaledVector(LIGHT, 5);

    // behind the words the comet goes dark, so they stay easy to read
    const t = text.getBoundingClientRect(), k = H / (2 * TAN * (CAM_Z - pos.z)), sx = W / 2 + pos.x * k, sy = H / 2 - pos.y * k;
    const away = Math.hypot(Math.max(t.left - sx, 0, sx - t.right), Math.max(t.top - sy, 0, sy - t.bottom)) / (k * 1.3);
    shade += (Math.max(.2, calm * (1 - smooth(clamp(scroll.now / (H * .12), 0, 1))), smooth(clamp(away - .2, 0, 1))) - shade) * (1 - Math.exp(-dt * 14));
    sun.intensity = 3.5 * shade;

    // the large C at "choose your apps": scroll position draws it, and it stays with the picture
    const c = path.letter, u = (scroll.now - c.from) / (c.to - c.from), cy = (c.y - scroll.now) / H;
    const inC = swiping && !chase && u > 0 && u < 1;
    big.mesh.visible = swiping && u > .004 && cy > -.3;
    if (big.mesh.visible) {
      big.u.uHead.value = clamp(u, 0, 1); big.u.uCap.value = big.w * .36 / big.len; big.mesh.position.y = scroll.now * big.k;
      big.u.uPow.value = smooth(clamp((cy + .28) / .3, 0, 1)) * (1 - .25 * smooth(clamp(u - 1, 0, 1)));
    }
    const drawn = drawSwipe(dt, swiping && !inC && time > 3, pxSpeed);

    glow.position.copy(pos).addScaledVector(heading, -.9); glow.position.z -= 1.2;
    glow.scale.setScalar(4.2 + fast * 1.2);
    glow.material.uniforms.uPower.value = (.2 + fast * .22 + drawn * .16) * shade;

    starOff.addScaledVector(heading, -dt * (1.1 + Math.min(26, swiping ? pxSpeed * .012 : speed * .5)));
    starOff.set(starOff.x % BOX.x, starOff.y % BOX.y, starOff.z % BOX.z); // small numbers stay exact
    tmp.copy(starOff).add(BOX); starMat.uniforms.uOff.value.copy(tmp);
    starMat.uniforms.uIn.value = Math.min(1, time * .9);

    if (!trailOn && trailFade > 0) trailFade = Math.max(0, trailFade - dt / 1.9);
    trail.visible = trailFade > 0 && (trailOn || trailMat.uniforms.uHead.value > 0);
    trailMat.uniforms.uFade.value = smooth(trailFade);

    particles(dt, swiping ? pxSpeed / 170 : speed);
    renderer.render(scene, camera);
  }

  /* ---------- loop: stops in a hidden tab, and when nothing moves any more ---------- */
  const REST = 45000; // no scrolling, mouse, touch or key for this long: the comet comes to rest and drawing stops
  let raf = 0, last = 0, lost = false, frames = 0, spent = 0, touched = performance.now(), pace = 1;
  function tick(now) {
    raf = requestAnimationFrame(tick);
    const ms = now - last, dt = Math.min(.05, ms / 1000); last = now;
    pace = now - touched < REST || leg || chase ? 1 : pace - dt / 2.5;
    if (pace <= 0) { cancelAnimationFrame(raf); raf = 0; return; }
    step(dt * pace);
    if (ms < 100) { frames++; spent += ms; }
    if (frames === 60) { // too slow for this computer: draw fewer pixels
      const avg = spent / frames; frames = spent = 0;
      if (avg > 21 && quality > .5) { quality *= .8; resize(); }
    }
  }
  function run() {
    const go = !document.hidden && !lost;
    if (go && !raf) { last = performance.now(); frames = spent = 0; pace = 1; raf = requestAnimationFrame(tick); }
    if (!go && raf) { cancelAnimationFrame(raf); raf = 0; }
  }
  const wake = () => { touched = performance.now(); if (!raf) run(); };
  document.addEventListener('visibilitychange', wake);
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { mouse.tx = e.clientX / W * 2 - 1; mouse.ty = e.clientY / H * 2 - 1; } }, { passive: true });
  for (const e of ['scroll', 'pointermove', 'pointerdown', 'keydown', 'touchstart', 'resize']) addEventListener(e, wake, { passive: true });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; run(); onLost?.(); });

  resize(); slip.set(0, 0, 0);
  scroll.now = scroll.mid = clamp(scrollY, 0, path.max); // after a reload it starts where the page is
  addEventListener('resize', resize);
  new ResizeObserver(resize).observe(document.body);
  await renderer.compileAsync(scene, camera);
  enter();
  run();
  return { fly: (...a) => { wake(); return fly(...a); }, cancel, get running() { return !!raf; }, get quality() { return quality; }, get ready() { return !lost && scrollY < H * .8; }, get count() { return N; } };
}
