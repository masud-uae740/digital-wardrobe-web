'use strict';
const $ = id => document.getElementById(id);
const KINDS = ['top', 'bottom', 'shoe'], KN = { top: '上衣', bottom: '裤子', shoe: '鞋', me: '头' };
/* 画面坐标：520×880。肩、腰、裤脚、地面的位置固定（用几张全身照量出来的平均值），每件衣服都往这上面对 */
const VW = 520, VH = 880, CX = 260, SHY = 130, SHW = 240, HIPW = 172, WAY = 326, ANK = 786, FLY = 834;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const S = { items: [], pic: {}, trying: null, sel: { top: null, bottom: null, shoe: null }, mode: 'all', dk: 'bottom', look: 'fig', how: 'half', cut: 260, vs: null, right: null, hk: 'top', turned: 0, fit: null, src: {} };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
let toastT;
addEventListener('pointerdown', () => { $('toast').hidden = true; }, true);
function toast(t) { const e = $('toast'); e.textContent = t; e.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => e.hidden = true, 2800); }

/* ───── 存储：在 Claude 里用它自带的数据库和图片库；在别处用这台设备浏览器里的（store.js） ───── */
const Store = { db: null, assets: null, local: null }, blobUrl = id => Store.local ? Store.local.url(id) : '/_blob/' + id;
let msg = '', booting = true; const queue = []; let flying = false, retryT;
function push(run, key) { if (key) { const at = queue.findIndex((q, i) => q.key === key && !(flying && i === 0)); if (at >= 0) queue.splice(at, 1); } queue.push({ run, key }); drain(); }
async function drain() {
  clearTimeout(retryT); note(); if (!Store.db || flying || !queue.length) return; flying = true;
  try { await queue[0].run(); queue.shift(); flying = false; note(); drain(); } catch (e) { flying = false; note(true); retryT = setTimeout(drain, 8000); }
}
addEventListener('online', drain);
addEventListener('beforeunload', e => { if (Store.db && queue.length) { e.preventDefault(); e.returnValue = ''; } });
function note(err) {
  let t = msg; if (!t && !booting && !Store.db && S.items.length && !S.demo) t = '没连上存储，关掉网页这些就没了';
  else if (!t && S.demo) t = '现在是示例衣服，录进第一件自己的就会换掉';
  else if (!t && Store.db && queue.length && (err || !navigator.onLine)) t = queue.length + ' 项还没存好，先别关，联网后自动存';
  $('note').textContent = t; $('note').hidden = !t;
}
const row = it => { const { id, kind, name, colors, status, calibrated, outfits, wore, asset, w, h, T, an, photo, at, rough, src, T0, gain, flat, hand, solo } = it; return Object.assign({ id, kind, name, colors, status, calibrated: !!calibrated, outfits: outfits || [], wore: Array.isArray(wore) ? wore : [], asset: asset || '', w, h, T, an, photo, at }, rough ? { rough: true, src: src || '', T0: T0 || T, gain: gain || null, flat: !!flat, hand: !!hand, solo: !!solo } : null); };
function saveItem(it, blob) {
  if (it.demo) return;
  if (blob) push(async () => { if (!it.asset) { const a = await Store.assets.upload(blob); it.asset = a.id; } await Store.db.doc('items/' + it.id).set(row(it)); });
  else push(async () => { if (byId(it.id)) await Store.db.doc('items/' + it.id).set(row(it)); }, 'i' + it.id);
}
const dropItem = it => it.demo || push(async () => { await Store.db.doc('items/' + it.id).delete(); if (it.rough) await dropSrc(it.src, it.photo); if (it.asset) { try { await Store.assets.delete(it.asset); } catch (e) { /* 图已经不在了 */ } } });

/* 快速抠的衣服，先把原照片留着，回家精修时用；精修完就删 */
async function dropSrc(id, ph) { if (id && !S.items.some(i => i.rough && i.src === id)) { delete S.src[ph]; try { await Store.assets.delete(id); } catch (e) { /* 已经不在了 */ } } }
function keepSrc(ph, c) {
  S.src[ph] = c; let id = ''; push(async () => {
    if (!id) { const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .9)); id = (await Store.assets.upload(b)).id; }
    const own = S.items.filter(i => i.photo === ph && i.rough); own.forEach(i => { i.src = id; }); if (own.length) delete S.src[ph]; else await dropSrc(id, ph);
  });
}

/* ───── 颜色 ───── */
const LIN = new Float32Array(256).map((_, i) => { const c = i / 255; return c <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); });
const toS = v => { v = Math.min(1, Math.max(0, v)); return Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - .055)); };
function lab(r, g, b) { r = LIN[r]; g = LIN[g]; b = LIN[b]; const f = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116, x = f((.4124 * r + .3576 * g + .1805 * b) / .95047), y = f(.2126 * r + .7152 * g + .0722 * b), z = f((.0193 * r + .1192 * g + .9505 * b) / 1.08883); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; }
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), hex = a => '#' + a.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
const L = h => lab(...rgb(h)), dE = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), chr = a => Math.hypot(a[1], a[2]), hue = a => (Math.atan2(a[2], a[1]) * 180 / Math.PI + 360) % 360;
const dH = (a, b) => { const d = Math.abs(hue(a) - hue(b)); return Math.min(d, 360 - d); };
function cname(h) {
  const c = L(h), l = c[0], C = chr(c), H = hue(c);
  if (C < 7) return l < 22 ? '黑色' : l < 42 ? '深灰' : l < 68 ? '灰色' : l < 88 ? '浅灰' : '白色';
  if (l > 80 && C < 20 && H > 50 && H < 115) return '米白';
  if (H >= 345 || H < 20) return l > 62 ? '粉色' : l < 34 ? '酒红' : '红色';
  if (H < 50) return l < 34 ? '深棕' : C > 50 ? (H < 40 ? '红色' : '橙红') : l < 62 ? '棕色' : '杏色';
  if (H < 80) return C > 52 ? '橙色' : l < 40 ? '深棕' : l < 52 ? '棕色' : l < 74 ? '驼色' : '米色';
  if (H < 103) return C > 48 && l > 60 ? '黄色' : l < 40 ? '深橄榄' : l < 74 ? '卡其' : '米黄';
  if (H < 135) return l < 62 ? '橄榄绿' : '黄绿';
  if (H < 185) return l < 38 ? '墨绿' : l < 72 ? '绿色' : '浅绿';
  if (H < 235) return l < 45 ? '深青' : '青色';
  if (H < 295) return l < 26 ? '藏青' : l < 45 ? '深蓝' : l < 70 ? '蓝色' : '浅蓝';
  if (H < 330) return l < 62 ? '紫色' : '浅紫';
  return '玫红';
}
function colorsOf(cut) {
  const k = Math.min(1, 130 / Math.max(cut.width, cut.height)), w = Math.max(1, Math.round(cut.width * k)), h = Math.max(1, Math.round(cut.height * k)), d = Seg.pixels(cut, w, h).data, all = [];
  for (let i = 0; i < w * h; i++) if (d[i * 4 + 3] > 235) all.push([lab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]), i * 4]);
  const far = (q, c) => chr(q) > 6 && chr(c) > 6 && dH(q, c) < 22 && Math.abs(q[0] - c[0]) < 40 ? 0 : Math.hypot((q[0] - c[0]) * .4, q[1] - c[1], q[2] - c[2]), out = []; let rest = all;
  while (rest.length > all.length * .2 && rest.length > 6 && out.length < 2) {
    const lum = rest.filter(([q]) => q[0] >= 10), pool = lum.length > rest.length * .3 ? lum : rest, m = new Map(); pool.forEach(([q]) => { const b = q.map(v => Math.round(v / 9)).join(); m.set(b, (m.get(b) || 0) + 1); });
    const c = [...m].sort((a, b) => b[1] - a[1])[0][0].split(',').map(v => v * 9), near = rest.filter(([q]) => far(q, c) < 14).sort((a, b) => a[0][0] - b[0][0]); if (!near.length) break;
    const lit = near.slice(Math.floor(near.length * .4), Math.ceil(near.length * .9)), s = [0, 0, 0]; lit.forEach(([, i]) => { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; });
    const x = hex(s.map(v => v / lit.length)); if (!out.length || (near.length > all.length * .2 && dE(L(out[0]), L(x)) > 24)) out.push(x); rest = rest.filter(([q]) => far(q, c) >= 14);
  }
  return out.length ? out : ['#8a8a8a'];
}
/* 三种情况才算别扭，其余一律不出声 */
function check(o) {
  const p = KINDS.filter(k => o[k]).map(k => ({ k, c: o[k].colors[0], l: L(o[k].colors[0]) }));
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) if (chr(p[i].l) > 40 && chr(p[j].l) > 40 && dH(p[i].l, p[j].l) > 40) return { t: cname(p[i].c) + KN[p[i].k] + '和' + cname(p[j].c) + KN[p[j].k] + '打架', ks: [p[j].k, p[i].k] };
  const a = p.find(x => x.k === 'top'), b = p.find(x => x.k === 'bottom');
  if (a && b) { const d = Math.abs(a.l[0] - b.l[0]), lim = (a.l[0] + b.l[0]) / 2 < 62 ? 12 : 7; if (d < lim && dE(a.l, b.l) >= 8) return { t: '上下深浅太接近', ks: ['bottom', 'top'] }; }
  const g = []; KINDS.forEach(k => (o[k] ? o[k].colors : []).forEach(c => { const l = L(c); if (chr(l) > 14 && !g.some(x => dE(x, l) < 22 || dH(x, l) < 18)) g.push(l); }));
  return g.length > 3 ? { t: '颜色有点杂，' + g.length + ' 种', ks: ['shoe', 'bottom', 'top'] } : null;
}

