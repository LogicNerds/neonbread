// COPS AND ROBBERS — Neon Bread Studios. Boot, main loop, screens, saving, missions.
import { THREE, R, initRenderer, resize, buildTextures, initFX, updateFX, clearDecals, setTimeOfDay, animMarker, makePerson, disposeGroup } from './gfx.js';
import { buildCity, CITY } from './city.js';
import { G, $, fmt$, isCoarse, clamp, dist2, lsGet, lsSet, pick } from './state.js';
import { NAMES, GORE_KEY, GAME_ID, WEAPONS, CLOTHES, BUY_CARS, CARS, CAR_COLORS, PRODUCT, ARMOR_PRICE, SKINS, HAIR_COLS, BASE_SHIRTS, EXTRA_SHIRTS, BASE_PANTS, EXTRA_PANTS, HAIR_M, HAIR_F, T } from './config.js';
import { Snd } from './audio.js';
import { In, initInput, pollInput, releaseLock, requestLock, resetTouchSticks, takeMenu } from './input.js';
import { updateWorld, manageSpawns, clearWorld, clearHeat, heatLevel, addCar, toast, HEAT, onHeatClear } from './world.js';
import { makePlayer, buildPlayerModel, updatePlayer, updateCamera, garageSpot, updateBuyers, exitCar } from './play.js';
import { MISSIONS, MX, cleanupMission, clearMarks } from './missions.js';
import { buildRooms, updateRoom, roomAI, roomHit, resetRoom } from './interior.js';
import { newSave, loadSave, writeSave, hasSave, signedIn } from './save.js';
import { show, hideScreens, menu, refresh, navMenus, say, choose, dialogOn, tickDialog, initDialog, initHud, resizeHud, drawHud, curScreen, drawPortrait } from './ui.js';

G.stats = {};
G.gore = lsGet(GORE_KEY) === 'low' ? 'low' : 'max';

// ---------------------------------------------------------------- boot
function boot() {
  initRenderer($('view'));
  buildTextures();
  buildCity();
  buildRooms();
  G.roomAI = roomAI; G.roomHit = roomHit;
  initFX();
  initInput();
  initHud();
  initDialog();
  layout();
  window.addEventListener('resize', layout);
  window.addEventListener('orientationchange', () => setTimeout(layout, 250));
  window.addEventListener('nb-sync', () => { if (G.mode === 'title') titleScreen(); });
  if (window.NBScores && window.NBScores.acct) window.NBScores.acct.onChange(() => { if (G.mode === 'title') titleScreen(); });
  MX.say = say; MX.choose = choose; MX.complete = completeMission; MX.fail = failMission;
  G.onWasted = () => over('wasted'); G.onBusted = () => over('busted');
  G.onEnterSafe = enterSafeHouse; G.autosave = autosave;
  // the title backdrop: a slow orbit over the city
  R.camera.position.set(0, 60, 120); R.camera.lookAt(0, 0, 0);
  titleScreen();
  $('loading').style.display = 'none';
  requestAnimationFrame(loop);
}
function layout() {
  resize(); resizeHud();
  const vw = window.innerWidth, vh = window.innerHeight, s = Math.min(vw / 1920, vh / 1080);
  $('stage').style.transform = `translate(-50%,-50%) scale(${s})`;
  $('rotate').classList.toggle('on', isCoarse() && vh > vw);
}

// ---------------------------------------------------------------- loop
let last = performance.now(), titleT = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  G.dt = dt;
  const playing = G.mode === 'play';
  pollInput(dt, !!(G.player && G.player.car));
  touchUi();
  if (G.mode === 'title' || G.mode === 'creator' || G.mode === 'safe' || G.mode === 'paused' || G.mode === 'over' || dialogOn()) navMenus();
  else takeMenu();
  tickDialog(dt);
  if (G.mode === 'title') {
    titleT += dt * 0.05;
    R.camera.position.set(Math.sin(titleT) * 105, 42, Math.cos(titleT) * 105); R.camera.lookAt(0, 0, 0);
  }
  if (G.mode === 'creator' || G.mode === 'safe') previewCam(dt);
  if (playing) {
    if (In.pauseE && !dialogOn()) pause();
    else if (!G.frozen && !dialogOn()) {
      G.t += dt;
      updatePlayer(dt);
      updateWorld(dt);
      if (G.inside) updateRoom(dt);
      manageSpawns(dt);
      updateBuyers(dt);
      if (G.mission && G.mission.def.update) G.mission.def.update(G.mission, dt);
      for (const k of G.markers) { animMarker(k.m, G.t); const pl = G.player, px = pl.car ? pl.car.x : pl.x, pz = pl.car ? pl.car.z : pl.z; k.m.userData.beam.visible = dist2(px, pz, k.x, k.z) > 25; }   // the beam hides when you're standing in it
    }
    if (G.player) updateCamera(dt);
  }
  if (!playing) { Snd.setEngine(false); }
  updateFX(playing && !G.frozen ? dt : 0);
  drawHud(dt);
  R.renderer.render(R.scene, R.camera);
}
// show/hide the phone controls
function touchUi() {
  const on = G.dev === 'touch' && G.mode === 'play' && !dialogOn() && G.player && !G.player.dead;
  $('touch').classList.toggle('on', !!on);
  if (on) {
    const car = !!G.player.car;
    $('touch').classList.toggle('car', car);
    $('tAction').querySelector('span').textContent = car ? 'EXIT' : 'ACTION';
  }
  document.body.classList.toggle('playing', G.mode === 'play');
}

