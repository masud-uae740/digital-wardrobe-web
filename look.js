'use strict';
/* ───── 发型和配饰：都像衣服一样一件件存着，点一下戴上，再点一下摘掉 ─────
   存在 me 里。hair 发型、scarf 围脖是从截图里借来的；hat 帽子、glass 眼镜、neck 项链、watch 手表是单独拍的。
   status 是 now（戴着）或 old（收着）；同一种只能戴一件。
   T 是在 520×880 画面里的位置，都按标准的头（HEADW、NECKY）对好。手表例外：它在手腕小窗里，T 按 100×100 的小窗算，正中是 0 */
const LOOKS = ['neck', 'scarf', 'hair', 'glass', 'hat'], LN = { hat: '帽子', glass: '眼镜', neck: '项链', watch: '手表', scarf: '围脖', hair: '发型' }, GEAR = Object.keys(LN), ACC = ['hat', 'glass', 'neck', 'watch'], CHIN = 36, CROWN = -97.6, FACEW = 76;
const looksOn = () => Me.opt.show ? LOOKS.map(nowMe).filter(Boolean) : [];
/* 画这一身要用到的头和配饰。o.look 是某张票上记下来的那几样，没有就是现在戴着的 */
const withMe = o => [headOn(o), ...lookOf(o || {})].filter(m => m && m !== Plain.m);
/* 没拍自己的头颈照时，先用一个没有五官的假人头撑着 */
const Plain = { m: null, get() {
  if (this.m) return this.m; const q = 2.2, X = 70, Y = 100, c = Seg.canvas(X * 2 * q, 176 * q), g = c.getContext('2d'); g.scale(q, q); g.translate(X, Y); g.scale(.5093, .5093); g.translate(0, 55);
  const fill = (d, v) => { g.fillStyle = v; g.fill(new Path2D(d)); };
  fill('M-51 -60L-53 46L-54 88H54L53 46L51 -60Z', '#cbc1b7'); fill('M-52 -20C-30 26 30 26 52 -20L53 14C30 42 -30 42 -53 14Z', '#b9aea3'); fill('M-80 -104q-15 -4 -11 22q4 24 17 24zM80 -104q15 -4 11 22q-4 24 -17 24z', '#b9aea3'); fill('M-81 -120C-82 -44 -52 10 0 14C52 10 82 -44 81 -120C80 -262 -80 -262 -81 -120Z', '#d6cdc4');
  const m = this.m = { id: 'plain', kind: 'head', status: 'now', w: c.width, h: c.height, an: { x: X * q, y: (NECKY + Y) * q, w: HEADW * q, neck: 52 * q, top: 12 * q }, skin: '#cbc1b7', T: { s: 1 / q, x: CX - X, y: -Y }, at: 0 }; S.pic.plain = { im: c, ok: true, ready: Promise.resolve(), url: '' }; return m;
} };
const allOn = () => Me.opt.show ? GEAR.map(nowMe).filter(Boolean) : [], lookOf = o => o.look || looksOn(), gearOf = k => Me.list.filter(m => m.kind === k), callIt = m => { const l = gearOf(m.kind); return m.name || LN[m.kind] + (l.length > 1 ? l.indexOf(m) + 1 : ''); };
/* 投影：多深、多散、往下多少。塞进衣领的项链跟着头颈一起画，在上衣下面 */
const DROP = { scarf: [.45, 8, 3], neck: [.5, 2.4, 1.4], glass: [.34, 2.2, 1.6], hat: [.42, 6, 3] };
function putLook(g, m, k) { const im = source(m); if (!im) return; const { s, x, y } = m.T, d = k && DROP[m.kind]; if (d) { g.shadowColor = 'rgba(8,8,10,' + d[0] + ')'; g.shadowBlur = d[1] * k; g.shadowOffsetY = d[2] * k; } g.drawImage(im, x, y, m.w * s, m.h * s); g.shadowColor = 'transparent'; }
const tucked = m => m.kind === 'neck' && !!m.tuck;
/* 从里到外：项链、围脖、头发、眼镜、帽子 */
function drawLook(g, o, k, nx) {
  const l = lookOf(o).filter(m => m.kind !== 'watch' && !tucked(m)); if (!l.length) return; g.save(); g.translate((nx == null ? neckX(o.top) : nx) - CX, 0); l.forEach(m => putLook(g, m, k)); g.restore();
}

