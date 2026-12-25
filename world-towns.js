/* The towns of the world, asked away from the page (1.27.0). The engine reads its list of 34 thousand towns (public/data/world-towns.txt) and compares every
   name of it with what was typed: a tenth of a second on a computer and most of a second on an old phone, in which no key would answer. So the page starts this
   file as a worker (src/lib/worldTowns.ts), and only where a browser has no such worker does it load the same file and ask in the page itself.
   It is a static file that the build does not read: plain words that Chrome 73 knows, and no import but the engine's own file, whose address the page gives. */
if (typeof Array.prototype.at !== 'function') {
  Object.defineProperty(Array.prototype, 'at', { configurable: true, writable: true, value: function at(n) { const i = Math.trunc(n) || 0; return this[i < 0 ? this.length + i : i]; } });
}

let ready = null, lists = null;
/** the engine, and the engine with the towns in it, each read once; what failed is asked again */
function engineOf(engine) {
  if (!lists) { lists = import(engine); lists.catch(() => { lists = null; }); }
  return lists;
}
function open(engine, file) {
  if (!ready) {
    ready = Promise.all([engineOf(engine), fetch(file).then((r) => { if (!r.ok) throw new Error('the towns: ' + r.status); return r.text(); })])
      .then(([api, text]) => ({ api, towns: api.loadWorldTowns(text) }));
    ready.catch(() => { ready = null; });
  }
  return ready;
}

const RAD = Math.PI / 180;
function km(lat1, lng1, lat2, lng2) {
  const a = Math.sin((lat2 - lat1) * RAD / 2), b = Math.sin((lng2 - lng1) * RAD / 2);
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a * a + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * b * b)));
}

/** What the page needs of one town: how it is written, where it is, what to compute it with, and how many others have its name in its country and out of it. */
function told({ api, towns }, p) {
  let near = 0, far = 0;
  for (const t of towns.all) if (t !== p && (t.nameEn === p.nameEn || (p.nameHe && t.nameHe === p.nameHe))) { if (t.country === p.country) near++; else far++; }
  for (const t of api.placesAbroad()) if (t.nameEn === p.nameEn || (p.nameHe && t.nameHe === p.nameHe)) { if (t.country === p.country) near++; else far++; }
  return {
    id: p.id, he: p.nameHe, en: p.nameEn, also: [...p.aliasesHe, ...p.aliasesEn], region: api.townRegion(p), country: api.countryNameHe(p.country) || p.country,
    near, far, chosen: api.placeFor(p),
  };
}

/** How near a place gives a point its name by the engine's rule (0.57.1), 3.5 km, and the most by which the app rounds the point before it is asked (0.05 of a
 *  degree each way, src/lib/placeFor.ts rawPlace). */
const HERE_KM = 3.5 + 3.9;

/** `queries`: the ways of one search (src/lib/worldTowns.ts townQueries), and the towns of the world that answer them, `most` at the most; or a point, and what it is
 *  called by, in the engine's order (0.57.1): a community that stands by it; a town that has a Hebrew name; and the nearest of all within `within` kilometres. The list
 *  has quarters and squares of the great cities too, and by the nearest alone a point in a city would be called by one of them. */
export async function ask({ engine, file, finds, limit, queries, most, lat, lng, within }) {
  // the land and the communities, in Latin letters: a name that no spelling answers is looked for by its sound among them all, which froze the page as well
  if (finds) {
    const api = await engineOf(engine);
    return finds.map(([q, scope]) => api.findPlaces(q, { limit, scope }).map((p) => (p.code !== undefined ? p.code : p.id)));
  }
  const world = await open(engine, file), api = world.api;
  if (queries) {
    const hits = [], seen = new Set();
    for (const q of queries) {
      if (hits.length >= most) break;
      for (const p of api.findPlaces(q)) {
        if (!api.isWorldPlace(p) || seen.has(p.id)) continue;
        seen.add(p.id);
        hits.push(p);
        if (hits.length >= most) break;
      }
    }
    return hits.map((p) => told(world, p));
  }
  const nearest = (list, reach, had) => {
    let best = had || null;
    for (const p of list) {
      if (Math.abs(p.latitude - lat) > reach / 110) continue;
      const d = km(lat, lng, p.latitude, p.longitude);
      if (d <= reach && (!best || d < best.d)) best = { p, d };
    }
    return best;
  };
  const communities = api.placesAbroad(), here = Math.min(HERE_KM, within);
  const best = nearest(communities, here) || nearest(world.towns.all.filter((p) => p.nameHe), here) || nearest(world.towns.all, within, nearest(communities, within));
  return best && { he: best.p.nameHe || null, en: best.p.nameEn };
}

// started as a worker
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = (e) => {
    const { id } = e.data;
    ask(e.data).then((answer) => self.postMessage({ id, answer }), (err) => self.postMessage({ id, failed: String((err && err.message) || err) }));
  };
}