// ---------------------------------------------------------------- preview camera (creator + safe house wardrobe)
function previewCam(dt) {
  const pl = G.player; if (!pl) return;
  pl.m.root.rotation.y += dt * 0.6;
  // stand in front of the safe house door, camera out on the street, character on the left of the screen
  const a = CITY.places.safehouse.a, nx = Math.sin(a), nz = Math.cos(a), tx = Math.cos(a), tz = -Math.sin(a);
  R.camera.position.set(pl.x + nx * 3.8 + tx * 1.3, 1.45, pl.z + nz * 3.8 + tz * 1.3);
  R.camera.lookAt(pl.x + tx * 1.3, 1.0, pl.z + tz * 1.3);
}

// ---------------------------------------------------------------- title
function titleScreen() {
  G.mode = 'title'; releaseLock();
  if (window.NBA) NBA.quit();
  Snd.setSiren(0, 0); Snd.setEngine(false);
  hideTouch();
  Snd.stopMusic();
  show('title');
  const has = hasSave();
  const items = [];
  if (has) items.push({ label: 'CONTINUE', action: continueGame });
  items.push({ label: 'NEW GAME', action: () => has ? confirmNew() : pickSide() });
  items.push({ label: () => signedIn() ? 'ACCOUNT' : 'SIGN IN', cls: 'alt', action: () => window.NBScores && window.NBScores.account({ game: GAME_ID, onClose: () => titleScreen() }) });
  items.push({ label: soundLabel, cls: 'alt', action: toggleSound });
  items.push({ label: goreLabel, cls: 'red', action: toggleGore });
  items.push({ label: 'EXIT TO ARCADE', cls: 'red', action: exitToArcade });
  menu('titleMenu', items);
  $('titleNote').innerHTML = signedIn() ? 'SIGNED IN. YOUR GAME SAVES TO YOUR ACCOUNT.' : has ? 'PLAYING AS A GUEST: YOUR SAVE LIVES ON THIS DEVICE ONLY.<br>SIGN IN SO YOU DON\'T LOSE IT.' : 'PLAYING AS A GUEST: SIGN IN TO KEEP YOUR SAVE ON ANY DEVICE.';
}
const soundLabel = () => 'SOUND: ' + (Snd.muted ? 'OFF' : 'ON');
const goreLabel = () => 'GORE: ' + (G.gore === 'low' ? 'LOW' : 'MAX');
function toggleSound() { Snd.setMuted(!Snd.muted); refreshAll(); }
function toggleGore() { G.gore = G.gore === 'low' ? 'max' : 'low'; lsSet(GORE_KEY, G.gore); refreshAll(); }
function refreshAll() { ['titleMenu', 'pauseMenu'].forEach(refresh); }
function exitToArcade() { if (window.NBA) NBA.quit(); location.href = location.origin + '/'; }
function confirmNew() {
  show('confirm');
  $('confirmMsg').innerHTML = 'START OVER?<br><br>THIS ERASES YOUR SAVED GAME' + (signedIn() ? ' ON EVERY DEVICE.' : '.');
  menu('confirmMenu', [{ label: 'YES, START OVER', cls: 'red', action: pickSide }, { label: 'NO', action: titleScreen }], { foc: 1, back: titleScreen });
}
function pickSide() {
  show('side');
  menu('sideMenu', [
    { label: 'ROBBERS', sub: 'START AT THE BOTTOM OF A LIFE OF CRIME', cls: 'red', action: () => startNew('robbers') },
    { label: 'COPS', sub: 'COMING SOON', dis: true },
    { label: 'BACK', cls: 'alt', action: titleScreen },
  ], { back: titleScreen });
}

