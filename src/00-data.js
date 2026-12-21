'use strict';
// ---------- Rules and numbers ----------
// Everything you would change to rebalance the game: costs, health, damage, speeds, ages, training times.
// Plain numbers and lists only, so this file has to load before the others.

const VILLAGER_COUNT = 5;
const UNIT_SPEED = 4;      // units per second, for villagers
const MARCH_SPEED = 4.2;   // soldiers walk slower than villagers, so a battle can be watched
const UNIT_RADIUS = 0.45;      // paths keep this much clear of walls and water
const BODY_RADIUS = 0.25;      // how much room a person takes up among other people: about as deep as the body
const TC_SIZE = 9;             // town center footprint
const GATE_MAX = 3;            // widest gate, in wall blocks
const FOOT = ['villager', 'soldier', 'halberdier', 'archer', 'musketeer', 'discoverer'];
const HERO_RETURN = 60;         // seconds before a fallen Discoverer is back
const BEAR_COUNT = 12;
const POP_COST = { giant: 10, discoverer: 0, boat: 1, warboat: 2, horseman: 2, horseArcher: 2, knight: 4, cannon: 5, culverin: 5, ram: 3, mortar: 5 };
const TRAINS = { dock: ['boat', 'warboat'], townCenter: ['villager', 'scout'], barracks: ['soldier', 'halberdier', 'archer', 'musketeer'],
  stable: ['horseman', 'horseArcher', 'knight'], workshop: ['cannon', 'culverin', 'ram'] };