/* ───── 选图、抠、放上去看 ───── */
function askLook() {
  $('aTitle').textContent = '借造型'; $('aFoot').hidden = true;
  $('aBody').innerHTML = '<p class="big">看到喜欢的发型、围脖，放进来试</p><p>选一张照片，手机截图也行。只取头发和围脖，脸和衣服都不要。</p>' + Tips.card('look') + '<div style="display:flex;gap:10px;margin:18px 0 12px"><button class="btn ink" style="flex:1" data-f="fPick">从相册选</button><button class="btn" style="flex:1" data-f="fCam">拍照</button></div><p class="dim">在你的手机上抠，不会传给别人。</p>';
}
async function gotLook(url) {
  const me = A; $('aFoot').hidden = true; $('aBody').innerHTML = '<div class="shot"><img alt="选的照片" src="' + url + '"></div><div class="busy" role="status"><div id="bt">正在找头发和围脖</div><progress id="bp"></progress></div>';
  try {
    const r = await Seg.style(me.src, { tell: (n, p) => { if (A !== me || !$('bt')) return; if (p < 1) { $('bt').textContent = '正在准备抠图工具，只有第一次要等'; $('bp').max = 1; $('bp').value = p; } else { $('bt').textContent = '正在找头发和围脖'; $('bp').removeAttribute('value'); } } });
    if (A !== me) return; if (!r) return noneMe('没找到脸', '要靠脸来定发型的大小。换一张能看见正脸的。'); if (!r.hair && !r.scarf) return noneMe('没找到头发和围脖', '换一张头发或围脖露得多一点的。');
    /* 先量头发，才知道头顶在哪 */ me.got = ['hair', 'scarf'].filter(k => r[k]).map(k => fitLook(k, r[k], r.face)).reverse(); me.edit = false; me.on = {}; me.got.forEach(m => { me.on[m.kind] = true; }); me.mv = 'all'; lookPage();
  } catch (e) { if (A === me) noneMe('这次没抠成功', '可能是网络断了，再试一次。'); }
}
/* 照着脸的大小和下巴的位置，对到标准的头上 */
function fitLook(kind, cut, f) {
  const M = mask(cut), b = bbox(M), x0 = Math.max(0, Math.floor(b.x0 / M.k) - 4), y0 = Math.max(0, Math.floor(b.y0 / M.k) - 4), w = Math.min(cut.width, Math.ceil(b.x1 / M.k) + 4) - x0, h = Math.min(cut.height, Math.ceil(b.y1 / M.k) + 4) - y0, c = Seg.canvas(w, h); c.getContext('2d').drawImage(cut, -x0, -y0);
  /* 两侧头发会遮住脸，围脖会遮住下巴，量出来都会偏小，所以两个比例取小的那个；从头顶往下对，不怕下巴被遮 */
  if (kind === 'hair') f.top = y0 + 4; const tall = f.top != null ? (CHIN - CROWN) / Math.max(1, f.y1 - f.top) : 1e9, s = Math.min(FACEW / f.w, tall), y = f.top != null ? CROWN - f.top * s : CHIN - f.y1 * s;
  const m = { id: uid() + kind[0], kind, status: 'now', w, h, T: { s, x: CX + (x0 - f.x) * s, y: y + y0 * s }, at: Date.now() }; S.pic[m.id] = { im: c, ok: true, ready: Promise.resolve(), url: '' }; return m;
}
const worn = () => A.got.filter(m => A.on[m.kind]);
function lookPage() {
  const tops = ring('top'), two = A.got.length > 1; if (!tops.includes(A.top)) A.top = cur('top'); $('aTitle').textContent = '放上去看看'; $('aFoot').hidden = false; $('aRe').hidden = !!A.edit; $('aNext').textContent = A.edit ? '好了' : '就试这个'; $('aRe').textContent = '换一张';
  $('aBody').innerHTML = '<div id="tune" class="tall" tabindex="0" aria-label="拖动挪位置，两指或加减号改大小"><canvas></canvas></div>' + (two ? '<div class="row tl">' + A.got.map(m => '<label class="chk"><input type="checkbox" data-lk="' + m.kind + '"' + (A.on[m.kind] ? ' checked' : '') + '>' + LN[m.kind] + '</label>').join('') + '</div><div class="row tl"><span class="dim">挪动</span><div class="seg" id="mvSeg">' + [['all', '一起'], ...A.got.map(m => [m.kind, LN[m.kind]])].map(([v, t]) => '<button data-mv="' + v + '" aria-pressed="' + (A.mv === v) + '">' + t + '</button>').join('') + '</div></div>' : '') +
    '<div class="row tl"><button class="btn" data-z="-1" aria-label="小一点">−</button><button class="btn" data-z="1" aria-label="大一点">＋</button>' + (tops.length > 1 ? '<button class="btn" data-top>换件上衣看看</button>' : '') + '</div><p class="dim">' + (nowMe('head') ? '拖动可以挪位置，对准你的脸就行。' : '现在用假人头代替你。拍一张你的头颈照，就能换成你自己。') + '</p>';
  lookDraw(); const t = $('tune'), P = new Map(); let pin = 0; const unit = () => 1 / lookK(t), hold = () => A.got.filter(m => A.mv === 'all' || m.kind === A.mv), move = (x, y) => { hold().forEach(m => { m.T.x += x; m.T.y += y; }); lookDraw(); };
  const zoom = A.zoom = z => { hold().forEach(m => { const T = m.T, cy = A.mv === 'scarf' ? NECKY : 0; T.x = CX + (T.x - CX) * z; T.y = cy + (T.y - cy) * z; T.s *= z; }); lookDraw(); };
  t.onpointerdown = e => { t.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size === 2) { const [a, b] = [...P.values()]; pin = Math.hypot(a[0] - b[0], a[1] - b[1]); } };
  t.onpointermove = e => { if (!P.has(e.pointerId)) return; const p = P.get(e.pointerId), n = P.size; move((e.clientX - p[0]) * unit() / n, (e.clientY - p[1]) * unit() / n); P.set(e.pointerId, [e.clientX, e.clientY]); if (n === 2) { const [a, b] = [...P.values()], q = Math.hypot(a[0] - b[0], a[1] - b[1]); zoom(q / Math.max(1, pin)); pin = q; } };
  t.onpointerup = t.onpointercancel = e => { P.delete(e.pointerId); };
  t.onkeydown = e => { const v = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[e.key]; if (v) { e.preventDefault(); move(...v); } };
}
/* 从头顶到围脖下摆 */
const lookK = c => Math.min(c.clientWidth / 330, c.clientHeight / 490);
function lookDraw() {
  const c = $('tune') && $('tune').firstElementChild; if (!c || !A || !A.got) return; const paint = () => { if (!A || !A.got) return; const d = dpr(), w = c.width = c.clientWidth * d, h = c.height = c.clientHeight * d, g = pen(c), k = lookK(c) * d, o = { top: A.top, me: nowMe('head') || Plain.get(), look: A.edit ? A.got : worn() }; g.fillStyle = PAPER; g.fillRect(0, 0, w, h); g.setTransform(k, 0, 0, k, w / 2 - CX * k, 118 * k + (h - 490 * k) / 2); drawHead(g, o, k); if (o.top) drawTop(g, o.top, k); drawLook(g, o, k); };
  paint(); const l = [A.top, nowMe('head'), ...A.got].filter(m => m && !source(m)); if (l.length) ready(l).then(paint);
}
function saveLook() {
  if (A.edit) A.got.forEach(m => saveMe(m)); else {
    const l = worn(); if (!l.length) return toast('先勾一样要戴的'); l.forEach(m => { const was = nowMe(m.kind); if (was) { was.status = 'old'; saveMe(was); } const [u, blob] = blobOf(S.pic[m.id].im); S.pic[m.id].url = u; Me.list.push(m); saveMe(m, blob); }); A.kept = l; if (!Me.opt.show) { Me.opt.show = true; saveMe(Me.opt); }
  }
  const fresh = !A.edit; A.saved = true; closeShot(); toast(!fresh ? '存好了' : S.items.length ? '戴上了，每套搭配都能看' : '存好了，录进衣服就能一起看');
}
/* 借造型页面里的按钮 */
function lookHit(d, b) {
  if ('again' in d) askLook(); else if (d.z) A.zoom(d.z > 0 ? 1.05 : 1 / 1.05); else if ('top' in d) { const l = ring('top'); A.top = l[(l.indexOf(A.top) + 1) % l.length]; lookDraw(); } else if (d.mv) { A.mv = d.mv; b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); } else return false; return true;
}

