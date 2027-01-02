// ATMs: move money between your cash and your stash, or smash them open. The ones on the street are built in city.js
// (CITY.atms); the one inside the mall is a normal breakable thing (smash.js). Also the job ATM SPREE.
import { burst } from './gfx.js';
import { CITY } from './city.js';
import { G, dist, dist2, irand, pick, clamp, fmt$ } from './state.js';
import { NAMES, TOOLS } from './config.js';
import { Snd } from './audio.js';
import { toast, setHeat, heatLevel, scare } from './world.js';
import { JOB_DEFS, MX, addMark, dropMark, obj, getAway, payOf } from './jobs.js';

const OUT_T = 300;   // a smashed one is out of order for 5 minutes
const spree = () => G.mission && G.mission.id === 'atms' && G.mission.stage === 0 ? G.mission : null;

// standing at one: what ACTION does
export function atmUse(A) {
  if (A.dead) return [{ label: 'OUT OF ORDER', pri: 2, fn: () => Snd.sfx('deny') }];
  if (heatLevel() >= 1) return [{ label: 'ATM: NOT WITH THE COPS ON YOU', pri: 2, fn: () => { Snd.sfx('deny'); toast('LOSE THE HEAT FIRST', '#ff6a6a'); } }];
  return [{ label: 'USE THE ATM', pri: 3.5, fn: () => G.onAtm && G.onAtm() }];
}
// it came open: what's inside is yours, and the bank knows
export function atmOpen(A) {
  const M = spree(), amt = M ? payOf(irand(200, 400)) : irand(200, 600);
  G.save.cash += amt; Snd.sfx('cash'); toast((M ? 'ATM ' + (M.n + 1) + ' OF ' + M.need : 'CRACKED THE ATM') + ' +' + fmt$(amt), '#7dff8a');
  if (G.onCrime) G.onCrime('mug');
  if (M) { M.n++; M.take += amt; setHeat(Math.max(G.heat, Math.min(4, M.n))); dropMark(M.marks.get(A)); M.marks.delete(A); if (M.n >= M.need) M.stage = 1; }
  else setHeat(Math.max(G.heat + 0.5, 1));
}
// hitting one on the street
function hit(dmg, x, y, z, by) {
  if (this.dead || by !== G.player) return;
  this.hp -= dmg; burst(x, y, z, 'spark', 6, 1.2); burst(x, y, z, 'debris', 4, 0.8, '#2f6f8a'); Snd.sfx('bump', 0.9); G.shake = Math.max(G.shake || 0, 0.1);
  for (const p of G.peds) if (p.kind === 'ped' && !p.dead && p.state !== 'flee' && dist2(p.x, p.z, x, z) < 120) scare(p, x, z);
  if (this.hp > 0) { this.shakeT = 0.25; return; }
  this.dead = true; this.until = G.t + OUT_T; this.ok.visible = false; this.bad.visible = true; this.ok.rotation.z = 0;
  burst(this.cx, 1.2, this.cz, 'glass', 14, 1.3); burst(this.cx, 0.8, this.cz, 'debris', 14, 1.3, '#7ab87a'); Snd.sfx('crash', 0.8); Snd.sfx('glass'); G.shake = 0.25;
  atmOpen(this);
}
const fix = A => { A.dead = false; A.hp = A.hpMax; A.ok.visible = true; A.bad.visible = false; };
// fixed again after a while, once you're not standing there watching
export function atmTick() {
  const pl = G.player;
  for (const A of CITY.atms) { if (!A.hit) A.hit = hit; if (A.dead && G.t > A.until && dist(pl.x, pl.z, A.x, A.z) > 45) fix(A); }
}

// ---------------------------------------------------------------- ATM SPREE (mid)
// Any 5 of the city's ATMs before the bank shuts them all off. Each one adds a star (up to 4). Lose the heat to get paid.
// Out of time: you're paid for the ones you hit.
const clock = t => Math.floor(Math.max(0, t) / 60) + ':' + String(Math.floor(Math.max(0, t) % 60)).padStart(2, '0');
const atms = {
  id: 'atms', giver: 'fixer',
  brief: () => [['fixer', pick(['Bank filled every ATM in town this morning. Crack five before they figure it out and shut them down. Bring something heavy.', 'ATMs. Five of them. Big hammer, fast car. When the bank catches on they all go dark, so don\'t sightsee.'])]],
  start(M) {
    for (const A of CITY.atms) fix(A);
    M.n = 0; M.need = Math.min(5, CITY.atms.length); M.take = 0; M.stage = 0; M.pay = payOf(3100); M.marks = new Map();
    for (const A of CITY.atms) M.marks.set(A, addMark(A.x, A.z));
    // time: the drive between the nearest ones, and a while at each
    let x = G.player.x, z = G.player.z, len = 0; const left = CITY.atms.slice();
    for (let k = 0; k < M.need; k++) { const d = q => Math.abs(q.x - x) + Math.abs(q.z - z); left.sort((a, b) => d(a) - d(b)); const q = left.shift(); len += d(q); x = q.x; z = q.z; }
    M.left = Math.round(clamp(len / 9 + M.need * 16 + 20, 150, 330));
    if (!TOOLS.some(k => G.save.weapons[k] && G.save.weapons[k].own)) toast('A BAT, CROWBAR OR SLEDGEHAMMER MAKES THIS A LOT FASTER', '#ffd23a');
  },
  update(M, dt) {
    if (M.stage === 0) {
      M.left -= dt;
      if (M.left <= 0) {
        for (const k of M.marks.values()) dropMark(k); M.marks.clear();
        if (!M.n) { MX.fail(M, 'TOO SLOW. THE BANK SHUT THEM ALL OFF'); return; }
        M.stage = 1; M.late = true; toast('TIME\'S UP. THE BANK SHUT THE REST OFF', '#ff6a6a'); Snd.sfx('alarm'); return;
      }
      obj(M, 'SMASH ATMS: ' + M.n + ' OF ' + M.need + ' · ' + clock(M.left)); return;
    }
    if (M.marks.size) { for (const k of M.marks.values()) dropMark(k); M.marks.clear(); }
    obj(M, heatLevel() ? 'LOSE THE HEAT' : 'DONE');
    const pay = Math.round(M.pay * M.n / M.need / 10) * 10;
    getAway(M, pay, { partial: M.late ? M.n + ' OF ' + M.need + ' ATMS' : null, rows: [['ATMS', M.n + ' OF ' + M.need], ['FROM THE MACHINES (ALREADY YOURS)', fmt$(M.take)], [NAMES.fixer + '\'S PAY', fmt$(pay)]], lines: [['fixer', M.late ? 'Not all of them. Still, somebody at that bank is crying.' : 'Five machines, one afternoon. Somebody at that bank is getting fired.']] });
  },
};
Object.assign(JOB_DEFS, { atms });