/* ───── 量衣服：找肩、裆、裤脚，决定摆多大、摆哪里 ───── */
function mask(c) { const k = Math.min(1, 300 / Math.max(c.width, c.height)), W = Math.round(c.width * k), H = Math.round(c.height * k), d = Seg.pixels(c, W, H).data, m = new Uint8Array(W * H); for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 110 ? 1 : 0; return { m, W, H, k }; }
function runs(M, y) { const o = []; let a = -1; for (let x = 0; x <= M.W; x++) { const v = x < M.W && M.m[y * M.W + x]; if (v && a < 0) a = x; if (!v && a >= 0) { if (x - a > 2) o.push([a, x]); a = -1; } } return o; }
function bbox(M) { let x0 = M.W, x1 = 0, y0 = M.H, y1 = 0; for (let y = 0; y < M.H; y++) for (let x = 0; x < M.W; x++) if (M.m[y * M.W + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return { x0, x1: x1 + 1, y0, y1: y1 + 1 }; }
const ends = (M, y) => { const r = runs(M, Math.min(M.H - 1, Math.max(0, Math.round(y)))); return r.length ? [r[0][0], r[r.length - 1][1]] : null; };
function survey(kind, cut) {
  const M = mask(cut), b = bbox(M), k = M.k, o = { k, b, cut: b.y1 >= M.H - 2, side: b.x0 <= 1 || b.x1 >= M.W - 1, tall: (b.y1 - b.y0) / k, lip: b.y0 < 2 /* 顶到照片上边 */ };
  if (kind === 'top') {
    let w = (b.x1 - b.x0) * .75, y = 0, e; for (let i = 0; i < 5; i++) { y = Math.min(b.y1 - 2, b.y0 + .28 * w); e = ends(M, y) || [b.x0, b.x1]; w = e[1] - e[0]; }
    const cx = (e[0] + e[1]) / 2, hs = []; for (let x = Math.round(cx - w * .16); x < cx + w * .16; x++) for (let q = b.y1 - 1; q > b.y0; q--) if (M.m[q * M.W + x]) { hs.push(q); break; }
    hs.sort((a, c) => a - c); o.cut = (hs[hs.length >> 1] || b.y1) >= M.H - 2; /* 只看衣摆，袖口垂到照片边上不算没拍全 */ return Object.assign(o, { y: y / k, cx: cx / k, w: w / k, hem: (hs[hs.length >> 1] || b.y1) / k });
  }
  if (kind === 'bottom') {
    const bw = b.x1 - b.x0, bh = b.y1 - b.y0; let cr = 0, hold = 0;
    for (let y = b.y0 + Math.round(bh * .1); y < b.y1; y++) { const r = runs(M, y).filter(q => q[1] - q[0] > bw * .14); if (r.length >= 2) { if (++hold > bh * .05) { cr = y - hold + 1; break; } } else hold = 0; }
    const hy = cr ? Math.max(b.y0 + 2, cr - bw * .22) : b.y0 + bh * .3, e = [ends(M, hy), ends(M, cr + bw * .1), ends(M, cr + bw * .25)].find(q => q && q[1] - q[0] > bw * .6) /* 裤腰藏在衣摆下、只露出门襟一小条时，往下找到胯才量 */ || [b.x0, b.x1], cx = (e[0] + e[1]) / 2, legs = [[b.x0, cx], [cx, b.x1]].map(([u, v]) => {
      let by = 0; for (let y = b.y1 - 1; y > b.y0 && !by; y--) { let n = 0; for (let x = Math.round(u); x < v; x++) n += M.m[y * M.W + x]; if (n > bw * .08) by = y; }
      let s = 0, n = 0; for (let y = Math.max(b.y0, by - Math.round(bh * .03)); y <= by; y++) for (let x = Math.round(u); x < v; x++) if (M.m[y * M.W + x]) { s += x; n++; } return { x: (n ? s / n : (u + v) / 2) / k, y: by / k }; });
    const ts = []; for (let x = Math.round(cx - bw * .15); x < cx + bw * .15; x++) for (let q = b.y0; q < b.y1; q++) if (M.m[q * M.W + x]) { ts.push(q); break; } ts.sort((a, c) => a - c);
    return Object.assign(o, { cr: cr / k, cx: cx / k, w: (e[1] - e[0]) / k, topY: (ts[ts.length >> 1] || b.y0) / k, legs });
  }
  /* 鞋：分左右两只 */
  const col = []; for (let x = 0; x < M.W; x++) { let n = 0; for (let y = b.y0; y < b.y1; y++) n += M.m[y * M.W + x]; col.push(n); } const all = col.reduce((a, c) => a + c, 0); let acc = 0, best = 1e9, mid = (b.x0 + b.x1) / 2;
  for (let x = b.x0; x < b.x1; x++) { acc += col[x]; const q = acc / all; if (q > .15 && q < .85 && col[x] + Math.abs(q - .5) * 6 < best) { best = col[x] + Math.abs(q - .5) * 6; mid = x; } }
  const feet = [[b.x0, mid], [mid, b.x1]].map(([u, v]) => { let y0 = 1e9, y1 = 0; for (let y = b.y0; y < b.y1; y++) { let n = 0; for (let x = Math.round(u); x < v; x++) n += M.m[y * M.W + x]; if (n > 1) { y0 = Math.min(y0, y); y1 = y; } } let s = 0, n = 0; for (let y = y0; y < y0 + (y1 - y0) * .3; y++) for (let x = Math.round(u); x < v; x++) if (M.m[y * M.W + x]) { s += x; n++; } return { u: u / k, v: v / k, x: (n ? s / n : (u + v) / 2) / k, t: y0 / k, b: (y1 + 1) / k }; });
  return Object.assign(o, { mid: mid / k, feet, cx: (b.x0 + b.x1) / 2 / k, w: (b.x1 - b.x0) / k });
}
/* 只露出一点边的衣服量不出真的肩宽、胯宽，拿来算大小会把整身放大好几倍。这里挑出能用来量的上衣和裤子 */
function gauge(t, b) {
  if (!t || !b) return [t, b];
  const thin = b.cut && b.tall < b.w * .5; /* 裤子只露出裤腰 */
  if (t.lip && !thin) return [null, b]; /* 上衣顶到照片上边：肩膀没拍进来 */
  if (thin && !t.lip) return [t, null];
  const r = (SHW / t.w) / (HIPW / b.w); /* 两边估出来差得离谱：偏大的那边多半只是一小块 */
  return r > 1.8 ? [null, b] : r < .55 ? [t, null] : [t, b];
}
/* 能看到脚就按肩到脚定大小，比例最真；看不到就按肩宽、胯宽估。同一张照片里的衣服用同一个比例 */
function place(cuts, raw, pose) { /* raw 是校准前的，用来看衣服有没有被照片切掉 */
  const q = {}; for (const k in cuts) { q[k] = survey(k, cuts[k]); if (raw && raw !== cuts) { const r = survey(k, raw[k]); q[k].cut = r.cut; q[k].lip = r.lip; } } const [t, b] = gauge(q.top, q.bottom), f = q.shoe, sT = t && SHW / t.w, sB = b && HIPW / b.w, est = t && b ? (sT + sB) / 2 : sT || sB || (pose && !pose.side ? (pose.one ? 64 : 132) : 150) / f.w;
  const hem = b && Math.max(b.legs[0].y, b.legs[1].y), long = b && !b.cut && hem - b.topY > b.w * 1.9, foot = f && Math.max(f.feet[0].b, f.feet[1].b), fair = v => v > est * .7 && v < est * 1.45; let s = est;
  if (t && f && fair((FLY - SHY) / (foot - t.y))) s = (FLY - SHY) / (foot - t.y); else if (t && long && fair((ANK - SHY) / (hem - t.y))) s = (ANK - SHY) / (hem - t.y);
  const ax0 = (t || b || f).cx, [py, Y] = t ? [t.y, SHY] : f ? [foot, FLY] : long ? [hem, ANK] : [b.topY, WAY];
  const out = {}; for (const k in cuts) {
    const v = q[k], B = v.b, x0 = Math.max(0, Math.floor(B.x0 / v.k) - 3), y0 = Math.max(0, Math.floor(B.y0 / v.k) - 3), w = Math.min(cuts[k].width, Math.ceil(B.x1 / v.k) + 3) - x0, h = Math.min(cuts[k].height, Math.ceil(B.y1 / v.k) + 3) - y0;
    const c = Seg.canvas(w, h); c.getContext('2d').drawImage(cuts[k], -x0, -y0);
    const an = k === 'top' ? { hem: v.hem - y0 } : k === 'bottom' ? { top: v.topY - y0, legs: v.legs.map(p => ({ x: p.x - x0, y: p.y - y0 })) } : { mid: v.mid - x0, feet: v.feet.map(p => ({ u: p.u - x0, v: p.v - x0, x: p.x - x0, t: p.t - y0, b: p.b - y0 })) };
    if (pose) { an.side = pose.side; an.front = !pose.side; an.one = pose.one; }
    const peek = k === 'top' && v.lip && !!q.bottom && v.tall < q.bottom.w * 1.2; /* 拍裤子时带进来的一截上衣 */
    out[k] = { cut: c, w, h, T: { s, x: CX - (ax0 - x0) * s, y: Y - (py - y0) * s }, an, peek, part: peek || k !== 'shoe' && v.cut };
  } return out;
}

/* ───── 衣柜、票夹 ───── */
const hit = (id, fn) => { $(id).onclick = e => { const b = e.target.closest('button'); if (b) fn(b); }; };
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => { b.closest('.full').hidden = true; render(); });
$('bCloset').onclick = () => { endFit(); closet(); $('closet').hidden = false; }; $('cAdd').onclick = () => { $('closet').hidden = true; CT === 'acc' ? openAcc('neck', 'closet') : openAdd('home'); }; $('bNew').onclick = () => { endFit(); openAdd('new'); };
/* 备份：导出成一个文件。搬家：Claude 里不能下载文件，就复制出一大段文字，到新网址粘贴进去。导入只在不是 Claude 里时有（那时数据存在这台设备上） */
let mv = null;
const backupBar = () => {
  if (!Store.db) return '';
  if (!Store.local) return '<h3>搬到不用登录的新网址</h3><p class="dim">衣服、配饰、发型和你自己的照片都会带上。先点「准备」，再点「复制」，到新网址的「衣柜」页点「粘贴搬家数据」。文字很长，只放在你自己的剪贴板里，不会上传。</p>' + (mv && mv.text ? '<textarea id="mvText" class="mv" readonly rows="4">' + esc(mv.text) + '</textarea><div class="row bk"><button class="btn ink" data-bk="mv-copy">复制（' + mv.n + ' 件）</button></div>' : '<div class="row bk"><button class="btn ink" data-bk="mv-make">准备搬家数据</button></div>');
  return '<h3>备份和搬家</h3><p class="dim">衣服、配饰和照片只存在这台设备的浏览器里，没有上传。手机和电脑各存各的；换设备、清浏览器数据之前，先导出一份，在另一边导入。从 Claude 里的旧衣柜搬过来，点「粘贴搬家数据」。</p>' + (mv && mv.mode === 'in' ? '<textarea id="mvText" class="mv" rows="4" placeholder="把复制好的搬家数据粘贴在这里"></textarea><div class="row bk"><button class="btn ink" data-bk="mv-go">导入</button><button class="btn" data-bk="mv-no">不导了</button></div>' : '<div class="row bk"><button class="btn" data-bk="out">导出备份</button><button class="btn" data-bk="in">导入备份</button><button class="btn" data-bk="mv-paste">粘贴搬家数据</button></div>');
};
async function backup(how) {
  if (how === 'in') return $('bkFile').click();
  if (how === 'mv-paste') { mv = { mode: 'in' }; return closet(); }
  if (how === 'mv-no') { mv = null; return closet(); }
  if (how === 'mv-copy') {
    const t = $('mvText'); try { await navigator.clipboard.writeText(mv.text); return toast('已复制，去新网址粘贴'); } catch (e) { /* 不让直接复制就选中，让他自己复制 */ }
    t.removeAttribute('readonly'); t.focus(); t.select(); try { if (document.execCommand('copy')) return toast('已复制，去新网址粘贴'); } catch (e) { /* 下面提示 */ } return toast('长按文字框，全选再复制');
  }
  if (how === 'mv-go') {
    const v = $('mvText').value.trim(); if (!v) return toast('先把复制好的文字粘贴进来');
    try { toast('正在导入…'); const b = await Backup.parse(v); await Store.local.put(b.docs, b.files); toast('导入了 ' + b.n + ' 件，正在刷新'); setTimeout(() => location.reload(), 900); } catch (er) { toast('这段文字不是搬家数据，再复制一次'); }
    return;
  }
  if (!Store.db) return toast('衣柜还没连上，等一下再试');
  try {
    toast('正在打包…'); const blob = await Backup.make(Store);
    if (how === 'mv-make') { const text = await blob.text(); mv = { text, n: (text.match(/"items\/[^"]+":/g) || []).length }; closet(); toast('准备好了，点「复制」'); } else { Backup.save(blob); toast('备份已导出，存好这个文件'); }
  } catch (e) { toast(how === 'mv-make' ? '准备没成功，再试一次' : '导出没成功，再试一次'); }
}
$('bkFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f || !Store.local) return;
  try { const b = await Backup.read(f); await Store.local.put(b.docs, b.files); toast('导入了 ' + b.n + ' 件，正在刷新'); setTimeout(() => location.reload(), 900); } catch (er) { toast('这个文件不是衣柜备份'); }
};
let CT = 'wear'; /* 衣柜里看衣服还是看配饰 */
function closet() {
  const tab = (v, t, n) => '<button data-ct="' + v + '" aria-pressed="' + (CT === v) + '">' + t + (n ? ' <span class="num">' + n + '</span>' : '') + '</button>', tabs = '<div class="seg what" role="group" aria-label="看哪一类">' + tab('wear', '衣服', S.items.length) + tab('acc', '配饰', GEAR.reduce((n, k) => n + gearOf(k).length, 0)) + '</div>'; $('cAdd').textContent = CT === 'acc' ? '录配饰' : '录家里的衣服';
  if (CT === 'acc') { $('cBody').innerHTML = tabs + accCloset() + backupBar(); return; }
  const cell = it => '<div class="it"><button class="th hang" data-id="' + it.id + '" aria-label="' + esc(it.name) + '">' + img(it) + (it.rough ? '<i class="soon">待精修</i>' : '') + '</button>' + esc(it.name) + '<button class="chg" data-mod="' + it.id + '" aria-label="' + esc(it.name) + '，改或删">改 / 删</button></div>', nw = S.items.filter(i => i.status === 'new');
  $('cBody').innerHTML = tabs + fineBar() + (nw.length ? '<h3>在试的</h3><div class="grid">' + nw.map(cell).join('') + '</div>' : '') + KINDS.map(k => { const l = S.items.filter(i => i.kind === k && i.status === 'home'); return '<h3>' + KN[k] + ' <span class="num">' + l.length + '</span></h3>' + (l.length ? '<div class="grid">' + l.map(cell).join('') + '</div>' : '<p class="dim">还没有。先录最近一个月穿过的就够。</p>'); }).join('') + backupBar();
}
function arm(b, t, fn) { if (b.dataset.armed) return fn(); b.dataset.armed = 1; const o = b.textContent; b.textContent = t; setTimeout(() => { delete b.dataset.armed; if (b.isConnected) b.textContent = o; }, 3500); }
function remove(id) { const it = byId(id); if (!it) return; S.items = S.items.filter(i => i !== it); if (S.trying === id) S.trying = null; delete S.pic[id]; S.vs = S.right = null; dropItem(it); }
hit('cBody', b => { const d = b.dataset; if (d.ct) { CT = d.ct; return closet(); } if (d.wear) { wear(Me.list.find(m => m.id === d.wear)); return closet(); } if (d.amod) { $('closet').hidden = true; return editAcc(Me.list.find(m => m.id === d.amod), 'closet'); } if (d.rec) { $('closet').hidden = true; return record(d.rec, 'closet'); } if (b.dataset.bk) return backup(b.dataset.bk); if ('fine' in b.dataset) return polish(); if (b.dataset.mod) return openItem(b.dataset.mod); const it = byId(b.dataset.id); if (!it) return; const t = tryItem(); if (it.status === 'new') { S.trying = it.id; S.vs = null; S.sel[it.kind] = it.id; S.mode = 'all'; } else if (t && t.kind === it.kind) { S.vs = it.id; S.sel[t.kind] = t.id; S.mode = 'half'; } else { S.sel[it.kind] = it.id; if (S.mode === 'half' && !t) { S.hk = it.kind; S.right = it.id; } } $('closet').hidden = true; render(); });
/* 一件衣服：改名字、改成上衣或裤子、删掉 */
let I = null; const AUTO = /^(.{2})(长外套|上衣|裤子)\d*$/; /* 自动起的名字，改类别时跟着改 */
function openItem(id) { const it = byId(id); if (!it) return; I = { id, kind: it.kind }; $('iName').value = it.name; $('iPic').innerHTML = img(it); $('iKind').innerHTML = it.kind === 'shoe' ? '' : '<span>这件是</span>' + kindSeg(it.kind, 'data-to'); const b = $('iDel'); b.textContent = '删掉'; delete b.dataset.armed; b.classList.remove('sure'); $('item').hidden = false; }
hit('iKind', b => { I.kind = b.dataset.to; const it = byId(I.id), n = $('iName'), v = n.value.trim(); if (it && AUTO.test(it.name) && (v === it.name || v === I.hint)) n.value = I.hint = I.kind === it.kind ? it.name : it.name.replace(AUTO, '$1' + KN[I.kind]); $('iKind').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); });
$('iBack').onclick = () => { $('item').hidden = true; I = null; };
$('iDel').onclick = e => { const b = e.currentTarget; if (!b.dataset.armed) { b.dataset.armed = 1; b.classList.add('sure'); b.textContent = '确定删掉'; return; } const it = byId(I.id); remove(I.id); $('iBack').onclick(); closet(); render(); toast('删掉了' + (it ? '：' + it.name : '')); };
$('iOk').onclick = async () => {
  const it = byId(I.id), to = I.kind, name = $('iName').value.trim(); if (!it) return $('iBack').onclick(); const own = name && name !== it.name && name !== I.hint;
  if (to !== it.kind && !(await recast(it, to))) return toast('这张图没打开，刷新一下再试'); if (own) { it.name = name; saveItem(it); } $('iBack').onclick(); closet(); fresh(); wallSig = ''; render(); toast('改好了');
};
/* 录错的改过来：同一张图按新的类别重新量肩、腰、裤脚。以前用它定好的搭配位置不对了，去掉 */
async function recast(it, to) {
  const im = new Image(); im.src = S.pic[it.id] ? S.pic[it.id].url : urlOf(it); try { await im.decode(); } catch (e) { return false; }
  const c = Seg.canvas(im.naturalWidth, im.naturalHeight); c.getContext('2d').drawImage(im, 0, 0); const p = place({ [to]: c })[to], old = it.kind, auto0 = AUTO.test(it.name);
  S.items.forEach(i => { const n = (i.outfits || []).length; if (n) i.outfits = i.outfits.filter(s => !s.split('|').includes(it.id)); if (i !== it && n !== (i.outfits || []).length) saveItem(i); });
  Object.assign(it, { kind: to, w: p.w, h: p.h, T: p.T, an: p.an, outfits: [], wore: [] }); if (it.rough) { it.T0 = Object.assign({}, p.T); it.solo = true; } if (auto0) { it.name = ''; it.name = auto(to, { colors: it.colors, an: p.an, T: p.T }); }
  if (S.sel[old] === it.id) delete S.sel[old]; S.sel[to] = it.id; S.vs = S.right = null; if (!it.demo) newPic(it, p.cut); return true;
}
function openCard() {
  const t = tryItem(), v = kept(), n = v.length, b = $('kBody'), num = '<span class="num">' + n + '</span>'; $('kFoot').hidden = !t;
  b.innerHTML = '<p class="big">' + (!n ? t ? esc(t.name) + '还没有配成的' : '还没有定好的' : (t ? esc(t.name) + (n > 1 ? '能' : '只') + '配成 ' : '定好了 ') + num + ' 套') + '</p>' + (n ? '' : '<p class="dim">看到顺眼的一身，点「这套行」，就会收在这里。</p>') + '<div class="cards"></div>';
  Ticket.list().forEach((s, i) => { const o = unpack(s), f = document.createElement('button'); f.className = 'one'; Ticket.face(s, i + 1, f, 1); f.onclick = () => { KINDS.forEach(k => { if (o[k]) S.sel[k] = o[k].id; }); wearSet(s); $('card').hidden = true; go('all'); }; b.lastElementChild.append(f); }); if (!n && t) b.insertAdjacentHTML('beforeend', '<div class="alone">' + img(t) + '</div>'); $('card').hidden = false;
}
$('kNo').onclick = e => arm(e.currentTarget, '再点一次，删掉这件', () => { remove(S.trying); $('card').hidden = true; render(); toast('没买，已经拿掉'); });
$('kYes').onclick = () => { const t = tryItem(); t.status = 'home'; S.trying = null; saveItem(t); S.sel[t.kind] = t.id; S.vs = S.right = null; $('card').hidden = true; render(); toast('放进衣柜了'); };

/* ───── 录衣服 ───── */
let A = null;
function openAdd(mode) { A = { mode, shoe: false }; $('fCam').setAttribute('capture', mode === 'me' ? 'user' : 'environment'); $('aRe').hidden = false; $('add').hidden = false; ask(); }
const forMe = () => !!A && (A.mode === 'me' || A.mode === 'wrist' || A.mode === 'look' || A.mode === 'acc');
function ask() {
  if (forMe()) return askMe(); if (A.only) return askShoe();
  const w = A.want || '', W = { '': ['随手拍一张', A.mode === 'new' ? '在试衣间穿上，对着镜子拍就行。' : '半身、全身、平铺都行，上衣和裤子会一起录进去。'], top: ['拍一件上衣', '穿着、平铺、挂着都行。只录上衣，别的不录。'], bottom: ['拍一条裤子', '穿着、平铺、挂着都行。只录裤子，别的不录。'] }[w];
  $('aTitle').textContent = A.mode === 'new' ? '试新衣服' : '录家里的衣服'; $('aFoot').hidden = true;
  $('aBody').innerHTML = pickKind() + '<p class="big">' + W[0] + '</p><p class="dim">' + W[1] + '</p>' + Tips.card('wear', { shoe: A.shoe && !w, first: w === 'bottom' ? 'leg' : '' }) +
    (w ? '' : '<label class="chk"><input type="checkbox" id="wShoe"' + (A.shoe ? ' checked' : '') + '>也录鞋（要拍到脚）</label>') + '<div style="display:flex;gap:10px;margin-top:16px"><button class="btn ink" style="flex:1" data-f="fCam">拍照</button><button class="btn" style="flex:1" data-f="fPick">从相册选</button></div>';
}
/* 拍之前先说清楚拍的是什么，就不会认错。不选也行，它自己认 */
const pickKind = () => '<div class="seg what" role="group" aria-label="这张拍的是什么">' + [['', '自动认'], ['top', '只有上衣'], ['bottom', '只有裤子'], ['shoe', '只有鞋']].map(([v, t]) => '<button data-what="' + v + '" aria-pressed="' + (v === (A.only ? 'shoe' : A.want || '')) + '">' + t + '</button>').join('') + '</div>';
/* 单独拍的鞋 */
function askShoe() {
  $('aTitle').textContent = A.mode === 'new' ? '试新鞋' : '录家里的鞋'; $('aFoot').hidden = true;
  $('aBody').innerHTML = pickKind() + '<p class="big">拍一双鞋</p><p class="dim">鞋头朝哪都行，会自动转向前。正侧面拍的只能摆在脚边看颜色。</p>' + Tips.card('shoes') + '<div style="display:flex;gap:10px;margin-top:16px"><button class="btn ink" style="flex:1" data-f="fCam">拍照</button><button class="btn" style="flex:1" data-f="fPick">从相册选</button></div>';
}
$('aBody').addEventListener('change', e => { if (e.target.id !== 'wShoe') return; A.shoe = e.target.checked; $('aBody').querySelector('.tp').outerHTML = Tips.card('wear', { shoe: A.shoe, first: A.shoe ? 'feet' : 'leg' }); });
$('aCancel').onclick = () => { if (forMe()) return closeShot(); $('add').hidden = true; A = null; render(); }; $('aRe').onclick = ask;
['fCam', 'fPick'].forEach(id => $(id).onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f || !A) return; const im = new Image(); im.src = URL.createObjectURL(f); try { await im.decode(); } catch (x) { return toast('这张照片打不开，换一张'); }
  const k = Math.min(1, 1300 / Math.max(im.naturalWidth, im.naturalHeight)), c = Seg.canvas(im.naturalWidth * k, im.naturalHeight * k), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height); const u = unframe(c, im); if (!A) return; A.src = u; A.solo = A.split = false; A.hand = null; A.P = null; A.was = u === c ? im.src : u.toDataURL('image/jpeg', .85); analyse(A.was);
});
/* 截图：照片上下（左右）的黑边、白边和按钮文字裁掉，只留照片。盖在照片上的字和按钮去不掉 */
function unframe(c, im) {
  if (c.height < c.width * 1.6) return c; const w = 160, h = Math.round(c.height * w / c.width), d = Seg.pixels(c, w, h).data;
  /* 底色要够黑或够白，而且最上面和最下面都是它，才当成手机截图 */
  const tone = white => (x, y) => { const i = (y * w + x) * 4, a = Math.max(d[i], d[i + 1], d[i + 2]), z = Math.min(d[i], d[i + 1], d[i + 2]); return white ? z > 247 : a < 13; };
  const longest = (n, bar) => { let best = [0, 0], from = -1, k = 0; for (let i = 0; i <= n; i++) if (i < n && !bar(i)) { if (from < 0) from = i; } else { if (i < n) k++; if (from >= 0 && i - from > best[1] - best[0]) best = [from, i]; from = -1; } return [...best, k / n]; };
  for (const white of [false, true]) {
    const is = tone(white), part = (n, f) => { let s = 0; for (let i = 0; i < n; i++) s += f(i) ? 1 : 0; return s / n; }, row = y => part(w, x => is(x, y)) > (white ? .97 : .72);
    if (!row(1) || !row(h - 2)) continue;
    let [t, b, k] = longest(h, row); if (white) { /* 白底上的一行行字中间总有空行，照片从头到尾没有 */ const edge = y => is(1, y) && is(w - 2, y); while (t < b && edge(t)) t++; while (b > t && edge(b - 1)) b--; }
    /* 照片上面、下面都得有字或按钮才算截图；纯黑、纯白背景的商品照不裁 */ const ink = (y0, y1) => { let s = 0; for (let i = y0 * w; i < y1 * w; i++) if (white ? d[i * 4 + 1] < 190 : d[i * 4 + 1] > 65) s++; return s > 6; };
    if (k < .08 || b - t < h * .3 || !ink(0, t) || !ink(b, h)) continue; const [l, r] = white ? [0, w] : longest(w, x => part(b - t, y => is(x, y + t)) > .72); if (r - l < w * .5) continue;
    const q = im.naturalWidth / w, x = l ? (l + 1) * q : 0, y = t ? (t + 1) * q : 0, W = (r < w ? r - 1 : w) * q - x, H = (b < h ? b - 1 : h) * q - y, z = Math.min(1, 1300 / Math.max(W, H)), o = Seg.canvas(W * z, H * z), g = o.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, x, y, W, H, 0, 0, o.width, o.height); return o;
  }
  return c;
}
async function analyse(url) {
  if (forMe()) return gotMe(url);
  const me = A; $('aFoot').hidden = true; $('aBody').innerHTML = '<div class="shot"><img alt="刚拍的照片" src="' + url + '"></div><div class="busy" role="status"><div id="bt">正在认衣服，几秒就好</div><progress id="bp"></progress></div>';
  try {
    const got = await (me.only ? Seg.shoes : Seg.find)(me.src, { quick: true, shoe: me.shoe && !me.want, want: me.want, solo: me.solo, split: me.split, tell: (n, p) => { if (A !== me || !$('bt')) return; if (p < 1) { $('bt').textContent = '正在准备抠图工具，只有第一次要等'; $('bp').max = 1; $('bp').value = p; } else { $('bt').textContent = '正在认衣服，几秒就好'; $('bp').removeAttribute('value'); } } });
    if (A !== me) return; me.cuts = {}; me.lev = null; me.info = got.info; for (const k in got) me.cuts[k] = got[k].cut;
    if (me.only) { if (!me.cuts.shoe) return none('没找到鞋', '换一张背景干净一点、鞋占画面大一点的。'); me.pose = Pose.of(me.cuts.shoe); return await results(); }
    /* 画面里没有人，认出来的又只是一小片：多半是单独拍的鞋或别的东西 */
    if (!me.want && got.info && got.info.head < .004 && !got.bottom && (!got.top || got.top.area < .12)) return none('没认出衣服', '如果拍的是鞋，点「这是鞋」。衣服的话换一张正面的，让它占画面大一点。');
    if (!Object.keys(me.cuts).length) return none('没认出衣服', '换一张正面的，让衣服占画面大一点。也可以自己把它圈出来。'); await results();
  } catch (e) { if (A === me) none('抠衣服没成功', '可能是网络断了，再试一次。也可以自己把它圈出来。'); }
}
function none(t, d) { $('aFoot').hidden = true; $('aBody').innerHTML = '<p class="big">' + t + '</p><p>' + d + '</p>' + Tips.after(A.src, { shoe: !!A.only }) + '<div class="shot"><img alt="刚拍的照片" src="' + A.src.toDataURL('image/jpeg', .8) + '"></div><div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap"><button class="btn' + (A.only ? ' ink' : '') + '" data-again>换一张</button>' + (A.only ? '<button class="btn" data-hand="shoe">圈出鞋</button>' : '<button class="btn ink" data-shoe>这是鞋</button><button class="btn" data-hand="top">圈出上衣</button><button class="btn" data-hand="bottom">圈出裤子</button>') + '</div>'; }
/* 自动校准：扶正、修拍摄角度、调匀光线。A.cuts 一直是没动过的，“修一下”改的也是它 */
async function level() {
  const me = A, ks = Object.keys(me.cuts); if (me.only) { if (!me.pose) me.pose = Pose.of(me.cuts.shoe); return me.flat ? me.cuts : { shoe: Pose.turn(me.cuts.shoe, me.pose) }; } if (me.flat) return me.cuts; if (me.lev && ks.length === Object.keys(me.lev.of).length && ks.every(k => me.lev.of[k] === me.cuts[k])) return me.lev.cuts;
  const of = Object.assign({}, me.cuts); try { const r = await Level.auto(me.src, of); me.lev = { of, cuts: r.cuts, info: r.info }; return r.cuts; } catch (e) { me.lev = null; me.flat = true; return me.cuts; }
}
/* 单独拍的鞋：找出鞋的长边。竖着拍的转成鞋头朝前（朝下），再按俯视压短；横着的是侧面，只摆平 */
const Pose = {
  of(cut) {
    const k = Math.min(1, 220 / Math.max(cut.width, cut.height)), w = Math.round(cut.width * k), h = Math.round(cut.height * k), d = Seg.pixels(cut, w, h).data, p = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 128) p.push(x, y);
    /* 一双鞋中间有条缝，顺着缝就是鞋的方向；看不出缝就取最窄的方向 */
    const across = t => { const c = Math.cos(t), s = Math.sin(t), v = new Float64Array(p.length / 2); for (let i = 0; i < v.length; i++) v[i] = p[i * 2] * c + p[i * 2 + 1] * s; const o = v.slice().sort(), a = o[o.length * .012 | 0], b = o[o.length * .988 | 0], n = 36, bin = new Float32Array(n); for (const q of v) { const j = (q - a) / (b - a) * n | 0; if (j >= 0 && j < n) bin[j]++; } let gap = 1; for (let j = Math.round(n * .3); j <= n * .7; j++) gap = Math.min(gap, bin[j] / Math.max(1, Math.min(Math.max(...bin.subarray(0, j)), Math.max(...bin.subarray(j + 1))))); return { w: b - a, gap }; };
    let best = null; for (let a = -90; a < 90; a += 3) { const t = a * Math.PI / 180, s = across(t), l = across(t + Math.PI / 2).w, c = s.w / l + .8 * s.gap; if (!best || c < best.c) best = { c, a, ratio: l / s.w }; }
    /* 又长又扁还横着的，是从侧面拍的一只，只摆平 */
    if (Math.abs(best.a) > 52 && best.ratio > 1.75) return { base: best.a > 0 ? 90 - best.a : -90 - best.a, flat: true, one: false, n: 0 };
    /* 鞋口里面最暗，暗的那头是脚跟，另一头是鞋头 */
    const c = Math.cos((best.a + 90) * Math.PI / 180), s = Math.sin((best.a + 90) * Math.PI / 180), R = 5, v = []; for (let y = R; y < h - R; y += 2) for (let x = R; x < w - R; x += 2) { let l = 0, m = 0; for (let b = -R; b <= R; b += 2) for (let a = -R; a <= R; a += 2) { const i = ((y + b) * w + x + a) * 4; if (d[i + 3] > 200) { l += d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11; m++; } } if (m > 33) v.push([l / m, x * c + y * s]); }
    v.sort((a, b) => a[0] - b[0]); const mean = l => l.reduce((t, q) => t + q[1], 0) / Math.max(1, l.length), low = mean(v.slice(0, Math.ceil(v.length * .12))) >= mean(v);
    return { base: (low ? 180 : 0) - best.a, flat: false, one: best.ratio > 1.9, n: 0 };
  },
  /* 一双鞋只取完整的那只，左右翻过来配成一双。另一只常被挡住一截，直接用会缺一块 */
  pair(t, o, floor) {
    const M = mask(t), W = M.W, H = M.H, b = bbox(M), bw = b.x1 - b.x0, bh = b.y1 - b.y0; let one = t, left = true, solo = o.one;
    if (!solo) {
      /* 上下两头各有一个豁口，连起来就是两只鞋的分界 */
      const top = [], low = []; for (let x = b.x0; x < b.x1; x++) { let u = b.y1, v = b.y0; for (let y = b.y0; y < b.y1; y++) if (M.m[y * W + x]) { if (y < u) u = y; v = y; } top.push(u); low.push(v); }
      const dent = (f, s) => { let best = [-1e9, bw >> 1]; for (let x = Math.round(bw * .22); x < bw * .78; x++) { let l = 1e9, r = 1e9; for (let i = 0; i < x; i++) l = Math.min(l, s * f[i]); for (let i = x + 1; i < bw; i++) r = Math.min(r, s * f[i]); const e = s * f[x] - Math.max(l, r), d = e - Math.abs(x / bw - .5) * bh * .35; if (d > best[0]) best = [d, x, e]; } return best; }, [, i0] = dent(top, 1), [, i1, toes] = dent(low, -1), x0 = i0 + b.x0, x1 = i1 + b.x0, y0 = top[i0], y1 = low[i1], at = y => Math.min(1, Math.max(0, (y - y0) / Math.max(1, y1 - y0))), mid = y => x0 + (x1 - x0) * at(y);
      /* 鞋头那边没有豁口、又细长：其实只有一只 */
      if (toes < bh * .03 && bh > bw * 1.1) solo = true; else {
      /* 分界上露出来的地板：从上面的豁口一直通到下面的豁口，才算 */
      const px = Seg.pixels(t, W, H).data, fl = floor && Seg.pixels(floor, W, H).data, hole = new Uint8Array(W * H), st = [], near = bw * .12; let through = false;
      if (fl) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (fl[(y * W + x) * 4 + 3] > 100 && Math.hypot(x - x0, y - y0) < near) { hole[y * W + x] = 1; st.push(y * W + x); }
      while (st.length) { const i = st.pop(), x = i % W, y = i / W | 0; if (Math.hypot(x - x1, y - y1) < near) through = true; for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < W * H && !hole[j] && fl[j * 4 + 3] > 100) { hole[j] = 1; st.push(j); } }
      let n = [0, 0]; for (let y = b.y0; y < b.y1; y++) for (let x = b.x0; x < b.x1; x++) if (M.m[y * W + x] && !(through && hole[y * W + x])) n[x < mid(y) ? 0 : 1]++; left = n[0] >= n[1];
      /* 前面那只是鼓的，分界往后面那只弯出去一点，再贴着附近的暗缝走 */
      const bend = through ? 0 : bw * .12 * (left ? 1 : -1), room = Math.max(3, bw * .05), line = y => mid(y) + bend * Math.sin(Math.PI * at(y)), cost = (x, y) => { const i = (y * W + x) * 4; return px[i + 3] < 90 || (through && hole[i / 4]) ? .01 : .6 + (px[i] * .3 + px[i + 1] * .59 + px[i + 2] * .11) / 510; }, D = [], from = [];
      for (let y = b.y0; y < b.y1; y++) { const d = new Float64Array(W).fill(1e9), f = new Int16Array(W); for (let x = Math.max(b.x0, Math.ceil(line(y) - room)); x <= Math.min(b.x1 - 1, line(y) + room); x++) { let q = 0, a = x; if (y > b.y0) { q = 1e9; for (let s = -3; s < 4; s++) { const v = D[D.length - 1][x + s]; if (v != null && v + Math.abs(s) * .03 < q) { q = v + Math.abs(s) * .03; a = x + s; } } } d[x] = q + cost(x, y); f[x] = a; } D.push(d); from.push(f); }
      let x = 0; const end = D[D.length - 1], path = []; for (let i = 1; i < W; i++) if (end[i] < end[x]) x = i; for (let y = D.length - 1; y >= 0; y--) { path.unshift([(x + .5) / M.k, (y + b.y0 + .5) / M.k]); x = from[y][x]; }
      for (let n = 0; n < 3; n++) for (let i = 2; i < path.length - 2; i++) path[i][0] = (path[i - 2][0] + path[i - 1][0] + path[i][0] + path[i + 1][0] + path[i + 2][0]) / 5;
      const e = left ? 0 : t.width, g = (one = Seg.canvas(t.width, t.height)).getContext('2d'); g.drawImage(t, 0, 0);
      if (through) { const c = Seg.canvas(W, H), k = c.getContext('2d'), q = k.createImageData(W, H); for (let i = 0; i < W * H; i++) q.data[i * 4 + 3] = hole[i] ? 255 : 0; k.putImageData(q, 0, 0); g.globalCompositeOperation = 'destination-out'; g.drawImage(c, 0, 0, t.width, t.height); }
      g.globalCompositeOperation = 'destination-in'; g.beginPath(); [[e, 0], [path[0][0], 0], ...path, [path[path.length - 1][0], t.height], [e, t.height]].forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill();
      }
    }
    /* 切下来的零碎不要，只留最大的一块 */
    const m = mask(one), id = new Int32Array(m.W * m.H), size = [0]; for (let s = 0; s < id.length; s++) { if (!m.m[s] || id[s]) continue; const q = [s], c = size.length; let n = 0; id[s] = c; while (q.length) { const i = q.pop(), x = i % m.W; n++; for (const j of [x ? i - 1 : -1, x < m.W - 1 ? i + 1 : -1, i - m.W, i + m.W]) if (j >= 0 && j < id.length && m.m[j] && !id[j]) { id[j] = c; q.push(j); } } size.push(n); } const c0 = size.indexOf(Math.max(...size)); for (let i = 0; i < id.length; i++) if (id[i] !== c0) m.m[i] = 0;
    if (one !== t && size.length > 2) { const c = Seg.canvas(m.W, m.H), k = c.getContext('2d'), q = k.createImageData(m.W, m.H); for (let i = 0; i < id.length; i++) { const x = i % m.W; let on = 0; for (let v = -2; v < 3 && !on; v++) for (let u = -2; u < 3; u++) if (x + u >= 0 && x + u < m.W && m.m[i + u + v * m.W]) { on = 1; break; } q.data[i * 4 + 3] = on * 255; } k.putImageData(q, 0, 0); const g = one.getContext('2d'); g.globalCompositeOperation = 'destination-in'; g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(c, 0, 0, one.width, one.height); g.globalCompositeOperation = 'source-over'; }
    const q = bbox(m), x = Math.max(0, q.x0 / m.k - 2 | 0), y = Math.max(0, q.y0 / m.k - 2 | 0), w = Math.min(t.width, Math.ceil(q.x1 / m.k) + 2) - x, h = Math.min(t.height, Math.ceil(q.y1 / m.k) + 2) - y, gap = Math.round(w * .12), z = Seg.canvas(w * 2 + gap, h), g = z.getContext('2d'); const put = () => g.drawImage(one, x, y, w, h, 0, 0, w, h);
    g.save(); if (!left) g.translate(w + gap, 0); put(); g.restore(); g.translate(left ? z.width : w, 0); g.scale(-1, 1); put(); return z;
  },
  /* 转个方向：先掉头，再当成侧面 */
  now(o) { return { deg: o.base + [0, 180, 90, 270][o.n], side: o.n > 1 ? !o.flat : o.flat, one: o.one }; }, /* 摆齐以后总是一双 */
  turn(cut, q) {
    const o = Pose.now(q), a = o.deg * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), w = cut.width * c + cut.height * s, h = cut.width * s + cut.height * c, f = o.side ? 1 : .74, spin = im => { const t = Seg.canvas(w, h * f), g = t.getContext('2d'); g.imageSmoothingQuality = 'high'; g.setTransform(1, 0, 0, f, t.width / 2, t.height / 2); g.rotate(a); g.drawImage(im, -cut.width / 2, -cut.height / 2); return t; }, t = spin(cut); return o.side ? t : Pose.pair(t, o, cut.floor && spin(cut.floor));
  },
  next(o) { return Object.assign({}, o, { n: (o.n + 1) % 4 }); }
};
const atEdge = c => { const M = mask(c), b = bbox(M); return b.x0 < 2 || b.y0 < 2 || b.x1 > M.W - 2 || b.y1 > M.H - 2; };
function oneNote() {
  const i = A.info; if (A.only || !i || !i.one) return ''; const k = A.cuts.bottom ? 'bottom' : 'top';
  return (i.sure ? '' : '<p>只看到一件，我当成' + KN[k] + '了。不对的话，在下面点一下就改。</p>') + (i.both && !A.want ? '<p class="dim">' + (i.sure ? '只看到一件' + KN[k] + '。' : '') + '<button class="link" data-split>其实是上衣和裤子两件</button></p>' : '');
}
function levelNote() {
  if (A.only) return Tips.after(A.src, { shoe: true, edge: atEdge(A.cuts.shoe) }) + '<p class="dim">' + (Pose.now(A.pose).side ? '侧面拍的，会摆在脚边看颜色。' : '鞋头已经转向前，会接到裤脚下面。取的是拍得完整的那只，另一只是它左右翻过来的。') + '方向不对就转一下。</p><p><button class="btn" data-spin>转个方向</button></p>';
  const i = A.lev && A.lev.info, ks = i ? KINDS.filter(k => i[k] && i[k].tilt != null) : [], d = ks.length ? Math.round(Math.max(...ks.map(k => i[k].tilt))) : 0, bad = ks.some(k => i[k].turned), over = A.info && A.info.over > .03;
  if (A.flat) return '<p class="dim">现在是照片原来的样子。<br><button class="link" style="margin-left:-6px" data-flat="">自动校准</button></p>';
  return '<p class="dim">' + (d > 1 ? '照片歪了约 ' + d + ' 度，已经扶正，光线也调匀了。' : '角度基本是正的，光线调匀了。') + '<br><button class="link" style="margin-left:-6px" data-flat="1">用原来的样子</button></p>' + Tips.after(A.src, { over, turned: bad }) + '<p class="dim">这是快速抠的，先看配不配。回家可以在「衣柜」里精修。</p>';
}
/* 上衣、裤子认反了：只有这一件就直接换；还有另一件的，多半是一件被拆成两半，合起来重认 */
function recall(k, to) {
  if (k === to || !A.cuts[k]) return; A.split = false; A.want = A.want ? to : ''; A.names = {}; if (A.cuts[to] && !(A.hand && A.hand[k])) { A.want = to; A.solo = true; return analyse(A.was); }
  A.cuts = Object.assign({}, A.cuts, { [to]: A.cuts[k] }); delete A.cuts[k]; if (A.hand && A.hand[k]) { A.hand[to] = true; delete A.hand[k]; } A.solo = true; A.lev = null; if (A.info) A.info.sure = true; A.pick = to; results();
}
const kindSeg = (k, at) => '<div class="seg two2" role="group" aria-label="这件是">' + ['top', 'bottom'].map(v => '<button ' + at + '="' + v + '" data-k="' + k + '" aria-pressed="' + (v === k) + '">' + KN[v] + '</button>').join('') + '</div>';
async function results(keep) {
  const now = A; if (!now.flat && $('bt')) { $('bt').textContent = '正在扶正、调匀光线'; $('bp').removeAttribute('value'); } $('aNext').disabled = true; const C = await level(); $('aNext').disabled = false; if (A !== now) return;
  const P = place(C, A.cuts, A.only && Object.assign(Pose.now(A.pose), { one: false })), ks = KINDS.filter(k => P[k]); A.P = P; A.raw = A.raw || {};
  if (!keep) { A.names = {}; A.on = {}; A.cal = null; A.pick = ks.find(k => !P[k].peek) || ks[0]; ks.forEach(k => A.on[k] = A.mode === 'home' ? !P[k].part || ks.length === 1 : k === A.pick); if (!ks.some(k => A.on[k])) A.on[A.pick] = true; }
  ks.forEach(k => { if (A.on[k] == null) A.on[k] = true; P[k].colors = colorsOf(P[k].cut); }); if (!P[A.pick]) A.pick = ks[0]; tint(); show();
}
const auto = (k, p) => { const b = cname(p.colors[0]) + (k === 'top' && (p.an.hem * p.T.s + p.T.y) > 520 ? '长外套' : KN[k]); let t = b, i = 2; while (S.items.some(x => !x.demo && x.name === t)) t = b + i++; return t; };
/* 用身上另一件录过的衣服当参照，把灯光偏色拉回来 */
function tint() {
  const P = A.P, k = A.pick, o = k === 'top' ? 'bottom' : 'top', ref = A.cal && byId(A.cal); A.gain = null; if (A.mode !== 'new') return; P[k].show = P[k].cut; P[k].shown = P[k].colors; if (!ref || !P[o]) return;
  if (L(ref.colors[0])[0] < 20 || L(P[o].colors[0])[0] < 12) { A.cal = null; return toast('这件颜色太深，校不准，换浅一点的'); }
  const a = rgb(ref.colors[0]).map(v => LIN[v]), b = rgb(P[o].colors[0]).map(v => LIN[v]); A.gain = a.map((v, i) => Math.min(1.8, Math.max(.55, v / Math.max(.004, b[i])))); P[k].show = dye(P[k].cut, A.gain); P[k].shown = colorsOf(P[k].show);
}
function dye(cut, gain) {
  const lut = gain.map(q => Uint8Array.from({ length: 256 }, (_, n) => toS(LIN[n] * q))), c = Seg.canvas(cut.width, cut.height), g = c.getContext('2d'); g.drawImage(cut, 0, 0); const d = g.getImageData(0, 0, c.width, c.height), p = d.data; for (let i = 0; i < p.length; i += 4) { p[i] = lut[0][p[i]]; p[i + 1] = lut[1][p[i + 1]]; p[i + 2] = lut[2][p[i + 2]]; } g.putImageData(d, 0, 0); return c;
}
function show() {
  const P = A.P, ks = KINDS.filter(k => P[k]), nw = A.mode === 'new', b = $('aBody'), o = A.pick === 'top' ? 'bottom' : 'top', refs = nw && P[o] ? S.items.filter(i => i.kind === o && i.status === 'home' && !i.demo) : [];
  b.innerHTML = '<p class="big">找到了' + ks.map(k => KN[k]).join('、') + '</p>' + oneNote() + levelNote() + ks.map(k => { const p = P[k], c = (nw && k === A.pick ? p.shown : p.colors)[0], on = A.on[k];
    return '<div class="got' + (on ? '' : ' off') + '"><div class="pv" data-pv="' + k + '"></div><div><input type="text" data-n="' + k + '" maxlength="16" aria-label="' + KN[k] + '的名字" value="' + esc(A.names[k] || auto(k, { colors: [c], an: p.an, T: p.T })) + '"><div class="r"><span class="sw" style="background:' + c + '"></span><button class="link" data-fix="' + k + '">修一下</button></div>' +
      (k === 'shoe' ? '' : kindSeg(k, 'data-is')) + (p.peek ? '<div class="dim">只拍到下面一截，默认不录</div>' : p.part ? '<div class="dim">' + (k === 'top' ? '下摆' : '裤脚') + '没拍全，长短会不准</div>' : '') + '<label class="chk"><input type="checkbox" data-on="' + k + '"' + (on ? ' checked' : '') + '>' + (nw ? (k === A.pick ? '这件是新的' : '也录进衣柜') : '录这件') + '</label></div></div>'; }).join('') +
    (nw && ks.filter(k => k !== 'shoe').length > 1 ? '<h3>哪件是新的</h3><div class="cal">' + ks.map(k => '<button data-pick="' + k + '" aria-pressed="' + (k === A.pick) + '">' + KN[k] + '</button>').join('') + '</div>' : '') +
    (refs.length ? '<h3>身上这' + (o === 'top' ? '件上衣' : '条裤子') + '，家里录过吗？选了能校准颜色</h3><div class="cal"><button data-cal="" aria-pressed="' + !A.cal + '">没录过</button>' + refs.map(i => '<button data-cal="' + i.id + '" aria-pressed="' + (A.cal === i.id) + '"><span class="sw" style="background:' + i.colors[0] + '"></span>' + esc(i.name) + '</button>').join('') + '</div>' : '');
  ks.forEach(k => { const c = document.createElement('canvas'), s = nw && k === A.pick ? P[k].show : P[k].cut; c.width = s.width; c.height = s.height; c.getContext('2d').drawImage(s, 0, 0); b.querySelector('[data-pv=' + k + ']').append(c); });
  $('aNext').textContent = nw ? '看配不配' : '存进衣柜'; $('aFoot').hidden = false;
}
$('aBody').addEventListener('input', e => { if (e.target.dataset.n) A.names[e.target.dataset.n] = e.target.value.trim(); });
$('aBody').addEventListener('change', e => { const k = e.target.dataset.on; if (!k) return; if (A.mode === 'new' && k === A.pick) { e.target.checked = true; return; } A.on[k] = e.target.checked; e.target.closest('.got').classList.toggle('off', !A.on[k]); });
hit('aBody', b => {
  if (meHit(b)) return; const d = b.dataset; if (d.f) return $(d.f).click(); if ('again' in d) return ask(); if ('what' in d) { A.only = d.what === 'shoe'; A.want = A.only ? '' : d.what; return ask(); } if (d.is) return recall(d.k, d.is); if ('split' in d) { A.want = ''; A.solo = false; A.split = true; return analyse(A.was); } if ('shoe' in d) { A.only = true; A.want = ''; return analyse(A.was); } if ('spin' in d) { A.pose = Pose.next(A.pose); return results(true); } if ('flat' in d) { A.flat = !!d.flat; return results(true); } if (d.fix) return openFix(d.fix); if (d.hand) { A.cuts = A.cuts || {}; A.cuts[d.hand] = Seg.canvas(A.src.width, A.src.height); return openFix(d.hand, true); }
  if (d.pick) { if (d.pick !== A.pick) { A.on[A.pick] = false; A.pick = d.pick; A.on[A.pick] = true; A.cal = null; tint(); show(); } return; } if ('cal' in d) { A.cal = d.cal || null; tint(); show(); }
});
$('aNext').onclick = () => {
  if (forMe()) return saveShot();
  const ks = KINDS.filter(k => A.P[k] && A.on[k]); if (!ks.length) return toast('先勾一件要录的'); if (S.demo) endDemo(); const ph = uid(), nw = A.mode === 'new', only = !!A.only; let first; if (!only) keepSrc(ph, A.src);
  ks.forEach(k => {
    const p = A.P[k], isNew = nw && k === A.pick, cut = isNew ? p.show : p.cut, colors = isNew ? p.shown : p.colors, url = cut.toDataURL('image/webp', .9), bin = atob(url.split(',')[1]), u8 = Uint8Array.from(bin, c => c.charCodeAt(0)), blob = new Blob([u8], { type: url.slice(5, url.indexOf(';')) });
    const it = { id: uid() + k[0], kind: k, name: A.names[k] || auto(k, { colors, an: p.an, T: p.T }), colors, status: isNew ? 'new' : 'home', calibrated: !isNew || !!A.cal, outfits: [], w: p.w, h: p.h, T: p.T, an: p.an, photo: ph, at: Date.now() }; if (!only) Object.assign(it, { rough: true, src: '', T0: Object.assign({}, p.T), gain: isNew && A.cal ? A.gain : null, flat: !!A.flat, hand: !!(A.hand && A.hand[k]), solo: !!(A.solo || (A.info && A.info.one)) });
    const im = new Image(); im.src = url; S.pic[it.id] = { url, im }; S.items.push(it); saveItem(it, blob); if (isNew || !first) first = it;
  });
  S.items.filter(i => i.photo === ph).forEach(i => { S.sel[i.kind] = i.id; }); S.vs = S.right = null; if (nw) { S.trying = first.id; S.turned = 0; S.mode = 'all'; if (A.cal) { const c = byId(A.cal); S.sel[c.kind] = c.id; } else settle(); }
  $('add').hidden = true; A = null; render(); if (!nw) toast('存好了');
};

