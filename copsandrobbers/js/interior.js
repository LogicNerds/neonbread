// Store interiors: walk through the door and a real 3D room loads (same camera and controls).
// Corner stores have a clerk and customers; bigger places add armed security guards.
// The clerk can hit the alarm or pull a shotgun, customers run / cower / play hero, and you can
// rob the register, the shelves and the customers.
import { THREE, R, MB, VS, TEX, tileTex, setInside, setHandsUp } from './gfx.js';
import { frame, faceOf, PIECES, shopCounter, register, backShelf, aisle, cooler, oven, prepTable, crates, shopWindow, glow, shade, tube } from './furniture.js';
import { homeTex } from './home.js';
import { addCol, pushOut, rayHit } from './city.js';
import { G, rand, irand, pick, clamp, dist, dist2, angWrap, angTo, fmt$ } from './state.js';
import { NAMES, SKINS, HAIR_COLS, BUSINESSES, FOOD, HOSPITAL_PRICE, ROB_BIZ, isGun, TOOLS, theName } from './config.js';
import { addProp, showProps, hideProps, updateSmash } from './smash.js';
import { level } from './economy.js';
import { clearHomeRoom } from './home.js';
import { In } from './input.js';
import { Snd } from './audio.js';
import { addPerson, fillLot, removePerson, randomLook, COP_LOOK, crime, setHeat, heatLevel, hurtPlayer, fire, toast, dropCash, HEAT } from './world.js';

const fwd = a => [Math.sin(a), Math.cos(a)];

