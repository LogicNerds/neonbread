// RIVERSIDE: the first Inland Empire city. Layout only (see config.js useCity and city.js buildCity).
// Real names for streets, neighborhoods and landmarks; made-up names for businesses.
// The real city is squeezed: La Sierra is west, Downtown in the middle, Hunter Park northeast, Canyon Crest southeast.
// Blocks are [column, row] from the northwest corner. Street lines: N-S line i is the west side of column i,
// E-W line j is the north side of row j.
//
// Adding a city: copy this file, give places that aren't shared ids their own ids (saves store what you own by id,
// so a second pizza place needs its own id), add it to CITIES in config.js.
export const RIVERSIDE = {
  id: 'riverside', name: 'RIVERSIDE', nbx: 13, nbz: 6,
  // the game's four neighborhood types (prices, buyers, patrols) -> this city's neighborhoods
  hoods: { down: 'DOWNTOWN', flats: 'LA SIERRA', docks: 'HUNTER PARK', hills: 'CANYON CREST' },
  hood: (bx, bz) => bx < 5 ? 'flats' : bx < 9 ? 'down' : bz < 3 ? 'docks' : 'hills',

  // places: block, which side the front door is on, and the size in blocks when it covers more than one
  spots: {
    // La Sierra
    chop: { b: [0, 1], side: 'n' },            // the drop spot is on the road north of it
    safehouse: { b: [0, 2], side: 'n' },
    rowhouse: { b: [1, 5], side: 'e' },
    carwash: { b: [0, 4], side: 'n' },
    bar: { b: [2, 2], side: 's' },             // the fence works the alley behind it (needs side 's')
    laundromat: { b: [2, 3], side: 'n' },
    pawn: { b: [2, 4], side: 'n' },
    speedwash: { b: [2, 5], side: 's' },
    studio: { b: [3, 1], side: 's' },
    barber: { b: [3, 2], side: 'e' },
    checks: { b: [3, 3], side: 's' },
    tattoo: { b: [4, 1], side: 'w' },
    taco: { b: [4, 2], side: 'w' },
    mall: { b: [3, 4], side: 'n', w: 2, h: 2 },
    // Downtown
    penthouse: { b: [6, 0], side: 's' },
    precinct: { b: [7, 0], side: 's' },
    jewelry: { b: [6, 1], side: 'e' },         // jewelry, nails and sneakers open onto the walking street
    nails: { b: [6, 2], side: 'e' },
    sneakers: { b: [7, 2], side: 'w' },
    nightclub: { b: [8, 1], side: 'w' },
    gold: { b: [8, 2], side: 'w' },
    pharmacy: { b: [5, 3], side: 'e' },
    diner: { b: [7, 3], side: 'n' },
    phones: { b: [8, 3], side: 'w' },
    hospital: { b: [5, 4], side: 'n' },
    gym: { b: [6, 4], side: 'e' },
    pizza: { b: [7, 4], side: 'w' },
    // Hunter Park
    loft: { b: [9, 0], side: 's' },
    depot: { b: [10, 0], side: 's' },
    sportsbar: { b: [9, 1], side: 'w' },
    autobody: { b: [10, 1], side: 's' },
    warehouse: { b: [11, 1], side: 'w' },
    gas: { b: [10, 2], side: 's' },
    motel: { b: [11, 2], side: 's' },
    liquor: { b: [12, 2], side: 'w' },
    // Canyon Crest
    bank: { b: [9, 3], side: 'n' },
    dispensary: { b: [10, 3], side: 'w' },
    estate: { b: [11, 3], side: 's' },
    mansion: { b: [12, 3], side: 'w' },
    golf: { b: [10, 4], side: 'n', w: 2, h: 2 },
    // corner stores (the downtown ones have a guard)
    stores: [{ b: [2, 1], side: 'e' }, { b: [4, 3], side: 's' }, { b: [8, 4], side: 'w' }, { b: [6, 5], side: 'n' }, { b: [9, 2], side: 'w' }],
  },
  // blocks with nothing to do in them. label: what the map calls it
  fill: [
    { b: [1, 1], kind: 'houses', label: 'HOUSES' }, { b: [1, 2], kind: 'houses', label: 'HOUSES' }, { b: [1, 3], kind: 'houses', label: 'HOUSES' },
    { b: [1, 4], kind: 'houses', label: 'HOUSES' }, { b: [0, 3], kind: 'houses', label: 'HOUSES' },
    { b: [0, 5], kind: 'park', label: 'LA SIERRA PARK' }, { b: [6, 3], kind: 'park', label: 'WHITE PARK' },
    { b: [5, 1], kind: 'mountain', w: 1, h: 2, label: 'MT. RUBIDOUX' },
    { b: [7, 1], kind: 'hotel', label: 'MISSION BELL HOTEL' },
    { b: [8, 0], kind: 'offices', label: 'OFFICES' }, { b: [5, 5], kind: 'offices', label: 'OFFICES' }, { b: [7, 5], kind: 'offices', label: 'OFFICES' },
    { b: [8, 5], kind: 'apartments', label: 'APARTMENTS' },
    { b: [11, 0], kind: 'rail', w: 2, h: 1, label: 'RAIL YARD + CONTAINERS' }, { b: [12, 1], kind: 'yard', label: 'CONTAINER YARD' },
    { b: [9, 4], kind: 'hillhomes', label: 'HILLSIDE HOMES' }, { b: [12, 4], kind: 'hillhomes', label: 'HILLSIDE HOMES' },
    { b: [9, 5], kind: 'grove', label: 'CITRUS GROVE' }, { b: [12, 5], kind: 'grove', label: 'CITRUS GROVE' },
  ],
  // the Santa Ana River takes the northwest corner: columns 0 to cols-1 of row 0
  river: { cols: 6, label: 'SANTA ANA RIVER' },
  // walking-only street: [line, row]
  walk: [[7, 1], [7, 2]],
  // the freeway along the south edge; its on-ramp is at N-S line `ramp` (closed until there's another city to go to)
  freeway: { name: '91 FREEWAY', ramp: 5 },

  // street names. N-S: per line, [up to row (exclusive), name]. E-W: per line, [up to column (exclusive), name]
  ns: [
    [[6, 'PIERCE ST']], [[6, 'GOLDEN AVE']], [[6, 'LA SIERRA AVE']], [[6, 'POLK ST']], [[6, 'TYLER ST']], [[6, 'VAN BUREN BLVD']], [[6, 'MARKET ST']],
    [[6, 'MAIN ST']], [[6, 'LEMON ST']], [[6, 'CHICAGO AVE']],
    [[3, 'IOWA AVE'], [6, 'EL CERRITO DR']], [[3, 'NORTHGATE ST'], [6, 'CANYON CREST DR']], [[3, 'MICHIGAN AVE'], [6, 'COUNTRY CLUB DR']], [[3, 'MT. VERNON AVE'], [6, 'SYCAMORE CANYON BLVD']],
  ],
  ew: [
    [[9, '1ST ST'], [13, 'PALMYRITA AVE']],
    [[5, 'GRAMERCY PL'], [9, '3RD ST'], [13, 'COLUMBIA AVE']],
    [[5, 'COLLETT AVE'], [9, 'MISSION INN AVE'], [13, 'MARLBOROUGH AVE']],
    [[5, 'HOLE AVE'], [13, 'UNIVERSITY AVE']],
    [[6, 'MAGNOLIA AVE'], [9, '14TH ST'], [13, 'MARTIN LUTHER KING BLVD']],
    [[3, 'CALIFORNIA AVE'], [13, 'CENTRAL AVE']],
    [[5, 'INDIANA AVE'], [9, 'ARLINGTON AVE'], [13, 'ALESSANDRO BLVD']],
  ],
  // corner buyers stand on the northwest corner of these blocks: 5 in La Sierra, 3 Downtown, 4 in Hunter Park, 1 in Canyon Crest
  buyers: [[2, 2], [4, 3], [0, 4], [2, 5], [3, 1], [8, 1], [6, 3], [7, 5], [9, 1], [10, 2], [12, 1], [10, 0], [12, 3]],
};
