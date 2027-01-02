// Progress: one save per device in localStorage. The arcade's sign-in syncs this key to the
// player's account (shared/nb-scores.js lists it in SYNC_KEYS), so signed-in players keep it everywhere.
// v2 = open world (Dec 26 2026). v1 saves (story version) are converted on load.
import { SAVE_KEY, BASE_SHIRTS, BASE_PANTS, SKINS, HAIR_COLS, MAP } from './config.js';
import { G, lsGet, lsSet } from './state.js';
import { initMarket } from './economy.js';
import { migrateGarage } from './garage.js';

export function newSave(track = 'criminal') {
  const s = {
    v: 2, track, created: Date.now(), updated: Date.now(),
    char: { gender: 'm', skin: SKINS[2], hair: 'short', hairCol: HAIR_COLS[0], shirt: BASE_SHIRTS[0], pants: BASE_PANTS[0], top: null, hat: null, capCol: '#1e3a6a', face: null, neck: null },
    clothes: {},                       // bought wardrobe items
    cash: 150,                         // on you: you can lose some of it
    stash: 0,                          // at home: nobody touches it but you
    armor: 0,
    weapons: { pistol: { own: false, ammo: 0 }, smg: { own: false, ammo: 0 }, shotgun: { own: false, ammo: 0 }, bat: { own: false, ammo: 0 }, crowbar: { own: false, ammo: 0 }, sledge: { own: false, ammo: 0 } },
    garages: { crashpad: [] },         // home id -> [{id,type,color,owned}] (garage.js)
    out: [], lost: [],                 // cars taken out / lost with nowhere to go
    arsenal: [],                       // hot guns picked up off people: [{type}]
    product: { weed: 0, pills: 0, coke: 0, meth: 0 },   // weed in eighths, pills, coke + meth in grams
    soldLife: { weed: 0, pills: 0, coke: 0, meth: 0 },   // lifetime sales, same units
    snacks: { chips: 0, energy: 0, jerky: 0 },
    xp: 0, level: 1,
    cred: 50,                          // Street Cred 0..100
    copTrust: 0,                       // your handler's trust (informing)
    home: 'crashpad', homes: { crashpad: 0 },   // the last home you were at (you start there) / owned homes -> price paid
    biz: {},                           // id -> { up, last, bank, raidUntil, paid }
    online: {},                        // online job id -> next allowed time (ms)
    jobs: {},                          // job id -> times done
    jobCd: {},                         // job id -> ready again at (ms)
    board: null,                       // the job board: { ids, t (next reshuffle, ms) }
    stats: {},
    pos: null,
    city: MAP.id,                      // the city you're in (a save from before Riverside has none: you start at home)
  };
  initMarket(s);
  return s;
}
export function loadSave() {
  const raw = lsGet(SAVE_KEY); if (!raw) return null;
  try {
    let s = JSON.parse(raw); if (!s) return null;
    if (s.v === 1) s = fromV1(s);
    if (s.v !== 2) return null;
    return fill(s);
  } catch (e) { return null; }
}
// story-version save -> open world: keep the character, money, guns, cars and product
function fromV1(o) {
  const s = newSave('criminal');
  for (const k of ['char', 'clothes', 'cash', 'armor', 'weapons', 'garage', 'product', 'stats']) if (o[k] != null) s[k] = o[k];
  s.level = 1 + Math.min(9, (o.mission || 0) * 2);
  s.garage = (s.garage || []).slice(0, 1); delete s.garages;
  return s;
}
function fill(s) {
  const d = newSave(s.track);
  migrateGarage(s);
  for (const k in d) if (s[k] == null && k !== 'city') s[k] = d[k];   // no city = an older map (continueGame sorts it out)
  for (const k in d.weapons) if (!s.weapons[k]) s.weapons[k] = d.weapons[k];
  for (const k in d.product) if (s.product[k] == null) s.product[k] = 0;
  for (const k in d.soldLife) if (s.soldLife[k] == null) s.soldLife[k] = 0;
  for (const k in d.char) if (s.char[k] === undefined) s.char[k] = d.char[k];
  initMarket(s);
  return s;
}
export function writeSave(pos) {
  const s = G.save; if (!s) return;
  s.updated = Date.now();
  s.stats = G.stats;
  s.armor = G.player ? Math.round(G.player.armor) : s.armor;
  s.hp = G.player && !G.player.dead ? Math.max(1, Math.ceil(G.player.hp)) : s.hp;   // health carries over, so reloading doesn't heal you either
  s.bestWorth = Math.max(s.bestWorth || 0, (s.cash || 0) + (s.stash || 0));   // a money plaque you've earned stays up, even after you spend it
  s.pos = pos || null;
  lsSet(SAVE_KEY, JSON.stringify(s));
}
export const hasSave = () => !!loadSave();
export const signedIn = () => !!(window.NBScores && window.NBScores.acct && window.NBScores.acct.signedIn());