// ---------------------------------------------------------------- the rooms (built once, far outside the city)
// Each room: origin (ox, oz), size, door on the +z wall. Positions below are local to the origin.
export const ROOMS = {
  store: {
    ox: 700, oz: 0, w: 16, d: 12, name: 'DAY N NITE',
    clerk: [-1, -4.8], counter: [-4, -4.2, 2, -3.4], register: [-1, -3.4],
    shelves: [[-4.2, 0, -3.2, 3.6], [3.2, 0, 4.2, 3.6], [-7.7, -3, -7.1, 4.5], [7.1, -3, 7.7, 4.5]],
    loot: [[-2.6, 1.8], [2.6, 1.8], [-6.4, 2.5], [6.4, 2.5]],
    walk: [[-5.5, 1], [-1.5, 2.2], [1.5, 2.2], [5.5, 1], [-1.2, -1.8], [1.6, -2], [0, 3.8], [-5.5, -2], [5.5, -2]],
    guardSpots: [[5.8, -4.6]],
  },
  pharmacy: {
    ox: 780, oz: 0, w: 22, d: 16, name: 'PHARMACY',
    clerk: [0, -6.6], counter: [-6, -5.8, 6, -5], register: [-3, -5],
    shelves: [[-7.5, -2, -6.5, 4.5], [-1.8, -2, -0.8, 4.5], [0.8, -2, 1.8, 4.5], [6.5, -2, 7.5, 4.5], [-10.7, -4, -10.1, 6.5], [10.1, -4, 10.7, 6.5]],
    loot: [[-5.7, 1.5], [-2.6, 2], [2.6, 2], [5.7, 1.5]],
    stock: [4.5, -4.4],                               // behind-the-counter stock for the After Hours job
    walk: [[-4.2, 0], [4.2, 0], [-4.2, 5.5], [4.2, 5.5], [-9, -3], [9, -3], [0, -3.6], [0, 6]],
    guardSpots: [[-8.5, -4.5], [8.5, 5.5]],
    guardRoute: [[-8.6, -3.6], [8.6, -3.6], [8.6, 6.2], [-8.6, 6.2]],
  },
  // businesses you can buy (or rob while somebody else owns them)
  laundromat: {
    ox: 860, oz: 0, w: 16, d: 12, name: 'LAUNDROMAT', wall: '#dce8f0', shirt: '#2a6ab8', back: 'shelf', backCols: ['#2a7ad8', '#e8e8e8', '#ff8a2a', '#4aa84a'],
    clerk: [-4.5, -4.8], counter: [-7, -4.2, -2, -3.4], register: [-4.5, -3.4],
    shelves: [],
    fixtures: [[0.5, -5.9, 7.9, -4.9, 'washer'], [7, -3.4, 7.9, 4.6, 'washer'], [-1.2, -0.6, 2.4, 0.6, 'washer'], [-7.9, 0.5, -7.3, 4.8, 'chairs'], [-5.6, 1.4, -3.8, 3.2, 'table']],
    loot: [[2, -4.1, 'BREAK OPEN A COIN BOX'], [6.1, 1.6, 'BREAK OPEN A COIN BOX'], [0.6, 1.4, 'BREAK OPEN A COIN BOX'], [-4.7, 4, 'GRAB SOMEBODY\'S LAUNDRY BAG']],
    walk: [[-5, -1.5], [-1, -2.6], [3, -2.8], [5, 0], [4.5, 3.5], [-2, 3], [0, 4.4], [-6, 0]],
    guardSpots: [[5.5, 4.5]],
  },
  carwash: {
    ox: 940, oz: 0, w: 16, d: 12, name: 'CAR WASH', wall: '#e0eaf4', shirt: '#1a8ac8', back: 'window',
    clerk: [0, -4.8], counter: [-3, -4.2, 3, -3.4], register: [1.5, -3.4],
    shelves: [[3.8, 1, 4.6, 4.4]],
    fixtures: [[-7.9, -1.5, -7.1, 4.6, 'chairs'], [6.9, -3, 7.9, -1.8, 'vending'], [6.9, -0.6, 7.9, 0.6, 'vending'], [-4.6, -1, -2.6, 0.6, 'table']],
    loot: [[6.2, -2.4, 'BREAK INTO THE VENDING MACHINE'], [6.2, 0, 'BREAK INTO THE VENDING MACHINE'], [3.1, 2.6, 'GRAB STUFF OFF THE SHELF']],
    walk: [[-5.5, 2], [-1, 1.5], [1.5, -1.8], [-1.5, -2], [5.5, 3], [0, 4.2], [-5.5, -2.5]],
    guardSpots: [[-5.8, -4.6]],
  },
  pizza: {
    ox: 1020, oz: 0, w: 14, d: 12, name: 'CHECKER\'S PIZZA', wall: '#f0dcc0', shirt: '#c81e1e', hat: 'cap', back: 'oven',
    clerk: [-1.5, -4.5], counter: [-5, -3.6, 5, -2.8], register: [-1.5, -2.8],
    shelves: [],
    fixtures: [[-5.8, -0.6, -4, 0.8, 'table'], [-0.9, 0, 0.9, 1.4, 'table'], [4, -0.6, 5.8, 0.8, 'table'], [-5.8, 2.8, -4, 4.2, 'table'], [4, 2.8, 5.8, 4.2, 'table']],
    loot: [[3.8, -2, 'GRAB THE TIP JAR'], [1.7, 0.7, 'GRAB A WALLET OFF A TABLE']],
    walk: [[-3, -1.6], [2.4, -1.6], [-2.6, 2.2], [2.6, 2.2], [0, 4.2], [-6, 1.8], [6, 1.8]],
    guardSpots: [[5.6, -1.8]],
  },
  diner: {
    ox: 1100, oz: 0, w: 16, d: 12, name: 'ROSE\'S CAFE', wall: '#f0e8d8', shirt: '#1a8a9a', back: 'shelf', backCols: ['#e8e8e8', '#c81e1e', '#e8c030', '#7a4a2a'],
    clerk: [-2, -4.8], counter: [-6, -4.2, 3, -3.4], register: [-2, -3.4],
    shelves: [],
    fixtures: [[-7.9, -1.4, -6.5, 0.4, 'table'], [-7.9, 1.6, -6.5, 3.4, 'table'], [6.5, -1.4, 7.9, 0.4, 'table'], [6.5, 1.6, 7.9, 3.4, 'table'], [-0.9, 0.2, 0.9, 1.6, 'table']],
    loot: [[4.2, -2.6, 'GRAB THE TIP JAR'], [5.7, 2.5, 'GRAB A WALLET OFF A TABLE']],
    walk: [[-4, -2], [1.5, -2.2], [-4.8, 1.5], [4.6, 0], [0, 3.4], [-3, 4.2], [3.5, 4]],
    guardSpots: [[5.8, -4.2]],
  },
  taco: {
    ox: 1180, oz: 0, w: 14, d: 10, name: 'TACO SPOT', wall: '#f4e0a0', shirt: '#2a8a3a', back: 'oven',
    clerk: [-1, -3.8], counter: [-4.5, -3.2, 4.5, -2.4], register: [-1, -2.4],
    shelves: [],
    fixtures: [[-6.8, -0.4, -5.2, 1, 'table'], [5.2, -0.4, 6.8, 1, 'table'], [-0.8, 0.4, 0.8, 1.8, 'table']],
    loot: [[3.6, -1.7, 'GRAB THE TIP JAR']],
    walk: [[-3, -1.2], [2.6, -1.2], [-3.4, 2.4], [3.4, 2.4], [0, 3.2]],
    guardSpots: [[5.6, -1.6]],
  },
  hospital: {
    ox: 1260, oz: 0, w: 20, d: 14, name: 'HOSPITAL', wall: '#eef2f4', shirt: '#4aa8c8', back: 'none', noRob: true,
    clerk: [0, -5.6], counter: [-4, -5, 4, -4.2], register: [0, -4.2],
    shelves: [],
    fixtures: [[-9.9, -3, -9.1, 5.4, 'chairs'], [9.1, -3, 9.9, 5.4, 'chairs'], [-4.6, 0.6, 4.6, 1.4, 'chairs'], [7.4, -6.9, 8.4, -5.7, 'vending']],
    loot: [],
    walk: [[-6, -2.4], [6, -2.4], [-6, 3], [6, 3], [0, 3.6], [-2.5, -2.6], [2.5, -2.6]],
    guardSpots: [[-7.8, -5.6]],
  },
  pawn: {
    ox: 1340, oz: 0, w: 14, d: 10, name: 'PAWN SHOP', wall: '#e0d0b0', shirt: '#3a3a40', back: 'shelf', backCols: ['#e8c030', '#c8c8d0', '#7a4a2a', '#2a2a2e', '#c81e1e'],
    clerk: [0, -3.8], counter: [-4, -3.2, 4, -2.4], register: [0, -2.4],
    shelves: [[-6.6, -2.4, -5.8, 3.6], [5.8, -2.4, 6.6, 3.6], [-2, 0.4, 2, 1.2]],
    fixtures: [],
    loot: [[-5.2, 0.6, 'GRAB A GUITAR'], [5.2, 0.6, 'GRAB A GOLD WATCH'], [0, 1.8, 'GRAB THE JEWELRY CASE']],
    walk: [[-3.5, -1.2], [3.5, -1.2], [-3.5, 2.8], [3.5, 2.8], [0, 3.4]],
    guardSpots: [[5, -2]],
  },
  autobody: {
    ox: 1420, oz: 0, w: 16, d: 12, name: 'AUTO BODY', wall: '#d8d8d0', shirt: '#ff8a1a', back: 'window',
    clerk: [0, -4.8], counter: [-3, -4.2, 3, -3.4], register: [1.5, -3.4],
    shelves: [[4, 1, 4.8, 4.4]],
    fixtures: [[-7.9, -1.5, -7.1, 4.6, 'chairs'], [6.9, -3, 7.9, -1.8, 'vending'], [-4.6, -1, -2.6, 0.6, 'table']],
    loot: [[6.2, -2.4, 'BREAK INTO THE VENDING MACHINE'], [3.3, 2.6, 'GRAB STUFF OFF THE SHELF'], [-3.6, 1.2, 'GRAB THE CASH BOX']],
    walk: [[-5.5, 2], [-1, 1.5], [1.5, -1.8], [-1.5, -2], [5.5, 3], [0, 4.2]],
    guardSpots: [[-5.8, -4.6]],
  },
  golf: {
    ox: 1500, oz: 0, w: 18, d: 12, name: 'SNOOTY CANYON GOLF CLUB', wall: '#e8e0c8', shirt: '#1a4a2a', back: 'shelf', backCols: ['#7a4a2a', '#e8c030', '#2a5a2a', '#c8c8c8'],
    clerk: [-3, -4.8], counter: [-7, -4.2, 1, -3.4], register: [-3, -3.4],
    shelves: [],
    fixtures: [[3, -1, 5, 0.6, 'table'], [6.4, -1, 8.4, 0.6, 'table'], [3, 2.4, 5, 4, 'table'], [6.4, 2.4, 8.4, 4, 'table'], [-8.9, 0.5, -8.1, 4.8, 'chairs']],
    loot: [[4, 1.4, 'GRAB A WALLET OFF A TABLE'], [7.4, 1.4, 'GRAB A ROLEX OFF A TABLE'], [2.2, -3.6, 'GRAB THE TIP JAR']],
    walk: [[-5, -1.8], [0, -1.8], [-3, 2], [1.5, 4.4], [6, 5], [-6, 4.4]],
    guardSpots: [[7.6, -4.6]],
  },
  nightclub: {
    ox: 1600, oz: 0, w: 22, d: 16, name: 'NIGHTCLUB', wall: '#3a2a4a', shirt: '#1a1a1a', back: 'shelf', backCols: ['#ff3ad8', '#3ad8ff', '#e8c030', '#e8e8e8'], dark: true,
    clerk: [0, -6.8], counter: [-6, -6.2, 6, -5.4], register: [0, -5.4],
    shelves: [],
    fixtures: [[-4, -2, 4, 4, 'floor'], [-10.4, -3, -9, -1.4, 'table'], [-10.4, 1, -9, 2.6, 'table'], [9, -3, 10.4, -1.4, 'table'], [9, 1, 10.4, 2.6, 'table'], [-10.9, 4, -10.1, 7.4, 'chairs'], [10.1, 4, 10.9, 7.4, 'chairs']],
    loot: [[-8.4, -0.8, 'GRAB A WALLET OFF A TABLE'], [8.4, -0.8, 'GRAB A WALLET OFF A TABLE'], [5.2, -4.8, 'GRAB THE TIP JAR']],
    walk: [[-2.5, -1], [2.5, -1], [-2.5, 3], [2.5, 3], [0, 1], [-7, 5], [7, 5], [-7, -4], [7, -4]],
    guardSpots: [[-8.6, 6.4], [8.6, 6.4]],
  },
  bank: {
    ox: 1700, oz: 0, w: 24, d: 16, name: 'FIRST BANK', wall: '#f0ece0', shirt: '#1a2a4a', back: 'none',
    clerk: [-3, -6.6], counter: [-8, -6, 8, -5.2], register: [-3, -5.2],
    shelves: [],
    fixtures: [[-11.9, -2, -11.1, 5.6, 'chairs'], [11.1, 2, 11.9, 6.6, 'chairs'], [-3, 1, 3, 1.8, 'chairs']],
    loot: [[-6, 2.4, 'GRAB A WALLET'], [6, 3.2, 'GRAB A WALLET']],
    vault: [10.2, -6.8],    // the vault door, behind the teller line at the right
    walk: [[-6, -3.6], [0, -3.6], [6, -3.6], [-8, 2], [8, 0], [0, 4.6], [-4, 6.2], [4, 6.2]],
    guardSpots: [[-10, -3.8], [9.6, 4.8]],
  },
  // a rival crew's stash house (STASH HOUSE job): crates, a table with the product, guards on a route
  stash: {
    ox: 1900, oz: 0, w: 22, d: 16, name: 'STASH HOUSE', wall: '#8a8a80', back: 'bare', crates: true, noRob: true, dark: true,
    clerk: [0, -6.6], counter: [-3, -5.6, 3, -4.8], register: [0, -4.8],
    shelves: [[-9, -6, -7.4, -2], [7.4, -6, 9, -2], [-4.5, 1, -3, 4.5], [3, 1, 4.5, 4.5], [-10, 3, -8.6, 6.5]],
    fixtures: [[-1.2, -0.4, 1.2, 0.8, 'table']],
    loot: [],
    stock: [0, -3.8],
    walk: [[0, 0]],
    guardSpots: [[-7, -2.2], [7, -2.2], [7, 2.6], [-7, 2.6]],
    guardRoute: [[-7, -2.2], [7, -2.2], [7, 2.6], [-7, 2.6]],
  },
  // a Canyon Crest estate at night (MANSION BURGLARY): couches, a dining table, bookcases, two paintings and a wall safe
  mansion: {
    ox: 2000, oz: 0, w: 26, d: 18, name: 'THE ESTATE', wall: '#f4ecd8', back: 'bare', noRob: true, noRegister: true, dark: true,
    clerk: [0, -7.6], counter: [-12, -8.4, -8, -7.6], register: [-10, -7.6],
    shelves: [[-12.6, -4, -12, 2], [12, -4, 12.6, 2]],
    fixtures: [[-7, 1.5, -3, 2.5, 'couch'], [3, 1.5, 7, 2.5, 'couch'], [-2, -4.5, 2, -2.5, 'table'], [-1.5, 4, 1.5, 5, 'couch']],
    loot: [],
    safe: [8, -8.3],
    art: [[-5, -8.95], [3, -8.95]],
    walk: [[0, 0]],
    guardSpots: [[-9, -5.5], [9, 5], [9, -5.5]],
    guardRoute: [[-9, -5.5], [9, -5.5], [9, 5.5], [-9, 5.5]],
  },
  // the golf club's back room (THE CARD GAME): a poker table, a little bar, two bodyguards
  cardroom: {
    ox: 2100, oz: 0, w: 16, d: 12, name: 'THE BACK ROOM', wall: '#4a2e2a', back: 'bare', noRob: true, noRegister: true,
    clerk: [-5, -5.2], counter: [-7.4, -5.6, -3, -4.8], register: [-5, -4.8],
    shelves: [],
    fixtures: [[-2, -1.4, 2, 1.4, 'felt']],
    loot: [],
    seats: [[-2.7, 0], [2.7, 0], [0, -2.1], [0, 2.1]],
    walk: [[0, 3.5]],
    guardSpots: [[-6.6, -3.6], [6.6, -3.6], [6.6, 3]],
  },
  // the downtown jewelry store (JEWELRY STORE job): glass cases down the middle and along the walls
  jewelry: {
    ox: 2200, oz: 0, w: 18, d: 12, name: 'JEWELRY STORE', wall: '#f4f0f8', back: 'bare', shirt: '#1a1a2a', noRob: true,
    clerk: [0, -4.8], counter: [-4, -4.2, 4, -3.4], register: [2.5, -3.4],
    shelves: [],
    fixtures: [[-7.6, -2, -6.6, 0.5, 'case'], [-7.6, 1.5, -6.6, 4, 'case'], [6.6, -2, 7.6, 0.5, 'case'], [6.6, 1.5, 7.6, 4, 'case'], [-3.2, -0.6, -1.2, 0.4, 'case'], [1.2, -0.6, 3.2, 0.4, 'case'], [-3.2, 2.2, -1.2, 3.2, 'case'], [1.2, 2.2, 3.2, 3.2, 'case']],
    loot: [],
    walk: [[-4.5, 1], [4.5, 1], [0, 1.4], [0, 4.4], [-4.5, 4.4], [4.5, 4.4]],
    guardSpots: [[7, -4.4], [-7, -4.4]],
  },
  // ---- businesses you can only rob / shake down (a second row of rooms at oz 300)
  barber: {
    ox: 700, oz: 300, w: 14, d: 10, name: 'CUT ME BARBER SHOP', wall: '#e8e0d8', shirt: '#1a1a1a', back: 'shelf', backCols: ['#3a7ad8', '#e8e8e8', '#c81e1e', '#2a2a2e'],
    clerk: [3, -3.8], counter: [1, -3.2, 5, -2.4], register: [3, -2.4],
    shelves: [],
    fixtures: [[-6.4, -3.4, -5.4, -2.4, 'barber'], [-6.4, -0.9, -5.4, 0.1, 'barber'], [-6.4, 1.6, -5.4, 2.6, 'barber'], [6.2, -1, 6.9, 3.6, 'chairs'], [-6.9, -4.9, -2, -4.85, 'mirror']],
    loot: [[-4.4, -2.9, 'GRAB THE CLIPPERS'], [5.6, 0.4, 'GRAB A WALLET OFF A CHAIR'], [0.6, -1.8, 'GRAB THE TIP JAR']],
    walk: [[-3, -1], [-3, 2], [2, 0], [3.5, 2.5], [0, 3.4], [-1, -1.2], [4, -1]],
    guardSpots: [[5.5, 3.8]],
  },
  nails: {
    ox: 800, oz: 300, w: 14, d: 10, name: 'KAYLA\'S HAIR & NAILS', wall: '#f8e0ec', shirt: '#ff6ab8', back: 'shelf', backCols: ['#ff3a6a', '#ff8ac8', '#c83ad8', '#e8e8e8', '#ff8a3a'],
    clerk: [-3, -3.8], counter: [-6, -3.2, -0.5, -2.4], register: [-3, -2.4],
    shelves: [],
    fixtures: [[1, -3.6, 3, -2.6, 'table'], [4.5, -3.6, 6.5, -2.6, 'table'], [1, -0.6, 3, 0.4, 'table'], [4.5, -0.6, 6.5, 0.4, 'table'], [-6.9, 0.5, -6.2, 4.5, 'chairs']],
    loot: [[2, -1.7, 'GRAB A PURSE'], [5.5, 1.3, 'GRAB A PURSE'], [-1.1, -1.8, 'GRAB THE TIP JAR']],
    walk: [[-4, -1], [-3, 2], [0, 1], [2, 2.2], [5.5, 2.4], [0, 3.4], [3.8, -1.6]],
    guardSpots: [[6, 3.6]],
  },
  phones: {
    ox: 900, oz: 300, w: 12, d: 10, name: 'CRACK HOUSE PHONE REPAIR', wall: '#e4e8f0', shirt: '#1a2a4a', back: 'shelf', backCols: ['#1a1a1e', '#e8e8f0', '#3a3a40', '#3ad8ff'],
    clerk: [0, -3.8], counter: [-3, -3.2, 3, -2.4], register: [1, -2.4],
    shelves: [[-5.9, -1.5, -5.3, 3.5], [5.3, -1.5, 5.9, 3.5]],
    fixtures: [[-1.5, 0.3, 1.5, 1.1, 'case']],
    loot: [[-4.6, 1, 'GRAB PHONES OFF THE WALL'], [4.6, 1, 'GRAB PHONES OFF THE WALL'], [0, 1.8, 'SMASH THE CASE, GRAB A PHONE']],
    walk: [[-3, -1.4], [3, -1.4], [-3, 2.6], [3, 2.6], [0, 3.4]],
    guardSpots: [[4.4, -1.6]],
  },
  liquor: {
    ox: 1000, oz: 300, w: 14, d: 10, name: 'LIQUOR STORE', wall: '#d8d0c0', shirt: '#4a3a2a', back: 'shelf', backCols: ['#7a4a1a', '#2a6a2a', '#c8a040', '#e8e8e8', '#5a1a1a'],
    clerk: [-1, -3.8], counter: [-4, -3.2, 2, -2.4], register: [-1, -2.4],
    shelves: [[-3.6, -0.5, -2.8, 3], [2.8, -0.5, 3.6, 3], [-6.9, -2, -6.3, 4], [6.3, -2, 6.9, 4]],
    loot: [[-2.1, 1.2, 'GRAB A BOTTLE OF THE GOOD STUFF'], [2.1, 1.2, 'GRAB A BOTTLE OF THE GOOD STUFF'], [-5.6, 2, 'GRAB A CASE OF BEER']],
    walk: [[-5, 0], [-1, 1.8], [1, 1.8], [5, 0], [0, -1.5], [5, -1.6], [0, 3.6]],
    guardSpots: [[5.2, -3.8]],
  },
  tattoo: {
    ox: 1100, oz: 300, w: 14, d: 10, name: 'TATTOO SHOP', wall: '#3a3438', shirt: '#0a0a0a', back: 'shelf', backCols: ['#c81e1e', '#1a1a1a', '#3a7ad8', '#2a8a3a', '#e8c030'], dark: true,
    clerk: [3, -3.8], counter: [0.5, -3.2, 5.5, -2.4], register: [3, -2.4],
    shelves: [],
    fixtures: [[-6.6, -3.4, -4.6, -2.4, 'table'], [-6.6, 0, -4.6, 1, 'table'], [6.2, 0, 6.9, 4, 'chairs'], [-6.9, 2.4, -6.85, 4.4, 'art'], [-3.4, -4.9, -1.2, -4.85, 'art']],
    loot: [[-3.8, -2.9, 'GRAB THE TATTOO GUN'], [-3.8, 0.5, 'GRAB A WALLET OFF THE CHAIR'], [1.1, -1.8, 'GRAB THE TIP JAR']],
    walk: [[-2, -1], [-2, 2.5], [2, 0], [4, 2], [0, 3.4], [-5.5, 3]],
    guardSpots: [[5, 3.8]],
  },
  gas: {
    ox: 1200, oz: 300, w: 14, d: 10, name: 'PASS THE GAS', wall: '#eceae0', shirt: '#c81e1e', hat: 'cap', back: 'shelf', backCols: ['#e8e8e8', '#c81e1e', '#2a2a2e', '#e8c030'],
    clerk: [2, -3.8], counter: [-1, -3.2, 5, -2.4], register: [2, -2.4],
    shelves: [[-4.5, -0.5, -3.7, 3], [-1.7, -0.5, -0.9, 3], [-6.9, -3, -6.3, 4]],
    fixtures: [[6.1, -1, 6.9, 0.2, 'vending'], [6.1, 0.8, 6.9, 2, 'vending']],
    loot: [[-2.6, 1.2, 'GRAB STUFF OFF THE SHELF'], [5.4, -0.4, 'BREAK INTO THE DRINK MACHINE'], [-5.6, 1, 'GRAB A CASE OF ENERGY DRINKS']],
    walk: [[-5.4, -1.6], [-2.2, -1.4], [1, 1], [3.5, 0.5], [3, 3], [0, 3.6], [-5.4, 3.6]],
    guardSpots: [[4.8, 3.6]],
  },
  motel: {
    ox: 1300, oz: 300, w: 16, d: 10, name: 'KNOCKERS MOTEL', wall: '#d8c8a0', shirt: '#6a5a3a', back: 'shelf', backCols: ['#c8a040', '#7a4a1a', '#c8a040', '#3a3a3a'],
    clerk: [-3, -3.8], counter: [-6, -3.2, 0, -2.4], register: [-3, -2.4],
    shelves: [],
    fixtures: [[3, 3.3, 7, 4.2, 'couch'], [7.3, -4.6, 7.9, -3, 'vending'], [3.4, -1.2, 5.4, 0, 'table'], [-7.9, -0.5, -7.2, 3.5, 'chairs']],
    loot: [[4.4, 0.6, 'GRAB A WALLET OFF THE TABLE'], [6.6, -3.8, 'BREAK INTO THE VENDING MACHINE'], [1.2, -1.8, 'GRAB THE ROOM KEYS (AND THE PETTY CASH)']],
    walk: [[-4, -1], [-1, 1.4], [2, 1.6], [6, 1.4], [0, 3.6], [-5, 3.4], [2.4, -2]],
    guardSpots: [[6, -1.6]],
  },
  speedwash: {
    ox: 1400, oz: 300, w: 16, d: 12, name: 'SPEED WASH', wall: '#f4eeb0', shirt: '#e8c030', back: 'window',
    clerk: [0, -4.8], counter: [-3, -4.2, 3, -3.4], register: [1.5, -3.4],
    shelves: [[3.8, 1, 4.6, 4.4]],
    fixtures: [[-7.9, -1.5, -7.1, 4.6, 'chairs'], [6.9, -3, 7.9, -1.8, 'vending'], [6.9, -0.6, 7.9, 0.6, 'vending']],
    loot: [[6.2, -2.4, 'BREAK INTO THE VENDING MACHINE'], [6.2, 0, 'BREAK INTO THE VENDING MACHINE'], [3.1, 2.6, 'GRAB STUFF OFF THE SHELF']],
    walk: [[-5.5, 2], [-1, 1.5], [1.5, -1.8], [-1.5, -2], [5.5, 3], [0, 4.2], [-5.5, -2.5]],
    guardSpots: [[-5.8, -4.6]],
  },
  checks: {
    ox: 1500, oz: 300, w: 14, d: 10, name: 'CASH ME OUTSIDE', wall: '#e0e8d8', shirt: '#1a6a2a', back: 'none',
    clerk: [-1, -3.8], counter: [-6, -3.2, 4, -2.4], register: [-1, -2.4],
    shelves: [],
    fixtures: [[-6.9, 0.5, -6.2, 4.5, 'chairs'], [3, 0.5, 5.6, 1.3, 'table']],
    safe: [5.6, -4.4],
    loot: [[4.3, 1.9, 'GRAB SOMEBODY\'S PAYCHECK'], [-3.6, -1.8, 'BREAK OPEN THE CASH DRAWER'], [2.2, -1.8, 'BREAK OPEN THE CASH DRAWER']],
    walk: [[-4, -1.2], [0, -1.2], [-3, 2], [1, 2.5], [0, 3.6], [5.6, 3.6]],
    guardSpots: [[5.4, 3.4]],
  },
  sneakers: {
    ox: 1600, oz: 300, w: 18, d: 12, name: 'KICK IT', wall: '#f4f4f4', shirt: '#1a1a1a', back: 'shelf', backCols: ['#e8e8e8', '#c81e1e', '#1a1a1a', '#3a7ad8', '#e8c030', '#ff8a2a'],
    clerk: [-4, -4.8], counter: [-7, -4.2, -1, -3.4], register: [-4, -3.4],
    shelves: [[-8.9, -2, -8.3, 4.8], [8.3, -4.5, 8.9, 4.8], [2, -5.9, 7.6, -5.3]],
    fixtures: [[-3.4, 0, -1.4, 1, 'table'], [1.4, 0, 3.4, 1, 'table'], [-1, -1.9, 1, -1.1, 'couch']],
    loot: [[-7.6, 1.4, 'GRAB A PAIR OF JORDANS'], [7.6, 1.4, 'GRAB A PAIR OF JORDANS'], [4.8, -4.6, 'GRAB THE LIMITED EDITIONS'], [2.4, 1.7, 'GRAB A PAIR OFF THE TABLE']],
    walk: [[-6, -1.5], [5, -2], [-5.5, 3], [5.5, 3], [0, 1.6], [-3, 4.4], [3, 4.4]],
    guardSpots: [[6.8, 4.4], [-6.8, 4.4]],
  },
  sportsbar: {
    ox: 1700, oz: 300, w: 20, d: 14, name: 'SPORTS BAR', wall: '#5a4234', shirt: '#0a2a5a', back: 'shelf', backCols: ['#7a4a1a', '#2a6a2a', '#c8a040', '#e8e8e8'], dark: true,
    clerk: [0, -5.8], counter: [-6, -5.2, 6, -4.4], register: [-2, -4.4],
    shelves: [],
    fixtures: [[-9, -2.4, -7, -0.8, 'table'], [-9, 1.4, -7, 3, 'table'], [7, -2.4, 9, -0.8, 'table'], [7, 1.4, 9, 3, 'table'], [-2.5, -0.6, -0.5, 0.8, 'table'], [0.5, 2.2, 2.5, 3.6, 'table'], [-9.9, -6.2, -9.85, -3.2, 'tv'], [9.85, -6.2, 9.9, -3.2, 'tv'], [-6.2, 6.2, -4.2, 6.9, 'vending']],
    loot: [[-6.4, -1.6, 'GRAB A WALLET OFF A TABLE'], [6.4, 2.2, 'GRAB A WALLET OFF A TABLE'], [4.8, -3.8, 'GRAB THE TIP JAR'], [-5.2, 5.3, 'BREAK OPEN THE JUKEBOX']],
    walk: [[-5, -2.6], [5, -2.6], [-4.5, 2.4], [4.5, 0], [0, 1.4], [-3, 5.2], [3.5, 5.2], [0, -2.8]],
    guardSpots: [[-8.4, 5.4], [8.4, 5.4]],
  },
  dispensary: {
    ox: 1800, oz: 300, w: 16, d: 12, name: 'JUANA SMOKE', wall: '#f0f6ec', shirt: '#1a5a2a', back: 'shelf', backCols: ['#4aa84a', '#2a6a2a', '#e8e8e8', '#8ad86a'],
    clerk: [0, -4.8], counter: [-4, -4.2, 4, -3.4], register: [1.5, -3.4],
    shelves: [],
    fixtures: [[-7.6, -2, -6.6, 1, 'case'], [6.6, -2, 7.6, 1, 'case'], [-2.4, -0.4, 2.4, 0.6, 'case'], [-7.9, 2.4, -7.2, 5.4, 'chairs']],
    loot: [[-5.9, -0.5, 'SMASH A CASE, GRAB THE JARS'], [5.9, -0.5, 'SMASH A CASE, GRAB THE JARS'], [0, 1.3, 'GRAB THE EDIBLES']],
    walk: [[-4.5, -2], [4.5, -2], [-4, 2.6], [4, 2.6], [0, 4.2], [5.6, 4.4]],
    guardSpots: [[-5.6, -4.4], [5.6, 4.4]],
  },
  gold: {
    ox: 1900, oz: 300, w: 12, d: 10, name: 'WE BUY GOLD', wall: '#efe6cc', shirt: '#2a2a2e', back: 'shelf', backCols: ['#e8c030', '#c8c8d0', '#c8a040', '#2a2a2e'],
    clerk: [0, -3.8], counter: [-3, -3.2, 3, -2.4], register: [-1, -2.4],
    shelves: [],
    fixtures: [[-5.8, -1.5, -4.8, 1.5, 'case'], [4.8, -1.5, 5.8, 1.5, 'case'], [-1.2, 0.4, 1.2, 1.2, 'case']],
    safe: [4.4, -4.2],
    loot: [[-4.2, 0, 'SMASH A CASE, GRAB THE CHAINS'], [4.2, 0, 'SMASH A CASE, GRAB THE RINGS'], [0, 1.8, 'SMASH THE CASE, GRAB THE WATCHES']],
    walk: [[-3, -1.4], [3, -1.4], [-3, 2.6], [3, 2.6], [0, 3.4]],
    guardSpots: [[4.6, 3.4]],
  },
  // ---- people's houses (houses.js). inner: walls inside. items: things worth taking (at = where it sits, from = where you stand)
  house: {
    ox: 700, oz: 600, w: 16, d: 13, name: 'SOMEBODY\'S HOUSE', wall: '#e4d8c0', floor: '#b08a5a', back: 'bare', noRob: true, noRegister: true, noCounter: true, windows: [[-4, -2.6], [2.6, 4.6]],
    clerk: [0, 0], counter: [0, 0, 0, 0], register: [99, 99], shelves: [], loot: [], walk: [[0, 3]], guardSpots: [[0, 3]],
    inner: [[-8, -0.6, -4.9, -0.4], [-3.2, -0.6, 3.2, -0.4], [4.9, -0.6, 8, -0.4], [-0.1, -6.5, 0.1, -0.6], [2.5, -0.4, 2.7, 1.6]],
    fixtures: [[-7.7, -0.35, -5.5, 0.25, 'stand'], [-7.6, 2.8, -5, 3.7, 'couch'], [4.3, 2.8, 6.1, 4, 'table'], [7.2, -0.3, 7.95, 2.9, 'kitchen'], [7, 3.3, 7.95, 4.3, 'fridge'],
      [-7.7, -6.4, -5.5, -3.6, 'bed'], [-5.3, -6.4, -4.7, -5.8, 'dresser'], [-2.4, -6.4, -0.4, -5.7, 'dresser'], [5.5, -6.4, 7.6, -3.6, 'bed'], [0.2, -5, 0.95, -2.8, 'dresser'], [-7.95, 4.5, -7.9, 6, 'art']],
    bed: [-6.6, -3.85], bedside: [-4.3, -3.6],
    items: [{ t: 'tv', at: [-6.6, 0.55, -0.05], from: [-6.6, 1.1], label: 'TAKE THE TV', got: 'THE TV' }, { t: 'jar', at: [7.55, 0.95, 1.2], from: [6.6, 1.2], label: 'TAKE THE CASH JAR', got: 'THE RAINY DAY JAR' }, { t: 'laptop', at: [0.58, 0.85, -3.9], from: [1.6, -3.9], a: Math.PI / 2, label: 'TAKE THE LAPTOP', got: 'A LAPTOP' },
      { t: 'jewels', at: [-1.4, 0.85, -6.05], from: [-1.4, -5], label: 'TAKE THE JEWELRY BOX', got: 'THE JEWELRY BOX' }, { t: 'wallet', at: [-5, 0.85, -6.1], from: [-4.7, -5.1], label: 'TAKE HIS WALLET', got: 'HIS WALLET' }],
  },
  villa: {
    ox: 800, oz: 600, w: 22, d: 15, name: 'A HILLSIDE HOME', wall: '#f0ece4', floor: '#a8845c', back: 'bare', noRob: true, noRegister: true, noCounter: true, windows: [[-6.3, -4.9], [-1.4, -0.6], [1.9, 2.6], [4, 6.5]],
    clerk: [0, 0], counter: [0, 0, 0, 0], register: [99, 99], shelves: [], loot: [], walk: [[0, 3]], guardSpots: [[0, 3]],
    inner: [[-11, -1.6, -7.4, -1.4], [-5.6, -1.6, -2, -1.4], [-2.1, -7.5, -1.9, -1.4], [2.9, -7.5, 3.1, -1.4], [3.1, -1.6, 6.1, -1.4], [7.9, -1.6, 11, -1.4]],
    fixtures: [[-10.7, -1.3, -8, -0.7, 'stand'], [-10.4, 2.2, -7.6, 3.1, 'couch'], [-4.9, 2.6, -2.6, 3.5, 'couch'], [-1, -5.6, 1.9, -4, 'table'], [10.2, -1.2, 10.95, 3.4, 'kitchen'], [10, 3.8, 10.95, 4.8, 'fridge'], [5.2, 1.6, 7.6, 3, 'table'],
      [-10.6, -7.4, -8, -4.3, 'bed'], [-4.7, -7.4, -2.4, -6.7, 'dresser'], [-7.7, -7.4, -7, -6.8, 'dresser'], [3.2, -5.6, 4, -3, 'dresser'], [-10.95, 4.6, -10.9, 6.6, 'art'], [10.9, 5.4, 10.95, 7, 'art']],
    safe: [9.4, -6.9], safeFront: [9.4, -5.5], gunAt: [-3.5, -5.9], people: [[-5.6, 1], [4, 1.2], [-8.9, 1]],
    items: [{ t: 'painting', at: [0.3, 1.3, -7.42], from: [0.3, -6.4], label: 'TAKE THE PAINTING', got: 'A PAINTING' }, { t: 'jewels', at: [-3.9, 0.85, -7.05], from: [-4.6, -5.9], label: 'TAKE THE JEWELRY', got: 'THE JEWELRY' }, { t: 'watch', at: [-7.35, 0.85, -7.1], from: [-6.9, -6], label: 'TAKE HIS WATCH', got: 'A GOLD WATCH' }, { t: 'laptop', at: [3.6, 0.85, -4.3], from: [4.8, -4.3], a: Math.PI / 2, label: 'TAKE THE LAPTOP', got: 'A LAPTOP' }],
  },
  // WRONG HOUSE: a crew's stash house
  trap: {
    ox: 900, oz: 600, w: 18, d: 14, name: 'THE WRONG HOUSE', wall: '#8f8672', trim: '#5a5040', floor: '#6a5a48', back: 'bare', noRob: true, noRegister: true, noCounter: true, windows: [[3, 5]],
    clerk: [0, 0], counter: [0, 0, 0, 0], register: [99, 99], shelves: [], loot: [], walk: [[0, 3]], guardSpots: [[0, 3]],
    inner: [[-9, -1.1, -5.4, -0.9], [-3.6, -1.1, 3.6, -0.9], [5.4, -1.1, 9, -0.9], [0, -7, 0.2, -1.1]],
    fixtures: [[-8.6, -0.8, -6, -0.2, 'stand'], [-8.4, 2.6, -5.4, 3.5, 'couch'], [4.4, 1.6, 6.6, 3, 'table'], [8.2, -0.8, 8.95, 2.2, 'kitchen'], [-6.3, -5.9, -3.5, -4.7, 'table'], [-8.8, -6.8, -7.4, -5.6, 'dresser'], [5.8, -6.8, 8.4, -4.2, 'bed'], [0.4, -6.8, 2.2, -6.1, 'dresser'], [8.9, 3.4, 8.95, 5.4, 'art']],
    stash: [-4.9, -3.8], stashTop: [-4.9, -5.3], crew: [[-3, 1.2], [3.4, 0.9], [-6.6, -3.4], [3, -3.6], [-1.6, -3.2]],
  },
  // the corner store's back office (THE BACK ROOM job): a desk and the safe
  office: {
    ox: 1800, oz: 0, w: 9, d: 8, name: 'BACK OFFICE', wall: '#d8c8a8', back: 'none', noRob: true,
    clerk: [2.6, -2.6], counter: [-4, -3.6, -1.6, -2.6], register: [-2.8, -2.6],
    shelves: [[-4.4, 0, -3.8, 3]],
    fixtures: [],
    loot: [],
    safe: [2.6, -3.7],
    walk: [[0, 0], [1.5, 1.5]],
    guardSpots: [[0, 1]],
  },
};
// what each robbable kind pays out of the register
export const ROB_PAY = { store: [200, 480], pharmacy: [600, 1100], laundromat: [300, 650], carwash: [500, 950], pizza: [400, 800], taco: [250, 550], diner: [450, 900], bank: [3000, 6000], pawn: [1200, 2500], autobody: [1500, 3000], golf: [2500, 5000], nightclub: [4000, 8000] };
for (const k in ROB_BIZ) ROB_PAY[k] = ROB_BIZ[k].rob;
const ROOM_H = 4;
// what's underfoot (and its color). Everywhere else has the checkered tile
const FLOORS = { mansion: ['wood', '#a87850'], house: ['wood'], villa: ['wood'], trap: ['wood'], golf: ['carpet', '#4a7a58'], cardroom: ['carpet', '#8a3038'], nightclub: ['concrete', '#4a4458'], tattoo: ['concrete', '#77727c'], arcade: ['carpet'], theater: ['carpet'], sportsbar: ['wood', '#9a6a48'], stash: ['concrete', '#a8a498'], bank: ['marble', '#e8e0d0'], jewelry: ['marble', '#f0ecf4'], nails: ['wood', '#d8b8a0'], sneakers: ['wood', '#d0a878'], barber: ['tile', '#ffffff'], clothes: ['wood'], liquor: ['wood', '#a8886a'], pawn: ['carpet', '#7a7468'], motel: ['carpet', '#8a6a50'], autobody: ['concrete', '#b0aca4'], carwash: ['concrete', '#c8ccd0'], speedwash: ['concrete', '#c8c8c0'], office: ['carpet', '#7a7a80'], deptstore: ['marble'], electronics: ['concrete'], vape: ['concrete'], phones: ['concrete', '#c8ccd8'], gold: ['marble', '#e8dcc0'] };
export function buildRooms() {
  const floor = new THREE.MeshLambertMaterial({ map: tileTex(), vertexColors: true });
  const HT = homeTex(), fmat = {}, floorOf = k => { const q = FLOORS[k]; return q ? fmat[q[0]] || (fmat[q[0]] = new THREE.MeshLambertMaterial({ map: HT[q[0]], vertexColors: true })) : floor; };
  const walls = new THREE.MeshLambertMaterial({ map: TEX.wall, vertexColors: true });
  for (const k in ROOMS) {
    const rm = ROOMS[k], ox = rm.ox, oz = rm.oz, hw = rm.w / 2, hd = rm.d / 2, t = 0.3, WALL_H = rm.h || ROOM_H;
    const fb = new MB(), wb = new MB(), pb = new MB();
    fb.flat(ox - hw, oz - hd, ox + hw, oz + hd, 0, rm.floor || (FLOORS[k] && FLOORS[k][1]) || '#ffffff', 2);
    // walls (door gap 2.4 wide in the +z wall)
    const wall = (x0, z0, x1, z1) => { if (rm.inner) { pb.box(x0, 0, z0, x1, WALL_H, z1, rm.wall); pb.box(x0 - 0.02, 0, z0 - 0.02, x1 + 0.02, 0.14, z1 + 0.02, rm.trim || '#f4f0e6'); } else wb.box(x0, 0, z0, x1, WALL_H, z1, rm.wall || (k === 'pharmacy' ? '#e8eef0' : '#f0e0c0'), 4); if (!rm.inner) pb.box(x0 - 0.025, 0, z0 - 0.025, x1 + 0.025, 0.14, z1 + 0.025, rm.dark ? '#1e1a26' : '#f6f0e4'); addCol(x0, z0, x1, z1, WALL_H); };
    wall(ox - hw - t, oz - hd - t, ox + hw + t, oz - hd);
    wall(ox - hw - t, oz - hd, ox - hw, oz + hd + t);
    wall(ox + hw, oz - hd, ox + hw + t, oz + hd + t);
    wall(ox - hw - t, oz + hd, ox - 1.2, oz + hd + t);
    wall(ox + 1.2, oz + hd, ox + hw + t, oz + hd + t);
    (rm.inner ? pb : wb).box(ox - 1.2, 2.78, oz + hd, ox + 1.2, WALL_H, oz + hd + t, rm.wall || (k === 'pharmacy' ? '#e8eef0' : '#f0e0c0'), rm.inner ? 0 : 4);   // over the door
    for (const [x0, z0, x1, z1] of rm.inner || []) wall(ox + x0, oz + z0, ox + x1, oz + z1);
    // ceiling with light panels, and a dark doorway
    pb.box(ox - hw - t, WALL_H, oz - hd - t, ox + hw + t, WALL_H + 0.2, oz + hd + t, rm.dark ? '#8a8494' : glow('#fffaf0', 1.25), 0, 'b');
    for (let x = -hw + 3; x < hw - 1; x += 5) for (let z = -hd + 2.5; z < hd - 1; z += 4) pb.box(ox + x - 0.9, WALL_H - 0.06, oz + z - 0.3, ox + x + 0.9, WALL_H - 0.01, oz + z + 0.3, glow('#fffbe8', 1.5), 0, 'b');
    pb.box(ox - 1.2, 0, oz + hd + t, ox + 1.2, 2.6, oz + hd + t + 0.05, '#0a0c12', 0, 'n');
    pb.box(ox - 1.4, 2.6, oz + hd - 0.01, ox + 1.4, 2.8, oz + hd + t + 0.02, '#3a3e46');
    // ---- furniture: everything from here on can be smashed (smash.js). The hinge pieces by the counter can't
    const Fr = (q, x0, z0, x1, z1, f = 's') => frame(q, ox + x0, oz + z0, ox + x1, oz + z1, f);
    const prop = (kind, x0, z0, x1, z1, h, build, solid) => addProp(rm, kind, ox + x0, oz + z0, ox + x1, oz + z1, h, build, solid);
    // cut something long into pieces about `len` long: f(from, to)
    const cut = (a, b, len, f) => { const n = Math.max(1, Math.round((b - a) / len)); for (let i = 0; i < n; i++) f(a + (b - a) * i / n, a + (b - a) * (i + 1) / n); };
    // counter + register (+ a hinge piece so nobody walks behind it)
    const [c0, cz0, c1, cz1] = rm.counter;
    const neon = k === 'nightclub' || k === 'tattoo' || k === 'arcade', cw = neon ? '#4a3a58' : pickOf(k, ['#8a5a36', '#a87448', '#6a4a34', '#b88a5c', '#5a6a7a']), ct = neon ? '#c8b8d8' : '#f0eadc';
    if (!rm.noCounter) cut(c0, c1, 2, (a, b) => prop('counter', a, cz0, b, cz1, 1.1, q => shopCounter(Fr(q, a, cz0, b, cz1), cw, ct)));
    if (!rm.noCounter) for (const [a, b] of [[c1, c1 + 0.4], [c0 - 0.4, c0]]) { pb.box(ox + a, 0, oz - hd, ox + b, 1.02, oz + cz1, shade(cw, 0.92)); pb.box(ox + a - 0.02, 1.02, oz - hd, ox + b + 0.02, 1.09, oz + cz1 + 0.02, ct); addCol(ox + a, oz - hd, ox + b, oz + cz1, 1.1); }
    const [rx, rz] = rm.register;
    if (rm.noRegister) { }
    else if (rm.crates) { for (let i = -2; i <= 2; i++) { const x = ox + rx + i * 0.5; pb.round(x - 0.2, 1.1, oz + rz - 0.6, x + 0.2, 1.3, oz + rz - 0.2, 0.06, i % 2 ? '#f0ece0' : '#5aa04a'); pb.box(x - 0.205, 1.18, oz + rz - 0.605, x + 0.205, 1.22, oz + rz - 0.195, '#c8a860'); } }
    else prop('register', rx - 0.35, rz - 0.55, rx + 0.35, rz - 0.15, 1.6, q => register(Fr(q, rx - 0.35, rz - 0.55, rx + 0.35, rz - 0.15)), false);
    // back wall behind the counter: shelving, a pizza oven, or a window onto the wash bay
    if (rm.back === 'oven') {
      prop('oven', c0 + 1, -hd, c0 + 5, -hd + 1.2, 2.4, q => oven(Fr(q, c0 + 1, -hd, c0 + 5, -hd + 1.2)));
      prop('goods', c0 + 6, -hd, c1, -hd + 0.8, 2, q => prepTable(Fr(q, c0 + 6, -hd, c1, -hd + 0.8), ['#e8c030', '#d8302a', '#5ab04a', '#f0f0f0']), false);
    } else if (rm.back === 'bare') {
    } else if (rm.back === 'none') {
      PIECES.painting(Fr(pb, -hw + 2, -hd, -hw + Math.min(6, hw - 0.4), -hd + 0.1), { y0: 1.4, y1: 3.1, k: 0 }); PIECES.painting(Fr(pb, Math.max(hw - 6, 0.4), -hd, hw - 2, -hd + 0.1), { y0: 1.4, y1: 3.1, k: 1 });
    } else if (rm.back === 'window') {
      pb.box(ox - hw + 1, 1, oz - hd + 0.005, ox + hw - 1, 3.2, oz - hd + 0.015, '#26323e', 0, 's');   // the dark wash bay behind the glass
      cut(-hw + 1, hw - 1, 3, (a, b) => prop('window', a, -hd, b, -hd + 0.1, 3.2, q => { const F = Fr(q, a, -hd, b, -hd + 0.1); F.x(0.05, 1, 0.01, F.W - 0.05, 3.2, 0.03, '#4a7a9a'); for (let i = 0; i < 2; i++) for (let q = 0; q < 7; q++) { const u = F.W * (0.28 + i * 0.44) + (q - 3) * 0.09; F.pane(u - 0.045, 1.0, u + 0.045, 3.2, 0.032 + q * 0.0003, shade(i ? '#d8402e' : '#2a5ac8', q % 2 ? 0.8 : 1.15 - Math.abs(q - 3) * 0.08)); } F.glass(0.05, 1, 0.05, F.W - 0.05, 3.2, 0.06, '#a8e0ff'); for (const u of [0, F.W - 0.05]) F.x(u, 0.94, 0, u + 0.05, 3.26, 0.12, '#e8ecf0'); for (const y of [0.94, 3.2]) F.x(0, y, 0, F.W, y + 0.06, 0.14, '#e8ecf0'); }, false));
    } else {
      cut(c0, c1, 2.2, (a, b) => prop('goods', a, -hd, b, -hd + 0.5, 2.6, q => backShelf(Fr(q, a, -hd, b, -hd + 0.5), k, rm.backCols || (k === 'pharmacy' ? ['#f4f4f8', '#d84a4a', '#4a8ad8', '#5ab87a'] : ['#d84a2a', '#e8c030', '#2a7ad8', '#4aa84a', '#f0f0f0', '#8a3a9a'])), false));
    }
    for (const [a, b] of rm.windows || []) prop('window', a, -hd, b, -hd + 0.1, 2.5, q => shopWindow(Fr(q, a, -hd, b, -hd + 0.1), 1.1, 2.5), false);
    // aisle shelves with products (or wooden crate stacks)
    for (const [x0, z0, x1, z1] of rm.shelves) {
      const long = z1 - z0 >= x1 - x0;
      if (rm.crates) { cut(z0, z1, 1.1, (a, b) => prop('crates', x0, a, x1, b, 1.8, q => crates(Fr(q, x0, a + 0.02, x1, b - 0.02)))); continue; }
      const sf = faceOf(x0, z0, x1, z1, -hw, -hd, hw, hd);
      const piece = (ax, az, bx, bz) => prop('shelf', ax, az, bx, bz, 1.8, q => aisle(Fr(q, ax, az, bx, bz, sf), k, rm.backCols && k !== 'store' ? rm.backCols : ['#d84a2a', '#e8c030', '#2a7ad8', '#4aa84a', '#f0f0f0', '#c86ad8', '#ff8a2a', '#3ad8c8']));
      if (long) cut(z0, z1, 1.7, (a, b) => piece(x0, a, x1, b)); else cut(x0, x1, 1.7, (a, b) => piece(a, z0, b, z1));
    }
    // the office safe
    if (rm.safe) { const sx = ox + rm.safe[0], sz = oz + rm.safe[1]; PIECES.safe(frame(pb, sx - 0.6, sz - 0.5, sx + 0.6, sz + 0.5)); addCol(sx - 0.6, sz - 0.5, sx + 0.6, sz + 0.5, 1.2); }
    if (rm.art) for (const [ax, az] of rm.art) PIECES.painting(Fr(pb, ax - 1, az, ax + 1, az + 0.1), { y0: 1.2, y1: 2.6, k: Math.round(Math.abs(ax)) });
    // the store's back office door, behind the counter on the right
    if (k === 'store') { const F = Fr(pb, 4.6, -hd, 6.2, -hd + 0.1); F.r(-0.1, 0, 0, F.W + 0.1, 2.52, 0.06, '#efe6d4', 0.02); F.r(0, 0, 0.02, F.W, 2.4, 0.1, '#8a5c38', 0.02); for (const [a, e] of [[0.2, 1.0], [1.2, 2.2]]) F.r(0.2, a, 0.06, F.W - 0.2, e, 0.115, '#9c6a42', 0.015); F.ball(F.W - 0.12, 1.1, 0.15, 0.045, 0.045, 0.045, '#e8c860', 1); }
    // the bank vault: a big steel door in the back corner
    if (rm.vault) { const vx = ox + rm.vault[0], vz = oz - hd; const F = frame(pb, vx - 1.4, vz, vx + 1.4, vz + 0.3); F.r(0, 0, 0, 2.8, 2.9, 0.2, '#6a707c', 0.05); tube(pb, [vx, 1.4, vz + 0.1], [vx, 1.4, vz + 0.34], 1.2, '#b8bec8', 32); tube(pb, [vx, 1.4, vz + 0.34], [vx, 1.4, vz + 0.38], 0.95, '#d4d9e0', 32); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; tube(pb, [vx + Math.cos(a) * 1.07, 1.4 + Math.sin(a) * 1.07, vz + 0.33], [vx + Math.cos(a) * 1.07, 1.4 + Math.sin(a) * 1.07, vz + 0.37], 0.05, '#7a808c', 8); } for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283 + 0.3, X = vx + Math.cos(a) * 0.42, Y = 1.4 + Math.sin(a) * 0.42; tube(pb, [vx, 1.4, vz + 0.46], [X, Y, vz + 0.46], 0.03, '#e0c070', 7); pb.ball(X, Y, vz + 0.46, 0.055, 0.055, 0.055, '#e0c070', 1); } tube(pb, [vx, 1.4, vz + 0.36], [vx, 1.4, vz + 0.52], 0.1, '#e0c070', 12); addCol(vx - 1.4, vz, vx + 1.4, vz + 0.3, 2.8); }
    // a FOR SALE board by the door (businesses)
    if (BUSINESSES[k]) { const sx = ox + hw - 1.6, sz = oz + hd - 1.4; pb.box(sx - 0.06, 0, sz - 0.06, sx + 0.06, 1.3, sz + 0.06, '#3a3a40'); pb.round(sx - 0.6, 1.3, sz - 0.05, sx + 0.6, 2, sz + 0.05, 0.04, '#2a6aff'); pb.box(sx - 0.5, 1.4, sz + 0.05, sx + 0.5, 1.9, sz + 0.056, '#ffffff'); for (const y of [1.48, 1.62, 1.76]) pb.box(sx - (y > 1.7 ? 0.36 : 0.28), y, sz + 0.056, sx + (y > 1.7 ? 0.36 : 0.28), y + 0.06, sz + 0.06, '#2a6aff'); addCol(sx - 0.2, sz - 0.2, sx + 0.2, sz + 0.2, 1.3); }
    if (rm.build) rm.build(pb, ox, oz);
    // washers, tables, chairs, vending machines
    for (const [n, [x0, z0, x1, z1, type]] of (rm.fixtures || []).entries()) {
      const long = z1 - z0 >= x1 - x0, f = faceOf(x0, z0, x1, z1, -hw, -hd, hw, hd, DFLT[type] && DFLT[type](x1 - x0 > z1 - z0)), one = (ax, az, bx, bz) => { const F = FIX[type]; prop(type, ax, az, bx, bz, F[0], q => fixture(Fr(q, ax, az, bx, bz, ALWAYS[type] || f), type, k, n), F[1]); };
      if (!FIX[type]) { fixture(Fr(pb, x0, z0, x1, z1), type, k); if (type === 'felt') addCol(ox + x0, oz + z0, ox + x1, oz + z1, 0.84); }   // the dance floor and the poker table stay put
      else if (FIX[type][2]) { if (long) cut(z0, z1, FIX[type][2], (a, b) => one(x0, a, x1, b)); else cut(x0, x1, FIX[type][2], (a, b) => one(a, z0, b, z1)); }
      else one(x0, z0, x1, z1);
    }
    // a drinks cooler in the store
    if (k === 'store') cut(4.8, 7.9, 1.6, (a, b) => prop('cooler', a, -hd + 0.1, b, -hd + 1, 2.3, q => cooler(Fr(q, a, -hd + 0.1, b, -hd + 1))));
    const fm = new THREE.Mesh(fb.geo(), floorOf(k)), pm = new THREE.Mesh(pb.geo(), VS); fm.receiveShadow = pm.receiveShadow = true; R.scene.add(fm, pm); if (!wb.empty) R.scene.add(new THREE.Mesh(wb.geo(), walls));
  }
}

