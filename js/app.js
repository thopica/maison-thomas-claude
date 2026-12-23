{
const $ = (s, r = document) => r.querySelector(s), main = $('#main');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const daysAgo = key => { const [y, m, d] = key.split('-').map(Number), n = new Date(); return Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(y, m - 1, d)) / 864e5); };
const niceDate = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-GB', {weekday: 'short', day: 'numeric', month: 'short'}); };
const seasonTemp = [3, 4, 8, 12, 17, 21, 24, 23, 19, 13, 8, 4][new Date().getMonth()];

let data, pieces = [], byId = new Map(), daily = null;
const plain = !window.claude?.use; // a normal website, not hosted on Claude
let owner = false, db = null, sample = null, wears = [], saved = [], requests = [];
const want = {occasion: 'weekend', mood: 'classic', temp: seasonTemp, rain: false, seed: 0};
const view = {slot: 'All', color: '', season: '', sort: 'type', q: ''};
let dayIx = 0, showFilter = false, openSwap = null, note = null, lastRoute = '';

// ---------- pictures ----------
const art = p => p.images?.cutout ? `<img src="${esc(p.images.cutout)}" alt="" loading="lazy">` : drawPiece(p);
const same = (a, b) => a.length === b.length && a.every(x => b.includes(x));
const ids = ps => ps.map(p => p.id);
const twin = ps => (data.looks || []).find(l => l.image && same(l.pieces, ids(ps.filter(p => p.slot !== 'extra'))));
// Any combination on thomas: one photo of thomas with a transparent layer for each piece, all the same size.
// Null when a piece has no layer yet, so the look is laid out flat instead.
const dressed = (ps, small) => {
  const f = data.figure; if (!f?.base) return null;
  const worn = ['shoes', 'bottom', 'base', 'knit', 'outer'].map(s => ps.find(p => p.slot === s)).filter(Boolean);
  const files = worn.map(p => f.layers?.[p.id]?.[p.src ? 'open' : 'image']);
  if (!files.length || !files.every(Boolean)) return null;
  return [f.base, ...files].map(x => small ? x.replace('figure/', 'figure/small/').replace(/\.\w+$/, '.webp') : x);
};
const spotLinks = list => list.map(([p, [x, y]]) => `<a class="spot" style="left:${+x}%;top:${+y}%" href="#piece-${p.id}" aria-label="${esc(p.name)}"></a>`).join('');
const onThomas = (ps, big) => {
  const t = twin(ps); if (t) return `<img src="${esc(t.image)}" alt="${big ? 'Thomas wearing the complete look' : ''}">${big ? spotLinks(Object.entries(t.spots || {}).filter(([id]) => byId.has(id)).map(([id, at]) => [byId.get(id), at])) : ''}`;
  const files = dressed(ps, !big); if (!files) return '';
  return `<div class="on" data-look="${ids(ps).join('-')}">${files.map((x, i) => `<img src="${esc(x)}" alt="${big && !i ? 'Thomas wearing the complete look' : ''}">`).join('')}${big ? spotLinks(ps.filter(p => data.figure.spots?.[p.slot]).map(p => [p, data.figure.spots[p.slot]])) : ''}</div>`;
};
// Shows a dressed figure only once every layer has loaded. If one is missing, the flat layout takes over.
const reveal = el => {
  el.dataset.seen = '1';
  Promise.all([...el.querySelectorAll('img')].map(i => new Promise((ok, no) => { const end = () => i.naturalWidth ? ok() : no(); i.complete ? end() : (i.onload = i.onerror = end); })))
    .then(() => el.classList.add('ready'), () => { el.outerHTML = layout(arrange(el.dataset.look.split('-').map(id => byId.get(id))), !!el.closest('.mag')); });
};
new MutationObserver(() => main.querySelectorAll('.on:not([data-seen])').forEach(reveal)).observe(main, {childList: true, subtree: true});
// The look on an invisible figure in the room. A photo of the look replaces it when there is one.
// Photographed pieces are laid out side by side instead, since flat photos don't stack into a figure.
const LAY = {
  1: {top: [[8, 3, 58]], bottom: [40, 38, 60], shoes: [2, 66, 43], extra: [70, 6, 26]},
  2: {top: [[1, 2, 50], [50, 2, 48]], bottom: [43, 42, 57], shoes: [4, 56, 43], extra: [6, 82, 20]},
  3: {top: [[0, 0, 46], [53, 0, 46], [2, 37, 40]], bottom: [45, 43, 55], shoes: [6, 71, 35], extra: [82, 34, 18]}
};
const layout = (ps, links) => {
  const tops = ps.filter(p => ['outer', 'knit', 'base'].includes(p.slot)), l = LAY[tops.length];
  return `<div class="lay">${ps.map(p => { const i = tops.indexOf(p), [x, y, w] = i < 0 ? l[p.slot] : l.top[i], at = `style="left:${x}%;top:${y}%;width:${w}%"`; return links ? `<a ${at} href="#piece-${p.id}" aria-label="${esc(p.name)}">${art(p)}</a>` : `<span ${at}>${art(p)}</span>`; }).join('')}</div>`;
};
const figure = (ps, links) => ps.some(p => p.images?.cutout) ? layout(ps, links) : `<div class="figure">${['bottom', 'shoes', 'base', 'knit', 'outer'].map(s => ps.find(p => p.slot === s)).filter(Boolean).map(p => {
  const over = (p.slot === 'outer' || p.type === 'overshirt') && !p.images?.cutout, under = !p.images?.cutout && ['base', 'knit'].includes(p.slot) && ps.some(q => q !== p && (q.slot === 'outer' || (p.slot === 'base' && q.slot === 'knit'))), pic = over && !under ? drawPiece(p, true) : under ? drawPiece(p, 'torso') : art(p);
  return links ? `<a class="f-${p.slot}" href="#piece-${p.id}" aria-label="${esc(p.name)}">${pic}</a>` : `<span class="f-${p.slot}">${pic}</span>`;
}).join('')}</div>`;
const lookHash = ps => 'look-' + ids(ps).join('-');
const MARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-5-6 5z"/></svg>';
// Names given to looks on this page, so no two neighbours share one and the look keeps its name when opened.
const titles = new Map();
const named = (ps, d) => {
  const h = lookHash(ps); if (d.own) return d.own.title; if (titles.has(h)) return titles.get(h);
  const used = new Set([...titles.values()].slice(-3)), taken = new Set([...PICKS.values()].map(k => k.title)), free = d.names.filter(n => !taken.has(n)), t = free.find(n => !used.has(n)) || free[0] || d.title;
  titles.set(h, t); return t;
};
const cover = (ps, line, ctx) => {
  const d = describe(ps, ctx || {}), list = ps.filter(p => p.slot !== 'extra').map(lower).join(', ');
  return `<a class="cover" href="#${lookHash(ps)}"><div class="room">${onThomas(ps) || figure(ps)}</div><h3>${esc(named(ps, d))}</h3><p>${esc(line || list.charAt(0).toUpperCase() + list.slice(1))}</p></a>`;
};
const colors = p => p.colors.map(c => c.name).join(' / ');
const card = p => `<div class="card"><div class="pic"><a href="#piece-${p.id}" aria-label="${esc(p.name)}">${art(p)}${p.images?.worn ? `<img class="worn" src="${esc(p.images.worn)}" alt="" loading="lazy">` : ''}</a>${markBtn([p.id], p.name)}<a class="style" href="#style-${p.id}">Style this piece <span aria-hidden="true">→</span></a></div><a href="#piece-${p.id}"><h3>${esc(p.name)}</h3><p class="caps">${esc(colors(p))}</p></a></div>`;
const isMarked = list => saved.some(s => same(s.pieces || [], list));
const markBtn = (list, name) => `<button class="mark" data-mark="${list.join('-')}" aria-pressed="${isMarked(list)}" aria-label="Save ${esc(name)}">${MARK}</button>`;

