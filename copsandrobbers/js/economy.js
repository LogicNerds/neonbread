// Open-world economy: XP + levels, Street Cred, paying (cash on hand first, then the stash),
// the housing market, drug prices that drift, and businesses that earn in real time.
import { G, rand, clamp, fmt$ } from './state.js';
import { RANKS, xpFor, CRED_BANDS, HOMES, BUSINESSES, BIZ_CAP_HOURS, PRODUCT, HOODS, DRUG_KEYS, DEMAND, yourName } from './config.js';
import { Snd } from './audio.js';

const toast = (msg, col) => { G.hud.toast.push({ msg, col: col || '#ffffff', t: 2.8 }); if (G.hud.toast.length > 4) G.hud.toast.shift(); };

// ---------------------------------------------------------------- levels
export const level = () => G.save.level;
export function rankName(L = G.save.level) { let r = RANKS[0][1]; for (const [l, n] of RANKS) if (L >= l) r = n; return r; }
export function addXP(n) {
  const s = G.save; if (!n) return;
  s.xp += Math.round(n);
  while (s.xp >= xpFor(s.level)) {
    s.xp -= xpFor(s.level); s.level++;
    const before = rankName(s.level - 1), now = rankName(s.level);
    toast('LEVEL ' + s.level + (now !== before ? ': ' + now : ''), '#ffd23a'); Snd.sfx('clear');
    if (G.onLevelUp) G.onLevelUp(s.level);
  }
}

// ---------------------------------------------------------------- Street Cred
export function credBand(c = G.save.cred) {
  const B = CRED_BANDS;
  if (c <= 0) return { name: B[4][1], col: B[4][2] };                 // CROSSED OVER is exactly 0
  for (let i = 0; i < 3; i++) if (c >= B[i][0]) return { name: B[i][1], col: B[i][2] };
  return { name: B[3][1], col: B[3][2] };                               // RAT: anything above 0 and under 25
}
export function addCred(n) {
  const s = G.save, before = credBand().name;
  s.cred = clamp(s.cred + n, 0, 100);
  const now = credBand().name;
  if (now !== before) { toast('STREET CRED: ' + now, credBand().col); if (G.onCredBand) G.onCredBand(now, before); }
}
// what your cred does to prices: SOLID gets a deal, SKETCHY/RAT pay more
export function credPriceMul() { const c = G.save.cred; return c >= 80 ? 0.9 : c >= 50 ? 1 : c >= 25 ? 1.2 : 1.5; }

// ---------------------------------------------------------------- paying: cash on hand first, then the stash
export const wealth = () => G.save.cash + G.save.stash;
export function canPay(n) { return wealth() >= n; }
export function pay(n) {
  const s = G.save; if (!canPay(n)) return false;
  const a = Math.min(s.cash, n); s.cash -= a; s.stash -= (n - a);
  return true;
}
export function stashCapFor(id) { const n = HOMES[id].next; return n ? 2 * homePrice(n) : Infinity; }
// your stash is one pool across every home you own: the limits add up (the mansion has none)
export function stashCap() { return Object.keys(G.save.homes).reduce((t, id) => t + stashCapFor(id), 0); }

// ---------------------------------------------------------------- markets (housing + drugs), stepped in real time
// housing: one price index per neighborhood, a step every 5 real minutes, news events now and then
const HOUSE_STEP = 5 * 60 * 1000, DRUG_STEP = 2 * 60 * 1000;
const NEWS_UP = { down: ['DOWNTOWN IS BOOMING', 'A TECH COMPANY MOVES DOWNTOWN', 'DOWNTOWN NAMED "MOST LIVABLE"'], flats: ['LA SIERRA IS "UP AND COMING"', 'NEW TRAIN STOP IN LA SIERRA', 'HIPSTERS DISCOVER LA SIERRA'],
  docks: ['A GIANT WAREHOUSE OPENS IN HUNTER PARK', 'LOFT LIVING IS IN AT HUNTER PARK', 'SHIPPING IS BOOMING IN HUNTER PARK'], hills: ['A MOVIE STAR BUYS IN CANYON CREST', 'CANYON CREST NAMED "MOST EXCLUSIVE"', 'CANYON CREST PRICES HIT A RECORD'] };