// Things a building does at once, without training anything
// Blacksmith upgrades, one unit type each. 'damage' and 'hp' grow by UPGRADE.
const UPGRADES = {
  tools: { name: 'Villager: metal tools', unit: 'villager', cost: { wood: 100, gold: 60 } },
  soldierWeapon: { name: 'Soldier: steel spear', unit: 'soldier', stat: 'damage', cost: { food: 150, gold: 100 } },
  soldierArmour: { name: 'Soldier: armour', unit: 'soldier', stat: 'hp', cost: { food: 120, gold: 60 } },
  archerWeapon: { name: 'Archer: longbow', unit: 'archer', stat: 'damage', cost: { wood: 150, gold: 90 } },
  archerArmour: { name: 'Archer: armour', unit: 'archer', stat: 'hp', cost: { food: 100, gold: 60 } },
  horsemanWeapon: { name: 'Horseman: war lance', unit: 'horseman', stat: 'damage', cost: { food: 200, gold: 130 } },
  horsemanArmour: { name: 'Horseman: horse armour', unit: 'horseman', stat: 'hp', cost: { food: 150, gold: 100 } },
  horseArcherWeapon: { name: 'Horse archer: war bow', unit: 'horseArcher', stat: 'damage', cost: { wood: 150, gold: 120 } },
  horseArcherArmour: { name: 'Horse archer: armour', unit: 'horseArcher', stat: 'hp', cost: { food: 140, gold: 100 } },
  cannonWeapon: { name: 'Cannon: bronze barrel', unit: 'cannon', stat: 'damage', cost: { wood: 200, gold: 200 } },
  cannonArmour: { name: 'Cannon: iron shield', unit: 'cannon', stat: 'hp', cost: { wood: 150, gold: 100 } },
  culverinWeapon: { name: 'Long cannon: gilded barrel', unit: 'culverin', stat: 'damage', cost: { wood: 220, gold: 200 } },
  ramWeapon: { name: 'Ram: iron spikes', unit: 'ram', stat: 'siege', cost: { wood: 160, gold: 100 } },
  boatWeapon: { name: 'War boat: deck gun (1/2)', unit: 'warboat', stat: 'damage', cost: { wood: 200, gold: 120 } },
  boatTwin: { name: 'War boat: side cannons (2/2)', unit: 'warboat', stat: 'damage', needs: 'boatWeapon', cost: { wood: 280, gold: 180 } },
  boatArmour: { name: 'War boat: iron hull (1/2)', unit: 'warboat', stat: 'hp', cost: { wood: 200, gold: 120 } },
  boatSails: { name: 'War boat: second mast (2/2)', unit: 'warboat', stat: 'speed', needs: 'boatArmour', cost: { wood: 260, gold: 160 } },

  stoneWall: { name: 'Walls: stone', building: true, cost: { wood: 120, gold: 80 } },
  towerHeight: { name: 'Tower: high roof (1/3)', building: true, cost: { wood: 120, gold: 80 } },
  towerArrows: { name: 'Tower: twin arrows (2/3)', building: true, needs: 'towerHeight', cost: { wood: 160, gold: 120 } },
  towerFire: { name: 'Tower: fire arrows (3/3)', building: true, needs: 'towerArrows', cost: { wood: 220, gold: 160 } },
  millPlough: { name: 'Mill: iron plough (1/2)', building: true, cost: { wood: 150, gold: 70 } },
  millSails: { name: 'Mill: great sails (2/2)', building: true, needs: 'millPlough', cost: { wood: 220, gold: 120 } },
  cottonGin: { name: 'Cotton farm: cotton gin', building: true, cost: { wood: 160, gold: 90 } },
  fortressKeep: { name: 'Fortress: great keep (1/2)', building: true, cost: { wood: 250, gold: 200 } },
  fortressGuns: { name: 'Fortress: cannon turrets (2/2)', building: true, needs: 'fortressKeep', cost: { wood: 300, gold: 300 } },
  mineBraces: { name: 'Mine: timber braces', building: true, cost: { wood: 200, gold: 120 } },
  drawbridge: { name: 'New bridges: drawbridge', building: true, cost: { wood: 150, gold: 90 } },

  // Researched at the library, for everyone
  libCarry: { name: 'Library: baskets and packs', library: true, cost: { wood: 150, gold: 100 } },
  libMaps: { name: 'Library: maps and spyglasses', library: true, cost: { wood: 80, gold: 80 } },
  libHunting: { name: 'Library: hunting lore', library: true, cost: { food: 100, gold: 60 } },
  libDrill: { name: 'Library: drill manuals', library: true, cost: { food: 150, gold: 150 } },
  libScholars: { name: 'Library: scholars', library: true, cost: { food: 250, gold: 200 } },
};
const CAPACITY = { warboat: 10, mine: 10, tower: 10, fortress: 20, townCenter: Infinity };
const ACTIONS = { market: ['sellWood', 'sellFood'] };
const SALE_GOLD = 40;           // gold for selling 100 wood or food
const UPGRADE = 1.15;           // each blacksmith upgrade adds fifteen in a hundred
const SPEED_UP = 1.15;
const UPGRADE_NOTES = { libCarry: ' (carry 50% more)', libMaps: ' (+2 sight)', libHunting: ' (+25% meat)', libDrill: ' (train 20% faster)', libScholars: ' (ages 25% faster)', millPlough: ' (+15% food)', millSails: ' (+15% food)', cottonGin: ' (+25% gold)', towerHeight: ' (+3 range)', towerArrows: ' (shoots twice)',
  towerFire: ' (burning arrows)', fortressKeep: ' (+3 range)', fortressGuns: ' (cannon fire)', stoneWall: ' (tougher walls)', drawbridge: ' (bridges can be raised)', mineBraces: ' (wood per villager 0.1 \u2192 0.05/s)' };
