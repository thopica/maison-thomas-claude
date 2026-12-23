// The stylist: scores complete outfits from the catalogue. Runs in the page, so it works for visitors without an account.
const OCCASIONS = {
  weekend:  {label: 'Weekend', f: 2.1, line: 'errands, coffee and a long lunch'},
  work:     {label: 'Workday', f: 2.8, line: 'an office with no dress code'},
  business: {label: 'Business casual', f: 3.6, line: 'meetings where a tie would be too much'},
  dinner:   {label: 'Dinner', f: 3.3, line: 'a good table in the evening'},
  travel:   {label: 'Travel', f: 2, line: 'long hours sitting and a decent arrival'},
  active:   {label: 'Active day', f: 1.5, line: 'walking, and staying out until late'}
};
const MOODS = {
  classic: {label: 'Classic', line: 'Clean and familiar'},
  relaxed: {label: 'Relaxed', line: 'Soft layers, easy shoes'},
  prep:    {label: 'Prep', line: 'Oxford, knit, a little color'},
  bold:    {label: 'Experiment', line: 'One thing you would not usually try'}
};
// A shirt over a tee counts as the middle layer, worn open.
const openShirt = p => p._open || (p._open = {...p, slot: 'knit', type: 'overshirt', src: p});
const arrange = ps => { const s = ps.filter(p => p.slot === 'base'); return SLOTS.map(k => k === 'knit' && s.length > 1 ? openShirt(s.find(p => p.type === 'shirt') || s[0]) : k === 'base' && s.length > 1 ? s.find(p => p.type !== 'shirt') || s[1] : ps.find(p => p.slot === k)).filter(Boolean); };
const forSlot = (pieces, slot) => pieces.filter(p => p.slot === slot).concat(slot === 'knit' ? pieces.filter(p => p.type === 'shirt' && p.formality < 4.5).map(openShirt) : []);
const SLOTS = ['outer', 'knit', 'base', 'bottom', 'shoes', 'extra'];
const SLOT_NAMES = {outer: 'Jackets and coats', knit: 'Knitwear', base: 'Shirts and tees', bottom: 'Trousers', shoes: 'Shoes', extra: 'Accessories'};

const hsl = hex => {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const x = Math.max(r, g, b), m = Math.min(r, g, b), l = (x + m) / 2, d = x - m;
  if (!d) return [0, 0, l];
  const h = x === r ? (g - b) / d % 6 : x === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, d / (1 - Math.abs(2 * l - 1)), l];
};
const tone = p => p._t || (p._t = hsl(p.colors[0].hex));

