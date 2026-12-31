'use strict';
/* 拍照小提示：左边一张小人图，右边每个位置一句话。
   轮到哪一条，图上先演一下没拍好的样子，再变成拍好的样子。只演一遍，点哪条就停在哪条。
   Tips.card(名字, 选项) 返回一段网页，放进页面就会自己动；Tips.after(A) 看刚拍的照片，有毛病时给一句提示。
   样式都以 tp- 开头，颜色用网页自己的变量。 */
const Tips = (() => {
  const C = { top: '#6F7378', low: '#A7ABB0', skin: '#E6E2DB', hair: '#4A4C50', shoe: '#F3F3F1', dark: '#2E3033' };
  const css = `
.tp{display:grid;grid-template-columns:minmax(0,43%) minmax(0,1fr);gap:12px;margin:14px 0 10px;align-items:stretch;max-width:460px}
.tp-pic{background:var(--paper,#c9cac8);overflow:hidden;align-self:center}
.tp-pic svg{width:100%;height:auto;display:block}
.tp-pic [data-x]{transform-box:view-box;transition:transform .7s cubic-bezier(.3,.7,.2,1),opacity .5s,filter .6s}
.tp-dot{fill:#fff;stroke:var(--ink,#141414);stroke-width:1.2;cursor:pointer;transition:r .25s,fill .25s}
.tp-dot[data-on]{fill:var(--ink,#141414);stroke:#fff}
.tp ul{list-style:none;margin:0;padding:0;display:grid;align-content:center}
.tp li+li{border-top:1px solid var(--line,#d6d6d3)}
.tp li button{display:block;width:100%;min-height:44px;padding:10px 0;text-align:left;line-height:1.45;color:var(--ink2,#4c4d4e)}
.tp li b{display:block;font-size:15px;font-weight:600}
.tp li span{display:block;font-size:13px;height:0;opacity:0;overflow:hidden;transition:height .3s,opacity .3s}
.tp [aria-current=true]{color:var(--ink,#141414)}
.tp [aria-current=true] b{font-weight:800}
.tp [aria-current=true] span{height:var(--tp-h,19px);opacity:1}
.tp-say{display:grid;grid-template-columns:56px minmax(0,1fr);gap:12px;align-items:center;margin:10px 0}
.tp-say p{margin:0}
@media (prefers-reduced-motion:reduce){.tp *{transition:none!important}}`;
  const mir = s => s + '<g transform="translate(120 0) scale(-1 1)">' + s + '</g>', x = (n, s, o) => '<g data-x="' + n + '"' + (o || '') + '>' + s + '</g>', off = ' style="opacity:0"';
  const p = (d, f, o) => '<path d="' + d + '" fill="' + f + '"' + (o || '') + '/>', ln = (d, c, w) => '<path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="' + (w || 1.4) + '" stroke-linecap="round" stroke-linejoin="round"/>';
  const edge = (y, s) => ln('M8 ' + (y + s * 9) + 'V' + y + 'H17M112 ' + (y + s * 9) + 'V' + y + 'H103', '#141414', 1.3);
  const sun = '<circle r="6" fill="#fff"/>' + ln([0, 45, 90, 135, 180, 225, 270, 315].map(a => { const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180); return 'M' + (c * 8.8).toFixed(1) + ' ' + (s * 8.8).toFixed(1) + 'L' + (c * 12).toFixed(1) + ' ' + (s * 12).toFixed(1); }).join(''), '#fff', 1.6);
  /* 全身 */
  const BODY = 'M50 43Q60 50 70 43L81 47Q85 49 84 60L82 101Q60 105 38 101L36 60Q35 49 39 47Z', LEGS = 'M39 99H81L83 161H66.500L60 117L53.500 161H37Z', ARM = 'M39 47Q31 50 30 62L25 99L32.500 100.500L42 66Z', HEAD = 'M51.500 25a8.500 9.800 0 0 1 17 0q0 7.500-4.500 10.800V44q-4 3.500-8 0v-8.200q-4.500-3.300-4.500-10.800Z';
  const lamp = (a, b) => '<g data-x="lamp"><g transform="translate(' + a + ' ' + b + ')">' + sun + '</g></g>', body = s => x('body', s), veil = y => x('veil', '<path d="M0 0H120V90H0Z" transform="translate(0 ' + (y + 8) + ')" fill="var(--sheet,#f3f3f1)" opacity=".88"/>' + edge(y, -1));
  const wear = lamp(20, 24) + body(p('M48 30Q46 11 60 11T72 30Q72 42 76 47H44Q48 42 48 30Z', C.hair) + p('M37 160H53.500V167Q45 170 36 167ZM66.500 160H83L84 167Q75 170 66.500 167Z', C.shoe, ' data-x="feet"') + p(LEGS, C.low) + x('hole', '<path d="M37.500 101q9-1 9 7t-9.500 8zM82.500 101q-9-1-9 7t9.500 8z" fill="var(--paper,#c9cac8)" stroke="#141414" stroke-width=".9" stroke-dasharray="2 2"/>', off) +
    x('armL', p('M25.500 98h7.500q.500 9-3.500 9.500t-4-9.500Z', C.skin) + p(ARM, C.top)) + x('armR', '<g transform="translate(120 0) scale(-1 1)">' + p('M25.500 98h7.500q.500 9-3.500 9.500t-4-9.500Z', C.skin) + p(ARM, C.top) + '</g>') + p(BODY, C.top) + p(HEAD, C.skin) + p('M50.500 27Q50 14 60 14T69.500 27Q68 19 60 19T50.500 27Z', C.hair) +
    x('fold', p('M56 105Q74 102 83.500 90V108H56Z', C.low) + ln('M39 84q9 6 19 1M81 76q-9 7-20 4M40 93q12 5 24-2M80 85q-7 5-13 5', '#3f4246', 1.5), off) + x('lock', p('M49 27Q42 46 46 71L55.500 69Q53 48 54 33Z', C.hair) + p('M71 27Q78 46 74 71L64.500 69Q67 48 66 33Z', C.hair), off)) + veil(176) + edge(8, 1) + x('phone', '<rect x="98" y="88" width="9" height="17" rx="2" fill="#141414"/><circle cx="102.500" cy="92" r="1.300" fill="#fff"/>');
  /* 俯看一双鞋，鞋头朝上 */
  const one = p('M35 28C46 28 52 40 52 56C52 70 49 78 50 92C51 108 46 118 36 118C26 118 21 108 21 94C21 80 17 70 18 54C19 38 25 28 35 28Z', C.shoe) + p('M35 33C43 33 48 43 48 56C48 70 45 80 46 93C46.500 105 43 113 36 113C29 113 25 105 25 94C25 80 21 70 22 55C23 42 27 33 35 33Z', C.top) + p('M35.500 80C42 80 43 88 42.500 96C42 104 40 109 35.500 109C31 109 29 104 28.500 96C28 88 29 80 35.500 80Z', C.dark) + ln('M28 58H42M28.500 65H42.500M29 72H42.500', '#fff', 1.6);
  const pair = '<g transform="translate(0 4)">' + x('pair', x('shR', '<g transform="translate(120 0) scale(-1 1)">' + one + '</g>') + x('shL', one)) + '</g>' + x('hand', p('M74 154L71 116Q71 106 77 100L67 84Q65 78 70 78Q74 79 82 91L82 66Q83 61 87 61T91 66L92 89L95 72Q97 68 100 69T103 75L101 94Q106 89 109 92T108 99L101 116L100 154Z', C.skin), off) + x('cast', p('M0 54L120 4V160H0Z', '#141414'), off) + edge(8, 1) + edge(136, -1);
  /* 胸口以上 */
  const face = 'M41 62a19 23 0 0 1 38 0q0 18-10 26V108q-9 9-18 0V88q-10-8-10-26Z';
  const bust = s => lamp(20, 30) + body(p('M36 72Q30 30 60 30T84 72Q85 92 92 104H28Q35 92 36 72Z', C.hair) + p('M10 184V146Q12 124 34 117L50 109Q60 120 70 109L86 117Q108 124 110 146V184Z', C.skin) + p(face, C.skin) + p('M40 58q-5-1-4 6t6 7zM80 58q5-1 4 6t-6 7z', C.skin) + p('M10 184V146Q12 124 34 117L44 112Q60 158 76 112L86 117Q108 124 110 146V184Z', C.top) + (s ? '' : x('neck', p('M34 118L46 113V96Q60 103 74 96V113L86 118L76 150H44Z', C.top), off)) + x('eyes', '<circle cx="52" cy="64" r="1.900" fill="#141414"/><circle cx="68" cy="64" r="1.900" fill="#141414"/>' + ln('M60 66v7M56 80q4 2.500 8 0', '#8b8379', 1.4)) + p('M39 64Q36 33 60 33T81 64Q79 46 66 45Q48 46 39 64Z', C.hair) +
    (s ? x('scarf', p('M42 100Q60 114 78 100Q86 108 82 118Q60 132 38 118Q34 108 42 100Z', '#8A8E93') + p('M66 118L82 116L88 168L72 171Z', '#8A8E93') + ln('M73 171v5M78 170.500v5M83 169.500v5M46 112q14 8 28 0', '#5d6166', 1.4)) + x('cap', p('M33 56Q32 24 60 24T87 56Q60 46 33 56Z', '#8A8E93') + p('M33 54Q60 44 87 54L98 62Q60 50 33 60Z', '#5d6166'), off) : '')) + x('hood', '<path d="M0 -60H120V6H0Z" fill="var(--sheet,#f3f3f1)" opacity=".88"/>' + edge(14, 1)) + veil(s ? 174 : 164);
  /* 手腕 */
  const wrist = '<g transform="translate(0 32)">' + p('M36 -8Q34 40 36 78Q30 92 34 112Q40 126 60 126T86 112Q90 92 84 78Q86 40 84 -8Z', C.skin) + p('M46 44H74V80H46Z', C.dark) + x('dial', '<circle cx="60" cy="62" r="18" fill="#141414"/><circle cx="60" cy="62" r="14.500" fill="#fff"/>' + ln('M60 62V53M60 62L67 66', '#141414', 1.8)) + x('sleeve', p('M27 -80H93L90 34H30Z', C.top) + ln('M30.500 28H89.500', '#8b8f94', 1.4)) + x('glare', p('M46 74L64 44L74 48L56 80Z', '#fff'), off) + '</g>' + ln('M47 146v14M60 148v14M73 146v14', '#b9b3a9', 1.4) + edge(22, 1) + edge(142, -1);
  /* 单独拍的配饰：正中一件，底下一张素的纸 */
  const flat = (s, y) => '<path d="M14 14H106V122H14Z" fill="#fff"/>' + x('mess', '<path d="M14 14H106V122H14Z" fill="#cfd3cf"/>' + ln('M14 30L38 14M14 56L76 14M14 84L106 20M14 110L106 48M34 122L106 74M70 122L106 98M14 100L36 122M14 66L70 122M14 34L102 122M34 14L106 86M70 14L106 50', '#8b9690', 3.4), off) + x('obj', s) + x('cast', p('M14 60L106 26V122H14Z', '#141414'), off) + edge(10, 1) + edge(126, -1);
  const metal = '#8b8f94', links = d => '<path d="' + d + '" fill="none" stroke="' + metal + '" stroke-width="2.400" stroke-dasharray="3 1.500"/>';
  const chain = links('M40 26C22 48 28 84 60 94C92 84 98 48 80 26') + '<circle cx="60" cy="101" r="7" fill="' + C.dark + '"/><circle cx="60" cy="101" r="3" fill="#fff"/>';
  const specs = '<g fill="none" stroke="' + C.dark + '" stroke-width="3.600"><rect x="24" y="54" width="31" height="26" rx="11"/><rect x="65" y="54" width="31" height="26" rx="11"/><path d="M55 63q5-4 10 0"/></g>' + x('legs', ln('M26 58L44 34H60M94 58L76 34H60', C.dark, 3), off);
  const watch = p('M50 22H70V114H50Z', C.top) + '<circle cx="60" cy="68" r="19" fill="' + C.dark + '"/><circle cx="60" cy="68" r="15" fill="#fff"/>' + ln('M60 68V58M60 68L67 73', '#141414', 1.8);
  const cap = p('M34 74Q32 36 60 36T86 74Q60 66 34 74Z', C.top) + p('M34 73Q60 64 86 73Q98 80 92 88Q60 74 28 88Q22 80 34 73Z', C.dark) + ln('M60 36V68', '#5b5f64', 1.2);
  const own = (pic, what, why, bad) => ({ box: [4, 128], pic: flat(pic), tips: [['bg', [24, 26], '找一块素的底子', '白纸最好，白的东西放深色布', { mess: 'opacity:1' }], ['way', [60, 68], what, why, bad], ['light', [92, 108], '别让影子压在上面', '深的影子会一起留下来', { cast: 'opacity:.42' }]] });
  const dimmed = { body: 'filter:brightness(.42)', lamp: 'transform:translate(78px,14px)' };
  /* 每条：位置在图上哪里、一句做法、一句原因、没拍好时图上的样子 */
  const SETS = {
    wear: { box: [0, 184], pic: wear, tips: [
      ['light', [20, 45], '脸朝窗户或灯', '背着光，颜色会发暗', dimmed],
      ['hair', [48, 45], '头发拨到肩后', '搭着会和衣服一起留下', { lock: 'opacity:1' }],
      ['hand', [29, 101], '手离开身体一点', '插口袋，裤子会缺一块', { armL: 'transform:translate(40px,50px) rotate(-15deg) translate(-40px,-50px)', armR: 'transform:translate(80px,50px) rotate(15deg) translate(-80px,-50px)', hole: 'opacity:1' }],
      ['hem', [60, 101], '先把衣摆拉平', '大褶子只能减轻', { fold: 'opacity:1' }],
      ['leg', [45, 160], '裤脚拍进来', '切掉了，长短就不准', { veil: 'transform:translateY(-54px)' }],
      ['phone', [102.5, 114], '手机举到腰旁边', '太高腿会短，也别挡衣服', { phone: 'transform:translate(-14px,-66px) rotate(12deg)' }]] },
    shoes: { box: [0, 144], pic: pair, tips: [
      ['angle', [60, 26], '从正上方往下拍', '斜着也行，会露出鞋底', { pair: 'transform:translate(-14px,38px) skewX(16deg) scaleY(.5)' }],
      ['gap', [60, 84], '两只分开一点', '至少有一只要拍完整', { shL: 'transform:translate(19px,8px)', shR: 'transform:translate(-8px,-6px)' }],
      ['hold', [85, 128], '放地上，别用手拿', '手挡住的补不回来', { hand: 'opacity:1' }],
      ['light', [34, 128], '别让影子盖住鞋', '影子里的颜色会偏深', { cast: 'opacity:.45' }]] },
    head: { box: [6, 166], pic: bust(0), tips: [
      ['neck', [60, 134], '穿领口最低的那件', '低领的衣服也能配得准', { neck: 'opacity:1' }],
      ['crown', [60, 28], '头顶耳朵都拍进来', '头发上面留一点空', { hood: 'transform:translateY(40px)' }],
      ['front', [91, 66], '正对镜头', '别人拍或照镜子更像你', { eyes: 'transform:translate(11px,0)' }],
      ['light', [20, 51], '站在亮的地方', '背景干净，头发抠得净', dimmed]] },
    wrist: { box: [14, 136], pic: wrist, tips: [
      ['cuff', [91, 60], '袖口推上去一点', '整只表都露出来', { sleeve: 'transform:translateY(34px)' }],
      ['dial', [84, 94], '表盘正对镜头', '斜着拍会变扁', { dial: 'transform:translate(33px,0) scaleX(.45)' }],
      ['glare', [36, 110], '避开灯的反光', '手腕转一点点就好', { glare: 'opacity:.9' }]] },
    look: { box: [6, 176], pic: bust(1), tips: [
      ['front', [91, 66], '挑正脸的照片', '发型才对得上你的脸', { eyes: 'transform:translate(11px,0)' }],
      ['hair', [32, 96], '头发整个露出来', '被挡住的地方会缺', { cap: 'opacity:1' }],
      ['scarf', [92, 160], '围脖整条看得到', '垂下来的两头也算', { veil: 'transform:translateY(-46px)' }]] },
    neck: own(chain, '摆成戴着的样子', '开口朝上，吊坠朝下', { obj: 'transform:translate(16px,30px) rotate(-24deg) scaleX(.42)' }),
    glass: own(specs, '镜片正对镜头', '斜着拍，镜腿会留下来', { obj: 'transform:translate(18px,0) scaleX(.7)', legs: 'opacity:1' }),
    watch: own(watch, '平放，从正上方拍', '斜着拍，表盘会变扁', { obj: 'transform:translate(30px,34px) scale(.5,.5)' }),
    hat: own(cap, '帽檐朝着镜头', '侧着拍，戴上去是歪的', { obj: 'transform:translate(70px,-14px) rotate(24deg) scaleX(.6)' }) };
  const FEET = ['feet', [75, 166], '脚尖朝前站好', '整只鞋都要拍到', { veil: 'transform:translateY(-22px)' }];
  const still = matchMedia('(prefers-reduced-motion:reduce)');
  const set = (n, o) => { const s = SETS[n]; return o && o.shoe ? Object.assign({}, s, { tips: s.tips.map(t => t[0] === 'leg' ? FEET : t) }) : s; };
  const draw = (s, dots, box) => '<svg viewBox="' + (box || [0, s.box[0], 120, s.box[1]]).join(' ') + '" aria-hidden="true">' + s.pic + dots.map(([t, on]) => '<circle class="tp-dot" data-tp="' + t[0] + '" cx="' + t[1][0] + '" cy="' + t[1][1] + '" r="' + (on ? 5 : 3) + '"' + (on ? ' data-on' : '') + '/>').join('') + '</svg>';
  let live = null; /* 正在演的那张 */
  function card(n, o) {
    const s = set(n, o), id = 'tp' + Math.random().toString(36).slice(2, 8); live = null; clearTimeout(card.t);
    card.t = setTimeout(() => { const el = document.getElementById(id); if (el) begin(el, s, o && o.first); });
    return '<div class="tp" id="' + id + '" role="group" aria-label="怎么拍更准"><div class="tp-pic">' + draw(s, s.tips.map(t => [t, false])) + '</div><ul>' + s.tips.map(t => '<li><button type="button" data-tp="' + t[0] + '"><b>' + t[2] + '</b><span>' + t[3] + '</span></button></li>').join('') + '</ul></div>';
  }
  function begin(el, s, first) {
    const me = live = { el, s, i: -1, t: 0 }; el.style.setProperty('--tp-h', Math.max(...[...el.querySelectorAll('span')].map(e => e.scrollHeight)) + 'px');
    el.onclick = e => { const k = e.target.closest('[data-tp]'); if (!k) return; e.stopPropagation(); clearTimeout(me.t); go(me, s.tips.findIndex(t => t[0] === k.dataset.tp)); };
    const at = Math.max(0, s.tips.findIndex(t => t[0] === first)); go(me, at); if (first || still.matches) return;
    const step = () => { me.t = setTimeout(() => { if (live !== me || !el.isConnected) return; if (document.hidden) return step(); if (me.i === s.tips.length - 1) return; go(me, me.i + 1); step(); }, 2600); }; step();
  }
  function go(me, i) {
    const { el, s } = me, t = s.tips[i]; if (!t) return; me.i = i; clearTimeout(me.fix); const part = k => el.querySelector('[data-x="' + k + '"]');
    el.querySelectorAll('.tp-dot').forEach(d => { const on = d.dataset.tp === t[0]; d.toggleAttribute('data-on', on); d.setAttribute('r', on ? 5 : 3); });
    el.querySelectorAll('li button').forEach(b => b.setAttribute('aria-current', b.dataset.tp === t[0]));
    if (me.was) for (const k in me.was) part(k).style.cssText = me.base[k]; if (still.matches) return;
    me.was = t[4]; me.base = me.base || {}; for (const k in t[4]) { const e = part(k); if (!(k in me.base)) me.base[k] = e.style.cssText; e.style.cssText = me.base[k] + ';transition-duration:.25s;' + t[4][k]; }
    me.fix = setTimeout(() => { for (const k in t[4]) part(k).style.cssText = me.base[k]; }, 1000);
  }
  /* 糊不糊：最清楚的那些边缘，明暗是一下子变的还是慢慢变的。暗不暗：看最亮的地方有多亮 */
  function look(src) {
    const k = Math.min(1, 1000 / Math.max(src.width, src.height)), w = Math.round(src.width * k), h = Math.round(src.height * k), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, l = new Uint8Array(w * h), lum = new Uint32Array(256), jump = new Uint32Array(256); for (let i = 0; i < l.length; i++) { l[i] = d[i * 4] * .299 + d[i * 4 + 1] * .587 + d[i * 4 + 2] * .114; lum[l[i]]++; };
    const top = (b, part) => { let n = b.reduce((a, v) => a + v, 0) * part, i = 255; while (i > 0 && (n -= b[i]) > 0) i--; return i; };
    for (let y = 0; y < h; y += 4) for (let x = 0; x < w - 8; x++) jump[Math.abs(l[y * w + x + 8] - l[y * w + x])]++;
    const big = Math.max(12, top(jump, .02)), r = []; for (let y = 0; y < h; y += 4) for (let x = 0; x < w - 8; x++) { const i = y * w + x, j = Math.abs(l[i + 8] - l[i]); if (j < big) continue; let m = 0; for (let q = 0; q < 8; q++) m = Math.max(m, Math.abs(l[i + q + 1] - l[i + q])); r.push(m / j); }
    r.sort((a, b) => a - b); return { sharp: r.length > 200 ? r[r.length >> 1] : 1, light: top(lum, .05) };
  }
  const near = (n, k) => { const t = SETS[n].tips.find(t => t[0] === k), z = 66; return t && [Math.max(0, Math.min(120 - z, t[1][0] - z / 2)), Math.max(4, t[1][1] - z / 2), z, z]; }; /* 拍完的那句提示旁边，只画那个位置 */
  const seen = new WeakMap(); /* 同一张照片只量一次 */
  /* 拍完给的一句提示：[看哪张图, 哪个位置, 说什么]。只说最要紧的一条，没毛病就不说 */
  function after(src, o) {
    let q = { sharp: 1, light: 255 }; try { q = seen.get(src) || look(src); seen.set(src, q); } catch (e) { } const n = o.shoe ? 'shoes' : 'wear', tip = q.sharp < .3 ? [o.shoe ? 'angle' : 'phone', '照片有点糊，边缘会不干净。手机拿稳了再拍一张。'] : q.light < 120 ? ['light', '照片偏暗，颜色可能不准。换到亮一点的地方再拍。'] : o.edge ? ['gap', '鞋碰到照片边上了，可能缺一截。往后退一点再拍。'] : o.over ? ['hair', '头发或手搭在衣服上，照原样留着了。想看清整件，换一张没挡住的。'] : o.turned ? ['', '侧身有点多，或者衣服被挡住了，校准不了这个。换一张正面的会更好看。'] : null;
    return tip ? '<div class="tp-say"><div class="tp-pic">' + draw(SETS[n], SETS[n].tips.filter(t => t[0] === tip[0]).map(t => [t, true]), near(n, tip[0])) + '</div><p>' + tip[1] + '</p></div>' : '';
  }
  return { card, after, look, SETS, draw, set, css: (() => { const e = document.createElement('style'); e.textContent = css; document.head.append(e); return css; })() };
})();