/* ───── 修一下：擦掉、补回、圈出来 ───── */
let X = null; const cv = $('cv'), TOOLS = { erase: ['擦掉', '多出来的地方，涂一下就没了。'], restore: ['补回', '被抠掉的地方，涂一下就回来。'], lasso: ['圈出来', '沿着边画一圈，松手就抠好。'], move: ['移动', '一指挪动画面，两指放大。'] };
function openFix(k, hand) { X = { k, hand, tool: hand ? 'lasso' : 'erase', cut: Seg.canvas(A.src.width, A.src.height), p: new Map() }; X.cut.getContext('2d').drawImage(A.cuts[k], 0, 0); $('fix').hidden = false; const w = $('xWork'), s = Math.min((w.clientWidth - 16) / A.src.width, (w.clientHeight - 16) / A.src.height), d = devicePixelRatio || 1; X.fit = s; cv.style.width = A.src.width * s + 'px'; cv.style.height = A.src.height * s + 'px'; cv.width = A.src.width * s * d; cv.height = A.src.height * s * d; X.V = { s: s * d, x: 0, y: 0 }; tool(X.tool); }
function tool(t) { X.tool = t; $('tools').innerHTML = Object.keys(TOOLS).map(k => '<button data-t="' + k + '" aria-pressed="' + (k === t) + '">' + TOOLS[k][0] + '</button>').join(''); $('hint').textContent = TOOLS[t][1]; paint(); }
hit('tools', b => tool(b.dataset.t));
function paint() { const g = cv.getContext('2d'), V = X.V; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = PAPER; g.fillRect(0, 0, cv.width, cv.height); g.setTransform(V.s, 0, 0, V.s, V.x, V.y); g.globalAlpha = .28; g.drawImage(A.src, 0, 0); g.globalAlpha = 1; g.drawImage(X.cut, 0, 0); if (X.path && X.path.length > 1) { g.beginPath(); X.path.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.lineWidth = 6 / V.s * 2; g.strokeStyle = '#1B1D20'; g.stroke(); g.lineWidth = 3 / V.s * 2; g.strokeStyle = '#FFD21F'; g.stroke(); } }
const raw = e => { const r = cv.getBoundingClientRect(), d = cv.width / r.width; return { x: (e.clientX - r.left) * d, y: (e.clientY - r.top) * d }; }, inv = p => ({ x: (p.x - X.V.x) / X.V.s, y: (p.y - X.V.y) / X.V.s });
function brush(a, b) { const g = X.cut.getContext('2d'), r = 15 * (cv.width / cv.clientWidth) / X.V.s; g.save(); if (X.tool === 'erase') { g.globalCompositeOperation = 'destination-out'; g.lineCap = 'round'; g.lineWidth = r * 2; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x + .01, b.y); g.stroke(); } else { const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (r / 2))); g.beginPath(); for (let i = 0; i <= n; i++) { const x = a.x + (b.x - a.x) * i / n, y = a.y + (b.y - a.y) * i / n; g.moveTo(x + r, y); g.arc(x, y, r, 0, 7); } g.clip(); g.drawImage(A.src, 0, 0); } g.restore(); }
cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); const p = raw(e); X.p.set(e.pointerId, p); if (X.p.size === 2) { X.path = null; const [a, b] = [...X.p.values()]; X.d = Math.hypot(a.x - b.x, a.y - b.y); } else if (X.tool === 'lasso') X.path = [inv(p)]; else if (X.tool !== 'move') { brush(inv(p), inv(p)); paint(); } });
cv.addEventListener('pointermove', e => { if (!X || !X.p.has(e.pointerId)) return; const o = X.p.get(e.pointerId), p = raw(e), V = X.V; X.p.set(e.pointerId, p); if (X.p.size === 2) { const [a, b] = [...X.p.values()], d = Math.hypot(a.x - b.x, a.y - b.y), z = d / Math.max(1, X.d), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2; V.x = mx + (V.x - mx) * z + (p.x - o.x) / 2; V.y = my + (V.y - my) * z + (p.y - o.y) / 2; V.s *= z; X.d = d; } else if (X.tool === 'move') { V.x += p.x - o.x; V.y += p.y - o.y; } else if (X.tool === 'lasso') { if (X.path) X.path.push(inv(p)); } else brush(inv(o), inv(p)); paint(); });
const up = e => { if (!X || !X.p.delete(e.pointerId)) return; if (X.tool === 'lasso' && X.path) { if (X.path.length > 10) { const c = Seg.canvas(A.src.width, A.src.height), g = c.getContext('2d'); g.beginPath(); X.path.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.closePath(); g.clip(); g.drawImage(A.src, 0, 0); X.cut = c; X.path = null; tool('erase'); } X.path = null; } paint(); };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('wheel', e => { e.preventDefault(); const p = raw(e), z = Math.exp(-e.deltaY * .0012); X.V.x = p.x + (X.V.x - p.x) * z; X.V.y = p.y + (X.V.y - p.y) * z; X.V.s *= z; paint(); }, { passive: false });
$('xCancel').onclick = () => { if (X.hand) delete A.cuts[X.k]; $('fix').hidden = true; X = null; };
$('xOk').onclick = () => { const M = mask(X.cut); if (!M.m.some(Boolean)) return toast(X.k === 'me' || X.k === 'acc' && !X.hand ? '都擦掉了，留一点' : X.k === 'acc' ? '还没圈出来' : '还没圈出衣服'); A.cuts[X.k] = X.cut; (A.hand = A.hand || {})[X.k] = true; if (X.k === 'me') { $('fix').hidden = true; X = null; fitMe(); return tunePage(); } if (X.k === 'acc') { $('fix').hidden = true; X = null; fitAcc(); return accPage(); } const first = !A.P; $('fix').hidden = true; X = null; results(!first); };

