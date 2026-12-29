// Cars you keep. Every home you own has its own garage; a car stays in the garage you put it in.
// A car you take out is "out" (save.out) until you store it again. If it's lost (blown up, or left
// on the street when you get wasted, busted or quit), it goes back to the garage it came from, or any
// garage with room. If every garage is full it waits in save.lost until you scrap or swap it at a home.
import { G } from './state.js';
import { HOMES, CARS } from './config.js';

export const ownedHomes = () => Object.keys(G.save.homes).sort((a, b) => HOMES[a].base - HOMES[b].base);
export function gar(id) { const s = G.save; s.garages = s.garages || {}; return (s.garages[id] = s.garages[id] || []); }
export const capOf = id => HOMES[id].garage;
export const hasRoom = id => G.save.homes[id] != null && gar(id).length < capOf(id);
export const carCount = () => ownedHomes().reduce((n, id) => n + gar(id).length, 0);
// what [CHOP] pays to scrap one: half what it costs new (bought), half its street value (stolen)
export const scrapValue = rec => Math.round((rec.owned ? CARS[rec.type].price : CARS[rec.type].sell) / 2 / 10) * 10;
export const newRec = (type, color, owned) => ({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), type, color, owned: !!owned });

export function takeOut(id, i) {
  const rec = gar(id).splice(i, 1)[0]; if (!rec) return null;
  rec.from = id; (G.save.out = G.save.out || []).push(rec);
  return rec;
}
// it made it back to a curb: off the "out" list
export function stored(rec) { const o = G.save.out || [], i = o.indexOf(o.find(r => r.id === rec.id)); if (i >= 0) o.splice(i, 1); }
// back to its own garage, else any garage with room, else it waits for you to decide
export function returnCar(rec) {
  stored(rec);
  const from = rec.from; delete rec.from;
  if (from && hasRoom(from)) { gar(from).push(rec); return from; }
  for (const id of ownedHomes()) if (hasRoom(id)) { gar(id).push(rec); return id; }
  (G.save.lost = G.save.lost || []).push(rec); return null;
}
export function returnAllOut() { for (const r of (G.save.out || []).slice()) returnCar(r); G.save.out = []; }
// selling a home: its cars move to your other homes (or wait for a decision)
export function evictGarage(id) { const cars = gar(id).splice(0); delete G.save.garages[id]; for (const r of cars) returnCar(r); }
// every car parked in any garage, for the swap choice
export function allParked() { const out = []; for (const id of ownedHomes()) gar(id).forEach((r, i) => out.push({ id, i, r })); return out; }
// old saves had one garage list: spread it over the homes you own
export function migrateGarage(s) {
  if (s.garages && !s.garage) return;
  s.garages = s.garages || {}; s.out = s.out || []; s.lost = s.lost || [];
  const old = s.garage || []; delete s.garage;
  const homes = Object.keys(s.homes || { crashpad: 0 }).sort((a, b) => (a === s.home ? -1 : b === s.home ? 1 : 0));
  for (const r of old) {
    const rec = Object.assign(newRec(r.type, r.color, r.owned), {});
    const id = homes.find(h => (s.garages[h] = s.garages[h] || []).length < HOMES[h].garage);
    if (id) s.garages[id].push(rec); else s.lost.push(rec);
  }
}
