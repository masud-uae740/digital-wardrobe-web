/* 在手机里跑的抠衣服程序：照片不会传出去 */
'use strict';
importScripts('ort.wasm.min.js');
const here = self.location.href.replace(/[^/]*$/, '');
ort.env.wasm.wasmPaths = here; ort.env.wasm.numThreads = 1;
/* 模型用 base64 文本存放，网页环境只放行这类文件；边下边解码 */
/* lite 是 4.4 MB 的快速版，在外面用；cloth、person 是精修用的大工具；thing 只管把画面里的主体抠出来，单独拍的鞋用它 */
const FILES = { lite: ['lite.txt'], thing: ['thing.txt'], cloth: ['cloth-0.txt', 'cloth-1.txt', 'cloth-2.txt'], person: ['person-0.txt', 'person-1.txt'] };
const B64 = new Uint8Array(256); 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'.split('').forEach((c, i) => { B64[c.charCodeAt(0)] = i; });
const SIZE = { lite: 4384537, thing: 4574861, cloth: 44321204, person: 25888640 };
/* 换模型就加一号，旧的会从手机里清掉 */
const VER = { lite: 1, thing: 1, cloth: 2, person: 1 };
const ses = {};

function idb() { return new Promise((ok, no) => { const r = indexedDB.open('wardrobe-model', 1); r.onupgradeneeded = () => r.result.createObjectStore('m'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); }
async function cached(k) { try { const d = await idb(); return await new Promise((ok, no) => { const q = d.transaction('m').objectStore('m').get(k); q.onsuccess = () => ok(q.result || null); q.onerror = () => no(q.error); }); } catch (e) { return null; } }
async function keep(k, v) { try { const d = await idb(); const o = d.transaction('m', 'readwrite').objectStore('m'); o.put(v, k); const [n, x] = k.split('-v'); for (let i = 1; i < x; i++) o.delete(n + '-v' + i); } catch (e) { /* 存不下就每次重下 */ } }

async function load(name) {
  if (ses[name]) return ses[name];
  const key = name + '-v' + VER[name]; let buf = await cached(key);
  if (!buf || buf.byteLength !== SIZE[name]) {
    buf = new Uint8Array(SIZE[name]); let at = 0;
    for (const f of FILES[name]) {
      const r = await fetch(here + f); if (!r.ok) throw new Error('download ' + r.status);
      const rd = r.body.getReader(), q = new Uint8Array(4); let k = 0;
      for (;;) {
        const { done, value } = await rd.read(); if (done) break;
        for (let i = 0; i < value.length; i++) {
          const c = value[i]; if (c < 43) continue; q[k++] = c; if (k < 4) continue; k = 0;
          const v = B64[q[0]] << 18 | B64[q[1]] << 12 | B64[q[2]] << 6 | B64[q[3]];
          buf[at++] = v >> 16; if (q[2] !== 61) buf[at++] = v >> 8 & 255; if (q[3] !== 61) buf[at++] = v & 255;
        }
        postMessage({ progress: Math.min(.999, at / SIZE[name]), name });
      }
    }
    if (at !== SIZE[name]) throw new Error('short file');
    keep(key, buf);
  }
  postMessage({ progress: 1, name });
  ses[name] = await ort.InferenceSession.create(buf, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  return ses[name];
}

/* ── 快速版 ── */
function resize(a, w, h, W, H, C) { /* 双线性；a 是 C 层连着放的平面图 */
  const o = new Float32Array(W * H * C); for (let y = 0; y < H; y++) { const v = Math.max(0, Math.min(h - 1, (y + .5) * h / H - .5)), y0 = v | 0, y1 = Math.min(h - 1, y0 + 1), fy = v - y0; for (let x = 0; x < W; x++) { const u = Math.max(0, Math.min(w - 1, (x + .5) * w / W - .5)), x0 = u | 0, x1 = Math.min(w - 1, x0 + 1), fx = u - x0; for (let c = 0; c < C; c++) { const q = c * w * h; o[c * W * H + y * W + x] = (a[q + y0 * w + x0] * (1 - fx) + a[q + y0 * w + x1] * fx) * (1 - fy) + (a[q + y1 * w + x0] * (1 - fx) + a[q + y1 * w + x1] * fx) * fy; } } }
  return o;
}
/* 模型分 18 类，这里只要：上衣、裤裙、连衣裙、鞋、脸、手臂和腿、头发 */
const GROUP = [-1, -1, 6, -1, 0, 1, 1, 2, 1, 3, 3, 4, 5, 5, 5, 5, -1, 0];
async function look(s, px, w, h, W, H, G = GROUP, C = 7) {
  const x = resize(px, w, h, W, H, 3), n = W * H, M = [.485, .456, .406], D = [.229, .224, .225]; for (let c = 0; c < 3; c++) for (let i = 0; i < n; i++) x[c * n + i] = (x[c * n + i] / 255 - M[c]) / D[c];
  const o = (await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, H, W]) }))[s.outputNames[0]], [, K, b, a] = o.dims, d = o.data, m = a * b, g = new Float32Array(m * C), top = new Uint8Array(m);
  for (let i = 0; i < m; i++) { let hi = -1e9, at = 0, z = 0; for (let k = 0; k < K; k++) if (d[k * m + i] > hi) { hi = d[k * m + i]; at = k; } top[i] = at; for (let k = 0; k < K; k++) { const q = Math.exp(d[k * m + i] - hi); z += q; if (G[k] >= 0) g[G[k] * m + i] += q; } for (let k = 0; k < C; k++) g[k * m + i] /= z; }
  return { g: resize(g, a, b, w, h, C), feet: top.reduce((t, k) => t + (k === 9 || k === 10), 0) / m };
}
async function quick(s, rgba, w, h) {
  const n = w * h, px = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) px[c * n + i] = rgba[i * 4 + c];
  const at = (W, H) => { const k = Math.sqrt(262144 / (W * H)); return [W, H].map(v => Math.max(32, Math.round(v * k / 32) * 32)); };
  let { g, feet } = await look(s, px, w, h, ...at(w, h));
  if (feet >= .002) g = (await look(s, px, w, h, 512, 512)).g; /* 整身照：压成训练时的方形最准 */
  else { /* 半身照：这个模型只见过整身照。下面补一段空白，看起来像整身照的上半截，再和刚才的结果平均 */
    const P = Math.round(h * .6), H = h + P, X = Math.max(0, Math.round((H * .6 - w) / 2)), W = w + 2 * X, N = W * H, b = new Float32Array(N * 3).fill(200); for (let c = 0; c < 3; c++) for (let y = 0; y < h; y++) b.set(px.subarray(c * n + y * w, c * n + y * w + w), c * N + y * W + X);
    const r = (await look(s, b, W, H, ...at(W, H))).g; for (let c = 0; c < 7; c++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = c * n + y * w + x; g[i] = (g[i] + r[c * N + y * W + X + x]) / 2; }
  }
  /* 被当成手的地方，颜色和脸差很多，就是袖口，还给上衣 */
  const A = new Float32Array(n), B = new Float32Array(n), lin = v => { v /= 255; return v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }, f = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  for (let i = 0; i < n; i++) { const r = lin(px[i]), q = lin(px[n + i]), b = lin(px[2 * n + i]), x = f((.4124 * r + .3576 * q + .1805 * b) / .95047), y = f(.2126 * r + .7152 * q + .0722 * b), z = f((.0193 * r + .1192 * q + .9505 * b) / 1.08883); A[i] = 500 * (x - y); B[i] = 200 * (y - z); }
  const mid = v => v.sort((a, b) => a - b)[v.length >> 1], pick = c => { const a = [], b = []; for (let i = 0; i < n; i++) if (g[c * n + i] > .6) { a.push(A[i]); b.push(B[i]); } return a.length > 200 ? [mid(a), mid(b)] : null; }, arm = pick(5), skin = pick(4) || arm;
  /* 脸上贴了贴纸时脸的颜色不能信：手臂自己像肤色，也算一种 */
  const hue = arm ? Math.atan2(arm[1], arm[0]) * 180 / Math.PI : 0, bare = arm && hue > 30 && hue < 80 && Math.hypot(...arm) < 42 ? arm : skin;
  if (skin) for (let i = 0; i < n; i++) if (Math.hypot(A[i] - skin[0], B[i] - skin[1]) > 26 && Math.hypot(A[i] - bare[0], B[i] - bare[1]) > 22) { g[i] = Math.min(1, g[i] + g[5 * n + i]); g[5 * n + i] = 0; }
  return [0, 1, 2, 3, 6, 5, 4].map(c => { const o = new Uint8Array(n); for (let i = 0; i < n; i++) o[i] = Math.min(255, g[c * n + i] * 255); return o; });
}