/* ───── 精修：在外面用快速版抠的，回家用大工具重抠一遍，前后都给看，再决定换不换 ───── */
let F = null; const rough = () => S.items.filter(i => i.rough && (i.src || S.src[i.photo]));
function fineBar() {
  const l = rough(); if (!l.length) return ''; const big = l.some(i => i.kind === 'shoe') ? ['cloth', 'person'] : ['cloth'];
  Seg.has(big).then(ok => { if (ok && $('fineTip')) $('fineTip').textContent = '重抠一遍，边缘更干净。换不换你来定。'; });
  return '<div class="fine"><p><b>' + l.length + ' 件是快速抠的</b><span id="fineTip">精修要下载约 ' + (big[1] ? 95 : 60) + ' MB 的工具，只有第一次。连上 Wi-Fi 再点。</span></p><button class="btn ink" data-fine>精修</button></div>';
}
async function polish() {
  const me = F = { done: [], miss: [] }, l = rough(), ph = [...new Set(l.map(i => i.photo))]; $('fine').hidden = false; $('pFoot').hidden = true;
  $('pBody').innerHTML = '<p class="big">正在精修</p><div class="busy" role="status"><div id="pt"></div><progress id="pp"></progress></div><p class="dim" style="margin-top:16px">没换之前，衣柜里什么都不会变。中途退出会停下，下次再来。</p>';
  const say = t => { if (F === me && $('pt')) { $('pt').textContent = t; $('pp').removeAttribute('value'); } };
  try {
    for (let n = 0; n < ph.length; n++) {
      const its = l.filter(i => i.photo === ph[n] && byId(i.id)), t = '第 ' + (n + 1) + ' 张，共 ' + ph.length + ' 张'; if (!its.length) continue; say(t); let src = S.src[ph[n]];
      if (!src) { const im = new Image(); im.src = blobUrl(its[0].src); try { await im.decode(); } catch (e) { me.miss.push(...its); continue; } src = Seg.canvas(im.naturalWidth, im.naturalHeight); src.getContext('2d').drawImage(im, 0, 0); }
      const cl = its.filter(i => i.kind !== 'shoe'), got = await Seg.find(src, { shoe: its.some(i => i.kind === 'shoe'), want: cl.length === 1 ? cl[0].kind : '', solo: cl.length === 1 && cl[0].solo, split: cl.length > 1 || (cl[0] && cl[0].solo === false), tell: (_, p) => { if (F !== me || !$('pt')) return; if (p < 1) { $('pt').textContent = '第一次要下载精修工具，以后就不用了'; $('pp').max = 1; $('pp').value = p; } else say(t); } }); if (F !== me) return;
      const was = cl.length ? await Seg.find(src, { quick: true, split: cl.length > 1 }) : {}; if (F !== me) return; /* 再快速抠一遍来对照，看精修的有没有少一截 */
      const cuts = {}; for (const k in got) cuts[k] = got[k].cut; if (!Object.keys(cuts).length) { me.miss.push(...its); continue; }
      const lev = its[0].flat ? { cuts, plain: {} } : await Level.auto(src, cuts, { iron: 1 }), P = place(lev.cuts, cuts), raw = Object.keys(lev.plain).length ? place(Object.assign({}, lev.cuts, lev.plain), cuts) : {}; if (F !== me) return;
      its.forEach(it => {
        const p = P[it.kind]; if (!p) return me.miss.push(it); const q = it.kind !== 'shoe' && (was[it.kind] || (cl.length === 1 && Object.values(was).length === 1 && Object.values(was)[0])), part = !!q && Seg.lack(q.cut, cuts[it.kind]) > LACK, tint = c => it.gain ? dye(c, it.gain) : c, cut = tint(p.cut), as = lev.plain[it.kind] && raw[it.kind] ? tint(raw[it.kind].cut) : null, a = it.T0 || it.T, r = it.T.s / a.s;
        /* 调过大小和位置的，照样搬过来 */
        me.done.push({ it, cut, iron: cut, as, w: p.w, h: p.h, an: p.an, colors: colorsOf(cut), T: { s: p.T.s * r, x: it.T.x + r * (p.T.x - a.x), y: it.T.y + r * (p.T.y - a.y) }, use: !it.hand && !part, part });
      });
    }
  } catch (e) { if (F === me) { $('pBody').innerHTML = '<p class="big">精修没成功</p><p>可能是网络断了，或者手机内存不够。原来的都还在，换个时间再试，用电脑也行。</p>'; } return; }
  if (F === me) pickFine();
}
/* 精修比快速抠的少了三成以上，多半是大工具没看懂这张，先选快速抠的。三成是用有标准答案的照片定的 */
const LACK = .3;
function pickFine() {
  const b = $('pBody'), d = F.done; $('pFoot').hidden = !d.length;
  b.innerHTML = (d.length ? '<p class="big">选一张留下</p>' : '<p class="big">大工具没认出来</p><p>还是用原来的吧。</p>') + d.map((c, i) => '<div class="two"><h3>' + esc(c.it.name) + '</h3>' + (c.part ? '<p class="dim why">精修的这张好像没抠全，先帮你选了快速抠的。看着更好再换。</p>' : '') + '<button data-c="' + i + '" data-u="" aria-pressed="' + !c.use + '"><span class="pv">' + img(c.it) + '</span>快速抠的' + (c.it.hand ? '，你修过' : '') + '</button><button data-c="' + i + '" data-u="1" aria-pressed="' + c.use + '"><span class="pv" data-n="' + i + '"></span>精修的</button>' + (c.as ? '<label class="chk"><input type="checkbox" data-iron="' + i + '" checked>把皱褶熨平</label>' : '') + '</div>').join('') + (d.length && F.miss.length ? '<p class="dim">' + F.miss.map(i => esc(i.name)).join('、') + '没认出来，先留着原来的。</p>' : '');
  d.forEach((c, i) => b.querySelector('[data-n="' + i + '"]').append(c.cut));
}
hit('pBody', b => { const c = F && F.done[b.dataset.c]; if (!c) return; c.use = !!b.dataset.u; b.parentNode.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); });
$('pBody').onchange = e => { const i = e.target.dataset.iron, c = F && F.done[i]; if (!c) return; c.cut = e.target.checked ? c.iron : c.as; c.colors = colorsOf(c.cut); $('pBody').querySelector('[data-n="' + i + '"]').replaceChildren(c.cut); };
const offFine = () => { F = null; $('fine').hidden = true; closet(); };
$('pBack').onclick = $('pNo').onclick = offFine;
function newPic(it, cut, then) {
  const url = cut.toDataURL('image/webp', .9), bin = atob(url.split(',')[1]), blob = new Blob([Uint8Array.from(bin, c => c.charCodeAt(0))], { type: url.slice(5, url.indexOf(';')) }), im = new Image(); im.src = url; S.pic[it.id] = { url, im }; let id = '';
  push(async () => { if (!byId(it.id)) return; if (!id) id = (await Store.assets.upload(blob)).id; const old = it.asset; it.asset = id; await Store.db.doc('items/' + it.id).set(row(it)); if (old && old !== id) { try { await Store.assets.delete(old); } catch (e) { /* 旧图已经不在了 */ } } if (then) await then(); });
}
$('pYes').onclick = () => {
  const used = F.done.filter(c => byId(c.it.id)), n = used.filter(c => c.use).length;
  used.forEach(({ it, cut, w, h, an, colors, T, use }) => {
    const from = it.src, ph = it.photo; ['rough', 'src', 'T0', 'gain', 'flat', 'hand', 'solo'].forEach(k => delete it[k]);
    if (!use) { saveItem(it); push(() => dropSrc(from, ph)); return; }
    Object.assign(it, { w, h, an, colors, T }); newPic(it, cut, () => dropSrc(from, ph));
  });
  fresh(); wallSig = ''; offFine(); render(); toast(n ? n + ' 件换成精修的了' : '都留着原来的');
};

