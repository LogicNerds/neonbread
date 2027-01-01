// Side routes (Elijah, Dec 31 2026). Not jobs: no cool-off, no pay scaling, no bonus.
//  SALES ROUTE: every buyer corner in the city, nearest first. A corner is done when its buyer has bought all he will
//    (or you skip it). Buyers come out for the route day or night. Runs until every corner is done or you're out of product.
//  ROBBERY SPREE: 4 robbable places, one in each hood, nearest first. Rob the register at each. Going home mid-spree is
//    fine (it clears the heat as usual); the route picks back up when you walk out.
// While a route runs, street jobs and opportunities wait. Wasted / busted ends it with what you got.
import { G, dist, dist2, pick, fmt$ } from './state.js';
import { CITY } from './city.js';
import { PRODUCT, DRUG_KEYS, HOOD_NAME, hoodAt, BUSINESSES, ROB_BIZ } from './config.js';
import { addMark, moveMark, dropMark } from './jobs.js';
import { robTargets } from './play.js';
import { carrying } from './economy.js';
import { toast } from './world.js';
import { Snd } from './audio.js';

const HOODS4 = ['down', 'flats', 'docks', 'hills'];
const unitsOf = (k, n) => n + ' ' + (n === 1 ? PRODUCT[k].unit : PRODUCT[k].units);
const here = () => { const p = G.player; return p.car ? [p.car.x, p.car.z] : [p.x, p.z]; };
// order stops nearest-first from where you are, always going to the closest one left
function nearestChain(list, pos) {
  const left = list.slice(), out = []; let [x, z] = pos;
  while (left.length) {
    let bi = 0, bd = Infinity;
    left.forEach((s, i) => { const d = dist2(x, z, s.x, s.z); if (d < bd) { bd = d; bi = i; } });
    const s = left.splice(bi, 1)[0]; out.push(s); x = s.x; z = s.z;
  }
  return out;
}
export function placeName(t) {
  if (t.kind === 'store') return 'CORNER STORE';
  if (t.kind === 'pharmacy') return 'PHARMACY';
  if (t.kind === 'bank') return 'THE BANK';
  return (BUSINESSES[t.kind] || ROB_BIZ[t.kind] || { name: t.kind.toUpperCase() }).name;
}

// why a route can't start right now ('' = it can)
export function salesLock() {
  if (G.mission) return 'FINISH YOUR JOB FIRST';
  if (G.route) return 'YOU\'RE ALREADY ON A ROUTE';
  if (!carrying()) return 'YOU HAVE NO PRODUCT. BUY SOME FROM THE SUPPLIER';
  if (G.save.cred < 25) return 'BUYERS WON\'T DEAL WITH A RAT (NEEDS 25 STREET CRED)';
  return '';
}
export function spreeLock() {
  if (G.mission) return 'FINISH YOUR JOB FIRST';
  if (G.route) return 'YOU\'RE ALREADY ON A ROUTE';
  return '';
}

// ---------------------------------------------------------------- start
export function startSales() {
  const stops = nearestChain(CITY.buyers.map(b => ({ x: b.x, z: b.z, b, hood: b.hood, done: false })), here());
  G.route = { kind: 'sales', stops, sold: {}, cash: 0, n: 0 };
  begin();
  toast('SALES ROUTE: ' + stops.length + ' CORNERS. BUYERS ARE OUT FOR YOU', '#7dff8a');
}
export function startSpree() {
  const open = robTargets().filter(t => !t.closed);
  const picks = [];
  for (const h of HOODS4) {
    const c = open.filter(t => hoodAt(t.place.x, t.place.z) === h);
    if (c.length) picks.push(pick(c));
  }
  // a hood with nothing open: take another spot far from the rest
  while (picks.length < 4) {
    const c = open.filter(t => !picks.includes(t) && picks.every(p => dist(p.place.x, p.place.z, t.place.x, t.place.z) > 120));
    const alt = c.length ? c : open.filter(t => !picks.includes(t));
    if (!alt.length) break;
    picks.push(pick(alt));
  }
  const stops = nearestChain(picks.map(t => ({ x: t.place.x, z: t.place.z, t, P: t.place, hood: hoodAt(t.place.x, t.place.z), name: placeName(t), done: false, take: 0 })), here());
  G.route = { kind: 'spree', stops, cash: 0 };
  begin();
  toast('ROBBERY SPREE: ' + stops.length + ' SPOTS ACROSS TOWN', '#ff6a6a');
}
function begin() {
  const R = G.route; R.cur = R.stops[0]; R.mark = addMark(R.cur.x, R.cur.z);
  Snd.sfx('select'); objective();
}
const curI = () => G.route.stops.indexOf(G.route.cur);
function objective() {
  const R = G.route; if (!R) return;
  const n = R.stops.length, done = R.stops.filter(s => s.done).length;
  if (R.kind === 'sales') G.hud.objective = 'SALES ROUTE: HIT THE CORNER IN ' + HOOD_NAME[R.cur.hood] + ' (' + (done + 1) + ' OF ' + n + ') · SOLD ' + fmt$(R.cash);
  else G.hud.objective = 'ROBBERY SPREE: ROB THE ' + R.cur.name + ' IN ' + HOOD_NAME[R.cur.hood] + ' (' + (done + 1) + ' OF ' + n + ') · ' + fmt$(R.cash);
}
// the next stop not done yet, nearest from where you are
function advance(msg) {
  const R = G.route;
  const left = R.stops.filter(s => !s.done);
  if (!left.length) { finish('done'); return; }
  const [x, z] = here();
  R.cur = left.sort((a, b) => dist2(x, z, a.x, a.z) - dist2(x, z, b.x, b.z))[0];
  moveMark(R.mark, R.cur.x, R.cur.z);
  if (msg) toast(msg, '#ffd23a');
  objective();
}