// ---------- looks ----------
const recent = () => { const r = {}; wears.forEach(w => (w.pieces || []).forEach(id => { const d = daysAgo(w.date); if (d > 0 && (r[id] == null || d < r[id])) r[id] = d; })); return r; };
const dayCtx = () => {
  const d = new Date(), work = d.getDay() > 0 && d.getDay() < 6, seed = Number(today().replace(/-/g, ''));
  return {occasion: daily?.occasion || (work ? 'work' : 'weekend'), mood: daily?.mood || Object.keys(MOODS)[seed % 4], temp: daily?.temp ?? seasonTemp, rain: !!daily?.rain, seed, recent: owner ? recent() : null};
};
const LOOKS = 3;
const todayLooks = () => {
  const list = [daily?.pieces?.length && daily.pieces].filter(Boolean).map(l => l.map(id => byId.get(id))).filter(l => l.every(Boolean)).map(arrange);
  for (const l of compose(pieces, dayCtx(), [], LOOKS + 1)) if (list.length < LOOKS && !list.some(x => same(ids(x), ids(l.pieces)))) list.push(l.pieces);
  return list;
};
const GROUPS = [['Overshirts', p => p.slot === 'outer' && p.type === 'overshirt'], ['Jackets', p => p.slot === 'outer'], ['Knitwear', p => p.slot === 'knit'], ['Shirts', p => p.type === 'shirt'], ['T-shirts', p => p.type === 'tee'], ['Polos', p => p.type === 'polo'], ['Trousers', p => p.slot === 'bottom'], ['Sneakers', p => ['sneaker', 'runner'].includes(p.type)], ['Shoes', p => p.slot === 'shoes' && !['sneaker', 'runner'].includes(p.type)], ['Accessories', p => p.slot === 'extra']];
const groupOf = p => (GROUPS.find(g => g[1](p)) || ['Other'])[0];