// ---------------------------------------------------------------- new game: character creator
function startNew(track) {
  G.save = newSave(track); G.stats = {};
  setupWorld();
  creator(false);
}
function setupWorld() {
  resetRoom();
  clearWorld(); clearDecals(); clearMarks();
  setTimeOfDay(false);
  G.mission = null; G.heat = 0; G.t = 0; G.heatFloor = 0;
  const sh = CITY.places.safehouse;
  if (G.player) { R.scene.remove(G.player.m.root); disposeGroup(G.player.m.root); }
  makePlayer(sh.x, sh.z, sh.a);
  G.camYaw = sh.a + Math.PI; G.camPitch = 0.25;
}
// rows: left/right changes the value. wardrobe = the safe house version with bought items.
function creator(wardrobe) {
  G.mode = 'creator'; releaseLock();
  show('creator');
  const c = G.save.char, pl = G.player;
  const owned = id => !!G.save.clothes[id];
  pl.m.root.position.set(pl.x, 0.12, pl.z); pl.m.gun.visible = false;
  const cyc = (arr, v, d) => arr[(arr.indexOf(v) + d + arr.length) % arr.length];
  const shirts = () => owned('colors') ? BASE_SHIRTS.concat(EXTRA_SHIRTS) : BASE_SHIRTS;
  const pants = () => owned('colors') ? BASE_PANTS.concat(EXTRA_PANTS) : BASE_PANTS;
  const swatch = col => '<i class="sw" style="background:' + col + '"></i>';
  const rebuild = () => { buildPlayerModel(); pl.m.root.position.set(pl.x, 0.12, pl.z); pl.m.gun.visible = false; };
  const row = (name, get, set) => ({ label: () => name + ': ' + get(), left: () => { set(-1); rebuild(); }, right: () => { set(1); rebuild(); } });
  const items = [
    row('BODY', () => c.gender === 'f' ? 'FEMALE' : 'MALE', () => { c.gender = c.gender === 'f' ? 'm' : 'f'; c.hair = (c.gender === 'f' ? HAIR_F : HAIR_M)[0]; }),
    row('SKIN', () => swatch(c.skin), d => { c.skin = cyc(SKINS, c.skin, d); }),
    row('HAIR', () => c.hair.toUpperCase(), d => { c.hair = cyc(c.gender === 'f' ? HAIR_F : HAIR_M, c.hair, d); }),
    row('HAIR COLOR', () => swatch(c.hairCol), d => { c.hairCol = cyc(HAIR_COLS, c.hairCol, d); }),
    row('SHIRT', () => swatch(c.shirt), d => { c.shirt = cyc(shirts(), c.shirt, d); }),
    row('PANTS', () => swatch(c.pants), d => { c.pants = cyc(pants(), c.pants, d); }),
  ];
  if (wardrobe) {
    const slot = (name, key, opts) => { const list = [null].concat(opts.filter(owned)); if (list.length > 1) items.push(row(name, () => c[key] ? CLOTHES.find(x => x.id === c[key]).name : 'NONE', d => { c[key] = cyc(list, c[key] || null, d); })); };
    slot('TOP', 'top', ['hoodie', 'track', 'leather']);
    slot('HAT', 'hat', ['cap', 'beanie']);
    slot('FACE', 'face', ['shades']);
    slot('NECK', 'neck', ['chain']);
    items.push({ label: 'BUY CLOTHES', cls: 'alt', action: () => { buyClothes(); } });
    items.push({ label: 'DONE', action: () => { writeSave(); safeMenu(); } });
    $('creatorTitle').textContent = 'WARDROBE';
    $('creatorNote').textContent = 'BUY MORE IN "BUY CLOTHES". CASH: ' + fmt$(G.save.cash);
  } else {
    items.push({ label: 'HIT THE STREETS', action: () => { writeSave(); firstStart(); } });
    $('creatorTitle').textContent = 'WHO ARE YOU?';
    $('creatorNote').textContent = 'MORE CLOTHES UNLOCK WITH CASH AS YOU GO.';
  }
  menu('creatorMenu', items, { back: wardrobe ? () => { writeSave(); safeMenu(); } : titleScreen });
}
function buyClothes() {
  show('list');
  $('listTitle').textContent = 'CLOTHES';
  const items = CLOTHES.map(it => ({
    label: () => it.name + (G.save.clothes[it.id] ? ' (OWNED)' : '  ' + fmt$(it.price)),
    dis: !!G.save.clothes[it.id],
    action: () => { if (G.save.cash < it.price) { Snd.sfx('deny'); toastList('NOT ENOUGH CASH'); return; } G.save.cash -= it.price; G.save.clothes[it.id] = true; Snd.sfx('cash'); const slotKey = { top: 'top', hat: 'hat', face: 'face', neck: 'neck' }[it.slot]; if (slotKey) G.save.char[slotKey] = it.id; buildPlayerModel(); writeSave(); buyClothes(); },
  }));
  items.push({ label: 'BACK', cls: 'alt', action: () => creator(true) });
  menu('listMenu', items, { back: () => creator(true) });
  listInfo();
}
function firstStart() {
  say([
    ['narrator', NAMES.city + '. ' + NAMES.flats + '.'],
    ['narrator', 'Rent\'s due, your phone\'s cracked, and the only person returning your calls is ' + NAMES.fixer + '.'],
    ['fixer', 'You still want in? Come see me. Safe house is yours for now. Don\'t make me regret it.'],
  ], () => safeMenu());
  G.mode = 'safe'; hideScreens();
}
function continueGame() {
  G.save = loadSave(); G.stats = G.save.stats || {};
  setupWorld();
  const pos = G.save.pos;
  if (pos) { const pl = G.player; pl.x = pos.x; pl.z = pos.z; pl.a = pos.a || 0; G.camYaw = pl.a; startPlay(); toast('WELCOME BACK', '#ffffff'); }
  else safeMenu();
}