// how each kind of fixture is made breakable: [height, do you bump into it, cut into pieces about this long]
const FIX = { cabinet: [1.9, true], rack: [1.5, true], bench: [0.5, true], planter: [0.8, true], kiosk: [1.1, true], booth: [2.1, true], kitchen2: [1.1, true], felt2: [0.9, true], bed: [0.6, true], dresser: [0.85, true], kitchen: [0.95, true, 1.6], fridge: [1.9, true], stand: [0.55, true], washer: [1.1, true, 0.95], table: [0.8, true], chairs: [0.6, true, 1.6], case: [1.15, true], couch: [0.6, true], barber: [0.7, true], atm: [1.95, true], mirror: [2.4, false, 1.7], art: [2.6, false], tv: [3.3, false], vending: [2, true] };
// which way a piece faces when it isn't against a wall (long = it runs east-west), and the ones that always face the same way
const DFLT = { couch: long => long ? 'n' : 'e', chairs: long => long ? 's' : 'e', kitchen: () => 'w', fridge: () => 'w', stand: () => 's', dresser: long => long ? 's' : 'e' };
const ALWAYS = { bed: 's', table: 's', felt2: 's', bench: 's', rack: 's', kiosk: 's', planter: 's' };
const CAB_COL = ['#b04bff', '#ff6b9d', '#00c8e0', '#ffcc4d', '#ff2a3d', '#2b6bff', '#a8d000', '#ffb13b'];   // the arcade's cabinets, in the order of img/cabinets.png
const pickOf = (k, l) => l[[...k].reduce((n, c) => n + c.charCodeAt(0), 0) % l.length];   // the same pick every time for a room
function fixture(F, type, k, n) {
  if (type === 'floor') {   // a lit dance floor, no collider
    for (let u = 0; u < F.W - 0.01; u++) for (let v = 0; v < F.D - 0.01; v++) { F.x(u, 0.004, v, u + 1, 0.02, v + 1, '#1a1420'); F.r(u + 0.03, 0.01, v + 0.03, u + 0.97, 0.04, v + 0.97, glow(pick(['#ff3ad8', '#3ad8ff', '#f0c030', '#7a3aff', '#3aff9a']), rand(0.7, 1.9)), 0.015); }
  } else if (type === 'washer' && F.D > 1.1) {   // two rows back to back
    const p = F.A(0, 0, 0), q = F.A(F.W, 0, F.D), x0 = Math.min(p[0], q[0]), x1 = Math.max(p[0], q[0]), z0 = Math.min(p[2], q[2]), z1 = Math.max(p[2], q[2]), m = (z0 + z1) / 2;
    PIECES.washer(frame(F.b, x0, m, x1, z1, 's')); PIECES.washer(frame(F.b, x0, z0, x1, m, 'n'));
  } else if (type === 'couch') PIECES.couch(F, { c: pickOf(k, ['#8a3434', '#3f5f8a', '#4a6a4a', '#9a6a3a', '#5a4a7a']) });
  else if (type === 'chairs') PIECES.chairs(F, { c: pickOf(k, ['#2f6ab0', '#c8503a', '#3a8a6a', '#d89a3a', '#5a5f6a']) });
  else if (type === 'felt') PIECES.poker(F); else if (type === 'felt2') PIECES.airHockey(F); else if (type === 'tv') PIECES.wallTv(F);
  else if (type === 'art') { if (k === 'tattoo') PIECES.flash(F); else PIECES.painting(F, { y0: 1.2, y1: 2.6, k: irand(0, 2), d: 0.05 }); }
  else if (type === 'kitchen') { PIECES.kitchen(F); PIECES.stoveTop(F, F.W * 0.5); } else if (type === 'kitchen2') PIECES.desk(F, { h: 1.08, closed: true });
  else if (type === 'cabinet' && k === 'arcade') PIECES.cabinet(F, { c: CAB_COL[Math.min(n, 7)], art: Math.min(n, 7) });
  else if (type === 'vending') PIECES.vending(F, { k }); else if (type === 'table') PIECES.table(F, { k }); else PIECES[type](F);
}