/* ───── 打开 ───── */
/* 不在 Claude 里打开时，把程序存一份在手机里，商场没信号也打得开（sw.js） */
const keepOffline = () => { if (navigator.serviceWorker) navigator.serviceWorker.register('sw.js').catch(() => { /* 存不了就照旧要信号 */ }); };
async function boot() {
  render(); const use = window.claude && window.claude.use, away = !use && Local, lim = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);
  if (use || away) {
    try {
      if (away) Store.local = Local;
      const [db, as] = (use ? await lim(Promise.all([window.claude.use('db'), window.claude.use('assets')]), 25000) : await Local.open()) || [];
      if (db && as) { const [s, me] = await Promise.all([lim(db.collection('items').get(), 15000), lim(db.collection('me').get().catch(() => null), 15000)]); if (!s) throw new Error('slow'); if (me) loadMe(me.docs); Store.db = db; Store.assets = as; const have = new Set(S.items.map(i => i.id)); s.docs.forEach(d => { const v = JSON.parse(JSON.stringify(d.data())); if (v && v.id && v.kind && !have.has(v.id)) S.items.push(v); }); S.items.sort((a, b) => (a.at || 0) - (b.at || 0)); }
    } catch (e) { Store.local = null; msg = away ? '这个浏览器不让存东西（无痕模式？），录的衣服关掉就没了' : '衣柜没打开，刷新一下再试'; }
  }
  booting = false; const nw = S.items.filter(i => i.status === 'new').pop(); if (nw && !S.trying) { S.trying = nw.id; S.sel[nw.kind] = nw.id; } settle(); render(); drain(); setTimeout(() => Seg.warm(), 1200); if (away) keepOffline();
  const f = document.createElement('link'); f.rel = 'stylesheet'; f.href = 'https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;700;900&display=swap'; document.head.append(f);
}

/* ───── 画一身。画面坐标 520×880，和量衣服那一段用的是同一套 ───── */
const byId = id => S.items.find(i => i.id === id), tryItem = () => S.trying && byId(S.trying), homes = k => S.items.filter(i => i.kind === k && i.status === 'home');
const ring = k => { const t = tryItem(); return (t && t.kind === k ? [t] : []).concat(homes(k)); }, isNew = it => !!it && it === tryItem();
const cur = k => { const l = ring(k); return l.find(i => i.id === S.sel[k]) || l[0] || null; }, outfit = o => Object.assign({ top: cur('top'), bottom: cur('bottom'), shoe: cur('shoe') }, o);
const key = o => KINDS.map(k => o[k] ? o[k].id : '').join('|'), valid = t => (t.outfits || []).filter(s => s.split('|').every(id => !id || byId(id))), unpack = s => { const o = {}; s.split('|').forEach((id, i) => { o[KINDS[i]] = id ? byId(id) : null; }); return o; };
/* 新衣服在身上就是锁着的，拨走了就是解开了 */
const isLocked = k => { const t = tryItem(); return !!t && t.kind === k && cur(k) === t; };
const UNIT = { top: '件', bottom: '条', shoe: '双' }, other = k => k === 'bottom' ? 'top' : 'bottom', hemY = t => t.T.y + t.an.hem * t.T.s;

/* 图片按需载入。small 是给小图用的缩小版 */
function pic(it) {
  let p = S.pic[it.id];
  if (!p) { if (!it.asset && !it.demo) return null; p = S.pic[it.id] = { url: urlOf(it), im: new Image() }; p.im.src = p.url; }
  if (!p.ready) p.ready = p.im.decode().then(() => { p.ok = true; }, () => { p.bad = true; });
  return p;
}
const ready = list => Promise.all(list.filter(Boolean).map(it => { const p = pic(it); return p && p.ready; }));
const urlOf = it => it.demo ? 'demo/' + it.id.slice(5) + '.webp' : blobUrl(it.asset), img = it => { const p = S.pic[it.id]; return p || it.asset || it.demo ? '<img alt="" src="' + (p ? p.url : urlOf(it)) + '">' : ''; };
function source(it, small) {
  const p = pic(it); if (!p || !p.ok) return null; if (!small) return p.im;
  if (!p.small) { const h = Math.min(1, 300 / Math.max(it.w, it.h)); p.small = Seg.canvas(it.w * h, it.h * h); const g = p.small.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(p.im, 0, 0, p.small.width, p.small.height); }
  return p.small;
}
/* 裤腰要塞在衣摆下面，不够就往上提一点 */
function lift(t, b) { if (!t || !b) return 0; return -Math.min(120, Math.max(0, b.T.y + b.an.top * b.T.s - (hemY(t) - 16))); }
/* 从一双里取一只：靠得近的时候，框里会带到另一只的一小条，只留最大的那一块 */
function foot(it, i, im, r, small) {
  const p = pic(it), n = (small ? 's' : 'b') + i; p.foot = p.foot || {}; if (p.foot[n]) return p.foot[n]; const f = it.an.feet[i], W = Math.max(1, Math.round((f.v - f.u) * r)), H = Math.max(1, Math.round((f.b - f.t) * r)), c = Seg.canvas(W, H), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, f.u * r, f.t * r, W, H, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H), a = d.data, id = new Int32Array(W * H), q = new Int32Array(W * H), size = [0]; for (let s = 0; s < id.length; s++) { if (id[s] || a[s * 4 + 3] < 24) continue; const k = size.length; let h = 0, t = 1; q[0] = s; id[s] = k; while (h < t) { const e = q[h++], x = e % W; [x && e - 1, x < W - 1 && e + 1, e - W, e + W].forEach(z => { if (z !== false && z >= 0 && z < id.length && !id[z] && a[z * 4 + 3] >= 24) { id[z] = k; q[t++] = z; } }); } size.push(t); }
  if (size.length > 2) { const big = size.indexOf(Math.max(...size)); for (let s = 0; s < id.length; s++) if (id[s] !== big) a[s * 4 + 3] = 0; g.putImageData(d, 0, 0); } return p.foot[n] = c;
}
function drawShoe(g, it, b, up, small) {
  const im = source(it, small); if (!im) return; const { s, x, y } = it.T, r = (im.naturalWidth || im.width) / it.w;
  if (!b || it.photo === b.photo) return g.drawImage(im, x, y + up - (b ? 6 : 0), it.w * s, it.h * s); /* 往裤脚里塞一点，免得中间露一条缝 */
  /* 别的照片里的鞋：左右脚分别接到裤脚下面 */
  const legs = b.an.legs.map(p => ({ x: b.T.x + p.x * b.T.s, y: b.T.y + p.y * b.T.s + up })), order = legs[0].y < legs[1].y ? [0, 1] : [1, 0];
  if (it.an.side) { const lo = Math.max(legs[0].y, legs[1].y); return g.drawImage(im, (legs[0].x + legs[1].x - it.w * s) / 2, Math.max(lo + 14, Math.min(FLY + 6, lo + it.h * s * .72)) - it.h * s, it.w * s, it.h * s); }
  /* 站着往下拍的一双：鞋头朝前，鞋口藏在裤脚里 */
  if (it.an.front) return order.forEach(i => { const f = it.an.one ? { u: 0, v: it.w, x: it.w / 2, b: it.h } : it.an.feet[i], p = legs[i], w = f.v - f.u, end = Math.max(p.y + 48, Math.min(FLY + 6, p.y + f.b * s * .7)), top = p.y - 50; g.save(); g.beginPath(); g.rect(p.x - 90, top, 180, 400); g.clip(); g.translate(p.x, end - f.b * s); if (it.an.one && i) g.scale(-1, 1); g.drawImage(im, f.u * r, 0, w * r, f.b * r, -w * s / 2, 0, w * s, f.b * s); g.restore(); });
  order.forEach(i => { const f = it.an.feet[i], p = legs[i], w = f.v - f.u, h = f.b - f.t, top = FLY - h * s - (p.y - 12) > 70 ? FLY - h * s : p.y - 12; g.drawImage(foot(it, i, im, r, small), p.x - (f.x - f.u) * s, top, w * s, h * s); });
}
function drawLegs(g, b, shoe, up, small) { if (shoe) drawShoe(g, shoe, b, up, small); const im = b && source(b, small); if (im) g.drawImage(im, b.T.x, b.T.y + up, b.w * b.T.s, b.h * b.T.s); }
/* 裤腰藏进衣摆里：两侧收圆，短外套旁边才不会露出一个直角 */
function waist(g, t) { const y = hemY(t), a = CX - 92, b = CX + 92; g.beginPath(); g.moveTo(-400, 1500); g.lineTo(-400, y + 84); g.lineTo(a - 90, y + 84); g.lineTo(a - 16, y + 56); g.lineTo(a, y + 34); g.quadraticCurveTo(a + 3, y - 18, a + 40, y - 24); g.lineTo(b - 40, y - 24); g.quadraticCurveTo(b - 3, y - 18, b, y + 34); g.lineTo(b + 16, y + 56); g.lineTo(b + 90, y + 84); g.lineTo(920, y + 84); g.lineTo(920, 1500); g.closePath(); g.clip(); }
function drawTop(g, t, k, small) { const im = source(t, small); if (!im) return; if (k) { g.shadowColor = 'rgba(8,8,10,.42)'; g.shadowBlur = 9 * k; g.shadowOffsetY = 4 * k; } g.drawImage(im, t.T.x, t.T.y, t.w * t.T.s, t.h * t.T.s); g.shadowColor = 'transparent'; }
/* k = 每个画面单位对应几个像素，投影要用 */
function drawOutfit(g, o, k, small) {
  const up = lift(o.top, o.bottom); g.save(); if (o.top && o.bottom) waist(g, o.top); drawLegs(g, o.bottom, o.shoe, up, small); g.restore();
  if (!small) drawHead(g, o, k, o.nx); if (o.top) drawTop(g, o.top, k, small); if (!small) drawLook(g, o, k, o.nx);
}
const GHOST = { top: 'M205 70Q260 92 315 70L372 96Q398 180 408 330L366 338L352 220L354 356H166L168 220L154 338L112 330Q122 180 148 96Z', bottom: 'M176 330H344L362 780H288L260 440L232 780H158Z' };
function ghost(g, k, u) { g.save(); g.setLineDash([7, 8]); g.lineWidth = 2; g.strokeStyle = '#8a8a8a'; g.stroke(new Path2D(GHOST[k])); g.setLineDash([]); g.fillStyle = '#4a4a4a'; g.font = '500 ' + 13 / (u || .65) + 'px ' + FONT; g.textAlign = 'center'; g.fillText('还没录' + KN[k], 260, k === 'top' ? 230 : 822); g.restore(); }
const FONT = '"Noto Sans SC","PingFang SC","PingFang TC","Microsoft YaHei",sans-serif';
/* 人像在画面里占的那一块 */
/* 小图从领口开始（CY、CH）；大图带上头的时候往上加高 */
const BX = 80, BW = 360, CY = 22, CH = 846, dpr = () => Math.min(3, devicePixelRatio || 1);
let BY = CY, BH = CH; const frame = () => { const up = headOn() ? UP : 0; BY = CY - up; BH = CH + up; document.body.classList.toggle('withme', !!up); };
function pen(c) { const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; return g; }
function stage(c, room) {
  const w = c.clientWidth, h = c.clientHeight, d = dpr(); if (!w || !h) return null; if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
  const g = pen(c); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); return { g, w, h, d, s: Math.min((h - room) / BH, w / BW) };
}
function drawCard(o, c, K) { const up = BH - CH; c.width = VW * K; c.height = (VH + up) * K; const g = pen(c), sp = dressed(o, K); g.fillStyle = PAPER; g.fillRect(0, 0, c.width, c.height); g.scale(K, K); if (sp) g.drawImage(sp.c, sp.x, sp.y + up, sp.w, sp.h); }