// ---------------------------------------------------------------- safe house
function enterSafeHouse() {
  if (G.mission) {
    if (G.mission.def.onEnterSafe && G.mission.def.onEnterSafe(G.mission)) return;
    toast('FINISH THE JOB FIRST (OR QUIT IT FROM PAUSE)', '#ffd23a'); return;
  }
  Snd.sfx('door');
  G.player.hp = 100; G.save.armor = Math.round(G.player.armor);
  writeSave();
  safeMenu();
}
function safeMenu() {
  G.mode = 'safe'; releaseLock(); hideTouch();
  resetRoom();
  if (G.player.car) exitCar(true);
  clearHeat();
  show('safe');
  const s = G.save, next = MISSIONS[s.mission];
  const sh = CITY.places.safehouse; G.player.x = sh.x; G.player.z = sh.z;
  G.player.m.root.visible = true; G.player.m.gun.visible = false;
  G.player.m.root.position.set(sh.x, 0.12, sh.z);
  $('safeStats').innerHTML = 'CASH <b>' + fmt$(s.cash) + '</b> &nbsp; REP <b>' + s.rep + '</b> &nbsp; CREW TRUST <b>' + s.crewTrust + '</b>' +
    (s.path === 'informant' ? ' &nbsp; <i>' + NAMES.rival + ' TRUST ' + s.copTrust + ' &nbsp; CREW SUSPICION ' + s.suspicion + '%</i>' : '') +
    '<br>WEED <b>' + s.product.weed + '</b> &nbsp; PILLS <b>' + s.product.pills + '</b> &nbsp; ARMOR <b>' + Math.round(G.player.armor) + '</b>';
  const items = [];
  if (next) items.push({ label: 'NEXT JOB: ' + next.title, sub: next.blurb, cls: 'red', action: () => startMission(s.mission) });
  else items.push({ label: 'MORE JOBS COMING SOON', sub: 'THE FIRST 5 JOBS ARE DONE. THE STREETS ARE STILL OPEN.', dis: true });
  items.push({ label: 'HIT THE STREETS', action: leaveSafe });
  items.push({ label: 'GUNS + AMMO', cls: 'alt', action: gunShop });
  items.push({ label: 'WARDROBE', cls: 'alt', action: () => creator(true) });
  items.push({ label: 'GARAGE (' + s.garage.length + '/3)', cls: 'alt', action: garage });
  items.push({ label: 'STASH: BUY PRODUCT', cls: 'alt', action: stash });
  if (s.path === 'informant') items.push({ label: 'CALL ' + NAMES.rival, cls: 'alt', action: callRival });
  items.push({ label: 'SAVE GAME', cls: 'alt', action: () => { writeSave(); savedNote('GAME SAVED'); } });
  items.push({ label: 'QUIT TO TITLE', cls: 'red', action: () => { writeSave(); titleScreen(); } });
  menu('safeMenu', items, { back: leaveSafe });
}
function savedNote(msg) { $('safeNote').textContent = msg + (signedIn() ? '' : ' (THIS DEVICE ONLY. SIGN IN TO KEEP IT)'); setTimeout(() => { if ($('safeNote')) $('safeNote').textContent = ''; }, 3500); }
function leaveSafe() {
  const sh = CITY.places.safehouse, pl = G.player;
  pl.x = sh.x + Math.sin(sh.a) * 1.2; pl.z = sh.z + Math.cos(sh.a) * 1.2; pl.a = sh.a;
  G.camYaw = sh.a; G.camPitch = 0.25;
  if (G.pendingCar) {
    const gs = garageSpot(), pc = G.pendingCar; G.pendingCar = null;
    for (const c of G.cars.slice()) if (dist2(c.x, c.z, gs.x, gs.z) < 16 && c !== pl.car) { c.x += 6; }
    addCar(pc.type, gs.x, gs.z, gs.a, { ai: 'parked', color: pc.color, owned: pc.owned });
  }
  Snd.sfx('door');
  startPlay();
}
function startPlay() {
  G.mode = 'play'; hideScreens(); G.frozen = false;
  Snd.unlock(); Snd.startMusic();
  if (window.NBA && !NBA.active()) NBA.start(GAME_ID, 'solo');
  if (G.dev === 'key') requestLock();
  resetTouchSticks();
}
function listInfo() { $('listInfo').innerHTML = 'CASH <b>' + fmt$(G.save.cash) + '</b>'; }
function toastList(m) { $('listNote').textContent = m; setTimeout(() => { $('listNote').textContent = ''; }, 2000); }
function gunShop(foc = 0) {
  show('list'); $('listTitle').textContent = 'GUNS + AMMO';
  const s = G.save, items = [];
  const buy = (i, price, fn) => { if (s.cash < price) { Snd.sfx('deny'); toastList('NOT ENOUGH CASH'); return; } s.cash -= price; fn(); Snd.sfx('cash'); writeSave(); gunShop(i); };
  for (const k of ['pistol', 'smg', 'shotgun']) {
    const W = WEAPONS[k], w = s.weapons[k];
    if (!w.own) { const i = items.length; items.push({ label: 'BUY ' + W.name + '  ' + fmt$(W.price), sub: W.ammoPack + ' ROUNDS INCLUDED', action: () => buy(i, W.price, () => { w.own = true; w.ammo += W.ammoPack; }) }); }
    else {
      const i = items.length;
      items.push({ label: W.name + ' AMMO +' + W.ammoPack + '  ' + fmt$(W.ammoPrice), sub: 'YOU HAVE ' + w.ammo, action: () => buy(i, W.ammoPrice, () => { w.ammo += W.ammoPack; }) });
      items.push({ label: 'SELL ' + W.name + '  +' + fmt$(Math.round(W.price / 2)), cls: 'red', action: () => { w.own = false; w.ammo = 0; s.cash += Math.round(W.price / 2); Snd.sfx('cash'); if (G.player.weapon === k) G.player.weapon = 'fists'; writeSave(); gunShop(i); } });
    }
  }
  const ai = items.length;
  items.push({ label: 'BODY ARMOR  ' + fmt$(ARMOR_PRICE), sub: 'ARMOR ' + Math.round(G.player.armor) + '/100', dis: G.player.armor >= 100, action: () => buy(ai, ARMOR_PRICE, () => { G.player.armor = 100; s.armor = 100; }) });
  items.push({ label: 'BACK', cls: 'alt', action: safeMenu });
  menu('listMenu', items, { back: safeMenu, foc });
  listInfo();
}
function garage() {
  show('list'); $('listTitle').textContent = 'GARAGE';
  const s = G.save, items = [];
  s.garage.forEach((g, i) => items.push({ label: 'TAKE THE ' + CARS[g.type].name, sub: G.pendingCar === g ? 'WAITING OUTSIDE' : (g.owned ? 'BOUGHT' : 'STOLEN'), action: () => { G.pendingCar = g; s.garage.splice(i, 1); writeSave(); toastList('IT\'S OUT FRONT'); garage(); } }));
  if (!s.garage.length) items.push({ label: 'EMPTY. DRIVE A CAR INTO THE GARAGE NEXT DOOR TO KEEP IT', dis: true });
  for (const t of BUY_CARS) items.push({ label: 'BUY ' + CARS[t].name + '  ' + fmt$(CARS[t].price), cls: 'alt', action: () => {
    if (s.garage.length >= 3) { toastList('GARAGE FULL'); Snd.sfx('deny'); return; }
    if (s.cash < CARS[t].price) { toastList('NOT ENOUGH CASH'); Snd.sfx('deny'); return; }
    s.cash -= CARS[t].price; s.garage.push({ type: t, color: pick(CAR_COLORS), owned: true }); Snd.sfx('cash'); writeSave(); garage();
  } });
  items.push({ label: 'BACK', cls: 'alt', action: safeMenu });
  menu('listMenu', items, { back: safeMenu });
  listInfo();
}
function stash() {
  show('list'); $('listTitle').textContent = 'STASH';
  const s = G.save, items = [];
  for (const k of ['weed', 'pills']) {
    const P = PRODUCT[k];
    for (const n of [1, 5]) items.push({ label: 'BUY ' + n + ' ' + P.name + '  ' + fmt$(P.buy * n), sub: 'YOU HAVE ' + s.product[k] + '. SELLS FOR ' + fmt$(P.sell[0]) + '-' + fmt$(P.sell[1]) + ' ON CORNERS', action: () => {
      if (s.cash < P.buy * n) { toastList('NOT ENOUGH CASH'); Snd.sfx('deny'); return; }
      s.cash -= P.buy * n; s.product[k] += n; Snd.sfx('cash'); writeSave(); stash();
    } });
  }
  items.push({ label: 'BACK', cls: 'alt', action: safeMenu });
  menu('listMenu', items, { back: safeMenu });
  listInfo();
  $('listNote').textContent = 'BUYERS HANG OUT ON CORNERS IN DAYLIGHT. DOWNTOWN PAYS MORE.';
}
function callRival() {
  show('list'); $('listTitle').textContent = 'CALL ' + NAMES.rival;
  const s = G.save, items = [];
  const ready = !(s.tipT > Date.now());
  items.push({ label: 'TIP OFF A STASH HOUSE  +$250', sub: ready ? NAMES.rival + ' TRUST +10, CREW SUSPICION +12%' : 'HE NEEDS TIME TO ACT ON THE LAST ONE', dis: !ready, action: () => {
    s.cash += 250; s.copTrust = Math.min(100, s.copTrust + 10); s.suspicion = Math.min(100, s.suspicion + 12); s.tipT = Date.now() + 3 * 60 * 1000;
    Snd.sfx('cash'); writeSave();
    say([['rival', pick(['Good. Keep your head down.', 'That\'ll do. For now.', 'You\'re useful. Don\'t get cocky.'])]].concat(s.suspicion >= 60 ? [['narrator', 'The crew has been quiet around you lately.']] : []), callRival);
  } });
  items.push({ label: 'WEAR A WIRE ON THE NEXT JOB', sub: 'COMES WITH THE NEXT BATCH OF JOBS', dis: true });
  items.push({ label: 'BACK', cls: 'alt', action: safeMenu });
  menu('listMenu', items, { back: safeMenu });
  $('listInfo').innerHTML = NAMES.rival + ' TRUST <b>' + s.copTrust + '</b> &nbsp; CREW SUSPICION <b>' + s.suspicion + '%</b>';
}