/* ───── 单独拍一件配饰：项链、眼镜、手表、帽子 ───── */
const EYEY = -30, UNIT1 = { hat: '顶', glass: '副', neck: '条', watch: '块', scarf: '条', hair: '款' };
const ASKACC = {
  hat: ['拍一顶帽子', '摘下来，帽檐朝着镜头。'], glass: ['拍一副眼镜', '摘下来，正面拍。网上的正面商品图也行。'],
  neck: ['拍一条项链', '摆成戴着时的样子，从正上方拍。网上的商品图也行。'], watch: ['拍一块手表', '摘下来平放，从正上方拍。网上的商品图也行。'] };
function openAcc(kind, from) { A = { mode: 'acc', ak: kind || 'neck', from: from || '' }; $('fCam').setAttribute('capture', 'environment'); $('aRe').hidden = false; $('add').hidden = false; ask(); }
function askAcc() {
  const [t, d] = ASKACC[A.ak]; $('aTitle').textContent = '录配饰'; $('aFoot').hidden = true; $('aRe').textContent = '重拍';
  $('aBody').innerHTML = '<div class="seg what" role="group" aria-label="录哪一种">' + ACC.map(k => '<button data-ak="' + k + '" aria-pressed="' + (k === A.ak) + '">' + LN[k] + '</button>').join('') + '</div><p class="big">' + t + '</p><p class="dim">' + d + '</p>' + Tips.card(A.ak) + SHOOT + '<p class="dim">戴在身上的抠不准，要单独拍。在你的手机上抠，不会传给别人。</p>';
}
async function gotAcc(url) {
  const me = A; $('aFoot').hidden = true; $('aBody').innerHTML = '<div class="shot"><img alt="刚拍的照片" src="' + url + '"></div><div class="busy" role="status"><div id="bt">正在抠' + LN[me.ak] + '</div><progress id="bp"></progress></div>';
  try {
    const r = await Seg.small(me.src, me.ak, { tell: (n, p) => { if (A !== me || !$('bt')) return; if (p < 1) { $('bt').textContent = '正在准备抠图工具，只有第一次要等'; $('bp').max = 1; $('bp').value = p; } else { $('bt').textContent = '正在抠' + LN[me.ak]; $('bp').removeAttribute('value'); } } });
    if (A !== me) return; me.nice = r ? r.nice : 1; if (r && r.man) return noneAcc('照片里有人', LN[me.ak] + '戴在身上的抠不准。摘下来，单独拍一张。'); if (!r) return noneAcc('没找到' + LN[me.ak], '换一张底子干净、' + LN[me.ak] + '占画面大一点的。也可以自己把它圈出来。');
    me.cuts = { acc: r.cut }; fitAcc(); accPage();
  } catch (e) { if (A === me) noneAcc('这次没抠成功', '可能是网络断了，再试一次。'); }
}
function noneAcc(t, d) { noneMe(t, d); $('aBody').querySelector('.row').insertAdjacentHTML('beforeend', '<button class="btn" data-ring>自己圈出来</button>'); }
/* 裁到刚好 */
function crop(cut, max) {
  const M = mask(cut), b = bbox(M), x0 = Math.max(0, Math.floor(b.x0 / M.k) - 3), y0 = Math.max(0, Math.floor(b.y0 / M.k) - 3), w = Math.min(cut.width, Math.ceil(b.x1 / M.k) + 3) - x0, h = Math.min(cut.height, Math.ceil(b.y1 / M.k) + 3) - y0, z = Math.min(1, max / Math.max(w, h)), c = Seg.canvas(w * z, h * z), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(cut, x0, y0, w, h, 0, 0, c.width, c.height); return c;
}
function turned(c, deg) { if (!deg) return c; const a = deg * Math.PI / 180, q = Math.abs(Math.cos(a)), r = Math.abs(Math.sin(a)), o = Seg.canvas(c.width * q + c.height * r, c.width * r + c.height * q), g = o.getContext('2d'); g.imageSmoothingQuality = 'high'; g.translate(o.width / 2, o.height / 2); g.rotate(a); g.drawImage(c, -c.width / 2, -c.height / 2); return o; }
/* 长的那个方向和水平差几度 */
function slant(c) {
  const M = mask(c); let n = 0, x = 0, y = 0; for (let i = 0; i < M.m.length; i++) if (M.m[i]) { n++; x += i % M.W; y += i / M.W | 0; } x /= n; y /= n; let a = 0, b = 0, d = 0; for (let i = 0; i < M.m.length; i++) if (M.m[i]) { const u = i % M.W - x, v = (i / M.W | 0) - y; a += u * u; b += u * v; d += v * v; }
  const t = Math.sqrt((a - d) ** 2 + 4 * b * b); return { deg: Math.atan2(2 * b, a - d) * 90 / Math.PI, long: Math.sqrt((a + d + t) / Math.max(1, a + d - t)) };
}
/* 项链：绕成一圈的，戴上以后后半圈在脖子后面，看不见，去掉；两头接到脖子两边。返回两头在哪、隔多宽 */
function drape(c) {
  const k = Math.min(1, 240 / Math.max(c.width, c.height)), w = Math.max(8, Math.round(c.width * k)) + 4, h = Math.max(8, Math.round(c.height * k)) + 4, q = Seg.canvas(w, h), t = q.getContext('2d', { willReadFrequently: true }); t.drawImage(c, 2, 2, w - 4, h - 4); const d = t.getImageData(0, 0, w, h).data, on = new Uint8Array(w * h), far = new Uint8Array(w * h), st = [0];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) if (d[((y + v) * w + x + u) * 4 + 3] > 70) on[y * w + x] = 1;
  far[0] = 1; while (st.length) { const i = st.pop(), x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < on.length && !on[j] && !far[j]) { far[j] = 1; st.push(j); } }
  /* 灌不进去的最大那个洞，就是链子围出来的圈 */ const id = new Int32Array(w * h); let best = null; for (let s = 0; s < id.length; s++) { if (on[s] || far[s] || id[s]) continue; const L = new Int32Array(h).fill(1e6), R = new Int32Array(h).fill(-1); let n = 0; id[s] = s + 1; st.push(s); while (st.length) { const i = st.pop(), x = i % w, y = i / w | 0; n++; L[y] = Math.min(L[y], x); R[y] = Math.max(R[y], x); for (const j of [i - 1, i + 1, i - w, i + w]) if (!on[j] && !far[j] && !id[j]) { id[j] = s + 1; st.push(j); } } if (!best || n > best.n) best = { n, L, R }; }
  if (best && best.n > w * h * .12) {
    let wide = 0, y = 0; for (let i = 0; i < h; i++) wide = Math.max(wide, best.R[i] - best.L[i]); while (best.R[y] - best.L[y] < wide * .74) y++; const Y = (y - 2) / k, x0 = (best.L[y] - 2) / k, x1 = (best.R[y] - 2) / k, o = Seg.canvas(c.width, c.height), g = o.getContext('2d'); g.drawImage(c, 0, 0);
    const f = g.createLinearGradient(0, Y - 2, 0, Y + 5 / k); f.addColorStop(0, '#000'); f.addColorStop(1, 'transparent'); g.globalCompositeOperation = 'destination-out'; g.fillStyle = f; g.fillRect(0, 0, c.width, Y + 5 / k); return { c: o, y: Y, x: (x0 + x1) / 2, w: x1 - x0 + 2 / k, ring: true };
  }
  /* 没围成圈：商品图常常只拍到前半条，最上面两头就是接脖子的地方 */
  let a = w, b = -1; for (let y = 0; y < h * .1; y++) for (let x = 0; x < w; x++) if (on[y * w + x]) { a = Math.min(a, x); b = Math.max(b, x); } return b - a > w * .2 ? { c, y: 0, x: (a + b) / 2 / k, w: (b - a) / k } : { c, y: 0, x: c.width / 2, w: c.width };
}
/* 按种类定大小和位置。A.rot 是人转过的角度 */
function fitAcc() {
  const k = A.ak, raw = A.raw = crop(A.cuts.acc, 900), t = slant(raw); let deg = 0; if (k === 'glass' && Math.abs(t.deg) < 28 && t.long > 1.5) deg = -t.deg; if (k === 'watch' && t.long > 1.35) deg = (t.deg > 0 ? 90 : -90) - t.deg; A.rot = Math.abs(deg) < 1.5 ? 0 : deg; const old = A.got && A.got[0];
  const m = { id: old ? old.id : uid() + k[0], kind: k, status: 'now', name: old ? old.name : '', tuck: old ? old.tuck : false, T: null, at: Date.now() }; A.got = [m]; sitAcc(true);
  m.colors = colorsOf(S.pic[m.id].im); if (!old) m.name = m.hint = nameAcc(m);
}
function nameAcc(m) { const c = cname(m.colors[0]), metal = m.kind === 'neck' || m.kind === 'watch', t = metal && /^(白色|浅灰|灰色|米白)$/.test(c) ? '银色' : metal && /^(黄色|米黄|卡其|驼色|米色|杏色|橙色)$/.test(c) ? '金色' : c, b = t + LN[m.kind]; let n = b, i = 2; while (Me.list.some(x => x !== m && x.name === n)) n = b + i++; return n; }
/* 转过以后重新裁、重新摆。fresh 为 false 时中心和大小不变 */
function sitAcc(fresh) {
  const m = A.got[0], k = m.kind, was = m.T && { s: m.T.s, x: m.T.x + m.w * m.T.s / 2, y: m.T.y + m.h * m.T.s / 2 }; let c = crop(turned(A.raw, A.rot), 900), T; const w = c.width, h = c.height;
  if (k === 'neck' && !A.edit) { const d = drape(c); c = d.c; const s = Math.min(62 / d.w, 260 / (h - d.y)); T = { s, x: CX - d.x * s, y: NECKY - 12 - d.y * s }; }
  else if (k === 'glass') { const s = FACEW * 1.03 / w; T = { s, x: CX - w * s / 2, y: EYEY - h * s / 2 }; }
  else if (k === 'hat') { const r = w / h, W = HEADW * (r > 1.9 ? 1.8 : r > 1.25 ? 1.2 : 1.06), s = W / w; T = { s, x: CX - W / 2, y: (r > 1.25 ? -44 : -40) - h * s }; }
  else if (k === 'watch') { const M = mask(c), row = []; for (let y = 0; y < M.H; y++) { const e = runs(M, y); row.push(e.length ? e[e.length - 1][1] - e[0][0] : 0); } const top = Math.max(...row), l = row.map((v, i) => [v, i]).filter(v => v[0] > top * .86), y = l.reduce((a, v) => a + v[1], 0) / l.length / M.k, e = runs(M, Math.min(M.H - 1, Math.round(y * M.k))), x = e.length ? (e[0][0] + e[e.length - 1][1]) / 2 / M.k : w / 2, s = 46 / (top / M.k); T = { s, x: -x * s, y: -y * s }; }
  if (was && (!fresh || !T)) T = { s: was.s, x: was.x - w * was.s / 2, y: was.y - h * was.s / 2 }; Object.assign(m, { w: c.width, h: c.height, T }); S.pic[m.id] = { im: c, ok: true, ready: Promise.resolve(), url: '' };
}
/* 每种看哪一块：[宽, 高, 最上面] */
const VIEW1 = { hat: [300, 290, -165], glass: [190, 170, -115], neck: [240, 260, -25], hair: [330, 490, -118], scarf: [330, 490, -118] };
const viewK = (c, v) => Math.min(c.clientWidth / v[0], c.clientHeight / v[1]);
function paintMe(c, o, v) { const d = dpr(), w = c.width = c.clientWidth * d, h = c.height = c.clientHeight * d, g = pen(c), k = viewK(c, v) * d; if (!w) return; g.fillStyle = PAPER; g.fillRect(0, 0, w, h); g.setTransform(k, 0, 0, k, w / 2 - CX * k, -v[2] * k + (h - v[1] * k) / 2); drawHead(g, o, k); if (o.top) drawTop(g, o.top, k); drawLook(g, o, k); }
function accDraw() {
  const c = $('tune') && $('tune').firstElementChild; if (!c || !A || !A.got) return; const m = A.got[0], paint = () => { if (!A || !A.got) return; if (m.kind === 'watch') return drawWatch(c, { top: A.top }, m); const rest = looksOn().filter(x => x.kind !== m.kind); paintMe(c, { top: A.top, me: nowMe('head') || Plain.get(), look: LOOKS.map(k => k === m.kind ? m : rest.find(x => x.kind === k)).filter(Boolean) }, VIEW1[m.kind]); };
  paint(); const l = [A.top, nowMe('head'), ...looksOn(), m].filter(x => x && !source(x)); if (l.length) ready(l).then(paint);
}
function accPage() {
  const m = A.got[0], k = m.kind, tops = ring('top'); if (!tops.includes(A.top)) A.top = cur('top'); $('aTitle').textContent = A.edit ? '改这' + UNIT1[k] + LN[k] : '戴上去看看'; $('aFoot').hidden = false; $('aRe').hidden = !!A.edit; $('aRe').textContent = '重拍'; $('aNext').textContent = A.edit ? '好了' : '存进衣柜';
  $('aBody').innerHTML = (!A.edit && A.nice < .35 ? '<p class="warn">底子有点花，边上可能带进来一点。点「修一下」擦掉，或者换张白纸重拍。</p>' : '') + '<div id="tune" class="' + (k === 'watch' ? 'round' : 'tall') + '" tabindex="0" aria-label="拖动挪位置，两指或加减号改大小"><canvas></canvas></div><div class="row tl"><button class="btn" data-z="-1" aria-label="小一点">−</button><button class="btn" data-z="1" aria-label="大一点">＋</button><button class="btn" data-rot="-3" aria-label="往左转一点">↺</button><button class="btn" data-rot="3" aria-label="往右转一点">↻</button>' + (tops.length > 1 ? '<button class="btn" data-top>换件上衣看看</button>' : '') + (A.edit ? '' : '<button class="link" data-fix="acc">修一下</button>') + '</div>' +
    (k === 'neck' ? '<label class="chk"><input type="checkbox" data-tuck' + (m.tuck ? ' checked' : '') + '>塞进衣领里，只露领口那一截</label>' : '') + '<p class="dim">' + (k === 'watch' ? '袖子是照这件上衣的布料画的，手腕是示意。' : '拖动可以挪位置。') + (k !== 'watch' && !nowMe('head') ? '现在用假人头代替你。拍一张你的头颈照，就能换成你自己。' : '') + '</p><label class="nm">名字<input type="text" id="iAcc" maxlength="16" value="' + esc(callIt(m)) + '"></label>' + (A.edit ? '<div class="row tl"><button class="btn" data-gone>删掉</button></div>' : '');
  accDraw(); const t = $('tune'), P = new Map(); let pin = 0; const unit = () => k === 'watch' ? 100 / t.firstElementChild.clientWidth : 1 / viewK(t.firstElementChild, VIEW1[k]), move = (x, y) => { m.T.x += x; m.T.y += y; accDraw(); };
  const zoom = A.zoom = z => { const T = m.T, x = T.x + m.w * T.s / 2, y = k === 'neck' ? T.y : T.y + m.h * T.s / 2; T.x = x + (T.x - x) * z; T.y = y + (T.y - y) * z; T.s *= z; accDraw(); };
  t.onpointerdown = e => { t.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size === 2) { const [a, b] = [...P.values()]; pin = Math.hypot(a[0] - b[0], a[1] - b[1]); } };
  t.onpointermove = e => { if (!P.has(e.pointerId)) return; const p = P.get(e.pointerId), n = P.size; move((e.clientX - p[0]) * unit() / n, (e.clientY - p[1]) * unit() / n); P.set(e.pointerId, [e.clientX, e.clientY]); if (n === 2) { const [a, b] = [...P.values()], q = Math.hypot(a[0] - b[0], a[1] - b[1]); zoom(q / Math.max(1, pin)); pin = q; } };
  t.onpointerup = t.onpointercancel = e => { P.delete(e.pointerId); };
  t.onkeydown = e => { const v = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (v) { e.preventDefault(); move(...v); } };
}
/* 改存着的：重新转的话，拿存着的图来转 */
async function editAcc(m, from) {
  const was = { T: Object.assign({}, m.T), w: m.w, h: m.h, tuck: m.tuck, pic: S.pic[m.id] }; await ready([m]); const im = source(m); if (!im) return toast('这张图没打开，刷新一下再试'); const raw = Seg.canvas(m.w, m.h); raw.getContext('2d').drawImage(im, 0, 0, m.w, m.h);
  A = { mode: 'acc', ak: m.kind, edit: true, from, got: [m], raw, rot: 0, was: was.T, undo: () => { Object.assign(m, { w: was.w, h: was.h, tuck: was.tuck }); if (was.pic) S.pic[m.id] = was.pic; } }; $('add').hidden = false; accPage();
}
function saveAcc() {
  const m = A.got[0], n = $('iAcc').value.trim(); if (n) m.name = n; delete m.hint;
  if (A.edit) { if (A.redo) { const old = m.asset, [u, blob] = blobOf(S.pic[m.id].im); S.pic[m.id].url = u; m.asset = ''; saveMe(m, blob); if (old) push(async () => { try { await Store.assets.delete(old); } catch (e) { /* 旧图已经不在了 */ } }); } else saveMe(m); }
  else { const was = nowMe(m.kind); if (was) { was.status = 'old'; saveMe(was); } const [u, blob] = blobOf(S.pic[m.id].im); S.pic[m.id].url = u; Me.list.push(m); saveMe(m, blob); A.kept = [m]; if (!Me.opt.show) { Me.opt.show = true; saveMe(Me.opt); } }
  const edit = A.edit; A.saved = true; fresh(); closeShot(); toast(edit ? '改好了' : S.items.length ? '存进衣柜，已经戴上了' : '存好了，录进衣服就能一起看');
}
function accHit(d, b) {
  if ('again' in d) askAcc(); else if (d.ak) { A.ak = d.ak; askAcc(); } else if ('ring' in d) { A.cuts = { acc: Seg.canvas(A.src.width, A.src.height) }; openFix('acc', true); } else if (d.fix) openFix('acc'); else if (d.z) A.zoom(d.z > 0 ? 1.05 : 1 / 1.05);
  else if (d.rot) { A.rot += +d.rot; if (A.edit) A.redo = true; sitAcc(false); accDraw(); } else if ('top' in d) { const l = ring('top'); A.top = l[(l.indexOf(A.top) + 1) % l.length]; accDraw(); }
  else if ('gone' in d) arm(b, '再点一次删掉', () => { const m = A.got[0], n = callIt(m); A.saved = true; dropMe(m); fresh(); closeShot(); toast('删掉了：' + n); }); else return false; return true;
}