// ---------------------------------------------------------------- entering / leaving
// opt: { closed, guards, payout, onRobbed, onExit, stock:{label,dur,done}, mission }
export function enterRoom(kind, place, opt = {}) {
  G.frozen = true; G.hud.fade = 1; Snd.sfx('door');
  setTimeout(() => {
    const was = G.inside, parent = opt.sub && was ? { kind: was.kind, place: was.place, opt: was.opt } : null;   // a shop inside the mall: you come back out into the mall
    if (was) clearRoom(was);
    openRoom(kind, place, opt, opt.spot); G.inside.parent = parent;
  }, 380);
}
// put away a room's people, furniture and props
function clearRoom(I) {
  for (const p of G.peds.slice()) if (p.room) removePerson(p);
  hideProps(I.rm, I.place); for (const m of I.extra || []) { if (m.parent) m.parent.remove(m); m.geometry.dispose(); }
}
function openRoom(kind, place, opt, spot) {
  const rm = ROOMS[kind], pl = G.player;
    G.inside = { kind, rm, place, opt, t: 0, rob: null, alarm: false, robbed: false, panic: false, looted: {}, ran: 0, copsIn: false, heatT: 0, emptied: false };
    pl.x = rm.ox; pl.z = rm.oz + rm.d / 2 - 2.6; pl.a = Math.PI; pl.y = 0;
    G.camYaw = Math.PI; G.camPitch = 0.2;
    if (spot) { pl.x = spot.x; pl.z = spot.z; pl.a = G.camYaw = spot.a; }
    setInside(true, opt.dim || rm.dark); if (rm.sky) rm.sky.color.setHex(opt.dim || G.night ? 0x1a2438 : 0xd6ebfa);
    showProps(rm, place);
    spawnPeople(rm, opt);
    if (opt.onEnter) opt.onEnter(G.inside);
    G.frozen = false; G.hud.fade = 0;
    G.hud.area = rm.name; G.hud.areaT = 2;
}
export function leaveRoom(silent) {
  const I = G.inside; if (!I) return;
  const finish = () => {
    clearRoom(I);
    // trash a place badly enough and it shuts for a while
    if (!G.mission && (I.damage || 0) > 4000 && I.place) I.place.cool = Math.max(I.place.cool || 0, G.t + 300);
    if (I.parent && !silent) {   // back out into the mall
      const Q = I.place, a = Q.a || 0, U = I.parent;
      if (I.opt.onExit) I.opt.onExit(I);
      G.hud.progress = null; openRoom(U.kind, U.place, U.opt, { x: Q.x + Math.sin(a) * 0.6, z: Q.z + Math.cos(a) * 0.6, a }); return;
    }
    G.inside = null;
    setInside(false);
    const P = I.parent ? I.parent.place : I.place, a = P.a || 0;
    G.player.x = P.x + Math.sin(a) * 0.6; G.player.z = P.z + Math.cos(a) * 0.6; G.player.a = a;
    G.camYaw = a; G.camPitch = 0.25; if (I.kind === 'mall' || I.parent) fillLot(true);
    G.frozen = false; G.hud.fade = 0; G.hud.progress = null;
    if (!silent && I.opt.onExit) I.opt.onExit(I);
  };
  if (silent) { finish(); return; }
  G.frozen = true; G.hud.fade = 1; Snd.sfx('door');
  setTimeout(finish, 380);
}
function spawnPeople(rm, opt) {
  const L = (x, z) => [rm.ox + x, rm.oz + z];
  if (!opt.closed) {
   if (!rm.mall) {
    const [cx, cz] = L(...rm.clerk);
    if (opt.panic) G.inside.panic = true;
    const c = addPerson('clerk', cx, cz, Object.assign(randomLook(), { top: null, shirt: rm.shirt || (rm === ROOMS.pharmacy ? '#e8f0f0' : '#c81e1e'), hat: rm === ROOMS.store || rm.hat ? 'cap' : null, capCol: rm.shirt || '#c81e1e' }), { state: 'idle', noDespawn: true, a: 0, cash: irand(10, 40) });
    c.room = true; c.home = [cx, cz]; c.hp = c.hpMax = 45; c.sneaky = Math.random() < 0.35;
    G.inside.clerk = c;
   }
    const n = opt.noCustomers ? 0 : rm.mall ? (opt.crowd != null ? opt.crowd : rm.crowd) : irand(2, 4);
    for (let i = 0; i < n; i++) {
      const [wx, wz] = L(...pick(rm.walk));
      const p = addPerson('customer', wx + rand(-0.5, 0.5), wz + rand(-0.5, 0.5), randomLook(), { state: 'browse', noDespawn: true, cash: irand(15, 90) });
      p.room = true; p.wp = pick(rm.walk); p.pers = Math.random() < 0.45 ? 'runner' : Math.random() < 0.65 ? 'cower' : 'hero';
      if (p.pers === 'hero') p.hp = p.hpMax = 45;
    }
  }
  const ng = opt.guards || 0;
  for (let i = 0; i < ng; i++) {
    const [gx, gz] = L(...rm.guardSpots[i % rm.guardSpots.length]);
    const g = addPerson('guard', gx, gz, { gender: Math.random() < 0.3 ? 'f' : 'm', skin: pick(SKINS), hair: 'short', hairCol: pick(HAIR_COLS), shirt: '#5a5e66', pants: '#1a1a1e', hat: 'cap', capCol: '#1a1a1e' }, { state: 'idle', noDespawn: true, weapon: 'pistol', cash: irand(20, 60) });
    g.room = true; g.hp = g.hpMax = 70; g.ri = rm.guardRoute ? (ng <= 2 ? i * 2 : i) % rm.guardRoute.length : 0;   // two guards walk the route from opposite corners
    g.patrol = !!(opt.closed && rm.guardRoute);
    if (opt.mallCops && G.mallCop) G.mallCop(g, rm.guardRoute);
  }
}
export function resetRoom() { if (G.inside && G.inside.home) clearHomeRoom(); else if (G.inside) leaveRoom(true); }

