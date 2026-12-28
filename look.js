'use strict';
/* ───── 借造型：看到喜欢的发型、围脖，截图放进来，只取头发和围脖，戴到自己的搭配上 ─────
   存在 me 里，kind=hair 是发型，kind=scarf 是围脖；status 是 now（戴着）或 old（收着）。
   T 是在 520×880 画面里的位置，都按标准的头（HEADW、NECKY）对好 */
const LOOKS = ['scarf', 'hair'], LN = { hair: '发型', scarf: '围脖' }, CHIN = 36, CROWN = -97.6, FACEW = 76;
const looksOn = () => Me.opt.show ? LOOKS.map(nowMe).filter(Boolean) : [];
const withMe = () => [headOn(), ...looksOn()].filter(m => m && m !== Plain.m);
/* 没拍自己的头颈照时，先用一个没有五官的假人头撑着 */
const Plain = { m: null, get() {
  if (this.m) return this.m; const q = 2.2, X = 70, Y = 100, c = Seg.canvas(X * 2 * q, 176 * q), g = c.getContext('2d'); g.scale(q, q); g.translate(X, Y); g.scale(.5093, .5093); g.translate(0, 55);
  const fill = (d, v) => { g.fillStyle = v; g.fill(new Path2D(d)); };
  fill('M-51 -60L-53 46L-54 88H54L53 46L51 -60Z', '#cbc1b7'); fill('M-52 -20C-30 26 30 26 52 -20L53 14C30 42 -30 42 -53 14Z', '#b9aea3'); fill('M-80 -104q-15 -4 -11 22q4 24 17 24zM80 -104q15 -4 11 22q-4 24 -17 24z', '#b9aea3'); fill('M-81 -120C-82 -44 -52 10 0 14C52 10 82 -44 81 -120C80 -262 -80 -262 -81 -120Z', '#d6cdc4');
  const m = this.m = { id: 'plain', kind: 'head', status: 'now', w: c.width, h: c.height, an: { x: X * q, y: (NECKY + Y) * q, w: HEADW * q, neck: 52 * q, top: 12 * q }, skin: '#cbc1b7', T: { s: 1 / q, x: CX - X, y: -Y }, at: 0 }; S.pic.plain = { im: c, ok: true, ready: Promise.resolve(), url: '' }; return m;
} };
/* 围脖盖在上衣外面，头发再盖在围脖外面 */
function drawLook(g, o, k, nx) {
  const l = o.look || looksOn(); if (!l.length) return; g.save(); g.translate((nx == null ? neckX(o.top) : nx) - CX, 0);
  for (const m of l) { const im = source(m); if (!im) continue; const { s, x, y } = m.T; if (k && m.kind === 'scarf') { g.shadowColor = 'rgba(8,8,10,.45)'; g.shadowBlur = 8 * k; g.shadowOffsetY = 3 * k; } g.drawImage(im, x, y, m.w * s, m.h * s); g.shadowColor = 'transparent'; } g.restore();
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
    const l = worn(); if (!l.length) return toast('先勾一样要戴的'); l.forEach(m => { const was = nowMe(m.kind); if (was) { was.status = 'old'; saveMe(was); } const [, blob] = blobOf(S.pic[m.id].im); Me.list.push(m); saveMe(m, blob); }); A.kept = l; if (!Me.opt.show) { Me.opt.show = true; saveMe(Me.opt); }
  }
  const fresh = !A.edit; A.saved = true; closeShot(); toast(!fresh ? '存好了' : S.items.length ? '戴上了，每套搭配都能看' : '存好了，录进衣服就能一起看');
}
/* 借造型页面里的按钮 */
function lookHit(d, b) {
  if ('again' in d) askLook(); else if (d.z) A.zoom(d.z > 0 ? 1.05 : 1 / 1.05); else if ('top' in d) { const l = ring('top'); A.top = l[(l.indexOf(A.top) + 1) % l.length]; lookDraw(); } else if (d.mv) { A.mv = d.mv; b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); } else return false; return true;
}

/* ───── 「现在的我」页面里的那一段：点一下戴上，再点一下摘掉 ───── */
function lookPart() {
  const l = Me.list.filter(m => LN[m.kind]).reverse();
  return '<h3>借来的发型和围脖</h3><p class="dim">' + (l.length ? '点一下戴上，再点一下摘掉。' : '看到喜欢的发型、围脖，截图放进来，就能配着家里的衣服看。') + '</p>' + (l.length ? '<div class="grid">' + l.map(m => { const on = m.status === 'now'; return '<div class="it"><button class="th" data-wear="' + m.id + '" aria-pressed="' + on + '" aria-label="' + LN[m.kind] + (on ? '，戴着' : '') + '"><canvas data-look="' + m.id + '"></canvas></button>' + LN[m.kind] + (on ? '，戴着' : '') + '<div class="row">' + (on ? '<button class="del" data-tl="' + m.id + '">调位置</button>' : '') + '<button class="del" data-del="' + m.id + '">删掉</button></div></div>'; }).join('') + '</div>' : '') + '<div class="row"><button class="btn' + (l.length ? '' : ' ink') + '" data-go="look">选一张图</button></div>';
}
function lookThumbs() {
  $('mBody').querySelectorAll('[data-look]').forEach(c => { const m = Me.list.find(i => i.id === c.dataset.look); if (m) ready([m]).then(() => { const im = source(m), w = c.clientWidth * dpr(), h = c.clientHeight * dpr(); if (!im || !w) return; c.width = w; c.height = h; const g = pen(c), s = Math.min(w / m.w, h / m.h) * .9; g.fillStyle = PAPER; g.fillRect(0, 0, w, h); g.drawImage(im, (w - m.w * s) / 2, (h - m.h * s) / 2, m.w * s, m.h * s); }); });
}
function wear(m) { const on = m.status === 'now', was = !on && nowMe(m.kind); if (was) { was.status = 'old'; saveMe(was); } m.status = on ? 'old' : 'now'; saveMe(m); if (!on && !Me.opt.show) { Me.opt.show = true; saveMe(Me.opt); } wallSig = ''; mePage(); }
function tuneLook(m) { A = { mode: 'look', edit: true, from: 'me', got: [m], on: { [m.kind]: true }, mv: m.kind, was: Object.assign({}, m.T) }; $('add').hidden = false; lookPage(); }