// ---------------------------------------------------------------- saving
function autosave(why) {
  if (G.mission) return;
  writeSave(G.player && !G.player.car && !G.inside ? { x: G.player.x, z: G.player.z, a: G.player.a } : null);
  toast('AUTOSAVED' + (why ? ': ' + why : ''), '#a8c8ff');
  if (!signedIn()) toast('SAVED ON THIS DEVICE ONLY. SIGN IN TO KEEP IT', '#bbbbbb');
}

// ---------------------------------------------------------------- pause
function pause() {
  G.mode = 'paused'; releaseLock(); hideTouch(); resetTouchSticks();
  Snd.setEngine(false); Snd.setSiren(0, 0);   // updateHeat turns the siren back on after RESUME
  show('pause');
  const canSave = !G.mission && heatLevel() === 0 && !G.player.car && !G.inside;
  const items = [
    { label: 'RESUME', action: resume },
    { label: 'SAVE GAME', sub: G.mission ? 'NOT DURING A JOB' : G.inside ? 'NOT INSIDE A STORE' : heatLevel() ? 'LOSE THE HEAT FIRST' : G.player.car ? 'GET OUT OF THE CAR FIRST' : '', dis: !canSave, action: () => { writeSave({ x: G.player.x, z: G.player.z, a: G.player.a }); $('pauseNote').textContent = 'GAME SAVED' + (signedIn() ? '' : ' (THIS DEVICE ONLY. SIGN IN TO KEEP IT)'); } },
  ];
  if (G.mission) items.push({ label: 'QUIT THIS JOB', cls: 'red', action: () => { quitMission(); } });
  items.push({ label: soundLabel, cls: 'alt', action: toggleSound });
  items.push({ label: goreLabel, cls: 'red', action: toggleGore });
  items.push({ label: () => signedIn() ? 'ACCOUNT' : 'SIGN IN', cls: 'alt', action: () => window.NBScores && window.NBScores.account({ game: GAME_ID, onClose: () => pause() }) });
  items.push({ label: 'QUIT TO TITLE', cls: 'red', action: () => { if (G.mission) quitMission(true); titleScreen(); } });
  items.push({ label: 'EXIT TO ARCADE', cls: 'red', action: exitToArcade });
  menu('pauseMenu', items, { back: resume });
  $('pauseNote').textContent = G.mission ? 'JOB: ' + G.mission.def.title : '';
  $('pauseHelp').innerHTML = helpText();
}
function helpText() {
  if (G.dev === 'touch') return 'LEFT SIDE: DRAG TO MOVE / STEER &nbsp; RIGHT SIDE: DRAG TO LOOK, HOLD TO DRIVE<br>SHOOT AUTO-AIMS. ACTION GETS IN CARS, MUGS, ROBS, SELLS.';
  if (G.dev === 'pad') return 'L STICK MOVE &nbsp; R STICK LOOK &nbsp; R2 SHOOT (DRIVING: R2 GAS, L2 BRAKE, R1 SHOOT)<br>CROSS ACTION &nbsp; TRIANGLE SWITCH GUN &nbsp; OPTIONS PAUSE';
  return 'WASD MOVE / DRIVE &nbsp; MOUSE LOOK &nbsp; CLICK SHOOT &nbsp; E ACTION &nbsp; Q SWITCH GUN<br>SPACE HANDBRAKE &nbsp; ESC PAUSE';
}
function resume() { G.mode = 'play'; hideScreens(); if (G.dev === 'key') requestLock(); }
function hideTouch() { $('touch').classList.remove('on'); }

