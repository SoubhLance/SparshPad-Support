/* The comet: a lit 3D rock, its streaks, dust, glow, strokes and the stars behind it.
   Where it flies while you scroll comes from path.js, measured from the page itself. */
import * as THREE from '../media/vendor/three.module.min.js';
import { makePath } from './path.js';
import { makeTeach } from './teach.js';
import { makeStory } from './story.js';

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

// Streaks and strokes get dark near text. This is worked out per streak and along each stroke,
// never per pixel, so no box can show up in the picture.
const BOXES = 12;
const WORDS = `uniform vec4 uWords[${BOXES}];uniform float uSoft;
  float words(vec4 c){vec2 p=(c.xy/max(c.w,.01)+1.)*uRes;float m=1.;for(int i=0;i<${BOXES};i++){vec2 q=max(abs(p-uWords[i].xy)-uWords[i].zw,0.);m=min(m,smoothstep(0.,uSoft,length(q)));}return m;}
`;

const buildRock = n => new Promise((ok, no) => {
  const w = new Worker(new URL('./rock-worker.js', import.meta.url));
  w.onmessage = e => { ok(e.data); w.terminate(); };
  w.onerror = e => { no(new Error(e.message || 'rock worker failed')); w.terminate(); };
  w.postMessage({ n });
});

