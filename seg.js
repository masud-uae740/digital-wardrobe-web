/* 把模型的粗结果变成一件件干净的衣服 */
const Seg = (() => {
  'use strict';
  let wk, n = 0, tell = () => {}; const wait = new Map();
  function worker() {
    if (wk) return wk;
    wk = new Worker('seg-worker.js');
    wk.onmessage = e => { const d = e.data; if (d.progress != null) return tell(d.name, d.progress); const p = wait.get(d.id); wait.delete(d.id); if (p) d.err ? p[1](new Error(d.err)) : p[0](d.out); };
    wk.onerror = e => { for (const p of wait.values()) p[1](new Error(e.message || 'worker')); wait.clear(); wk = null; };
    return wk;
  }
  const ask = (name, w, h, rgba, more) => new Promise((ok, no) => { const id = ++n; wait.set(id, [ok, no]); try { worker().postMessage({ id, name, w, h, rgba, ...more }, rgba ? [rgba.buffer] : []); } catch (e) { wait.delete(id); no(e); } });
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
  function pixels(src, w, h) { const c = canvas(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, h); return g.getImageData(0, 0, w, h); }

  /* 只留大块，去掉零碎；再把中间的小洞补上 */
  function tidy(m, W, H, minPart, skin, sure) {
    const id = new Int32Array(W * H), size = [0], st = []; let c = 0;
    const flood = (i, test, mark) => { let k = 0; st.push(i); id[i] = mark; while (st.length) { const p = st.pop(), x = p % W; k++; if (x && !id[p - 1] && test(p - 1)) { id[p - 1] = mark; st.push(p - 1); } if (x < W - 1 && !id[p + 1] && test(p + 1)) { id[p + 1] = mark; st.push(p + 1); } if (p >= W && !id[p - W] && test(p - W)) { id[p - W] = mark; st.push(p - W); } if (p < W * (H - 1) && !id[p + W] && test(p + W)) { id[p + W] = mark; st.push(p + W); } } return k; };
    for (let i = 0; i < W * H; i++) if (m[i] && !id[i]) { c++; size[c] = flood(i, p => m[p], c); }
    const big = Math.max(...size), out = new Uint8Array(W * H); let area = 0;
    for (let i = 0; i < W * H; i++) if (id[i] && size[id[i]] >= big * minPart) { out[i] = 1; area++; }
    id.fill(0); const bg = p => !out[p];
    for (let x = 0; x < W; x++) for (const p of [x, W * (H - 1) + x]) if (bg(p) && !id[p]) flood(p, bg, 1);
    for (let y = 0; y < H; y++) for (const p of [y * W, y * W + W - 1]) if (bg(p) && !id[p]) flood(p, bg, 1);
    /* 洞：小的补上；大的如果是手挡在衣服前面，连手一起留着，不然会露个窟窿；手臂和衣身之间的空隙不动 */
    let mk = 2; for (let i = 0; i < W * H; i++) if (!out[i] && !id[i]) { const from = mk, k = flood(i, bg, mk++); let hand = 0; if (skin && k >= area * .02) for (let j = 0; j < W * H; j++) if (id[j] === from && skin(j)) hand++; let q = 0; if (sure && k < area * .02) { for (let j = 0; j < W * H; j++) if (id[j] === from) q += sure[j]; q /= k; } if ((k < area * .02 && (!sure || k < 12 || q > 32)) || hand > k * .45) for (let j = 0; j < W * H; j++) if (id[j] === from) out[j] = 1; }
    return { m: out, area };
  }
  const box = (a, W, H, r) => {
    const t = new Float32Array(W * H), o = new Float32Array(W * H);
    for (let y = 0; y < H; y++) { let s = 0, k = 0; const q = y * W; for (let x = -r; x < W; x++) { if (x + r < W) { s += a[q + x + r]; k++; } if (x - r - 1 >= 0) { s -= a[q + x - r - 1]; k--; } if (x >= 0) t[q + x] = s / k; } }
    for (let x = 0; x < W; x++) { let s = 0, k = 0; for (let y = -r; y < H; y++) { if (y + r < H) { s += t[(y + r) * W + x]; k++; } if (y - r - 1 >= 0) { s -= t[(y - r - 1) * W + x]; k--; } if (y >= 0) o[y * W + x] = s / k; } }
    return o;
  };
  /* 让粗边缘贴住照片里真实的布料边缘 */
  function hug(I, p, W, H, r, eps) {
    const N = W * H, Ip = new Float32Array(N), II = new Float32Array(N); for (let i = 0; i < N; i++) { Ip[i] = I[i] * p[i]; II[i] = I[i] * I[i]; }
    const mI = box(I, W, H, r), mp = box(p, W, H, r), mIp = box(Ip, W, H, r), mII = box(II, W, H, r), a = new Float32Array(N), b = new Float32Array(N);
    for (let i = 0; i < N; i++) { a[i] = (mIp[i] - mI[i] * mp[i]) / (mII[i] - mI[i] * mI[i] + eps); b[i] = mp[i] - a[i] * mI[i]; }
    const ma = box(a, W, H, r), mb = box(b, W, H, r); for (let i = 0; i < N; i++) a[i] = ma[i] * I[i] + mb[i]; return a;
  }
  /* 抠衣服用的版本：看三个颜色通道，深浅一样但颜色不同的边（橙袖口和手）也分得开；半尺寸里算，全尺寸里用 */
  function snap(im, p, W, H, r, eps) {
    const w = Math.ceil(W / 2), h = Math.ceil(H / 2), n = w * h, c = [0, 1, 2].map(() => new Float32Array(n)), q = new Float32Array(n), D = im.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; let k = 0; for (let v = 0; v < 2; v++) for (let u = 0; u < 2; u++) { const X = x * 2 + u, Y = y * 2 + v; if (X >= W || Y >= H) continue; const j = Y * W + X; for (let t = 0; t < 3; t++) c[t][i] += D[j * 4 + t] / 255; q[i] += p[j]; k++; } for (let t = 0; t < 3; t++) c[t][i] /= k; q[i] /= k; }
    const mul = (a, b) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = a[i] * b[i]; return box(o, w, h, r); }, m = c.map(a => box(a, w, h, r)), mp = box(q, w, h, r), cp = c.map(a => mul(a, q)), pair = [[0, 0], [0, 1], [0, 2], [1, 1], [1, 2], [2, 2]], v = pair.map(([a, b]) => mul(c[a], c[b])), A = [0, 1, 2].map(() => new Float32Array(n)), B = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const [xx, xy, xz, yy, yz, zz] = pair.map(([a, b], k) => v[k][i] - m[a][i] * m[b][i] + (a === b ? eps : 0)), e = [0, 1, 2].map(k => cp[k][i] - m[k][i] * mp[i]);
      const X = yy * zz - yz * yz, Y = xz * yz - xy * zz, Z = xy * yz - xz * yy, d = xx * X + xy * Y + xz * Z;
      A[0][i] = (X * e[0] + Y * e[1] + Z * e[2]) / d; A[1][i] = (Y * e[0] + (xx * zz - xz * xz) * e[1] + (xy * xz - xx * yz) * e[2]) / d; A[2][i] = (Z * e[0] + (xy * xz - xx * yz) * e[1] + (xx * yy - xy * xy) * e[2]) / d;
      B[i] = mp[i] - A[0][i] * m[0][i] - A[1][i] * m[1][i] - A[2][i] * m[2][i];
    }
    const G = [...A, B].map(a => box(a, w, h, r)), o = new Float32Array(W * H);
    for (let y = 0; y < H; y++) { const fy = Math.min(h - 1, Math.max(0, y / 2 - .25)), y0 = fy | 0, y1 = Math.min(h - 1, y0 + 1), ty = fy - y0; for (let x = 0; x < W; x++) { const fx = Math.min(w - 1, Math.max(0, x / 2 - .25)), x0 = fx | 0, x1 = Math.min(w - 1, x0 + 1), tx = fx - x0, i = y * W + x, a = y0 * w + x0, b = y0 * w + x1, e = y1 * w + x0, f = y1 * w + x1, g = t => (G[t][a] * (1 - tx) + G[t][b] * tx) * (1 - ty) + (G[t][e] * (1 - tx) + G[t][f] * tx) * ty; o[i] = (g(0) * D[i * 4] + g(1) * D[i * 4 + 1] + g(2) * D[i * 4 + 2]) / 255 + g(3); } }
    return o;
  }
  /* 边缘一圈混了背景色：收紧，并用衣服自己的颜色填回去 */
  function defringe(d, W, H) {
    const p = d.data, ok = new Uint8Array(W * H); let ring = [];
    for (let i = 0; i < W * H; i++) { const a = p[i * 4 + 3]; if (a > 246) ok[i] = 1; else if (a > 4) ring.push(i); }
    for (let n = 0; n < 8 && ring.length; n++) {
      const later = [], set = [];
      for (const i of ring) { const x = i % W; let r = 0, g = 0, b = 0, m = 0; for (let u = -1; u < 2; u++) for (let w = -1; w < 2; w++) { const j = i + u * W + w; if (x + w < 0 || x + w >= W || j < 0 || j >= W * H || !ok[j]) continue; r += p[j * 4]; g += p[j * 4 + 1]; b += p[j * 4 + 2]; m++; } if (m) set.push(i, r / m, g / m, b / m); else later.push(i); }
      for (let q = 0; q < set.length; q += 4) { const i = set[q]; p[i * 4] = set[q + 1]; p[i * 4 + 1] = set[q + 2]; p[i * 4 + 2] = set[q + 3]; ok[i] = 1; } ring = later;
    }
  }
  function cutout(src, soft, S, W, H, lo = .34, span = .36, hair = false, reach = 260) {
    const im = pixels(src, W, H), c = canvas(S[0], S[1]), g = c.getContext('2d'), d = g.createImageData(S[0], S[1]);
    for (let i = 0; i < soft.length; i++) { d.data[i * 4 + 3] = soft[i]; } g.putImageData(d, 0, 0);
    const up = pixels(c, W, H).data, N = W * H, I = new Float32Array(N), p = new Float32Array(N);
    for (let i = 0; i < N; i++) { I[i] = (im.data[i * 4] * .3 + im.data[i * 4 + 1] * .59 + im.data[i * 4 + 2] * .11) / 255; p[i] = up[i * 4 + 3] / 255; }
    const a = hair ? hug(I, p, W, H, Math.max(3, Math.round(W / 130)), 4e-4) : snap(im, p, W, H, Math.max(2, Math.round(Math.max(W, H) / reach)), 2e-4);
    for (let i = 0; i < N; i++) { const t = Math.min(1, Math.max(0, (a[i] - lo) / span)); im.data[i * 4 + 3] = Math.round(255 * t * t * (3 - 2 * t)); }
    defringe(im, W, H); const o = canvas(W, H); o.getContext('2d').putImageData(im, 0, 0); return o;
  }
  /* 撞色的袖口、翻边：模型常把它们当成手或背景。衣服上认出过的鲜艳颜色，紧挨着衣服又出现，就算同一件 */
  function accent(D, m, P, W, H, area, other, gap = 4) {
    const N = W * H, A = new Float32Array(N), B = new Float32Array(N), L = new Float32Array(N), out = new Uint8Array(N), lin = v => { v /= 255; return v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }, f = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
    for (let i = 0; i < N; i++) { const r = lin(D[i * 4]), g = lin(D[i * 4 + 1]), b = lin(D[i * 4 + 2]), x = f((.4124 * r + .3576 * g + .1805 * b) / .95047), y = f(.2126 * r + .7152 * g + .0722 * b), z = f((.0193 * r + .1192 * g + .9505 * b) / 1.08883); L[i] = 116 * y - 16; A[i] = 500 * (x - y); B[i] = 200 * (y - z); }
    /* 1. 衣服里有哪些鲜艳的颜色（肤色附近的色相要艳得多才算，免得把脖子和手带进来） */
    const bins = Array.from({ length: 24 }, () => [0, 0, 0]), bin = i => ((Math.atan2(B[i], A[i]) / Math.PI * 12 + 24) % 24) | 0, skinny = i => { const h = Math.atan2(B[i], A[i]) * 180 / Math.PI; return h > 43 && h < 82; }, vivid = i => Math.hypot(A[i], B[i]) > (skinny(i) ? 60 : 40);
    for (let i = 0; i < N; i++) if (m[i] && P[i] > 60 && vivid(i)) { const q = bins[bin(i)]; q[0]++; q[1] += A[i]; q[2] += B[i]; }
    const tone = bins.filter(q => q[0] > area * .0015).map(q => [q[1] / q[0], q[2] / q[0]]); if (!tone.length) return out;
    /* 2. 同色的一整块，紧挨着衣服，又不会太大 */
    const same = i => !other(i) && Math.hypot(A[i], B[i]) > (skinny(i) ? 58 : 30) && L[i] > 12 && tone.some(t => { const k = Math.hypot(t[0], t[1]), c = Math.hypot(A[i], B[i]); return (A[i] * t[0] + B[i] * t[1]) / (k * c) > .965 && Math.abs(c - k) < 34; }), near = grow(m, W, H, gap), seen = new Uint8Array(N), st = [];
    for (let s = 0; s < N; s++) {
      if (seen[s] || (m[s] && P[s] > 200) || !same(s)) continue; const part = [s]; seen[s] = 1; st.push(s); let touch = 0, edge = 0;
      while (st.length) { const p = st.pop(), x = p % W, y = p / W | 0; if (near[p]) touch++; if (!x || !y || x === W - 1 || y === H - 1) edge++; for (const q of [x ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y ? p - W : -1, y < H - 1 ? p + W : -1]) if (q >= 0 && !seen[q] && !(m[q] && P[q] > 200) && same(q)) { seen[q] = 1; part.push(q); st.push(q); } }
      if (part.length > area * .0006 && part.length < area * .07 && touch > Math.sqrt(part.length) * 1.2 && edge < Math.sqrt(part.length)) for (const p of part) out[p] = 1;
    }
    /* 3. 布料褶皱里的暗处补满 */
    const fat = box(Float32Array.from(out), W, H, 3); for (let i = 0; i < N; i++) if (!out[i] && fat[i] > .5) out[i] = 1; return out;
  }
  /* 衣服占满整张照片：工具只认出零碎几块。没有人、没有脚的时候，照这几块的颜色，把连着的一大片都算上 */
  function fillup(lab, A, D, S, T, people) {
    const N = S * T; let n = 0; for (let i = 0; i < N; i++) if (lab[i]) n++; if (n < N * .01 || n > N * .3 || people) return false;
    const L = new Float32Array(N), a = new Float32Array(N), b = new Float32Array(N); for (let i = 0; i < N; i++) { const c = lab3(D[i * 4], D[i * 4 + 1], D[i * 4 + 2]); L[i] = c[0]; a[i] = c[1]; b[i] = c[2]; }
    const La = box(L, S, T, 3), aa = box(a, S, T, 3), bb = box(b, S, T, 3), pick = [], mid = v => { const x = pick.map(i => v[i]).sort((p, q) => p - q); return x[x.length >> 1]; };
    for (let i = 0; i < N; i += 3) if (lab[i]) pick.push(i); const mL = mid(La), ma = mid(aa), mb = mid(bb), dev = pick.map(i => Math.hypot(aa[i] - ma, bb[i] - mb)).sort((p, q) => p - q), tol = Math.max(9, dev[dev.length * .9 | 0] * 1.8);
    const ok = new Uint8Array(N); for (let i = 0; i < N; i++) ok[i] = Math.hypot(aa[i] - ma, bb[i] - mb) < tol && Math.abs(La[i] - mL) < 32 ? 1 : 0;
    const id = new Uint8Array(N), st = []; for (let i = 0; i < N; i++) if (lab[i] && ok[i] && !id[i]) { id[i] = 1; st.push(i); while (st.length) { const p = st.pop(), x = p % S; for (const q of [x ? p - 1 : -1, x < S - 1 ? p + 1 : -1, p >= S ? p - S : -1, p < N - S ? p + S : -1]) if (q >= 0 && !id[q] && ok[q]) { id[q] = 1; st.push(q); } } }
    let g = 0; for (let i = 0; i < N; i++) g += id[i]; if (g < n * 2.5 || g > N * .97) return false;
    /* 图案、商标是洞：四周被衣服围着的补上 */
    const out = new Uint8Array(N); st.length = 0; for (let x = 0; x < S; x++) st.push(x, N - S + x); for (let y = 0; y < T; y++) st.push(y * S, y * S + S - 1);
    while (st.length) { const p = st.pop(); if (id[p] || out[p]) continue; out[p] = 1; const x = p % S; if (x) st.push(p - 1); if (x < S - 1) st.push(p + 1); if (p >= S) st.push(p - S); if (p < N - S) st.push(p + S); }
    for (let i = 0; i < N; i++) if ((id[i] || !out[i]) && !lab[i]) { lab[i] = 1; A[i] = 255; } return true;
  }
  /* 精修时拿小工具的结果对一遍：大工具会把半件衣服弄丢，也会把旁边的杂物带进来。
     丢了的：小工具很有把握、又连着衣服的一整块，补回来。多了的：小工具说不是衣服、颜色又对不上的一整块，去掉 */
  function recheck(t, D, mine, taken, W, H) {
    const N = W * H, m = t.m, cut = new Uint8Array(N), both = [[], [], []]; let base = 0; for (let i = 0; i < N; i++) if (m[i]) { base++; if (mine(i) > 150) for (let k = 0; k < 3; k++) both[k].push(D[i * 4 + k]); }
    const mid = v => lab3(...v.map(a => a.sort((x, y) => x - y)[a.length >> 1] || 0)), far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), own = both[0].length > base * .1 ? mid(both) : null;
    /* 外面：从照片边上连过来的空地。衣服中间的东西（口袋里的手机、胸前的牌子）不算多了的 */
    const out = new Uint8Array(N), q0 = []; for (let x = 0; x < W; x++) q0.push(x, N - W + x); for (let y = 0; y < H; y++) q0.push(y * W, y * W + W - 1); while (q0.length) { const p = q0.pop(); if (out[p] || m[p]) continue; out[p] = 1; const x = p % W; if (x) q0.push(p - 1); if (x < W - 1) q0.push(p + 1); if (p >= W) q0.push(p - W); if (p < N - W) q0.push(p + W); }
    const rim = grow(out, W, H, 2);
    const blobs = (test, use) => { const seen = new Uint8Array(N), st = []; for (let s = 0; s < N; s++) { if (seen[s] || !test(s)) continue; const part = [s]; seen[s] = 1; st.push(s); while (st.length) { const p = st.pop(), x = p % W; for (const q of [x ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) if (q >= 0 && q < N && !seen[q] && test(q)) { seen[q] = 1; part.push(q); st.push(q); } } use(part); } };
    const tone = p => { const v = [[], [], []]; for (const i of p) for (let k = 0; k < 3; k++) v[k].push(D[i * 4 + k]); return mid(v); }, count = (p, f) => { let n = 0; for (const i of p) if (f(i)) n++; return n; };
    let add = 0, off = 0; const back = new Uint8Array(N), now = Uint8Array.from(m), miss = i => !now[i] && !taken(i) && mine(i) > 127;
    /* 补两遍：中间那块先补上，隔着领口、挂绳的另一半才挨得着。一块里要有一半以上很有把握才补 */
    for (let n = 0; n < 2; n++) { const near = grow(now, W, H, 2), by = grow(now, W, H, Math.round(Math.sqrt(base + add) * .15));
      blobs(miss, p => { if (count(p, i => mine(i) > 200) < Math.max(base * .02, p.length * .5)) return; const edge = Math.sqrt(p.length) * .8; if (count(p, i => near[i]) > edge || (own && count(p, i => by[i]) > edge && far(tone(p), own) < 18)) { for (const i of p) back[i] = now[i] = 1; add += p.length; } }); }
    /* 多了的只去小块（不到两成）、颜色明显不一样的；而且大半件两边都认得，小工具的话才可信 */
    let x0 = W, x1 = 0; for (let i = 0; i < N; i++) if (m[i]) { x0 = Math.min(x0, i % W); x1 = Math.max(x1, i % W); }
    const junk = []; if (own && both[0].length > base * .6) blobs(i => m[i] && mine(i) < 40, p => { if (p.length > base * .01 && count(p, i => rim[i]) > Math.sqrt(p.length) * .8 && far(tone(p), own) > 38) { let a = W, b = 0; for (const i of p) { a = Math.min(a, i % W); b = Math.max(b, i % W); } if (b - a > (x1 - x0) * .6) return; /* 横贯整件的是撞色腰头、下摆，是衣服自己的 */ junk.push(p); off += p.length; } });
    if (off < base * .2) for (const p of junk) for (const i of p) { cut[i] = 1; m[i] = 0; } else off = 0;
    for (let i = 0; i < N; i++) if (back[i]) m[i] = 1; t.area += add - off;
    return cut;
  }
  /* 精修的比快速抠的少了多少（0 到 1）。只算颜色也像同一件的，快速抠误带的腿、桌子少了不算；两张几乎不挨着，就是认成了别的东西，算全少了 */
  function lack(q, f) {
    const k = Math.min(1, 300 / Math.max(q.width, q.height)), W = Math.round(q.width * k), H = Math.round(q.height * k), a = pixels(q, W, H).data, b = pixels(f, W, H).data, gone = [[], [], []], kept = [[], [], []]; let all = 0, n = 0;
    for (let i = 0; i < W * H; i++) { const Q = a[i * 4 + 3] > 127, F = b[i * 4 + 3] > 127; if (Q) { all++; if (!F) n++; } if (Q && !F) for (let c = 0; c < 3; c++) gone[c].push(a[i * 4 + c]); if (F) for (let c = 0; c < 3; c++) kept[c].push(b[i * 4 + c]); }
    if (!all || !kept[0].length) return 1; if (!n) return 0; const mid = v => lab3(...v.map(x => x.sort((p, q) => p - q)[x.length >> 1])), x = mid(gone), y = mid(kept); return n > all * .9 ? 1 : Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) < 25 ? n / all : 0;
  }
  /* 从一张随手拍里找出上装、下装，要鞋的话再找鞋。opt.quick：用 4.4 MB 的快速版，在外面马上看；不带就是精修 */
  async function find(src, opt = {}) {
    tell = opt.tell || (() => {});
    /* 按照片原来的长宽比去认，不压成正方形：压扁以后衣摆会认糊 */
    const fit = Math.sqrt(344064 / (src.width * src.height)), to32 = v => Math.max(256, Math.round(v * fit / 32) * 32), S = to32(src.width), T = to32(src.height), d = pixels(src, S, T), D = d.data.slice(), [A, B, C, E, ...man] = await ask(opt.quick ? 'lite' : 'cloth', S, T, d.data);
    let [hair, limb, face] = man, rough = null, roughB = null, dress = null, feet = E; if (!hair) [rough, roughB, dress, feet, hair, limb, face] = await ask('lite', S, T, D.slice());
    const N = S * T, lab = new Uint8Array(N); let n = [0, 0, 0, 0], cy = [0, 0, 0, 0];
    for (let i = 0; i < N; i++) { const bg = 255 - A[i] - B[i] - C[i], m = Math.max(bg, A[i], B[i], C[i]); lab[i] = m === bg ? 0 : m === A[i] ? 1 : m === B[i] ? 2 : 3; n[lab[i]]++; cy[lab[i]] += i / S | 0; }
    let filled = false; if (!opt.split && !opt.want) { let who = 0; for (let i = 0; i < N; i++) if (face[i] > 127 || feet[i] > 127 || limb[i] > 127) who++;
      if (filled = fillup(lab, A, D, S, T, who > N * .006)) { n = [0, 0, 0, 0]; cy = [0, 0, 0, 0]; for (let i = 0; i < N; i++) { n[lab[i]]++; cy[lab[i]] += i / S | 0; } } }
    cy = cy.map((v, i) => v / Math.max(1, n[i]));
    /* 单独一件平铺、挂着的衣服：工具只见过穿在人身上的，常把一条裤子拆成“上衣”和“裤子”两半。先合成一件，再看是哪一类 */
    const solo = opt.split ? null : alone(lab, D, A, B, C, feet, hair, limb, face, S, T, opt); let kind1 = opt.want || '';
    if (solo) { kind1 = kind1 || (filled ? 'top' : solo.p > .5 ? 'bottom' : 'top'); const c = kind1 === 'top' ? 1 : 2, P = c === 1 ? A : B, Q = c === 1 ? B : A;
      if (!opt.quick) { /* 大工具偶尔把旁边的杂物当成另一类：只有一小块、颜色又差很多的，不并进来 */ const all = N - n[0], mid = j => { const v = [[], [], []]; for (let i = 0; i < N; i++) if (lab[i] === j) for (let k = 0; k < 3; k++) v[k].push(D[i * 4 + k]); return lab3(...v.map(a => a.sort((x, y) => x - y)[a.length >> 1] || 0)); }, m = [1, 2, 3].sort((x, y) => n[y] - n[x])[0], a = mid(m);
        for (const j of [1, 2, 3]) if (j !== m && n[j] && n[j] < all * .06) { const b = mid(j); if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 25) { for (let i = 0; i < N; i++) if (lab[i] === j) { lab[i] = A[i] = B[i] = C[i] = 0; n[0]++; } } } }
      for (let i = 0; i < N; i++) { P[i] = Math.min(255, P[i] + Q[i] + C[i]); Q[i] = C[i] = 0; if (lab[i]) lab[i] = c; } n = [n[0], 0, 0, 0]; n[c] = N - n[0]; cy = [0, 0, 0, 0]; }
    /* “整身”这一类：长外套、连衣裙归上装；下面的短裤归下装 */
    let to = 1; if (n[3] > N * .004) { if (n[1] > n[3] * .35 && cy[3] > cy[1] + T * .08) to = 2; else if (n[1] < N * .01 && n[2] < N * .01) to = 1; }
    const big = Math.max(src.width, src.height), k = Math.min(1, 1300 / big), W = Math.round(src.width * k), H = Math.round(src.height * k), out = {}; let over = null, share = 0;
    for (const [kind, c, P] of [['top', 1, A], ['bottom', 2, B]]) {
      if (kind1 && kind !== kind1) continue;
      const m = lab.map(v => v === c || (v === 3 && to === c) ? 1 : 0);
      const t = tidy(m, S, T, .12, i => { const r = D[i * 4], g = D[i * 4 + 1], b = D[i * 4 + 2]; return limb[i] > 50 && r > 50 && r > g * 1.12 && g > b * 1.02 && r - b > 18 && r - b < 130; }, P); if (t.area < N * .012) continue;
      const mine = rough && ((i) => (solo ? rough[i] + roughB[i] + dress[i] : (c === 1 ? rough[i] : roughB[i]) + (to === c ? dress[i] : 0))); let fix = null;
      if (mine) fix = recheck(t, D, mine, i => !kind1 && lab[i] && !m[i], S, T);
      const extra = accent(D, t.m, P, S, T, t.area, i => lab[i] && !m[i], opt.quick ? 11 : 4);
      if (opt.quick && extra.some(Boolean)) { /* 快速版认得粗，袖口和袖子之间常断开一条，接上 */ const all = Float32Array.from(t.m, (v, i) => v || extra[i] ? 1 : 0), fat = box(all, S, T, 9), by = grow(extra, S, T, 12), pal = grow(t.m, S, T, 12); for (let i = 0; i < N; i++) if (!all[i] && by[i] && pal[i] && fat[i] > .42 && P[i] + B[i] > 90) extra[i] = 1; }
      if (kind === 'top') { /* 长头发、手搭在衣服上：那一块照片里没有衣服，去掉就是个窟窿，照原样留着 */
        if (rough) inner(t.m, extra, rough, i => lab[i] === 2, S, T, 1); over = cover(t.m, extra, hair, limb, lab, S, T);
      } else { over = null; if (opt.quick) gap(t.m, D, P, S, T); else inner(t.m, extra, roughB, i => lab[i] === 1, S, T, .16); }
      const near = grow(t.m, S, T, 3), soft = new Uint8Array(N);
      for (let i = 0; i < N; i++) { const q = P[i] + (to === c ? C[i] : 0); soft[i] = fix && fix[i] ? 0 : extra[i] ? 255 : t.m[i] ? (m[i] ? Math.max(q, 200) : 255) : near[i] ? Math.min(q, 75) : 0; }
      if (over) { share = over.share; const rim = grow(over.m, S, T, 2); for (let i = 0; i < N; i++) if (over.m[i]) soft[i] = Math.max(soft[i], 175, hair[i], limb[i]); else if (rim[i] && !t.m[i] && !extra[i]) soft[i] = Math.max(soft[i], Math.min(85, hair[i])); }
      out[kind] = { cut: opt.quick ? cutout(src, soft, [S, T], W, H, .36, .3, false, 170) : cutout(src, soft, [S, T], W, H), area: t.area / N };
    }
    if (opt.shoe && opt.quick) {
      const m = Uint8Array.from(E, v => v > 127 ? 1 : 0); let any = 0; for (let i = 0; i < N; i++) any += m[i];
      if (any > N * .002) { const t = tidy(m, S, T, .2), near = grow(t.m, S, T, 2); out.shoe = { cut: cutout(src, E.map((v, i) => t.m[i] ? Math.max(170, v) : near[i] ? Math.min(100, v) : 0), [S, T], W, H), area: t.area / N }; }
    } else if (opt.shoe) {
      const q = 768 / big, PW = Math.max(32, Math.round(src.width * q / 32) * 32), PH = Math.max(32, Math.round(src.height * q / 32) * 32), [P] = await ask('person', PW, PH, pixels(src, PW, PH).data);
      let hem = 0; for (let i = 0; i < N; i++) if (lab[i] === 2 || lab[i] === 3) hem = Math.max(hem, i / S | 0);
      const lo = new Uint8Array(PW * PH); let m = new Uint8Array(PW * PH), any = 0, fn = 0; for (let i = 0; i < N; i++) if (feet[i] > 90) fn++; const fcap = fn > N * .0008 ? grow(Uint8Array.from(feet, v => v > 90 ? 1 : 0), S, T, Math.round(Math.max(S, T) * .03)) : null; /* 只留认出是脚的附近，小腿不要 */
      for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) { const sy = y / PH * T | 0, sx = x / PW * S | 0; if (sy < hem - T * .07 || lab[sy * S + sx] || P[y * PW + x] < 110 || (fcap && !fcap[sy * S + sx])) continue; m[y * PW + x] = 1; any++; }
      if (hem && any > PW * PH * .002) { const t = tidy(m, PW, PH, .2), near = grow(t.m, PW, PH, 2); for (let i = 0; i < lo.length; i++) lo[i] = t.m[i] ? Math.max(150, P[i]) : near[i] ? Math.min(110, P[i]) : 0; out.shoe = { cut: cutout(src, lo, [PW, PH], W, H), area: t.area / (PW * PH) }; }
    }
    /* 不参与遍历的附加信息：被头发和手挡住多少；画面里有没有脸和头发 */
    let head = 0; if (face) for (let i = 0; i < N; i++) if (face[i] > 127 || hair[i] > 127) head++;
    return Object.defineProperty(out, 'info', { value: { over: share, head: head / N, one: !!solo, both: !!solo && solo.both, sure: !solo || !!opt.want || Math.abs(solo.p - .5) > .3 } });
  }
  /* 画面里是不是只有一件衣服。穿着的一身：上下两块颜色不同，上面那块在下面那块的上方；或者看得到头、手、脚。都不是，就是一件。
     p 是像裤子的把握：看轮廓（中间有没有缝、长宽、腰和肩哪里宽）和工具自己投的票，用 186 件平铺的衣服定的 */
  function alone(lab, D, A, B, C, E, hair, limb, face, S, T, opt) {
    const N = S * T, u = new Uint8Array(N); let all = 0, t = 0, b = 0, man = 0; for (let i = 0; i < N; i++) { if (lab[i]) { all++; if (lab[i] === 2) b++; else t++; } man += (limb[i] > 153 ? 1 : 0) + (hair[i] > 153 || face[i] > 153 ? 1 : 0) + (E[i] > 153 ? 2 : 0); }
    if (all < N * .012) return null; man /= all; const both = Math.min(t, b) > all * .02; let two = false, over = 1;
    if (both) {
      const mid = c => { const v = [[], [], []]; for (let i = 0; i < N; i += 3) if (lab[i] && (lab[i] === 2) === c) for (let k = 0; k < 3; k++) v[k].push(D[i * 4 + k]); return lab3(...v.map(a => a.sort((x, y) => x - y)[a.length >> 1] || 0)); }, x = mid(false), y = mid(true), far = Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
      const at = (c, q) => { const n = (c ? b : t) * q; let s = 0; for (let y = 0; y < T; y++) { for (let x = 0; x < S; x++) { const v = lab[y * S + x]; if (v && (v === 2) === c) s++; } if (s >= n) return y; } return T; }, y0 = Math.min(at(false, 0.002), at(true, 0.002)), y1 = Math.max(at(false, 1), at(true, 1));
      over = (at(false, .9) - at(true, .1)) / Math.max(1, y1 - y0); two = Math.min(t, b) > all * .06 && far > 9 && over < .2;
    }
    if (!opt.solo && (opt.want ? (two && man > .015) || (both && over < .12 && man > .03) : two || man > (both && over >= .12 ? .09 : .03))) return null;
    /* 轮廓 */
    for (let i = 0; i < N; i++) u[i] = lab[i] ? 1 : 0; const m = tidy(u, S, T, .3).m; let x0 = S, x1 = 0, y0 = T, y1 = 0, area = 0, vote = 0, sum = 0; for (let i = 0; i < N; i++) if (m[i]) { const x = i % S, y = i / S | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); area++; vote += B[i]; sum += A[i] + B[i] + C[i]; }
    const w = x1 - x0, h = y1 - y0, row = f => Math.min(y1 - 1, y0 + h * f | 0) * S, span = f => { const o = row(f); let a = -1, z = -1; for (let x = x0; x < x1; x++) if (m[o + x]) { if (a < 0) a = x; z = x + 1; } return [a, z]; }, wide = f => { const [a, z] = span(f); return a < 0 ? 0 : (z - a) / w; };
    const slit = f => { const o = row(f), [a, z] = span(f), W = z - a; let best = 0, run = 0; if (a < 0) return 0; for (let x = a; x < z; x++) if (!m[o + x]) run++; else { if (run && x - run / 2 > a + W * .25 && x - run / 2 < a + W * .75) best = Math.max(best, run); run = 0; } return best / W; }, g = Array.from({ length: 16 }, (_, i) => slit(.3 + .67 * i / 15));
    const F = [g.filter(v => v > .02).length / 16, g.reduce((a, v) => a + v, 0) / 16, Math.min(3, h / w), wide(.03), wide(.12), wide(.25), wide(.5), wide(.92), area / (w * h), vote / Math.max(1, sum)];
    const z = LEG.reduce((a, [k, mu, sd], i) => a + k * (F[i] - mu) / sd, BIAS); return { p: 1 / (1 + Math.exp(-z)), both };
  }
  const LEG = [[1.25,0.313,0.359], [0.344,0.066,0.091], [-0.212,1.429,0.485], [0.224,0.44,0.237], [-0.367,0.736,0.149], [0.194,0.843,0.127], [1.177,0.751,0.163], [-0.069,0.741,0.188], [0.784,0.69,0.092], [2.129,0.375,0.368]], BIAS = 0.137; /* 每项：权重、平均、散布 */
  const lab3 = (...c) => { const [r, g, b] = c.map(v => { v /= 255; return v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }), f = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116, x = f((.4124 * r + .3576 * g + .1805 * b) / .95047), y = f(.2126 * r + .7152 * g + .0722 * b), z = f((.0193 * r + .1192 * g + .9505 * b) / 1.08883); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; };
  function hull(p) { p.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const half = l => { const o = []; for (const q of l) { while (o.length > 1 && (o[o.length - 1][0] - o[o.length - 2][0]) * (q[1] - o[o.length - 2][1]) - (o[o.length - 1][1] - o[o.length - 2][1]) * (q[0] - o[o.length - 2][0]) <= 0) o.pop(); o.push(q); } o.pop(); return o; }; return half(p).concat(half(p.slice().reverse())); }
  /* 小工具常把两条裤腿中间露出的背景也算成裤子：中间竖着一长条，颜色和裤子差很多，把握又低一点，就挖掉 */
  function gap(m, D, P, W, H) {
    let x0 = W, x1 = 0, y0 = H, y1 = 0; const v = [[], [], []]; for (let i = 0; i < W * H; i++) if (m[i]) { const x = i % W, y = i / W | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); if (P[i] > 252 && i % 3 === 0) for (let c = 0; c < 3; c++) v[c].push(D[i * 4 + c]); } if (v[0].length < 50) return;
    const w = x1 - x0, h = y1 - y0, mid = v.map(a => a.sort((p, q) => p - q)[a.length >> 1]), at = i => x0 + w * .28 < i % W && i % W < x1 - w * .28 && (i / W | 0) > y0 + h * .12, off = i => { let s = 0; for (let c = 0; c < 3; c++) s += (D[i * 4 + c] - mid[c]) ** 2; return s > 3 * 24 ** 2; };
    /* 从最没把握的地方开始，只往颜色一样的地方扩；裤子上的阴影是慢慢变暗的，不会被一起挖走 */
    const seen = new Uint8Array(W * H), st = []; for (let s = 0; s < W * H; s++) {
      if (seen[s] || !m[s] || P[s] > 205 || !at(s) || !off(s)) continue; const core = [s]; seen[s] = 1; st.push(s); while (st.length) { const i = st.pop(); for (const j of [i - 1, i + 1, i - W, i + W]) if (!seen[j] && m[j] && P[j] < 232 && at(j) && off(j)) { seen[j] = 1; core.push(j); st.push(j); } }
      let a = H, b = 0; const t = [0, 0, 0]; for (const i of core) { a = Math.min(a, i / W | 0); b = Math.max(b, i / W | 0); for (let c = 0; c < 3; c++) t[c] += D[i * 4 + c] / core.length; } if (b - a < h * .3) continue;
      const like = i => { let q = 0; for (let c = 0; c < 3; c++) q += (D[i * 4 + c] - t[c]) ** 2; return q < 3 * 20 ** 2; }, part = core.filter(like), got = new Uint8Array(W * H); if (part.length < core.length * .7) continue; for (const i of part) got[i] = 1; st.push(...part);
      while (st.length) { const i = st.pop(); for (const j of [i - 1, i + 1, i - W, i + W]) if (!got[j] && m[j] && P[j] < 253 && at(j) && off(j) && like(j)) { got[j] = seen[j] = 1; part.push(j); st.push(j); } } if (part.length < w * h * .2) for (const i of part) { m[i] = 0; P[i] = 0; }
    }
  }
  /* 敞开的外套里那件白 T：大工具有时当成背景。小工具说是上衣、左右两边都是衣服的，算进来。裤子只看腰这一截（挂着的吊牌、钱包），再往下是两腿之间 */
  function inner(m, extra, rough, not, W, H, part) {
    const f = new Uint8Array(W * H); let y0 = H, y1 = 0; for (let i = 0; i < W * H; i++) if (m[i]) { const y = i / W | 0; y0 = Math.min(y0, y); y1 = y; } for (let y = y0; y <= y0 + (y1 - y0) * part; y++) { let a = -1, b = -1; for (let x = 0; x < W; x++) if (m[y * W + x]) { if (a < 0) a = x; b = x; } for (let x = a + 1; x < b; x++) { const i = y * W + x; if (!m[i] && !extra[i] && !not(i) && rough[i] > 150) f[i] = 1; } }
    /* 大工具在边上犹豫的那一圈一起补，不留细缝 */ const by = grow(f, W, H, 2); for (let i = 0; i < f.length; i++) if (f[i] || (by[i] && !m[i] && rough[i] > 90)) extra[i] = 1;
  }
  /* 衣服外轮廓以内的头发，和四面有三面挨着衣服的手。光着的手臂垂在旁边不算 */
  function cover(m, extra, hair, limb, lab, W, H) {
    const N = W * H, all = Uint8Array.from(m, (v, i) => v || extra[i] ? 1 : 0), pts = []; let area = 0; for (let y = 0; y < H; y++) { let a = -1, b = 0; for (let x = 0; x < W; x++) if (all[y * W + x]) { if (a < 0) a = x; b = x; area++; } if (a >= 0) pts.push([a, y], [b, y]); } if (!area) return null;
    const q = hull(pts), L = new Float32Array(H).fill(1e9), R = new Float32Array(H).fill(-1); for (let i = 0; i < q.length; i++) { const [x0, y0] = q[i], [x1, y1] = q[(i + 1) % q.length], n = Math.max(1, Math.abs(y1 - y0)); for (let t = 0; t <= n; t++) { const y = Math.round(y0 + (y1 - y0) * t / n), x = x0 + (x1 - x0) * t / n; L[y] = Math.min(L[y], x); R[y] = Math.max(R[y], x); } }
    const f = new Uint8Array(N), inside = (x, y) => x >= L[y] && x <= R[y]; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!all[i] && lab[i] !== 2 && hair[i] > 110 && inside(x, y)) f[i] = 1; }
    const w = i => all[i] || f[i], reach = Math.round(Math.sqrt(area) * .45); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (all[i] || limb[i] < 110 || lab[i] === 2 || !inside(x, y)) continue; let s = 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let t = 1; t < reach; t++) { const u = x + dx * t, v = y + dy * t; if (u < 0 || v < 0 || u >= W || v >= H) break; if (w(v * W + u)) { s++; break; } } if (s > 2) f[i] = 2; }
    let sum = 0; for (let i = 0; i < N; i++) if (f[i]) sum++; if (sum < area * .012) return null;
    /* 头发和衣服之间的细缝合上 */
    const u = Uint8Array.from(all, (v, i) => v || f[i] ? 1 : 0), fat = grow(u, W, H, 3), out = grow(Uint8Array.from(fat, v => v ? 0 : 1), W, H, 3), by = grow(Uint8Array.from(f, v => v ? 1 : 0), W, H, 4), o = new Uint8Array(N); for (let i = 0; i < N; i++) o[i] = !all[i] && (f[i] || (by[i] && !out[i])) ? 1 : 0;
    return { m: o, share: sum / area };
  }
  /* 两只鞋中间可能露出一条地板，模型分不出来。先把“像是从外面连进来的颜色”记下，配成一双时（app.js 的 Pose.pair）再判断是不是真的 */
  function floor(t, C, Q) {
    const n = Q * Q, pts = [], got = new Uint8Array(n); for (let y = 0; y < Q; y++) { let a = -1, b = 0; for (let x = 0; x < Q; x++) if (t.m[y * Q + x]) { if (a < 0) a = x; b = x; } if (a >= 0) pts.push([a, y], [b, y]); } if (pts.length < 8) return got; const h = hull(pts), lim = Math.sqrt(t.area) * .09;
    const deep = new Uint8Array(n); for (let y = 0; y < Q; y++) for (let x = 0; x < Q; x++) { let ok = 1; for (let i = 0; i < h.length && ok; i++) { const [a, b] = h[i], [c, e] = h[(i + 1) % h.length]; if (((c - a) * (y - b) - (e - b) * (x - a)) / (Math.hypot(c - a, e - b) || 1) < lim) ok = 0; } deep[y * Q + x] = ok; }
    const by = grow(t.m, Q, Q, 2), gap = (i, j) => Math.hypot(C[i * 4] - C[j * 4], C[i * 4 + 1] - C[j * 4 + 1], C[i * 4 + 2] - C[j * 4 + 2]) / 1.732, st = []; for (let i = 0; i < n; i++) if (!t.m[i] && by[i] && deep[i]) st.push([i, i]);
    while (st.length) { const [i, s] = st.pop(), x = i % Q; for (const j of [x ? i - 1 : -1, x < Q - 1 ? i + 1 : -1, i - Q, i + Q]) if (j >= 0 && j < n && t.m[j] && !got[j] && deep[j] && gap(i, j) < 6.5 && gap(s, j) < 42) { got[j] = 1; st.push([j, s]); } } return got;
  }
  /* 单独拍的鞋：拿在手里、放在地上都行。先看整张，再凑近看一遍 */
  async function shoes(src, opt = {}) {
    tell = opt.tell || (() => {}); const Q = 320, big = Math.max(src.width, src.height), k = Math.min(1, 1300 / big), W = Math.round(src.width * k), H = Math.round(src.height * k);
    const see = async (x, y, w, h) => { const c = canvas(Q, Q), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(src, x, y, w, h, 0, 0, Q, Q); const px = g.getImageData(0, 0, Q, Q).data, C = px.slice(), [P] = await ask('thing', Q, Q, px), t = tidy(P.map(v => v > 225 ? 1 : 0), Q, Q, .22);
      /* 鞋口里的鞋垫颜色不一样，常被当成空的：四周被鞋围住、又有几分像鞋的，补上 */
      const seen = new Uint8Array(Q * Q), st = []; for (let i = 0; i < Q; i++) st.push(i, Q * (Q - 1) + i, i * Q, i * Q + Q - 1); while (st.length) { const i = st.pop(); if (seen[i] || t.m[i]) continue; seen[i] = 1; const x = i % Q; if (x) st.push(i - 1); if (x < Q - 1) st.push(i + 1); if (i >= Q) st.push(i - Q); if (i < Q * (Q - 1)) st.push(i + Q); } for (let i = 0; i < Q * Q; i++) if (!seen[i] && !t.m[i] && P[i] > 90) { t.m[i] = 1; t.area++; }
      return { P, t, C }; };
    let r = [0, 0, src.width, src.height], { P, t, C } = await see(...r); if (t.area < Q * Q * .01) return {};
    let x0 = Q, x1 = 0, y0 = Q, y1 = 0; for (let i = 0; i < Q * Q; i++) if (t.m[i]) { const x = i % Q, y = i / Q | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const m = 22, a = [Math.max(0, x0 - m), Math.max(0, y0 - m), Math.min(Q, x1 + m), Math.min(Q, y1 + m)]; if ((a[2] - a[0]) * (a[3] - a[1]) < Q * Q * .8) { const z = [a[0] / Q * src.width, a[1] / Q * src.height, (a[2] - a[0]) / Q * src.width, (a[3] - a[1]) / Q * src.height], n = await see(...z), was = t.area / (Q * Q) * src.width * src.height, now = n.t.area / (Q * Q) * z[2] * z[3]; if (now > was * .8 && now < was * 1.25) { r = z; P = n.P; t = n.t; C = n.C; } }
    const near = grow(t.m, Q, Q, 3), soft = P.map((v, i) => t.m[i] ? Math.max(200, v) : near[i] ? Math.min(v, 120) : 0), c = canvas(Q, Q), g = c.getContext('2d'), d = g.createImageData(Q, Q); for (let i = 0; i < Q * Q; i++) d.data[i * 4 + 3] = soft[i]; g.putImageData(d, 0, 0);
    const o = canvas(W, H), h = o.getContext('2d', { willReadFrequently: true }); h.imageSmoothingQuality = 'high'; h.drawImage(c, r[0] * k, r[1] * k, r[2] * k, r[3] * k); const s = h.getImageData(0, 0, W, H).data, mm = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) mm[i] = s[i * 4 + 3];
    const cut = cutout(src, mm, [W, H], W, H, .5, .3), f = floor(t, C, Q), e = canvas(W, H); for (let i = 0; i < Q * Q; i++) d.data[i * 4 + 3] = f[i] ? 255 : 0; g.putImageData(d, 0, 0); e.getContext('2d').drawImage(c, r[0] * k, r[1] * k, r[2] * k, r[3] * k); cut.floor = e;
    return { shoe: { cut, area: t.area / (Q * Q) } };
  }
  function grow(m, W, H, r) { const f = Float32Array.from(m), b = box(f, W, H, r), o = new Uint8Array(W * H); for (let i = 0; i < o.length; i++) o[i] = b[i] > .001 ? 1 : 0; return o; }
  /* 从一张胸口以上的照片里只留头、脖子和戴着的东西；衣服、背景、手都去掉 */
  async function head(src, opt = {}) {
    tell = opt.tell || (() => {}); const S = 512, big = Math.max(src.width, src.height), q = 768 / big, W0 = Math.max(32, Math.round(src.width * q / 32) * 32), H0 = Math.max(32, Math.round(src.height * q / 32) * 32), N = W0 * H0;
    const [A, B, C] = await ask('cloth', S, S, pixels(src, S, S).data), [P] = await ask('person', W0, H0, pixels(src, W0, H0).data);
    const wear = new Float32Array(N), m = new Uint8Array(N), all = i => Math.min(255, A[i] + B[i] + C[i]);
    for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) {
      const u = Math.max(0, Math.min(S - 1.001, (x + .5) / W0 * S - .5)), v = Math.max(0, Math.min(S - 1.001, (y + .5) / H0 * S - .5)), a = u | 0, b = v | 0, f = u - a, g = v - b, i = b * S + a, j = y * W0 + x;
      wear[j] = (all(i) * (1 - f) + all(i + 1) * f) * (1 - g) + (all(i + S) * (1 - f) + all(i + S + 1) * f) * g; m[j] = P[j] > 110 && wear[j] < 128 ? 1 : 0;
    }
    /* 头是靠上的那一大块；举着手机的手也是皮肤，但在下面或者小得多 */
    const id = new Int32Array(N), st = []; let best = 0, score = 0, n = 0;
    for (let i = 0; i < N; i++) if (m[i] && !id[i]) { n++; let k = 0, sy = 0; st.push(i); id[i] = n; while (st.length) { const p = st.pop(), x = p % W0; k++; sy += p / W0 | 0; for (const [t, ok] of [[p - 1, x > 0], [p + 1, x < W0 - 1], [p - W0, p >= W0], [p + W0, p < N - W0]]) if (ok && m[t] && !id[t]) { id[t] = n; st.push(t); } } const w = k * (1.25 - sy / k / H0); if (w > score) { score = w; best = n; } }
    for (let i = 0; i < N; i++) if (id[i] !== best) m[i] = 0;
    const t = tidy(m, W0, H0, .5); if (!best || t.area < N * .012) return null;
    const near = grow(t.m, W0, H0, 7), soft = new Uint8Array(N); for (let i = 0; i < N; i++) soft[i] = t.m[i] && !m[i] ? 255 : near[i] ? Math.min(P[i], 255 - wear[i]) : 0;
    /* 量头：从头顶往下，先变宽再在下巴收窄，收窄处是脖子，再变宽的地方是肩颈交界 */
    const span = (a, y, cx) => { let l = -1, r = -1; for (let x = 0; x < W0; x++) if (a[y * W0 + x]) { let e = x; while (e < W0 && a[y * W0 + e]) e++; if (cx == null ? e - x > r - l : x <= cx && e >= cx) { l = x; r = e; } x = e; } return r < 0 ? null : [l, r]; };
    let y0 = 0; while (y0 < H0 - 1 && !(span(t.m, y0) && span(t.m, y0)[1] - span(t.m, y0)[0] > 3)) y0++;
    let hw = 0, y = y0, e, jaw = 0; for (; y < H0; y++) { e = span(t.m, y); if (!e) break; const w = e[1] - e[0]; if (w > hw && !(hw && y - y0 > hw * 1.5)) hw = w; else if (y - y0 > hw * .95 && w < hw * .8) { jaw = y; break; } }
    /* 长头发会把头量宽，也会盖住脖子两侧。拿头顶和脸的颜色分开头发和皮肤，头发比脸宽出很多时，按脸宽和一般的比例来定 */
    const px = pixels(src, W0, H0).data, mid = (x0, x1, a, b) => { const v = []; for (let y = Math.max(0, a | 0); y < Math.min(H0, b); y++) for (let x = Math.max(0, x0 | 0); x < Math.min(W0, x1); x++) if (t.m[y * W0 + x]) { const i = (y * W0 + x) * 4; v.push([px[i], px[i + 1], px[i + 2]]); } v.sort((p, q) => p[0] + p[1] + p[2] - q[0] - q[1] - q[2]); return v[v.length >> 1]; }, gap = (i, v) => Math.hypot(px[i] - v[0], px[i + 1] - v[1], px[i + 2] - v[2]);
    const tip = span(t.m, Math.min(H0 - 1, Math.round(y0 + hw * .25))), fx = tip ? (tip[0] + tip[1]) / 2 : W0 / 2, hair = mid(fx - hw * .15, fx + hw * .15, y0 + hw * .05, y0 + hw * .15), skin = mid(fx - hw * .15, fx + hw * .15, y0 + hw * .5, y0 + hw * .8);
    if (hair && skin && Math.hypot(hair[0] - skin[0], hair[1] - skin[1], hair[2] - skin[2]) > 70) {
      const ya = Math.round(y0 + hw * .45), yb = Math.min(H0, Math.round(y0 + hw * .85)), face = x => { let k = 0, n = 0; if (x >= 0 && x < W0) for (let y = ya; y < yb; y++) { const i = y * W0 + x; if (t.m[i]) { n++; if (gap(i * 4, skin) < gap(i * 4, hair)) k++; } } return n > (yb - ya) * .3 && k > n * .5; };
      const edge = d => { let x = Math.round(fx), e = x; for (let miss = 0; miss < hw * .06 && x > 0 && x < W0; x += d) if (face(x)) { miss = 0; e = x; } else miss++; return e; }, l = edge(-1), u = edge(1), fw = u - l, fc = (l + u) / 2;
      if (fw > hw * .4 && fw * 1.42 < hw) { const w = Math.max(fw * 1.2, hw * .68); let sum = 0, cnt = 0; for (let y = Math.round(y0 + w * 1.25); y < Math.min(H0, y0 + w * 1.65); y++) for (let x = Math.max(0, Math.round(fc - w * .6)); x < Math.min(W0, fc + w * .6); x++) { const i = y * W0 + x; if (t.m[i] && gap(i * 4, skin) < gap(i * 4, hair)) { sum += x; cnt++; } }
        const nx = cnt > w * w * .03 ? sum / cnt : fc, a = W0 / src.width, kk = Math.min(1, 1300 / big) / a; return { cut: cutout(src, soft, [W0, H0], Math.round(src.width * Math.min(1, 1300 / big)), Math.round(src.height * Math.min(1, 1300 / big)), .14, .7, true), an: { x: nx * kk, y: (y0 + w * 1.74) * kk, w: w * kk, neck: w * .57 * kk, top: y0 * kk }, flat: y0 < 2 }; }
    }
    const last = Math.min(H0 - 1, Math.round(y0 + hw * 2.1)), body = Uint8Array.from(P, v => v > 110 ? 1 : 0); let nw = hw * .62, sy = y0 + hw * 1.72, cx = 0;
    if (jaw) {
      e = span(t.m, jaw); cx = (e[0] + e[1]) / 2; nw = hw; for (y = jaw; y < Math.min(last, jaw + hw * .7); y++) { e = span(body, y, cx); if (!e) break; const w = e[1] - e[0]; if (w < nw) { nw = w; cx = (e[0] + e[1]) / 2; } else if (w > nw * 1.4) break; } if (y > jaw) sy = y;
    } else { let s = 0, k = 0; for (y = y0; y < y0 + hw && y < H0; y++) { e = span(t.m, y); if (e) { s += (e[0] + e[1]) / 2; k++; } } cx = s / Math.max(1, k); }
    sy = Math.max(y0 + hw * 1.45, Math.min(y0 + hw * 2, sy)); nw = Math.max(hw * .45, Math.min(hw * .85, nw));
    const k = Math.min(1, 1300 / big), W = Math.round(src.width * k), H = Math.round(src.height * k), z = W / W0, zy = H / H0;
    return { cut: cutout(src, soft, [W0, H0], W, H, .14, .7, true), an: { x: cx * z, y: sy * zy, w: hw * z, neck: nw * z, top: y0 * zy }, flat: y0 < 2 };
  }
  /* 软边：头发丝、流苏这种细的东西，模型只给个大概。看每个点的颜色更像附近的它，还是更像附近的别的东西 */
  function wisp(im, p, W, H, r) {
    const w = Math.ceil(W / 2), h = Math.ceil(H / 2), n = w * h, D = im.data, c = [0, 1, 2].map(() => new Float32Array(n)), q = new Float32Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; let k = 0; for (let v = 0; v < 2; v++) for (let u = 0; u < 2; u++) { const X = x * 2 + u, Y = y * 2 + v; if (X >= W || Y >= H) continue; const j = Y * W + X; for (let t = 0; t < 3; t++) c[t][i] += D[j * 4 + t] / 255; q[i] += p[j]; k++; } for (let t = 0; t < 3; t++) c[t][i] /= k; q[i] /= k; }
    /* 附近（r 以内）它和别的东西各是什么颜色、有多杂；近处没有就看远一点 */
    const stat = test => {
      const m = q.map(v => test(v) ? 1 : 0), k = box(m, w, h, r), k2 = box(m, w, h, r * 3), mean = [], vari = [];
      for (const a of c) { const f = a.map((v, i) => v * m[i]), f2 = f.map((v, i) => v * a[i]), s = box(f, w, h, r), s2 = box(f2, w, h, r), S = box(f, w, h, r * 3), S2 = box(f2, w, h, r * 3), M = new Float32Array(n), V = new Float32Array(n); for (let i = 0; i < n; i++) { const near = k[i] > .04, d = Math.max(1e-6, near ? k[i] : k2[i]), u = (near ? s[i] : S[i]) / d; M[i] = u; V[i] = Math.max(0, (near ? s2[i] : S2[i]) / d - u * u) + .0009; } mean.push(M); vari.push(V); }
      return { mean, vari, has: k2 };
    };
    const F = stat(v => v > .8), B = stat(v => v < .12), o = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const j = y * W + x, i = (y >> 1) * w + (x >> 1), a = p[j]; if (a < .02 || a > .98 || F.has[i] < 1e-4 || B.has[i] < 1e-4) { o[j] = a; continue; }
      let e = 0; for (let t = 0; t < 3; t++) { const v = D[j * 4 + t] / 255, f = v - F.mean[t][i], g = v - B.mean[t][i], fv = F.vari[t][i], bv = B.vari[t][i]; e += g * g / bv - f * f / fv + Math.log(bv / fv); }
      const u = Math.min(.97, Math.max(.03, a)); o[j] = 1 / (1 + Math.exp(-(Math.log(u / (1 - u)) * 1.1 + Math.max(-7, Math.min(7, e * .35)))));
    }
    return o;
  }
  /* 从别人的照片、网上的截图里借造型：只拿头发和围巾，脸和衣服都不要。用 4.4 MB 的小工具 */
  async function style(src, opt = {}) {
    tell = opt.tell || (() => {}); const run = async s => { const k = Math.min(1, Math.sqrt(400000 / (s.width * s.height))), W = Math.max(32, Math.round(s.width * k)), H = Math.max(32, Math.round(s.height * k)); return { W, H, k, g: await ask('lite', W, H, pixels(s, W, H).data, { style: true }) }; };
    const face = ({ W, H, g }) => { const t = tidy(g[2].map(v => v > 128 ? 1 : 0), W, H, .9); if (t.area < 60) return null; const xs = []; let y0 = H, y1 = 0, w = 0; for (let y = 0; y < H; y++) { let l = -1, r = -1; for (let x = 0; x < W; x++) if (t.m[y * W + x]) { if (l < 0) l = x; r = x; xs.push(x); } if (l >= 0) { y0 = Math.min(y0, y); y1 = y; w = Math.max(w, r - l + 1); } } xs.sort((a, b) => a - b); return { x: (xs[xs.length * .02 | 0] + xs[xs.length * .98 | 0]) / 2, y0, y1, w }; };
    let a = await run(src), f = face(a); if (!f) return null;
    /* 照片里的人常常很小（截图尤其是），照着脸裁近了再认一遍 */
    const u = 1 / a.k, S = Math.max((f.y1 - f.y0) * u * .8, f.w * u), x0 = Math.max(0, Math.round(f.x * u - S * 3)), x1 = Math.min(src.width, Math.round(f.x * u + S * 3)), y0 = Math.max(0, Math.round(f.y0 * u - S * 1.4)), y1 = Math.min(src.height, Math.round(f.y1 * u + S * 5)), c = canvas(x1 - x0, y1 - y0); c.getContext('2d').drawImage(src, -x0, -y0);
    a = await run(c); f = face(a); if (!f) return null;
    const { W: w, H: h, g } = a, N = w * h, k = Math.min(1, 1300 / Math.max(c.width, c.height)), W = Math.round(c.width * k), H = Math.round(c.height * k), z = W / w, im = pixels(c, W, H), D = im.data, area = f.w * (f.y1 - f.y0), out = { face: { x: f.x * z, y0: f.y0 * z, y1: f.y1 * z, w: f.w * z } }, I = new Float32Array(W * H); for (let j = 0; j < I.length; j++) I[j] = (D[j * 4] * .3 + D[j * 4 + 1] * .59 + D[j * 4 + 2] * .11) / 255;
    for (const [i, name] of ['hair', 'scarf'].entries()) {
      const t = tidy(g[i].map(v => v > 128 ? 1 : 0), w, h, .06); if (t.area < area * (i ? .5 : .15)) continue; const other = g[1 - i];
      /* 往外放一点让软边去判断；围巾两侧放得少，下面放得多，流苏才留得住 */
      const near = grow(t.m, w, h, Math.max(3, Math.round(f.w * (i ? .05 : .12)))), soft = new Float32Array(N), drop = Math.round(f.w * .4); let low = 0; for (let j = 0; j < N; j++) if (t.m[j]) low = j / w | 0;
      for (let x = 0; x < w; x++) { let left = 0; for (let y = 0; y < h; y++) { const j = y * w + x; if (t.m[j]) left = y > low - f.w * .75 ? drop : 0; else if (left) left--; const by = near[j] || (i && left); soft[j] = by ? Math.max(g[i][j], t.m[j] ? 140 : 12) * (other[j] > 128 && !t.m[j] ? 0 : 1) : 0; } }
      const q = canvas(w, h), v = q.getContext('2d'), d = v.createImageData(w, h); for (let j = 0; j < N; j++) d.data[j * 4 + 3] = soft[j]; v.putImageData(d, 0, 0);
      const up = pixels(q, W, H).data, p = new Float32Array(W * H); for (let j = 0; j < p.length; j++) p[j] = up[j * 4 + 3] / 255;
      const m = hug(I, wisp(im, p, W, H, Math.max(4, Math.round(f.w * z * .1))), W, H, 2, 1e-3), al = m.map(v => Math.min(1, Math.max(0, (v - (i ? .32 : .2)) / (i ? .56 : .64))));
      /* 离得远的零碎去掉；里面的反光、深色格子不算洞，填实 */
      const solid = tidy(al.map(v => v > .45 ? 1 : 0), W, H, .012).m, rim = grow(solid.map(v => v ? 0 : 1), W, H, 4), keep = grow(solid, W, H, 3), o = new ImageData(new Uint8ClampedArray(D), W, H); for (let j = 0; j < al.length; j++) o.data[j * 4 + 3] = solid[j] && !rim[j] ? 255 : keep[j] ? 255 * al[j] : 0;
      defringe(o, W, H); const r = canvas(W, H); r.getContext('2d').putImageData(o, 0, 0); out[name] = r;
    }
    return out;
  }
  /* ───── 单独拍的小配饰：项链、眼镜、手表、帽子 ─────
     大件靠认主体（thing）；链子、镜框太细，认主体会糊成一片，所以再把底子的颜色算出来，
     和底子不一样的才是它。底子越素越准，nice 是底子有多干净（0 到 1），花底子上只能靠认主体 */
  function under(D, W, H, sal) {
    /* 底子：先用平滑的曲面（光从一边照过来），再把附近的软阴影、小起伏补上 */
    const k = Math.min(1, 240 / Math.max(W, H)), w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k)), n = w * h, c = [0, 1, 2].map(() => new Float32Array(n)), q = new Float32Array(n), m = new Float32Array(n);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = Math.min(h - 1, y * h / H | 0) * w + Math.min(w - 1, x * w / W | 0), j = y * W + x; for (let t = 0; t < 3; t++) c[t][i] += D[j * 4 + t]; q[i] = Math.max(q[i], sal[j]); m[i]++; }
    for (let i = 0; i < n; i++) for (let t = 0; t < 3; t++) c[t][i] /= m[i] || 1;
    const F = i => { const x = (i % w) / w * 2 - 1, y = (i / w | 0) / h * 2 - 1; return [1, x, y, x * x, x * y, y * y]; }, far = grow(q.map(v => v > .35 ? 1 : 0), w, h, 3);
    let co = null; const at = (t, f) => { let s = 0; for (let a = 0; a < 6; a++) s += co[t][a] * f[a]; return s; }, off = i => { const f = F(i); let s = 0; for (let t = 0; t < 3; t++) s += (c[t][i] - at(t, f)) ** 2; return Math.sqrt(s / 3); };
    const solve = (use, hold) => {
      for (let z = 0; z < 7; z++) {
        const A = Array.from({ length: 6 }, () => new Float64Array(9)); let k = 0; for (let i = 0; i < n; i++) if (use[i]) { const f = F(i); k++; for (let a = 0; a < 6; a++) { for (let b = 0; b < 6; b++) A[a][b] += f[a] * f[b]; for (let t = 0; t < 3; t++) A[a][6 + t] += f[a] * c[t][i]; } } if (k < 20) return null;
        for (let a = 1; a < 6; a++) A[a][a] += k * (a < 3 ? .002 : .02); for (let p = 0; p < 6; p++) { let r = p; for (let a = p + 1; a < 6; a++) if (Math.abs(A[a][p]) > Math.abs(A[r][p])) r = a; [A[p], A[r]] = [A[r], A[p]]; for (let a = 0; a < 6; a++) if (a !== p) { const v = A[a][p] / A[p][p]; for (let b = p; b < 9; b++) A[a][b] -= v * A[p][b]; } } co = [0, 1, 2].map(t => A.map((r, a) => r[6 + t] / r[a]));
        const e = []; for (let i = 0; i < n; i++) if (use[i]) e.push(off(i)); e.sort((a, b) => a - b); const lim = Math.min(26, Math.max(6, e[e.length * .55 | 0] * 2.6)); for (let i = 0; i < n; i++) use[i] = off(i) < lim && !(hold && far[i] && z < 3) ? 1 : 0;
      } return { use, co, n: use.reduce((a, b) => a + b, 0) };
    };
    /* 两个起点：主体以外的；整张里最多的那种颜色。哪个能解释更多画面就用哪个 */
    const bins = new Map(), bin = i => c.map(v => v[i] / 24 | 0).join(); for (let i = 0; i < n; i++) { const b = bin(i); bins.set(b, (bins.get(b) || 0) + 1); } const top = [...bins].sort((p, q) => q[1] - p[1])[0][0].split(',').map(v => v * 24 + 12);
    const tries = [solve(Uint8Array.from(far, v => v ? 0 : 1), true), solve(Uint8Array.from({ length: n }, (_, i) => Math.hypot(c[0][i] - top[0], c[1][i] - top[1], c[2][i] - top[2]) < 45 ? 1 : 0))].filter(Boolean).sort((p, q) => q.n - p.n); if (!tries.length) return null; co = tries[0].co; const use = tries[0].use;
    const f = Float32Array.from(use), r = Math.max(3, Math.round(w / 14)), W1 = box(f, w, h, r), B = [0, 1, 2].map(t => { const e = c[t].map((v, i) => use[i] ? v - at(t, F(i)) : 0), s = box(box(e, w, h, r), w, h, 2), g = box(W1, w, h, 2); return s.map((v, i) => at(t, F(i)) + (g[i] > .02 ? v / Math.max(.25, g[i]) : 0)); });
    /* 底子自己有多花：看原图里挨着的点差多少 */
    const e = []; for (let y = 0; y < H; y += 3) for (let x = 0; x < W; x += 3) { const i = Math.min(h - 1, y * h / H | 0) * w + Math.min(w - 1, x * w / W | 0); if (!use[i]) continue; const j = (y * W + x) * 4; e.push(Math.hypot(D[j] - B[0][i], D[j + 1] - B[1][i], D[j + 2] - B[2][i]) / 1.732); } e.sort((a, b) => a - b); const noise = e.length > 50 ? e[e.length * .85 | 0] : 40;
    const out = [0, 1, 2].map(() => new Float32Array(W * H)); for (let y = 0; y < H; y++) { const v = Math.max(0, Math.min(h - 1.001, (y + .5) * h / H - .5)), a = v | 0, g = v - a; for (let x = 0; x < W; x++) { const u = Math.max(0, Math.min(w - 1.001, (x + .5) * w / W - .5)), b = u | 0, f = u - b, i = a * w + b, j = y * W + x; for (let t = 0; t < 3; t++) { const p = B[t]; out[t][j] = (p[i] * (1 - f) + p[i + 1] * f) * (1 - g) + (p[i + w] * (1 - f) + p[i + w + 1] * f) * g; } } }
    return { B: out, noise, nice: Math.max(0, Math.min(1, (22 - noise) / 14)) };
  }
  async function salient(src, W, H) {
    const Q = 320, see = async (x, y, w, h) => { const c = canvas(Q, Q), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(src, x, y, w, h, 0, 0, Q, Q); const [P] = await ask('thing', Q, Q, g.getImageData(0, 0, Q, Q).data); return P; };
    let r = [0, 0, src.width, src.height], P = await see(...r), x0 = Q, x1 = 0, y0 = Q, y1 = 0, n = 0; for (let i = 0; i < Q * Q; i++) if (P[i] > 150) { const x = i % Q, y = i / Q | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); n++; }
    if (n > 40) { const m = 26, a = [Math.max(0, x0 - m), Math.max(0, y0 - m), Math.min(Q, x1 + m), Math.min(Q, y1 + m)]; if ((a[2] - a[0]) * (a[3] - a[1]) < Q * Q * .72) { r = [a[0] / Q * src.width, a[1] / Q * src.height, (a[2] - a[0]) / Q * src.width, (a[3] - a[1]) / Q * src.height]; P = await see(...r); } }
    const c = canvas(Q, Q), g = c.getContext('2d'), d = g.createImageData(Q, Q); for (let i = 0; i < Q * Q; i++) d.data[i * 4 + 3] = P[i]; g.putImageData(d, 0, 0); const o = canvas(W, H), h = o.getContext('2d', { willReadFrequently: true }), k = W / src.width; h.imageSmoothingQuality = 'high'; h.drawImage(c, r[0] * k, r[1] * k, r[2] * k, r[3] * k); const s = h.getImageData(0, 0, W, H).data; return Float32Array.from({ length: W * H }, (_, i) => s[i * 4 + 3] / 255);
  }
  /* 附近 r 以内最大的 */
  function most(a, W, H, r) { const t = new Float32Array(a.length), o = new Float32Array(a.length); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let m = 0; for (let u = Math.max(0, x - r); u <= Math.min(W - 1, x + r); u++) if (a[y * W + u] > m) m = a[y * W + u]; t[y * W + x] = m; } for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let m = 0; for (let v = Math.max(0, y - r); v <= Math.min(H - 1, y + r); v++) if (t[v * W + x] > m) m = t[v * W + x]; o[y * W + x] = m; } return o; }
  /* 一块一块连起来的，按大小记号 */
  function parts(m, W, H) { const id = new Int32Array(W * H), l = [null], st = []; for (let s = 0; s < id.length; s++) { if (!m[s] || id[s]) continue; const k = l.length, b = { n: 0, x0: W, x1: 0, y0: H, y1: 0 }; id[s] = k; st.push(s); while (st.length) { const i = st.pop(), x = i % W, y = i / W | 0; b.n++; b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y); for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) { const j = i + v * W + u; if (x + u >= 0 && x + u < W && j >= 0 && j < id.length && m[j] && !id[j]) { id[j] = k; st.push(j); } } } l.push(b); } return { id, l }; }
  /* 透明镜片后面透出来的镜腿不要：戴上以后从正面看不到它。镜框都贴着外轮廓，量出它有多粗，再往里就是镜片 */
  function clear(al, W, H) {
    const N = W * H, out = parts(Uint8Array.from(al, v => v < .06 ? 1 : 0), W, H), open = new Uint8Array(N); let sum = 0; for (let i = 0; i < N; i++) { const b = out.l[out.id[i]]; open[i] = b && (b.n > N * .1 || !b.x0 || !b.y0 || b.x1 === W - 1 || b.y1 === H - 1) ? 1 : 0; if (!open[i]) sum++; }
    const d = new Float32Array(N).fill(1e6); for (let i = 0; i < N; i++) if (open[i]) d[i] = 0; const pass = (i, j, w) => { if (d[j] + w < d[i]) d[i] = d[j] + w; };
    for (let y = 1; y < H; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; pass(i, i - 1, 1); pass(i, i - W, 1); pass(i, i - W - 1, 1.41); pass(i, i - W + 1, 1.41); } for (let y = H - 2; y >= 0; y--) for (let x = W - 2; x > 0; x--) { const i = y * W + x; pass(i, i + 1, 1); pass(i, i + W, 1); pass(i, i + W + 1, 1.41); pass(i, i + W - 1, 1.41); }
    /* 从外往里，每一圈有多少是实的。实的一下子变少的那一圈，就是镜框的里边 */
    const R = Math.round(Math.max(W, H) * .07), n = new Float64Array(R + 1), s = new Float64Array(R + 1); let deep = 0, see = 0; for (let i = 0; i < N; i++) { const k = Math.round(d[i]); if (d[i] > 0 && k <= R) { n[k]++; if (al[i] > .5) s[k]++; } if (d[i] > R * .8 && d[i] < 1e5) { deep++; if (al[i] < .3) see++; } }
    if (!deep || see < deep * .5) return; let r = 2; while (r < R && s[r] > n[r] * .42) r++; r = r * 1.15 + 1.5; for (let i = 0; i < N; i++) if (d[i] > r && d[i] < 1e5 && al[i] > .1) al[i] = Math.max(.07, al[i] * Math.max(0, 1 - (d[i] - r) / 1.5));
  }
  async function small(src, kind, opt = {}) {
    tell = opt.tell || (() => {}); const k = Math.min(1, 1300 / Math.max(src.width, src.height)), W = Math.round(src.width * k), H = Math.round(src.height * k), N = W * H, im = pixels(src, W, H), D = im.data, sal = await salient(src, W, H), U = under(D, W, H, sal), nice = U ? U.nice : 0;
    /* 和底子差多少。soft 记下“和底子一个色、只是暗一点”的地方：可能是影子，也可能是它自己平滑的一面 */
    const a = new Float32Array(N), soft = new Uint8Array(N); if (U) {
      const n = Math.max(3.5, U.noise), lum = Float32Array.from({ length: N }, (_, i) => D[i * 4] * .3 + D[i * 4 + 1] * .59 + D[i * 4 + 2] * .11), mean = box(lum, W, H, 2), det = box(lum.map((v, i) => Math.abs(v - mean[i])), W, H, 1), sharp = Math.max(3.5, U.noise * .9);
      for (let i = 0; i < N; i++) { const b = [U.B[0][i], U.B[1][i], U.B[2][i]], p = [D[i * 4], D[i * 4 + 1], D[i * 4 + 2]], bb = b[0] * b[0] + b[1] * b[1] + b[2] * b[2] + 300, t = (p[0] * b[0] + p[1] * b[1] + p[2] * b[2] + 300) / bb, e = Math.hypot(p[0] - t * b[0], p[1] - t * b[1], p[2] - t * b[2]), L = Math.sqrt(bb / 3), v = Math.hypot(e * 1.5, Math.abs(1 - t) * L * (t < 1 ? .9 : 1)) / n;
        a[i] = v * n; if (v > 1.9 && t > .34 && t < 1.1 && e < Math.max(n * 1.6, (1 - t) * L * .3) && det[i] < sharp) soft[i] = 1; }
      /* 半透明的边：和旁边它自己最实的地方比，差得少的就是混了底色 */ const peak = most(a, W, H, Math.max(2, Math.round(Math.max(W, H) / 260))); for (let i = 0; i < N; i++) { const lo = Math.max(n * 1.5, U.noise * 1.9), hi = Math.max(lo + n * 1.5, Math.min(52, peak[i] * .62)); a[i] = Math.max(0, Math.min(1, (a[i] - lo) / (hi - lo))); }
      /* 影子有一边是慢慢淡进底子的；自己的一面四周都有清楚的边 */
      const { id, l } = parts(soft, W, H), rim = new Float64Array(l.length), open = new Float64Array(l.length); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x, k = id[i]; if (k) for (const j of [i - 1, i + 1, i - W, i + W]) if (!id[j]) { rim[k]++; if (a[j] <= .15) open[k]++; } }
      for (let i = 0; i < N; i++) { const k = id[i]; if (k && open[k] > rim[k] * .12 && sal[i] < .72) a[i] = 0; }
    }
    let al = new Float32Array(N), big = 0;
    if (kind === 'neck' && nice > .15) {
      const m = Uint8Array.from(box(a, W, H, 1), (v, i) => v > .34 && a[i] > .3 ? 1 : 0), fat = grow(m, W, H, 1), { id, l } = parts(fat, W, H), w = l.map((b, i) => i ? { i, b, s: 0 } : null); for (let i = 0; i < N; i++) if (id[i]) w[id[i]].s += sal[i]; const o = w.slice(1).sort((p, q) => q.b.n * (.3 + q.s / q.b.n) - p.b.n * (.3 + p.s / p.b.n)), top = o[0]; if (!top) return null;
      const keep = new Uint8Array(l.length); for (const q of o) if (q === top || (q.b.n > top.b.n * .05 && q.s / q.b.n > .25)) keep[q.i] = 1; for (let i = 0; i < N; i++) al[i] = keep[id[i]] ? a[i] : 0;
      /* 珠子、吊坠中间和底子一个色的地方填实；链子围出来的大圈不填 */
      const hole = parts(Uint8Array.from(al, v => v > .35 ? 0 : 1), W, H), lim = Math.max(60, top.b.n * .035); for (let i = 0; i < N; i++) { const b = hole.l[hole.id[i]]; if (b && b.n < lim && b.x0 > 0 && b.y0 > 0 && b.x1 < W - 1 && b.y1 < H - 1) al[i] = 1; }
    } else {
      const solid = kind === 'glass' ? .34 : .5, c = Uint8Array.from(sal, v => Math.min(255, v * 255)), t = tidy(c.map(v => v > 128 ? 1 : 0), W, H, .6); if (t.area < N * .002) return null; big = t.area;
      const near = grow(t.m, W, H, Math.max(2, Math.round(Math.max(W, H) / 200))), o = cutout(src, c.map((v, i) => t.m[i] ? Math.max(200, v) : near[i] ? Math.min(v, 120) : 0), [W, H], W, H, solid, .3), d = o.getContext('2d').getImageData(0, 0, W, H).data; for (let i = 0; i < N; i++) al[i] = d[i * 4 + 3] / 255;
      if (nice > .15) {
        /* 素底子：漏掉的镜腿、表冠、帽檐补回来，多带的影子去掉 */
        const m = Uint8Array.from(a, (v, i) => v > .5 || al[i] > .6 && kind !== 'glass' ? 1 : 0), { id, l } = parts(m, W, H), hit = new Float64Array(l.length); for (let i = 0; i < N; i++) if (al[i] > .5) hit[id[i]]++; const reach = grow(t.m, W, H, Math.round(Math.max(W, H) * .05));
        for (let i = 0; i < N; i++) { const mine = id[i] && hit[id[i]] > l[id[i]].n * .25 && (kind === 'glass' || reach[i] || (kind === 'watch' && nice > .7)); if (kind === 'glass') al[i] = mine ? a[i] : al[i] * a[i]; else al[i] = Math.max(al[i], mine ? a[i] : 0); }
        if (kind === 'glass') { const hole = parts(Uint8Array.from(al, v => v > .35 ? 0 : 1), W, H); for (let i = 0; i < N; i++) { const b = hole.l[hole.id[i]]; if (b && b.x0 > 0 && b.y0 > 0 && b.x1 < W - 1 && b.y1 < H - 1 && b.n > 60) al[i] = Math.max(al[i], .07); } }
        if (kind === 'glass') clear(al, W, H);
      }
      if (kind !== 'glass') { /* 帽子、表面不会有窟窿 */ const hole = parts(Uint8Array.from(al, v => v > .5 ? 0 : 1), W, H); for (let i = 0; i < N; i++) { const b = hole.l[hole.id[i]]; if (b && b.x0 > 0 && b.y0 > 0 && b.x1 < W - 1 && b.y1 < H - 1 && b.n < big * .3) al[i] = 1; } }
    }
    /* 只留主体附近：玻璃台面上的倒影、支架、桌边缘，离主体都有一段距离 */
    { const on = Uint8Array.from(sal, v => v > .2 ? 1 : 0), R = Math.max(3, Math.round(Math.max(W, H) * .006)), near = box(grow(on, W, H, R), W, H, 2); const e = Math.round(Math.max(W, H) * .03); for (let i = 0; i < N; i++) { const x = i % W, y = i / W | 0; /* 主体被照片边切掉的地方，认主体的工具不准，不限 */ if (x > e && y > e && x < W - e && y < H - e) al[i] *= near[i]; } }
    /* 把混进来的底色去掉：已经知道底子是什么颜色，直接算回去 */
    for (let i = 0; i < N; i++) { const v = al[i]; if (kind === 'glass' && v > .02 && v < .075) D[i * 4] = D[i * 4 + 1] = D[i * 4 + 2] = 250; /* 镜片只留一点反光 */ else if (U && nice > .15 && v > .02 && v < .97) for (let t = 0; t < 3; t++) D[i * 4 + t] = Math.max(0, Math.min(255, (D[i * 4 + t] - (1 - v) * U.B[t][i]) / v)); D[i * 4 + 3] = v * 255; }
    if (!(U && nice > .15)) defringe(im, W, H); const o = canvas(W, H); o.getContext('2d').putImageData(im, 0, 0); return { cut: o, nice };
  }

  /* 打开网页就在后台把快速版准备好，拍的时候不用等 */
  const warm = () => ask('lite').then(() => true, () => false);
  const has = names => new Promise(ok => { const id = ++n; wait.set(id, [r => ok(!!r[0]), () => ok(false)]); try { worker().postMessage({ id, has: names }); } catch (e) { ok(false); } });
  return { find, lack, shoes, small, head, style, canvas, pixels, warm, has };
})();