// ---------------------------------------------------------------- per frame (only while playing; waits at home)
export function updateRoute() {
  const R = G.route; if (!R) return;
  if (G.inside && G.inside.kind === 'home') return;
  objective();
  if (R.kind === 'spree' && !R.cur.done && !(G.inside && G.inside.place === R.cur.P)) {
    // the spot shut before you got there (e.g. the pharmacy at night): swap in another open one in the same hood
    const t = robTargets().find(q => q.place === R.cur.P);
    if (!t || t.closed) {
      const used = R.stops.map(s => s.P);
      const c = robTargets().filter(q => !q.closed && !used.includes(q.place));
      const same = c.filter(q => hoodAt(q.place.x, q.place.z) === R.cur.hood);
      const alt = (same.length ? same : c)[0];
      if (alt) { const was = R.cur.name; Object.assign(R.cur, { x: alt.place.x, z: alt.place.z, t: alt, P: alt.place, hood: hoodAt(alt.place.x, alt.place.z), name: placeName(alt) }); moveMark(R.mark, R.cur.x, R.cur.z); toast('THE ' + was + ' IS CLOSED. NEW SPOT: THE ' + R.cur.name, '#ffd23a'); }
      else { R.cur.done = true; R.cur.skipped = 'CLOSED'; advance(); }
    }
  }
}
// buyers at a route corner come out day or night (world buyer spawning asks this)
export const routeCorner = b => !!(G.route && G.route.kind === 'sales' && G.route.stops.some(s => s.b === b && !s.done));

// ACTION near the current stop: skip it
export function routeActions() {
  const R = G.route; if (!R || G.inside) return [];
  const [x, z] = here();
  if (dist(x, z, R.cur.x, R.cur.z) > 9) return [];
  return [{ label: R.kind === 'sales' ? 'SKIP THIS CORNER' : 'SKIP THIS SPOT', fn: skipStop, pri: -1 }];
}
export function skipStop() {
  const R = G.route; if (!R) return;
  R.cur.done = true; R.cur.skipped = 'SKIPPED';
  Snd.sfx('back'); advance(R.stops.some(s => !s.done) ? 'SKIPPED. NEXT STOP IS MARKED' : null);
}

// ---------------------------------------------------------------- what happens on the way
// every sale while the route runs counts; a corner is done when its buyer's done
export function routeSale(k, price, p) {
  const R = G.route; if (!R || R.kind !== 'sales') return;
  R.sold[k] = R.sold[k] || { n: 0, cash: 0 }; R.sold[k].n++; R.sold[k].cash += price; R.cash += price; R.n++;
  const s = p && p.spot && R.stops.find(q => q.b === p.spot);
  if (s) s.hit = true;
  const cornerDone = s && !s.done && (p.sold || 0) >= 3;
  if (cornerDone) s.done = true;
  if (!R.stops.some(q => !q.done)) { finish('done'); return; }
  if (!carrying()) { finish('empty'); return; }
  if (cornerDone) advance('CORNER DONE. NEXT ONE IS MARKED'); else objective();
}
export function routeRobbed(P, amt) {
  const R = G.route; if (!R || R.kind !== 'spree') return;
  const s = R.stops.find(q => q.P === P && !q.done); if (!s) return;
  s.done = true; s.take = amt || 0; R.cash += s.take;
  if (R.stops.some(q => !q.done)) advance('HIT ' + R.stops.filter(q => q.done).length + ' OF ' + R.stops.length + '. NEXT SPOT IS MARKED');
  else finish('done');
}

// ---------------------------------------------------------------- the end
function summary(why) {
  const R = G.route, rows = [];
  if (R.kind === 'sales') {
    for (const k of DRUG_KEYS) if (R.sold[k]) rows.push([PRODUCT[k].name, unitsOf(k, R.sold[k].n) + ' · ' + fmt$(R.sold[k].cash)]);
    if (!rows.length) rows.push(['SOLD', 'NOTHING']);
    rows.push(['CORNERS HIT', R.stops.filter(s => s.hit).length + ' OF ' + R.stops.length]);
  } else {
    for (const s of R.stops) rows.push([s.name + ' (' + HOOD_NAME[s.hood] + ')', s.done && !s.skipped ? fmt$(s.take) : s.skipped || 'NOT HIT']);
  }
  rows.push(['TOTAL', fmt$(R.cash)]);
  const title = R.kind === 'sales' ? (why === 'empty' ? 'YOU\'RE OUT OF PRODUCT' : 'ROUTE COMPLETE') : 'SPREE COMPLETE';
  const name = R.kind === 'sales' ? 'SALES ROUTE' : 'ROBBERY SPREE';
  return { title: why === 'quit' ? name + ' OVER' : title, name, rows, gold: why === 'done' };
}
function finish(why) {
  const res = summary(why);
  dropRoute();
  Snd.sfx(why === 'done' ? 'clear' : 'select');
  if (G.onRouteEnd) G.onRouteEnd(res);
}
export const quitRoute = () => { if (G.route) finish('quit'); };
// wasted / busted: the rows for that screen, and the route ends
export function routeLostRows() {
  if (!G.route) return [];
  const res = summary('quit'); dropRoute();
  return [[res.name + ' ENDED', '']].concat(res.rows);
}
export function dropRoute() {
  const R = G.route; if (!R) return;
  dropMark(R.mark); G.route = null; G.hud.objective = '';
}