// ---------- pages ----------
const pages = {
  today() { const l = todayLooks(); if (dayIx >= l.length) dayIx = 0; return magazine(l[dayIx], dayCtx(), l.length) + week(); },
  wardrobe(arg) {
    const g = GROUPS.find(x => x[0].toLowerCase() === arg); if (g) view.slot = g[0];
    const opt = (v, l, cur) => `<option value="${v}"${v === cur ? ' selected' : ''}>${l}</option>`;
    const fams = [...new Set(pieces.map(family))].sort(), seasons = ['Spring', 'Summer', 'Autumn', 'Winter'], on = !!(view.color || view.season);
    return `<section class="shop"><div class="shop-head"><h1>The Wardrobe</h1><span class="count" id="count"></span><label class="search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg><input id="q" type="search" placeholder="Search" aria-label="Search the wardrobe" value="${esc(view.q)}"></label></div>
    <div class="shop-bar"><div class="tabs" role="group" aria-label="Type">${['All', ...GROUPS.filter(g => pieces.some(p => groupOf(p) === g[0])).map(g => g[0])].map(s => `<button data-slot="${s}" aria-pressed="${view.slot === s}">${s}</button>`).join('')}</div>
      <div class="picks"><button data-filter aria-expanded="${showFilter || on}" aria-controls="filters"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 8h10M18 8h4M2 16h4M12 16h10"/><circle cx="15" cy="8" r="2.6"/><circle cx="9" cy="16" r="2.6"/></svg>Filter</button><select id="f-sort" aria-label="Sort">${opt('type', 'Sort', view.sort)}${opt('light', 'Light to dark', view.sort)}${opt('dressy', 'Dressiest first', view.sort)}${opt('warm', 'Warmest first', view.sort)}</select></div></div>
    <div id="filters" class="filters" ${showFilter || on ? '' : 'hidden'}><label>Color <select id="f-color">${opt('', 'Any', view.color)}${fams.map(f => opt(f, f, view.color)).join('')}</select></label><label>Season <select id="f-season">${opt('', 'Any', view.season)}${seasons.map(f => opt(f.toLowerCase(), f, view.season)).join('')}</select></label><button class="link" data-clear>Clear</button></div>
    <div id="grid">${gridHtml()}</div></section>`;
  },
  style(id) { const p = byId.get(id); if (!p) return missing(); const l = compose(pieces, {...pieceCtx(p), seed: 7}, [p], 1)[0]; return magazine(l.pieces, pieceCtx(p)); },
  saved() {
    const looks = saved.filter(s => (s.pieces || []).length > 1).map(s => arrange(s.pieces.map(id => byId.get(id)).filter(Boolean))).filter(l => l.length > 2), one = saved.filter(s => (s.pieces || []).length === 1).map(s => byId.get(s.pieces[0])).filter(Boolean);
    return `<section class="band"><h1>Saved</h1>${!looks.length && !one.length ? `<div class="empty"><p>Tap the bookmark on a piece or a look and it is kept here.${owner ? '' : ' It stays on this device.'}</p><a class="link" href="#wardrobe">Browse the wardrobe</a></div>` : ''}</section>
    ${looks.length ? `<section class="band flat"><h2>Looks</h2><div class="trio">${looks.map(l => cover(l)).join('')}</div></section>` : ''}${one.length ? `<section class="band flat"><h2>Pieces</h2><div class="grid">${one.map(card).join('')}</div></section>` : ''}`;
  },
  piece(id) {
    const p = byId.get(id); if (!p) return missing();
    const base = pieceCtx(p), worn = (data.looks || []).find(l => l.image && l.pieces.includes(id));
    const looks = compose(pieces, {...base, seed: 7}, [p], 3);
    const im = p.images || {}, last = wears.filter(w => w.pieces?.includes(id)).sort((a, b) => b.date.localeCompare(a.date));
    const shoes = p.slot === 'bottom' ? rankShoes([p, ...(looks[0]?.pieces.filter(x => x.slot !== 'bottom' && x.slot !== 'shoes') || [])], base).slice(0, 4) : [];
    return `<article class="piece"><div class="pics"><div>${art(p)}</div>${im.worn ? `<div class="full"><img src="${esc(im.worn)}" alt="${esc(p.name)}, worn"></div>` : ''}${worn ? `<a class="full" href="#look-${worn.pieces.join('-')}" aria-label="See the complete look"><img src="${esc(worn.image)}" alt="Thomas wearing the ${esc(lower(p))}"></a>` : ''}${im.detail ? `<div class="full"><img src="${esc(im.detail)}" alt="${esc(p.name)}, detail"></div>` : ''}</div>
      <div class="info"><a class="caps" href="#wardrobe-${groupOf(p).toLowerCase()}">${groupOf(p)}</a><h1>${esc(p.name)}</h1><p>${esc(p.note)}</p>
      <div class="acts"><a class="btn" href="#style-${p.id}">Style this piece</a>${markBtn([p.id], p.name)}</div>
      <dl class="facts"><div><dt>Color</dt><dd>${p.colors.map(c => `<span style="margin-right:14px"><span class="dot" style="background:${esc(c.hex)}"></span>${esc(c.name)}</span>`).join('')}</dd></div>
      ${p.material ? `<div><dt>Material</dt><dd>${esc(p.material)}</dd></div>` : ''}
      <div><dt>Season</dt><dd>${p.seasons.length === 4 ? 'All year' : esc(p.seasons.join(', ').replace(/^./, c => c.toUpperCase()))}</dd></div>
      <div><dt>Warmth</dt><dd>${pips(p.warmth)}${['Very light', 'Light', 'Medium', 'Warm', 'Very warm'][Math.max(0, Math.round(p.warmth) - 1)]}</dd></div>
      <div><dt>Dressiness</dt><dd>${pips(p.formality)}${['Sport', 'Casual', 'Smart casual', 'Business casual', 'Formal'][Math.round(p.formality) - 1]}</dd></div>
      ${owner ? `<div><dt>Worn</dt><dd>${last.length ? `${last.length} ${last.length === 1 ? 'time' : 'times'}, last ${niceDate(last[0].date)}` : 'Not logged yet'}</dd></div>` : ''}</dl></div></article>
    ${looks.length ? `<section class="band"><div class="head"><h2>Wear It With</h2></div><div class="trio">${looks.map(l => cover(l.pieces, '', {temp: base.temp})).join('')}</div></section>` : ''}
    ${shoes.length ? `<section class="band" style="padding-top:0"><div class="head"><h2>Shoes That Work With It</h2></div>${shoeRows(shoes, [p])}</section>` : ''}`;
  },
  stylist() {
    const opts = (o, key) => Object.entries(o).map(([k, v]) => `<button data-want="${key}" data-v="${k}" aria-pressed="${want[key] === k}">${v.label}</button>`).join('');
    return `<section class="band ask"><h1>What Are You Dressing For?</h1><div class="form">
      <fieldset><legend>Occasion</legend><div class="opts">${opts(OCCASIONS, 'occasion')}</div></fieldset>
      <fieldset><legend>Style</legend><div class="opts">${opts(MOODS, 'mood')}</div></fieldset>
      <div><label class="lab" for="temp">Temperature outside</label><div class="temp"><output id="temp-o" for="temp">${want.temp}°</output><input id="temp" type="range" min="-8" max="34" value="${want.temp}"></div>${plain ? `<p class="wx"><button class="link" data-weather>Use the weather where I am</button> <a href="https://open-meteo.com/" target="_blank" rel="noopener">Weather by Open-Meteo</a></p>` : ''}</div>
      <fieldset><legend>Sky</legend><div class="opts"><button data-want="rain" data-v="" aria-pressed="${!want.rain}">Dry</button><button data-want="rain" data-v="1" aria-pressed="${want.rain}">Rain or snow</button></div></fieldset></div>
      <form class="say-it" id="ask"><label class="lab" for="ask-q">Or describe it in your own words</label><input id="ask-q" autocomplete="off" placeholder="Dinner with friends, I want to wear the cobalt polo"><button class="btn">Ask the stylist</button></form><p id="ask-s" role="status" style="margin-top:12px"></p>
    </section><section class="band"><div id="answers">${answers()}</div></section>
    ${PICKS.size ? `<section class="band flat"><div class="head"><div><h2>The Lookbook</h2><p class="soft">${PICKS.size} outfits styled one by one from this wardrobe.</p></div></div><div class="trio">${[...PICKS.entries()].sort((a, b) => PHOTOS.has(b[0]) - PHOTOS.has(a[0])).map(x => x[1]).map(k => cover(arrange(k.pieces.map(id => byId.get(id))), OCCASIONS[k.occasion].label)).join('')}</div></section>` : ''}`;
  },
  look(arg) {
    const ps = arrange((arg || '').split('-').map(id => byId.get(id)).filter(Boolean));
    return ps.some(p => p.slot === 'bottom') && ps.some(p => p.slot === 'base') ? magazine(ps, note?.hash === location.hash ? note.ctx : {}) : missing();
  },
  mine() {
    if (!plain) return missing();
    return `<section class="band"><h1>${owner ? 'This Device Is Yours' : 'Is This Your Wardrobe?'}</h1><p class="read" style="margin-top:18px">${owner ? 'Wear history, wardrobe gaps and picture requests are switched on here. They are stored only in this browser, so each device keeps its own.' : 'Switch on wear history, wardrobe gaps and picture requests for this device. Everything you log stays in this browser.'}</p><p style="margin-top:26px"><button class="btn" data-mine="${owner ? '' : '1'}">${owner ? 'Switch off on this device' : 'Switch on'}</button></p></section>`;
  },
  history() {
    if (!owner) return missing();
    const g = gaps(pieces), idle = pieces.filter(p => !wears.some(w => w.pieces?.includes(p.id)));
    const row = w => { const ps = arrange((w.pieces || []).map(id => byId.get(id)).filter(Boolean)); return `<li><span>${niceDate(w.date)}</span><span class="minis">${ps.map(p => `<a href="#piece-${p.id}" aria-label="${esc(p.name)}">${art(p)}</a>`).join('')}</span><span class="do"><a class="link" href="#${lookHash(ps)}">Open</a> <button class="link" data-del="wears" data-id="${esc(w.id)}" style="margin-left:14px">Remove</button></span></li>`; };
    return `<section class="band"><h1>Wear History</h1><p class="soft" style="margin-top:14px;max-width:56ch">${plain ? 'Kept only in this browser. Visitors never see what you wore or saved.' : 'Only you can see this page. Visitors never see what you wore, what you saved or what is missing.'}</p></section>
    <section class="band" style="padding-top:0"><h2 style="margin-bottom:22px">What you wore</h2>${wears.length ? `<ul class="log">${wears.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30).map(row).join('')}</ul>` : `<div class="empty"><p>Nothing logged yet. Open a look and choose “Wear today”. The stylist then stops repeating the same pieces within a week.</p><a class="link" href="#today">Open today's look</a></div>`}</section>
    <section class="band dark"><h2>What is missing</h2><p class="soft" style="margin:12px 0 26px;max-width:58ch">Pieces that would add the most new outfits to the ones photographed so far. If you own one already, take a picture and it joins the wardrobe. The drawings show the idea, not a product.</p>
      ${g.length ? `<ul class="rows">${g.map(x => `<li><span class="th">${drawPiece(x.piece)}</span><div><h3>${x.name}</h3><p class="soft">In ${x.piece.color}. It would open about ${x.n} new ${x.n === 1 ? 'outfit' : 'outfits'}.</p></div></li>`).join('')}</ul>` : '<p>The basics are covered.</p>'}</section>
    ${wears.length >= 5 && idle.length ? `<section class="band"><div class="head"><h2>Waiting for a turn</h2></div><div class="grid">${idle.slice(0, 8).map(card).join('')}</div></section>` : ''}`;
  }
};
const missing = () => `<section class="band empty"><h1>That page isn't here</h1><p style="margin:16px 0">The piece or look may have left the wardrobe.</p><a class="btn" href="#wardrobe">Browse the wardrobe</a></section>`;
const pips = n => `<span class="pips" aria-hidden="true">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= Math.round(n) ? 'on' : ''}"></i>`).join('')}</span>`;
function family(p) {
  const [h, s, l] = hsl(p.colors[0].hex);
  if (l > .85) return 'White'; if (l < .13) return 'Black'; if (s < .13) return 'Grey';
  if (h < 16 || h > 330) return 'Red'; if (h < 50) return l > .62 ? 'Beige' : 'Brown'; if (h < 170) return 'Green'; if (h < 260) return 'Blue'; return 'Purple';
}
const pieceCtx = p => ({temp: p.type === 'shorts' ? 24 : p.warmth >= 4 ? 3 : p.slot === 'outer' || p.slot === 'knit' ? 10 : 16});
// Default order: the featured look first, then one of each kind in turn, the way a shop floor is set.
function mix(list) {
  if (view.slot !== 'All') return list;
  const first = (data.front || []).map(id => list.find(p => p.id === id)).filter(Boolean), rows = {};
  list.filter(p => !first.includes(p)).forEach(p => (rows[groupOf(p)] ||= []).push(p));
  const out = [...first]; for (let i = 0; Object.values(rows).some(r => r[i]); i++) Object.values(rows).forEach(r => r[i] && out.push(r[i]));
  return out;
}
const week = () => `<section class="band flat"><div class="head"><h2>Three Ways to Go Out</h2><a class="link" href="#stylist">Ask the stylist</a></div><div class="trio">${['work', 'business', 'dinner'].map((o, i) => { const c = {occasion: o, mood: ['relaxed', 'classic', 'bold'][i], temp: want.temp, seed: 40 + i + new Date().getMonth()}; return cover(compose(pieces, c, [], 1)[0].pieces, OCCASIONS[o].label, c); }).join('')}</div></section>`;
function gridHtml() {
  const q = view.q.trim().toLowerCase();
  let list = pieces.filter(p => (view.slot === 'All' || groupOf(p) === view.slot) && (!view.color || family(p) === view.color) && (!view.season || p.seasons.includes(view.season)) && (!q || [p.name, p.type, p.material, ...p.colors.map(c => c.name)].join(' ').toLowerCase().includes(q)));
  setTimeout(() => { const c = $('#count'); if (c) c.textContent = `${list.length} ${list.length === 1 ? 'piece' : 'pieces'}`; });
  if (view.sort === 'light') list.sort((a, b) => tone(b)[2] - tone(a)[2]);
  else if (view.sort === 'dressy') list.sort((a, b) => b.formality - a.formality);
  else if (view.sort === 'warm') list.sort((a, b) => b.warmth - a.warmth);
  else list = mix(list);
  return list.length ? `<div class="grid">${list.map(card).join('')}</div>` : `<div class="empty"><h3>Nothing matches those filters</h3><button class="link" data-clear>Clear the filters</button></div>`;
}
function answers() {
  const picks = compose(pieces, {...want, seed: want.seed * 97 + new Date().getDate(), recent: owner ? recent() : null}, [], 3);
  return `<div class="head"><div><h2>${esc(OCCASIONS[want.occasion].label)}, ${esc(MOODS[want.mood].label.toLowerCase())}, ${want.temp}°</h2><p class="soft">${esc(MOODS[want.mood].line)}, for ${esc(OCCASIONS[want.occasion].line)}.</p></div><button class="btn line" data-more>Show me three others</button></div>
  <div class="trio">${picks.map(l => cover(l.pieces, '', want)).join('')}</div>`;
}
const rankShoes = (ps, ctx) => { const rest = ps.filter(p => p.slot !== 'shoes'); return pieces.filter(p => p.slot === 'shoes').map(p => [scoreLook([...rest, p], ctx), p]).sort((a, b) => b[0] - a[0]).map(x => x[1]); };
const shoeRows = (shoes, look, swap) => `<ul class="rows">${shoes.map(s => `<li><span class="th">${art(s)}</span><div><h3>${esc(s.name)}</h3><p class="soft">${esc(why(s, look, current?.ctx || {}))}</p></div><span class="do">${swap ? `<button class="link" data-put="${s.id}">Wear these</button>` : `<a class="link" href="#piece-${s.id}">View</a>`}</span></li>`).join('')}</ul>`;

// Only the owner can ask for a picture. The request waits in the database until the picture is made.
const seeMe = ps => {
  if (!owner || !db) return '';
  const list = ids(ps.filter(p => p.slot !== 'extra')), asked = requests.some(r => same(r.pieces || [], list));
  if (plain) return `<div class="see"><a class="btn" target="_blank" rel="noopener" href="https://github.com/${REPO}/issues/new?title=${encodeURIComponent('Picture: ' + list.join(' '))}&body=${encodeURIComponent(ps.map(p => '- ' + p.name).join('\n'))}">See me in this look</a></div>`;
  return `<div class="see">${asked ? '<p>Your picture in this look is requested</p>' : `<button class="btn" data-see="${list.join('-')}">See me in this look</button>`}</div>`;
};
let current = null;
function magazine(ps, ctx, days) {
  ps = SLOTS.map(s => ps.find(p => p.slot === s)).filter(Boolean);
  current = {ps, ctx};
  const d = describe(ps, ctx), say = note?.hash === location.hash && note.text ? note : null;
  const best = d.fit.filter(f => f.pct >= 80), how = new Map(d.how), list = ids(ps);
  const wornToday = wears.find(w => w.date === today()), isWorn = wornToday && same(wornToday.pieces || [], list), kept = isMarked(list);
  const absent = ['outer', 'knit', 'extra'].filter(s => !ps.some(p => p.slot === s) && forSlot(pieces, s).length);
  const LABEL = {outer: 'jacket', knit: 'middle layer', extra: 'accessory'};
  const strip = slot => `<div class="swap"><div class="head"><p>${ps.some(p => p.slot === slot) ? 'Best matches for the rest of the look' : 'Goes with this look'}</p>${ps.some(p => p.slot === slot) && LABEL[slot] ? `<button class="link" data-drop="${slot}">Leave it out</button>` : ''}</div><div class="strip" tabindex="0" aria-label="Alternatives">${swapsFor(pieces, ps, slot, ctx).slice(0, 10).map(p => `<button data-put="${p.id}" data-as="${slot}"><span class="pic">${art(p)}</span><span>${esc(p.name)}<small>${esc(swapNote(ps, slot, p, ctx))}</small></span></button>`).join('')}</div></div>`;
  const shoes = rankShoes(ps, ctx).filter(s => !ps.includes(s)).slice(0, 3);
  const anchor = ps.find(p => p.slot === 'outer') || ps.find(p => p.slot === 'knit') || ps[0];
  const others = compose(pieces, {occasion: d.occ, mood: 'classic', ...ctx, seed: 0, temp: ctx.temp ?? Math.round((d.low + d.high) / 2)}, [anchor], 4).filter(l => !same(ids(l.pieces), list)).slice(0, 3);
  const pal = [...new Map(ps.map(p => [p.colors[0].hex, {...p.colors[0], w: {outer: 5, knit: 4, bottom: 4, base: 2.4, shoes: 1.8, extra: 1.6}[p.slot]}])).values()];
  const eyebrow = days ? `<p class="caps eyebrow">Today's look <span aria-hidden="true">/</span> ${Array.from({length: days}, (_, i) => `<button data-day="${i}" aria-pressed="${i === dayIx}" aria-label="Look ${i + 1}">0${i + 1}</button>`).join('')}</p>` : `<p class="caps eyebrow">${esc(OCCASIONS[d.occ].label)}</p>`;
  return `<article><section class="mag"><div class="room">${onThomas(ps, true) || figure(ps, true) + seeMe(ps)}</div>
    <div class="tx">${eyebrow}<h1>${esc(say?.title || named(ps, d))}</h1><p class="lead">${esc(d.lead)}</p>
    <ul class="set n${ps.length}">${ps.map(p => `<li><a href="#piece-${p.id}" aria-label="${esc(p.name)}">${art(p)}</a><button class="link" data-swap="${p.slot}" aria-expanded="${openSwap === p.slot}" aria-label="Swap ${esc(p.name)}">${openSwap === p.slot ? 'Close' : 'Swap'}</button></li>`).join('')}</ul>
    ${openSwap ? strip(openSwap) : ''}<div class="acts">${owner && db ? `<button class="btn" data-wore ${isWorn ? 'disabled' : ''}>${isWorn ? 'Worn today' : 'Wear today'}</button>` : `<button class="btn" data-mark="${list.join('-')}">${kept ? 'Saved' : 'Save this look'}</button>`}
    <p><a class="ask-l" href="#stylist">Ask the stylist <span aria-hidden="true">→</span></a>${owner && db ? markBtn(list, 'this look') : ''}</p></div></div></section>
  <section class="band duo"><div><h2>Why It Works</h2>${(say?.text || d.own?.text || []).map(x => `<p class="read">${esc(x)}</p>`).join('')}<dl class="how notes">${d.notes.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}${d.watch ? `<div><dt>Watch out</dt><dd>${esc(d.watch)}</dd></div>` : ''}</dl></div>
    <div><h2>How to Wear It</h2><dl class="how">${ps.map(p => `<div><dt>${esc(p.name)}</dt><dd>${esc(say?.how?.[p.id] || how.get(p) || '')}</dd></div>`).join('')}</dl>${absent.length ? `<p class="adds">${absent.map(s => `<button class="link" data-swap="${s}">Add ${s === 'extra' ? 'an' : 'a'} ${LABEL[s]}</button>`).join('')}</p>` : ''}</div></section>
  <div class="pal">${pal.map(c => `<div style="flex:${c.w};background:${esc(c.hex)};color:${hsl(c.hex)[2] > .5 ? '#12331f' : '#fdf6eb'}">${esc(c.name)}</div>`).join('')}</div>
  <section class="band duo"><div><h2>Weather</h2><p class="big">${d.low}° to ${d.high}°</p><p>${d.rain ? 'The jacket handles rain.' : d.suede ? 'Keep it for dry days, because suede marks in the rain.' : 'Best on a dry day. Take an umbrella if it turns.'}</p>${ctx.temp != null && ctx.temp < d.low - 1 ? `<p style="margin-top:10px">It is about ${ctx.temp}° outside, so add a warm coat on top.${pieces.some(p => p.warmth >= 4) ? '' : ' There is no coat in the wardrobe yet.'}</p>` : ''}</div>
    <div><h2>Occasion</h2><ul class="fit">${d.fit.map((f, i) => `<li class="${i < Math.max(1, best.length) ? 'top' : ''}"><span>${f.label}</span><i style="width:${f.pct}%" role="img" aria-label="${f.pct} percent match"></i></li>`).join('')}</ul></div></section>
  ${shoes.length ? `<section class="band flat"><h2>Other Shoes for This Look</h2>${shoeRows(shoes, ps, true)}</section>` : ''}
  ${!days && others.length ? `<section class="band flat"><h2>More With the ${esc(anchor.name)}</h2><div class="trio">${others.map(l => cover(l.pieces, '', ctx)).join('')}</div></section>` : ''}</article>`;
}