const TOWER = { range: 11, damage: 3.6, reload: 1.2 };
const FORTRESS = { range: 16, damage: 4.5, reload: 1.2, arrows: 5 };       // a volley of `arrows`, one more for every 5 people inside
const HEAL_RANGE = 8;
const HEAL_RATE = 4;            // health per second
const BRIDGE_WIDTH = 4;         // two rows of river blocks
const UNIT_NAMES = { villager: 'Villager (V)', soldier: 'Soldier (T)', archer: 'Archer (R)', boat: 'Fishing boat (G)', warboat: 'War boat (T)',
  horseman: 'Horseman (Z)', horseArcher: 'Horse archer (X)', cannon: 'Cannon (C)',
  culverin: 'Long cannon (Z)', ram: 'Battering ram (X)', mortar: 'Mortar (X)', musketeer: 'Musketeer (C)', knight: 'Knight (C)', scout: 'Scout (C)', halberdier: 'Halberdier' };
const START_STOCK = { gold: 100, food: 200, wood: 100, metal: 100, xp: 0 };
const SHIPMENTS = {
  // Paid in xp: a crate of goods arrives at the town center, and villagers unpack it like any other resource
  shipFood: { name: 'Shipment: 500 food crate', kind: 'food', amount: 500, xp: 40 },
  shipWood: { name: 'Shipment: 500 wood crate', kind: 'wood', amount: 500, xp: 40 },
  shipGold: { name: 'Shipment: 400 gold crate', kind: 'gold', amount: 400, xp: 60 },
  shipMetal: { name: 'Shipment: 400 iron crate', kind: 'metal', amount: 400, xp: 60 },
};
const COSTS = {
  shipFood: { xp: SHIPMENTS.shipFood.xp },
  shipWood: { xp: SHIPMENTS.shipWood.xp },
  shipGold: { xp: SHIPMENTS.shipGold.xp },
  shipMetal: { xp: SHIPMENTS.shipMetal.xp },
  post: { wood: 100 },
  townCenter: { wood: 250, gold: 150 },
  house: { wood: 50 },
  mill: { wood: 100 },
  barracks: { wood: 175 },
  dock: { wood: 150 },
  wall: { wood: 5 },            // for each block
  gate: { wood: 30 },
  lumberCamp: { wood: 100 },
  miningCamp: { wood: 100 },
  mine: { wood: 400 },
  market: { wood: 175 },
  cottonFarm: { wood: 120 },
  bridge: { wood: 80 },
  stable: { wood: 175 },
  workshop: { wood: 200, gold: 60 },
  blacksmith: { wood: 150 },
  tower: { wood: 60, gold: 80 },
  lighthouse: { wood: 120, gold: 50 },
  outpost: { wood: 25, metal: 25 },
  healer: { wood: 120, gold: 40 },
  huntingLodge: { wood: 100 },
  library: { wood: 200, gold: 80 },
  sellWood: { wood: 100 },
  sellFood: { food: 100 },
  toggle: {},
  demolish: {},
  fortress: { wood: 300, gold: 400 },
  culverin: { wood: 60, gold: 150, metal: 250 },
  ram: { wood: 140, gold: 60 },
  mortar: { wood: 100, gold: 200, metal: 250 },
  eject: {},
  makeGate: { wood: 30 },
  boat: { wood: 40 },
  warboat: { wood: 100, gold: 50 },
  villager: { food: 100 },
  soldier: { food: 100, gold: 60 },
  halberdier: { food: 60, wood: 40 },                       // cheap, and death to horses
  archer: { wood: 60, gold: 60 },
  horseman: { food: 110, gold: 110 },
  horseArcher: { food: 50, wood: 50, gold: 90 },
  cannon: { wood: 50, gold: 150, metal: 300 },
  scout: { gold: 110 },
  musketeer: { food: 40, gold: 100, metal: 60 },            // also arrives by shipment
  knight: { food: 150, gold: 200, metal: 100 },             // very expensive, and four people's room
};
// What a unit, building or upgrade is worth in resources (the score counts with this)
const worth = type => Object.entries(COSTS[type] ?? {}).reduce((sum, [kind, amount]) => sum + (kind === 'xp' ? 0 : amount), 0);
// The town center climbs through these; 'cost' and 'time' are for reaching that age
const AGES = [
  { name: 'Village' },
  { name: 'Town', cost: { food: 500 }, time: 130 },
  { name: 'Castle', cost: { food: 800, gold: 200 }, time: 160 },
  { name: 'Empire', cost: { food: 1000, gold: 800 }, time: 190 },
];
// Anything not listed is there from the start
const AGE_OF = {
  cottonFarm: 2, cottonGin: 3, barracks: 2, market: 2, bridge: 2, tower: 2, lighthouse: 2, outpost: 1, soldier: 2, halberdier: 2, archer: 2,
  stable: 3, blacksmith: 3, healer: 3, horseman: 3, horseArcher: 3, stoneWall: 3, warboat: 2,
  boatTwin: 4, boatSails: 4, towerFire: 4, millSails: 4,
  fortress: 3, fortressKeep: 3, fortressGuns: 4, culverin: 4, ram: 4, mortar: 4, culverinWeapon: 4, ramWeapon: 4,
  workshop: 4, musketeer: 4, knight: 4, cannon: 4, cannonWeapon: 4, cannonArmour: 4, drawbridge: 4, mineBraces: 3,
  library: 3, libCarry: 3, libMaps: 3, libHunting: 3, libDrill: 3, libScholars: 4,
};
// How hard each attacker hits a building, against its normal attack
const BUILDING_BITE = { giant: 3, cannon: 1.5, culverin: 0.5, warboat: 0.5 };
const COTTON_WORKERS = 10;
const MINE_SPACING = 25;                         // no two mines closer than this
const FARMHOUSE_HALF = 1.6;     // the house in the middle of a cotton farm is solid
// Where each worker stands, between the rows around the house
const COTTON_SPOTS = [[-2, -3.5], [0, -3.5], [2, -3.5], [-2, 3.5], [0, 3.5], [2, 3.5],
  [-3.5, -1], [-3.5, 1], [3.5, -1], [3.5, 1]];
