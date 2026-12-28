/* 自动校准：扶正、修拍摄角度、把光线调匀。只挪像素和明暗，不重画衣服。
   photo、cuts[k] 都是 ImageData 那样的 { data, width, height }，尺寸相同 */
const Level = (() => {
  'use strict';
  const D2R = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mid = a => { const s = a.slice().sort((x, y) => x - y), n = s.length; return n ? (s[(n - 1) >> 1] + s[n >> 1]) / 2 : 0; };

  /* ── 1. 背景里的竖线（门框、柜子、墙角）本来都该是直的，歪多少就是手机歪多少 ──
     线写成 x = a + b·y（原点在照片中心）。手机歪，b 全都一样；手机仰着或俯着拍，b 随 a 变 */
  function scene(photo, solid) {
    const k = 640 / Math.max(photo.width, photo.height), W = Math.round(photo.width * k), H = Math.round(photo.height * k), g = shrink(photo, W, H, (d, i) => d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11), no = shrink(solid, W, H, (d, i) => d[i + 3]);
    const block = blur(no, W, H, 5), BN = 61, BS = .01, AN = W + 80, votes = new Float32Array(BN * AN), pts = [];
    for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
      const i = y * W + x; if (block[i] > 2) continue; const gx = g[i + 1] - g[i - 1] + (g[i - W + 1] - g[i - W - 1] + g[i + W + 1] - g[i + W - 1]) / 2, gy = g[i + W] - g[i - W] + (g[i + W - 1] - g[i - W - 1] + g[i + W + 1] - g[i - W + 1]) / 2, m = Math.hypot(gx, gy);
      if (m < 14 || Math.abs(gy) > Math.abs(gx) * .36) continue; const q = Math.abs(gx); if (q < Math.abs(g[i] - g[i - 2]) * 1.0 && q < Math.abs(g[i + 2] - g[i])) continue; pts.push([x - W / 2, y - H / 2, -gy / gx, Math.min(1, m / 40)]);
    }
    for (const [x, y, b, w] of pts) for (let j = Math.max(0, Math.round((b - .07) / BS) + 30); j <= Math.min(BN - 1, Math.round((b + .07) / BS) + 30); j++) { const a = Math.round(x - (j - 30) * BS * y + AN / 2); if (a >= 0 && a < AN) votes[j * AN + a] += w; }
    const found = [], used = new Uint8Array(pts.length);
    for (let n = 0; n < 14; n++) {
      let best = 0, at = 0; for (let i = 0; i < votes.length; i++) if (votes[i] > best) { best = votes[i]; at = i; } if (best < H * .1) break;
      const j = at / AN | 0, a0 = at % AN - AN / 2, b0 = (j - 30) * BS, on = []; pts.forEach((p, i) => { if (!used[i] && Math.abs(p[0] - a0 - b0 * p[1]) < 2.2 && Math.abs(p[2] - b0) < .14) on.push(i); });
      let s = 0, sy = 0, sx = 0, yy = 0, xy = 0; const ys = new Set(); for (const i of on) { const [x, y, , w] = pts[i]; s += w; sy += w * y; sx += w * x; yy += w * y * y; xy += w * x * y; ys.add(y | 0); }
      const den = s * yy - sy * sy, b = den > 1 ? (s * xy - sy * sx) / den : b0, a = (sx - b * sy) / Math.max(1e-6, s);
      for (const i of on) { used[i] = 1; const [x, y, c, w] = pts[i]; for (let t = Math.max(0, Math.round((c - .07) / BS) + 30); t <= Math.min(BN - 1, Math.round((c + .07) / BS) + 30); t++) { const q = Math.round(x - (t - 30) * BS * y + AN / 2); if (q >= 0 && q < AN) votes[t * AN + q] -= w; } }
      for (let d = -2; d < 3; d++) votes[clamp(at + d, 0, votes.length - 1)] = 0; if (ys.size > H * .12 && Math.abs(b) < .28) found.push({ a, b, n: ys.size });
    }
    /* 找一组 b = r + p·a 能解释最多的竖线；书、桌角那些斜的会被甩掉 */
    let top = null; const lim = .14 / (H / 2), fit = (r, p) => found.reduce((s, l) => s + (Math.abs(l.b - r - p * l.a) < .013 ? l.n : 0), 0) - Math.abs(r) * H * .6 - Math.abs(p) * H * H * .12;
    for (const l of found) { const c = [[l.b, 0]]; for (const m of found) if (Math.abs(m.a - l.a) > W * .22) { const p = (m.b - l.b) / (m.a - l.a); c.push([l.b - p * l.a, p]); } for (const [r, p] of c) if (Math.abs(p) < lim * 2.2 && Math.abs(r) < .25) { if (Math.abs(p) >= lim) { /* 俯拍得很厉害：要左右两边好几条线都对得上才信 */ const q = found.filter(l => Math.abs(l.b - r - p * l.a) < .013).map(l => l.a); if (q.length < 4 || Math.max(...q) - Math.min(...q) < W * .55) continue; } const s = fit(r, p); if (!top || s > top.s) top = { s, r, p }; } }
    const own = top ? found.filter(l => Math.abs(l.b - top.r - top.p * l.a) < .013) : [], len = own.reduce((s, l) => s + l.n, 0), wide = own.length ? Math.max(...own.map(l => l.a)) - Math.min(...own.map(l => l.a)) : 0;
    if (!top || len < H * .45) return { r: 0, p: 0, lines: found, sure: false };
    return { r: top.r, p: wide > W * .22 && own.length > 1 ? clamp(top.p, -lim, lim) * k : 0, lines: found, own: own.length, sure: own.length > 1 };
  }
  function shrink(im, W, H, f) { const o = new Float32Array(W * H), sx = im.width / W, sy = im.height / H, d = im.data; for (let y = 0; y < H; y++) { const y0 = y * sy | 0, y1 = Math.max(y0 + 1, Math.min(im.height, (y + 1) * sy | 0)); for (let x = 0; x < W; x++) { const x0 = x * sx | 0, x1 = Math.max(x0 + 1, Math.min(im.width, (x + 1) * sx | 0)); let s = 0; for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) s += f(d, (v * im.width + u) * 4); o[y * W + x] = s / ((y1 - y0) * (x1 - x0)); } } return o; }
  function blur(a, W, H, r) { const t = new Float32Array(W * H), o = new Float32Array(W * H); for (let y = 0; y < H; y++) { let s = 0, k = 0; const q = y * W; for (let x = -r; x < W; x++) { if (x + r < W) { s += a[q + x + r]; k++; } if (x - r - 1 >= 0) { s -= a[q + x - r - 1]; k--; } if (x >= 0) t[q + x] = s / k; } } for (let x = 0; x < W; x++) { let s = 0, k = 0; for (let y = -r; y < H; y++) { if (y + r < H) { s += t[(y + r) * W + x]; k++; } if (y - r - 1 >= 0) { s -= t[(y - r - 1) * W + x]; k--; } if (y >= 0) o[y * W + x] = s / k; } } return o; }

  /* ── 2. 衣服自己的中线：左右对称的那条线；有拉链、门襟就以它为准 ── */
  function axis(M, L, W, H, kind) {
    let x0 = W, x1 = 0, y0 = H, y1 = 0; const px = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (M[y * W + x] > .5) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); px.push(x, y); }
    const bw = x1 - x0, bh = y1 - y0, cy = y0 + bh * (kind === 'top' ? .3 : .25), low = kind === 'top' ? y0 + Math.min(bh, bw * .8) : y1, at = (x, y) => { x = Math.round(x); y = Math.round(y); return x >= 0 && y >= 0 && x < W && y < H && M[y * W + x] > .5 ? 1 : 0; };
    const score = (t, cx) => { const c = Math.cos(2 * t), s = Math.sin(2 * t); let hit = 0, all = 0; for (let i = 0; i < px.length; i += 6) { const x = px[i], y = px[i + 1]; if (y > low) continue; const w = kind === 'top' ? 1.6 - (y - y0) / bh : 1, dx = x - cx, dy = y - cy; /* 以过 (cx,cy)、倾角 t 的直线做镜像 */ hit += w * at(cx - dx * c - dy * s, cy - dx * s + dy * c); all += w; } return hit / all; };
    let best = [-1, 0, 0]; const mx = (x0 + x1) / 2; for (let d = -16; d <= 16; d += 2) for (let q = -.16; q <= .161; q += .02) { const v = score(d * D2R, mx + q * bw) - Math.abs(d) * .0012; if (v > best[0]) best = [v, d, mx + q * bw]; }
    for (const [ds, qs] of [[1, .01], [.5, .005], [.25, .0025]]) { const [, d0, c0] = best; for (let i = -2; i < 3; i++) for (let j = -2; j < 3; j++) { const d = d0 + i * ds, c = c0 + j * qs * bw, v = score(d * D2R, c) - Math.abs(d) * .0012; if (v > best[0]) best = [v, d, c]; } }
    let [sym, deg, cx] = best, line = null;
    if (kind === 'top' && L) { /* 拉链、门襟：中间一条长竖线 */
      const BS = .01, R = Math.round(bw * .13), VN = 2 * R + 1, votes = new Float32Array(45 * VN), rows = Array.from({ length: 45 * VN }, () => null), b0 = Math.tan(-deg * D2R); let ry0 = Math.round(y0 + bh * .22), ry1 = Math.round(y1 - bh * .06), n = ry1 - ry0;
      for (let y = ry0; y < ry1; y++) for (let x = 2; x < W - 2; x++) { const i = y * W + x; if (M[i - 2] < .5 || M[i + 2] < .5 || Math.abs(x - cx - b0 * (y - cy)) > R * 1.6) continue; const gx = L[i + 1] - L[i - 1], gy = L[i + W] - L[i - W]; if (Math.abs(gx) < 2.5 || Math.abs(gy) > Math.abs(gx) * .8) continue; for (let j = 0; j < 45; j++) { const b = b0 + (j - 22) * BS, v = Math.round(x - b * (y - cy) - cx) + R; if (v >= 0 && v < VN) { const q = j * VN + v; (rows[q] || (rows[q] = new Uint8Array(H)))[y] = 1; } } }
      let bs = 0; for (let j = 0; j < 45; j++) for (let v = 1; v < VN - 1; v++) { const q = j * VN + v; if (!rows[q]) continue; let c = 0; for (let y = ry0; y < ry1; y++) if (rows[q][y] || (rows[q - 1] && rows[q - 1][y]) || (rows[q + 1] && rows[q + 1][y])) c++; votes[q] = c / n; if (votes[q] - Math.abs(j - 22) * .002 > bs) { bs = votes[q] - Math.abs(j - 22) * .002; line = { b: b0 + (j - 22) * BS, x: cx + v - R, fill: votes[q] }; } }
      /* 精修：取支持最多的一束的平均 */
      if (line) { let s = 0, sb = 0, sx = 0; for (let j = 0; j < 45; j++) for (let v = 1; v < VN - 1; v++) { const q = j * VN + v; if (votes[q] > line.fill * .93) { const w = votes[q] ** 2; s += w; sb += w * (b0 + (j - 22) * BS); sx += w * (cx + v - R); } } line.b = sb / s; line.x = sx / s; }
      if (!line || line.fill < .86 || Math.abs(Math.atan(line.b) / D2R + deg) > 9) line = null; else { deg = -Math.atan(line.b) / D2R; cx = line.x; }
    }
    return { deg, cx, cy, sym, line, box: { x0, x1, y0, y1 } };
  }
  /* 中线扶正以后，肩膀和下摆还斜着多少 */
  function slopes(M, W, H, cx, b) {
    const w = b.x1 - b.x0, tp = x => { x = Math.round(x); if (x < 0 || x >= W) return -1; for (let y = b.y0; y <= b.y1; y++) if (M[y * W + x] > .5) return y; return -1; }, bt = x => { x = Math.round(x); if (x < 0 || x >= W) return -1; for (let y = b.y1; y >= b.y0; y--) if (M[y * W + x] > .5) return y; return -1; }, two = (f, a, z) => { const v = []; for (let d = a * w; d < z * w; d++) { const l = f(cx - d), r = f(cx + d); if (l >= 0 && r >= 0) v.push((r - l) / (2 * d)); } return mid(v); };
    let ys = []; for (let d = .2 * w; d < .34 * w; d++) { const l = tp(cx - d), r = tp(cx + d); if (l >= 0 && r >= 0) ys.push((l + r) / 2); } const hy = []; for (let d = 0; d < .2 * w; d++) { const l = bt(cx - d), r = bt(cx + d); if (l >= 0 && r >= 0) hy.push((l + r) / 2); }
    return { sh: two(tp, .17, .34), hem: two(bt, .1, .22), ys: mid(ys), yh: mid(hy) };
  }

  /* 有没有侧身：领口最低点到两边肩膀的距离，正面差不多，侧身会一边长一边短 */
  function facing(M, W, b) {
    const w = b.x1 - b.x0, m = (b.x0 + b.x1) / 2, a = Math.round(m - w * .3), z = Math.round(m + w * .3), t = []; for (let x = a; x <= z; x++) { let y = b.y0; while (y < b.y1 && M[y * W + x] <= .5) y++; t.push(y); }
    let best = 0, at = 0; const L = [], R = []; t.forEach((v, i) => { L[i] = Math.min(v, i ? L[i - 1] : 1e9); }); for (let i = t.length - 1; i >= 0; i--) R[i] = Math.min(t[i], i < t.length - 1 ? R[i + 1] : 1e9); t.forEach((v, i) => { const d = v - Math.max(L[i], R[i]); if (d > best) { best = d; at = i; } }); if (best < w * .025) return 1;
    let i0 = at, i1 = at; const low = t[at] - best * .15; while (i0 > 0 && t[i0 - 1] >= low) i0--; while (i1 < t.length - 1 && t[i1 + 1] >= low) i1++; const n = a + (i0 + i1) / 2, y = Math.min(b.y1, Math.round(b.y0 + w * .3)); let l = b.x0, r = b.x1; while (l < n && M[y * W + l] <= .5) l++; while (r > n && M[y * W + r] <= .5) r--; const p = n - l, q = r - n; return Math.min(p, q) / Math.max(1, p, q);
  }

  /* ── 3. 把所有改动合成一次取样，照片只重采样一次，不会糊 ── */
  function make(S, G, W, H) { /* 返回：校准后坐标 → 原照片坐标（都以照片中心为原点） */
    const t = Math.atan(S.r), c = Math.cos(t), s = Math.sin(t), p = S.p, gt = G ? G.deg * D2R : 0, gc = Math.cos(gt), gs = Math.sin(gt);
    return (x, y) => {
      if (G) { if (G.lv) { const f = clamp((y - G.lv.ys) / Math.max(1, G.lv.yh - G.lv.ys), -.3, 1.15); y += (x - G.cx) * (G.lv.sh + (G.lv.hem - G.lv.sh) * f); } const dx = x - G.cx, dy = y - G.cy; x = G.cx + dx * gc - dy * gs; y = G.cy + dx * gs + dy * gc; }
      const q = 1 - p * y, X = x / q, Y = y / q; return [X * c + Y * s, -X * s + Y * c];
    };
  }
  function warp(im, back, W, H, pad) {
    const w = im.width, h = im.height, d = im.data, OW = W + 2 * pad, OH = H + 2 * pad, o = new Uint8ClampedArray(OW * OH * 4);
    for (let y = 0; y < OH; y++) for (let x = 0; x < OW; x++) {
      const [u, v] = back(x - pad - W / 2, y - pad - H / 2), sx = u + w / 2, sy = v + h / 2; if (sx < -1 || sy < -1 || sx > w || sy > h) continue; const a = Math.floor(sx), b = Math.floor(sy), fx = sx - a, fy = sy - b; let A = 0, R = 0, g = 0, B = 0;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const X = a + i, Y = b + j; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const q = (Y * w + X) * 4, m = (i ? fx : 1 - fx) * (j ? fy : 1 - fy) * d[q + 3]; A += m; R += m * d[q]; g += m * d[q + 1]; B += m * d[q + 2]; }
      const q = (y * OW + x) * 4; if (A > .5) { o[q] = R / A; o[q + 1] = g / A; o[q + 2] = B / A; o[q + 3] = A; }
    } return { data: o, width: OW, height: OH };
  }

  /* ── 4. 光线：一边亮一边暗的抹平，褶子的反光收一收；颜色和花纹不动 ── */
  function light(im, opt = {}) {
    const W = im.width, H = im.height, k = Math.min(1, 420 / Math.max(W, H)), w = Math.round(W * k), h = Math.round(H * k), n = w * h, d = im.data, A = shrink(im, w, h, (p, i) => p[i + 3] / 255), ch = [0, 1, 2].map(c => shrink(im, w, h, (p, i) => p[i + c] * p[i + 3] / 255)), L = new Float32Array(n), a = new Float32Array(n), b = new Float32Array(n);
    for (let i = 0; i < n; i++) if (A[i] > .05) { const v = lab(ch[0][i] / A[i], ch[1][i] / A[i], ch[2][i] / A[i]); L[i] = v[0]; a[i] = v[1]; b[i] = v[2]; }
    const m = A.map(v => v > .6 ? 1 : 0), size = Math.sqrt(m.reduce((s, v) => s + v, 0)), avg = (f, r) => { const t = blur(blur(f.map((v, i) => v * m[i]), w, h, r), w, h, r), q = blur(blur(m, w, h, r), w, h, r); return t.map((v, i) => q[i] > 1e-4 ? v / q[i] : 0); };
    /* 整体的明暗坡度：用平面拟合，只看主体颜色，免得把花纹当成影子 */
    const mL = mid([...L].filter((_, i) => m[i])), S = Array.from({ length: 3 }, () => [0, 0, 0, 0]); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!m[i] || Math.abs(L[i] - mL) > 16) continue; const v = [1, (x - w / 2) / size, (y - h / 2) / size]; for (let r = 0; r < 3; r++) { for (let c = 0; c < 3; c++) S[r][c] += v[r] * v[c]; S[r][3] += v[r] * L[i]; } }
    const [, gx, gy] = solve(S), slope = Math.hypot(gx, gy), cut = slope ? Math.min(.75, 9 / slope) : 0;
    /* 褶子：中等大小的明暗起伏。颜色跟着变的是花纹，差得特别多的也是花纹，都不碰 */
    const fine = avg(L, 2), wide = avg(L, Math.max(5, Math.round(size * .075))), fa = avg(a, 2), fb = avg(b, 2), wa = avg(a, Math.max(5, Math.round(size * .075))), wb = avg(b, Math.max(5, Math.round(size * .075))), off = new Float32Array(n), soft = opt.soft == null ? .45 : opt.soft;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (A[i] < .05) continue; const e = fine[i] - wide[i], c = Math.hypot(fa[i] - wa[i], fb[i] - wb[i]), keep = Math.exp(-((c / 7) ** 2)) * Math.exp(-((e / 24) ** 2)); off[i] = -soft * e * keep - cut * (gx * (x - w / 2) / size + gy * (y - h / 2) / size); }
    const smooth = avg(off, 1), o = new Uint8ClampedArray(d);
    for (let y = 0; y < H; y++) { const v = clamp((y + .5) * k - .5, 0, h - 1.001), y0 = v | 0, fy = v - y0; for (let x = 0; x < W; x++) { const q = (y * W + x) * 4; if (!d[q + 3]) continue; const u = clamp((x + .5) * k - .5, 0, w - 1.001), x0 = u | 0, fx = u - x0, i = y0 * w + x0, dL = (smooth[i] * (1 - fx) + smooth[i + 1] * fx) * (1 - fy) + (smooth[i + w] * (1 - fx) + smooth[i + w + 1] * fx) * fy; const Y = LIN[d[q]] * .2126 + LIN[d[q + 1]] * .7152 + LIN[d[q + 2]] * .0722, l = Lof(Y), t = Yof(Math.max(0, l + dL)), g = (t + .0025) / (Y + .0025); for (let c = 0; c < 3; c++) o[q + c] = SRGB(LIN[d[q + c]] * g); } }
    return { data: o, width: W, height: H, slope };
  }
  /* ── 熨平（精修才做）：布面的深浅分三层，身体起伏留着，褶子收掉，布纹留着。
     图案、拉链、徽章、口袋边这些不是褶子，原样不动 ── */
  function iron(im, zip, force = 1, dk) {
    const W = im.width, H = im.height, k = Math.min(1, 760 / (im.full || Math.max(W, H))), w = Math.round(W * k), h = Math.round(H * k), n = w * h, d = im.data, A = shrink(im, w, h, (p, i) => p[i + 3] / 255), ch = [0, 1, 2].map(c => shrink(im, w, h, (p, i) => p[i + c] * p[i + 3] / 255)), L = new Float32Array(n), a = new Float32Array(n), b = new Float32Array(n);
    for (let i = 0; i < n; i++) if (A[i] > .05) { const v = lab(ch[0][i] / A[i], ch[1][i] / A[i], ch[2][i] / A[i]); L[i] = v[0]; a[i] = v[1]; b[i] = v[2]; }
    const m = A.map(v => v > .5 ? 1 : 0), size = Math.sqrt(m.reduce((s, v) => s + v, 0)), wt = {}, avg = (f, r) => { const t = blur(blur(f.map((v, i) => v * m[i]), w, h, r), w, h, r), q = wt[r] || (wt[r] = blur(blur(m, w, h, r), w, h, r)); return t.map((v, i) => q[i] > 1e-4 ? v / q[i] : 0); }, R = f => Math.max(1, Math.round(size * f));
    /* 哪些地方不能动 */
    const L1 = avg(L, 1), L4 = avg(L, R(.012)), a4 = avg(a, R(.05)), b4 = avg(b, R(.05)), a1 = avg(a, 1), b1 = avg(b, 1), hard = new Float32Array(n);
    for (let i = 0; i < n; i++) { if (!m[i]) continue; const c = Math.hypot(a1[i] - a4[i], b1[i] - b4[i]), e = Math.abs(L[i] - L4[i]); hard[i] = clamp((c - 6) / 6, 0, 1) + clamp((e - 15) / 8, 0, 1); }
    const fat = blur(hard.map(v => Math.min(1, v)), w, h, R(.012)), keep = blur(fat.map(v => clamp((v - .1) / .16, 0, 1)), w, h, R(.008));
    if (zip != null) { const x0 = zip * k, r = size * .02; for (let y = 0; y < h; y++) for (let x = Math.max(0, Math.floor(x0 - 2 * r)); x < Math.min(w, x0 + 2 * r); x++) { const v = clamp(2 - Math.abs(x - x0) / r, 0, 1); keep[y * w + x] = Math.max(keep[y * w + x], v); } }
    /* 褶子：按明暗分档再抹匀，毛领和衣身、藏青边和格子这种两块颜色不会互相串 */
    const free = m.map((v, i) => v * (1 - clamp(keep[i], 0, 1)) + v * .002), S = 17, lo = Math.floor(L1.reduce((q, v, i) => m[i] ? Math.min(q, v) : q, 100) / S), hi = Math.ceil(L1.reduce((q, v, i) => m[i] ? Math.max(q, v) : q, 0) / S), r = R(.07), top = new Float32Array(n), bot = new Float32Array(n);
    const Lw = avg(L, R(.02));
    /* 格子、条纹：细小的明暗起伏到处都是，那是花色不是皱褶。只收大起伏，格子的深浅一点不动 */
    let fine = 0, all = 0; for (let i = 0; i < n; i++) if (m[i] && keep[i] < .5) { all++; if (Math.abs(L[i] - Lw[i]) > 3) fine++; } const pat = step(fine / (all || 1), .42, .62);
    for (let g = lo; g <= hi; g++) {
      const c = g * S, wv = new Float32Array(n), ww = new Float32Array(n);
      for (let i = 0; i < n; i++) if (m[i]) { const q = Math.exp(-(((Lw[i] - c) / (S * 1.15)) ** 2)) * free[i]; ww[i] = q; wv[i] = q * L1[i]; }
      const v = blur(blur(wv, w, h, r), w, h, r), q = blur(blur(ww, w, h, r), w, h, r);
      for (let i = 0; i < n; i++) if (m[i]) { const t = Math.max(0, 1 - Math.abs(Lw[i] / S - g)); if (t && q[i] > 1e-7) { top[i] += t * v[i] / q[i]; bot[i] += t; } }
    }
    const off = new Float32Array(n);
    for (let i = 0; i < n; i++) { if (!bot[i]) continue; const base = top[i] / bot[i], tex = (L[i] - L1[i]) * (1 - pat), mid = L1[i] + (Lw[i] - L1[i]) * pat - base, dim = dk ? dk.keep[Math.min(dk.h - 1, ((i / w | 0) + .5) * dk.h / h | 0) * dk.w + Math.min(dk.w - 1, (i % w + .5) * dk.w / w | 0)] : 0, fold = (mid - mid / (1 + Math.abs(mid) / 2.2)) * force * (1 - dim * Math.exp(-((mid / 2.5) ** 2))) * Math.exp(-((mid / 34) ** 2)) + tex * .85 * force * (1 - Math.exp(-((tex / 3.5) ** 2))); off[i] = -fold * (1 - clamp(keep[i], 0, 1)); }
    return Object.assign(shade(im, off, w, h, k), { pat });
  }
  const step = (v, a, b) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
  /* 上衣正面的范围：领口以下；胸口宽一些，往下收到袖子里侧 */
  function panel(m, w, h, cx, size) {
    let x0 = w, x1 = 0, y1 = 0; for (let i = 0; i < m.length; i++) if (m[i]) { const x = i % w; if (x < x0) x0 = x; if (x > x1) x1 = x; y1 = i / w | 0; }
    const c = Math.round(clamp(cx, x0, x1)), bw = x1 - x0, F = new Float32Array(w * h); let y0 = 0; while (y0 < h && !m[y0 * w + c]) y0++;
    for (let y = y0; y <= y1; y++) { const f = step(y, y0, y0 + size * .035) * (1 - .85 * step(y, y1 - size * .17, y1 - size * .11)), t = step(y, y0 + size * .22, y0 + size * .4), hw = bw * (.4 - .1 * t); for (let x = x0; x <= x1; x++) if (m[y * w + x]) F[y * w + x] = f * (1 - step(Math.abs(x - c), hw - bw * .06, hw)); }
    return F;
  }
  /* ── 正面（精修才做，只管上衣胸腹这一块）：大起伏留着，褶子连同它带的偏色一起抹平，
     布纹留着；图案、徽章带底布、拉链、长缝线不动。满身格子条纹的衣服不做 ── */
  function front(im, cx, zip, force = 1, ori) {
    const W = im.width, H = im.height, k = Math.min(1, 1100 / (im.full || Math.max(W, H))), w = Math.round(W * k), h = Math.round(H * k), n = w * h, A = shrink(im, w, h, (p, i) => p[i + 3] / 255), ch = [0, 1, 2].map(c => shrink(im, w, h, (p, i) => LIN[p[i + c]] * p[i + 3] / 255)), L = new Float32Array(n), T = [0, 1, 2].map(() => new Float32Array(n)), m = A.map(v => v > .9 ? 1 : 0), cnt = m.reduce((s, v) => s + v, 0), size = Math.sqrt(cnt); if (cnt < 400) return im;
    for (let i = 0; i < n; i++) if (A[i] > .05) { const v = ch.map(c => c[i] / A[i]), Y = v[0] * .2126 + v[1] * .7152 + v[2] * .0722; L[i] = Lof(Y); T.forEach((t, c) => t[i] = v[c] / (Y + .002)); }
    const R = f => Math.max(1, Math.round(size * f)), two = (f, r) => blur(blur(f, w, h, r), w, h, r), over = (f, g, r) => { const t = two(f.map((v, i) => v * g[i]), r), q = two(g, r); return t.map((v, i) => q[i] > 1e-5 ? v / q[i] : 0); };
    const F = panel(m, w, h, cx * k, size), before = ori && shrink(ori, w, h, (p, i) => (LIN[p[i]] * .2126 + LIN[p[i + 1]] * .7152 + LIN[p[i + 2]] * .0722) * p[i + 3] / 255).map((v, i) => A[i] > .05 ? Lof(v / A[i]) : 0);
    /* 不能动的 */
    const L1 = over(L, m, 1), L4 = over(L, m, R(.012)), L0 = over(before || L, m, 2), t1 = T.map(t => over(t, m, 1)), t4 = T.map(t => over(t, m, R(.05))), hard = new Float32Array(n);
    for (let i = 0; i < n; i++) if (m[i]) { const e = Math.abs(L[i] - L4[i]), q = Math.hypot(t1[0][i] - t4[0][i], t1[1][i] - t4[1][i], t1[2][i] - t4[2][i]) * Math.min(1, L1[i] / 12); hard[i] = Math.min(1, clamp((e - 14) / 8, 0, 1) + clamp((q - .3) / .3, 0, 1)); }
    const fat = two(hard, R(.012)), core = fat.map(v => clamp((v - .1) / .16, 0, 1)), ring = two(core, R(.03)), keep = core.map((v, i) => Math.max(v, clamp((ring[i] - .02) / .08, 0, 1)));
    const mid = f => { const a = []; for (let i = 0; i < n; i += 7) if (F[i] > .5 && !(core[i] > .3)) a.push(f[i]); a.sort((p, q) => p - q); return a[a.length >> 1] || 0; }, main = t1.map(mid), ml = mid(L1), odd = two(m.map((v, i) => v && (Math.hypot(t1[0][i] - main[0], t1[1][i] - main[1], t1[2][i] - main[2]) * Math.min(1, L1[i] / 14) > .42 || Math.abs(L1[i] - ml) > 30) ? 1 : 0), R(.008)); for (let i = 0; i < n; i++) keep[i] = Math.max(keep[i], clamp((odd[i] - .12) / .3, 0, 1));
    let busy = 0, all = 0; for (let i = 0; i < n; i++) if (F[i] > .5 && (zip == null || Math.abs(i % w - zip * k) > size * .03)) { all++; busy += keep[i] > .5; } const plainness = 1 - step(busy / (all || 1), .4, .6); if (!plainness) return im;
    if (zip != null) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = clamp(2 - Math.abs(x - zip * k) / (size * .013), 0, 1); if (v) keep[y * w + x] = Math.max(keep[y * w + x], v); }
    /* 长而直的细暗线是缝线，留着 */
    const thin = L1.map((v, i) => m[i] ? clamp((L4[i] - v) / 3, -1, 1) : 0), seam = new Float32Array(n);
    for (const [ang, len] of [[0, .2], [4, .2], [-4, .2], [90, .08], [84, .08], [96, .08], [78, .08], [102, .08]]) { const ux = Math.cos(ang * D2R), uy = Math.sin(ang * D2R), half = R(len / 2), stp = Math.max(1, Math.round(half / 14)); for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x++) { const i = y * w + x; if (!F[i] || thin[i] < .12) continue; let s = 0, q = 0, hit = 0; for (let d = -half; d <= half; d += stp) { const X = Math.round(x + ux * d), Y = Math.round(y + uy * d); if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const v = thin[Y * w + X]; s += v; hit += v > .1; q++; } if (q && hit / q > .72) seam[i] = Math.max(seam[i], clamp((s / q - .1) / .12, 0, 1)); } }
    const sew = two(seam, 1).map(v => Math.min(1, v * 2.5));
    /* 布面本来的明暗和颜色：图案不参与，特别亮的反光少算 */
    const free = m.map((v, i) => v * (1 - keep[i])), rough = over(L1, free, R(.05)), calm = free.map((v, i) => v * Math.exp(-((Math.max(0, L1[i] - rough[i]) / 5) ** 2)) + v * .01), base = over(L1, calm, R(.055)), tone = T.map(t => over(t, calm, R(.055))), off = new Float32Array(n), mix = new Float32Array(n);
    for (let i = 0; i < n; i++) { if (!F[i]) continue; const f = F[i] * plainness * force * (1 - keep[i]) * (1 - sew[i]), mid = L1[i] - base[i], tex = L[i] - L1[i], stop = 1 - step(Math.abs(mid), 22, 34); off[i] = f * (-(mid - mid / (1 + Math.abs(mid) / 1.6)) * stop + (tex / Math.sqrt(1 + (tex / 1.1) ** 2) - tex)); mix[i] = f * .85 * stop * step(Math.abs(L0[i] - base[i]), 1.2, 5); }
    return shade(im, off, w, h, k, { sh: mix, tone, full: 1 });
  }
  /* ── 暗角（精修才做）：比衣服平常颜色暗下去的角落，整体提一点亮，
     再把原照片里还看得出来的缝线、翻折放大。原照片里没有的不会多出来 ── */
  function dusk(raw, lit, cx) {
    const W = lit.width, H = lit.height, k = Math.min(1, 900 / (lit.full || Math.max(W, H))), w = Math.round(W * k), h = Math.round(H * k), n = w * h, light = im => { const A = shrink(im, w, h, (p, i) => p[i + 3] / 255), c = shrink(im, w, h, (p, i) => (LIN[p[i]] * .2126 + LIN[p[i + 1]] * .7152 + LIN[p[i + 2]] * .0722) * p[i + 3] / 255); return [A, c.map((v, i) => A[i] > .05 ? Lof(v / A[i]) : 0)]; };
    const [A, L] = light(lit), L0 = light(raw)[1], m = A.map(v => v > .97 ? 1 : 0), cnt = m.reduce((s, v) => s + v, 0), size = Math.sqrt(cnt), R = f => Math.max(1, Math.round(size * f)), wt = {}, avg = (f, r) => { const t = blur(blur(f.map((v, i) => v * m[i]), w, h, r), w, h, r), q = wt[r] || (wt[r] = blur(blur(m, w, h, r), w, h, r)); return t.map((v, i) => q[i] > 1e-4 ? v / q[i] : 0); };
    if (cnt < 400) return null;
    /* 保边抹平：起伏小于 e 的抹掉，大的边界留着 */
    const calm = (f, r, e) => { const u = avg(f, r), v = avg(f.map(x => x * x), r), a = u.map((x, i) => { const s = Math.max(0, v[i] - x * x); return s / (s + e * e); }), b = u.map((x, i) => x * (1 - a[i])), A2 = avg(a, r), B2 = avg(b, r); return f.map((x, i) => A2[i] * x + B2[i]); };
    const hist = new Uint32Array(101); for (let i = 0; i < n; i++) if (m[i]) hist[clamp(Math.round(L[i]), 0, 100)]++; let ref = 0; for (let s = 0; ref < 100 && (s += hist[ref]) < cnt / 2;) ref++;
    const wide = avg(L, R(.03)), clean = calm(L0, 2, .35), base = calm(clean, R(.012), 3), off = new Float32Array(n), sh = new Float32Array(n), need = new Float32Array(n), line = new Float32Array(n);
    /* 左右对称的上衣，暗的那边照着亮的那边补光（徽章、图案不算）：领子和肩膀本来的深浅差也就回来了 */
    const plain = m.map((v, i) => v && L[i] < ref + 14 ? 1 : 0), rr = R(.035), pt = blur(blur(L.map((v, i) => v * plain[i]), w, h, rr), w, h, rr), pq = blur(blur(plain, w, h, rr), w, h, rr);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (A[i] < .05) continue; let t = ref; if (cx != null) { const u = Math.round(2 * cx * k - x), q = y * w + u; if (u >= 0 && u < w && m[q] && pq[q] > .2) t = Math.max(ref, pt[q] / pq[q]); } need[i] = clamp(t - wide[i], 0, 9); }
    /* 缝线、翻折是一条线，噪点是一团：只放大成线的 */
    const gx = new Float32Array(n), gy = new Float32Array(n); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (m[i] && m[i - 1] && m[i + 1] && m[i - w] && m[i + w]) { gx[i] = clean[i + 1] - clean[i - 1]; gy[i] = clean[i + w] - clean[i - w]; } }
    const q = R(.013), xx = avg(gx.map(v => v * v), q), yy = avg(gy.map(v => v * v), q), xy = avg(gx.map((v, i) => v * gy[i]), q); for (let i = 0; i < n; i++) if (m[i]) { const s = xx[i] + yy[i]; line[i] = clamp((Math.sqrt((xx[i] - yy[i]) ** 2 + 4 * xy[i] ** 2) / (s + .004) - .35) / .3, 0, 1); }
    const soft = avg(need, R(.012)), thin = avg(line, 2), keep = new Float32Array(n), face = cx != null ? panel(m, w, h, cx * k, size) : null; if (face) for (let i = 0; i < n; i++) thin[i] *= 1 - face[i];
    for (let i = 0; i < n; i++) if (A[i] > .05) { const d = soft[i], dark = clamp((30 - wide[i]) / 12, 0, 1); sh[i] = clamp((d - .5) / 3, 0, 1) * dark; keep[i] = clamp((d - 1.5) / 3, 0, 1) * dark * thin[i]; const e = m[i] ? clean[i] - base[i] : 0; off[i] = sh[i] * d * .75 + keep[i] * e * 5 / (1 + (e / 1.3) ** 2) ** 1.5; }
    /* 提亮后暗处的偏紫偏绿会显出来，往这件衣服自己的颜色收一点 */
    const c = [0, 1, 2].map(z => shrink(lit, w, h, (p, i) => LIN[p[i + z]] * p[i + 3] / 255)), tone = [0, 0, 0]; let tw = 0; for (let i = 0; i < n; i++) if (m[i] && Math.abs(L[i] - ref) < 6) { const Y = Yof(L[i]) + 1e-4, z = c.map(v => v[i] / Y); if (Math.max(...z) - Math.min(...z) < .7) { z.forEach((v, t) => tone[t] += v); tw++; } } tone.forEach((v, t) => tone[t] = tw ? v / tw : 1);
    return { off, sh, keep, tone: tw > cnt * .1 ? tone : null, w, h, k, ref };
  }
  /* 按 off（明暗要加多少）改亮度，颜色比例不变 */
  function shade(im, off, w, h, k, dk) {
    const W = im.width, H = im.height, d = im.data, o = new Uint8ClampedArray(d);
    for (let y = 0; y < H; y++) { const v = clamp((y + .5) * k - .5, 0, h - 1.001), y0 = v | 0, fy = v - y0; for (let x = 0; x < W; x++) { const q = (y * W + x) * 4; if (!d[q + 3]) continue; const u = clamp((x + .5) * k - .5, 0, w - 1.001), x0 = u | 0, fx = u - x0, i = y0 * w + x0, dL = (off[i] * (1 - fx) + off[i + 1] * fx) * (1 - fy) + (off[i + w] * (1 - fx) + off[i + w + 1] * fx) * fy; const Y = LIN[d[q]] * .2126 + LIN[d[q + 1]] * .7152 + LIN[d[q + 2]] * .0722, g = (Yof(Math.max(0, Lof(Y) + dL)) + .0025) / (Y + .0025); let t = 0, T = dk && dk.tone; if (T && dk.sh[i] > .02) { if (dk.full) T = [T[0][i], T[1][i], T[2][i]]; const z = 1 / (Y + .002), far = Math.hypot(LIN[d[q]] * z - T[0], LIN[d[q + 1]] * z - T[1], LIN[d[q + 2]] * z - T[2]); t = (dk.full ? 1 : .75) * dk.sh[i] * Math.exp(-((far / .55) ** 2)); } for (let c = 0; c < 3; c++) o[q + c] = SRGB((t ? LIN[d[q + c]] * (1 - t) + Y * T[c] * t : LIN[d[q + c]]) * g); } }
    return { data: o, width: W, height: H };
  }
  const LIN = Float32Array.from({ length: 256 }, (_, i) => { i /= 255; return i <= .04045 ? i / 12.92 : Math.pow((i + .055) / 1.055, 2.4); }), TS = Uint8Array.from({ length: 4097 }, (_, i) => { i /= 4096; i *= i; return Math.round(255 * (i <= .0031308 ? 12.92 * i : 1.055 * Math.pow(i, 1 / 2.4) - .055)); }), SRGB = v => TS[Math.round(Math.sqrt(clamp(v, 0, 1)) * 4096)], Lof = Y => Y > .008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y, Yof = L => L > 8 ? ((L + 16) / 116) ** 3 : L / 903.3;
  function lab(r, g, b) { r = LIN[r | 0]; g = LIN[g | 0]; b = LIN[b | 0]; const f = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116, x = f((.4124 * r + .3576 * g + .1805 * b) / .95047), y = f(.2126 * r + .7152 * g + .0722 * b), z = f((.0193 * r + .1192 * g + .9505 * b) / 1.08883); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; }
  function solve(S) { for (let i = 0; i < 3; i++) { let p = i; for (let r = i + 1; r < 3; r++) if (Math.abs(S[r][i]) > Math.abs(S[p][i])) p = r; [S[i], S[p]] = [S[p], S[i]]; if (Math.abs(S[i][i]) < 1e-9) return [0, 0, 0]; for (let r = 0; r < 3; r++) if (r !== i) { const f = S[r][i] / S[i][i]; for (let c = i; c < 4; c++) S[r][c] -= f * S[i][c]; } } return [0, 1, 2].map(i => S[i][3] / S[i][i]); }

  const box = im => { const W = im.width, H = im.height, d = im.data; let x0 = W, x1 = 0, y0 = H, y1 = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; } if (x1 < x0) return { x: 0, y: 0, w: W, h: H }; x0 = Math.max(0, x0 - 6); y0 = Math.max(0, y0 - 6); return { x: x0, y: y0, w: Math.min(W, x1 + 7) - x0, h: Math.min(H, y1 + 7) - y0 }; };
  const cropped = (im, b) => { const o = new Uint8ClampedArray(b.w * b.h * 4); for (let y = 0; y < b.h; y++) { const q = ((y + b.y) * im.width + b.x) * 4; o.set(im.data.subarray(q, q + b.w * 4), y * b.w * 4); } return { data: o, width: b.w, height: b.h, full: Math.max(im.width, im.height) }; };
  const pasted = (im, part, b) => { const o = new Uint8ClampedArray(im.data.length); for (let y = 0; y < b.h; y++) o.set(part.data.subarray(y * b.w * 4, (y + 1) * b.w * 4), ((y + b.y) * im.width + b.x) * 4); return { data: o, width: im.width, height: im.height }; };

  /* 照片底边扶正后是斜的，衣服切口裁成一条平的；最多裁掉衣长的 8% */
  function level(im, back, W, H, pad) {
    const w = im.width, h = im.height, d = im.data, b = box(im), end = []; for (let x = b.x; x < b.x + b.w; x += 2) { let lo = 0, hi = h; for (let n = 0; n < 12; n++) { const y = (lo + hi) / 2; if (back(x - pad - W / 2, y - pad - H / 2)[1] + H / 2 < H - 1) lo = y; else hi = y; } const y = Math.round(lo) - 4; if (y > 0 && y < h && d[(y * w + x) * 4 + 3] > 128) end.push(lo); }
    if (!end.length) return; const cut = Math.max(Math.min(...end), Math.max(...end) - b.h * .08) - 1; for (let i = Math.round(cut) * w * 4 + 3; i < d.length; i += 4) d[i] = 0;
  }

  /* ── 5. 轮廓：毛边抹顺 ── */
  function trim(im) { const W = im.width, H = im.height, a = new Float32Array(W * H); for (let i = 0; i < a.length; i++) a[i] = im.data[i * 4 + 3] / 255; const r = Math.max(1, Math.round(Math.max(W, H) / 640)), b = blur(blur(a, W, H, r), W, H, r); for (let i = 0; i < a.length; i++) { const t = clamp((b[i] - .36) / .32, 0, 1); im.data[i * 4 + 3] = Math.round(255 * t * t * (3 - 2 * t)); if (im.data[i * 4 + 3] && a[i] < .02) im.data[i * 4 + 3] = 0; } return im; }

  /* 下摆是不是被照片底边切掉了：只看中间，袖口垂到底边不算 */
  function edge(im) { const W = im.width, H = im.height, d = im.data; let x0 = W, x1 = 0; for (let i = 3; i < d.length; i += 16) if (d[i] > 128) { const x = (i >> 2) % W; x0 = Math.min(x0, x); x1 = Math.max(x1, x); } const a = Math.round(x0 * .65 + x1 * .35), b = Math.round(x0 * .35 + x1 * .65); let n = 0; for (let x = a; x < b; x++) if (d[((H - 2) * W + x) * 4 + 3] > 128) n++; return n > (b - a) * .4; }

  function run(photo, cuts, opt = {}) {
    const W = photo.width, H = photo.height, kinds = Object.keys(cuts), solid = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) }; for (const k of kinds) for (let i = 3; i < solid.data.length; i += 4) solid.data[i] = Math.max(solid.data[i], cuts[k].data[i]);
    const S = opt.scene === false ? { r: 0, p: 0, sure: false } : scene(photo, solid), pad = Math.round(Math.max(W, H) * .1), out = {}, plain = {}, info = { scene: S, pad }, f = 360 / Math.max(W, H);
    for (const k of kinds) {
      if (k === 'shoe') { out[k] = trim(warp(cuts[k], make({ r: S.r, p: 0 }, null, W, H), W, H, pad)); info[k] = {}; continue; }
      const w = Math.round((W + 2 * pad) * f), h = Math.round((H + 2 * pad) * f), look = back => { const im = cuts[k], M = new Float32Array(w * h), L = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [u, v] = back((x + .5 - w / 2) / f, (y + .5 - h / 2) / f), X = Math.round(u + W / 2), Y = Math.round(v + H / 2); if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const q = (Y * W + X) * 4; M[y * w + x] = im.data[q + 3] / 255; L[y * w + x] = (im.data[q] * .3 + im.data[q + 1] * .59 + im.data[q + 2] * .11); } return [M, L]; };
      let [M, L] = look(make(S, null)); const A = axis(M, L, w, h, k === 'top' ? 'top' : 'bottom'), max = A.line ? 16 : k === 'top' ? 14 : 12, G = { deg: clamp(A.deg, -max, max), cx: (A.cx - w / 2) / f, cy: (A.cy - h / 2) / f }; info[k] = { deg: G.deg, sym: A.sym, line: A.line && A.line.fill };
      if (k === 'bottom') { /* 裤子常因站姿看着歪，腰线也算一票 */
        [M] = look(make(S, G)); const v = [], hi = x => { for (let y = 0; y < h; y++) if (M[y * w + x] > .5) return y; return -1; }, bw = (A.box.x1 - A.box.x0); for (let d = bw * .06; d < bw * .2; d++) { const l = hi(clamp(Math.round(A.cx - d), 0, w - 1)), r = hi(clamp(Math.round(A.cx + d), 0, w - 1)); if (l >= 0 && r >= 0) v.push((r - l) / (2 * d)); }
        G.deg = clamp(G.deg + clamp(Math.atan(mid(v)) / D2R, -6, 6) / 2, -max, max); info[k].deg = G.deg;
      }
      if (k === 'top') {
        const cropped = edge(cuts[k]), size = () => { let x0 = w, x1 = 0, y0 = h, y1 = 0; for (let i = 0; i < M.length; i++) if (M[i] > .5) { const x = i % w, y = i / w | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return { x0, x1, y0, y1 }; }, deg = v => Math.atan(v) / D2R;
        [M] = look(make(S, G)); let s = slopes(M, w, h, A.cx, size());
        /* 没有拉链可看时，对称、肩线、下摆三样各说各的角度，取中间那个，一样被姿势带偏也不要紧 */
        if (!A.line) for (let n = 0; n < 2; n++) { G.deg = clamp(G.deg + (cropped ? deg(s.sh) / 2 : mid([0, deg(s.sh), deg(s.hem)])), -max, max); [M] = look(make(S, G)); s = slopes(M, w, h, A.cx, size()); }
        if (cropped) { s.hem -= S.r; info[k].cut = 1; } const c = v => clamp(v, -.09, .09) * .85; G.lv = { sh: c(s.sh), hem: c(s.hem), ys: (s.ys - h / 2) / f, yh: (s.yh - h / 2) / f }; Object.assign(info[k], { deg: G.deg, sh: s.sh, hem: s.hem, cropped, face: facing(M, w, size()) });
      }
      out[k] = warp(cuts[k], make(S, G), W, H, pad); if (info[k].cut) level(out[k], make(S, G), W, H, pad); const raw = out[k]; if (opt.light !== false) { const l = light(out[k], opt); info[k].slope = l.slope; out[k] = l; }
      if (opt.iron) out[k] = tidy(raw, out[k]); else trim(out[k]);
      /* 精修：只在衣服那一块里算，快很多 */
      function tidy(raw0, lit0) { const full = lit0, bx = box(trim(lit0)), raw = cropped(raw0, bx), lit = cropped(lit0, bx), dk = opt.dusk === false ? null : dusk(raw, lit, k === 'top' && A.sym > .86 ? G.cx + W / 2 + pad - bx.x : null), up = im => dk ? shade(im, dk.off, dk.w, dk.h, dk.k, dk) : im, ax = G.cx + W / 2 + pad - bx.x, zip = k === 'top' && A.line ? ax : null;
        plain[k] = pasted(full, up(lit), bx); let flat = iron(lit, zip, opt.iron, dk); if (k === 'top' && opt.front !== false && flat.pat < .5) { flat.full = lit.full; flat = front(flat, ax, zip, opt.iron, lit); } if (dk) info[k].ref = dk.ref; return pasted(full, up(flat), bx); }
    }
    for (const k of kinds) if (info[k].deg != null) { info[k].tilt = Math.abs(info[k].deg - Math.atan(S.r) / D2R); info[k].turned = info[k].sym < (k === 'top' ? .86 : .83) || info[k].face < .66; }
    return { cuts: out, plain, info };
  }
  /* 网页里用：在后台算，不卡画面 */
  let wk, no = 0; const wait = new Map();
  function auto(src, cuts, opt) {
    const px = c => c.getContext('2d').getImageData(0, 0, c.width, c.height), a = px(src), b = {}; for (const k in cuts) b[k] = px(cuts[k]);
    const draw = l => { const out = {}; for (const k in l) { const c = document.createElement('canvas'), m = l[k]; c.width = m.width; c.height = m.height; c.getContext('2d').putImageData(new ImageData(m.data, m.width, m.height), 0, 0); out[k] = c; } return out; }, back = r => ({ cuts: draw(r.cuts), plain: draw(r.plain), info: r.info });
    return new Promise((ok, bad) => {
      try { if (!wk) { wk = new Worker('level.js'); wk.onmessage = e => { const p = wait.get(e.data.id); wait.delete(e.data.id); if (p) e.data.err ? p[1](new Error(e.data.err)) : p[0](e.data); }; wk.onerror = () => { wk = null; for (const p of wait.values()) p[1](new Error('worker')); wait.clear(); }; } const id = ++no; wait.set(id, [ok, bad]); wk.postMessage({ id, photo: a, cuts: b, opt }); } catch (e) { bad(e); }
    }).catch(() => run(a, b, opt)).then(back);
  }
  if (typeof importScripts === 'function') self.onmessage = e => { const { id, photo, cuts, opt } = e.data; try { const r = run(photo, cuts, opt); self.postMessage({ id, cuts: r.cuts, plain: r.plain, info: r.info }, [...Object.values(r.cuts), ...Object.values(r.plain)].map(c => c.data.buffer)); } catch (x) { self.postMessage({ id, err: String(x) }); } };
  return { auto, run };
})();
if (typeof module !== 'undefined') module.exports = Level;