// ---------------------------------------------------------------- missions
let snapshot = null;
function startMission(i) {
  const def = MISSIONS[i]; if (!def) return;
  snapshot = JSON.stringify(G.save);
  const M = { def, i, owned: [], objective: '', stage: 0, t: 0 };
  M.actions = () => def.actions ? def.actions(M) : [];
  M.onEnterCar = c => def.onEnterCar && def.onEnterCar(M, c);
  M.onExitCar = c => def.onExitCar && def.onExitCar(M, c);
  G.mission = M;
  G.mode = 'safe'; hideScreens();
  say([['narrator', 'JOB ' + (i + 1) + ': ' + def.title]].concat(def.brief), () => {
    leaveSafe();
    def.start(M);
  });
}
function completeMission(M, res) {
  if (G.mission !== M || M.ended) return;
  M.ended = true;
  const s = G.save;
  if (res.cash) s.cash += res.cash;
  if (res.rep) s.rep += res.rep;
  if (res.crewTrust) s.crewTrust = Math.min(100, s.crewTrust + res.crewTrust);
  if (res.product) for (const k in res.product) s.product[k] += res.product[k];
  s.mission = Math.max(s.mission, M.i + 1);
  Snd.sfx('clear');
  const finish = () => {
    cleanupMission(M); G.mission = null; clearHeat();
    if (G.player.car) exitCar(true);
    const atSafe = M.def.id === 'crossroads' || M.def.onEnterSafe;
    writeSave(atSafe ? null : { x: G.player.x, z: G.player.z, a: G.player.a });
    G.mode = 'over'; releaseLock(); hideTouch();
    show('result');
    $('resTitle').textContent = res.title || 'JOB DONE';
    $('resTitle').className = 'endTitle gold';
    $('resMsg').innerHTML = M.def.title + (M.i === MISSIONS.length - 1 ? '<br><br>THAT\'S THE FIRST 5 JOBS. MORE COMING SOON.' : '');
    $('resStats').innerHTML = row('PAID', res.cash || res.paid ? fmt$(res.cash || res.paid) : '-') + row('REP', '+' + (res.rep || 0)) + (res.product ? Object.entries(res.product).map(([k, v]) => row(PRODUCT[k].name, '+' + v)).join('') : '') + row('CASH', fmt$(s.cash)) + (res.path ? row('PATH', res.path === 'informant' ? 'INFORMANT' : 'STRAIGHT CRIMINAL') : '') + (signedIn() ? '' : '<div class="row dim">AUTOSAVED ON THIS DEVICE ONLY</div>');
    const items = [{ label: atSafe ? 'BACK TO THE SAFE HOUSE' : 'KEEP PLAYING', action: () => { if (atSafe) safeMenu(); else startPlay(); } }];
    if (!signedIn()) items.push({ label: 'SIGN IN TO KEEP YOUR SAVE', cls: 'alt', action: () => window.NBScores && window.NBScores.account({ game: GAME_ID, reason: 'SIGN IN SO YOUR GAME FOLLOWS YOU TO EVERY DEVICE. GUEST SAVES LIVE ON THIS DEVICE ONLY.', onClose: () => { if (atSafe) safeMenu(); else startPlay(); } }) });
    menu('resMenu', items);
  };
  if (res.lines && res.lines.length) say(res.lines, finish); else finish();
}
const row = (a, b) => '<div class="row"><span>' + a + '</span><span>' + b + '</span></div>';
function failMission(M, reason, title) {
  if (G.mission !== M || M.ended) return;
  M.ended = true;
  Snd.sfx('fail');
  G.mode = 'over'; releaseLock(); hideTouch();
  show('result');
  $('resTitle').textContent = title || 'JOB FAILED'; $('resTitle').className = 'endTitle red';
  $('resMsg').textContent = reason;
  $('resStats').innerHTML = row('JOB', M.def.title);
  menu('resMenu', [{ label: 'RETRY', action: () => retryMission(M) }, { label: 'QUIT THE JOB', cls: 'red', action: () => { quitMission(); } }]);
}
function resetAfterJob() {
  resetRoom();
  if (G.player.car) exitCar(true);
  clearWorld(); clearDecals();
  G.player.dead = false; G.player.hp = 100; G.player.m.body.rotation.x = 0; G.player.m.root.visible = true;
}
function retryMission(M) {
  cleanupMission(M); G.mission = null;
  if (snapshot) G.save = JSON.parse(snapshot);
  resetAfterJob();
  G.player.armor = G.save.armor || 0;
  startMission(M.i);
}
function quitMission(silent) {
  const M = G.mission; if (!M) return;
  cleanupMission(M); G.mission = null;
  if (snapshot) G.save = JSON.parse(snapshot);
  resetAfterJob();
  if (!silent) safeMenu();
}