const COTTON_RATE = 0.4;        // gold per second for each worker
const MINE_RATE = 0.3;          // iron per second for each villager inside a mine; gold comes up at half that
const MILL_RATE = 0.5;          // food per second for each worker
const MILL_SPOTS = [[-3.8, -3.6], [-2.4, -3.6], [2.4, -3.6], [3.8, -3.6], [-3.8, 3.6], [-2.4, 3.6], [2.4, 3.6], [3.8, 3.6],
  [0, -4.2], [0, 4.2]];
const CARRY = 10;               // how much a villager carries per trip
const carryOf = v => (v.owner.upgrades.has('libCarry') ? CARRY * LIBRARY.carry : CARRY) * (swift ? SWIFT_CARRY : 1);
const GATHER_RATE = 0.7;          // resources per second
const CRATE_RATE = 5, CRATE_LOAD = 3;    // goods sent from home are packed ready: unpacked this much faster, and more carried
const MORTAR_SETUP = 1.5;       // seconds to set a mortar down after it has moved
const MELEE_RELOAD = 1.67;       // seconds between a hand weapon's blows (everyone else: ATTACK_COOLDOWN, or their own)
const STATS = {
  villager: { hp: 30, damage: 2.4, speed: UNIT_SPEED, radius: BODY_RADIUS, range: 6 },   // a small bow; used only when ordered
  soldier: { hp: 120, damage: 6, reload: MELEE_RELOAD, reach: 1.5, speed: MARCH_SPEED, radius: BODY_RADIUS },
  halberdier: { hp: 90, damage: 7, reload: MELEE_RELOAD, reach: 2.2, speed: MARCH_SPEED, radius: BODY_RADIUS },
  // The hero: one to a town, tough, quick and far-sighted
  discoverer: { hp: 330, damage: 8, speed: 7.1, radius: 0.4, range: 8 },
  archer: { hp: 75, damage: 6.5, speed: MARCH_SPEED, radius: BODY_RADIUS, range: 10 },
  boat: { hp: 60, damage: 0, speed: 7.2, radius: 0.8 },                  // only fishes
  warboat: { hp: 180, damage: 7.2, speed: 7.2, radius: 1, range: 9 },      // fights and carries
  horseman: { hp: 165, damage: 7.2, reload: MELEE_RELOAD, reach: 1.9, speed: 7.8, radius: 0.5 },
  horseArcher: { hp: 105, damage: 5.3, speed: 7.4, radius: 0.5, range: 7 },
  scout: { hp: 60, damage: 2, reload: MELEE_RELOAD, reach: 1.4, speed: 9, radius: 0.45 },                      // fast and light: made to find things, not to fight
  knight: { hp: 330, damage: 12, reload: MELEE_RELOAD, reach: 1.9, speed: 7.2, radius: 0.5 },                              // from the stable (very expensive) or by shipment
  musketeer: { hp: 105, damage: 14.4, speed: MARCH_SPEED, radius: BODY_RADIUS, range: 10, reload: 2 },
  // Slow and fragile, but hits hard from far away and hurts everything near the hit
  cannon: { hp: 80, damage: 18, speed: 3.25, radius: 0.65, range: 14, reload: 4, splash: 2.5 },
  // A thin, very long barrel: outranges the cannon and wrecks other guns
  culverin: { hp: 50, damage: 16, speed: 3.25, radius: 0.65, range: 21, reload: 5 },
  // Only good against buildings
  ram: { hp: 240, damage: 0, siege: 80, speed: 3, radius: 0.75, reload: MELEE_RELOAD },
  // Carried by two men and set down to fire: from very far it wrecks buildings, and cannot hurt anything that moves.
  // Needs the figures in village/ingame.js to be drawn
  mortar: { hp: 90, damage: 0, siege: 120, speed: 2.2, radius: 0.65, range: 28, reload: 7 },
  // Sleeps somewhere on the map until a town feeds him. His hammer catches everyone round the blow
  giant: { hp: 1000, damage: 30, reach: 2.5, speed: MARCH_SPEED, radius: 1.1, reload: 2.17 },
  bear: { hp: 120, damage: 7.2, speed: 3, radius: 0.8 },
  deer: { hp: 70, damage: 0, speed: 4.4, radius: 0.5 },   // slower than people, so they can flee
  // What watches over a ruin's treasure: a soldier and an archer, only stronger
  guardSoldier: { hp: 200, damage: 8.5, reach: 1.5, speed: MARCH_SPEED, radius: BODY_RADIUS },
  guardArcher: { hp: 125, damage: 7.5, speed: MARCH_SPEED, radius: BODY_RADIUS, range: 10 },
};
// Armor takes points off every hit, by the kind of attack: swords and hooves are 'melee', arrows and shot are 'pierce'.
// Cannon balls and rams ('siege') ignore it. A hit always does at least 0.3.
const ARMOR = {
  villager: { melee: 0, pierce: 0 }, soldier: { melee: 4, pierce: 2 }, halberdier: { melee: 0, pierce: 0 }, archer: { melee: 0, pierce: 0 },
  scout: { melee: 0, pierce: 1 }, horseman: { melee: 2, pierce: 4 }, horseArcher: { melee: 0, pierce: 2 }, knight: { melee: 6, pierce: 6 },
  musketeer: { melee: 0, pierce: 2 }, discoverer: { melee: 4, pierce: 4 }, bear: { melee: 2, pierce: 0 },
  warboat: { melee: 4, pierce: 6 }, cannon: { melee: 0, pierce: 0 }, culverin: { melee: 0, pierce: 0 },
  ram: { melee: 0, pierce: 16 }, mortar: { melee: 0, pierce: 0 }, boat: { melee: 0, pierce: 0 },
};
const ATTACK_KIND = { villager: 'pierce', archer: 'pierce', horseArcher: 'pierce', musketeer: 'pierce', warboat: 'pierce', tower: 'pierce', fortress: 'pierce',
  cannon: 'siege', culverin: 'siege', ram: 'siege', mortar: 'siege' };