const NEWS_DN = { down: ['DOWNTOWN OFFICE TOWERS EMPTY OUT', 'CRIME WAVE HITS DOWNTOWN', 'DOWNTOWN RENTS CRASH'], flats: ['FACTORY CLOSES IN LA SIERRA', 'SHOOTINGS SCARE OFF LA SIERRA BUYERS', 'LA SIERRA BUYERS VANISH'],
  docks: ['THE RAIL YARD LAYS OFF HUNDREDS', 'TOXIC SPILL IN HUNTER PARK', 'HUNTER PARK WAREHOUSES SIT EMPTY'], hills: ['A CANYON CREST SCANDAL SPOOKS BUYERS', 'WILDFIRE SCARE IN CANYON CREST', 'CANYON CREST MANSIONS WON\'T SELL'] };
export function initMarket(s) {
  if (!s.market) s.market = { idx: {}, hist: {}, t: Date.now(), news: [] };
  if (!s.drugs) s.drugs = { mul: {}, t: Date.now() };
  for (const h of HOODS) {   // older saves only had Downtown and The Flats
    if (s.market.idx[h] == null) { s.market.idx[h] = 1; s.market.hist[h] = [1]; }
    if (!s.drugs.mul[h]) s.drugs.mul[h] = {};
    for (const k of DRUG_KEYS) if (s.drugs.mul[h][k] == null) s.drugs.mul[h][k] = 1;   // coke + meth came later
  }
}
export function tickMarkets() {
  const s = G.save; if (!s) return;
  initMarket(s);
  const now = Date.now(), m = s.market;
  let steps = Math.min(288, Math.floor((now - m.t) / HOUSE_STEP));   // catch up at most a day
  if (steps > 0) {
    m.t += steps * HOUSE_STEP;
    while (steps-- > 0) for (const h of HOODS) {
      let k = m.idx[h];
      k *= 1 + (Math.random() - 0.5) * 0.04 + (1 - k) * 0.01;           // small random walk, pulled back toward normal
      if (Math.random() < 0.05) {                                         // news
        const up = Math.random() < 0.5 + (1 - k) * 0.4, amt = rand(0.08, 0.2);
        k *= up ? 1 + amt : 1 - amt;
        const msg = (up ? NEWS_UP : NEWS_DN)[h][Math.floor(Math.random() * 3)];
        m.news.unshift({ msg, up, t: m.t }); m.news.length = Math.min(m.news.length, 6);
        if (steps === 0 && G.mode === 'play') toast('NEWS: ' + msg, up ? '#7dff8a' : '#ff8a8a');
      }
      m.idx[h] = clamp(k, 0.45, 2.4);
      m.hist[h].push(+m.idx[h].toFixed(3)); if (m.hist[h].length > 24) m.hist[h].shift();
    }
  }
  const d = s.drugs;
  let ds = Math.min(60, Math.floor((now - d.t) / DRUG_STEP));
  if (ds > 0) {
    d.t += ds * DRUG_STEP;
    while (ds-- > 0) for (const h of HOODS) for (const p of DRUG_KEYS) d.mul[h][p] = clamp(d.mul[h][p] * (1 + (Math.random() - 0.5) * 0.18) + (1 - d.mul[h][p]) * 0.05, 0.6, 1.6);
  }
}
export function homePrice(id) { const H = HOMES[id]; return Math.round(H.base * G.save.market.idx[H.hood] / 100) * 100; }
export function homeSellPrice(id) { return Math.round(homePrice(id) * 0.95 / 100) * 100; }   // 5% fees when you sell
// buyers on corners: product's sell range x neighborhood drift
export function sellPrice(k, hood) { const P = PRODUCT[k], m = G.save.drugs.mul[hood][k]; return Math.round(P.sell[hood] * m); }
export function buyPrice(k) { return Math.round(PRODUCT[k].buy * credPriceMul()); }
// ---- drugs: what's unlocked, what you're carrying, what buyers want, lifetime totals
export const drugOpen = k => G.save.level >= PRODUCT[k].lvl;
export const carrying = () => DRUG_KEYS.reduce((n, k) => n + (G.save.product[k] || 0), 0);
// a buyer in this hood wants one drug, weighted by the hood (only drugs you've unlocked)
export function wantFor(hood) {
  const w = DEMAND[hood] || DEMAND.flats, ks = DRUG_KEYS.filter(k => drugOpen(k) && w[k] > 0);
  if (!ks.length) return 'weed';
  let r = Math.random() * ks.reduce((t, k) => t + w[k], 0);
  for (const k of ks) { r -= w[k]; if (r <= 0) return k; }
  return ks[ks.length - 1];
}
export function recordSale(k) { const s = G.save; s.soldLife = s.soldLife || {}; s.soldLife[k] = (s.soldLife[k] || 0) + 1; }
const dec = (n, d = 1) => n.toFixed(d).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
// lifetime amounts the way dealers count them
export function fmtAmount(k, n) {
  if (k === 'pills') return n + (n === 1 ? ' PILL' : ' PILLS');
  if (k === 'weed') return n < 8 ? n + (n === 1 ? ' EIGHTH' : ' EIGHTHS') : n < 128 ? dec(n / 8) + ' OZ' : dec(n / 128) + ' LBS';
  if (n < 28) return n + ' G';
  if (k === 'coke') return n < 1000 ? dec(n / 28.35) + ' OZ' : dec(n / 1000, 2) + ' KILOS';
  return n < 454 ? dec(n / 28.35) + ' OZ' : dec(n / 453.6) + ' LBS';
}
export function soldText(sep = ' · ') {
  const L = G.save.soldLife || {};
  return DRUG_KEYS.filter(k => L[k] > 0).map(k => k === 'pills' ? fmtAmount(k, L[k]) : PRODUCT[k].name + ' ' + fmtAmount(k, L[k])).join(sep);
}