// ---------------------------------------------------------------- interactions inside
export function roomActions() {
  const I = G.inside, pl = G.player, rm = I.rm, out = [];
  const L = (x, z) => [rm.ox + x, rm.oz + z];
  const near = (x, z, r) => dist2(pl.x, pl.z, x, z) < r * r;
  // leave
  const [dx, dz] = L(0, rm.d / 2 - 0.4);
  if (near(dx, dz, 1.8)) out.push({ label: 'LEAVE', pri: 4, fn: () => leaveRoom() });
  // the register
  const [rx, rz] = L(rm.register[0], rm.register[1] + 0.9);
  const c = I.clerk;
  const mine = I.opt.bizId && G.save.biz[I.opt.bizId];
  const fists = !isGun(G.player.weapon), calm = c && !c.dead && c.state !== 'fight' && !I.rob && !I.panic;
  // the counter: order food (restaurants), buy snacks (stores), see a doctor (hospital). Pull a gun and it's a stick-up.
  if (calm && near(rx, rz, 2.6) && (rm.noRob || fists || mine)) {
    if (rm.noRob) out.push({ label: 'PAY FOR A VISIT ' + fmt$(HOSPITAL_PRICE) + ' (HEALS YOU ALL THE WAY)', pri: 5, fn: () => G.onHospital && G.onHospital() });
    else if (FOOD[I.kind]) out.push({ label: 'ORDER FOOD', pri: 5, fn: () => G.onFood && G.onFood(I.kind) });
    else if (I.kind === 'pawn' && mine) out.push({ label: 'SELL GUNS', pri: 5, fn: () => G.onFence && G.onFence(true) });
    else if (I.kind === 'store') out.push({ label: 'BUY SNACKS', pri: 5, fn: () => G.onSnacks && G.onSnacks() });
  }
  if (c && !mine && !rm.noRob && !I.robbed && !I.rob && near(rx, rz, 2.6) && !(calm && fists && (FOOD[I.kind] || I.kind === 'store'))) {
    if (!c.dead && c.state !== 'fight') out.push({ label: 'STICK UP THE CLERK', pri: 5, fn: startRob });
    else out.push({ label: 'EMPTY THE REGISTER', pri: 5, fn: () => holdJob('EMPTYING THE REGISTER', 3.5, rx, rz, 2.6, payout) });
  }
  // golf: nine holes from the club (free if it's yours)
  if (I.kind === 'golf' && calm && !I.rob) { const [gx, gz] = L(-7.2, 2.6); if (near(gx, gz, 2)) out.push({ label: 'PLAY A ROUND OF GOLF (9 HOLES)', pri: 5, fn: () => G.onGolf && G.onGolf() }); }
  // job stock (After Hours)
  if (I.opt.stock && !I.stockDone && rm.stock) { const [sx, sz] = L(...rm.stock); if (near(sx, sz, 2.4)) out.push({ label: I.opt.stock.label, pri: 5, fn: () => holdJob(I.opt.stock.hold || 'CLEANING OUT THE SHELVES', I.opt.stock.dur || 5, sx, sz, 2.6, () => { I.stockDone = true; I.opt.stock.done(I); }) }); }
  // buy the place (businesses you don't own yet)
  if (I.opt.bizId && !mine) {
    const B = BUSINESSES[I.opt.bizId], [sx, sz] = L(rm.w / 2 - 1.6, rm.d / 2 - 1.4);
    if (near(sx, sz, 1.9)) out.push({ label: (theName(B.name) === B.name ? 'BUY ' : 'BUY THIS ') + B.name + ' ' + fmt$(B.price) + (level() < B.lvl ? ' (LEVEL ' + B.lvl + ')' : ''), pri: 4, fn: () => { if (G.onBuyBiz) G.onBuyBiz(I.opt.bizId); } });
  }
  // shelves
  if (!mine) rm.loot.forEach((sp, i) => {
    if (I.looted[i]) return;
    const [lx, lz] = L(sp[0], sp[1]);
    if (near(lx, lz, 1.6)) out.push({ label: sp[2] || 'GRAB STUFF OFF THE SHELF', pri: 3, fn: () => holdJob('STUFFING YOUR POCKETS', 1.4, lx, lz, 2, () => { I.looted[i] = true; const a = irand(20, 60); G.save.cash += a; toast('+' + fmt$(a), '#7dff8a'); Snd.sfx('cash'); }) });
  });
  // vending machines (gun away: with one out you can break into some of them) and ATMs
  for (const p of rm.props || []) {
    if (p.dead || (p.kind !== 'vending' && p.kind !== 'atm') || I.panic || I.rob || I.opt.closed) continue;
    if (Math.hypot(pl.x - Math.max(p.x0, Math.min(p.x1, pl.x)), pl.z - Math.max(p.z0, Math.min(p.z1, pl.z))) > 1.1) continue;
    if (p.kind === 'atm') out.push(...G.atmUse(p)); else if (I.kind !== 'sportsbar' && !isGun(pl.weapon) && !TOOLS.includes(pl.weapon)) out.push({ label: 'USE THE VENDING MACHINE', pri: 3.5, fn: () => G.onSnacks && G.onSnacks(true) });
  }
  if (G.mallActions) out.push(...G.mallActions());
  // customers with their hands up
  for (const p of G.peds) {
    if (!p.room || p.dead || p.kind !== 'customer' || p.robbedBy) continue;
    if ((p.state === 'cower' || p.state === 'handsup') && dist(pl.x, pl.z, p.x, p.z) < 2.2) out.push({ label: 'ROB THEM', pri: 4, fn: () => robCustomer(p) });
  }
  return out;
}
function holdJob(label, dur, x, z, r, done) {
  G.player.hold = { label, t: 0, dur, x, z, r, onFoot: true, done, fail: () => toast('YOU STEPPED AWAY', '#ff6a6a') };
}
function robCustomer(p) {
  p.robbedBy = true; const a = p.cash || irand(15, 60); p.cash = 0;
  G.save.cash += a; toast('ROBBED A CUSTOMER +' + fmt$(a), '#7dff8a'); Snd.sfx('cash');
  G.stats.mugs = (G.stats.mugs || 0) + 1;
}
function startRob() {
  const I = G.inside, pl = G.player;
  if (!isGun(pl.weapon)) { toast('PULL YOUR GUN FIRST', '#ffd23a'); Snd.sfx('deny'); return; }
  I.rob = { t: 0, dur: 5, away: 0 };
  I.panic = true;
  const c = I.clerk; c.state = 'handsup';
  Snd.sfx('scream', 0.7);
  aggroGuards();
}
function payout() {
  const I = G.inside;
  if (I.robbed) return;
  I.robbed = true; I.rob = null;
  const pr = ROB_PAY[I.kind] || ROB_PAY.store, amt = I.opt.payout || irand(pr[0], pr[1]);
  I.take = amt;
  G.save.cash += amt; toast('REGISTER EMPTIED +' + fmt$(amt), '#7dff8a'); Snd.sfx('cash');
  G.stats.stores = (G.stats.stores || 0) + 1;
  if (G.onCrime) G.onCrime('store');
  // the store has cameras: you're on the news either way
  // 2 stars for a store job, a little more if the alarm went off or a customer called it in
  setHeat(Math.min(5, Math.max(G.heat + 0.3, I.alarm || I.called ? 2.5 : 2)));
  if (I.opt.onRobbed) I.opt.onRobbed(I);
}
function alarm() {
  const I = G.inside; if (I.alarm) return;
  I.alarm = true; Snd.sfx('alarm');
  toast('THE CLERK HIT THE SILENT ALARM', '#ff6a6a');
  setHeat(Math.max(G.heat, 2));
}
export function aggroGuards() { for (const p of G.peds) if (p.room && p.kind === 'guard' && !p.dead && !p.hostile) { p.hostile = true; p.state = 'fight'; } }