const ARMOR_SCALE = 0.3;         // damage was cut to 30%, so armor is too
const ATTACK_COOLDOWN = 2;      // seconds between hits
const HIT_SLOW = 0.5, HIT_SLOW_TIME = 1;      // a unit that is hit walks this much slower, for this many seconds; another hit restarts the time, no deeper
// Who has the edge on whom: every kind of attacker has a multiplier against each kind of victim (1 when not listed)
const GROUPS = { walking: ['soldier', 'halberdier', 'archer', 'musketeer', 'villager', 'discoverer'], horse: ['scout', 'horseman', 'horseArcher', 'knight'],
  gun: ['cannon', 'culverin', 'mortar'], archers: ['archer', 'musketeer'], soldiers: ['soldier', 'halberdier'], rams: ['ram'] };
const MATCHUPS = {
  soldier: { other: 1, rules: [['horse', 1.5]] },
  halberdier: { other: 1, rules: [['horse', 4]] },
  archer: { other: 1, rules: [['soldiers', 1.5]] },
  knight: { other: 1, rules: [['archers', 1.5]] },
  horseman: { other: 1, rules: [['gun', 2], ['archers', 2]] },
  horseArcher: { other: 1, rules: [['horse', 2.5], ['gun', 0.75]] },
  cannon: { other: 1, rules: [['walking', 3], ['gun', 1.5], ['horse', 1]] },
  culverin: { other: 0.75, rules: [['gun', 4], ['rams', 1]] },
};
const GROUP_NAMES = { walking: 'walking units', horse: 'horses', gun: 'cannons', archers: 'archers', soldiers: 'soldiers', rams: 'rams' };
// Stances: aggressive chases anything it sees; defensive chases a little and comes back; hold fights only what is in reach
const STANCES = { aggressive: 'Aggressive', defensive: 'Defensive', hold: 'Hold ground' };
const STANCE_LEASH = 14;
const HELP_RANGE = 8;           // idle fighters this close come to a friend's aid
const WINDUP = 0.3;             // from the start of a swing to the moment it lands
const GIANT_COST = { food: 2000 };
const SWING_TIME = WINDUP * 2;
const TRAIN_TIMES = { villager: 10, scout: 12, soldier: 14, halberdier: 14, archer: 16, musketeer: 22, knight: 30, horseman: 18, horseArcher: 20, boat: 14, warboat: 24, cannon: 36, culverin: 40, ram: 30, mortar: 40 };
const MAX_QUEUE = 5;
const BUILDING_GAP = 0;        // buildings may stand edge to edge
const BUILDINGS = {
  townCenter: { size: TC_SIZE, buildTime: 30 },
  house: { size: 3, buildTime: 8 },   // seconds for one villager
  mill: { size: 10, buildTime: 16 },
  dock: { size: 4, buildTime: 12 },
  lighthouse: { size: 3, buildTime: 18 },
  outpost: { size: 2, buildTime: 8 },
  wall: { size: 2, buildTime: 3 },
  gate: { size: 2, buildTime: 4 },
  lumberCamp: { size: 3, buildTime: 8 },
  miningCamp: { size: 3, buildTime: 8 },
  mine: { size: 4, buildTime: 14 },
  market: { size: 4, buildTime: 14 },
  cottonFarm: { size: 10, buildTime: 22 },
  bridge: { size: 4, buildTime: 16 },
  stable: { size: 5, buildTime: 16 },
  workshop: { size: 5, buildTime: 18 },
  blacksmith: { size: 4, buildTime: 14 },
  tower: { size: 2, buildTime: 12 },
  healer: { size: 3, buildTime: 12 },
  huntingLodge: { size: 5, buildTime: 12 },
  library: { size: 7, buildTime: 24 },
  fortress: { size: 12, buildTime: 60 },
  barracks: { size: 5, buildTime: 16 },
};
// How much battering each building takes
const BUILDING_HP = { townCenter: 2400, fortress: 5000, house: 400, mill: 450, barracks: 800, dock: 500, wall: 300,
  gate: 300, lumberCamp: 300, miningCamp: 300, mine: 600, market: 600, cottonFarm: 450, bridge: 500, stable: 800, workshop: 800,
  blacksmith: 700, tower: 800, healer: 450, lighthouse: 600, outpost: 400, huntingLodge: 400, library: 900 };