// ---------------------------------------------------------------- wasted / busted
function over(kind) {
  const pl = G.player; if (pl.dead || G.mode !== 'play') return;
  pl.dead = true;
  if (pl.car) exitCar(true);
  Snd.sfx('fail');
  if (kind === 'wasted') { pl.m.body.rotation.x = -Math.PI / 2; pl.m.body.position.y = 0.15; }
  G.hud.fade = 0.6;
  setTimeout(() => {
    G.hud.fade = 0;
    if (G.mission) { const M = G.mission; failMission(M, kind === 'wasted' ? 'YOU DIED. TRY IT AGAIN.' : NAMES.rival + ' WOULD LIKE A WORD. TRY IT AGAIN.', kind === 'wasted' ? 'WASTED' : 'BUSTED'); return; }
    G.mode = 'over'; releaseLock(); hideTouch();
    show('result');
    $('resTitle').textContent = kind === 'wasted' ? 'WASTED' : 'BUSTED'; $('resTitle').className = 'endTitle red';
    $('resMsg').textContent = kind === 'wasted' ? 'YOU WAKE UP BACK AT THE SAFE HOUSE.' : 'A FEW HOURS IN A CELL. ' + NAMES.boss + '\'S LAWYER GETS YOU OUT.';
    $('resStats').innerHTML = row('HEAT', 'CLEARED');
    menu('resMenu', [{ label: 'BACK TO THE SAFE HOUSE', action: () => { resetAfterJob(); safeMenu(); } }]);
  }, 1600);
}

// ---------------------------------------------------------------- go
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
window.__CR = { G, R, CITY };
void THREE; void makePerson; void clamp; void T; void HEAT; void onHeatClear; void curScreen; void takeMenu; void snapshot;
