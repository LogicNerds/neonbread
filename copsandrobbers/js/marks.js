// Map marks: what every place in the city is, by color: on the minimap and
// floating over the doors, and what the full map writes on each block (drawn by ui.js).
//   RED   = you can rob it            BLUE = for sale (price shown)
//   GOLD  = yours                     GREEN = you can sell here (C = cars, G = guns)
// A business you don't own is blue with a red edge: it's for sale AND you can rob it.
import { CITY } from './city.js';
import { G, fmt$ } from './state.js';
import { mallOpen, HOMES, BUSINESSES, NAMES, HOSPITAL_PRICE, ROB_BIZ, STORE_NAME, yourName } from './config.js';
import { homePrice } from './economy.js';

export const MC = { rob: '#ff3a3a', sale: '#3a7aff', mine: '#ffd23a', sell: '#3adf5a', off: '#6a6a70', care: '#ffffff', atm: '#16a89c' };
const BIZ_LETTER = { laundromat: 'L', carwash: 'W', pizza: 'F', diner: 'F', taco: 'F', pawn: 'P', autobody: 'A', golf: 'T', nightclub: 'N' };
const EATS = { pizza: 1, diner: 1, taco: 1 };
const short$ = n => n >= 1e6 ? '$' + (n / 1e6).toFixed(n % 1e6 ? 1 : 0) + 'M' : n >= 1000 ? '$' + Math.round(n / 1000) + 'K' : fmt$(n);

// every marked place right now: { id, x, z, fill, edge, letter, label, sub, doorY }
export function mapPlaces() {
  const out = [], s = G.save; if (!s) return out;
  const pharmacyJob = G.mission && G.mission.id === 'pharmacy';
  CITY.stores.forEach((P, i) => {
    const shut = P.cool > G.t, job = G.mission && G.mission.store === P;
    out.push({ id: 'store' + i, P, fill: shut ? MC.off : MC.rob, letter: 'S', label: STORE_NAME, sub: job ? 'YOUR JOB' : shut ? 'CLOSED FOR NOW' : 'ROB IT OR BUY SNACKS' });
  });
  const ph = CITY.places.pharmacy;
  if (ph) { const shut = !pharmacyJob && (ph.cool > G.t || G.night); out.push({ id: 'pharmacy', P: ph, fill: shut ? MC.off : MC.rob, letter: 'R', label: 'PHARMACY', sub: pharmacyJob ? 'YOUR JOB' : shut ? 'CLOSED' : 'ROB IT (GUARD)' }); }
  for (const id in BUSINESSES) {
    const P = CITY.places[id]; if (!P || BUSINESSES[id].mall) continue;
    const B = BUSINESSES[id], mine = !!s.biz[id], shut = P.cool > G.t;
    out.push(mine ? { id, P, fill: MC.mine, letter: BIZ_LETTER[id], label: yourName(B.name), sub: 'YOURS. COLLECT HERE' + (EATS[id] ? ' OR EAT' : '') + (id === 'pawn' ? ' / SELL GUNS' : id === 'autobody' ? ' / RESPRAY' : '') }
      : { id, P, fill: MC.sale, edge: shut ? MC.off : MC.rob, letter: BIZ_LETTER[id], label: B.name, sub: (EATS[id] && !shut ? 'EAT, ' : '') + 'FOR SALE ' + short$(B.price) + (shut ? '' : ' OR ROB IT') });
  }
  // businesses you can't buy: red $ (rob the register, or shake them down on a Protection Racket)
  for (const id in ROB_BIZ) {
    const P = CITY.places[id]; if (!P) continue;
    const B = ROB_BIZ[id], shut = P.cool > G.t, job = G.mission && (G.mission.bid === id || (G.mission.list || []).some(b => b.id === id && !b.done));
    out.push({ id, P, fill: shut ? MC.off : MC.rob, letter: '$', label: B.name, sub: job ? 'YOUR JOB' : shut ? 'CLOSED FOR NOW' : 'ROB IT' + (B.guards ? ' (' + B.guards + ' GUARD)' : '') });
  }
  for (const id in HOMES) {
    const P = CITY.places[id === 'crashpad' ? 'safehouse' : id]; if (!P) continue;
    const H = HOMES[id], home = s.home === id, owned = s.homes[id] != null;
    if (owned) out.push({ id: 'home-' + id, P, fill: MC.mine, letter: 'H', label: 'YOUR ' + H.name, sub: 'GO INSIDE: STASH, GARAGE, HEAT OFF', big: home });
    else if (id !== 'crashpad') out.push({ id: 'home-' + id, P, fill: MC.sale, letter: 'H', label: H.name, sub: 'FOR SALE ' + short$(homePrice(id)) });
  }
  const bk = CITY.places.bank;
  if (bk) { const job = G.mission && G.mission.id === 'bank', shut = !job && bk.cool > G.t; out.push({ id: 'bank', P: bk, fill: shut ? MC.off : MC.rob, letter: 'B', label: 'FIRST BANK', sub: job ? 'YOUR JOB' : shut ? 'CLOSED FOR NOW' : 'ROB THE TELLERS (2 GUARDS)' }); }
  const dp = CITY.places.depot;
  if (dp && G.mission && G.mission.id === 'armored') out.push({ id: 'depot', P: dp, fill: MC.off, letter: 'D', label: 'ARMORED TRANSPORT', sub: 'WHERE THE TRUCKS START' });
  const ho = CITY.places.hospital; if (ho) out.push({ id: 'hospital', P: ho, fill: MC.care, letter: '+', label: 'HOSPITAL', sub: 'HEALS YOU ALL THE WAY: ' + fmt$(HOSPITAL_PRICE) + ' (NO HEAT)' });
  const ch = CITY.places.chop; if (ch) out.push({ id: 'chop', P: ch, fill: MC.sell, letter: 'C', label: 'CHOP SHOP', sub: 'SELL STOLEN CARS (' + NAMES.chop + ')' });
  const ml = CITY.places.mall; if (ml) out.push({ id: 'mall', P: ml, fill: ml.cool > G.t || !mallOpen(s.clock || 8) ? MC.off : s.biz.mall ? MC.mine : MC.sale, edge: s.biz.mall ? null : MC.rob, letter: 'M', label: s.biz.mall ? 'YOUR FASHION CENTER' : 'LA SIERRA FASHION CENTER', sub: !mallOpen(s.clock || 8) ? 'OPENS AT 10 AM' : ml.cool > G.t ? 'CLOSED FOR NOW' : 'SHOPS TO ROB OR BUY, AND FOOD' });
  for (const A of CITY.atms) out.push({ id: 'atm', P: { x: A.x, z: A.z, a: A.a, door: { x: A.cx, z: A.cz } }, fill: A.dead ? MC.off : MC.atm, letter: '$', label: 'ATM', sub: A.dead ? 'OUT OF ORDER' : 'CASH ↔ STASH', low: true, atm: A });
  const f = CITY.places.fence; if (f) out.push({ id: 'fence', P: f, fill: MC.sell, letter: 'G', label: 'THE FENCE', sub: 'SELL GUNS (ALLEY BEHIND THE BAR)', low: true });
  return out;
}