const ARROW_SPEED = 22;
const BOW_SPEED = 15, BALL_SPEED = 11;  // archers' arrows and cannonballs are slower, so there is time to get clear
// How steady each shooter's aim is; it drops with distance and against a target on the move
const ACCURACY = { archer: 0.95, horseArcher: 0.8, musketeer: 0.95, warboat: 0.8 };
const ARROW_STRETCH = 3;       // how far from its mark a shot comes low enough to hit somebody
const ARROW_GRAZE = 0.2;       // and how near to a body it has to pass
const ARROW_HEAD = 1.4;        // higher than this it goes over a person (bigger bodies stand higher)
const STRAY_DAMAGE = 0.5;      // what it does to somebody it was not meant for
const MORTAR_ARC = 0.45;      // a mortar's shell goes far higher still
const ARCING = ['archer', 'horseArcher'], ARC = 0.25;    // their arrows fly high: this much of the distance
// A cannon ball hurts everyone near where it lands. Horses are quick to get clear: only those close to the middle are caught.
const HORSE_SPLASH = 1;         // against the full blast radius of 2.5 for everyone else
const POST_COST = COSTS.post;
const REWARDS = [{ stock: 'gold', amount: 50 }, { stock: 'food', amount: 80 }, { stock: 'wood', amount: 80 },
  { unit: 'archer' }, { stock: 'metal', amount: 40 }];