// ---------------------------------------------------------------- per-frame (robbery + reactions)
export function updateRoom(dt) {
  const I = G.inside; if (!I) return;
  const pl = G.player;
  I.t += dt; updateSmash(dt); if (I.kind === 'mall' && G.mallTick) G.mallTick(dt);
  const armed = isGun(pl.weapon);
  // drawing a gun near people panics the room
  if (!I.panic && armed && pl.aimT > 0) I.panic = true;
  // the robbery: keep your gun on the clerk
  const c = I.clerk;
  if (I.rob && c) {
    if (c.dead || c.state === 'fight') { I.rob = null; G.hud.progress = null; }
    else {
      const d = dist(pl.x, pl.z, c.x, c.z);
      const facing = Math.abs(angWrap(angTo(pl.x, pl.z, c.x, c.z) - pl.a)) < 0.7 || pl.target === c;
      const cover = armed && d < 9 && facing && !pl.dead;
      if (cover) { I.rob.t += dt; I.rob.away = 0; }
      else {
        I.rob.away += dt;
        if (I.rob.away > 1.3) { I.rob.away = -99; clerkReacts(); }
      }
      G.hud.progress = { label: cover ? 'KEEP YOUR GUN ON THE CLERK' : 'EYES ON THE CLERK!', k: I.rob.t / I.rob.dur };
      if (I.rob && I.rob.t >= I.rob.dur) { G.hud.progress = null; payout(); }
    }
  }
  // a sneaky clerk goes for the shotgun when you turn your back after the robbery
  if (c && I.robbed && c.sneaky && !c.dead && c.state !== 'fight') {
    const facing = Math.abs(angWrap(angTo(pl.x, pl.z, c.x, c.z) - pl.a)) < 1.2;
    I.backT = facing ? 0 : (I.backT || 0) + dt;
    if (I.backT > 1.6) { c.sneaky = false; clerkFights(); }
  }
  // Heat while inside: the cops are outside, and after a while they come in
  if (heatLevel() >= 1) {
    HEAT.evade = 0; I.heatT += dt;
    if (I.heatT > 18 && !I.copsIn && !G.noCops) {
      I.copsIn = true;
      const rm = I.rm;
      for (let i = 0; i < 2; i++) { const p = addPerson('cop', rm.ox + (i ? 0.8 : -0.8), rm.oz + rm.d / 2 - 0.8, COP_LOOK(), { state: 'chase', noDespawn: true }); p.room = true; p.aggro = true; }
      toast('COPS ARE COMING IN', '#ff6a6a');
    }
  }
  // walk out the door
  const dz = I.rm.oz + I.rm.d / 2 - 0.2;
  if (I.t > 1.5 && Math.abs(pl.x - I.rm.ox) < 1.1 && pl.z > dz && !G.frozen) leaveRoom();
}
function clerkReacts() {
  if (Math.random() < 0.5) alarm(); else clerkFights();
}
function clerkFights() {
  const c = G.inside.clerk; if (!c || c.dead) return;
  c.state = 'fight'; c.hostile = true; c.weapon = 'shotgun'; c.m.gun.visible = true; c.shootT = 0.7;
  toast('THE CLERK PULLED A SHOTGUN!', '#ff6a6a'); Snd.sfx('reload');
  G.inside.panic = true;
}
// called by world.js when someone in a room gets hit
export function roomHit(p, by) {
  const I = G.inside; if (!I) return;
  I.panic = true;
  if (p.kind === 'owner') { if (p.onHit) p.onHit(by); return; }
  if (p.kind === 'guard') { p.hostile = true; p.state = 'fight'; }
  if (p.kind === 'customer') { if (p.pers === 'hero') { p.state = 'cower'; p.pers = 'cower'; } }
  if (by === G.player && !(G.player.quietT > 0)) aggroGuards();   // a silenced hit only sets off the one you hit
}