/* ───── 公用小件 ───── */
const narrow = () => innerWidth < 860, press = (el, v) => el.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v));
function strip(el, list, on, pick) {
  const h = list.map(i => '<button class="th' + (isNew(i) ? ' nw' : '') + '" data-id="' + i.id + '" aria-pressed="' + (!!on && i.id === on.id) + '" aria-label="' + esc(i.name) + '" title="' + esc(i.name) + '">' + img(i) + '</button>').join(''); el.hidden = !list.length;
  el.onclick = e => { const b = e.target.closest('button'); if (b) pick(byId(b.dataset.id)); }; if (el.sig === h) return; el.sig = h; el.innerHTML = h; const a = el.querySelector('[aria-pressed=true]'); if (a) el.scrollLeft = Math.max(0, a.offsetLeft - el.clientWidth / 2);
}
/* 换哪件会顺：新衣服不动，挑深浅拉得最开的 */
function better(o, ks) {
  const t = tryItem();
  for (const k of ks) {
    if (t && t.kind === k) continue; let best = null, score = -1;
    homes(k).forEach(it => { const n = Object.assign({}, o, { [k]: it }); if (it === o[k] || check(n)) return; const s = n.top && n.bottom ? Math.min(45, Math.abs(L(n.top.colors[0])[0] - L(n.bottom.colors[0])[0])) : 1; if (s > score) { score = s; best = { k, it }; } });
    if (best) return best;
  } return null;
}
function slip(el, o, go) {
  const bad = o.top && o.bottom && check(o), b = bad && better(o, bad.ks); el.innerHTML = bad ? '<div class="slip"><span>' + esc(bad.t) + '</span>' + (b ? '<button><i style="background:' + b.it.colors[0] + '"></i><u>换' + esc(b.it.name) + '</u></button>' : '') + '</div>' : '';
  if (b) el.querySelector('button').onclick = () => go(b.k, b.it);
}
/* 一打开就先摆一套不别扭的 */
function settle() { const o = outfit(), bad = o.top && o.bottom && check(o), b = bad && better(o, ['bottom', 'top']); if (b) S.sel[b.k] = b.it.id; }
/* 记在哪件上：在试新衣服就记在新衣服上，平时记在上衣上 */
const owner = o => { const t = tryItem(); return !o.top || !o.bottom ? null : !t ? o.top : KINDS.some(k => o[k] === t) ? t : null; };
const atHome = s => s.split('|').every(id => !id || byId(id).status === 'home');
function kept() { const t = tryItem(); if (t) return valid(t); const all = new Set(); S.items.forEach(i => { if (i.status === 'home') valid(i).filter(atHome).forEach(x => all.add(x)); }); return [...all]; }
const away = () => { const t = tryItem(); return !!t && cur(t.kind) !== t; };
function keepBtn(b) {
  const o = outfit(), it = owner(o), gone = away() && !!o.top && !!o.bottom; b.hidden = !it && !gone; b.classList.toggle('back', gone); if (gone) { b.innerHTML = '换回<br>新的'; b.setAttribute('aria-pressed', false); return; } if (!it) return; const on = kept().includes(key(o)); b.textContent = on ? '已记下' : '这套行'; b.setAttribute('aria-pressed', on);
}
function back() { const t = tryItem(); buzz(14); if (S.mode === 'spin') return turnTo(t.kind, t); S.sel[t.kind] = t.id; render(); }
function keep(btn) {
  if (away()) return back();
  const o = outfit(), it = owner(o), k = key(o), on = kept().includes(k), m = nowMe('head'); if (!it) return;
  S.items.forEach(i => { const at = (i.outfits || []).indexOf(k); if (i !== it && at >= 0 && on) { i.outfits.splice(at, 1); saveItem(i); } }); const at = (it.outfits = it.outfits || []).indexOf(k); it.wore = (Array.isArray(it.wore) ? it.wore : []).filter(x => x.k !== k); if (at >= 0) it.outfits.splice(at, 1); if (!on) { it.outfits.push(k); it.wore.push({ k, at: Date.now(), me: m ? m.id : '', ac: allOn().map(x => x.id) }); }
  S.turned++; buzz(14); saveItem(it); render(); if (!on) { Ticket.print(btn, k); render(); } else toast('拿掉了');
}
$('keepA').onclick = e => keep(e.currentTarget); $('keepB').onclick = e => keep(e.currentTarget);
const pickShoe = it => { S.sel.shoe = it.id; render(); };

/* ───── 滚轮：按住往下拨换下一件，往上拨换上一件，每过一格换一次；点上半边、下半边也行 ───── */
const buzz = ms => { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) { /* 不会震就算了 */ } };
function roller(el, what, go) {
  const flat = el.classList.contains('flat'), NOTCH = 24, TOOTH = 14; let y = 0, d = null; el.innerHTML = '<i></i><button></button><button></button>'; const [i, a, b] = el.children, spin = v => { y = v; i.style.setProperty('--y', y + 'px'); }, pt = e => flat ? e.clientX : e.clientY;
  const one = n => { spin(y + n * TOOTH); buzz(6); go(n); }; el.name = t => { a.setAttribute('aria-label', '上一' + t); b.setAttribute('aria-label', '下一' + t); }; el.name(what);
  /* 键盘和读屏走 click，手指走下面的拨动，免得一下算两次 */
  el.onclick = e => { const q = e.target.closest('button'); if (q && !e.detail) one(q === a ? -1 : 1); };
  el.onpointerdown = e => { if (e.button) return; d = { id: e.pointerId, p: pt(e), y, n: 0, hard: el.hard || 0 }; try { el.setPointerCapture(e.pointerId); } catch (x) { /* 模拟的手指抓不住 */ } };
  const pull = raw => Math.sign(raw) * Math.max(0, Math.abs(raw) - d.hard);
  el.onpointermove = e => { if (!d || d.id !== e.pointerId) return; const m = pull(pt(e) - d.p); if (Math.abs(m) > 5) el.classList.add('on'); spin(d.y + m); const n = Math.trunc(m / NOTCH); if (n !== d.n) { const s = n > d.n ? 1 : -1; d.n = n; buzz(6); go(s); } };
  el.onpointerup = el.onpointercancel = e => { if (!d || d.id !== e.pointerId) return; const raw = pt(e) - d.p, m = pull(raw), was = d; d = null; el.classList.remove('on'); if (e.type === 'pointerup' && Math.abs(raw) <= 5) { const r = el.getBoundingClientRect(); y = was.y; return one((flat ? e.clientX - r.left < r.width / 2 : e.clientY - r.top < r.height / 2) ? -1 : 1); } spin(was.y + Math.round(m / TOOTH) * TOOTH); };
}
const dials = {};
function dial(id, k) {
  const el = $(id); el.hidden = !k; if (!k) return; const w = dials[id] || (dials[id] = (() => { el.innerHTML = '<div class="wheel" role="group"></div><p><span></span><b></b></p>'; const o = { k, el: el.firstElementChild }; roller(o.el, '', n => step(o.k, n)); return o; })()); w.k = k; w.el.name(UNIT[k] + KN[k]);
  const it = cur(k), held = isLocked(k); w.el.classList.toggle('held', held); w.el.hard = held ? 14 : 0; w.el.setAttribute('aria-label', held ? '新的' + KN[k] + '，锁着，拨一下就解开' : '换' + KN[k]); el.querySelector('span').innerHTML = held ? '<i class="new">新</i>锁着' : '<em>拨一下</em>换' + KN[k]; el.querySelector('b').textContent = it ? it.name : '';
}
/* 大数字：配得上几条，一共几条 */
function count(good, all, bad, u, what, g) { const n = String(good).length + String(all).length; $('count').className = 'mod' + (n > 4 ? ' d3' : n > 2 ? ' d2' : ''); $('count').innerHTML = '<span class="num">' + good + '</span><span class="num">/' + all + '</span><p>' + u + what + '<span>' + (bad ? bad + ' ' + u + '别扭' : '没有别扭的') + '</span></p>' + (g ? '<p class="gain"><span>比' + esc(g.old.name) + '</span><b>多配 <span class="num">' + g.n + '</span> ' + g.u + '</b></p>' : ''); }
/* 新衣服比家里颜色最像的那件多配上几样，和对半比同一个算法。没有多的，或者没得比，就不出现 */
const nearTo = it => homes(it.kind).filter(i => i !== it).sort((a, b) => dE(L(a.colors[0]), L(it.colors[0])) - dE(L(b.colors[0]), L(it.colors[0])));
function extra(t) {
  const old = nearTo(t)[0]; if (!old) return null; const k = other(t.kind), shoe = t.kind === 'shoe', sets = shoe ? homes('top').flatMap(top => homes('bottom').map(bottom => ({ top, bottom }))) : homes(k).map(i => ({ [k]: i, shoe: cur('shoe') }));
  const fits = (s, it) => !check(Object.assign({}, s, { [t.kind]: it })), n = sets.filter(s => fits(s, t) && !fits(s, old)).length; return n ? { old, n, u: shoe ? '套' : UNIT[k] } : null;
}
/* 左边的刻度：试新衣服时一格是一件，红指针跟着滚轮走 */
function needle(t) {
  const b = $('booth'), p = $('ptr'), k = !t ? '' : t.kind === 'shoe' ? S.dk : other(t.kind), l = k ? ring(k) : [], n = l.length - 1, on = n > 0; p.hidden = !on; b.classList.toggle('dial', on); if (!on) return;
  const pad = narrow() ? 12 : 20, H = b.clientHeight - pad * 2 - 1, few = H / n >= 6, gap = few ? Math.floor(H / n) : H / n, set = (a, v) => b.style.setProperty(a, v + 'px'); set('--gap', few ? gap : 11); set('--sub', few ? gap / Math.max(1, Math.min(5, Math.floor(gap / 9))) : 11); set('--len', gap * n + 1); set('--st', pad + Math.floor((H - gap * n) / 2)); p.style.transform = 'translateY(' + gap * l.indexOf(cur(k)) + 'px)';
}