/* ───── 手表：手腕小窗里，表压在袖口旁边。袖子用当前上衣真正的布料，短袖就不画袖子 ───── */
function cuff(t) {
  const p = pic(t); if (!p || !p.ok) return null; if (p.cuff) return p.cuff; const M = mask(p.im), b = bbox(M), low = x => { for (let y = b.y1 - 1; y > b.y0; y--) if (M.m[y * M.W + x]) return y; return b.y0; }; let deep = 0, at = b.x0; const edge = Math.round((b.x1 - b.x0) * .2);
  for (let i = 1; i < edge; i++) for (const x of [b.x0 + i, b.x1 - 1 - i]) { const y = low(x); if (y > deep) { deep = y; at = x; } } const k = M.k * p.im.naturalWidth / (p.im.width || p.im.naturalWidth) || M.k, long = t.T.y + deep / M.k * t.T.s * (t.h / p.im.naturalHeight || 1) > 300;
  /* 从袖口往上找一块四边都是布的方块 */ let n = Math.round((b.x1 - b.x0) * .11), sq = null; for (; n > 5 && !sq; n = Math.round(n * .7)) for (let y = deep - n; y > b.y0 && !sq; y -= 2) for (let x = Math.max(b.x0, at - n); x < Math.min(b.x1 - n, at + n) && !sq; x += 2) { let ok = true; for (let v = 0; v <= n && ok; v += 2) for (let u = 0; u <= n && ok; u += 2) if (!M.m[(y + v) * M.W + x + u]) ok = false; if (ok) sq = [x / k, y / k, n / k]; }
  let c = null; if (sq) { const z = Math.max(8, Math.round(sq[2])); c = Seg.canvas(z * 2, z * 2); const g = c.getContext('2d'); for (let i = 0; i < 4; i++) { g.save(); g.translate(i & 1 ? z * 2 : 0, i & 2 ? z * 2 : 0); g.scale(i & 1 ? -1 : 1, i & 2 ? -1 : 1); g.drawImage(p.im, sq[0], sq[1], sq[2], sq[2], 0, 0, z, z); g.restore(); } } return p.cuff = { long, c };
}
function drawWatch(c, o, w) {
  const m = w || nowMe('watch'), im = m && source(m), W = c.clientWidth * dpr(); if (!W) return; c.width = c.height = W; const g = pen(c), k = W / 100, own = nowMe('head'), skin = own && own.skin ? own.skin : '#d6cdc4'; g.fillStyle = PAPER; g.fillRect(0, 0, W, W); g.setTransform(k, 0, 0, k, W / 2, W / 2);
  const arm = (a, b) => { g.beginPath(); g.moveTo(-60, -a); g.quadraticCurveTo(0, -b, 60, -b - 1); g.lineTo(60, b + 1); g.quadraticCurveTo(0, b, -60, a); g.closePath(); }, round = (h, a) => { const f = g.createLinearGradient(0, -h, 0, h); f.addColorStop(0, 'rgba(20,14,10,' + a + ')'); f.addColorStop(.2, 'rgba(20,14,10,' + a * .18 + ')'); f.addColorStop(.42, 'rgba(255,255,255,.1)'); f.addColorStop(.72, 'rgba(20,14,10,' + a * .22 + ')'); f.addColorStop(1, 'rgba(20,14,10,' + a * 1.25 + ')'); g.fillStyle = f; g.fill(); };
  arm(33, 29); g.fillStyle = skin; g.fill(); round(33, .34);
  if (im) { const v = Seg.canvas(W, W), q = pen(v); q.setTransform(k, 0, 0, k, W / 2, W / 2); q.save(); q.beginPath(); q.rect(-60, -30, 120, 60); q.ellipse(0, 0, 27, 36, 0, 0, 7); q.clip(); q.drawImage(im, m.T.x, m.T.y, m.w * m.T.s, m.h * m.T.s); q.restore(); q.globalCompositeOperation = 'source-atop'; const f = q.createLinearGradient(0, -31, 0, 31); f.addColorStop(0, 'rgba(0,0,0,.62)'); f.addColorStop(.2, 'rgba(0,0,0,0)'); f.addColorStop(.8, 'rgba(0,0,0,0)'); f.addColorStop(1, 'rgba(0,0,0,.66)'); q.fillStyle = f; q.fillRect(-60, -60, 120, 120); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.shadowColor = 'rgba(20,10,5,.5)'; g.shadowBlur = 3 * k; g.shadowOffsetY = 1.4 * k; g.drawImage(v, 0, 0); g.restore(); }
  const t = o.top, s = t && cuff(t); if (t && (!s || s.long)) { g.beginPath(); g.moveTo(-62, -40); g.lineTo(-29, -38); g.quadraticCurveTo(-24, 0, -29, 38); g.lineTo(-62, 40); g.closePath(); g.save(); g.shadowColor = 'rgba(15,10,8,.55)'; g.shadowBlur = 4 * k; g.shadowOffsetX = 1.6 * k; g.fillStyle = t.colors[0]; g.fill(); g.restore(); if (s && s.c) { g.save(); g.clip(); g.rotate(-Math.PI / 2); const z = 34 / (s.c.width / 2); g.scale(z, z); g.fillStyle = g.createPattern(s.c, 'repeat'); g.fillRect(-64 / z, -66 / z, 128 / z, 60 / z); g.restore(); g.beginPath(); g.moveTo(-62, -40); g.lineTo(-29, -38); g.quadraticCurveTo(-24, 0, -29, 38); g.lineTo(-62, 40); g.closePath(); } round(40, .34); }
}