// ---------- routing and events ----------
function render(keep) {
  const h = location.hash.slice(1) || 'today', i = h.indexOf('-'), name = i < 0 ? h : h.slice(0, i), arg = i < 0 ? null : h.slice(i + 1);
  const page = Object.hasOwn(pages, name) ? name : 'today';
  if (titles.size > 60) titles.clear();
  main.innerHTML = pages[page](arg);
  document.querySelectorAll('[data-nav]').forEach(a => a.dataset.nav === page ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (!keep) { scrollTo(0, 0); if (lastRoute) main.focus({preventScroll: true}); }
  lastRoute = h;
}
let keepNext = false;
addEventListener('hashchange', () => { if (!keepNext) openSwap = null; render(keepNext); keepNext = false; });
const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600); };
const setLook = ps => { openSwap = null; const h = '#' + lookHash(arrange(ps)); note = {hash: h, ctx: current.ctx}; keepNext = true; if (location.hash === h) { keepNext = false; render(true); } else location.hash = h; };

document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return; const s = b.dataset;
  if (s.slot) { view.slot = s.slot; document.querySelectorAll('[data-slot]').forEach(x => x.setAttribute('aria-pressed', x === b)); $('#grid').innerHTML = gridHtml(); }
  else if ('clear' in s) { Object.assign(view, {slot: 'All', color: '', season: '', q: ''}); render(true); }
  else if (s.want) { want[s.want] = s.want === 'rain' ? !!s.v : s.v; want.seed = 0; document.querySelectorAll(`[data-want="${s.want}"]`).forEach(x => x.setAttribute('aria-pressed', x === b)); $('#answers').innerHTML = answers(); }
  else if ('more' in s) { want.seed++; $('#answers').innerHTML = answers(); }
  else if (s.swap) { openSwap = openSwap === s.swap ? null : s.swap; render(true); $(`[data-swap="${s.swap}"]`)?.focus({preventScroll: true}); }
  else if (s.day) { dayIx = +s.day; openSwap = null; render(true); }
  else if ('filter' in s) { showFilter = !showFilter; b.setAttribute('aria-expanded', showFilter); $('#filters').hidden = !showFilter; }
  else if ('mine' in s) { try { localStorage.setItem('mt-mine', s.mine); } catch {} location.hash = 'today'; location.reload(); }
  else if ('weather' in s) {
    b.textContent = 'Checking the weather…';
    navigator.geolocation.getCurrentPosition(async g => {
      const at = [+g.coords.latitude.toFixed(1), +g.coords.longitude.toFixed(1)];
      try { await setWeather(...at); localStorage.setItem('mt-place', JSON.stringify(at)); render(true); toast(`${want.temp}°${want.rain ? ' and rain' : ', dry'} today`); } catch { b.textContent = 'The weather could not be loaded. Try again'; }
    }, () => { b.textContent = 'Location is blocked. Set the temperature yourself, or try again'; }, {timeout: 15000, maximumAge: 36e5});
  }
  else if (s.see) { const list = s.see.split('-'); await store('requests', list.join('_'), {pieces: list, at: Date.now()}, 'Picture requested'); }
  else if (s.mark) mark(s.mark.split('-'));
  else if (s.put) { const p = byId.get(s.put), slot = s.as || p.slot; setLook([...current.ps.filter(x => x.slot !== slot), slot === 'knit' && p.slot === 'base' ? openShirt(p) : p]); toast(`${p.name} added`); }
  else if (s.drop) setLook(current.ps.filter(x => x.slot !== s.drop));
  else if ('wore' in s) await store('wears', today(), {date: today(), pieces: current.ps.map(p => p.id)}, 'Logged for today');
  else if (s.del) { try { await db.doc(`${s.del}/${s.id}`).delete(); toast('Removed'); } catch { toast('That could not be removed. Try again.'); } }
});
async function mark(list) {
  const on = isMarked(list), id = list.join('_');
  try {
    if (owner && db) on ? await db.doc(`saved/${id}`).delete() : await db.doc(`saved/${id}`).set({pieces: list, at: Date.now()});
    else { saved = on ? saved.filter(s => !same(s.pieces, list)) : [...saved, {pieces: list, id}]; localStorage.setItem('mt-saved', JSON.stringify(saved)); render(true); }
    toast(on ? 'Removed from saved' : 'Saved');
  } catch { toast('That could not be saved. Try again.'); }
}
async function store(col, id, value, done) { try { await db.doc(`${col}/${id}`).set(value); toast(done); } catch { toast('That could not be saved. Try again.'); } }
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'q') { view.q = t.value; $('#grid').innerHTML = gridHtml(); }
  if (t.id === 'temp') { want.temp = +t.value; want.seed = 0; $('#temp-o').textContent = t.value + '°'; clearTimeout(t._t); t._t = setTimeout(() => { if ($('#answers')) $('#answers').innerHTML = answers(); }, 120); }
});
document.addEventListener('change', e => { const k = {'f-color': 'color', 'f-season': 'season', 'f-sort': 'sort'}[e.target.id]; if (k) { view[k] = e.target.value; $('#grid').innerHTML = gridHtml(); } });