// ---------------------------------------------------------------- businesses (earn per real hour, capped)
export function bizRate(id) { const b = G.save.biz[id]; return BUSINESSES[id].rate * (1 + 0.5 * (b ? b.up : 0)); }
export function bizEarned(id) {
  const b = G.save.biz[id]; if (!b) return 0;
  const now = Date.now();
  if (b.raidUntil && now < b.raidUntil) return Math.floor(b.bank || 0);
  const from = Math.max(b.last, b.raidUntil || 0);
  const hrs = Math.min(BIZ_CAP_HOURS, (now - from) / 3600000);
  return Math.floor(Math.min(bizRate(id) * BIZ_CAP_HOURS, (b.bank || 0) + bizRate(id) * hrs));
}
export function collectBiz(id) {
  const b = G.save.biz[id], amt = bizEarned(id);
  b.bank = 0; b.last = Date.now();
  G.save.cash += amt;
  return amt;
}
export const bizUpCost = id => Math.round(BUSINESSES[id].price * 0.5 * (G.save.biz[id].up + 1));
// sit at 4+ stars too long and the cops raid one of your businesses (offline 30 real minutes)
let raidHeat = 0;
export function tickRaids(dt, stars) {
  const s = G.save; if (!s || !Object.keys(s.biz).length) return;
  if (stars >= 4) raidHeat += dt; else raidHeat = Math.max(0, raidHeat - dt * 0.5);
  if (raidHeat > 60) {
    raidHeat = 0;
    const ids = Object.keys(s.biz).filter(id => !(s.biz[id].raidUntil > Date.now()));
    if (!ids.length) return;
    const id = ids[Math.floor(Math.random() * ids.length)], b = s.biz[id];
    b.bank = bizEarned(id); b.raidUntil = Date.now() + 30 * 60 * 1000; b.last = b.raidUntil;
    toast('COPS RAIDED ' + yourName(BUSINESSES[id].name) + '. IT\'S CLOSED FOR A WHILE', '#ff6a6a');
  }
}
void fmt$;