// ---- the full map: the name of the place on every block, a dot for what it is, and whether it's yours or shut
export const KIND = { rob: '#e5484d', buy: '#3b9bf4', home: '#b07cf2', work: '#f0922a' };
const HOME_AT = { safehouse: 'crashpad', studio: 'studio', loft: 'loft', rowhouse: 'rowhouse', penthouse: 'penthouse', mansion: 'mansion' };
const HOME_TXT = { crashpad: 'CRASH PAD', studio: 'STUDIO', loft: 'LOFT', rowhouse: 'ROWHOUSE', penthouse: 'PENTHOUSE', mansion: 'MANSION' };
const WORK_TXT = { chop: 'CHOP SHOP', bar: 'BAR + FENCE', hospital: 'HOSPITAL', warehouse: 'OLD WAREHOUSE', depot: 'ARMORED TRUCKS', estate: 'ESTATE' };
export function blockInfo(B) {
  const id = B.spot, s = G.save, P = CITY.places[id];
  if (!id) return { name: B.label, plain: true };
  const shut = P && P.cool > G.t;
  if (id.startsWith('store')) return { name: STORE_NAME, dot: KIND.rob, shut };
  if (id === 'pharmacy') return { name: 'PHARMACY', dot: KIND.rob, shut: !(G.mission && G.mission.id === 'pharmacy') && (shut || G.night) };
  if (id === 'bank') return { name: 'BANK', dot: KIND.rob, shut: !(G.mission && G.mission.id === 'bank') && shut };
  if (id === 'mall') return { name: 'LA SIERRA FASHION CENTER', dot: KIND.buy, mine: !!s.biz.mall, shut: shut || !mallOpen(s.clock || 8) };
  if (HOME_AT[id]) return { name: HOME_TXT[HOME_AT[id]], dot: KIND.home, mine: s.homes[HOME_AT[id]] != null };
  if (BUSINESSES[id]) { const mine = s.biz[id]; return { name: BUSINESSES[id].name, dot: KIND.buy, mine: !!mine, shut: mine ? mine.raidUntil > Date.now() : shut }; }
  if (ROB_BIZ[id]) return { name: ROB_BIZ[id].name, dot: KIND.rob, shut };
  if (WORK_TXT[id]) return { name: WORK_TXT[id], dot: KIND.work };
  return { name: id === 'precinct' ? 'POLICE' : id.toUpperCase() };
}

// one map icon: a colored square with a letter (used on the minimap)
export function drawIcon(g, x, y, sz, m) {
  g.fillStyle = 'rgba(0,0,0,.7)'; g.fillRect(x - sz / 2 - 2, y - sz / 2 - 2, sz + 4, sz + 4);
  if (m.edge) { g.fillStyle = m.edge; g.fillRect(x - sz / 2 - 2, y - sz / 2 - 2, sz + 4, sz + 4); }
  g.fillStyle = m.fill; g.fillRect(x - sz / 2, y - sz / 2, sz, sz);
  g.font = '800 ' + Math.round(sz * 0.8) + 'px "Barlow Condensed", "Arial Narrow", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = m.fill === MC.mine || m.fill === MC.sell ? '#000000' : m.fill === MC.care ? '#d81e1e' : '#ffffff'; g.fillText(m.letter, x + sz * 0.04, y + sz * 0.06);
}