/* ───── 看全部 ───── */
function step(k, n) { const l = ring(k); if (l.length < 2) return toast(KN[k] + '只录了一' + UNIT[k]); S.sel[k] = l[(l.indexOf(cur(k)) + n + l.length) % l.length].id; S.dk = k; S.turned++; seenHint(); render(); }
const booth = Booth($('allFig'), { head: () => document.body.classList.contains('fx') ? 22 : headOn() ? 46 : 28, foot: () => document.body.classList.contains('fx') ? 24 : 10, alive: () => S.mode === 'all' && !$('all').hidden, locked: isLocked, tap: (k, n) => document.body.classList.contains('fx') ? booth.sway(k) : n ? step(k, n) : toast('正在试这件，拨滚轮能换') });
/* 第一次告诉他衣服可以直接点，换过一次就不再说 */
let hinted = (() => { try { return localStorage.getItem('closet-tapped') === '1'; } catch (e) { return false; } })();
function seenHint() { if (hinted) return; hinted = true; $('tapHint').hidden = true; try { localStorage.setItem('closet-tapped', '1'); } catch (e) { /* 存不了就下次再说一遍 */ } }
$('tags').onclick = e => { const b = e.target.closest('button'); if (!b) return; const k = b.dataset.k; if (isLocked(k)) { booth.sway(k); toast('正在试这件，拨滚轮能换'); } else step(k, 1); };
let wallSig = '', wallRun = 0, wallAt = '';
function toCell() {
  const c = $('wall').querySelector('[aria-pressed=true]'); if (!c) return; const r = c.getBoundingClientRect(), how = calm ? 'auto' : 'smooth', a = $('allSide'), v = a.getBoundingClientRect(), top = v.top + $('allTop').offsetHeight, b = $('wallBox'), h = b.getBoundingClientRect();
  if (r.top < top - 2 || r.bottom > v.bottom + 2) a.scrollBy({ top: r.top - top - 2, behavior: how }); if (r.left < h.left || r.right > h.right) b.scrollBy({ left: r.left - h.left - (h.width - r.width) / 2, behavior: how });
}
function viewAll() {
  const t = tryItem(), or = l => l.length ? l : [null], rows = or(ring('top')), cols = or(ring('bottom')), shoe = cur('shoe'), o = outfit(), full = ring('top').length && ring('bottom').length;
  let h, bad = 0, n = 0; const g = t && full ? extra(t) : null;
  if (!full) h = t && homes(other(t.kind)).length === 0 && t.kind !== 'shoe' ? t.name + '\u200b还没得配，\u200b先录一' + UNIT[other(t.kind)] + '家里的' + KN[other(t.kind)] : '再录一' + (ring('top').length ? '条裤子' : '件上衣') + '，\u200b就能开始配';
  else if (t && t.kind !== 'shoe') { const k = other(t.kind); homes(k).forEach(i => { n++; if (check(Object.assign({}, o, { [t.kind]: t, [k]: i }))) bad++; }); count(n - bad, n, bad, UNIT[k], '配得上', g); h = '配家里 ' + n + ' ' + UNIT[k] + KN[k] + '，\u200b' + (bad ? bad + ' ' + UNIT[k] + '别扭' : '没有别扭的'); }
  else { rows.forEach(a => cols.forEach(b => { n++; if (check({ top: a, bottom: b, shoe: t || shoe })) bad++; })); count(n - bad, n, bad, '套', '配得上', g); h = (t ? '配家里 ' : '家里能配 ') + n + ' 套，\u200b' + (bad ? bad + ' 套别扭' : '没有别扭的'); }
  $('allH').textContent = h + (g ? '，比' + g.old.name + '多配 ' + g.n + ' ' + g.u : ''); $('allP').hidden = !full; const raw = t && !t.calibrated; $('allP').className = raw ? 'raw' : ''; $('allP').textContent = raw ? '新衣服的颜色没校准，灯光偏色时别太当真。' : '点一身看大图，划了一道的是颜色别扭的。'; $('allSide').hidden = !full; $('all').classList.toggle('part', !full); $('more').hidden = full; dial('rollA', full ? 'top' : null); dial('rollB', full ? 'bottom' : null); needle(full ? t : null); $('keys').className = t ? 'key' : 'key home';
  const small = narrow(), wall = $('wall'), box = $('main'), MIN = small ? 40 : 52, room = small ? innerWidth : Math.min(620, box.clientWidth * .5), byH = small ? 1e4 : ((box.clientHeight - 110) / Math.min(rows.length, 5) - 50) * BW / CH * cols.length, gap = 0, W = Math.min(room, Math.max(cols.length * MIN, byH, small ? 0 : Math.min(cols.length, 4) * 84), cols.length * (small ? Math.max(MIN, ($('allSide').clientHeight - 103) * BW / CH) : 116)), cw = Math.max(MIN, (W - gap * (cols.length - 1)) / cols.length), res = rows.length * cols.length > 150 ? Math.min(2, dpr()) : dpr(), cell = small ? Math.max(cw, 46, Math.min(104, room / cols.length)) : cw + 8;
  $('allSide').style.width = small ? '' : Math.max(Math.min(cell * cols.length, room), 360) + 'px';
  booth.show(o); later([o.top, o.bottom, o.shoe, ...withMe()]); $('tapHint').hidden = hinted || !full; $('tags').innerHTML = KINDS.filter(k => o[k]).map(k => '<button data-k="' + k + '" class="t-' + k + '" title="换一' + UNIT[k] + '">' + (isNew(o[k]) ? '<i class="new">新</i>' : '') + esc(o[k].name) + '</button>').join(''); lenses('allLens', o);
  slip($('allSlip'), o, (k, it) => { S.sel[k] = it.id; render(); }); keepBtn($('keepA')); gearStrip($('allShoes'), shoe); $('look').hidden = !full; $('wallBox').hidden = $('keys').hidden = !full; if (!full) { wallSig = ''; return; }
  const sig = [S.trying, shoe && shoe.id, Math.round(cw), S.look, rows.map(i => i.id + i.T.s + i.T.x + i.T.y), cols.map(i => i.id + i.T.s + i.T.x + i.T.y)].join();
  if (sig !== wallSig) {
    wallSig = sig; const run = ++wallRun, jobs = []; wall.style.gridTemplateColumns = 'repeat(' + cols.length + ',' + cell + 'px)'; wall.style.setProperty('--cw', cw - 2 + 'px'); wall.className = S.look === 'dots' ? 'dots' : ''; wall.replaceChildren();
    rows.forEach((p, ri) => cols.forEach(q => {
      const m = { top: p, bottom: q, shoe }, why = check(m), el = document.createElement('button'), nw = isNew(p) || isNew(q); el.dataset.t = p.id; el.dataset.b = q.id; el.className = 'c' + (nw ? ' n' : '') + (ri ? ' lo' : '') + (why ? ' bad' : ''); el.title = p.name + '，' + q.name + (why ? '：' + why.t : ''); el.setAttribute('aria-label', el.title);
      const s = document.createElement('span'); s.style.background = 'linear-gradient(' + p.colors[0] + ' 0 46%,' + q.colors[0] + ' 46%)';
      if (nw && !wall.querySelector('.new')) { const i = document.createElement('i'); i.className = 'new'; i.textContent = '新'; el.append(i); } if (S.look === 'fig') { const c = Seg.canvas(cw * res, cw * res * CH / BW); el.append(c); jobs.push([c, m]); } el.append(s); wall.append(el);
    }));
    /* 小图分批画，衣服多了也不卡 */
    const paint = async () => { for (let i = 0; i < jobs.length && run === wallRun; i++) { const [c, m] = jobs[i]; await ready([m.top, m.bottom, m.shoe]); const g = pen(c), k = c.width / BW; g.setTransform(k, 0, 0, k, -BX * k, -CY * k); drawOutfit(g, m, 0, true); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-over'; g.shadowColor = 'rgba(0,0,0,.34)'; g.shadowBlur = 11 * k; g.shadowOffsetX = 3 * k; g.shadowOffsetY = 6 * k; g.drawImage(c, 0, 0); g.shadowColor = 'transparent'; if (i % 14 === 13) await new Promise(requestAnimationFrame); } }; paint();
  }
  const mine = new Set(kept());
  const here = [o.top, o.bottom].map(i => i && i.id).join(), jump = here !== wallAt; wallAt = here;
  wall.querySelectorAll('.c').forEach(el => { el.setAttribute('aria-pressed', el.dataset.t === (o.top && o.top.id) && el.dataset.b === (o.bottom && o.bottom.id)); el.classList.toggle('kept', mine.has(key({ top: byId(el.dataset.t), bottom: byId(el.dataset.b), shoe }))); }); if (jump) toCell();
}
const fresh = () => { sprites.clear(); booth.clear(); };
/* 图还没载入就先画了：载入后补画一次 */
function later(list) { const miss = list.filter(i => i && !source(i)); if (miss.length && miss.some(i => { const p = pic(i); return p && !p.bad; })) ready(miss).then(() => { if (miss.some(i => source(i))) { fresh(); render(); } }); }
$('wall').onclick = e => { const c = e.target.closest('.c'); if (c) { S.sel.top = c.dataset.t; S.sel.bottom = c.dataset.b; S.turned++; render(); } };
$('look').onclick = e => { const b = e.target.closest('button'); if (b) { S.look = b.dataset.v; press($('look'), S.look); render(); } };
$('more').onclick = () => openAdd('home');

/* ───── 转着配：上衣挂在一圈圆杆上，裤子站在一个转台上 ───── */
const PT = -741, PB = 1817, RAD = Math.PI / 180, STEP = { top: 17 * RAD, bottom: 10.5 * RAD }, SX = 40, SW = 440, pos = { top: 0, bottom: 0 }, sprites = new Map();
let anims = {}, raf = 0, drag = null, spriteAt = 0, moving = false;
const at = k => { const l = ring(k), n = l.length; return n ? l[((Math.round(pos[k]) % n) + n) % n] : null; };
function sprite(name, k, items, paint) {
  if (spriteAt !== k) { sprites.clear(); spriteAt = k; } let c = sprites.get(name); if (c) { sprites.delete(name); sprites.set(name, c); return c; }
  const v = Seg.canvas(SW * k, VH * k), g = pen(v); g.setTransform(k, 0, 0, k, -SX * k, 0); paint(g); c = { c: v, x: SX, y: 0, w: SW, h: VH }; if (items.every(i => !i || source(i))) sprites.set(name, c); else later(items); if (sprites.size > 16) sprites.delete(sprites.keys().next().value); return c;
}
/* 转的时候衣服往后甩，停下来荡两下 */
const swing = { top: { x: 0, v: 0, p: 0 }, bottom: { x: 0, v: 0, p: 0 } }; let swingAt = 0, VS = { s: 1, ox: 0, oy: 0 };
function sway(now) { const dt = Math.min(.04, Math.max(.001, (now - swingAt) / 1000)); swingAt = now; let on = false; for (const k in swing) { const w = swing[k], n = ring(k).length || 1; let d = pos[k] - w.p; d -= Math.round(d / n) * n; w.p = pos[k]; const lean = Math.max(-46, Math.min(46, d / dt * 9)); w.v += ((lean - w.x) * 170 - w.v * 11) * dt; w.x += w.v * dt; if (Math.abs(w.x) > .3 || Math.abs(w.v) > 5) on = true; else w.x = w.v = 0; } return on && !calm; }
const spinView = () => VS;
function wheel() {
  const a = stage($('spinC'), 46); if (!a) return; const { g } = a, k = a.s * a.d, ox = a.w / 2 * a.d - 260 * k, oy = (a.h * a.d - BH * k) / 2 + 9 * a.d - BY * k; VS = { s: a.s, ox: ox / a.d, oy: oy / a.d + (low(outfit()) - FLOOR) * a.s }; const base = () => g.setTransform(k, 0, 0, k, ox, oy); base();
  const T = at('top'), B = at('bottom'), shoe = cur('shoe'); if (S.fit) { if (!T) ghost(g, 'top', a.s); if (!B) ghost(g, 'bottom', a.s); later(withMe()); return drawOutfit(g, { top: T, bottom: B, shoe }, k); }
  g.save(); g.translate(0, low({ top: T, bottom: B, shoe }) - FLOOR); floorShade(g, 1); g.restore();
  [[4.8, '#84938b'], [1.6, '#f7faf7']].forEach(([w, c], i) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(260, PT, 11 - PT - i, 0, 7); g.stroke(); });
  const place = (kind, d, c, clip, fade, under) => { g.save(); base(); const p = kind === 'top' ? PT : PB; g.translate(260, p); g.rotate((kind === 'top' ? -1 : 1) * d * STEP[kind]); g.translate(-260, -p); if (clip) waist(g, clip); g.globalAlpha = fade; if (kind === 'top') { g.globalAlpha = fade * (headOn() ? Math.min(1, Math.max(0, Math.abs(d) * 2.4 - .2)) : 1); g.strokeStyle = '#74847b'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(260, 12); g.lineTo(260, 56); g.moveTo(232, 76); g.lineTo(260, 54); g.lineTo(288, 76); g.stroke(); g.globalAlpha = fade; } const w = swing[kind].x; if (under) { const h = shade(c, k); g.drawImage(h.c, h.x + w * .4, h.y, h.w, h.h); } else if (w) cloth(g, c, k, ...(kind === 'top' ? [90, 520] : [380, 820]), n => w * Math.pow(n, 1.5)); else g.drawImage(c.c, SX, 0, SW, VH); g.restore(); };
  const lay = kind => { const l = ring(kind), n = l.length, lim = Math.min(n / 2 + .01, a.w / a.s / 520 + 1.2); return l.map((it, i) => { let d = ((i - pos[kind]) % n + n) % n; if (d > n / 2) d -= n; return { it, d }; }).filter(x => Math.abs(x.d) <= lim).sort((x, y) => Math.abs(y.d) - Math.abs(x.d)); };
  const sid = shoe ? shoe.id : '', legs = x => { const up = lift(T, x.it); return sprite([x.it.id, sid, Math.round(up)].join(), k, [x.it, shoe], q => drawLegs(q, x.it, shoe, up)); }, coat = x => sprite(x.it.id, k, [x.it], q => drawTop(q, x.it, k)), tr = tryItem(), show = (kind, d) => { const see = Math.max(.42, 1 - Math.abs(d) * .58); if (!tr || tr.kind !== kind || Math.abs(d) <= .5) return see; const l = ring(kind), n = l.length, q = (((pos[kind] - l.indexOf(tr)) % n) + n) % n, held = Math.max(0, 1 - Math.min(q, n - q) * 2.5); return see + (.2 - see) * held; };
  const U = lay('top'), D = lay('bottom'), FX = document.body.classList.contains('fx'); (FX ? [] : U.slice(0, -1)).forEach(x => place('top', x.d, coat(x), null, show('top', x.d))); (FX ? [] : D.slice(0, -1)).forEach(x => place('bottom', x.d, legs(x), null, show('bottom', x.d)));
  /* 正中间这一身才有影子，先把影子铺在后面 */ if (D.length) place('bottom', D[D.length - 1].d, legs(D[D.length - 1]), T, 1, true); if (U.length) place('top', U[U.length - 1].d, coat(U[U.length - 1]), null, 1, true); base(); if (D.length) { const b = D[D.length - 1]; place('bottom', b.d, legs(b), T, 1); } else ghost(g, 'bottom', a.s); base();
  /* 头不跟着转：换上衣时，领口中间在前后两件之间慢慢过渡 */
  let nx = CX; if (headOn()) { const u = U[U.length - 1], l = ring('top'), v = u && l[(l.indexOf(u.it) + (u.d > 0 ? -1 : 1) + l.length) % l.length], q = u ? Math.min(.5, Math.abs(u.d)) : 0; if (u) nx = neckX(u.it) * (1 - q) + neckX(v) * q; drawHead(g, { top: T, turn: q }, k, nx); later(withMe()); }
  if (U.length) { const u = U[U.length - 1]; place('top', u.d, coat(u), null, 1); } else ghost(g, 'top', a.s);
  base(); drawLook(g, { top: T }, k, nx);
}
const spinHead = () => { const t = tryItem(); $('spinH').textContent = S.fit ? '对准' + KN[S.fit] + '的大小' : t && t.kind !== 'shoe' && isLocked(t.kind) ? '新的锁着，\u200b一拨就解开' : '上衣和裤子\u200b都能转'; };
function names() { $('names').textContent = S.fit ? (matchMedia('(pointer: coarse)').matches ? '一指挪动，两指缩放' : '拖动挪位置，滚轮缩放') : [at('top'), at('bottom'), cur('shoe')].filter(Boolean).map(i => i.name).join('，'); }
function label() { ['top', 'bottom'].forEach(k => { const i = at(k); if (i) S.sel[k] = i.id; }); names(); spinHead(); if (S.fit) $('spinSlip').replaceChildren(); else slip($('spinSlip'), outfit(), turnTo); if (S.fit) $('spinLens').hidden = true; else lenses('spinLens', outfit()); keepBtn($('keepB')); if (S.fit) $('keepB').hidden = true; }
function tick(now) {
  raf = 0; for (const k in anims) { const a = anims[k], p = Math.min(1, (now - a.t0) / a.ms); pos[k] = a.from + (a.to - a.from) * (1 - Math.pow(1 - p, a.pow)); if (p === 1) { const n = ring(k).length || 1; pos[k] = ((a.to % n) + n) % n; delete anims[k]; S.turned++; } }
  if (S.mode !== 'spin') { anims = {}; return; } const on = sway(now); wheel(); const move = drag || Object.keys(anims).length; if (move) { moving = true; names(); $('spinSlip').replaceChildren(); } else if (moving) { moving = false; label(); } if (move || on) raf = requestAnimationFrame(tick);
}
const run = () => { if (!raf) { swingAt = performance.now(); raf = requestAnimationFrame(tick); } };
function move(k, to, ms, pow) { anims[k] = { from: pos[k], to, t0: performance.now(), ms: calm ? 1 : ms || 320, pow: pow || 3 }; run(); }
function turnTo(k, it) { if (k === 'shoe') return pickShoe(it); const n = ring(k).length; let d = ring(k).indexOf(it) - pos[k]; d = ((d % n) + n) % n; if (d > n / 2) d -= n; move(k, Math.round(pos[k] + d), 420); }
const spot = e => { const r = $('spinC').getBoundingClientRect(), s = Math.min((r.height - 46) / BH, r.width / BW); return { s, x: (e.clientX - r.left - r.width / 2) / s + 260, y: (e.clientY - r.top - (r.height - BH * s) / 2 - 9) / s + BY }; };
const wh = $('wheel'), pts = new Map(); let pin = 0;
const fitItem = () => S.fit === 'me' ? headOn() : cur(S.fit), scaleFit = (z, x, y) => { const T = fitItem().T; z = Math.min(5, Math.max(.05, T.s * z)) / T.s; T.x = x + (T.x - x) * z; T.y = y + (T.y - y) * z; T.s *= z; };
wh.addEventListener('pointerdown', e => { if (document.body.classList.contains('fx')) return;
  if (e.target.closest('button')) return; const p = spot(e);
  if (S.fit) { wh.setPointerCapture(e.pointerId); pts.set(e.pointerId, p); if (pts.size === 2) { const [a, b] = [...pts.values()]; pin = Math.hypot(a.x - b.x, a.y - b.y); } return; }
  const T = at('top'), k = p.y < (T ? Math.min(600, hemY(T)) : 340) ? 'top' : 'bottom'; if (ring(k).length < 2) return toast(ring(k).length ? KN[k] + '只录了一' + UNIT[k] : '还没录' + KN[k]);
  delete anims[k]; drag = { k, x: e.clientX, p: pos[k], unit: 268 * p.s, v: 0, lx: e.clientX, lt: e.timeStamp }; wh.setPointerCapture(e.pointerId); wh.classList.add('on'); run();
});
wh.addEventListener('pointermove', e => {
  if (S.fit && pts.has(e.pointerId)) {
    const o = pts.get(e.pointerId), p = spot(e); pts.set(e.pointerId, p); const T = fitItem().T;
    if (pts.size === 1) { T.x += p.x - o.x; T.y += p.y - o.y; } else { const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y); scaleFit(d / Math.max(1, pin), (a.x + b.x) / 2, (a.y + b.y) / 2); pin = d; T.x += (p.x - o.x) / 2; T.y += (p.y - o.y) / 2; } return wheel();
  }
  if (!drag) return; pos[drag.k] = drag.p - (e.clientX - drag.x) / drag.unit; const dt = Math.max(1, e.timeStamp - drag.lt); drag.v = drag.v * .6 + (e.clientX - drag.lx) / dt * .4; drag.lx = e.clientX; drag.lt = e.timeStamp; run();
});
const drop = e => {
  if (pts.delete(e.pointerId)) { pin = 0; return; } if (!drag) return; const d = drag; drag = null; wh.classList.remove('on');
  if (Math.abs(e.clientX - d.x) < 6) { const r = $('spinC').getBoundingClientRect(); return move(d.k, Math.round(d.p) + Math.round((e.clientX - r.left - r.width / 2) / d.unit)); }
  const v = e.timeStamp - d.lt > 80 ? 0 : d.v, fling = Math.max(-3, Math.min(3, -v * 170 / d.unit)); move(d.k, Math.round(pos[d.k] + fling), 320 + Math.abs(fling) * 260);
};
wh.addEventListener('pointerup', drop); wh.addEventListener('pointercancel', drop);
wh.addEventListener('wheel', e => { if (!S.fit) return; e.preventDefault(); const p = spot(e); scaleFit(Math.exp(-e.deltaY * .0012), p.x, p.y); wheel(); }, { passive: false });
wh.addEventListener('keydown', e => { const m = { ArrowLeft: ['bottom', -1], ArrowRight: ['bottom', 1], ArrowUp: ['top', -1], ArrowDown: ['top', 1] }[e.key]; if (!m || S.fit) return; e.preventDefault(); if (ring(m[0]).length > 1) move(m[0], Math.round(pos[m[0]]) + m[1]); });
$('rand').onclick = () => {
  const any = l => l[Math.floor(Math.random() * l.length)] || null, was = key(outfit()); let o; for (let i = 0; i < 40; i++) { o = {}; KINDS.forEach(k => { o[k] = isLocked(k) ? tryItem() : any(ring(k)); }); if (!(o.top && o.bottom && check(o)) && key(o) !== was) break; }
  if (o.shoe) { S.sel.shoe = o.shoe.id; gearStrip($('spinShoes'), o.shoe); } ['top', 'bottom'].forEach((k, i) => { const n = ring(k).length; if (isLocked(k) || n < 2) return; const now = Math.round(pos[k]), d = ((ring(k).indexOf(o[k]) - now) % n + n) % n; move(k, now + d + n * (n > 9 ? 1 : 2), 1500 + i * 350, 4); }); run();
};
$('fit').onclick = () => { S.fit = ['bottom', 'top', 'shoe'].find(k => cur(k) && !isNew(cur(k))) || 'top'; const t = tryItem(); if (t) S.fit = t.kind; anims = {}; render(); };
$('fitKind').onclick = e => { const b = e.target.closest('button'); if (b && (b.dataset.v === 'me' ? headOn() : cur(b.dataset.v))) { S.fit = b.dataset.v; render(); } };
const mid = () => { const it = fitItem(); return [it.T.x + it.w * it.T.s / 2, it.T.y + it.h * it.T.s * .3]; }, nudge = z => { scaleFit(z, ...mid()); wheel(); };
$('fplus').onclick = () => nudge(1.04); $('fminus').onclick = () => nudge(1 / 1.04);
$('fitok').onclick = () => { endFit(); render(); };
function endFit() { if (!S.fit) return; KINDS.forEach(k => { const it = cur(k); if (it) saveItem(it); }); if (headOn()) saveMe(headOn()); S.fit = null; pts.clear(); fresh(); wallSig = ''; }
function viewSpin() {
  const free = !Object.keys(anims).length && !drag; if (free) ['top', 'bottom'].forEach(k => { pos[k] = Math.max(0, ring(k).indexOf(cur(k))); swing[k].p = pos[k]; });
  spinHead();
  $('fit').hidden = !!S.fit; $('dockRow').hidden = !!S.fit; $('rand').hidden = !!S.fit || !KINDS.some(k => !isLocked(k) && ring(k).length > 1); $('fitbar').hidden = !S.fit; $('fitKind').querySelectorAll('button').forEach(b => { b.hidden = b.dataset.v === 'me' ? !headOn() : !cur(b.dataset.v); b.setAttribute('aria-pressed', b.dataset.v === S.fit); }); gearStrip($('spinShoes'), cur('shoe')); wheel(); if (free) label();
}