// ---------------------------------------------------------------- finding the way around a house: through doorways, around furniture
// A half-unit grid of where a person fits, and the steps from every cell to the one you're headed for.
const NC = 0.5;
export function navTo(x, z, tx, tz) {
  const I = G.inside, rm = I && I.rm; if (!rm || !rm.inner) return [tx, tz];
  const W = Math.round(rm.w / NC), D = Math.round(rm.d / NC), x0 = rm.ox - rm.w / 2, z0 = rm.oz - rm.d / 2;
  const dead = rm.props.reduce((n, p) => n + (p.dead ? 1 : 0), 0);
  if (!I.nav || I.nav.dead !== dead) { const ok = new Uint8Array(W * D); for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) ok[j * W + i] = pushOut(x0 + (i + 0.5) * NC, z0 + (j + 0.5) * NC, 0.34).hit ? 0 : 1; I.nav = { dead, ok, F: new Map() }; }
  const N = I.nav, cell = (px, pz) => {   // the closest cell a person fits in
    const ci = Math.floor((px - x0) / NC), cj = Math.floor((pz - z0) / NC); let b = -1, bd = 1e9;
    for (let j = cj - 3; j <= cj + 3; j++) for (let i = ci - 3; i <= ci + 3; i++) if (i >= 0 && j >= 0 && i < W && j < D && N.ok[j * W + i]) { const d = dist2(px, pz, x0 + (i + 0.5) * NC, z0 + (j + 0.5) * NC); if (d < bd) { bd = d; b = j * W + i; } }
    return b;
  };
  const clear = (ax, az, bx, bz) => { const L = dist(ax, az, bx, bz), n = Math.ceil(L / 0.3); for (let k = 1; k < n; k++) if (pushOut(ax + (bx - ax) * k / n, az + (bz - az) * k / n, 0.33).hit) return false; return true; };
  if (clear(x, z, tx, tz)) return [tx, tz];
  const t = cell(tx, tz), s = cell(x, z); if (t < 0 || s < 0) return [tx, tz];
  let F = N.F.get(t);
  if (!F) {
    F = new Int16Array(W * D).fill(-1); F[t] = 0; const q = [t];
    for (let h = 0; h < q.length; h++) { const c = q[h], i = c % W, j = (c / W) | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = i + a, nj = j + b, n = nj * W + ni; if (ni >= 0 && nj >= 0 && ni < W && nj < D && N.ok[n] && F[n] < 0) { F[n] = F[c] + 1; q.push(n); } } }
    if (N.F.size > 60) N.F.clear(); N.F.set(t, F);
  }
  if (F[s] < 0) return [tx, tz];
  // follow the steps and head for the farthest one you can walk straight to
  let c = s, best = s; for (let k = 0; k < 10 && F[c] > 0; k++) { const i = c % W, j = (c / W) | 0; let n = -1; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = i + a, nj = j + b, m = nj * W + ni; if (ni >= 0 && nj >= 0 && ni < W && nj < D && F[m] === F[c] - 1) { n = m; break; } } if (n < 0) break; c = n; if (k === 0 || clear(x, z, x0 + (c % W + 0.5) * NC, z0 + (((c / W) | 0) + 0.5) * NC)) best = c; else break; }
  return [x0 + (best % W + 0.5) * NC, z0 + (((best / W) | 0) + 0.5) * NC];
}