// Claude as stylist, for free text. Falls away when the visitor isn't signed in to Claude.
document.addEventListener('submit', async e => {
  if (e.target.id !== 'ask') return; e.preventDefault();
  const q = $('#ask-q').value.trim(), out = $('#ask-s'), btn = $('.btn', e.target); if (!q) return;
  if (!sample) return askHere(q, out);
  btn.disabled = true; out.textContent = 'Looking through the wardrobe…';
  const list = pieces.map(p => [p.id, p.slot, p.name, p.colors.map(c => c.name).join('/'), p.pattern, p.material || '', 'warmth ' + p.warmth, 'dressiness ' + p.formality, 'lightness ' + col(p).L.toFixed(2), isVivid(p) ? 'vivid' : isAccent(p) ? 'colored' : 'neutral', isWarm(p) ? 'warm' : isCool(p) ? 'cool' : '', p.style?.tex || '', p.style?.fit || '', p.style?.logo > 1 ? 'big lettering' : '', p.rain ? 'rainproof' : ''].join(' | ')).join('\n');
  const r = recent(), worn = owner ? Object.entries(r).filter(x => x[1] < 7).map(x => x[0]).join(', ') : '';
  try {
    const a = await sample.json(`You are the personal stylist for this wardrobe. The style is casual, business casual for business, regular fit, easy and tailored, and open to experiments. Put together one outfit from this wardrobe only.\n\nJudge it as a professional: one clear color idea (neutrals plus one color, tones of one family, or two muted opposites), never two vivid pieces; a medium step in lightness between top and trousers, about 0.3; layers that stay distinct from each other; soft or mid tones next to the face; at least two different textures; at most one pattern or big print; shoes that repeat a color from above; balanced shapes, so no chunky runners under slim trousers; one level of dressiness; and avoid colors that almost match. Explain the choice in those terms, naming the pieces.\n\nWardrobe (id | slot | name | colors | pattern | material | warmth 1-5 | dressiness 1-5):\n${list}\n\nTemperature: ${want.temp}°C, ${want.rain ? 'rain' : 'dry'}, unless the request says otherwise.${worn ? `\nWorn in the last week, avoid if possible: ${worn}` : ''}\n\nRequest: ${JSON.stringify(q)}\n\nRules: exactly one base, one bottom, one shoes (or two bases when a shirt is worn open over a tee); at most one each of knit, outer, extra. Plain, specific sentences, no hype. Answer with JSON only: {"pieces":[ids],"title":"at most 6 words","text":["2 to 3 short paragraphs on why it works"],"how":{"id":"one sentence on how to wear it"}}`);
    const ps = arrange((a.pieces || []).map(id => byId.get(id)).filter(Boolean));
    if (!['base', 'bottom', 'shoes'].every(s => ps.some(p => p.slot === s))) throw 0;
    const hash = '#' + lookHash(ps);
    note = {hash, ctx: {temp: want.temp, rain: want.rain}, title: a.title, text: [].concat(a.text || []).slice(0, 4), how: a.how || {}};
    if (location.hash === hash) render(); else location.hash = hash;
  } catch { btn.disabled = false; askHere(q, out); }
});
// Without Claude, the page reads the request itself.
function askHere(q, out) {
  const a = parseAsk(q, pieces, {...want, recent: owner ? recent() : null}), pick = a.understood && compose(a.pool, a.ctx, a.keep, 1)[0];
  if (!pick) { out.textContent = 'Name an occasion, a temperature or a piece, such as “office, 12 degrees, with the pink polo”.'; return; }
  Object.assign(want, {occasion: a.ctx.occasion, mood: a.ctx.mood, temp: a.ctx.temp, rain: a.ctx.rain});
  const hash = '#' + lookHash(pick.pieces); note = {hash, ctx: a.ctx};
  toast(a.heard.charAt(0).toUpperCase() + a.heard.slice(1));
  if (location.hash === hash) render(); else location.hash = hash;
}
async function setWeather(lat, lon) {
  const w = await weatherAt(lat, lon);
  Object.assign(want, w); daily = {...daily, date: daily?.date, ...w};
}

const keepGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
// Wear history, saved looks and picture requests: Claude's database when hosted there, this device otherwise.
function connect(store) {
  db = store; $('#nav-history').hidden = false; if (db) saved = [];
  const busy = () => /^(INPUT|SELECT)$/.test(document.activeElement?.tagName);
  const sync = fn => snap => { fn(snap.docs.map(d => ({...d.data(), id: d.id}))); if (!busy()) render(true); };
  if (db) { db.collection('wears').onSnapshot(sync(x => wears = x), () => {}); db.collection('saved').onSnapshot(sync(x => saved = x), () => {}); db.collection('requests').onSnapshot(sync(x => requests = x), () => {}); }
  else render(true);
}
async function start() {
  data = await (await fetch('data/catalogue.json')).json();
  pieces = data.pieces; byId = new Map(pieces.map(p => [p.id, p]));
  try { const r = await fetch('data/today.json'); if (r.ok) { const t = await r.json(); if (t.date === today()) daily = t; } } catch {}
  if (daily?.temp != null) { want.temp = Math.round(daily.temp); want.rain = !!daily.rain; }
  (data.picks || []).forEach(k => { const l = k.pieces.map(id => byId.get(id)); if (l.every(Boolean)) PICKS.set(keyOf(l), k); });
  (data.looks || []).forEach(k => { const l = k.pieces.map(id => byId.get(id)); if (k.image && l.every(Boolean)) PHOTOS.add(keyOf(l)); });
  try { saved = JSON.parse(localStorage.getItem('mt-saved')) || []; } catch {}
  if (data.sample) $('#foot-note').textContent = 'Drawn sample pieces for now. The real wardrobe replaces them as it is photographed.';
  render();
  if (plain) {
    const place = JSON.parse(keepGet('mt-place') || 'null');
    if (place) setWeather(...place).then(() => { if (!document.activeElement?.matches('input,select')) render(true); }, () => {});
    owner = keepGet('mt-mine') === '1';
    if (owner) connect(deviceStore());
    return;
  }
  claude.use('sample').then(s => { sample = s; if (s && location.hash === '#stylist') render(true); });
  const user = await claude.use('user');
  owner = (await user?.isOwner()) ?? false; if (!owner) return;
  connect(await claude.use('db'));
}
start().catch(() => { main.innerHTML = '<p class="wait">The wardrobe did not load. Reload the page to try again.</p>'; });
}