/* ───── 点一下戴上，再点一下摘掉 ───── */
function putOn(m, on) { const was = nowMe(m.kind); if (on && was && was !== m) { was.status = 'old'; saveMe(was); } if ((m.status === 'now') !== on) { m.status = on ? 'now' : 'old'; saveMe(m); } if (on && !Me.opt.show) { Me.opt.show = true; saveMe(Me.opt); } }
function wear(m) { if (!m) return; const on = m.status === 'now' && Me.opt.show; putOn(m, !on); buzz(6); }
/* 票上记着当时戴的那几样：看票时照着画，点票时照着换回去。早先的票没记，就按现在的 */
const setOf = s => { for (const i of S.items) { const w = (Array.isArray(i.wore) ? i.wore : []).find(x => x.k === s); if (w) return Array.isArray(w.ac) ? w.ac.map(id => Me.list.find(m => m.id === id)).filter(Boolean) : null; } return null; };
const dress = (o, s) => { const l = setOf(s); if (l && Me.opt.show) o.look = LOOKS.map(k => l.find(m => m.kind === k)).filter(Boolean); return o; };
function wearSet(s) { const l = setOf(s); if (!l || !Me.opt.show) return; GEAR.forEach(k => { const a = nowMe(k), b = l.find(m => m.kind === k); if (b) putOn(b, true); else if (a) putOn(a, false); }); }
const gone = m => m.status === 'now' && Me.opt.show, accTh = m => '<button class="th' + (m.kind === 'hair' ? ' hr' : '') + '" data-wear="' + m.id + '" aria-pressed="' + gone(m) + '" aria-label="' + esc(callIt(m)) + (gone(m) ? '，戴着' : '') + '" title="' + esc(callIt(m)) + '">' + img(m) + '</button>';
/* 大图下面那一排：鞋，后面接着配饰，最后一格去录新的 */
function gearStrip(el, shoe, kinds) {
  const shoes = kinds ? [] : ring('shoe'), groups = (kinds || GEAR).map(gearOf).filter(l => l.length), any = groups.length; el.hidden = !!S.fit || !!kinds && !any; if (el.hidden) return;
  const h = shoes.map(i => '<button class="th' + (isNew(i) ? ' nw' : '') + '" data-id="' + i.id + '" aria-pressed="' + (!!shoe && i.id === shoe.id) + '" aria-label="' + esc(i.name) + '" title="' + esc(i.name) + '">' + img(i) + '</button>').join('') + groups.map((l, i) => (i || shoes.length ? '<i class="gp" aria-hidden="true"></i>' : '') + l.map(accTh).join('')).join('') + '<button class="th add' + (any ? kinds ? '' : ' txt' : ' wide') + '" data-acc aria-label="发型和配饰">' + (kinds ? '＋' : any ? '配饰' : '＋ 配饰') + '</button>';
  el.onclick = e => { const b = e.target.closest('button'); if (!b) return; if ('acc' in b.dataset) { $('near').hidden = true; return openMe(); } if (b.dataset.wear) { wear(Me.list.find(x => x.id === b.dataset.wear)); return kinds ? near() : render(); } pickShoe(byId(b.dataset.id)); }; if (el.sig === h) return; const x = el.scrollLeft, first = el.sig == null; el.sig = h; el.innerHTML = h; el.scrollLeft = x; const a = first && el.querySelector('[aria-pressed=true]'); if (a) el.scrollLeft = Math.max(0, a.offsetLeft - el.clientWidth / 2);
}
/* 「发型和配饰」页面：一种一行 */
function rowsPart() { return '<div class="rows">' + GEAR.map(k => '<div class="gr"><span>' + LN[k] + '</span><div class="strip">' + gearOf(k).map(accTh).join('') + '<button class="th add" data-rec="' + k + '" aria-label="录' + LN[k] + '">＋</button></div></div>').join('') + '</div>'; }
function rowHit(d) { if (d.wear) { const at = [...$('mBody').querySelectorAll('.gr .strip')].map(e => e.scrollLeft); wear(Me.list.find(x => x.id === d.wear)); wallSig = ''; mePage(); $('mBody').querySelectorAll('.gr .strip').forEach((e, i) => { e.scrollLeft = at[i]; }); return true; } if (d.rec) { $('me').hidden = true; record(d.rec, 'me'); return true; } return false; }
function record(k, from) { if (ACC.includes(k)) return openAcc(k, from); openAdd('look'); A.from = from; }
function dressDraw() {
  const c = $('mPic'), w = $('mWrist'), o = { top: cur('top') }; if (!c || $('me').hidden) return; const paint = () => { if ($('me').hidden || !c.isConnected) return; paintMe(c, { top: o.top, me: nowMe('head') || Plain.get() }, [300, 350, -145]); w.hidden = !wristOn(); if (wristOn()) drawWrist(w, o); }; paint(); const l = [o.top, nowMe('head'), ...allOn(), wristOn()].filter(m => m && m !== Plain.m && !source(m)); if (l.length) ready(l).then(paint);
}
const wristOn = () => Me.opt.show ? nowMe('watch') || nowMe('wrist') : null;
/* 衣柜里的「配饰」那一页 */
function accCloset() {
  const cell = m => '<div class="it"><button class="th hang" data-wear="' + m.id + '" aria-pressed="' + gone(m) + '" aria-label="' + esc(callIt(m)) + '">' + img(m) + (gone(m) ? '<i class="soon">戴着</i>' : '') + '</button>' + esc(callIt(m)) + '<button class="chg" data-amod="' + m.id + '" aria-label="' + esc(callIt(m)) + '，改或删">改 / 删</button></div>', full = GEAR.filter(k => gearOf(k).length), none = GEAR.filter(k => !gearOf(k).length);
  return (full.length ? '<p class="dim">点一下戴上，再点一下摘掉。</p>' : '<p class="big">还没有配饰</p><p class="dim">项链、眼镜、手表、帽子一件件录进来，配衣服的时候单独换。</p>') + full.map(k => '<h3>' + LN[k] + ' <span class="num">' + gearOf(k).length + '</span></h3><div class="grid">' + gearOf(k).map(cell).join('') + '</div>').join('') + (none.length ? '<h3>还没录的</h3><div class="row">' + none.map(k => '<button class="btn" data-rec="' + k + '">' + LN[k] + '</button>').join('') + '</div>' : '');
}
/* 录完、改完回到从哪来的那一页 */
function back2(from) { if (from === 'me') { $('me').hidden = false; mePage(); } else if (from === 'closet') { $('closet').hidden = false; closet(); } }
