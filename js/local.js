// What the site needs when it runs as a plain website: storage on this device, free-text requests and live weather.
const REPO = 'thopica/maison-thomas-claude';

// The same small interface as the hosted database, kept in this browser. Nothing is sent anywhere.
function deviceStore() {
  const read = c => { try { return JSON.parse(localStorage.getItem('mt-own-' + c)) || {}; } catch { return {}; } }, subs = {};
  const fire = c => (subs[c] || []).forEach(f => f({docs: Object.entries(read(c)).map(([id, d]) => ({id, data: () => d}))}));
  const change = (path, f) => { const [c, id] = path.split('/'), all = read(c); f(all, id); localStorage.setItem('mt-own-' + c, JSON.stringify(all)); fire(c); };
  addEventListener('storage', e => { if (e.key?.startsWith('mt-own-')) fire(e.key.slice(7)); });
  // Bookmarks made before this device was switched on come along.
  try { const old = JSON.parse(localStorage.getItem('mt-saved')); if (Array.isArray(old) && !localStorage.getItem('mt-own-saved')) localStorage.setItem('mt-own-saved', JSON.stringify(Object.fromEntries(old.map(x => [x.pieces.join('_'), {pieces: x.pieces, at: Date.now()}])))); } catch {}
  return {
    collection: c => ({onSnapshot: f => { (subs[c] ||= []).push(f); fire(c); }}),
    doc: path => ({set: async v => change(path, (all, id) => all[id] = v), delete: async () => change(path, (all, id) => delete all[id])})
  };
}