/* ───── 对半比 ───── */
let HV = null, gap = 0, gapT = 0, gapSig = '';
function viewHalf() {
  const t = tryItem(), kinds = KINDS.filter(k => homes(k).length > 1), k = t ? t.kind : kinds.includes(S.hk) ? S.hk : kinds[0], l = k ? homes(k) : [];
  $('hk').hidden = !!t || kinds.length < 2; $('hk').querySelectorAll('button').forEach(b => { b.hidden = !kinds.includes(b.dataset.v); b.setAttribute('aria-pressed', b.dataset.v === k); });
  const none = t ? !l.length : !k; $('how').hidden = none; $('half').classList.toggle('none', none); $('vsRow').hidden = none; $('withRow').hidden = none || !!t;
  if (none) { $('halfH').textContent = t ? '家里还没有' + KN[t.kind] + '，\u200b没得比' : '再录一件，\u200b就能对半比'; $('half').classList.remove('home'); $('gain').innerHTML = '<p class="plain">' + (t ? '录一' + UNIT[t.kind] + '最像的，再回来看。' : '同一种衣服录满两件，就能左右各放一半。') + '</p><button class="btn ink">录家里的衣服</button>'; $('gain').lastElementChild.onclick = () => openAdd('home'); $('nextB').hidden = true; return; }
  let right = t || byId(S.right); if (!t && (!right || right.kind !== k || right.status !== 'home')) right = cur(k); const near = nearTo(right); let left = byId(S.vs); if (!near.includes(left)) left = near[0];
  S.right = right.id; $('halfH').textContent = left === near[0] ? (t ? '颜色最像的是\u200b家里的' + left.name : right.name + '和' + left.name + '\u200b颜色最像') : left.name + '和\u200b' + right.name;
  const ok = k === 'shoe' ? other('top') : other(k), good = it => homes(ok).filter(i => { const o = outfit({ [k]: it, [ok]: i }); return !(o.top && o.bottom && check(o)); }), a = good(right), b = good(left), more = a.filter(i => !b.includes(i)), less = b.filter(i => !a.includes(i)), nm = q => q.slice(0, 3).map(i => esc(i.name)).join('、') + (q.length > 3 ? '等 ' + q.length + ' ' + UNIT[ok] : '');
  $('gain').innerHTML = !homes(ok).length ? '<p class="plain">还没录' + KN[ok] + '，先只看样子。</p>' : '<div class="tally">' + [[b, t ? '家里那' + UNIT[k] : '左边那' + UNIT[k]], [a, t ? '新的这' + UNIT[k] : '右边那' + UNIT[k]]].map(([q, w]) => '<p><b class="num">' + q.length + '</b><span><small>' + UNIT[ok] + KN[ok] + '配得上</small>' + w + '</span></p>').join('') + '</div><p class="more">' + (t ? (more.length ? '买了会多配得上：' + nm(more) + '。' : '家里那' + UNIT[k] + '能配的，它没有多出来。') + (less.length ? '反而配不上：' + nm(less) + '。' : '') : (more.length ? '只有右边配得上：' + nm(more) + '。' : '') + (less.length ? '只有左边配得上：' + nm(less) + '。' : '')) + '</p>';
  strip($('vs'), near, left, it => { S.vs = it.id; render(); }); if (!t) strip($('withS'), l, right, it => { S.right = it.id; S.sel[k] = it.id; render(); }); $('vsL').hidden = !!t; $('half').classList.toggle('home', !t); const sw = k === 'shoe' ? 'bottom' : ok; $('nextB').hidden = homes(sw).length < 2; $('nextB').innerHTML = '换' + UNIT[sw] + KN[sw] + '<b>' + (cur(sw) ? esc(cur(sw).name) : '') + '</b>'; $('rollC').name(UNIT[sw] + KN[sw]); $('rollC').setAttribute('aria-label', '换' + KN[sw]);
  HV = { A: outfit({ [k]: left }), B: outfit({ [k]: right }), k, t, left, right }; later([HV.A.top, HV.A.bottom, HV.A.shoe, HV.B[k], ...withMe()]);
  /* 刚打开或换了一件比：两半从旁边合拢 */
  const sig = [left.id, right.id, S.how].join(); if (sig !== gapSig && !calm) { gapSig = sig; const t0 = performance.now(), run = ++gapT, go = n => { if (run !== gapT || S.mode !== 'half') return; const p = Math.min(1, (n - t0) / 280); gap = 26 * Math.pow(1 - p, 3); drawHalf(); if (p < 1) requestAnimationFrame(go); }; gap = 26; requestAnimationFrame(go); } drawHalf();
}
function drawHalf() {
  if (!HV) return; const { A, B, k, t, left, right } = HV, side = S.how === 'side', c = stage($('cutC'), 46); if (!c) return; const { g } = c, s = HV.s = Math.min((c.h - 32) / (FLOOR - crown()), c.w / (BW * (side ? 1.5 : 1))), u = s * c.d; A.nx = B.nx = side ? null : (neckX(A.top) + neckX(B.top)) / 2;
  const y = Math.round((c.h - 18 - FLOOR * s) * c.d), put = (o, cx) => { const sp = dressed(o, u); if (!sp) return; g.setTransform(u, 0, 0, u, Math.round(cx * c.d - 260 * u), y + (side ? Math.round((FLOOR - low(o)) * u) : 0)); g.save(); g.translate(0, low(o) - FLOOR); floorShade(g, 1); g.restore(); g.drawImage(sp.c, sp.x, sp.y, sp.w, sp.h); }, css = () => g.setTransform(c.d, 0, 0, c.d, 0, 0);
  const text = (q, x, al, tag) => { css(); g.font = '600 14px ' + FONT; const w = g.measureText(q).width, x0 = al === 'right' ? x - w - 8 : al === 'center' ? x - w / 2 : x + 8; g.fillStyle = tag ? '#b8210f' : '#16201b'; g.textBaseline = 'middle'; g.fillText(q, x0, 23); }, LN = t ? '家里的' : '左边', RN = t ? '新的' : '右边', cx = c.w / 2, EDGE = (side ? 380 : 290) * s;
  if (side) { const m = Math.min(c.w / 4, BW * s * .52); put(A, cx - m - gap * .5); put(B, cx + m + gap * .5); text(LN, Math.max(8, cx - EDGE), 'left'); text(RN, Math.min(c.w - 16, cx + EDGE), 'right', !!t); $('hemA').textContent = $('hemB').textContent = ''; return; }
  const cut = cx + (S.cut - 260) * s, clip = (x, w) => { g.save(); css(); g.beginPath(); g.rect(x, 0, w, c.h); g.clip(); }; clip(0, cut); put(A, cx - gap); g.restore(); clip(cut, c.w); put(B, cx + gap); g.restore();
  css(); knob(g, c, cut, k === 'shoe' ? c.h * .5 : c.h - 27); text(LN, Math.max(8, cx - EDGE), 'left'); text(RN, Math.min(c.w - 16, cx + EDGE), 'right', !!t);
  if (k !== 'top') { $('hemA').textContent = $('hemB').textContent = ''; return; }
  const l0 = Math.max(24, Math.min(cx - 305 * s, cx - 160 * s - 74)), r0 = Math.min(c.w - 8, Math.max(cx + 305 * s, cx + 160 * s + 74)), my = i => y / c.d + hemY(i) * s; css(); g.strokeStyle = '#35423b'; g.lineWidth = 1; g.beginPath(); g.moveTo(l0, my(left)); g.lineTo(Math.max(l0, cx - 140 * s), my(left)); g.moveTo(Math.min(r0, cx + 140 * s), my(right)); g.lineTo(r0, my(right)); g.stroke();
  $('hemA').textContent = LN + '到这'; $('hemA').style.cssText = 'left:' + l0 + 'px;top:' + (my(left) + 5) + 'px'; $('hemB').textContent = RN + '到这'; $('hemB').style.cssText = 'right:' + (c.w - r0) + 'px;top:' + (my(right) + 5) + 'px';
}
/* 中间的红线和拖它用的键帽 */
function knob(g, c, x, y) {
  g.fillStyle = '#d52b1e'; g.fillRect(x - 1, 0, 2, c.h); const box = (dy, h) => { g.beginPath(); if (g.roundRect) g.roundRect(x - 30, y - 17 + dy, 60, h, 7); else g.rect(x - 30, y - 17 + dy, 60, h); };
  g.shadowColor = 'rgba(20,35,28,.38)'; g.shadowBlur = 7 * c.d; g.shadowOffsetY = 4 * c.d; g.fillStyle = '#6d8477'; box(4, 34); g.fill(); g.shadowColor = 'transparent'; g.shadowBlur = g.shadowOffsetY = 0;
  const f = g.createLinearGradient(0, y - 17, 0, y + 17); f.addColorStop(0, '#fbfcf9'); f.addColorStop(1, '#dfe4dc'); g.fillStyle = f; box(0, 34); g.fill(); g.strokeStyle = '#5d7367'; g.lineWidth = 1; g.stroke();
  for (let i = -1; i < 2; i++) { g.fillStyle = 'rgba(0,0,0,.32)'; g.fillRect(x + i * 5, y - 8, 1, 15); g.fillStyle = '#fff'; g.fillRect(x + i * 5 + 1, y - 8, 1, 15); }
  g.strokeStyle = '#35423b'; g.lineWidth = 1.7; g.lineCap = g.lineJoin = 'round'; g.beginPath(); [-1, 1].forEach(q => { g.moveTo(x + q * 15, y - 5); g.lineTo(x + q * 20, y - .5); g.lineTo(x + q * 15, y + 4); }); g.stroke();
}
$('how').onclick = e => { const b = e.target.closest('button'); if (b) { S.how = b.dataset.v; press($('how'), S.how); $('cut').style.cursor = S.how === 'half' ? 'ew-resize' : 'default'; render(); } };
$('hk').onclick = e => { const b = e.target.closest('button'); if (b) { S.hk = b.dataset.v; S.right = S.vs = null; render(); } };
const nextOther = n => { const t = tryItem(), k = t ? t.kind : byId(S.right).kind, q = k === 'bottom' ? 'top' : 'bottom', l = homes(q), i = l.indexOf(cur(q)); S.sel[q] = l[(i + n + l.length) % l.length].id; S.turned++; render(); }; $('nextB').onclick = () => nextOther(1); roller($('rollC'), '件', nextOther);
let cutting = false; const slide = e => { const r = $('cut').getBoundingClientRect(), s = HV ? HV.s : 1; S.cut = Math.max(105, Math.min(415, 260 + (e.clientX - r.left - r.width / 2) / s)); requestAnimationFrame(drawHalf); };
$('cut').addEventListener('pointerdown', e => { if (S.how !== 'half') return; cutting = true; $('cut').setPointerCapture(e.pointerId); slide(e); }); $('cut').addEventListener('pointermove', e => { if (cutting) slide(e); }); ['pointerup', 'pointercancel'].forEach(n => $('cut').addEventListener(n, () => { cutting = false; }));

/* ───── 切换 ───── */
const VIEWS = { all: viewAll, spin: viewSpin, half: viewHalf };
function head() {
  const t = tryItem(), nw = S.items.filter(i => i.status === 'new'), p = $('now'); p.disabled = !t && !nw.length;
  p.innerHTML = t ? img(t) + '<span><b>' + esc(t.name) + '</b><u>只看家里的</u></span>' : S.items.length ? '<span><b>家里的衣服</b>' + (nw.length ? '<u>回到在试的</u>' : '') + '</span>' : '';
  badge(); const n = kept().length; $('tCard').lastElementChild.textContent = n || ''; Ticket.trays();
}
$('now').onclick = () => { if (tryItem()) { S.trying = null; } else { const n = S.items.filter(i => i.status === 'new').pop(); if (!n) return; S.trying = n.id; S.sel[n.kind] = n.id; settle(); } S.fit = null; S.vs = S.right = null; anims = {}; render(); };
function render() {
  frame();   const empty = !S.items.length; $('start').hidden = !empty; $('tabs').hidden = empty;  for (const m in VIEWS) $(m).hidden = empty || m !== S.mode; head(); note(); $('tabs').querySelectorAll('[data-m]').forEach(b => b.setAttribute('aria-selected', b.dataset.m === S.mode));
  $('startB').hidden = booting; $('startH').textContent = booting ? '正在打开衣柜' : '随手拍，也能配'; if (empty) { if (!booting) opening(); return; }
  VIEWS[S.mode]();
}
function go(m) { endFit(); if (m === 'half' && S.mode !== 'half') gapSig = ''; S.mode = m; history.replaceState(null, '', '#' + m); render(); }
$('tabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.id === 'tCard') { endFit(); return openCard(); } const t = tryItem(); if (t && b.dataset.m === 'half') S.sel[t.kind] = t.id; go(b.dataset.m); };
$('startB').onclick = e => { const b = e.target.closest('button'); if (b) b.dataset.a === 'demo' ? startDemo() : openAdd(b.dataset.a); };
/* ───── 还没有衣服时：先站一身示例衣服，点着玩。示例只在画面里，不进衣柜 ───── */
const Demo = { list: null, sel: {}, async load() { if (!this.list) { let l = []; try { const r = await fetch('demo/demo.json'); if (r.ok) l = await r.json(); } catch (e) { /* 没有示例也行 */ } l.forEach(i => Object.assign(i, { demo: true, status: 'home', calibrated: true, outfits: [], at: 1 })); this.list = l; } return this.list; } };
let door = null, doorT = 0;
async function opening() {
  if (door) return door.show(Demo.sel); let l; try { l = await Demo.load(); } catch (e) { return; } if (!l.length) { const d = $('startB').querySelector('[data-a=demo]'); if (d) d.style.display = 'none'; return; } if (door || S.items.length) return; const of = k => l.filter(i => i.kind === k), next = (k, n) => { const a = of(k); Demo.sel = Object.assign({}, Demo.sel, { [k]: a[(a.indexOf(Demo.sel[k]) + n + a.length) % a.length] }); door.show(Demo.sel); };
  Demo.sel = { top: l.find(i => i.id === 'demo-jacket'), bottom: of('bottom')[0], shoe: of('shoe')[0] }; door = Booth($('startFig'), { head: 16, foot: 20, alive: () => !$('start').hidden, locked: () => false, tap: (k, n) => { clearInterval(doorT); next(k, n); } }); door.show(Demo.sel); $('startTip').hidden = false;
  /* 没人碰的时候，隔一会儿自己换一件 */ const order = ['bottom', 'top', 'bottom', 'shoe', 'top']; let i = 0; if (!calm) doorT = setInterval(() => { if ($('start').hidden) return clearInterval(doorT); if ($('add').hidden && !document.hidden) next(order[i++ % order.length], 1); }, 2400);
}
async function startDemo() { let l; try { l = await Demo.load(); } catch (e) { return toast('示例没载入，刷新一下再试'); } clearInterval(doorT); S.demo = true; S.items = l.map(i => Object.assign({}, i, { outfits: [] })); const t = byId('demo-mine'); t.status = 'new'; S.trying = t.id; S.sel = { top: t.id, bottom: 'demo-camel', shoe: 'demo-loafer' }; S.mode = 'all'; settle(); render(); }
function endDemo() { S.demo = false; S.items = S.items.filter(i => !i.demo); S.trying = null; S.vs = S.right = null; S.sel = { top: null, bottom: null, shoe: null }; booth.reset(); }
addEventListener('hashchange', () => { const m = location.hash.slice(1); if (VIEWS[m] && m !== S.mode) go(m); });
if (VIEWS[location.hash.slice(1)]) S.mode = location.hash.slice(1);
new ResizeObserver(() => { if (S.items.length) render(); }).observe($('main'));
meInit(); boot();

/* ───── 只看这一套：周围的界面暂时移开，衣服放到最大 ───── */
(() => {
  const B = document.body, ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>', OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>';
  let back = null;
  const btn = document.createElement('button'); btn.id = 'fxB'; btn.type = 'button'; B.append(btn);
  const fx = () => B.classList.contains('fx');
  function set(on, fromPop) {
    if (on === fx() || (on && $('main').querySelector('.view:not([hidden])').id === 'start')) return;
    if (on) back = document.activeElement; B.classList.toggle('fx', on); btn.innerHTML = on ? OFF : ON; btn.setAttribute('aria-label', on ? '退出，回到衣柜' : '只看这一套'); btn.title = btn.getAttribute('aria-label');
    if (on) { try { history.pushState({ fx: 1 }, ''); } catch (e) { /* 存不了就算了 */ } const r = document.documentElement.requestFullscreen; if (r && matchMedia('(pointer:coarse)').matches) try { r.call(document.documentElement).catch(() => {}); } catch (e) { /* 进不了全屏也行，只是浏览器的栏还在 */ } }
    else { if (!fromPop && history.state && history.state.fx) history.back(); if (document.fullscreenElement) try { document.exitFullscreen(); } catch (e) { /* */ } if (back && back.focus) back.focus(); }
    toast_off(); btn.style.right = btn.style.bottom = ''; render();
  }
  const toast_off = () => { $('toast').hidden = true; };
  btn.onclick = () => set(!fx());
  /* 平时按钮贴在大图的右下角，不挡衣服 */
  function place() {
    const v = $('main').querySelector('.view:not([hidden])'), f = v && v.querySelector('.fig'); if (fx() || !f || !f.offsetWidth || v.id === 'start') { btn.style.left = btn.style.top = ''; btn.hidden = !fx() && (!f || v.id === 'start'); return; }
    const r = f.getBoundingClientRect(); btn.hidden = false; btn.style.left = Math.round(r.right - 56) + 'px'; btn.style.top = Math.round(r.bottom - 56) + 'px'; btn.style.right = btn.style.bottom = 'auto';
  }
  const R = render; render = function () { R.apply(this, arguments); place(); }; new ResizeObserver(place).observe($('main')); btn.innerHTML = ON; btn.setAttribute('aria-label', '只看这一套'); btn.title = '只看这一套'; btn.hidden = true; place(); new ResizeObserver(() => booth.kick()).observe($('booth'));
  addEventListener('popstate', () => { if (fx()) set(false, true); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && fx()) set(false); });
  /* 两指张开进去，捏回来出来 */
  let d0 = 0; const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  $('main').addEventListener('touchstart', e => { d0 = e.touches.length === 2 ? dist(e.touches) : 0; }, { passive: true });
  $('main').addEventListener('touchmove', e => { if (!d0 || e.touches.length !== 2) return; const r = dist(e.touches) / d0; if (!fx() && r > 1.3) { d0 = 0; set(true); } else if (fx() && r < .72) { d0 = 0; set(false); } }, { passive: true });
  window.Focus = { set, get on() { return fx(); } };
})();