export async function createComet({ canvas, spot, pad, text, sections, how, art, phone, land, onLost }) {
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

  const bench = how.querySelector('.pad');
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
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRock;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRock=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vRock;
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
    ...ADD, uniforms: { uPower: { value: 0 } },
    vertexShader: 'varying vec2 v;void main(){v=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 v;uniform float uPower;
      float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
      void main(){float r=length(v);float f=max(0.,1.-r);
        float g=(f*f*f*.9+pow(f,8.)*.5)*uPower;
        gl_FragColor=vec4(vec3(g+(h(gl_FragCoord.xy)-.5)/255.*step(.002,g)),0.);}`
  }));
  glow.renderOrder = -1;
  scene.add(glow);

  /* ---------- the round bright head of the stroke: a soft white disc right behind the rock ---------- */
  const head = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    ...ADD, uniforms: { uPower: { value: 0 } },
    vertexShader: 'varying vec2 v;void main(){v=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 v;uniform float uPower;void main(){float r=length(v),f=max(0.,1.-r);
      gl_FragColor=vec4(vec3((exp(-pow(r/.47,5.))*.8+f*f*.34)*uPower),0.);}`
  }));
  head.renderOrder = -1; head.visible = false;
  scene.add(head);

  /* ---------- the one soft ring of light at the landing ---------- */
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    ...ADD, uniforms: { uT: { value: 0 } },
    vertexShader: 'varying vec2 v;void main(){v=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 v;uniform float uT;void main(){float r=length(v),e=1.-pow(1.-uT,2.6),d=(r-e*.86)/(.016+.034*e);
      gl_FragColor=vec4(vec3((exp(-d*d)*.5+exp(-d*d*.12)*.1)*pow(1.-uT,1.5)*(1.-smoothstep(.9,1.,r))),0.);}`
  }));
  ring.renderOrder = -1; ring.visible = false;
  scene.add(ring);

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
    ...ADD, uniforms: { uOff: { value: V() }, uBox: { value: BOX }, uDpr: { value: 1 }, uPad: { value: new THREE.Vector4() }, uPad2: { value: new THREE.Vector4() }, uIn: { value: 0 } },
    vertexShader: `attribute vec2 look;uniform vec3 uOff,uBox;uniform float uDpr;varying float a;
      void main(){vec3 p=mod(position+uOff,uBox)-uBox*.5;float e=abs(p.z)/(uBox.z*.5);p.z-=100.;
      a=look.y*(1.-smoothstep(.8,1.,e));gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);gl_PointSize=look.x*uDpr*1.25;}`,
    fragmentShader: `varying float a;uniform float uIn;uniform vec4 uPad,uPad2;void main(){
      if(gl_FragCoord.x>uPad.x&&gl_FragCoord.x<uPad.z&&gl_FragCoord.y>uPad.y&&gl_FragCoord.y<uPad.w||gl_FragCoord.x>uPad2.x&&gl_FragCoord.x<uPad2.z&&gl_FragCoord.y>uPad2.y&&gl_FragCoord.y<uPad2.w)discard; // no stars on the touchpad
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
    vertexShader: `attribute vec3 iPos,iVec;attribute vec2 iLook;uniform vec2 uRes;varying float a,x;${WORDS}
      void main(){vec4 A=projectionMatrix*viewMatrix*vec4(iPos,1.),B=projectionMatrix*viewMatrix*vec4(iPos+iVec,1.);
      if(A.w<.3||B.w<.3||iLook.x<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
      vec2 sa=A.xy/A.w*uRes,sb=B.xy/B.w*uRes,d=sb-sa;float l=length(d);d=l>.01?d/l:vec2(1.,0.);
      if(l<iLook.y)sb=sa+d*iLook.y;
      vec2 s=mix(sa,sb,position.x)+vec2(-d.y,d.x)*position.y*iLook.y*.5;float w=mix(A.w,B.w,position.x),z=mix(A.z/A.w,B.z/B.w,position.x);
      gl_Position=vec4(s/uRes*w,z*w,w);a=iLook.x*mix(.16,1.,words(A));x=position.x;}`,
    fragmentShader: 'varying float a,x;void main(){gl_FragColor=vec4(vec3(a*(1.-.75*x)),0.);}'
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
      vertexShader: `attribute vec3 dir;attribute vec2 uvx;attribute float wide;uniform vec2 uRes;uniform float uHead,uLow;varying vec2 v;varying float t,dim,hw;${WORDS}
        void main(){vec4 A=projectionMatrix*modelViewMatrix*vec4(position,1.),B=projectionMatrix*modelViewMatrix*vec4(position+dir,1.);
        vec2 d=B.xy/B.w*uRes-A.xy/A.w*uRes;d/=max(length(d),1e-5);t=clamp(uvx.x/max(uHead,.001),0.,1.);dim=mix(.07,1.,words(A));
        hw=wide*mix(max(.3,uLow),1.,pow(t,.8));A.xy+=vec2(-d.y,d.x)*uvx.y*hw/uRes*A.w;vec4 D=projectionMatrix*(modelViewMatrix*vec4(position,1.)-vec4(0.,0.,3.,0.));A.z=D.z/D.w*A.w;gl_Position=A;v=vec2(uvx.x,uvx.y*hw);}`,
      fragmentShader: `varying vec2 v;varying float t,dim,hw;uniform float uHead,uPow,uLow,uCap;void main(){if(v.x>uHead)discard;
        float cap=max(0.,1.-(uHead-v.x)/uCap),y=min(1.,length(vec2(v.y/hw,cap))),f=1.-y;
        float thin=mix(uLow>.5?.16:.09,.2,pow(t,.7)),core=exp(-pow(y/thin,2.6)),halo=f*f*f*.38*(.25+.75*t)+f*f*.05;
        float a=mix(uLow,1.,pow(t,1.15))*smoothstep(0.,uLow>0.?.06:.5,t);
        gl_FragColor=vec4(vec3(min(1.,core+halo)*a*uPow*dim),0.);}`
    });
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 1; scene.add(mesh);
    return { mesh, u: mat.uniforms, n,
      set(i, x, y, z, dx, dy, dz, w) { for (const o of [0, 3]) { at.pos[i * 6 + o] = x; at.pos[i * 6 + o + 1] = y; at.pos[i * 6 + o + 2] = z; at.dir[i * 6 + o] = dx; at.dir[i * 6 + o + 1] = dy; at.dir[i * 6 + o + 2] = dz; } at.wide[i * 2] = at.wide[i * 2 + 1] = w; },
      done() { for (const p of parts) p.needsUpdate = true; } };
  };
  const reveal = (m, u) => { m.u.uHead.value = u * (1 - m.end) + m.end; };
  const swipe = strokeMesh(small ? 90 : 150, 0), big = strokeMesh(180, .34), note = strokeMesh(110, .3), effs = [strokeMesh(150, .6), strokeMesh(50, .85)]; // note: the C on the large pad, effs: the two strokes of the F
  const strokeWide = r => clamp(r * .62, small ? 15 : 19, small ? 24 : 44); // half width with its glow; the white line is about a fifth of it

  /* ---------- places: page pixels to space ---------- */
  let W = 1, H = 1, dpr = 1, quality = 1;
  const toWorld = (x, y, dist, out = V()) => {
    const k = 2 * TAN * dist / H;
    return out.set((x - W / 2) * k, (H / 2 - y) * k, CAM_Z - dist);
  };
  const distFor = rpx => H / (2 * TAN * rpx); // how far away the rock has to be to look this big
  const pxPer = z => H / (2 * TAN * (CAM_Z - z)); // screen pixels per unit at this depth
  let path = null, teach = null, tale = null, words = [], ranges = [];
  const scroll = { to: 0, mid: 0, now: 0 }; // the page, and two soft steps behind it
  const spotNow = { x: 0, y: 0, r: 0, hold: 0 };
  const home = V(), homeRaw = () => { // where the comet belongs; while it draws, exactly the end of the line
    const s = scroll.now, c = path.letter, p = Object.assign(spotNow, path.at(s));
    if (teach && s >= teach.from && s <= teach.to) Object.assign(p, teach.finger(s));
    else if (s >= tale.from && s <= tale.to) Object.assign(p, tale.at(s));
    else if (s >= c.from && s <= c.to) { const q = c.points((s - c.from) / (c.to - c.from)); p.x = q[0]; p.y = q[1] - s; p.r = c.r; p.hold = 1; }
    let shift = (s - scroll.to) * p.hold;
    if (teach) { // on the large pad it moves with the pad, also when the pad is just starting to stick
      const w = clamp(Math.min(s - teach.from, teach.to - s) / 80 + 1, 0, 1);
      if (w) shift += (teach.padTop(scroll.to) - teach.padTop(s) - shift) * w;
    }
    return toWorld(p.x, p.y + shift, distFor(p.r), home);
  };
  // after a long jump the comet first flies to where a line starts, and then draws it
  const entry = (s, down) => { const g = ranges.find(g => s > g[0] && s < g[1]); return g ? g[down ? 0 : 1] : s; };

  function measure() { // reads the page layout once, not on every frame
    teach = makeTeach({ H, root: how });
    tale = makeStory({ H, phone, small });
    path = makePath({ W, H, small, spot, sections, art, land, teach, tale });
    ranges = [...(teach?.ranges || []), [path.letter.from, path.letter.to], [tale.from, tale.to]];
    const box = el => { const r = el.getBoundingClientRect(); return [r.left, r.top + scrollY, r.right, r.bottom + scrollY]; };
    const ink = el => { const g = document.createRange(); g.selectNodeContents(el); return box(g); }; // as wide as the letters, not the column
    words = [box(text), ...Array.from(document.querySelectorAll('h2,.intro,.words p:not(.intro),.areas>div,.faq,.last .btn,footer .words'), el => Object.assign(ink(el), { el }))];
    const draw = (mesh, points, r, len, wide = 1) => { // a whole letter, laid out once and then uncovered by the scroll position
      const D = distFor(r), p = V(), q = V(), w = strokeWide(r) * wide, more = 1 + w / len; // a little longer than the letter: room for the round end
      for (let i = 0; i < mesh.n; i++) {
        const u = i / (mesh.n - 1) * more; toWorld(...points(u), D, p); toWorld(...points(u + .004), D, q).sub(p);
        mesh.set(i, p.x, p.y, p.z, q.x, q.y, q.z, w * dpr);
      }
      mesh.done(); mesh.k = 2 * TAN * D / H; mesh.u.uCap.value = mesh.end = 1 - 1 / more;
    };
    draw(big, path.letter.points, path.letter.r, path.letter.len);
    draw(effs[0], tale.first, tale.tip, tale.len[0], 1.35); draw(effs[1], tale.second, tale.tip, tale.len[1], 1.35);
    if (teach) { const [a, b] = [teach.points(0), teach.points(.5)]; draw(note, teach.points, teach.tip, 4.78 * Math.hypot(a[0] - b[0], a[1] - b[1]) / 2); }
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
      uSoft.value = (small ? 46 : 130) * dpr;
    }
    measure();
    if (old) slip.add(old.sub(homeRaw())); // the page changed (a question opened): glide to the new place
  }

  /* ---------- flight ---------- */
  const pos = V(), prev = V(), vel = V(), heading = HOME_HEADING.clone(), starOff = V();
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 }, slip = V(), chaseV = V();
  let legs = [], leg = null, chase = false, roll = .13, calm = 0, steady = 0, down = true, shade = 1, spin = -.45, time = 0, trailFade = 0, trailOn = false;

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
  const way = []; // where the comet was in the last moments: a streak never reaches past it
  let straight = 1; // 1: flying straight, near 0: in a sharp turn
  function remember() {
    way.unshift({ x: pos.x, y: pos.y, z: pos.z, t: time });
    while (way.length > 2 && time - way.at(-1).t > .16) way.pop();
    let sum = 0; for (let i = 1; i < way.length; i++) sum += Math.hypot(way[i].x - way[i - 1].x, way[i].y - way[i - 1].y);
    const a = way.at(-1), now = sum > .02 ? Math.pow(Math.hypot(pos.x - a.x, pos.y - a.y) / sum, 10) : 1;
    straight = Math.min(now, straight + (1 - straight) * .06);
  }
  const ago = (t, out) => { const i = way.findIndex(p => time - p.t >= t), p = way[i < 0 ? way.length - 1 : i]; return out.set(p.x, p.y, p.z); };
  function particles(dt, speed) {
    wind.copy(heading).multiplyScalar(-CRUISE); remember();
    const longest = .5 + 3.3 * straight;
    const thin = clamp(pxPer(pos.z) / 46, .34, 1); // a fingertip carries less light than a comet
    for (let i = 0; i < N; i++) {
      const q = ps[i];
      q.age += dt;
      if (q.age >= q.life) { // born again on the rock, somewhere along the way it flew in this frame
        q.burst = false; q.life = (q.dust ? 2.2 : 1.1) + Math.random() * (q.dust ? 3.2 : 2.3);
        q.age = speed < 4 && q.a === 0 ? Math.random() * q.life : 0;
        side.randomDirection();
        const back = side.dot(heading); if (back > .25) side.addScaledVector(heading, -1.3 * back).normalize();
        q.p.copy(prev).lerp(pos, Math.random()).addScaledVector(side, .55 + Math.random() * .45);
        q.v.copy(wind).multiplyScalar(q.dust ? .25 + Math.random() * .5 : .55 + Math.random() * .9).addScaledVector(side, (q.dust ? .2 : .38) * (.3 + Math.random()));
        q.v.addScaledVector(vel, .05);
        ago(.02 + Math.random() * .05, q.s).sub(pos);
        q.a = q.dust ? .18 + Math.random() * .4 : .25 + Math.pow(Math.random(), 1.6) * .75;
        q.w = q.dust ? 1 + Math.random() * .7 : .9 + Math.random() * .9;
        if (q.age) q.p.addScaledVector(q.v, q.age);
      }
      if (q.age < 1.2) q.s.clampLength(0, longest); // in a turn all fresh streaks get short
      if (q.burst) q.v.multiplyScalar(Math.exp(-dt * 2.4));
      q.p.addScaledVector(q.v, dt);
      const u = q.age / q.life, cool = Math.exp(-q.age * 2.6), len = q.dust ? .012 : .062;
      aPos.setXYZ(i, q.p.x, q.p.y, q.p.z);
      const ss = q.dust ? cool * .12 : cool;
      aVec.setXYZ(i, q.s.x * ss + q.v.x * len, q.s.y * ss + q.v.y * len, q.s.z * ss + q.v.z * len);
      aLook.setXY(i, thin * q.a * Math.min(1, q.age * 9) * (1 - u) * (1 - u * .4), q.w * dpr);
    }
    aPos.needsUpdate = aVec.needsUpdate = aLook.needsUpdate = true;
  }

  /* ---------- landing beside the Store button: once per visit to the end ---------- */
  let landed = false, ringAge = 9; // set again in step(), when the visitor has left the end
  function touchdown() {
    ringAge = 0;
    for (let i = STREAKS, n = 0; i < N && n < (small ? 110 : 300); i++, n++) {
      const q = ps[i]; side.randomDirection();
      q.burst = true; q.age = 0; q.life = 1.1 + Math.random() * 1.5; q.a = .6 + Math.random() * .4; q.w = 1.3 + Math.random() * 1.5;
      q.p.copy(pos).addScaledVector(side, .9); q.v.copy(side).multiplyScalar(1.5 + Math.pow(Math.random(), 1.7) * 7); q.s.set(0, 0, 0);
    }
    const b = land.parentElement.querySelector('.btn'); b.classList.remove('glow'); void b.offsetWidth; b.classList.add('glow');
  }

  /* ---------- the swipe stroke follows the way the comet really flew ---------- */
  const LIFE = small ? .36 : .58, hist = [];
  const line = [0, 1, 2].map(() => new Float32Array(swipe.n)), sums = new Float64Array(swipe.n + 1); const wides = new Float32Array(swipe.n), thins = new Float32Array(swipe.n);
  let power = 0;
  const bend = (a, b, c, d, t, k) => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
  function drawSwipe(dt, on, pxSpeed) {
    if (!on) hist.length = 0;
    else {
      const l = hist.at(-1), k = pxPer(pos.z);
      if (!l || Math.hypot(pos.x - l.x, pos.y - l.y) * k > 2.5) hist.push({ x: pos.x, y: pos.y, z: pos.z, t: time });
      while (hist.length && time - hist[0].t > LIFE) hist.shift();
    }
    power += ((on ? clamp(.7 + pxSpeed / 2400, 0, 1) : 0) - power) * (1 - Math.exp(-dt * (pxSpeed > 200 ? 14 : 4)));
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
    // in a tight turn the stroke gets thinner than the turn itself, so it never folds over its own edge
    const e = Math.max(2, Math.round((small ? 8 : 18) / gap));
    for (let i = 0; i < M; i++) {
      const a = Math.max(0, i - e), b = Math.min(M - 1, i + e), k = pxPer(lz[i]), full = strokeWide(k);
      const ax = lx[i] - lx[a], ay = ly[i] - ly[a], bx = lx[b] - lx[i], by = ly[b] - ly[i], turn = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
      const round = (Math.hypot(ax, ay) + Math.hypot(bx, by)) * k / 2 / Math.max(turn, .001);
      wides[i] = a === i || b === i ? full : clamp(round * .9, full * .05, full);
    }
    for (let i = 0; i < M; i++) { let m = 1e5; for (let j = Math.max(0, i - e); j <= Math.min(M - 1, i + e); j++) m = Math.min(m, wides[j]); thins[i] = m; }
    sums[0] = 0; for (let i = 0; i < M; i++) sums[i + 1] = sums[i] + thins[i];
    for (let i = 0; i < M; i++) {
      const p = Math.max(0, i - 1), q = Math.min(M - 1, i + 1), h = Math.min(e, i, M - 1 - i);
      swipe.set(i, lx[i], ly[i], lz[i], lx[q] - lx[p], ly[q] - ly[p], lz[q] - lz[p], (sums[i + h + 1] - sums[i - h]) / (2 * h + 1) * dpr);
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
      if (b[3] - y < -60 || b[1] - y > H + 60 || n >= BOXES || teach?.hides(b.el, b[1], y)) return;
      const put = v => v.set((b[0] + b[2]) / 2, H - (b[1] + b[3]) / 2 + y, (b[2] - b[0]) / 2, (b[3] - b[1]) / 2).multiplyScalar(dpr);
      put(uWordsHero.value[n]); if (i) put(uWords.value[n]); n++;
    });
  }

  function step(dt) {
    time += dt;
    const before = scroll.now, page = scroll.to;
    scroll.to = clamp(scrollY, 0, path.max);
    if (!leg && Math.abs(scroll.to - scroll.now) > H * 1.15 && !chase) { chase = true; down = scroll.to > scroll.now; chaseV.copy(vel); } // a big jump (End, Home, scrollbar): fly straight there
    if (chase) scroll.now = scroll.mid = entry(scroll.to, down);
    else { const k = 1 - Math.exp(-dt * 13); scroll.mid += ((leg ? entry(scroll.to, true) : scroll.to) - scroll.mid) * k; scroll.now += (scroll.mid - scroll.now) * k; }
    homeRaw(); wordsInView();
    const r = pad.getBoundingClientRect();
    starMat.uniforms.uPad.value.set(r.left, H - r.bottom, r.right, H - r.top).multiplyScalar(dpr);
    let r2 = bench.getBoundingClientRect(); if (r2.bottom < 0) r2 = phone.getBoundingClientRect();
    starMat.uniforms.uPad2.value.set(r2.left, H - r2.bottom, r2.right, H - r2.top).multiplyScalar(dpr);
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
      if (Math.abs(scroll.to - page) < H * .3) pos.y += (scroll.to - page) * spotNow.hold / pxPer(pos.z); // the page itself carries it along
      tmp.copy(pos).sub(home); tmp2.copy(tmp).multiplyScalar(w).add(chaseV).multiplyScalar(dt);
      chaseV.addScaledVector(tmp2, -w).multiplyScalar(e);
      pos.copy(home).add(tmp.add(tmp2).multiplyScalar(e));
      if (tmp.length() * pxPer(pos.z) < (scroll.now === scroll.to ? 6 : 2)) { chase = false; slip.copy(pos).sub(home); }
    } else { pos.copy(home).add(slip); calm += (1 - calm) * Math.min(1, dt * 2); }
    // keeps drifting a little
    const s = scroll.now, c = path.letter, exact = teach && s > teach.from - 60 && s < teach.to + 60 || s > c.from - 60 && s < c.to + 60 || s > tale.from - 60 && s < tale.to + 60;
    steady += ((exact ? 1 : 0) - steady) * (1 - Math.exp(-dt * 9)); // no drifting while it draws
    const loose = calm * (1 - steady);
    if (!chase) { pos.x += Math.sin(time * .53) * .05 * loose; pos.y += Math.sin(time * .71 + 1) * .045 * loose; pos.z += Math.sin(time * .37) * .1 * loose; }
    if (leg && leg.t >= 1) next();

    mouse.x += (mouse.tx - mouse.x) * Math.min(1, dt * 3); mouse.y += (mouse.ty - mouse.y) * Math.min(1, dt * 3);
    camera.position.set(mouse.x * .22 * loose, -mouse.y * .16 * loose, CAM_Z);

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

    // behind words the whole comet goes dark, and near words its glow is softer: no edges, only less light
    const rp = pxPer(pos.z), sx = W / 2 + pos.x * rp, sy = H / 2 - pos.y * rp, top = scrollY;
    let near = 1e5, first = 1e5;
    words.forEach((b, i) => {
      if (teach?.hides(b.el, b[1], top)) return;
      const d = Math.hypot(Math.max(b[0] - sx, 0, sx - b[2]), Math.max(b[1] - top - sy, 0, sy - b[3] + top));
      if (i) near = Math.min(near, d); else first = d;
    });
    const atHome = calm * (1 - smooth(clamp(scroll.now / (H * .12), 0, 1))), light = d => smooth(clamp(d / (rp * 1.3) - .2, 0, 1));
    shade += (Math.max(.2, Math.min(light(near), Math.max(atHome, light(first)))) - shade) * (1 - Math.exp(-dt * 14));
    sun.intensity = 3.5 * shade;
    const soft = .42 + .58 * smooth(clamp((near - rp) / Math.max(120, W * .2), 0, 1));

    // letters that the scroll position writes: the C on the large pad, the C around the app picture
    const u = (scroll.now - c.from) / (c.to - c.from), cy = (c.y - scroll.now) / H;
    const shown = swiping || leg?.toHome;
    big.mesh.visible = shown && u > .004 && cy > -.45;
    if (big.mesh.visible) {
      reveal(big, clamp(u, 0, 1)); big.mesh.position.y = scroll.to * big.k;
      big.u.uPow.value = smooth(clamp((cy + .43) / .35, 0, 1));
    }
    let writing = swiping && !chase && u > 0 && u < 1;
    if (teach) {
      const t = teach.paint(scroll.now, scrollY);
      note.mesh.visible = shown && t.write > .004 && t.show > .01;
      if (note.mesh.visible) { reveal(note, t.write); note.u.uPow.value = t.show; note.mesh.position.y = -teach.padTop(scroll.to) * note.k; }
      if (scroll.now > teach.writes[0] && scroll.now < teach.writes[1]) writing = true;
    }
    tale.paint(s);
    tale.drawn(s).forEach((v, i) => {
      const e = effs[i], f = (tale.y - s) / H;
      e.mesh.visible = shown && v > .004 && f > -.6 && f < 1.5;
      if (e.mesh.visible) { reveal(e, v); e.u.uPow.value = 1; e.mesh.position.y = scroll.to * e.k; }
    });
    if (s > tale.from && s < tale.to) writing = true;
    if (s < path.away) landed = false;
    else if (!landed && swiping && !chase && s > path.touch - 4) { landed = true; touchdown(); }
    ringAge += dt; ring.visible = ringAge < 1.5;
    if (ring.visible) { ring.position.copy(pos); ring.position.z -= 1.3; ring.scale.setScalar(3.6); ring.material.uniforms.uT.value = ringAge / 1.5; }
    const drawn = drawSwipe(dt, swiping && !writing && time > 3, pxSpeed);
    const lit = Math.max(drawn, writing ? .9 : 0) * shade;
    head.visible = lit > .01;
    if (head.visible) { head.position.copy(pos); head.position.z -= 1.1; head.scale.setScalar(2.5); head.quaternion.copy(camera.quaternion); head.material.uniforms.uPower.value = lit * .85 * clamp(64 / pxPer(pos.z), .3, 1); }

    glow.position.copy(pos).addScaledVector(heading, -.9); glow.position.z -= 1.2;
    glow.scale.setScalar(4.2 + fast * 1.2);
    glow.material.uniforms.uPower.value = (.2 + fast * .2 + drawn * .1) * shade * soft;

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
  return { fly: (...a) => { wake(); return fly(...a); }, cancel, get running() { return !!raf; }, get quality() { return quality; }, get ready() { return !lost && scrollY < H * .8; }, get count() { return N; }, get stops() { return teach?.stops; }, get place() { const k = pxPer(pos.z); return { x: W / 2 + pos.x * k, y: H / 2 - pos.y * k, r: k, s: scroll.now, to: scroll.to }; } };
}