// Perceptual color (OKLCH): L lightness, C strength, h hue. Differences here match what the eye sees.
const lch = hex => {
  const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  const l = Math.cbrt(.4122 * r + .5363 * g + .0514 * b), m = Math.cbrt(.2119 * r + .6807 * g + .1074 * b), s = Math.cbrt(.0883 * r + .2817 * g + .63 * b);
  const A = 1.978 * l - 2.4286 * m + .4506 * s, B = .0259 * l + .7828 * m - .8087 * s;
  return {L: .2105 * l + .7936 * m - .0041 * s, C: Math.hypot(A, B), h: (Math.atan2(B, A) * 180 / Math.PI + 360) % 360, A, B};
};
const col = p => p._c || (p._c = {...lch(p.colors[0].hex), ...(p.style?.light ? {L: p.style.light} : {})});
const delta = (a, b) => Math.hypot(a.L - b.L, a.A - b.A, a.B - b.B);
const isDenim = p => p.style?.tex === 'denim' || p.type === 'jeans' || /denim/i.test(p.material || '');
const isWarm = p => { const c = col(p); return c.C > .02 && c.h > 20 && c.h < 115; };
const isCool = p => { const c = col(p); return c.C > .012 && c.h > 180 && c.h < 290; };
// Neutrals: greys, near-blacks, dark navy, beige, muted olive, very pale blue and every blue or grey denim.
const isNeutral = p => { const c = col(p); return c.C < .03 || (isDenim(p) && c.C < .07) || (c.L < .36 && c.C < .05) || (c.L > .8 && c.C < .04) || (c.C < .045 && c.h > 50 && c.h < 110); };
const isAccent = p => !isNeutral(p);
const isVivid = p => col(p).C > .12;
const gapOf = (a, b) => { const d = Math.abs(a - b); return Math.min(d, 360 - d); };
const hueGap = (a, b) => gapOf(col(a).h, col(b).h);
const isPattern = p => p.pattern === 'stripe' || p.pattern === 'check' || (p.pattern === 'graphic' && p.type !== 'tee');
const rand = seed => { let s = seed | 0; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
const need = temp => Math.max(1, Math.min(11.5, (24 - temp) / 2.2));
const warmthOf = ps => ps.filter(p => ['base', 'knit', 'outer'].includes(p.slot)).reduce((n, p) => n + p.warmth, 0) + (ps.some(p => p.type === 'scarf') ? 1 : 0);
const avgFormal = ps => { const w = ps.filter(p => p.slot !== 'extra'); return w.reduce((n, p) => n + p.formality, 0) / w.length; };

// Color families, from the color's name first and its measurement otherwise.
const fam = p => p._f || (p._f = (() => {
  const n = p.colors[0].name.toLowerCase(), c = col(p);
  if (isDenim(p) && /indigo/.test(n)) return 'navy';
  if (/navy/.test(n)) return 'navy';
  if (/olive|khaki green/.test(n)) return 'olive';
  if (/camel|khaki|beige|tan|stone(?! grey)|brown|tobacco/.test(n)) return 'khaki';
  if (/white|cream|ecru|sand|ivory/.test(n)) return 'light';
  if (/black/.test(n)) return 'black';
  if (/gr[ea]y|charcoal/.test(n)) return 'grey';
  if (/pink/.test(n)) return 'pink';
  if (c.C < .02) return c.L > .85 ? 'light' : c.L < .33 ? 'black' : 'grey';
  if (c.h > 130 && c.h < 215) return c.C > .12 ? 'bright' : 'green';
  if (c.h >= 215 && c.h < 290) return c.C > .12 ? 'bright' : c.L > .68 ? 'pale blue' : c.L < .38 ? 'navy' : 'blue';
  return c.C > .12 ? 'bright' : c.L > .85 ? 'light' : 'warm';
})());
// What published menswear guides pair with each trouser color. 5 is a classic, below zero is advised against.
// Sources are listed in stylist/SOURCES.md.
const PAIRS = {
  khaki: {'pale blue': 5, navy: 5, green: 4, light: 3, grey: 3, blue: 3, black: 2, pink: 2, olive: 1, warm: 2, khaki: -3, bright: -1},
  olive: {light: 5, navy: 3, black: 3, grey: 3, 'pale blue': 3, khaki: 3, blue: 2, warm: 1, pink: 0, green: -8, olive: -8, bright: -7},
  navy: {light: 5, 'pale blue': 4, grey: 4, olive: 4, khaki: 4, green: 3, pink: 3, black: 2, warm: 2, navy: 0, blue: -1, bright: -1},
  grey: {navy: 4, black: 4, blue: 3, pink: 3, light: 2, 'pale blue': 2, green: 2, olive: 2, warm: 2, khaki: 1, grey: -2, bright: 0}
};
const CLASSIC = {
  khaki: {'pale blue': 'Light blue with khaki is one of the oldest pairings in menswear.', navy: 'Navy over khaki is a classic, and it looks a little smarter than most casual pairs.', green: 'Green and khaki are both earth tones, so they sit together naturally.'},
  olive: {light: 'White or cream is the cleanest partner for olive.', navy: 'Navy is dark and quiet enough to let olive show.', black: 'Black keeps olive sharp.'},
  navy: {light: 'A light top over dark denim is a dependable contrast.', grey: 'Grey over dark denim is calm and hard to get wrong.', olive: 'Olive is the usual partner for dark denim.', 'pale blue': 'A pale blue is far enough from the dark denim to look chosen.'},
  grey: {navy: 'Navy over grey is a classic pair.', black: 'Black gives pale grey a clear edge.'}
};
const TINTED = ['green', 'olive', 'blue', 'pale blue', 'pink', 'bright', 'warm'];

// A medium step from top to trousers is easiest to wear: a clear break, no extremes.
const BEST_STEP = .3;

// Judges a complete look the way a stylist would. Each point is [topic, score, what to say about it].
function judge(ps, ctx = {}) {
  const at = s => ps.find(p => p.slot === s), base = at('base'), mid = at('knit'), outer = at('outer'), bottom = at('bottom'), shoes = at('shoes'), extra = at('extra');
  const out = [], add = (topic, n, say) => out.push([topic, n, say]);
  const layer = outer || mid, top = layer || base, tops = [outer, mid, base].filter(Boolean), nm = colorOf, m = ctx.mood;

  // Color story
  const classic = bottom && base && (PAIRS[fam(bottom)]?.[fam(base)] ?? 0) >= 4;
  const strong = ps.filter(p => p.slot !== 'extra' && isAccent(p)), vivid = strong.filter(isVivid);
  const lights = [...tops, bottom, shoes].filter(Boolean).map(p => col(p).L), range = Math.max(...lights) - Math.min(...lights);
  if (vivid.length > 1) add('color', -14, `The ${nm(vivid[0])} and the ${nm(vivid[1])} compete for attention.`);
  else if (!strong.length) add('color', range > .35 ? 7 : range > .2 ? 4 : classic ? 0 : -5, range > .35 ? 'All neutrals, spread from light to dark, so it looks calm but never flat.' : range > .2 ? 'All neutrals in a narrow range, quiet and tonal.' : 'Everything sits at the same depth, so the look goes flat.');
  else if (strong.length === 1) {
    const p = strong[0];
    add('color', isVivid(p) ? 4 : 7, `The ${nm(p)} is the one color. Everything around it is neutral, so it can lead.`);
  } else if (strong.length === 2) {
    const [a, b] = strong, g = hueGap(a, b), dl = Math.abs(col(a).L - col(b).L);
    if (g < 35) add('color', dl > .15 ? 5 : -7, dl > .15 ? `${cap(nm(a))} and ${nm(b)} are the same family at different depths, which looks deliberate.` : `The ${nm(a)} and the ${nm(b)} are close but not the same, which can look like a mistake.`);
    else if (g > 130) add('color', vivid.length ? -4 : 1, vivid.length ? '' : `${cap(nm(a))} and ${nm(b)} are opposites, softened because both are muted.`);
    else add('color', g < 70 ? 0 : -6, `${cap(nm(a))} next to ${nm(b)} needs confidence.`);
  } else add('color', strong.every(p => hueGap(p, strong[0]) < 40) ? 1 : -12, 'There are several colors here, so keep the rest very plain.');

  // Known pairings with the trousers. What is worn open in front counts half, and so does what shows inside it.
  if (bottom && base) {
    const row = PAIRS[fam(bottom)] || {}, n = p => row[fam(p)] ?? 0, best = [base, layer].filter(Boolean).sort((a, b) => n(b) - n(a))[0];
    const score = layer ? (n(base) + n(layer)) / 2 : n(base), low = [base, layer].filter(Boolean).find(p => n(p) <= -5);
    add('pair', score, low ? `${cap(nm(low))} with ${nm(bottom)} trousers is a pair most guides advise against.` : score >= 3 ? CLASSIC[fam(bottom)]?.[fam(best)] || '' : '');
  }
  if (base && fam(bottom || base) === 'navy' && isDenim(bottom) && ['blue', 'navy'].includes(fam(base)) && !(col(base).L < .36) && Math.abs(col(base).L - col(bottom).L) < .2) add('contrast', -6, `The ${nm(base)} is too close to the denim. Go clearly lighter or darker.`);
  // One tinted family in two layers needs a clear step in depth, or it looks like a near miss.
  if (layer && base && fam(layer) === fam(base) && TINTED.includes(fam(base)) && !(strong.length === 2 && strong.includes(layer) && strong.includes(base)) && Math.abs(col(layer).L - col(base).L) < .15) add('color', -7, `The ${nm(layer)} and the ${nm(base)} are close but not the same, which can look like a mistake.`);
  // One statement at a time: a vivid color, big lettering or a busy print.
  const loudOnes = ps.filter(p => p.slot !== 'extra' && (isVivid(p) || (p.style?.logo || 0) > 1 || (p.pattern === 'graphic' && p.type !== 'tee')));
  if (loudOnes.length > 1) add('color', -9, 'There are two statement pieces here, and one is enough.');
  // Outfits rate best when their colors match moderately: something repeats, but not everything.
  {
    const w = ps.filter(p => p.slot !== 'extra'), kin = (a, b) => fam(a) === fam(b) || delta(col(a), col(b)) < .07 || (col(a).C > .03 && col(b).C > .03 && hueGap(a, b) < 35 && Math.abs(col(a).L - col(b).L) < .4);
    let n = 0, all = 0; w.forEach((a, i) => w.slice(i + 1).forEach(b => { all++; if (kin(a, b)) n++; }));
    const share = n / all; if (all > 2) add('match', share > .6 ? -5 : share > 0 ? 3 : 0, share > .6 ? 'Nearly every piece matches, which looks too planned.' : '');
  }

  // Contrast between top and bottom, and between layers
  if (bottom && top) {
    // With an open layer, the piece inside it can carry the contrast.
    const step = p => Math.abs(col(p).L - col(bottom).L), main = layer && base && step(base) > step(layer) ? base : top;
    const dl = step(main), twin = p => !isPattern(p) && delta(col(p), col(bottom)) < .09 && ((col(p).C < .018 && col(bottom).C < .018) || (hueGap(p, bottom) < 60 && Math.abs(col(p).C - col(bottom).C) < .015)), dark = col(main).L < col(bottom).L;
    const near = tops.find(twin), tonal = near && col(near).L < .42 && col(bottom).L < .42 && (near.style?.tex !== bottom.style?.tex);
    if (tonal) add('contrast', -2, 'Dark on dark can work because the fabrics differ. Keep the shoes light.');
    else if (near) add('contrast', twin(top) ? -13 : -5, 'Top and bottom almost match, which looks like a suit that lost its other half.');
    else add('contrast', Math.max(classic ? 3 : -5, 7 - Math.abs(dl - BEST_STEP) * 18), dl > .18 ? `${dark ? 'Dark over light' : 'Light over dark'}: a clear break at the waist${dl < .45 ? ', without being harsh' : ''}.` : 'Top and bottom are close in depth, so color and texture separate them.');
  }
  for (const [a, b] of [[outer, mid], [layer, base]]) if (a && b && a !== b) {
    const d = delta(col(a), col(b)), dl = Math.abs(col(a).L - col(b).L);
    if (isPattern(a) !== isPattern(b)) add('layers', 4, `The ${isPattern(b) ? b.pattern === 'graphic' ? 'print' : b.pattern : typeOf(b)} shows inside the plain ${typeOf(a)}, so each layer reads on its own.`);
    else add('layers', d < .09 ? -12 : dl > .15 ? 5 : d > .12 ? 1 : -2, d < .09 ? `The ${typeOf(a)} and the ${typeOf(b)} blur together.` : dl > .15 ? `The ${nm(b)} shows clearly inside the ${nm(a)} ${typeOf(a)}, so you can see each layer.` : '');
  }

  // Next to the face
  if (base) {
    const c = col(base), acid = c.C > .14 && c.h > 120 && c.h < 200, hot = isVivid(base) && !acid;
    add('face', acid ? -6 : hot ? (c.h > 250 && c.h < 280 ? 1 : -3) : c.L < .3 ? (layer && col(layer).L < .5 ? -2 : 0) : 3, acid || hot ? `The ${nm(base)} is strong next to the face. An open layer in grey or black calms it.` : c.L < .3 ? '' : `The ${nm(base)} is soft next to the face, so people see you before the clothes.`);
  }

  // Shoes: echo, temperature, weight
  if (shoes) {
    const parts = shoes.colors.map(c => lch(c.hex)), all = tops.concat(extra || []).flatMap(p => p.colors.map((c, i) => ({p, i, c: lch(c.hex), n: c.name.toLowerCase()})));
    const hit = all.map(x => [Math.min(...parts.map(q => x.c.C > .03 && (q.C < .02 || gapOf(q.h, x.c.h) > 40) ? 1 : delta(q, x.c))), x]).sort((a, b) => a[0] - b[0])[0];
    if (hit && hit[0] < .09) add('shoes', 3, `The ${typeOf(shoes)} pick up the ${hit[1].n} of the ${typeOf(hit[1].p)}, which ties top and bottom together.`);
    else if (isWarm(shoes) && isWarm(bottom)) add('shoes', 3, 'Warm shoes under warm trousers keep the lower half in one family.');
    else if (col(shoes).L > .85 && col(bottom).L < .6) add('shoes', 3, 'Light shoes under dark trousers keep it relaxed.');
    else add('shoes', 0, '');
    const step = Math.abs(col(shoes).L - col(bottom).L); if (step < .07) add('shoes', -3, '');
    if (bottom && shoes.style?.fit === 'chunky') add('shape', bottom.style?.fit === 'slim' && !tops.some(p => p.style?.logo > 1) ? -3 : 1, bottom.style?.fit === 'slim' ? '' : 'A straight leg has the width to carry a chunky shoe.');
    if (bottom?.style?.crop && shoes.style?.fit === 'low') add('shape', 2, 'The cropped hem stops right above the low sneaker, which makes the leg look longer.');
  }

  // Shape
  if (mid?.type === 'overshirt') add('shape', base?.type === 'tee' ? 3 : -30, 'The open shirt draws two vertical lines down the front, which lengthens the body.');
  else if (outer && base) add('shape', 1, `Worn open, the ${typeOf(outer)} frames the ${typeOf(base)} and lengthens the body.`);
  if (outer?.type === 'overshirt' && mid?.type === 'overshirt') add('shape', -26, 'Two shirts over each other add bulk.');
  if (outer?.type === 'overshirt' && base?.type === 'shirt') add('shape', -1, '');
  // The usual advice for an open overshirt is a plain light, grey or navy piece inside.
  if (layer?.type === 'overshirt' && base?.type === 'tee' && !base.style?.logo) add('layers', 1, '');
  if (layer && base && ['light', 'grey', 'navy'].includes(fam(base)) && fam(base) !== fam(layer)) add('layers', 2, '');

  // Texture
  const tex = [...new Set([...tops, bottom, shoes].filter(Boolean).map(p => p.style?.tex || p.material || p.type))];
  const rich = tops.concat(bottom || []).filter(p => /denim|knit|brushed|oxford|pique|wool|suede/.test(p.style?.tex || p.material || ''));
  add('texture', tex.length >= 4 ? 4 : tex.length === 3 ? 2 : -2, rich.length > 1 ? `${cap(texName(rich[0]))} against ${texName(rich.find(p => texName(p) !== texName(rich[0])) || shoes)}: the surfaces differ, so plain colors stay interesting.` : '');
  const den = [...tops, bottom].filter(p => p && isDenim(p));
  if (den.length > 1) { const d = delta(col(den[0]), col(den[1])); add('texture', den.length > 2 ? -16 : d < .2 ? -12 : 1, d < .2 ? 'Two denims this close in color fight each other.' : 'Two denims work here because the washes are at least two shades apart.'); }
  if (shoes?.style?.tex === 'mesh') { const f = Math.max(...tops.concat(bottom || []).map(p => p.formality)); if (f >= 4 || (ctx.occasion && OCCASIONS[ctx.occasion].f > 2.6)) add('texture', -7, 'Mesh runners pull smart pieces down.'); }

  // Pattern and logos
  const pat = ps.filter(isPattern), loud = ps.reduce((n, p) => Math.max(n, p.style?.logo || 0), 0), logos = tops.filter(p => p.style?.logo).length;
  if (pat.length > 1) add('pattern', -20, 'Two patterns are one too many.');
  else if (pat.length) {
    const p = pat[0], busy = p.pattern === 'graphic';
    if (busy && mid === openOf(p)) add('pattern', loud > 1 ? -26 : -7, 'A busy print works better buttoned than open over another top.');
    else add('pattern', busy && strong.length ? -4 : 4, `The ${busy ? 'print' : p.pattern} is the only pattern, and everything around it is plain.`);
  }
  if (loud > 1) add('pattern', ctx.occasion && OCCASIONS[ctx.occasion].f > 2.6 ? -7 * loud : loud > 2 ? -1 : 0, 'The lettering is the statement, so nothing else should be.');
  if (logos > 2 || (logos > 1 && loud > 1)) add('pattern', -5, '');

  // Dress code
  const fs = ps.filter(p => p.slot !== 'extra').map(p => p.formality), f = avgFormal(ps), spread = Math.max(...fs) - Math.min(...fs);
  if (ctx.occasion) add('dress', -Math.abs(f - OCCASIONS[ctx.occasion].f) * 9, '');
  add('dress', -Math.max(0, spread - 1.5) * 6 + (ctx.occasion === 'business' && base && base.type === 'tee' ? -12 : 0), '');
  if (outer?.type === 'blazer' && mid?.type === 'hoodie') add('dress', -5, '');
  if (mid?.type === 'hoodie' && base?.type !== 'tee') add('shape', -9, '');
  if (bottom?.type === 'shorts' && ['boot', 'loafer'].includes(shoes?.type)) add('dress', shoes.type === 'boot' ? -12 : -3, '');
  if (extra?.type === 'cap' && f > 2.8) add('dress', -9, '');

  // Weather and season
  if (ctx.temp != null) {
    add('weather', -Math.abs(warmthOf(ps) - Math.min(need(ctx.temp), ctx.cap || 99)) * 3.2, '');
    const now = ctx.temp > 21 ? ['summer'] : ctx.temp > 9 ? ['spring', 'autumn'] : ['winter', 'autumn'], off = ps.filter(p => p.seasons && !p.seasons.some(s => now.includes(s)));
    if (off.length) add('weather', -4 * off.length, `The ${typeOf(off[0])} belongs to another season.`);
    if (outer && ctx.temp > 21) add('weather', -14, 'It is too warm for a second layer.');
    if (bottom?.type === 'shorts') add('weather', -Math.max(0, 21 - ctx.temp) * 2, '');
    if (ctx.temp > 23 && isDenim(bottom || {}) && bottom.warmth > 2) add('weather', -5, '');
    if (extra?.type === 'scarf' && ctx.temp > 10) add('weather', -14, '');
    if (shoes?.type === 'boot' && ctx.temp > 18) add('weather', -8, '');
  }
  if (ctx.rain) { if (outer?.rain) add('weather', 8, ''); ps.forEach(p => { if (/suede|mesh/i.test((p.material || '') + (p.style?.tex || '')) && !p.rain) add('weather', -7, ''); if (p.slot === 'shoes' && p.rain) add('weather', 4, ''); }); }

  // The style that was asked for
  if (m === 'classic') add('style', (!pat.length ? 2 : 0) + (strong.length < 2 && !vivid.length ? 3 : -4) + (base?.type === 'shirt' || ['coat', 'blazer'].includes(outer?.type) ? 2 : 0) + (loud > 1 ? -4 : 0), '');
  if (m === 'relaxed') add('style', (base?.type === 'tee' ? 4 : 0) + (mid ? 2 : 0) + (isDenim(bottom || {}) ? 2 : 0), '');
  if (m === 'prep') add('style', (base?.type === 'shirt' || base?.type === 'polo' ? 5 : -3) + (strong.length === 1 ? 2 : 0) + (bottom?.type === 'chinos' ? 2 : 0), '');
  if (m === 'bold') add('style', (vivid.length === 1 ? 9 : 0) + (pat.length === 1 ? 5 : 0) + (strong.length ? 2 : -4), '');
  if (ctx.recent) add('worn', -ps.reduce((n, p) => { const d = ctx.recent[p.id]; return n + (d != null && d < 7 ? (7 - d) * (p.slot === 'bottom' || p.slot === 'shoes' ? .3 : 1) : 0); }, 0), '');
  if (PICKS.has(keyOf(ps))) add('pick', 4, '');
  if (PHOTOS.has(keyOf(ps))) add('photo', 8, '');
  return out;
}
const scoreLook = (ps, ctx) => judge(ps, ctx).reduce((n, x) => n + x[1], 0);
const PICKS = new Map(); // looks styled by hand, by their pieces
const PHOTOS = new Set(); // looks that have a picture of thomas wearing them
const keyOf = ps => ps.filter(p => p.slot !== 'extra').map(p => p.id).sort().join();
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const openOf = p => p.type === 'overshirt' && p.slot === 'knit' ? p : null;
const typeOf = p => ({crewneck: 'knit', quarterzip: 'knit', chinos: 'chinos', trousers: 'trousers', jeans: 'jeans', runner: 'runners', sneaker: 'sneakers', loafer: 'loafers', boot: 'boots'}[p.type] || (p.type === 'overshirt' && p.slot === 'knit' ? 'shirt' : p.type));
const texName = p => ({denim: 'denim', knit: 'knit', brushed: 'brushed flannel', oxford: 'oxford cotton', pique: 'piqué', twill: 'cotton twill', leather: 'leather', suede: 'suede', mesh: 'mesh', jersey: 'jersey', smooth: 'smooth cotton'}[p.style?.tex] || (p.material || p.type).toLowerCase());
const topics = (ps, ctx) => { const t = {}; judge(ps, ctx).forEach(([k, n]) => t[k] = (t[k] || 0) + n); return t; };
// In a few words, what a swap improves over the piece it replaces.
const BETTER = {color: 'Better color story', pair: 'A better match for the trousers', match: 'Better balanced colors', contrast: 'Better contrast', layers: 'Clearer layers', face: 'Kinder near the face', shoes: 'Ties in better with the shoes', shape: 'Better shape', texture: 'More texture', pattern: 'Calmer', dress: 'Fits the occasion better', weather: 'Better for the weather'};
function swapNote(look, slot, p, ctx) {
  const now = look.find(q => q.slot === slot), next = arrange([...look.filter(q => q !== now), p]), a = topics(look, ctx), b = topics(next, ctx);
  const d = Object.keys(BETTER).map(k => [(b[k] || 0) - (a[k] || 0), k]).sort((x, y) => y[0] - x[0]);
  const total = d.reduce((n, x) => n + x[0], 0);
  if (!now) return total > 0 ? 'Adds to the look' : 'Possible';
  if (d[0][0] >= 2) return BETTER[d[0][1]];
  return total > -6 ? 'Works just as well' : 'A bolder choice';
}

// Best outfits for a context. `keep` pins pieces; the rest is searched slot by slot from a shortlist.
function compose(pieces, ctx, keep = [], count = 3) {
  // Without coats or knits, cold days get the best two layers and a note about a coat, not three shirts.
  const most = s => Math.max(0, ...pieces.filter(p => p.slot === s).map(p => p.warmth));
  if (most('outer') < 4 && !most('knit')) ctx = {...ctx, cap: most('outer') + most('base')};
  const r = rand(ctx.seed || 1), jit = new Map(pieces.map(p => [p.id, r() * (ctx.seed ? 9 : 0)]));
  const target = ctx.occasion ? OCCASIONS[ctx.occasion].f : 2.7, w = Math.min(need(ctx.temp ?? 14), ctx.cap || 99);
  const list = (slot, size, optional) => {
    const k = keep.find(p => p.slot === slot); if (k) return [k];
    const all = forSlot(pieces, slot).map(p => {
      let s = -Math.abs(p.formality - target) * 2 + (jit.get(p.id) || 0);
      if (slot === 'outer' || slot === 'knit') s -= Math.abs(p.warmth - Math.min(5, w / 2.2));
      if (ctx.rain && p.rain) s += 4;
      if (ctx.recent && ctx.recent[p.id] < 7) s -= 2;
      return [s, p];
    }).sort((a, b) => b[0] - a[0]).slice(0, size).map(x => x[1]);
    return optional ? [null, ...all] : all.length ? all : [null];
  };
  const L = {base: list('base', 14), knit: list('knit', 7, true), outer: list('outer', 7, true), bottom: list('bottom', 8), shoes: list('shoes', 7)};
  const out = [];
  for (const b of L.base) for (const k of L.knit) for (const o of L.outer) {
    const ww = [b, k, o].reduce((n, p) => n + (p ? p.warmth : 0), 0);
    if (!keep.length && Math.abs(ww - w) > 4) continue;
    for (const t of L.bottom) for (const s of L.shoes) {
      const ps = [o, k, b, t, s].filter(Boolean);
      out.push([scoreLook(ps, ctx) + ps.reduce((n, p) => n + (jit.get(p.id) || 0), 0), ps]);
    }
  }
  out.sort((a, b) => b[0] - a[0]);
  const picks = [];
  for (const [n, ps] of out) {
    if (picks.length >= count) break;
    if (picks.every(q => q.pieces.find(p => p.slot === 'shoes') !== ps.find(p => p.slot === 'shoes') || keep.some(p => p.slot === 'shoes')) &&
      picks.every(q => q.pieces.find(p => p.slot === 'base') !== ps.find(p => p.slot === 'base') || keep.some(p => p.slot === 'base')) && picks.every(q => ps.filter(p => !keep.includes(p) && !q.pieces.includes(p)).length >= Math.min(2, 5 - keep.length))) picks.push({score: n, pieces: ps});
  }
  const extras = pieces.filter(p => p.slot === 'extra');
  picks.forEach(q => {
    const pinned = keep.find(p => p.slot === 'extra');
    const best = pinned || extras.map(e => [scoreLook([...q.pieces, e], ctx) - scoreLook(q.pieces, ctx), e]).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0])[0]?.[1];
    if (best) q.pieces.push(best);
  });
  return picks;
}