// Reads a request such as "dinner in the rain, 8 degrees, with my cobalt polo but no overshirt".
function parseAsk(q, pieces, now) {
  const text = ' ' + q.toLowerCase().replace(/t-shirts?/g, 'tee').replace(/[^a-z0-9°\-]+/g, ' ') + ' ', has = re => re.test(text);
  const ctx = {...now}, heard = [];
  const occ = [['business', /\b(business|client|meeting|presentation|conference|interview|smart)\b/], ['dinner', /\b(dinner|date|restaurant|drinks|bar|evening|party|theat(er|re)|concert|birthday|christmas|wedding)\b/], ['travel', /\b(travel\w*|flight|fly\w*|airport|train|trip|plane|drive)\b/], ['active', /\b(walk\w*|hike|hiking|active|sport\w*|bike|cycling|park|playground)\b/], ['work', /\b(work\w*|office|desk|commute|colleagues)\b/], ['weekend', /\b(weekend|casual|brunch|coffee|lunch|friends|family|errands|shopping|saturday|sunday|home|relax\w*)\b/]].find(x => has(x[1]));
  if (occ) ctx.occasion = occ[0];
  const mood = [['bold', /\b(bold|experiment\w*|different|daring|colou?rful|fun|new|surprise)\b/], ['prep', /\b(prep\w*|collar)\b/], ['relaxed', /\b(relaxed|comfort\w*|comfy|easy|lazy|laid)\b/], ['classic', /\b(classic|clean|simple|timeless|elegant|quiet|sharp)\b/]].find(x => has(x[1]));
  if (mood) ctx.mood = mood[0];
  const deg = text.match(/(-?\d{1,2}) ?(°|degrees?|c\b)/);
  if (deg) ctx.temp = +deg[1];
  else if (has(/\b(freezing|snow\w*|icy)\b/)) ctx.temp = 0;
  else if (has(/\b(cold|winter|chilly)\b/)) ctx.temp = 5;
  else if (has(/\b(mild|spring|autumn|fall|cool)\b/)) ctx.temp = 14;
  else if (has(/\b(hot|heat|beach|summer)\b/)) ctx.temp = 27;
  else if (has(/\b(warm|sunny)\b/)) ctx.temp = 22;
  if (has(/\b(rain\w*|snow\w*|wet|storm\w*)\b/)) ctx.rain = true; else if (ctx.temp !== now.temp || has(/\b(dry|sunny)\b/)) ctx.rain = false;

  // Each garment word, with the words just before it, points to pieces: "cobalt polo", "black sneakers".
  const kinds = [[/^overshirts?$|^jackets?$/, p => p.slot === 'outer'], [/^polos?$/, p => p.type === 'polo'], [/^tees?$/, p => p.type === 'tee'], [/^shirts?$/, p => p.type === 'shirt'], [/^jeans$/, p => p.type === 'jeans'], [/^chinos?$/, p => p.type === 'chinos'], [/^(trousers|pants)$/, p => p.slot === 'bottom'], [/^(sneakers?|shoes?|trainers?|vejas?|runners?)$/, p => p.slot === 'shoes']];
  const words = text.trim().split(/\s+/), keep = [], skip = new Set();
  const same = (w, x) => w === x || (x.length > 3 && w.startsWith(x.slice(0, -1))) || (w === 'gray' && x === 'grey');
  const shades = {blue: ['indigo', 'navy', 'cobalt', 'blue'], green: ['olive', 'sage', 'green'], beige: ['camel', 'sand'], brown: ['camel', 'tan'], gray: ['grey']};
  let from = 0;
  words.forEach((w, i) => {
    const kind = kinds.find(k => k[0].test(w)); if (!kind) return;
    const near = words.slice(Math.max(from, i - 4), i + 1), not = near.some(x => /^(no|not|without|except|avoid)$/.test(x)); from = i + 1;
    const pool = pieces.filter(kind[1]), rank = pool.map(p => {
      const own = [...p.name.toLowerCase().split(/[^a-z]+/), ...p.colors.flatMap(c => c.name.toLowerCase().split(' '))].filter(x => x && !kinds.some(k => k[0].test(x)) || x === 'veja');
      return [near.filter(x => x.length > 2 && !/^(the|and|with|wear|want|not|without)$/.test(x) && (own.some(o => same(x, o)) || shades[x]?.some(y => own.includes(y)))).length + (p.colors[0].name.toLowerCase().split(' ').some(c => near.includes(c)) ? .5 : 0), p];
    }).sort((a, b) => b[0] - a[0]);
    const hits = rank.filter(x => x[0] > 0 && x[0] === rank[0][0]).map(x => x[1]);
    if (not) (hits.length ? hits : pool).forEach(p => skip.add(p));
    else if (!hits.length && pool.length === 1) keep.push(pool[0]);
    else if (hits.length && !keep.some(p => p.slot === hits[0].slot)) keep.push(hits.sort((a, b) => scoreLook([b], ctx) - scoreLook([a], ctx))[0]);
  });
  if (occ) heard.push(OCCASIONS[ctx.occasion].label);
  if (mood) heard.push(MOODS[ctx.mood].label.toLowerCase());
  heard.push(ctx.temp + '°' + (ctx.rain ? ' and rain' : ''));
  if (keep.length) heard.push('with the ' + keep.map(lower).join(' and the '));
  if (skip.size) heard.push('without the ' + (skip.size > 2 ? 'pieces you ruled out' : [...skip].map(lower).join(' and the ')));
  return {ctx, keep, pool: pieces.filter(p => !skip.has(p)), heard: heard.join(', '), understood: !!(occ || mood || deg || keep.length || skip.size)};
}

// Weather for a place, rounded to about 10 km before it leaves the device.
async function weatherAt(lat, lon) {
  const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(1)}&longitude=${lon.toFixed(1)}&daily=apparent_temperature_max,apparent_temperature_min,precipitation_sum&forecast_days=1&timezone=auto`);
  if (!r.ok) throw new Error('weather');
  const d = (await r.json()).daily, hi = d.apparent_temperature_max[0], lo = d.apparent_temperature_min[0];
  return {temp: Math.round(lo + (hi - lo) * .7), rain: d.precipitation_sum[0] >= 1};
}
