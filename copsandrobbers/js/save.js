// Progress: one save per device in localStorage. The arcade's sign-in syncs this key to the
// player's account (shared/nb-scores.js lists it in SYNC_KEYS), so signed-in players keep it everywhere.
import { SAVE_KEY, BASE_SHIRTS, BASE_PANTS, SKINS, HAIR_COLS } from './config.js';
import { G, lsGet, lsSet } from './state.js';

export function newSave(track = 'robbers') {
  return {
    v: 1, track, created: Date.now(), updated: Date.now(),
    char: { gender: 'm', skin: SKINS[2], hair: 'short', hairCol: HAIR_COLS[0], shirt: BASE_SHIRTS[0], pants: BASE_PANTS[0], top: null, hat: null, capCol: '#1e3a6a', face: null, neck: null },
    clothes: {},                       // bought wardrobe items
    cash: 150, armor: 0,
    weapons: { pistol: { own: false, ammo: 0 }, smg: { own: false, ammo: 0 }, shotgun: { own: false, ammo: 0 } },
    garage: [],                        // [{type,color}] up to 3
    product: { weed: 0, pills: 0 },
    mission: 0,                        // next story mission (index)
    path: null,                        // null until Crossroads: 'informant' | 'criminal'
    rep: 0, crewTrust: 50, copTrust: 0, suspicion: 0,
    stats: {},
    pos: null,                         // {x,z,a} on a manual save outside the safe house
    created2: false,
  };
}
export function loadSave() {
  const raw = lsGet(SAVE_KEY); if (!raw) return null;
  try { const s = JSON.parse(raw); if (!s || s.v !== 1) return null; return fill(s); } catch (e) { return null; }
}
// older saves get any fields added later
function fill(s) {
  const d = newSave(s.track);
  for (const k in d) if (s[k] == null) s[k] = d[k];
  for (const k in d.weapons) if (!s.weapons[k]) s.weapons[k] = d.weapons[k];
  for (const k in d.product) if (s.product[k] == null) s.product[k] = 0;
  for (const k in d.char) if (s.char[k] === undefined) s.char[k] = d.char[k];
  return s;
}
export function writeSave(pos) {
  const s = G.save; if (!s) return;
  s.updated = Date.now();
  s.stats = G.stats;
  s.armor = G.player ? Math.round(G.player.armor) : s.armor;
  s.pos = pos || null;
  lsSet(SAVE_KEY, JSON.stringify(s));
}
export const hasSave = () => !!loadSave();
export const signedIn = () => !!(window.NBScores && window.NBScores.acct && window.NBScores.acct.signedIn());