const swapsFor = (pieces, look, slot, ctx) => {
  const rest = look.filter(p => p.slot !== slot), now = look.find(p => p.slot === slot);
  return forSlot(pieces, slot).filter(p => p !== now).map(p => ({p, n: scoreLook([...rest, p], ctx)})).sort((a, b) => b.n - a.n).map(x => x.p);
};

const lower = p => { const n = p.name.split(',')[0]; return n.charAt(0).toLowerCase() + n.slice(1); };
const colorOf = p => p.colors[0].name.toLowerCase();
const plural = p => p.slot === 'bottom' || (p.slot === 'shoes');
function why(shoe, look, ctx = {}) {
  const ps = [...look.filter(p => p.slot !== 'shoes'), shoe], lines = judge(ps, ctx).filter(x => x[2] && x[1] > 0 && ['shoes', 'shape'].includes(x[0]) && /shoe|sneaker|runner|loafer|boot/.test(x[2])).sort((a, b) => b[1] - a[1]);
  if (lines.length) return lines[0][2];
  if (shoe.formality >= 3.5) return 'The dressiest option, and it takes the whole look up a step.';
  if (shoe.formality < 2) return 'The sportiest option. Keep it for casual days.';
  return 'A quiet choice that lets the clothes lead.';
}

function describe(look, ctx) {
  const at = s => look.find(p => p.slot === s), outer = at('outer'), knit = at('knit'), base = at('base'), bottom = at('bottom'), shoes = at('shoes'), extra = at('extra');
  const knitOrBase = knit || base;
  const f = avgFormal(look), fit = Object.entries(OCCASIONS).map(([k, o]) => ({k, label: o.label, pct: Math.max(8, Math.round(100 - Math.abs(f - o.f) * 48))})).sort((a, b) => b.pct - a.pct);
  const occ = ctx.occasion || PICKS.get(keyOf(look))?.occasion || fit[0].k, mid = 24 - warmthOf(look) * 2.2;
  const said = judge(look, {...ctx, occasion: occ}), best = k => said.filter(x => x[2] && k.includes(x[0]) && x[1] > 0).sort((a, b) => b[1] - a[1])[0]?.[2];
  const notes = [['Color', best(['color', 'pair'])], ['Contrast', best(['contrast', 'layers'])], ['Texture', best(['texture', 'pattern'])], ['Shape', best(['shape'])], ['Shoes', best(['shoes'])], ['Near the face', best(['face'])]].filter(x => x[1]);
  const watch = said.filter(x => x[2] && x[1] <= -4).sort((a, b) => a[1] - b[1])[0]?.[2];
  const how = [];
  if (base?.type === 'shirt') how.push([base, knit ? 'Keep the collar inside the knit and let a finger of cuff show at the wrist.' : f > 3 ? 'Tuck it in, then pull it up slightly so it is not tight. One button open.' : 'Leave it untucked if the hem stops mid-fly. Roll the sleeves twice.']);
  if (base?.type === 'tee') how.push([base, knit?.type === 'overshirt' ? 'Leave it untucked, just shorter than the shirt.' : knit ? 'Let just the edge of the neckline show.' : outer?.type === 'blazer' ? 'Tuck it in fully. With a blazer, a loose hem looks unfinished.' : 'Tuck only the front, or leave it out if it ends at the hip.']);
  if (base?.type === 'polo') how.push([base, 'One button open. Tuck it in when you wear tailored trousers.']);
  if (knit) how.push([knit, knit.type === 'overshirt' ? 'Wear the shirt open. Roll the sleeves twice.' : knit.type === 'hoodie' ? 'Let the hood sit outside the collar of the coat.' : knit.type === 'quarterzip' ? 'Zip a third of the way down.' : 'The hem should rest at the belt. Push the sleeves up when you go indoors.']);
  if (outer) how.push([outer, outer.type === 'blazer' ? 'Open while you sit, top button closed while you stand.' : outer.type === 'coat' ? 'Wear it open so the layers underneath stay visible.' : `Wear the ${typeOf(outer)} open, or close it halfway when the wind picks up.`]);
  if (bottom) how.push([bottom, bottom.type === 'jeans' ? 'Let the hem end right at the top of the shoes.' : bottom.type === 'shorts' ? 'They should end just above the knee.' : `Let the trousers just meet the ${shoes?.type || 'shoe'}${/s$/.test(shoes?.type || '') ? '' : 's'}.`]);
  if (shoes) how.push([shoes, shoes.type === 'loafer' ? (mid > 15 ? 'No-show socks.' : 'Fine ribbed socks in the color of the trousers.') : shoes.type === 'boot' ? 'Plain wool socks. Trousers over the shaft.' : 'Plain white or grey socks. Laces loose, but tied.']);
  if (extra) how.push([extra, extra.type === 'scarf' ? 'Loop it once and tuck the ends inside the coat.' : 'Keep the brim only slightly curved.']);
  const names = {weekend: ['Off Duty', 'Slow Saturday', 'Corner Table', 'Sunday Paper', 'Late Breakfast', 'No Plans', 'The Market', 'Long Lunch'], work: ['Desk Day', 'Open Collar', 'The Commute', 'Good Morning', 'Second Coffee', 'Midweek', 'Clear Desk', 'Corner Office'], business: ['No Tie', 'First Meeting', 'The Handshake', 'Soft Tailoring', 'Good Company', 'The Presentation', 'Client Lunch'], dinner: ['After Eight', 'Table for Two', 'Last Order', 'Low Light', 'Second Bottle', 'The Reservation', 'Candlelight', 'House Red'], travel: ['Window Seat', 'Carry-On', 'Departures', 'The Long Way', 'Gate Change', 'City Break'], active: ['Fresh Air', 'The Long Walk', 'Out Early', 'Side Streets']}[occ];
  const pick = [...look.map(p => p.id).join('')].reduce((n, c) => n * 31 + c.charCodeAt(0) >>> 0, 7) % names.length;
  const topHow = how.find(([p]) => p === (knit?.type === 'overshirt' ? knit : outer || knit || base)), botHow = how.find(([p]) => p === bottom);
  const lead2 = [topHow, botHow].filter(Boolean).map(x => x[1]).join(' ');
  const own = PICKS.get(keyOf(look));
  return {own, title: own?.title || names[pick], names: [...names.slice(pick), ...names.slice(0, pick)], lead: lead2, notes, watch, how, fit, occ, low: Math.round(mid - 4), high: Math.round(mid + 5), rain: !look.some(p => /suede/i.test(p.material || '')) && !!(outer?.rain), suede: look.some(p => /suede/i.test(p.material || ''))};
}