// ---------------------------------------------------------------- AI for clerk / customers / guards
export function roomAI(p, dt) {
  const I = G.inside; if (!I) return;
  const pl = G.player, rm = I.rm;
  const tx = pl.x, tz = pl.z, d = dist(p.x, p.z, tx, tz);
  const walk = (x, z, sp) => {
    if (rm.inner) {   // look the way up again a few times a second, not every frame
      const n = p.nav; if (!n || (n.t -= dt) <= 0 || Math.abs(n.x - x) + Math.abs(n.z - z) > 1.2 || dist2(p.x, p.z, n.w[0], n.w[1]) < 0.06) p.nav = { t: 0.3 + Math.random() * 0.15, x, z, w: navTo(p.x, p.z, x, z) };
      if (p.nav.w[0] !== p.nav.x || p.nav.w[1] !== p.nav.z) { x = p.nav.w[0]; z = p.nav.w[1]; }
    }
    const a = angTo(p.x, p.z, x, z); p.a += angWrap(a - p.a) * Math.min(1, dt * 10); p.spd = sp; const [fx, fz] = fwd(p.a); const r = pushOut(p.x + fx * sp * dt, p.z + fz * sp * dt, 0.35); p.x = r.x; p.z = r.z; };
  const face = () => { p.a += angWrap(angTo(p.x, p.z, tx, tz) - p.a) * Math.min(1, dt * 8); };
  const shoot = (wk, acc, every) => {
    p.aim = 1; face();
    p.shootT -= dt;
    if (p.shootT <= 0 && !pl.dead && rayHit(p.x, p.z, tx, tz, 1.3) >= 0.99) { p.shootT = every(); const [fx, fz] = fwd(p.a); fire(p, wk, p.x + fx * 0.5, 1.35, p.z + fz * 0.5, tx, 1.1, tz, acc); }
  };
  if (p.brain) { p.brain(p, dt, { walk, face, d, sees: d < 30 && rayHit(p.x, p.z, tx, tz, 1.3) >= 0.99 }); return; }   // people in houses (houses.js)
  if (p.kind === 'clerk') {
    if (p.state === 'fight') shoot('shotgun', 2.2, () => rand(1.2, 1.8));
    else if (p.state === 'handsup' || (I.robbed && p.state !== 'fight')) { p.state = 'handsup'; face(); }
    else if (I.panic) { p.state = 'handsup'; face(); }
    else { face(); }
    return;
  }
  if (p.kind === 'customer') {
    if (p.state === 'cower' || p.state === 'handsup') { face(); return; }
    if (!I.panic) {
      // browse the aisles
      const [wx, wz] = [rm.ox + p.wp[0], rm.oz + p.wp[1]];
      if (dist2(p.x, p.z, wx, wz) < 0.6) { p.pause = (p.pause || 0) + dt; if (p.pause > rand(1.5, 4)) { p.pause = 0; p.wp = pick(rm.walk); } }
      else walk(wx, wz, 1.3);
      return;
    }
    if (p.pers === 'runner') {
      const ex = rm.ox, ez = rm.oz + rm.d / 2 + 1;
      walk(ex, ez, 5.4);
      if (p.z > rm.oz + rm.d / 2 - 0.3) {
        // out the door — they'll call it in
        I.ran++; removePerson(p);
        if (!I.called) { I.called = true; toast('A CUSTOMER RAN OUT. THEY\'RE CALLING THE COPS', '#ff6a6a'); setHeat(Math.max(G.heat, 1)); }
      }
      return;
    }
    if (p.pers === 'hero') {
      p.hostile = true; p.state = 'hero';
      if (d > 1.2) walk(tx, tz, 5.2);
      else { face(); p.hitT = (p.hitT || 0.4) - dt; if (p.hitT <= 0) { p.hitT = 1.1; p.punch = 1; Snd.sfx('punch'); hurtPlayer(4, p); } }
      if (!p.said) { p.said = true; toast(pick(['"NOT IN MY STORE!"', '"I\'VE SEEN THIS IN MOVIES!"', '"HEY! PUT IT DOWN!"']), '#ffd23a'); }
      return;
    }
    p.state = 'cower';   // cower: hands up, on their knees
    return;
  }
  if (p.kind === 'dog') {
    // a guard dog: wanders near its spot, barks when it sees or hears you (guards come running), then bites
    if (!p.hostile) {
      const ahead = Math.abs(angWrap(angTo(p.x, p.z, tx, tz) - p.a)) < 1.4;
      if (I.t > 2.5 && (d < 3.5 || (d < 9 && ahead && rayHit(p.x, p.z, tx, tz, 0.7) >= 0.99))) { p.hostile = true; Snd.sfx('scream', 0.5); toast('THE DOG\'S BARKING', '#ff6a6a'); aggroGuards(); }
      else { p.wT = (p.wT || 0) - dt; if (p.wT <= 0) { p.wT = rand(2, 4); p.wp2 = [p.home[0] + rand(-3, 3), p.home[1] + rand(-3, 3)]; } if (p.wp2 && dist2(p.x, p.z, p.wp2[0], p.wp2[1]) > 0.5) walk(p.wp2[0], p.wp2[1], 1.2); }
      return;
    }
    if (d > 1.1) walk(tx, tz, 6.2);
    else { face(); p.biteT = (p.biteT || 0.3) - dt; if (p.biteT <= 0) { p.biteT = 0.8; p.punch = 1; Snd.sfx('punch'); hurtPlayer(5, p); } }
    return;
  }
  if (p.kind === 'guard') {
    // closed stores (night jobs): the guard walks a route and spots you if you're in front of them
    if (!p.hostile) {
      if (I.panic && dist(p.x, p.z, tx, tz) < 18) { p.hostile = true; }
      // a bottle pulls the guard off his route; he still sees you if you're in front of him
      if (p.lureT > 0) {
        p.lureT -= dt;
        if (dist2(p.x, p.z, p.lureTo[0], p.lureTo[1]) > 1) walk(p.lureTo[0], p.lureTo[1], 1.6); else { p.spd = 0; p.a += dt * 1.2; }
        const ahead = Math.abs(angWrap(angTo(p.x, p.z, tx, tz) - p.a)) < 0.9;
        if (d < 3 || (d < 10 && ahead && rayHit(p.x, p.z, tx, tz, 1.3) >= 0.99)) { p.hostile = true; toast('THE GUARD SPOTTED YOU', '#ff6a6a'); Snd.sfx('alarm'); }
        return;
      }
      if (p.patrol) {
        const route = rm.guardRoute, [gx, gz] = [rm.ox + route[p.ri][0], rm.oz + route[p.ri][1]];
        if (dist2(p.x, p.z, gx, gz) < 0.5) p.ri = (p.ri + 1) % route.length; else walk(gx, gz, 1.4);
        const ahead = Math.abs(angWrap(angTo(p.x, p.z, tx, tz) - p.a)) < 0.9;
        if (I.t > 2.5 && d < 11 && ahead && rayHit(p.x, p.z, tx, tz, 1.3) >= 0.99) { p.hostile = true; toast('THE GUARD SPOTTED YOU', '#ff6a6a'); Snd.sfx('alarm'); }
      } else if (armedNear(p, 12)) { p.hostile = true; }
      return;
    }
    p.state = 'fight';
    if (d > 13 || rayHit(p.x, p.z, tx, tz, 1.3) < 0.99) walk(tx, tz, 3.6);
    shoot('pistol', 2.4 + d * 0.05, () => rand(0.8, 1.3));
  }
}
function armedNear(p, r) { const pl = G.player; return isGun(pl.weapon) && pl.aimT > 0 && dist(p.x, p.z, pl.x, pl.z) < r; }
void clamp; void In; void dropCash; void NAMES;