/* 借造型用：头发、围巾、脸、帽子、手。同样是原样认一遍，补空白再认一遍，取平均 */
const STYLE = [-1, 3, 0, -1, -1, -1, -1, -1, -1, -1, -1, 2, -1, -1, 4, 4, -1, 1];
async function style(s, rgba, w, h) {
  const n = w * h, C = 5, px = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) px[c * n + i] = rgba[i * 4 + c];
  const at = (W, H) => { const k = Math.sqrt(262144 / (W * H)); return [W, H].map(v => Math.max(32, Math.round(v * k / 32) * 32)); }, { g } = await look(s, px, w, h, ...at(w, h), STYLE, C);
  const P = Math.round(h * .6), H = h + P, X = Math.max(0, Math.round((H * .6 - w) / 2)), W = w + 2 * X, N = W * H, b = new Float32Array(N * 3).fill(200); for (let c = 0; c < 3; c++) for (let y = 0; y < h; y++) b.set(px.subarray(c * n + y * w, c * n + y * w + w), c * N + y * W + X);
  const r = (await look(s, b, W, H, ...at(W, H), STYLE, C)).g, out = [];
  for (let c = 0; c < C; c++) { const o = new Uint8Array(n); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; o[i] = Math.min(255, (g[c * n + i] + r[c * N + y * W + X + x]) * 127.5); } out.push(o); } return out;
}