const CORE = [
  ['Rain-ready jacket', {slot: 'outer', type: 'jacket', warmth: 3, formality: 2.6, rain: true, hex: '#3a3f3c', color: 'dark green'}, p => p.slot === 'outer' && p.rain],
  ['Navy blazer', {slot: 'outer', type: 'blazer', warmth: 2.4, formality: 4, hex: '#28324a', color: 'navy'}, p => p.type === 'blazer'],
  ['Wool overcoat', {slot: 'outer', type: 'coat', warmth: 5, formality: 3.8, hex: '#4a4b4f', color: 'charcoal'}, p => p.type === 'coat'],
  ['White dress sneakers', {slot: 'shoes', type: 'sneaker', warmth: 1, formality: 2.7, hex: '#f4f3ef', color: 'white'}, p => p.slot === 'shoes' && tone(p)[2] > .85],
  ['Leather loafers', {slot: 'shoes', type: 'loafer', warmth: 1, formality: 3.8, hex: '#5d3522', color: 'brown'}, p => ['loafer', 'dress shoe'].includes(p.type)],
  ['Black leather boots', {slot: 'shoes', type: 'boot', warmth: 2, formality: 3.4, hex: '#242322', color: 'black', rain: true}, p => p.type === 'boot' && !/suede/i.test(p.material || '')],
  ['White shirt', {slot: 'base', type: 'shirt', warmth: 1.2, formality: 3.9, hex: '#f6f6f4', color: 'white'}, p => p.type === 'shirt' && tone(p)[2] > .88],
  ['Blue oxford shirt', {slot: 'base', type: 'shirt', warmth: 1.5, formality: 3.4, hex: '#a9c1dc', color: 'light blue'}, p => p.type === 'shirt' && tone(p)[0] > 190 && tone(p)[0] < 240 && tone(p)[2] > .65],
  ['Plain white tee', {slot: 'base', type: 'tee', warmth: 1, formality: 2, hex: '#f3f2ee', color: 'white'}, p => p.type === 'tee' && tone(p)[2] > .88 && p.pattern === 'solid'],
  ['Grey trousers', {slot: 'bottom', type: 'trousers', warmth: 2.2, formality: 3.9, hex: '#77797d', color: 'grey'}, p => p.slot === 'bottom' && tone(p)[1] < .12 && tone(p)[2] > .25],
  ['Dark jeans', {slot: 'bottom', type: 'jeans', warmth: 2, formality: 2.4, hex: '#2b3550', color: 'indigo'}, p => p.type === 'jeans' && tone(p)[2] < .35],
  ['Stone chinos', {slot: 'bottom', type: 'chinos', warmth: 1.6, formality: 3, hex: '#cbbd9f', color: 'stone'}, p => p.slot === 'bottom' && tone(p)[2] > .6],
  ['Off-white trousers', {slot: 'bottom', type: 'trousers', warmth: 2, formality: 3.4, hex: '#ebe5d6', color: 'off-white'}, p => p.slot === 'bottom' && tone(p)[2] > .82],
  ['Grey crewneck knit', {slot: 'knit', type: 'crewneck', warmth: 3, formality: 3, hex: '#a3a4a6', color: 'grey'}, p => p.slot === 'knit' && tone(p)[1] < .12],
  ['Fine roll neck', {slot: 'knit', type: 'rollneck', warmth: 2.5, formality: 3.8, hex: '#3b3532', color: 'dark brown'}, p => /roll|turtle/.test(p.type)]
];
// How many good outfits a missing basic would add, counted against the pieces that are there.
function gaps(pieces) {
  return CORE.filter(([, , has]) => !pieces.some(has)).map(([name, v]) => {
    const g = {...v, id: 'gap', name, pattern: 'solid', material: '', colors: [{name: v.color, hex: v.hex}]};
    const pool = [...pieces.filter(p => p.slot !== g.slot), g];
    let n = 0;
    for (const b of pool.filter(p => p.slot === 'base')) for (const t of pool.filter(p => p.slot === 'bottom')) for (const s of pool.filter(p => p.slot === 'shoes')) {
      const ps = ['knit', 'outer'].includes(g.slot) ? [b, t, s, g] : [b, t, s];
      if (scoreLook(ps, {}) > 24) n++;
    }
    return {name, piece: g, n};
  }).filter(g => g.n).sort((a, b) => b.n - a.n).slice(0, 4);
}