// A relic lies where it was found until a Discoverer picks it up and brings it to their town
// center; from then on it earns for them. For a relic, `built` means someone is carrying it.
const RELIC_DELIVER = 3;           // how close to the town center's wall counts as home
// Work a villager can take up by himself: a building waiting to be finished, a farm or mill with a free place, or a source to gather from.
// It looks round (cx, cz) and never further than WORK_REACH, and only at what the villager can really walk to.
const WORK_REACH = 25;
// A computer town plays by sending the same commands a person does, and sees only what its own people see.
// It gathers, builds in a set order, trains an army, scouts, defends, and sends waves of soldiers at what it has found.
const AI_LEVELS = {
  easy:   { tick: 3.0, villagers: 20, first: 420, wave: 10, grow: 4, reserve: 60 },
  normal: { tick: 2.0, villagers: 32, first: 330, wave: 14, grow: 5, reserve: 30 },
  hard:   { tick: 1.2, villagers: 45, first: 240, wave: 20, grow: 6, reserve: 0 },
};
const MILITARY = ['soldier', 'halberdier', 'archer', 'horseman', 'horseArcher', 'knight', 'musketeer', 'cannon', 'culverin', 'ram', 'mortar'];

// ---------- Numbers that used to live next to the code that uses them ----------
// Population: every unit takes room, a town center gives 10 and a house 5, and no one may pass 150
const POP_MAX = 150, POP_PER_CENTRE = 10, POP_PER_HOUSE = 5, POP_PER_AGE = 10;
const DEFAULT_TRAIN_TIME = 12;          // seconds, for a unit that is not in TRAIN_TIMES
const TOWN_QUEUE = 10;                  // a town center queues more than other buildings (MAX_QUEUE)
const COTTON_GIN = 1.25;                // the cotton gin: more gold from the cotton farm
// How far each unit sees (squares); a hilltop adds HIGH_SIGHT and its shooters hit harder
const SIGHT = { discoverer: 16, scout: 15, villager: 9, soldier: 10, halberdier: 10, archer: 11, horseman: 12, horseArcher: 12, knight: 12, musketeer: 12,
  boat: 10, warboat: 12, cannon: 10, culverin: 13, ram: 7, mortar: 10 };