/* 一件一件来：后台准备和拍照同时发生时，两边抢着开同一个模型会卡死 */
let line = Promise.resolve();
onmessage = e => { if (e.data.has) work(e); else line = line.then(() => work(e)); };
async function work(e) {
  const { id, name, w, h, rgba } = e.data;
  try {
    if (e.data.has) { const d = await idb(), l = await Promise.all(e.data.has.map(k => new Promise(ok => { const q = d.transaction('m').objectStore('m').count(k + '-v' + VER[k]); q.onsuccess = () => ok(q.result > 0); q.onerror = () => ok(false); }))); return postMessage({ id, out: [l.every(Boolean)] }); }
    if (!rgba) { await load(name); return postMessage({ id, out: [] }); }
    if (name === 'lite') return postMessage({ id, out: await (e.data.style ? style : quick)(await load(name), rgba, w, h) });
    const s = await load(name), n = w * h, x = new Float32Array(n * 3);
    if (name === 'thing') {
      const M = [.485, .456, .406], D = [.229, .224, .225]; for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) x[j * n + i] = (rgba[i * 4 + j] / 255 - M[j]) / D[j];
      const d = (await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, h, w]) }))[s.outputNames[0]].data; let lo = 1e9, hi = -1e9; for (let i = 0; i < n; i++) { lo = Math.min(lo, d[i]); hi = Math.max(hi, d[i]); }
      return postMessage({ id, out: [Uint8Array.from({ length: n }, (_, i) => (d[i] - lo) / Math.max(1e-6, hi - lo) * 255)] });
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) x[j * n + i] = rgba[i * 4 + j] / 127.5 - 1;
    const o = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, h, w]) }), d = o[s.outputNames[0]].data;
    if (name === 'person') { const a = new Uint8Array(n); for (let i = 0; i < n; i++) a[i] = d[i] * 255; postMessage({ id, out: [a] }); return; }
    /* 四类：背景、上装、下装、整身。换成 0-255 的把握程度 */
    const out = [1, 2, 3].map(() => new Uint8Array(n));
    for (let i = 0; i < n; i++) {
      const v = [d[i], d[n + i], d[2 * n + i], d[3 * n + i]], m = Math.max(...v), q = v.map(t => Math.exp(t - m)), z = q[0] + q[1] + q[2] + q[3];
      for (let c = 1; c < 4; c++) out[c - 1][i] = q[c] / z * 255;
    }
    postMessage({ id, out });
  } catch (err) { postMessage({ id, err: String(err && err.message || err) }); }
}