const BUILDING_SIGHT = { unfinished: 4, townCenter: 21, shooter: 5, barrier: 6, other: 9 };     // added to half its size, or to a tower's range
// Outposts and lighthouses see 22 squares, 31 from a hilltop (twice the area). A lighthouse sees two and a half times the area over water.
const LOOKOUT_SIGHT = 22, LOOKOUT_WIDE = 31, WATER_AREA = 2.5, SHORE_REACH = 8;
const HIGH_BONUS = 1.25, HIGH_SIGHT = 4;
// Hunting: a deer has 70 health, so a villager needs two arrows
const HUNT_DAMAGE = 36, HUNT_RANGE = 8, DEER_FOOD = 100;
const DEER_HERD = 14, DEER_RUN = 14, DEER_SPOOK = 5, DEER_WALK = 1.1;
const LODGE_MEAT = 0.25;                // meat dropped at a hunting lodge is worth this much more
// What the library's techs do
const LIBRARY = { carry: 1.5, sight: 2, meat: 0.25, training: 1.2, ages: 1.25 };

// ---------- Swift game ----------
// Chosen in the lobby: everything costs 70% less and takes 70% less time, and villagers gather far faster.
// Fighting and walking are as always.
const SWIFT_LEFT = 0.3;                 // what is left of a price or a wait
const SWIFT_GATHER = 3, SWIFT_CARRY = 2;       // times faster at the work, times more carried each trip
let swift = false;
// A winter map: snow for ground and roofs, ice on the water. village/winter.js does the dressing (it replaces setWinter);
// the game's own files only ask whether it is winter.
let winter = false;
function setWinter(on) { winter = Boolean(on); }
// Seasons (village/seasons.js): a new season every 20 minutes of play, two days of ten minutes each. The host's clock is
// sent to friends, who keep their own and are put right when theirs drifts.
let seasons = false, seasonClock = 0;
function setSeasons(on) { seasons = Boolean(on); }
function seasonSync(clock) { }
const gatherPace = () => swift ? SWIFT_GATHER : 1;
const waitLeft = () => swift ? SWIFT_LEFT : 1;           // for waits that are fixed numbers
const usualNumbers = new Map();                 // what the lists said before a swift game changed them
function setSwift(on) {
  swift = Boolean(on);
  const change = (list, key, swiftly) => {
    if (list?.[key] === undefined) return;
    if (!usualNumbers.has(list)) usualNumbers.set(list, {});
    const usual = usualNumbers.get(list);
    usual[key] ??= list[key];
    list[key] = swift ? swiftly(usual[key]) : usual[key];
  };
  const cheaper = amount => Math.max(1, Math.round(amount * SWIFT_LEFT));
  const sooner = seconds => Math.round(seconds * SWIFT_LEFT * 10) / 10;
  // several names share one price list, so each list is changed once; selling is a trade, not a price
  const prices = new Set([...Object.entries(COSTS).filter(([name]) => !name.startsWith('sell')).map(([, cost]) => cost),
    ...AGES.map(age => age.cost), GIANT_COST]);
  for (const cost of prices) for (const kind in cost) change(cost, kind, cheaper);
  for (const shipment of Object.values(SHIPMENTS)) change(shipment, 'xp', cheaper);
  for (const type in TRAIN_TIMES) change(TRAIN_TIMES, type, sooner);
  for (const age of AGES) change(age, 'time', sooner);
  for (const building of Object.values(BUILDINGS)) change(building, 'buildTime', sooner);
}
