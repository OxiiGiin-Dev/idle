// ===== Runestone content =====
// Every skill unlocks something new at each level in TIERS. To extend a skill,
// add rows to its list below; the engine picks everything up automatically.
// Internal ids (skill keys, item ids) stay stable for saves; display names are free to change.
//
// Action fields:
//   id, name, lv, ticks (0.6s each), xp
//   in:   { itemId: qty }              consumed per action
//   out:  { itemId: qty | [min,max] }  produced per action
//   rare: [[itemId, chance, qty, msg]] extra rolls each success
//   fail, failDrop, failMin            fail chance at unlock, drop per level above, floor
//   failOut, failMsg, stun (ticks)     what happens on a fail (no failMsg = quiet fail)
//   failKeep: true                     inputs are not used up on a fail
//   scale: n                           output multiplies by 1 + floor((level - lv) / n)
//   group, icon, msg, need             display options
// Item fields: stack, value, heal, slot/stats/req (gear), tool {skill, bonus, lv}, loot (openable)

const TIERS = [1, 9, 18, 27, 36, 45, 54, 63, 72, 81, 90, 99];
const XPH = i => 12000 * 1.22 ** i;                                   // target xp/hour per tier
const xpOf = (i, ticks, m = 1) => Math.max(1, Math.round(XPH(i) * m * ticks * 0.6 / 3600 * 2) / 2);
const val = (i, m = 1) => Math.max(1, Math.round(4 * 1.5 ** i * m)); // sell value
const gt = i => 4 + Math.floor(i / 3);                               // gathering ticks
const low = s => s.toLowerCase();
const lin = (a, b, i) => a + b * i;
const GATHER_FAIL = { fail: .3, failDrop: .02, failMin: .04 };      // quiet misses while gathering

const ITEMS = {};
const add = (id, name, shape, color, value, ex, extra) => (ITEMS[id] = Object.assign({ name, shape, color, value, ex }, extra || {}));
const wear = (id, slot, stats, req, extra) => Object.assign(ITEMS[id], { slot, stats, req }, extra || {});
const SKILLS = {};
const skill = (key, name, verb, scene, extra) => (SKILLS[key] = Object.assign({ name, verb, scene, actions: [] }, extra || {}));
const act = (k, a) => (SKILLS[k].actions.push(a), a);

add('coins', 'Gold', 'coin', '#e8b923', 0, 'Shiny gold coins.', { stack: true });
add('ashes', 'Ashes', 'ash', '#8d8d8d', 2, 'All that is left of a fire.');
add('burnt_fish', 'Burnt food', 'cooked', '#2a221c', 0, 'Whatever it was, it is charcoal now. Every burnt dish ends up as this.', { stack: true });
add('runestone', 'Blank runestone', 'blank', '#a8a4b8', 3, 'A smooth stone waiting for a rune.', { stack: true });
add('arrow_shaft', 'Wooden shaft', 'shaft', '#d8b47a', 0, 'A plain wooden shaft. Too cheap to sell: feather it and tip it to make arrows.', { stack: true });   // value 0: better logs give many shafts, so selling them would out-earn the logs
add('headless_arrow', 'Fletched shaft', 'arrow', '#d8b47a', 2, 'Feathered, but missing a tip.', { stack: true });
add('flax', 'Flax', 'flax', '#7aa0e0', 1, 'Weave it into linen.', { stack: true });
add('linen', 'Linen', 'linen', '#e8e0c8', 4, 'Woven flax, for robes, lines and traps.', { stack: true });
add('compost', 'Bucket of compost', 'compost', '#5a3a1a', 12, 'A bucket of compost. Mixed in when you plant, if Use compost is on.', { stack: true });
add('rich_compost', 'Bucket of rich compost', 'compost', '#3a2a12', 45, 'Compost enriched with ashes.', { stack: true });
add('star_compost', 'Bucket of starloam', 'compost', '#3a3a6a', 160, 'Rich compost steeped in starlight.', { stack: true });
add('bucket', 'Wooden bucket', 'bucket', '#a07a4a', 3, 'An empty bucket. Fill it from the compost bin.', { stack: true });
add('weeds', 'Weeds', 'herb', '#6a8a3a', 1, 'Pulled from your plots. Throw them in the compost bin.', { stack: true });
/* Compost: yield (harvest multiplier), disease (disease risk multiplier), grow (faster growth), keep (how much longer a grown crop
   lasts before it rots). The bin makes plain compost from weeds, dead crops and vegetables; add ashes while it fills for rich
   compost, then starlight for starloam. When it has rotted, empty it into wooden buckets (Building): one bucket each. Planting
   with compost gives the bucket back. */
const COMPOST = {
  compost: { name: 'Compost', yield: 1.4, disease: .4, grow: 0, keep: 1 },
  rich_compost: { name: 'Rich compost', yield: 1.7, disease: .2, grow: .1, keep: 1.5, add: { ashes: 10 }, from: 'compost' },
  star_compost: { name: 'Starloam', yield: 2, disease: .1, grow: .2, keep: 2, add: { starlight: 25 }, from: 'rich_compost' } };
const COMPOST_IDS = ['star_compost', 'rich_compost', 'compost'];   // best first

/* ======================= SKILLS (display names are original) ======================= */
// combat
skill('attack', 'Attack', 'Fighting', 'arena', { combat: true });
skill('strength', 'Strength', 'Fighting', 'arena', { combat: true });
skill('defence', 'Defence', 'Fighting', 'arena', { combat: true });
skill('vitality', 'Vitality', 'Fighting', 'arena', { combat: true, start: 10 });
skill('ranged', 'Ranged', 'Fighting', 'arena', { combat: true });
skill('magic', 'Magic', 'Fighting', 'arena', { combat: true });
skill('slayer', 'Slayer', 'Slaying', 'arena', { combat: true });
skill('prayer', 'Prayer', 'Offering', 'shrine');
// gathering (tool = required tool type, made by toolMaker)
// What each skill is for (shown when you hover or long-press it in the skill list)
const SKILL_DESC = {
  attack: 'Melee accuracy: how often your melee hits land. Higher levels let you wield better melee weapons.',
  strength: 'Melee power: raises your melee max hit.',
  defence: 'How often enemy attacks miss you. Higher levels let you wear better armour.',
  vitality: 'Your life points. Trained alongside every combat style.',
  ranged: 'Fighting with bows and arrows: raises ranged accuracy and max hit, and lets you use better bows.',
  magic: 'Casting combat spells with runes: unlocks stronger spells and better staffs, wands and orbs.',
  slayer: 'Hunting creatures that slayer masters assign you, for tokens and slayer-only monsters and gear. Kills on task build mastery of each creature; standing orders keep you on task while you are away.',
  prayer: 'Bury bones and offer them at the shrine. Prayers boost combat or skilling while they drain prayer points, and every level adds a little accuracy and defence.',
  woodcutting: 'Chop trees for logs, used for planks, bows, fires and furnace fuel.',
  mining: 'Mine rocks for ores, gems and runestones.',
  fishing: 'Catch fish to cook into food.',
  hunter: 'Track creatures for feathers, furs and hides. Every trap you unlock catches one more each round.',
  farming: 'Grow crops, herbs, flax and trees in your plots, in real time, and forage the wilds for seeds.',
  thieving: 'Pickpocket, rob stalls and burgle buildings. On heists you search rooms, pick locks (lockpicks from Smithing) and have to escape with your sack; Athletics and Strength help.',
  agility: 'Run obstacle courses: keep a clean pace for bonus xp and learn shortcuts as you level. Every level makes all your skills a little faster, raises your stamina and speeds up travel.',
  dungeoneering: 'Clear dungeon rooms and bosses for loot boxes and unique rewards. Rooms lean on your other skills: Athletics for traps, Thievery for vaults, Mining for cave-ins, Prayer for shrines.',
  divination: 'Siphon starlight from wisps and weave it into signs, portents and charms.',
  archaeology: 'Excavate dig sites for relic shards and artefacts, then restore them.',
  sailing: 'Sail voyages with your crew for loot, islands and sea chests. Give orders (haul, dive or raid), fit out your ships, send spare ships out by themselves and build up your islands.',
  firemaking: 'Burn logs on bonfires for buffs, and make incense.',
  cooking: 'Cook raw food so it heals you. Higher levels burn less.',
  smithing: 'Smelt ores into bars and forge tools, weapons and armour.',
  fletching: 'Carve bows, longbows, arrows and staves.',
  crafting: 'Make jewellery, leather armour, glass and gear from raw materials.',
  herblore: 'Brew potions from herbs.',
  runecrafting: 'Bind runestones into runes, and make staffs, wands, orbs and robes.',
  construction: 'Build rooms and furniture in your house for permanent bonuses, including the Bunkhouse for your workers.',
  summoning: 'Make pouches from charms and summon familiars that fight or skill with you.',
  invention: 'Salvage items into components, then build attunements for your gear, machine parts, charged devices that boost other skills, and auto machines that gather while you\'re away.',
};
skill('woodcutting', 'Woodcutting', 'Felling', 'woods', { tool: 'axe', toolMaker: 'Smithing' });
skill('mining', 'Mining', 'Mining', 'mine', { tool: 'pick', toolMaker: 'Smithing' });
skill('fishing', 'Fishing', 'Fishing', 'water', { tool: 'rod', toolMaker: 'Fletching' });
skill('hunter', 'Trapping', 'Hunting', 'hunt', { tool: 'trap kit', toolMaker: 'Crafting' });
skill('farming', 'Cultivation', 'Cultivating', 'farm', { passive: true, patchTool: 'trowel', toolMaker: 'Smithing' });
skill('thieving', 'Thievery', 'Thievery', 'thief');
skill('agility', 'Athletics', 'Running', 'rooftops');
skill('dungeoneering', 'Delving', 'Delving', 'delve');
skill('divination', 'Starlore', 'Siphoning', 'stars', { tool: 'star lens', toolMaker: 'Crafting' });
skill('archaeology', 'Excavation', 'Excavating', 'dig', { tool: 'mattock', toolMaker: 'Smithing' });
skill('sailing', 'Seafaring', 'Seafaring', 'sea');
// production
skill('firemaking', 'Pyrecraft', 'Burning', 'fire');
skill('cooking', 'Cooking', 'Cooking', 'kitchen');
skill('smithing', 'Smithing', 'Forging', 'forge');
skill('fletching', 'Fletching', 'Carving', 'workshop');
skill('crafting', 'Crafting', 'Crafting', 'bench');
skill('herblore', 'Apothecary', 'Brewing', 'apothecary');
skill('runecrafting', 'Runebinding', 'Binding', 'altar');
skill('construction', 'Building', 'Building', 'homestead');
skill('summoning', 'Invocation', 'Invoking', 'grove');
skill('invention', 'Tinkering', 'Inventing', 'tinker', { needs: { divination: 51, crafting: 51, smithing: 51 } });

/* ======================= RAW MATERIAL FAMILIES ======================= */
const WOODS = [['pine', 'Pine', '#9a6a3a'], ['birch', 'Birch', '#d8c8a0'], ['alder', 'Alder', '#a0603a'], ['elm', 'Elm', '#7a5228'],
  ['cedar', 'Cedar', '#a5673f'], ['blackthorn', 'Blackthorn', '#3e2c2c'], ['ironbark', 'Ironbark', '#5a5a5f'], ['silverleaf', 'Silverleaf', '#c9d1d4'],
  ['duskwood', 'Duskwood', '#4b3a5c'], ['emberwood', 'Emberwood', '#c0442a'], ['starwood', 'Starwood', '#d8c46a'], ['worldroot', 'Worldroot', '#3f7a5a']];
const logId = i => WOODS[i][0] + '_logs', logName = i => WOODS[i][1] + ' logs';
WOODS.forEach(([k, n, c], i) => add(logId(i), logName(i), 'log', c, val(i), `Logs from a ${low(n)} tree.`));

const GEMS = [['garnet', 'Garnet', '#b0203a'], ['peridot', 'Peridot', '#7ac83a'], ['amethyst', 'Amethyst', '#9a4ad0'], ['starstone', 'Starstone', '#e8f6ff']];
GEMS.forEach(([k, n, c], i) => { add('rough_' + k, 'Rough ' + low(n), 'ugem', c, val(3 + i * 2), `An uncut ${low(n)}.`); add(k, n, 'gem', c, val(4 + i * 2, 1.6), `A polished ${low(n)}.`); });
const GEMDROP = [['rough_garnet', 1 / 250], ['rough_peridot', 1 / 450], ['rough_amethyst', 1 / 800], ['rough_starstone', 1 / 1500]];

const ORES = [['copper', 'Copper', 0, '#d0742c'], ['tin', 'Tin', 0, '#c4c4c4'], ['iron', 'Iron', 1, '#a1563c'], ['coal', 'Coal', 2, '#151515'],
  ['silver', 'Silver', 3, '#dfe6ea'], ['cobalt', 'Cobalt', 4, '#3a5fcd'], ['gold', 'Gold', 5, '#e8b923'], ['verdite', 'Verdite', 6, '#3fae6a'],
  ['duskiron', 'Duskiron', 7, '#7a5aa8'], ['azurite', 'Azurite', 8, '#2a8fd6'], ['emberstone', 'Emberstone', 9, '#ff5a1f'],
  ['lunarite', 'Lunarite', 10, '#b9c8ff'], ['celestium', 'Celestium', 11, '#f2f0c0']];
const oreId = k => k === 'coal' ? 'coal' : k + '_ore';
ORES.forEach(([k, n, i, c]) => add(oreId(k), k === 'coal' ? 'Coal' : n + ' ore', 'ore', c, val(i), k === 'coal' ? 'Fuel for hotter forges.' : `A chunk of ${low(n)} ore.`));

const BARS = [
  ['bronze', 'Bronze', '#b8823d', 0, { copper_ore: 1, tin_ore: 1 }], ['iron', 'Iron', '#9097a0', 1, { iron_ore: 2 }], ['steel', 'Steel', '#c2c8d0', 2, { iron_ore: 1, coal: 2 }],
  ['silver', 'Silver', '#e4ecf0', 3, { silver_ore: 1 }], ['cobalt', 'Cobalt', '#3a5fcd', 4, { cobalt_ore: 1, coal: 3 }], ['gold', 'Gold', '#e8b923', 5, { gold_ore: 1 }],
  ['verdite', 'Verdite', '#3fae6a', 6, { verdite_ore: 1, coal: 4 }], ['duskiron', 'Duskiron', '#7a5aa8', 7, { duskiron_ore: 1, coal: 5 }], ['azurite', 'Azurite', '#2a8fd6', 8, { azurite_ore: 1, coal: 6 }],
  ['embersteel', 'Embersteel', '#e0562a', 9, { emberstone_ore: 1, coal: 7 }], ['lunarite', 'Lunarite', '#b9c8ff', 10, { lunarite_ore: 1, coal: 8 }], ['celestium', 'Celestium', '#f2eeb0', 11, { celestium_ore: 1, coal: 8 }]];
BARS.forEach(([k, n, c, i]) => add(k + '_bar', n + ' bar', 'bar', c, val(i, 1.95), `A bar of ${low(n)}.`));
ITEMS.steel_bar.value = 30; ITEMS.cobalt_bar.value = 58;   // worth more than the ore and coal that go into them
const TOOLMETALS = BARS.filter(b => b[0] !== 'silver' && b[0] !== 'gold'); // 10 metals for tools, weapons and armour

const FISH = [['silverfry', 'Silverfry', 'Net', '#d8dde4'], ['reedperch', 'Reedperch', 'Bait', '#8fa9c4'], ['brookfin', 'Brookfin', 'Lure', '#a6b56e'], ['gillback', 'Gillback', 'Bait', '#6f8a4a'],
  ['rosegill', 'Rosegill', 'Lure', '#e0806a'], ['bluefin', 'Bluefin', 'Spear', '#4a6a9a'], ['rockclaw', 'Rockclaw', 'Trap', '#c8452e'], ['bladefin', 'Bladefin', 'Spear', '#7d97b5'],
  ['flatgill', 'Flatgill', 'Deep-line', '#b9a98a'], ['deepjaw', 'Deepjaw', 'Spear', '#8c9aa6'], ['glideray', 'Glideray', 'Net', '#3d4a66'], ['starfin', 'Starfin', 'Lure', '#d8c46a']];
const HEALS = [3, 4, 6, 7, 9, 11, 12, 14, 16, 20, 22, 25];
FISH.forEach(([k, n, m, c], i) => {
  add('raw_' + k, 'Raw ' + low(n), 'fish', c, val(i), 'I should cook this first.');
  add(k, n, 'cooked', shade(c, -.18), val(i, 1.8), `Cooked ${low(n)}. Heals ${HEALS[i]}.`, { heal: HEALS[i] });
});

const BEASTS = [
  ['rabbit', 'Hare', 'Snare', 'rabbit_fur', 'Hare pelt', 'fur', '#d9cbb4'], ['pheasant', 'Pheasant', 'Net', 'feather', 'Feathers', 'feather', '#c8803a'],
  ['fox', 'Fox', 'Trap', 'fox_fur', 'Fox pelt', 'fur', '#d0661f'], ['boar', 'Wild boar', 'Pit-trap', 'boar_hide', 'Boar hide', 'hide', '#6b4a32'],
  ['deer', 'Red stag', 'Track', 'deer_hide', 'Stag hide', 'hide', '#a07850'], ['lynx', 'Lynx', 'Trap', 'lynx_pelt', 'Lynx pelt', 'fur', '#c9b48a'],
  ['wolf', 'Grey wolf', 'Track', 'wolf_pelt', 'Wolf pelt', 'fur', '#7a7a80'], ['bear', 'Cave bear', 'Pit-trap', 'bear_hide', 'Bear hide', 'hide', '#4a3222'],
  ['griffin', 'Griffin', 'Lure', 'griffin_feather', 'Griffin plume', 'feather', '#e0c060'], ['basilisk', 'Basilisk', 'Mirror-trap', 'basilisk_scale', 'Basilisk scale', 'scale', '#4f8f4a'],
  ['wyvern', 'Wyvern', 'Net', 'wyvern_scale', 'Wyvern scale', 'scale', '#7a3a8a'], ['phoenix', 'Phoenix', 'Lure', 'phoenix_feather', 'Phoenix plume', 'feather', '#ff6a1f']];
BEASTS.forEach(([k, n, m, id, item, shape, c], i) => add(id, item, shape, c, val(i, 1.4), `Taken from a ${low(n)}.`, id === 'feather' ? { stack: true } : null));

const HERBS = [['sweetleaf', 'Sweetleaf', '#7cc04a'], ['marrowroot', 'Marrowroot', '#c9a46a'], ['bitterwort', 'Bitterwort', '#5f8f3a'], ['sunpetal', 'Sunpetal', '#f0c419'],
  ['frostmint', 'Frostmint', '#8fd8e8'], ['duskbloom', 'Duskbloom', '#7a4ab0'], ['ironthistle', 'Ironthistle', '#8a8f98'], ['glimmerweed', 'Glimmerweed', '#b8f0a0'],
  ['bloodmoss', 'Bloodmoss', '#a01e2a'], ['embercap', 'Embercap', '#e8602a'], ['starblossom', 'Starblossom', '#f2e6a0'], ['dragonvine', 'Dragonvine', '#2f8f5a']];
HERBS.forEach(([k, n, c], i) => {
  add(k + '_seed', n + ' seed', 'seed', shade(c, -.15), val(i, .6), 'Plant it in a herb bed.', { stack: true });
  add('grimy_' + k, 'Unwashed ' + low(n), 'grimy', shade(c, -.3), val(i, .6), 'Wash it with Apothecary before brewing.');
  add(k, n, 'herb', c, val(i, .9), `A clean bunch of ${low(n)}.`);
});

const RUNES = [['wind', 'Wind', '#d8f0ff'], ['tide', 'Tide', '#3a8fe0'], ['stone', 'Stone', '#c09060'], ['flame', 'Flame', '#ff5a1f'], ['frost', 'Frost', '#9fe8ff'], ['storm', 'Storm', '#c8b0ff'],
  ['life', 'Life', '#5fd65a'], ['shadow', 'Shadow', '#9a5ad0'], ['light', 'Light', '#fff0a0'], ['void', 'Void', '#e02aa0'], ['star', 'Star', '#ffd84a'], ['primal', 'Primal', '#ff3a3a']];
RUNES.forEach(([k, n, c], i) => add(k + '_rune', n + ' rune', 'rune', c, val(i, .7), `A rune humming with ${low(n)} magic.`, { stack: true }));

const BONES = [['brittle_bones', 'Brittle bones', '#e8e0c8'], ['bones', 'Bones', '#ece4cc'], ['thick_bones', 'Thick bones', '#e0d6b8'], ['beast_bones', 'Beast bones', '#d8c8a0'],
  ['heavy_bones', 'Heavy bones', '#cfc2a0'], ['brute_bones', 'Brute bones', '#c8b890'], ['cave_bones', 'Cave bones', '#b8b0a0'], ['spirit_dust', 'Spirit dust', '#a8c8e8'],
  ['giant_bones', 'Giant bones', '#e8d8b0'], ['shadow_relic', 'Shadow relic', '#6a5a8a'], ['wyrm_bones', 'Wyrm bones', '#c8e0b0'], ['elder_bones', 'Elder bones', '#f0e0a0']];
BONES.forEach(([id, n, c], i) => add(id, n, id === 'spirit_dust' ? 'dust' : id === 'shadow_relic' ? 'gem' : 'bones', c, val(i, .8), 'Remains of a slain foe.'));

/* ======================= TOOLS (gathering needs at least the bronze/pine tier) ======================= */
const toolDesc = (skillKey, bonus, lv) => skillKey === 'farming' ? `+${Math.round(bonus * 100)}% ${SKILLS[skillKey].name} yield. Needs ${SKILLS[skillKey].name} ${lv}. Goes on your toolbelt.`
  : `Tool power ${GATHER_TOOL.power(TIERS.indexOf(lv))}. Needs ${SKILLS[skillKey].name} ${lv}. Goes on your toolbelt.`;
// Gathering: your tool's power is how much durability each swing removes; nodes need a tool no more than `gap` tiers below them.
const GATHER_TOOL = { minTicks: 3, durMult: 1.15,   // minTicks: a node always takes at least 3 swings, so a strong tool can't strip low nodes faster than high ones pay
  power: ti => 8 + 3 * ti, nodeDur: tier => 40 + 25 * tier,  // durMult: nodes are 15% tougher since gathering no longer uses stamina
  gap: 2, xpPerSwing: false }; // xp is given when the resource is collected (set true for xp on every swing)
const METAL_TOOLS = [['axe', 'felling axe', 'hatchet', 'woodcutting', 2], ['pick', 'pick', 'pickaxe', 'mining', 2], ['trowel', 'trowel', 'trowel', 'farming', 1], ['mattock', 'mattock', 'pickaxe', 'archaeology', 2]];
METAL_TOOLS.forEach(([key, nm, shape, sk, bars]) => TOOLMETALS.forEach(([k, n, c, i], t) => {
  const id = `${k}_${key}`, bonus = Math.round((0.05 + 0.08 * t) * 100) / 100;
  add(id, `${n} ${nm}`, shape, c, val(i, 3 * bars), toolDesc(sk, bonus, TIERS[i]), { tool: { skill: sk, bonus, lv: TIERS[i] } });
  act('smithing', { id, group: 'Tools', name: `${n} ${nm}`, lv: TIERS[i], ticks: 3 + bars, xp: xpOf(i, 3 + bars, 1.4), in: { [k + '_bar']: bars }, out: { [id]: 1 }, msg: `You forge a ${low(n)} ${nm}.` });
}));
WOODS.forEach(([k, n, c], i) => {
  const bonus = Math.round((0.04 + 0.065 * i) * 100) / 100;
  add(k + '_rod', `${n} rod`, 'rod', c, val(i, 3), toolDesc('fishing', bonus, TIERS[i]), { tool: { skill: 'fishing', bonus, lv: TIERS[i] } });
  add(k + '_trap', `${n} trap kit`, 'trap', c, val(i, 3), toolDesc('hunter', bonus, TIERS[i]), { tool: { skill: 'hunter', bonus, lv: TIERS[i] } });
});
const STARTER_KIT = { bronze_axe: 1, bronze_pick: 1, bronze_trowel: 1, pine_rod: 1, pine_trap: 1, fishing_net: 1, turnip_seed: 15, flax_seed: 10, charcoal: 10 };
const STARTER_KIT_2 = { glass_lens: 1, bronze_mattock: 1 }; // given once to every save, new or old

/* ======================= GATHERING ======================= */
add('bird_nest', 'Fallen nest', 'nest', '#8a6a3a', 30, 'Something might be tucked inside.'); // loot filled in below
WOODS.forEach(([k, n], i) => act('woodcutting', { id: logId(i), name: i === 11 ? n : n + ' tree', lv: TIERS[i], ticks: gt(i), xp: xpOf(i, gt(i)), out: { [logId(i)]: 1 }, ...GATHER_FAIL,
  rare: [['bird_nest', 1 / 150, 1, 'A fallen nest drops from the branches!']], msg: `You get some ${low(logName(i))}.` }));

act('mining', { id: 'runestone', name: 'Runestone quarry', lv: 1, ticks: 3, xp: xpOf(0, 3, .8), out: { runestone: 1 }, ...GATHER_FAIL, msg: 'You chip out a blank runestone.' });
// Mining works like a rock with durability: every swing chips away at it (and gives xp); when it breaks you get the ore.
// (Gathering used to drain stamina; now nodes are just tougher, see GATHER_TOOL.durMult.) Rockertunities are glowing
// weak spots: click one for a triple-strength swing. Stone spirits (rare) add a bonus bar when smelting that ore.
const MINING = { durPerTick: 10, rest: 10, stamina: L => 40 + L, rockChance: 1 / 30, rockTicks: 8, rockMult: 3, spirit: 1 / 150 };
// Star streak: tapping the star while gathering raises a gathering-xp multiplier by `step` up to `max`;
// each star you let fade lowers it by `miss`, never below 1 (so idle players lose nothing).
const STREAK = { step: .1, max: 1.5, miss: .25 };
// Gathering skills that work this way: node name, opportunity name, what you do to it
const GATHER = {
  mining: { node: 'Rock', opp: 'Weak spot', hit: 'You strike the glowing weak spot!', icon: '✦' },
  woodcutting: { node: 'Tree', opp: 'Golden notch', hit: 'You chop into the golden notch!', icon: '✧' },
  fishing: { node: 'Shoal', opp: 'Bubbling water', hit: 'You cast into the bubbling water!', icon: '◎' },
  divination: { node: 'Wisp', opp: 'Bright mote', hit: 'You catch the bright mote!', icon: '✺' },
  archaeology: { node: 'Dig site', opp: 'Glinting soil', hit: 'You dig into the glinting soil!', icon: '✶' },
  hunter: { node: 'Trail', opp: 'Fresh tracks', hit: 'You follow the fresh tracks!', icon: '❖' } };
ORES.filter(o => o[0] !== 'coal').forEach(([k, n, i, c]) => add(k + '_spirit', `${n} stone spirit`, 'dust', c, val(i, 3), `Smelting ${low(n)} with this in your bank gives a bonus bar.`, { stack: true }));
ORES.forEach(([k, n, i]) => act('mining', { id: oreId(k), name: k === 'coal' ? 'Coal seam' : n + ' rock', lv: TIERS[i], ticks: gt(i), xp: xpOf(i, gt(i)), out: { [oreId(k)]: 1 },
  rare: [...GEMDROP, ...(k === 'coal' ? [] : [[k + '_spirit', MINING.spirit, 1, `A ${low(n)} stone spirit drifts out of the rock!`]])], ...GATHER_FAIL, msg: `You mine some ${low(k)}.` }));
// Copper and tin share one rock: each break gives one of each, but the rock is a quarter tougher.
{ const ms = SKILLS.mining.actions, cu = ms.find(a => a.id === 'copper_ore'), ti = ms.findIndex(a => a.id === 'tin_ore');
  Object.assign(cu, { name: 'Copper & tin rock', out: { copper_ore: 1, tin_ore: 1 }, dur: Math.round(GATHER_TOOL.nodeDur(0) * 1.25), xp: Math.round(cu.xp * 1.4 * 10) / 10,
    rare: [...cu.rare, ...ms[ti].rare.filter(r => r[0] === 'tin_spirit')], msg: 'You mine some copper and tin.' });
  ms.splice(ti, 1); }
// Gem rocks: each break gives one rough gem, rarer gems more likely in deeper rocks
[[18, 'Common gem rock', [70, 25, 5, 0]], [45, 'Uncommon gem rock', [45, 35, 17, 3]], [72, 'Precious gem rock', [25, 35, 30, 10]], [90, 'Starlit gem rock', [10, 25, 40, 25]]].forEach(([lv, n, w], g) => {
  const i = TIERS.findIndex(t => t >= lv);
  act('mining', { id: 'gemrock' + g, group: 'Gem rocks', name: n, lv, ticks: 40 + 5 * g, dur: (40 + 5 * g) * 30, xp: xpOf(i, 40 + 5 * g, .9), out: {}, icon: 'rough_' + GEMS[Math.min(3, g)][0],
    loot: GEMS.map(([k], j) => ['rough_' + k, w[j], 1]).filter(x => x[1]), ...GATHER_FAIL, msg: 'The gem rock cracks open.' });
});
SKILLS.mining.actions.forEach(a => { if (!a.group) a.group = 'Rocks'; });

FISH.forEach(([k, n, m], i) => act('fishing', { id: k, name: `${m} ${low(n)}`, lv: TIERS[i], ticks: gt(i) + 1, xp: xpOf(i, gt(i) + 1), out: { ['raw_' + k]: 1 },
  fail: .35, failDrop: .02, failMin: .05, msg: `You catch a ${low(n)}.` }));

BEASTS.forEach(([k, n, m, id], i) => act('hunter', { id: k, name: `${m} ${low(n)}`, lv: TIERS[i], ticks: gt(i) + 1, xp: xpOf(i, gt(i) + 1, 1.15), out: { [id]: id === 'feather' ? [6, 12] : [1, 2] },
  fail: .25, failDrop: .015, failMin: .05, failMsg: `The ${low(n)} gets away.`, msg: `You catch a ${low(n)}.` }));
/* Trap line (Trapping): removed in 0.27. TRAPS.slots still sets how many traps you have (each one catches every round).
     slots   Trapping levels at which you get another trap (1 to 6)
     wait    minutes until a trap catches something (by the animal's tier), times the trap style's `wait`
     keep    minutes a catch stays in the trap before it gets away
     chance  that the trap catches anything: base + perLv for every level over the animal's, up to max
     haul    animals' worth of loot per minute of waiting (so a longer trap holds more), times the style's and bait's `haul`
     xpShare the share of the tier's normal xp rate one trap earns while it's set (6 traps checked promptly = 72% of an active hour)
   You need a trap kit on your toolbelt good enough for the animal (same rule as tracking it). Checking a trap resets it.
   Styles trade speed for haul; bait is used up one per set. Your Trapping worker, while working, checks and resets traps (no xp). */
const TRAPS = { slots: [1, 20, 40, 60, 80, 95], wait: tier => 3 + tier, keep: 120, chance: { base: .65, perLv: .01, max: .92 }, haul: 1.5, xpShare: .12,
  styles: { snare: { name: 'Snare', wait: .7, haul: .8, desc: 'Quick: best if you check often' }, cage: { name: 'Cage trap', wait: 1, haul: 1, desc: 'The standard' }, deadfall: { name: 'Deadfall', wait: 1.5, haul: 1.5, desc: 'Slow: holds more, fewer visits' } },
  baits: { none: { name: 'No bait' }, worms: { name: 'Worms', item: 'bait_worms', chance: .15, desc: '+15% chance of a catch' }, veg: { name: 'Vegetables', veg: true, haul: 1.5, desc: '+50% catch size (uses your cheapest vegetable)' },
    fish: { name: 'Fish scraps', fish: true, wait: .7, desc: '30% quicker (uses your cheapest raw fish)' }, honey: { name: 'Honeycomb', item: 'honeycomb', double: .25, desc: '25% chance of a double catch' } } };
SKILLS.hunter.extraUnlocks = TRAPS.slots.slice(1).map(lv => ({ lv, name: 'another trap: one more catch every time' }));
// Traps (0.27): every trap you have unlocked catches the creature you are hunting. N traps make N catches a round; a round takes
// (base + per x N) as long, and each catch gives `xp` of a single catch's xp. Measured Dec 2026 against the old active rates:
// level 1 (1-2 traps) about 10% less xp, level 40 (3 traps) about the same, level 96 (6 traps) about 15% more xp and 1.5x the catches.
const TRAP_RUN = { base: .4, per: .6, xp: .75 };


const MARKS = [['villager', 'Villager', 3], ['farmhand', 'Farmhand', 8], ['merchant', 'Merchant', 18], ['watchman', 'Watchman', 30], ['taxman', 'Tax collector', 48], ['knight', 'Knight', 75],
  ['noble', 'Noble', 110], ['spymaster', 'Spymaster', 160], ['guildmaster', 'Guildmaster', 230], ['archmage', 'Archmage', 320], ['duke', 'Duke', 440], ['vault', 'Royal vault', 620]];
add('chest_key', 'Sea chest key', 'key', '#d8b04a', 150, 'Opens one locked sea chest. Lifted while pilfering.', { stack: true });
MARKS.forEach(([k, n, c], i) => act('thieving', { id: k, name: k === 'vault' ? 'Crack the royal vault' : `Pickpocket ${low(n)}`, lv: TIERS[i], ticks: 3 + Math.floor(i / 4), xp: xpOf(i, 3 + Math.floor(i / 4), 1.2),
  out: { coins: [c, Math.round(c * 1.5)] }, rare: [['chest_key', .01 + .003 * i, 1, 'You lift a heavy iron key: a sea chest key!'], [HERBS[i][0] + '_seed', .25, 1], ...(i >= 6 ? [['rough_amethyst', 1 / 300], ['rough_starstone', 1 / 900]] : [])],
  fail: .3, failDrop: .015, failMin: .04, stun: 5, failMsg: "You've been caught! You're stunned for a moment.", msg: 'You lift a few gold.' }));

const COURSES = ['Log balance', 'Rope swing', 'Garden wall run', 'Rooftop sprint', 'Cliffside ledges', 'River stones', 'Market rooftops', 'Castle battlements', 'Canopy course', 'Volcano rim', 'Sky bridges', 'Summit climb'];
COURSES.forEach((n, i) => act('agility', { id: 'c' + i, name: n, lv: TIERS[i], ticks: 10 + 2 * Math.floor(i / 3), xp: xpOf(i, 10 + 2 * Math.floor(i / 3), 1.1), out: {},
  rare: [['coins', .2, 5 * (i + 1)]], fail: .2, failDrop: .01, failMin: .02, stun: 4, failMsg: `You slip on the ${low(n)} and fall. Ouch!`, msg: `You complete a lap of the ${low(n)}.` }));

/* ======================= KINDLING (firemaking) ======================= */
WOODS.forEach(([k, n], i) => {
  act('firemaking', { id: logId(i), group: 'Fires', name: 'Burn ' + low(logName(i)), lv: TIERS[i], ticks: 3, xp: xpOf(i, 3, 1.5), icon: logId(i), in: { [logId(i)]: 1 }, out: { ashes: 1 },
    fail: .25, failDrop: .02, failKeep: true, msg: `The ${low(logName(i))} catch and burn.` });
});

// Bonfires: pile 10 logs to light one. While it burns it lights your way in Delving.
// Adding more logs keeps it burning: each pile adds its burn time, up to 6 hours. Better wood burns longer.
const BONFIRE_RELIGHT = .1;
const BONFIRE_MAX = 6 * 3600 / .6;   // a bonfire can be stacked up to 6 hours of burn time
WOODS.forEach(([k, n], i) => act('firemaking', { id: k + '_bonfire', group: 'Bonfires', name: `${n} bonfire`, lv: TIERS[i], ticks: 6, xp: xpOf(i, 6, 2.2), icon: logId(i),
  in: { [logId(i)]: 10 }, out: {}, bonfire: (20 + 10 * i) * 100, desc: `Adds ${20 + 10 * i} minutes of fire (stacks up to 6 hours). Lights your way in Delving. Keep adding logs to keep it burning.`, msg: `The ${low(n)} bonfire roars to life.` }));

// Incense sticks: a log, ashes and a clean herb make sticks. Light them (from the bank, or automatically) for a 10-minute
// bonus; lighting more of the same kind adds time, up to an hour. Each herb gives a different bonus.
const INCENSE = [[{ rare: .05 }, '+5% rare finds'], [{ speed: .03 }, '+3% skilling speed'], [{ acc: .03 }, '+3% accuracy'], [{ xp: .02 }, '+2% xp'],
  [{ dr: .03 }, 'Take 3% less damage'], [{ rare: .1 }, '+10% rare finds'], [{ def: .05 }, '+5% defence'], [{ speed: .05 }, '+5% skilling speed'],
  [{ dmg: .05 }, '+5% damage'], [{ xp: .04 }, '+4% xp'], [{ acc: .06, def: .03 }, '+6% accuracy, +3% defence'], [{ xp: .05, speed: .05 }, '+5% xp and skilling speed']];
const INCENSE_TIME = 1000, INCENSE_MAX = 6000; // ticks
INCENSE.forEach(([b, d], i) => {
  const [hk, hn, hc] = HERBS[i];
  add('incense_' + i, `${hn} incense`, 'incense', hc, val(i, 2), `Light it for 10 minutes of: ${d}. More sticks add time (up to an hour).`, { stack: true, incense: { buff: b, desc: d } });
  act('firemaking', { id: 'incense_' + i, group: 'Incense', name: `${hn} incense`, lv: TIERS[i], ticks: 3, xp: xpOf(i, 3, 1.3), in: { [logId(i)]: 1, ashes: 1, [hk]: 1 }, out: { ['incense_' + i]: 2 }, msg: `You roll two ${low(hn)} incense sticks.` });
});

/* ======================= CULINARY (cooking) ======================= */
FISH.forEach(([k, n], i) => act('cooking', { id: k, name: n, lv: TIERS[i], ticks: 4, xp: xpOf(i, 4, 1.2), in: { ['raw_' + k]: 1 }, out: { [k]: 1 }, msg: `You cook the ${low(n)}.`,
  fail: .3, failDrop: .02, failOut: { burnt_fish: 1 }, failMsg: `You accidentally char the ${low(n)}.` }));

/* ======================= METALWORK (smithing) ======================= */
BARS.forEach(([k, n, c, i, inp]) => act('smithing', { id: k + '_bar', group: 'Smelting', name: n + ' bar', lv: TIERS[i], ticks: 4, xp: xpOf(i, 4, 1.1), in: inp, out: { [k + '_bar']: 1 },
  msg: `You smelt a ${low(n)} bar.` }));
// Silver and gold are hard to refine: a good chance the smelt fails and the ore is lost in the slag (less often as your level rises).
[['silver_bar', .5, .15], ['gold_bar', .55, .2]].forEach(([id, fail, failMin]) => Object.assign(SKILLS.smithing.actions.find(a => a.id === id), { fail, failMin, failDrop: .01,
  failMsg: `The ${id.replace('_bar', '')} isn't refined enough: the ore is lost in the slag.` }));
/* ======================= WEAPON CLASSES =======================
   Every weapon belongs to a class. The class sets its speed (ticks between attacks), how its stats compare with a sword of the same
   metal (acc/str multipliers; for bows racc/rstr, for wands macc/mdmg), its damage type, and:
     reach   free attacks you get as a fight starts, before the enemy closes in (they wait reach x your attack speed)
     crit    extra critical-hit chance (%)
     bleed   chance a hit makes the target bleed (replaces slash's usual 12%)
     pen     share of the enemy's defence your hits ignore
     stunCh  chance a hit stuns the target for 2 ticks
     dmg     extra damage on every hit (staffs: their spells hit harder)
     off     one-handed melee weapons that can go in your off-hand (dual wielding: the off-hand adds half its accuracy and strength)
     spec    the class's special attack (WSPECIALS): tap it in a fight, or let auto-special use it when your stamina is high */
const WCLASS = {
  dagger: { name: 'Dagger', style: 'melee', speed: 3, acc: 1.05, str: .55, dtype: 'pierce', crit: 8, off: 1, spec: 'twin_stab', desc: 'Fast and accurate; crits often.' },
  sword: { name: 'Sword', style: 'melee', speed: 4, acc: 1.08, str: 1.08, dtype: 'slash', off: 1, spec: 'riposte', desc: 'A reliable all-rounder.' },
  scimitar: { name: 'Scimitar', style: 'melee', speed: 3, acc: 1, str: .6, dtype: 'slash', bleed: .2, off: 1, spec: 'flurry', desc: 'Quick slashes that often cause bleeding.' },
  mace: { name: 'Mace', style: 'melee', speed: 5, acc: 1, str: 1.4, dtype: 'crush', pen: .2, off: 1, spec: 'sunder', desc: 'Slow, but ignores a fifth of armour.' },
  warhammer: { name: 'Warhammer', style: 'melee', speed: 6, acc: 1, str: 2.15, dtype: 'crush', stunCh: .1, twoHand: true, spec: 'earthshaker', desc: 'Very slow, huge hits; can stun.' },
  spear: { name: 'Spear', style: 'melee', speed: 5, acc: 1.1, str: 1.35, dtype: 'pierce', reach: 1, twoHand: true, spec: 'lunge', desc: 'Long reach: strikes first as enemies close in.' },
  whip: { name: 'Whip', style: 'melee', dtype: 'slash', reach: 1, spec: 'bind', desc: 'Lashes from a distance.' },
  shortbow: { name: 'Shortbow', style: 'ranged', speed: 4, reach: 1, twoHand: true, spec: 'snap_shot', desc: 'Quick shots; one free shot as a fight starts.' },
  longbow: { name: 'Longbow', style: 'ranged', speed: 6, racc: 1.1, rstr: .4, reach: 2, twoHand: true, spec: 'aimed_shot', desc: 'Slow, heavy shots from far away: two free shots as a fight starts.' },
  staff: { name: 'Staff', style: 'magic', speed: 5, reach: 1, twoHand: true, dmg: .25, spec: 'arcane_surge', desc: 'Slow but powerful: +25% spell damage and a free cast as a fight starts.' },
  wand: { name: 'Wand', style: 'magic', speed: 4, macc: .85, mdmg: .6, spec: 'quickcast', desc: 'Fast casting in one hand: pair it with an orb.' }
};
// Weapon specials: stamina cost, cooldown (ticks), hits (each at mult damage), plus acc (bonus accuracy), sure (can't miss), stun (ticks),
// dot (applies it), sunder (target's defence lowered for the rest of the fight), aoe (every enemy), guard (damage taken lowered for a few ticks).
const WSPECIALS = {
  twin_stab: { name: 'Twin Stab', stam: 6, cd: 10, hits: 2, mult: .8, desc: 'Two quick stabs at 80% damage.' },
  riposte: { name: 'Riposte', stam: 6, cd: 12, mult: 1.3, acc: .5, guard: .3, desc: 'A 130% counter-strike with +50% accuracy, then take 30% less damage for 3s.' },
  flurry: { name: 'Flurry', stam: 7, cd: 14, hits: 3, mult: .55, dot: 'bleed', desc: 'Three slashes at 55% damage that make the target bleed.' },
  sunder: { name: 'Sunder', stam: 6, cd: 15, mult: 1.4, sunder: .25, desc: 'A 140% blow that cracks armour: the target loses 25% defence for the rest of the fight.' },
  earthshaker: { name: 'Earthshaker', stam: 8, cd: 18, mult: 2, stun: 4, desc: 'A 200% smash that stuns for 2.4s.' },
  lunge: { name: 'Lunge', stam: 6, cd: 12, mult: 1.5, acc: .3, stun: 2, desc: 'A 150% lunge that staggers the target for 1.2s.' },
  bind: { name: 'Bind', stam: 6, cd: 14, mult: 1.2, stun: 3, desc: 'A 120% lash that binds the target for 1.8s.' },
  snap_shot: { name: 'Snap Shot', stam: 5, cd: 10, hits: 2, mult: .75, desc: 'Two shots in quick succession at 75% damage.' },
  aimed_shot: { name: 'Aimed Shot', stam: 6, cd: 14, mult: 1.6, sure: 1, desc: "A 160% shot that can't miss." },
  arcane_surge: { name: 'Arcane Surge', stam: 7, cd: 16, mult: .9, aoe: 1, desc: 'A burst of magic that hits every enemy for 90%.' },
  quickcast: { name: 'Quickcast', stam: 5, cd: 10, hits: 2, mult: .8, desc: 'Two casts at once, 80% damage each.' }
};
// give a weapon its class; scale=true adjusts its stats against the sword baseline (crafted weapons only)
const wclassify = (id, cls, scale) => {
  const it = ITEMS[id], k = WCLASS[cls];
  if (scale) for (const s of ['acc', 'str', 'racc', 'macc', 'mdmg']) if (k[s] != null && it.stats[s] != null) it.stats[s] = Math.max(1, Math.round(it.stats[s] * k[s]));
  Object.assign(it, { wclass: cls }, k.dtype ? { dtype: k.dtype } : {}, k.twoHand ? { twoHand: true } : {}, scale && k.speed ? { speed: k.speed } : {});
};
const PLATE = [
  ['sword', 'sword', 'sword', 'weapon', 2, { acc: [8, 9], str: [7, 8] }, 'attack', 'Weapons', { style: 'melee', speed: 4 }],
  ['dagger', 'dagger', 'dagger', 'weapon', 1, { acc: [8, 9], str: [7, 8] }, 'attack', 'Weapons', { style: 'melee' }],
  ['scimitar', 'scimitar', 'scimitar', 'weapon', 2, { acc: [8, 9], str: [7, 8] }, 'attack', 'Weapons', { style: 'melee' }],
  ['mace', 'mace', 'mace', 'weapon', 2, { acc: [8, 9], str: [7, 8] }, 'attack', 'Weapons', { style: 'melee' }],
  ['spear', 'spear', 'spear', 'weapon', 3, { acc: [8, 9], str: [7, 8] }, 'attack', 'Weapons', { style: 'melee' }],
  ['warhammer', 'warhammer', 'warhammer', 'weapon', 3, { acc: [8, 9], str: [7, 8] }, 'attack', 'Weapons', { style: 'melee' }],
  ['full_helm', 'greathelm', 'helm', 'head', 2, { def: [3, 3] }, 'defence', 'Armour'],
  ['platebody', 'cuirass', 'platebody', 'body', 5, { def: [10, 8] }, 'defence', 'Armour'],
  ['platelegs', 'greaves', 'platelegs', 'legs', 3, { def: [7, 6] }, 'defence', 'Armour'],
  ['kiteshield', 'heater shield', 'shield', 'shield', 3, { def: [6, 5] }, 'defence', 'Armour'],
  ['sabatons', 'sabatons', 'boots', 'feet', 2, { def: [2, 2] }, 'defence', 'Armour']];
PLATE.forEach(([key, nm, shape, slot, bars, st, reqSkill, group, extra]) => TOOLMETALS.forEach(([k, n, c, i]) => {
  const id = `${k}_${key}`, stats = Object.fromEntries(Object.entries(st).map(([s, [a, b]]) => [s, lin(a, b, i)]));
  add(id, `${n} ${nm}`, shape, c, val(i, 2.4 * bars), `Forged from ${low(n)}.`);
  wear(id, slot, stats, { [reqSkill]: TIERS[i] }, extra);
  if (WCLASS[key]) wclassify(id, key, true);
  act('smithing', { id, group, name: `${n} ${nm}`, lv: TIERS[i], ticks: 3 + bars, xp: xpOf(i, 3 + bars, 1.35), in: { [k + '_bar']: bars }, out: { [id]: 1 }, msg: `You hammer out a ${low(n)} ${nm}.` });
}));
// Upgrades (+1 to +3): reforge a finished piece with more bars for better stats. Higher upgrades need more Smithing.
/* The forge. Every smithing recipe needs a number of hammer strikes, and how much each hit counts depends on the metal's heat:
     white-hot (70%+)  2 strikes a hit        hot (35%+)  1        warm (10%+)  0.75        cold  0.5
   The metal loses `drain` heat every hit (a better furnace cools slower), so it's white-hot for 15 hits, hot for the next 17.5 and warm
   for 12.5 more. Reheating puts it back in the forge for `reheat` ticks and burns ONE charcoal (Pyrecraft): only charcoal heats the forge.
   No charcoal, no reheat: the metal goes cold and every hit counts half. You choose when to reheat (reheatAt):
     at 70%  stay white-hot: fastest (about 1.5 strikes a tick on a clay furnace), about 300 charcoal an hour
     at 35%  balanced: about 1.27 strikes a tick, about 160 charcoal an hour
     at 10%  thrifty: about 1.14 strikes a tick, about 120 charcoal an hour */
const SMITH = { heatMax: 100, drain: 2, reheat: 5, upgrades: 3, reheatAt: [70, 35, 10], bands: [[70, 2, 'White-hot'], [35, 1, 'Hot'], [10, .75, 'Warm'], [0, .5, 'Cold']] };
PLATE.forEach(([key, nm, shape, slot, bars, st, reqSkill]) => TOOLMETALS.forEach(([k, n, c, i]) => {
  for (let u = 1; u <= SMITH.upgrades; u++) {
    const base = u === 1 ? `${k}_${key}` : `${k}_${key}_p${u - 1}`, id = `${k}_${key}_p${u}`, b = ITEMS[`${k}_${key}`];
    add(id, `${n} ${nm} +${u}`, shape, c, Math.round(b.value * (1 + .6 * u)), `Reforged ${u} time${u > 1 ? 's' : ''} for better stats.`);
    wear(id, slot, Object.fromEntries(Object.entries(b.stats).map(([s, v]) => [s, Math.round(v * (1 + .12 * u))])), { [reqSkill]: TIERS[i] }, { style: b.style, speed: b.speed, upgrade: u });
    if (b.wclass) wclassify(id, b.wclass, false);
    act('smithing', { id, group: `Upgrades +${u}`, name: `${n} ${nm} +${u}`, lv: Math.min(99, TIERS[i] + 3 * u), ticks: 4 + bars, xp: xpOf(i, 4 + bars, 1.35 + .15 * u),
      in: { [base]: 1, [k + '_bar']: bars * u }, out: { [id]: 1 }, msg: `You reforge it into a ${low(n)} ${nm} +${u}.` });
  }
}));
TOOLMETALS.forEach(([k, n, c, i]) => {
  add(k + '_arrowheads', `${n} arrowheads`, 'arrowheads', c, val(i, .2), `Sharp ${low(n)} tips.`, { stack: true });
  act('smithing', { id: k + '_arrowheads', group: 'Arrowheads', name: `${n} arrowheads`, lv: TIERS[i], ticks: 4, xp: xpOf(i, 4, 1.1), in: { [k + '_bar']: 1 }, out: { [k + '_arrowheads']: 15 }, msg: `You make some ${low(n)} arrowheads.` });
});
// Lockpicks (for Thievery heists): better metal opens locks more easily and breaks less often.
TOOLMETALS.forEach(([k, n, c], i) => {
  add(k + '_lockpick', `${n} lockpick`, 'lockpick', c, val(i, .5), `Opens locked chests and drawers on heists. Tier ${i + 1}: better metal picks harder locks and snaps less often.`, { stack: true, pick: i });
  act('smithing', { id: k + '_lockpick', group: 'Lockpicks', name: `${n} lockpicks`, lv: TIERS[i], ticks: 4, xp: xpOf(i, 4, 1.1), in: { [k + '_bar']: 1 }, out: { [k + '_lockpick']: 5 }, msg: `You file down some ${low(n)} lockpicks.` });
});
// keep Smelting first, Tools second in the list
// xp balance (Dec 2026 audit): white-hot metal made smithing about twice as fast as intended, so every recipe needs 40% more strikes
SKILLS.smithing.actions.forEach(a => { if (!a.once) a.ticks = Math.round(a.ticks * 1.4); a.strikes = a.ticks; });
{ const SO = ['Smelting', 'Tools', 'Weapons', 'Armour', 'Upgrades +1', 'Upgrades +2', 'Upgrades +3', 'Arrowheads', 'Lockpicks']; SKILLS.smithing.actions.sort((a, b) => SO.indexOf(a.group) - SO.indexOf(b.group)); }

/* ======================= BOWCRAFT (fletching) ======================= */
// Arrow shafts from every log, like RuneScape: better wood gives more shafts per log (10 from pine, +10 a tier, 120 from worldroot) and more xp.
WOODS.forEach((w, i) => act('fletching', { id: i ? 'shafts_' + i : 'shafts', group: 'Arrows', name: `Arrow shafts (${w[1].toLowerCase()})`, lv: TIERS[i], ticks: 3, xp: xpOf(i, 3, .9), in: { [logId(i)]: 1 }, out: { arrow_shaft: 10 + 10 * i }, msg: `You whittle the ${w[1].toLowerCase()} log into ${10 + 10 * i} shafts.` }));
act('fletching', { id: 'headless', group: 'Arrows', name: 'Fletched shafts', lv: 9, ticks: 3, xp: xpOf(1, 3, 1), in: { arrow_shaft: 10, feather: 10 }, out: { headless_arrow: 10 }, msg: 'You feather the shafts.' });
TOOLMETALS.forEach(([k, n, c, i]) => {
  add(k + '_arrow', `${n} arrow`, 'arrow', c, val(i, .35), 'Fits any bow.', { stack: true });
  wear(k + '_arrow', 'ammo', { rstr: lin(7, 8, i) }, { ranged: TIERS[i] });
  act('fletching', { id: k + '_arrow', group: 'Arrows', name: `${n} arrows`, lv: TIERS[i], ticks: 3, xp: xpOf(i, 3, 1.1), in: { headless_arrow: 10, [k + '_arrowheads']: 10 }, out: { [k + '_arrow']: 10 }, msg: `You tip the arrows with ${low(n)}.` });
});
const BOWS = WOODS.map(w => w[1] + ' shortbow');
BOWS.forEach((n, i) => {
  add('bow_' + i, n, 'bow', WOODS[i][2], val(i, 2), 'A sturdy bow.');
  wear('bow_' + i, 'weapon', { racc: lin(8, 9, i) }, { ranged: TIERS[i] }, { style: 'ranged', speed: 4, twoHand: true });
  act('fletching', { id: 'bow_' + i, group: 'Bows', name: n, lv: TIERS[i], ticks: 4, xp: xpOf(i, 4, 1.3), in: { [logId(i)]: 1, linen: 1 }, out: { ['bow_' + i]: 1 }, msg: `You string a ${low(n)}.` });
  wclassify('bow_' + i, 'shortbow', false);
  // longbows: slower and harder-hitting (their own strength bonus, about 40% on top of your arrows), with two free shots as a fight starts
  const ln = WOODS[i][1] + ' longbow';
  add('longbow_' + i, ln, 'longbow', WOODS[i][2], val(i, 2.6), 'A tall bow that shoots slow, heavy arrows from far away.');
  wear('longbow_' + i, 'weapon', { racc: Math.round(lin(8, 9, i) * WCLASS.longbow.racc), rstr: Math.round(WCLASS.longbow.rstr * (lin(7, 8, i) + 64)) }, { ranged: TIERS[i] }, { style: 'ranged' });
  wclassify('longbow_' + i, 'longbow', true);
  act('fletching', { id: 'longbow_' + i, group: 'Longbows', name: ln, lv: Math.min(99, TIERS[i] + 2), ticks: 5, xp: xpOf(i, 5, 1.35), in: { [logId(i)]: 2, linen: 1 }, out: { ['longbow_' + i]: 1 }, msg: `You string a ${low(ln)}.` });
});
WOODS.forEach(([k, n], i) => {
  add('stave_' + i, n + ' stave', 'stave', WOODS[i][2], val(i, 1.5), 'A carved stave, ready to be bound with runes.');
  act('fletching', { id: 'stave_' + i, group: 'Staves', name: n + ' stave', lv: TIERS[i], ticks: 4, xp: xpOf(i, 4, 1.2), in: { [logId(i)]: 2 }, out: { ['stave_' + i]: 1 }, msg: `You carve a ${low(n)} stave.` });
  act('fletching', { id: k + '_rod', group: 'Fishing rods', name: n + ' rod', lv: TIERS[i], ticks: 4, xp: xpOf(i, 4, 1.2), in: { [logId(i)]: 2, linen: 1 }, out: { [k + '_rod']: 1 }, msg: `You make a ${low(n)} rod.` });
});

/* ======================= ARTISAN (crafting) ======================= */
act('crafting', { id: 'linen', group: 'Cloth', name: 'Weave linen', lv: 1, ticks: 3, xp: xpOf(0, 3, .9), in: { flax: 2 }, out: { linen: 1 }, msg: 'You weave some linen.' });
WOODS.forEach(([k, n], i) => act('crafting', { id: k + '_trap', group: 'Trap kits', name: n + ' trap kit', lv: TIERS[i], ticks: 4, xp: xpOf(i, 4, 1.2), in: { [logId(i)]: 1, linen: 2 }, out: { [k + '_trap']: 1 }, msg: `You assemble a ${low(n)} trap kit.` }));
GEMS.forEach(([k, n], g) => { const i = 1 + g * 3; act('crafting', { id: k, group: 'Gems & trinkets', name: 'Cut ' + low(n), lv: TIERS[i], ticks: 3, xp: xpOf(i, 3, 1.1), in: { ['rough_' + k]: 1 }, out: { [k]: 1 },
  fail: .25, failDrop: .015, failMin: .02, failMsg: `You slip and shatter the ${low(n)}.`, msg: `You cut the ${low(n)}.` }); });
const TRINKETS = [
  ['fur_gloves', 'Hare-pelt mitts', 'gloves', '#d9cbb4', 0, { rabbit_fur: 2 }, 'hands', { def: 2 }, { defence: 1 }],
  ['fox_hood', 'Fox-pelt cowl', 'hood', '#d0661f', 2, { fox_fur: 2 }, 'head', { def: 4, racc: 3 }, { ranged: 18 }],
  ['garnet_ring', 'Garnet ring', 'ring', '#b0203a', 3, { silver_bar: 1, garnet: 1 }, 'ring', { acc: 4, racc: 4, macc: 4 }, {}],
  ['peridot_amulet', 'Peridot amulet', 'amulet', '#7ac83a', 5, { gold_bar: 1, peridot: 1 }, 'neck', { acc: 8, str: 6, racc: 6, rstr: 4, macc: 6, def: 4 }, {}],
  ['wolf_cloak', 'Wolf-pelt mantle', 'cape', '#7a7a80', 6, { wolf_pelt: 3 }, 'cape', { def: 6, str: 2 }, { defence: 54 }],
  ['amethyst_ring', 'Amethyst ring', 'ring', '#9a4ad0', 8, { gold_bar: 1, amethyst: 1 }, 'ring', { str: 8, rstr: 6, mdmg: 3 }, {}],
  ['basilisk_bracers', 'Basilisk bracers', 'gloves', '#4f8f4a', 9, { basilisk_scale: 2 }, 'hands', { def: 6, racc: 10 }, { ranged: 81 }],
  ['pearl_necklace', 'Pearl necklace', 'amulet', '#f4f0ff', 4, { silver_bar: 1, pearl: 3 }, 'neck', { macc: 8, mdmg: 2, def: 3 }, {}, 480],
  ['coral_bracelet', 'Coral bracelet', 'gloves', '#ff7a6a', 4, { silver_bar: 1, coral: 12 }, 'hands', { def: 3, racc: 6, acc: 4 }, {}, 400],
  ['phoenix_crown', 'Phoenix crown', 'crown', '#ff6a1f', 11, { gold_bar: 2, starstone: 1, phoenix_feather: 1 }, 'head', { def: 12, macc: 20, mdmg: 6 }, { magic: 99 }]];
TRINKETS.forEach(([id, n, shape, c, i, inp, slot, stats, req, value]) => {
  add(id, n, shape, c, value || val(i, 3.5), 'Fine work.'); wear(id, slot, stats, req);
  act('crafting', { id, group: 'Gems & trinkets', name: n, lv: TIERS[i], ticks: 5, xp: xpOf(i, 5, 1.4), in: inp, out: { [id]: 1 }, msg: `You craft a ${low(n)}.` });
});
const HIDEMATS = [['rabbit_fur', 'Hare-pelt', 0], ['fox_fur', 'Fox-pelt', 2], ['boar_hide', 'Boar-hide', 3], ['deer_hide', 'Stag-hide', 4], ['lynx_pelt', 'Lynx-pelt', 5],
  ['wolf_pelt', 'Wolf-pelt', 6], ['bear_hide', 'Bear-hide', 7], ['basilisk_scale', 'Basilisk-scale', 9], ['wyvern_scale', 'Wyvern-scale', 10]];
HIDEMATS.forEach(([mat, n, i]) => {
  const c = ITEMS[mat].color, mk = (key, nm, shape, slot, qty, stats) => {
    const id = `${mat.split('_')[0]}_${key}`;
    add(id, `${n} ${nm}`, shape, c, val(i, 2.4 * qty), 'Light armour for archers.'); wear(id, slot, stats, { ranged: TIERS[i] });
    act('crafting', { id, group: 'Archer armour', name: `${n} ${nm}`, lv: TIERS[i], ticks: 3 + qty, xp: xpOf(i, 3 + qty, 1.2), in: { [mat]: qty }, out: { [id]: 1 }, msg: `You stitch a ${low(n)} ${nm}.` });
  };
  mk('jerkin', 'jerkin', 'body', 'body', 3, { def: lin(8, 6, i), racc: lin(3, 2, i) });
  mk('leggings', 'leggings', 'chaps', 'legs', 2, { def: lin(5, 4, i), racc: lin(2, 1, i) });
});

/* ======================= ALCHEMY (herblore) =======================
   Potion order: empty vial -> fill with water -> add a clean herb (infusion) -> add the secondary (potion).
   Vials: Mining sand -> Pyrecraft fuses sand + ashes into glass -> Crafting blows glass into vials. */
add('sand', 'Sand', 'ash', '#e0c88a', 1, 'Fine, pale sand.', { stack: true });
add('glass', 'Glass lump', 'glass', '#bfe6ee', 4, 'Clear glass, ready to blow.', { stack: true });
add('vial', 'Empty vial', 'vial', '#d8eef4', 3, 'A small glass vial.');
add('vial_water', 'Vial of water', 'potion', '#5aa8e0', 4, 'Clean water, ready for a herb.');
SKILLS.mining.actions.splice(1, 0, { id: 'sand', group: 'Rocks', name: 'Sand pit', lv: 1, ticks: 3, xp: xpOf(0, 3, .7), out: { sand: 1 }, ...GATHER_FAIL, msg: 'You dig up some sand.' });
act('firemaking', { id: 'glass', group: 'Glass', name: 'Fuse glass', lv: 1, ticks: 4, xp: xpOf(0, 4, 1.1), in: { sand: 1, ashes: 1 }, out: { glass: 1 }, icon: 'glass',
  fail: .2, failDrop: .02, failMsg: 'The mix cracks as it cools.', msg: 'The sand and ashes fuse into glass.' });
act('crafting', { id: 'vial', group: 'Glassblowing', name: 'Blow vials', lv: 1, ticks: 3, xp: xpOf(0, 3, 1), in: { glass: 1 }, out: { vial: 2 },
  fail: .15, failDrop: .02, failMsg: 'The glass shatters.', msg: 'You blow two vials.' });
act('herblore', { id: 'fill', group: 'Vials', name: 'Fill vial with water', lv: 1, ticks: 1, xp: .5, in: { vial: 1 }, out: { vial_water: 1 }, msg: 'You fill the vial from the well.' });
HERBS.forEach(([k, n], i) => act('herblore', { id: 'clean_' + k, group: 'Washing', name: `Wash ${low(n)}`, lv: TIERS[i], ticks: 2, xp: xpOf(i, 2, .65), in: { ['grimy_' + k]: 1 }, out: { [k]: 1 }, msg: `You wash the ${low(n)}.` }));
const POTIONS = [['Vigour tonic', 'ashes', '#e8b0a0'], ['Focus draught', 'raw_reedperch', '#8fa9ff'], ['Ironhide potion', 'iron_ore', '#9097a0'], ['Swiftness potion', 'feather', '#f0e060'],
  ['Frostward potion', 'raw_rosegill', '#9fe8ff'], ['Nightsight potion', 'coal', '#6a4ab0'], ['Stoneskin potion', 'cobalt_ore', '#8a7a6a'], ['Glimmer elixir', 'raw_rockclaw', '#c8ffb0'],
  ["Griffin's grace", 'griffin_feather', '#ffd060'], ['Ember elixir', 'emberstone_ore', '#ff6a2a'], ["Wyvern's ward", 'wyvern_scale', '#b05ad0'], ['Elixir of ages', 'phoenix_feather', '#ffeeaa']];
HERBS.forEach(([k, n, c], i) => {
  add('infusion_' + i, `${n} infusion`, 'potion', shade(c, .15), val(i, 1.2), `Water steeped with ${low(n)}. Add ${low(ITEMS[POTIONS[i][1]].name)} to finish it.`);
  act('herblore', { id: 'infusion_' + i, group: 'Infusions', name: `${n} infusion`, lv: TIERS[i], ticks: 2, xp: xpOf(i, 2, .8), in: { vial_water: 1, [k]: 1 }, out: { ['infusion_' + i]: 1 }, msg: `You steep the ${low(n)} in the water.` });
});
POTIONS.forEach(([n, sec, c], i) => {
  add('potion_' + i, n, 'potion', c, val(i, 3.5), 'Its effects are still being studied.');
  act('herblore', { id: 'potion_' + i, group: 'Potions', name: n, lv: TIERS[i], ticks: 3, xp: xpOf(i, 3, 1.4), in: { ['infusion_' + i]: 1, [sec]: 1 }, out: { ['potion_' + i]: 1 }, msg: `You stir in the ${low(ITEMS[sec].name)} and brew a ${low(n)}.` });
});

/* --- What potions do. Durations are in game ticks (100 ticks = 1 minute). kind decides when auto-drink uses them.
   Buff keys: acc / def (combat accuracy / defence), mel / rng / mag (damage by style), dr (damage taken reduction),
   immune [dots], speed (skilling speed), xp (all xp), rare (rare-drop chance while skilling). --- */
const POTION_FX = [
  { kind: 'cure', heal: 5, desc: 'Cures poison, burns, bleeding, decay and frostbite, and heals 5.' },
  { kind: 'combat', dur: 500, buff: { acc: .1 }, desc: '+10% combat accuracy for 5 minutes.' },
  { kind: 'combat', dur: 500, buff: { def: .1 }, desc: '+10% defence for 5 minutes.' },
  { kind: 'skill', dur: 500, buff: { speed: .1 }, desc: '+10% skilling speed for 5 minutes.' },
  { kind: 'combat', dur: 500, buff: { immune: ['burn', 'frostbite'] }, desc: 'Immunity to burns and frostbite for 5 minutes.' },
  { kind: 'skill', dur: 500, buff: { rare: .5 }, desc: '+50% chance of rare finds while skilling (gems, nests, seeds) for 5 minutes.' },
  { kind: 'combat', dur: 500, buff: { dr: .15 }, desc: 'Take 15% less damage for 5 minutes.' },
  { kind: 'skill', dur: 500, buff: { xp: .1 }, desc: '+10% xp in every skill for 5 minutes.' },
  { kind: 'combat', dur: 500, buff: { rng: .15, mag: .15 }, desc: '+15% Ranged and Magic damage for 5 minutes.' },
  { kind: 'combat', dur: 500, buff: { mel: .15 }, desc: '+15% melee damage for 5 minutes.' },
  { kind: 'combat', dur: 500, buff: { immune: ['poison', 'bleed', 'decay'], def: .1 }, desc: 'Immunity to poison, bleeding and decay, plus +10% defence, for 5 minutes.' },
  { kind: 'both', dur: 1000, buff: { acc: .1, def: .1, mel: .1, rng: .1, mag: .1, dr: .1, speed: .1, xp: .1 }, desc: '+10% to accuracy, defence, all damage, damage reduction, skilling speed and xp for 10 minutes.' }];
POTION_FX.forEach((fx, i) => Object.assign(ITEMS['potion_' + i], { fx, ex: fx.desc + ' The vial is returned.' }));

/* ======================= RUNEBINDING (runecrafting) ======================= */
RUNES.forEach(([k, n, c], i) => {
  const r = k + '_rune';
  act('runecrafting', { id: k, group: 'Runes', name: `${n} runes`, lv: TIERS[i], ticks: 3, xp: xpOf(i, 3, 1.1), in: { runestone: 1 }, out: { [r]: 1 }, scale: 22,
    need: 'You need blank runestones. Quarry them first.', msg: `You bind the stone into ${low(n)} runes.` });
  add('staff_' + i, `${n} staff`, 'staff', c, val(i, 5), `A stave bound with ${low(n)} runes.`);
  wear('staff_' + i, 'weapon', { macc: lin(8, 9, i), mdmg: lin(2, 2, i) }, { magic: TIERS[i] }, { style: 'magic', speed: 5, twoHand: true });
  wclassify('staff_' + i, 'staff', false);
  // wands (one-handed, fast) and orbs (off-hand: more magic accuracy and damage)
  add('wand_' + i, `${n} wand`, 'wand', c, val(i, 3.5), `A slim wand charged with ${low(n)} runes.`);
  wear('wand_' + i, 'weapon', { macc: lin(8, 9, i), mdmg: lin(2, 2, i) }, { magic: TIERS[i] }, { style: 'magic' });
  wclassify('wand_' + i, 'wand', true);
  act('runecrafting', { id: 'wand_' + i, group: 'Wands & orbs', name: `${n} wand`, lv: TIERS[i], ticks: 5, xp: xpOf(i, 5, 1.3), in: { [logId(i)]: 1, [r]: 12 }, out: { ['wand_' + i]: 1 }, msg: `You charge a ${low(n)} wand.` });
  add('orb_' + i, `${n} orb`, 'orb', c, val(i, 3), `A glass orb swirling with ${low(n)} magic. Held in your off-hand.`);
  wear('orb_' + i, 'shield', { macc: Math.round(lin(8, 9, i) * .3), mdmg: Math.max(1, Math.round(lin(2, 2, i) * .5)), def: lin(1, 1, i) }, { magic: TIERS[i] });
  act('runecrafting', { id: 'orb_' + i, group: 'Wands & orbs', name: `${n} orb`, lv: TIERS[i], ticks: 5, xp: xpOf(i, 5, 1.3), in: { glass: 1, [r]: 15 }, out: { ['orb_' + i]: 1 }, msg: `You fill a ${low(n)} orb.` });
  act('runecrafting', { id: 'staff_' + i, group: 'Staves', name: `${n} staff`, lv: TIERS[i], ticks: 5, xp: xpOf(i, 5, 1.4), in: { ['stave_' + i]: 1, [r]: 20 }, out: { ['staff_' + i]: 1 }, msg: `You bind the stave into a ${low(n)} staff.` });
  add('robe_top_' + i, `${n} vestment`, 'robe', c, val(i, 4), 'Linen humming with rune magic.');
  wear('robe_top_' + i, 'body', { def: lin(4, 3, i), macc: lin(4, 3, i) }, { magic: TIERS[i] });
  add('robe_skirt_' + i, `${n} kilt`, 'skirt', c, val(i, 3), 'Linen humming with rune magic.');
  wear('robe_skirt_' + i, 'legs', { def: lin(3, 2, i), macc: lin(3, 2, i) }, { magic: TIERS[i] });
  act('runecrafting', { id: 'robe_top_' + i, group: 'Vestments', name: `${n} vestment`, lv: TIERS[i], ticks: 5, xp: xpOf(i, 5, 1.3), in: { linen: 3, [r]: 10 }, out: { ['robe_top_' + i]: 1 }, msg: `You imbue a ${low(n)} vestment.` });
  act('runecrafting', { id: 'robe_skirt_' + i, group: 'Vestments', name: `${n} kilt`, lv: TIERS[i], ticks: 5, xp: xpOf(i, 5, 1.1), in: { linen: 2, [r]: 8 }, out: { ['robe_skirt_' + i]: 1 }, msg: `You imbue a ${low(n)} kilt.` });
});
const SPELLS = RUNES.map(([k, n], i) => ({ id: k, name: `${n} lance`, lv: TIERS[i], max: 2 + 2 * i, xp: 5 + 3 * i, runes: i ? { [k + '_rune']: 2, wind_rune: 1 } : { wind_rune: 2 } }));

/* ======================= DEVOTION (prayer): passive +0.2% accuracy and defence per level ======================= */
// Prayer is trained by keeping prayers active while you fight or skill, and by auto-burying the bones of your god's
// sworn enemies. Bones you keep can be buried by hand to restore prayer points (no xp).
act('prayer', { id: 'shrine', name: 'Pray at the shrine', lv: 1, ticks: 4, xp: 2, out: {}, pp: 5, icon: 'bones', desc: 'Restores 5 prayer points each time.', msg: 'You feel your devotion renewed.' });
// Prayers: up to 2 active (3 from level 63). buff keys as potions; drain = ticks per prayer point
// Prayers. fam: only one prayer of a family can be on at once. Style keys: mel/rng/mag/nec = damage with that style,
// melAcc/rngAcc/magAcc = accuracy with that style, def = defence, hp = max life points, regen = healing in fights.
const PRAYERS = [
  ['thick_skin', 'Thick Skin', 1, 'def', { def: .05 }, '+5% defence'], ['steady', 'Steady Hands', 2, 'skill', { speed: .05 }, '+5% skilling speed'],
  ['burst_str', 'Burst of Strength', 4, 'str', { mel: .05 }, '+5% melee damage'], ['clarity', 'Clarity of Thought', 7, 'att', { melAcc: .05 }, '+5% melee accuracy'],
  ['sharp_eye', 'Sharp Eye', 8, 'rng', { rng: .05, rngAcc: .05 }, '+5% ranged accuracy and damage'], ['mystic_will', 'Mystic Will', 9, 'mag', { mag: .05, magAcc: .05 }, '+5% magic accuracy and damage'],
  ['rock_skin', 'Rock Skin', 10, 'def', { def: .1 }, '+10% defence'], ['super_str', 'Superhuman Strength', 13, 'str', { mel: .1 }, '+10% melee damage'],
  ['reflexes', 'Improved Reflexes', 16, 'att', { melAcc: .1 }, '+10% melee accuracy'], ['bounty', 'Bountiful', 18, 'skill2', { rare: .15 }, '+15% rare finds while skilling'],
  ['rapid_heal', 'Rapid Heal', 22, 'con', { regen: 1 }, 'Heal 1 life point every 3 seconds in fights'], ['hawk_eye', 'Hawk Eye', 26, 'rng', { rng: .1, rngAcc: .1 }, '+10% ranged accuracy and damage'],
  ['mystic_lore', 'Mystic Lore', 27, 'mag', { mag: .1, magAcc: .1 }, '+10% magic accuracy and damage'], ['steel_skin', 'Steel Skin', 28, 'def', { def: .15 }, '+15% defence'],
  ['ultimate_str', 'Ultimate Strength', 31, 'str', { mel: .15 }, '+15% melee damage'], ['incredible', 'Incredible Reflexes', 34, 'att', { melAcc: .15 }, '+15% melee accuracy'],
  ['scholar', "Scholar's Grace", 36, 'skill3', { xp: .05 }, '+5% xp in every skill'], ['spirits', 'Ward of Spirits', 40, 'ward', { dr: .08 }, 'Take 8% less damage'],
  ['eagle_eye', 'Eagle Eye', 44, 'rng', { rng: .15, rngAcc: .15 }, '+15% ranged accuracy and damage'], ['mystic_might', 'Mystic Might', 45, 'mag', { mag: .15, magAcc: .15 }, '+15% magic accuracy and damage'],
  ['vitality', 'Vitality', 52, 'con', { hp: .1, regen: 1 }, '+10% life points and heal 1 every 3 seconds'],
  ['wind', 'Swiftness of Wind', 54, 'skill', { speed: .1 }, '+10% skilling speed'], ['chivalry', 'Chivalry', 60, 'melee', { mel: .1, melAcc: .15, def: .2 }, '+15% melee accuracy, +10% melee damage, +20% defence'],
  ['piety', 'Piety', 72, 'melee', { mel: .2, melAcc: .2, def: .25 }, '+20% melee accuracy and damage, +25% defence'],
  ['deadeye', 'Deadeye', 74, 'rng', { rng: .2, rngAcc: .2, def: .1 }, '+20% ranged accuracy and damage, +10% defence'], ['arcane_mind', 'Arcane Mind', 77, 'mag', { mag: .2, magAcc: .2, def: .1 }, '+20% magic accuracy and damage, +10% defence'],
  ['eternal', 'Eternal Vigour', 85, 'con', { hp: .2, regen: 2 }, '+20% life points and heal 2 every 3 seconds'],
  ['favour', 'Divine Favour', 92, 'skill', { xp: .1, speed: .1 }, '+10% xp and skilling speed']
].map(([id, name, lv, fam, buff, desc], i) => ({ id, name, lv, fam, buff, desc, tier: Math.max(0, TIERS.findIndex(t => t >= lv)), drain: Math.max(8, 30 - Math.floor(lv / 5)),
  combat: !/^skill/.test(fam) })); // drain: ticks per prayer point (old; see rate)
// rate: prayer points drained a minute while it's on (to a tenth of a point). Higher prayers drain faster; skilling prayers are
// gentler and the great combat prayers (Chivalry, Piety and the like) hungrier. Prayer-drain gear (pdr) stretches every rate.
const PRAY_RATE_MULT = { skill: .7, skill2: .7, skill3: .7, melee: 1.25, ward: 1.15, con: 1.1 };
PRAYERS.forEach(p => { p.rate = Math.round(100 / p.drain * (PRAY_RATE_MULT[p.fam] || 1) * 10) / 10; });
const PRAY_REGEN = 3.3;   // points a minute that come back while no prayers are on
// melee families conflict with each other (Chivalry/Piety replace Burst/Clarity/Skin prayers)
const PRAYER_CLASH = { melee: ['att', 'str', 'def', 'melee'], att: ['melee'], str: ['melee'], def: ['melee'] };
const PRAYER_BAR = 3;              // prayers you can set to switch on by themselves while you idle
// max prayer points: 10 at level 1, growing 3.5% each level (rounded)
const PRAYER_PTS = L => Math.round(10 * Math.pow(1.035, L - 1));
// Gods: pledge to one. Killing its sworn enemies auto-buries their bones (Prayer xp) and raises admiration.
const GODS = [
  { id: 'solenne', name: 'Solenne, the Dawnmother', short: 'Solenne', color: '#ffe08a', enemy: 'death', boons: [{ def: .03 }, { regen: 1 }, { favored: .1 }, { def: .05, xp: .05 }] },
  { id: 'varrok', name: 'Varrok, the Iron Tyrant', short: 'Varrok', color: '#c04a3a', enemy: 'wild', boons: [{ dmg: .03 }, { acc: .05 }, { favored: .1 }, { dmg: .06, dr: .04 }] },
  { id: 'sylvara', name: 'Sylvara, the Greenmother', short: 'Sylvara', color: '#5fbf3a', enemy: 'flame', boons: [{ speed: .03 }, { rare: .1 }, { favored: .1 }, { speed: .05, xp: .05 }] },
  { id: 'mordaine', name: 'Mordaine, the Pale King', short: 'Mordaine', color: '#9a8ac0', enemy: 'war', boons: [{ acc: .03 }, { dr: .05 }, { favored: .1 }, { dmg: .05, acc: .05 }] }];
const GOD_THRESHOLDS = [100, 400, 1000, 2500];
const FACTIONS = { death: 'the restless dead', wild: 'wild beasts', flame: 'dragons and flame-born', war: 'warbands and brutes' };
const BOON_TEXT = { def: 'defence', dmg: 'damage', acc: 'accuracy', dr: 'less damage taken', speed: 'skilling speed', xp: 'xp', rare: 'rare finds', regen: 'Heal 1 hp every 3 seconds in fights', favored: 'damage against your god’s enemies' };

/* ======================= DELVING (dungeoneering) ======================= */
const RUINS = ['Collapsed cellar', 'Smugglers’ tunnel', 'Flooded crypt', 'Old dwarf mine', 'Sunken chapel', 'Goblin warrens', 'Ashen catacombs', 'Drowned keep', 'Crystal grotto', 'Molten halls', 'Starfall vault', 'The Hollow Deep'];
const DELVE_UNIQUES = [['delver_band', "Delver's band", 'ring', '#c8a24a', 3, 'ring', { acc: 6, str: 6, racc: 6, macc: 6, def: 6 }, { dungeoneering: 27 }],
  ['deepstone_amulet', 'Deepstone amulet', 'amulet', '#3a4a9a', 7, 'neck', { acc: 14, str: 12, racc: 12, rstr: 8, macc: 14, mdmg: 4, def: 10 }, { dungeoneering: 63 }],
  ['hollow_greaves', 'Hollow-deep boots', 'boots', '#2a2a3a', 11, 'feet', { def: 30, acc: 8, racc: 8, macc: 8 }, { dungeoneering: 99 }]];
DELVE_UNIQUES.forEach(([id, n, shape, c, i, slot, stats, req]) => { add(id, n, shape, c, val(i, 12), 'Found only in the deepest delves.'); wear(id, slot, stats, req); });
RUINS.forEach((n, i) => {
  const ore = ORES.filter(o => o[2] <= i && o[0] !== 'coal').pop();
  act('dungeoneering', { id: 'delve' + i, name: n, lv: TIERS[i], ticks: 30, xp: xpOf(i, 30, 1.3), icon: logId(i), needFire: true,
    out: { coins: [4 * (i + 1) ** 2, 10 * (i + 1) ** 2] },
    rare: [[oreId(ore[0]), .6, 2 + i], [RUNES[i][0] + '_rune', .5, 5 + 3 * i], [BONES[i][0], .5, 2], ['rough_' + GEMS[Math.min(3, Math.floor(i / 3))][0], .12, 1],
      ...(i >= 5 ? [['gloom_flux', .35, [1, 1 + Math.floor(i / 3)]]] : []),
      ...DELVE_UNIQUES.filter(u => u[4] <= i).map(u => [u[0], .004, 1, `Something glints in the dark: a ${low(ITEMS[u[0]].name)}!`])],
    fail: .25, failDrop: .01, failMin: .05, stun: 10, failMsg: 'You get lost in the dark and have to retreat.', msg: `You return from the ${low(n)} with your haul.` });
});

/* ======================= COMBAT: monsters with guaranteed drops ======================= */
// [id, name, art kind, colour, hp, att, str, def, attack bonus, defence bonus, speed, max hit, gold [min,max], always [[id,qty]], drops [[id,chance,qty]]]
const B = i => BONES[i][0];
const MONSTER_ROWS = [
  [0, 'chicken', 'Chicken', 'chicken', '#f2eee0', 3, 0, 0, 1, 0, 0, 7, 0, [0, 0], [['feather', 5], ['raw_chicken', 1]], [['feather', .5, [5, 10]]]],
  [0, 'cow', 'Cow', 'cow', '#f2eee0', 8, 0, 0, 1, 0, 0, 7, 0, [0, 0], [['cowhide', 1], ['raw_beef', 1]], []],
  [0, 'sheep', 'Sheep', 'sheep', '#ece6d6', 6, 0, 0, 1, 0, 0, 7, 0, [0, 0], [['wool', 1]], [['wool', .3, 1]]],
  [0, 'rat', 'Burrow rat', 'critter', '#8a7a6a', 5, 1, 1, 1, 0, 0, 4, 1, [1, 6], [], [['sweetleaf_seed', .1, 1], ['raw_silverfry', .2, 1]]],
  [0, 'beetle', 'Field beetle', 'critter', '#4a6a3a', 7, 1, 1, 3, 0, 4, 5, 1, [1, 8], [], [['turnip_seed', .2, 3], ['flax_seed', .2, 2]]],
  [1, 'goblin', 'Bog goblin', 'humanoid', '#6a9a3a', 12, 8, 8, 6, 5, 4, 4, 2, [3, 15], [], [['bronze_sword', .04, 1], ['wind_rune', .25, [2, 6]], ['marrowroot_seed', .08, 1]]],
  [1, 'hound', 'Feral hound', 'critter', '#8a6a4a', 15, 9, 9, 5, 4, 2, 4, 2, [2, 10], [['fox_fur', 1]], [['leek_seed', .1, 3]]],
  [2, 'bandit', 'Highway brigand', 'humanoid', '#b08a6a', 22, 16, 16, 14, 14, 12, 4, 4, [10, 40], [], [['iron_bar', .1, 1], ['iron_full_helm', .03, 1], ['rough_garnet', .02, 1]]],
  [2, 'shambler', 'Shambler', 'undead', '#8aa080', 28, 14, 18, 10, 10, 8, 5, 4, [8, 30], [], [['bitterwort_seed', .08, 1], ['tide_rune', .2, [3, 8]]]],
  [3, 'skeleton', 'Bone sentry', 'undead', '#e8e2d0', 32, 25, 24, 22, 22, 20, 4, 5, [15, 60], [], [['stone_rune', .25, [3, 10]], ['steel_sword', .03, 1], ['bitterwort_seed', .08, 1]]],
  [3, 'boar', 'Ridge boar', 'critter', '#6b4a32', 40, 24, 26, 18, 16, 14, 4, 5, [10, 40], [['boar_hide', 1]], [['beetroot_seed', .1, 3]]],
  [4, 'brute', 'Warband brute', 'humanoid', '#a05a2a', 45, 34, 34, 30, 32, 30, 4, 7, [30, 100], [], [['cobalt_ore', .15, [1, 3]], ['sunpetal_seed', .08, 1], ['tide_rune', .2, [4, 12]]]],
  [4, 'lurker', 'Marsh lurker', 'critter', '#4a6a5a', 55, 32, 36, 26, 28, 24, 5, 7, [20, 80], [['lynx_pelt', 1]], [['frostmint_seed', .08, 1], ['raw_rosegill', .25, [1, 3]]]],
  [5, 'ogre', 'Hill brute', 'giant', '#9a8a4a', 60, 44, 46, 38, 40, 35, 5, 9, [50, 180], [], [['gold_ore', .15, [1, 3]], ['boar_hide', .15, 1], ['rough_peridot', .03, 1]]],
  [5, 'grave_knight', 'Grave knight', 'undead', '#8a8aa0', 70, 46, 44, 46, 44, 40, 4, 9, [60, 200], [], [['cobalt_platebody', .02, 1], ['duskbloom_seed', .06, 1], ['flame_rune', .2, [4, 10]]]],
  [6, 'troll', 'Stonehide', 'giant', '#5a7a6a', 80, 54, 56, 50, 55, 50, 5, 11, [80, 260], [], [['verdite_ore', .15, [1, 3]], ['flame_rune', .25, [5, 15]], ['ironthistle_seed', .06, 1]]],
  [6, 'stalker', 'Cave stalker', 'critter', '#3a3a3a', 90, 56, 54, 46, 50, 42, 4, 10, [60, 220], [['bear_hide', 1]], [['honeymelon_seed', .1, 3]]],
  [7, 'wraith', 'Wailing shade', 'wraith', '#3a3a5a', 95, 62, 60, 60, 70, 70, 4, 13, [100, 350], [], [['shadow_rune', .3, [5, 15]], ['rough_amethyst', .03, 1], ['bloodmoss_seed', .05, 1]]],
  [7, 'barrow_lord', 'Barrow lord', 'undead', '#c8b88a', 110, 64, 64, 66, 72, 64, 5, 14, [120, 400], [], [['duskiron_bar', .1, [1, 2]], ['glimmerweed_seed', .06, 1]]],
  [8, 'ember_giant', 'Cinder giant', 'giant', '#c0442a', 120, 70, 74, 66, 80, 80, 5, 15, [150, 500], [], [['emberstone_ore', .2, [1, 3]], ['emberwood_logs', .2, [2, 5]], ['embercap_seed', .05, 1]]],
  [8, 'ash_drake', 'Ash drake', 'dragon', '#8a5a4a', 130, 72, 72, 70, 84, 86, 4, 15, [140, 480], [['wyvern_scale', 1]], [['moonmelon_seed', .08, 3]]],
  [9, 'shadow_knight', 'Dusk knight', 'humanoid', '#2a2a3a', 140, 80, 80, 82, 100, 96, 4, 17, [200, 700], [], [['azurite_bar', .1, [1, 2]], ['duskiron_platebody', .01, 1], ['rough_starstone', .02, 1]]],
  [9, 'rime_colossus', 'Rime colossus', 'giant', '#9ad8f0', 170, 78, 84, 76, 96, 100, 5, 18, [220, 760], [], [['frost_rune', .3, [10, 25]], ['lunarite_ore', .1, [1, 2]]]],
  [10, 'elder_wyrm', 'Thunder wyrm', 'dragon', '#4a7a3a', 170, 90, 90, 88, 110, 120, 4, 19, [300, 1000], [['wyvern_scale', 2]], [['lunarite_ore', .2, [1, 3]], ['starblossom_seed', .05, 1]]],
  [10, 'lich', 'Pale lich', 'wraith', '#c8d8c0', 160, 94, 86, 92, 120, 100, 4, 19, [320, 1050], [], [['void_rune', .3, [10, 30]], ['starfruit_seed', .06, 3]]],
  [11, 'ancient_dragon', 'Primeval drake', 'dragon', '#8a1a1a', 200, 100, 100, 100, 120, 125, 4, 22, [500, 1500], [['wyvern_scale', 2]], [['celestium_ore', .2, [1, 3]], ['phoenix_feather', .1, 1], ['dragonvine_seed', .05, 1], ['rough_starstone', .05, 1]]],
  [11, 'hollow_king', 'Hollow king', 'undead', '#d8c060', 200, 104, 98, 104, 124, 108, 5, 23, [550, 1600], [], [['celestium_bar', .1, [1, 2]], ['dragonfruit_seed', .06, 3], ['primal_rune', .3, [10, 30]]]]
];
// Bounty-only monsters: need Bounty level to fight, drop unique gear
const BOUNTY_UNIQUES = [
  ['leechtooth_charm', 'Leechtooth charm', 'amulet', '#8a3a3a', 1, 'neck', { acc: 5, str: 5 }, { slayer: 9 }],
  ['gloomwing_cape', 'Gloomwing cape', 'cape', '#3a2a4a', 3, 'cape', { def: 8, racc: 8 }, { slayer: 27 }],
  ['shardglass_wand', 'Shardglass wand', 'wand', '#c8f0ff', 5, 'weapon', { macc: 52, mdmg: 14 }, { magic: 45, slayer: 45 }, { style: 'magic', speed: 4 }],
  ['hulkbreaker_maul', 'Hulkbreaker maul', 'maul', '#6a7a5a', 7, 'weapon', { acc: 60, str: 76 }, { attack: 63, slayer: 63 }, { style: 'melee', speed: 6, twoHand: true }],
  ['voidstep_boots', 'Voidstep boots', 'boots', '#5a2a7a', 9, 'feet', { def: 20, racc: 15, macc: 10 }, { slayer: 81 }],
  ['tyrant_signet', "Tyrant's signet", 'ring', '#ffd84a', 11, 'ring', { acc: 12, str: 12, racc: 12, rstr: 12, macc: 12, mdmg: 6 }, { slayer: 99 }]];
BOUNTY_UNIQUES.push(
  ['crawler_gloves', 'Crawler-hide gloves', 'gloves', '#7a8a4a', 2, 'hands', { acc: 6, def: 8, racc: 6 }, { slayer: 18 }],
  ['banshee_veil', 'Banshee veil', 'hood', '#d0d8e8', 4, 'head', { def: 14, macc: 12, mdmg: 2 }, { slayer: 36 }],
  ['cockatrice_plume', 'Cockatrice plume cape', 'cape', '#c0a040', 6, 'cape', { def: 12, racc: 18, rstr: 6 }, { slayer: 54 }],
  ['granite_maul', 'Granite maul', 'maul', '#7a7a80', 8, 'weapon', { acc: 70, str: 88 }, { attack: 72, slayer: 72 }, { style: 'melee', speed: 6, twoHand: true }],
  ['abyssal_lash', 'Abyssal lash', 'wand', '#5a1a3a', 10, 'weapon', { acc: 98, str: 86 }, { attack: 85, slayer: 90 }, { style: 'melee', speed: 4, dtype: 'slash' }],
  ['devourer_heart', "Devourer's heart", 'amulet', '#2a0a3a', 11, 'neck', { acc: 16, str: 14, racc: 16, rstr: 10, macc: 16, mdmg: 6, def: 16, dr: 3 }, { slayer: 96 }]);
BOUNTY_UNIQUES.forEach(([id, n, shape, c, i, slot, stats, req, extra]) => { add(id, n, shape, c, val(i, 15), 'A trophy from a bounty target.'); wear(id, slot, stats, req, extra); });
const BOUNTY_ROWS = [
  [1, 'bog_leech', 'Bog leech', 'critter', '#5a2a2a', 20, 10, 10, 8, 8, 6, 4, 3, [5, 25], [], [['leechtooth_charm', 1 / 128, 1]], 9],
  [3, 'gloom_bat', 'Gloom bat', 'critter', '#3a2a4a', 44, 28, 26, 24, 26, 22, 3, 5, [20, 70], [], [['gloomwing_cape', 1 / 128, 1]], 27],
  [5, 'mirror_wraith', 'Mirror wraith', 'wraith', '#c8f0ff', 75, 48, 44, 50, 50, 60, 4, 9, [60, 220], [], [['shardglass_wand', 1 / 160, 1]], 45],
  [7, 'rot_hulk', 'Rot hulk', 'giant', '#6a7a5a', 120, 66, 70, 62, 70, 72, 5, 14, [120, 420], [], [['hulkbreaker_maul', 1 / 192, 1]], 63],
  [9, 'void_stalker', 'Void stalker', 'wraith', '#5a2a7a', 160, 84, 82, 84, 104, 112, 4, 18, [240, 800], [], [['voidstep_boots', 1 / 224, 1]], 81],
  [11, 'hollow_tyrant', 'Hollow tyrant', 'dragon', '#2a2a2a', 260, 106, 104, 106, 130, 132, 4, 24, [700, 2000], [['wyvern_scale', 3]], [['tyrant_signet', 1 / 256, 1]], 99],
  [2, 'cave_crawler', 'Cave crawler', 'critter', '#7a8a4a', 30, 18, 16, 16, 14, 14, 4, 4, [10, 40], [], [['crawler_gloves', 1 / 96, 1], ['grimy_bitterwort', .15, 1], ['bait_worms', .3, [3, 6]]], 18],
  [4, 'banshee', 'Wailing banshee', 'wraith', '#d0d8e8', 60, 38, 36, 34, 40, 38, 4, 7, [40, 140], [], [['banshee_veil', 1 / 128, 1], ['shadow_rune', .2, [3, 8]]], 36],
  [6, 'cockatrice', 'Cockatrice', 'critter', '#c0a040', 95, 56, 54, 52, 58, 56, 4, 11, [90, 320], [], [['cockatrice_plume', 1 / 160, 1], ['griffin_feather', .2, [2, 6]]], 54],
  [8, 'gargoyle', 'Gargoyle', 'giant', '#7a7a80', 140, 74, 76, 90, 80, 110, 5, 16, [200, 600], [], [['granite_maul', 1 / 192, 1], ['cobalt_bar', .15, [1, 3]]], 72],
  [10, 'abyssal_horror', 'Abyssal horror', 'wraith', '#5a1a3a', 200, 96, 96, 96, 118, 120, 4, 21, [400, 1300], [], [['abyssal_lash', 1 / 224, 1], ['void_rune', .2, [5, 15]]], 90],
  [11, 'soul_devourer', 'Soul devourer', 'dragon', '#2a0a3a', 300, 110, 110, 110, 135, 138, 4, 26, [900, 2500], [], [['devourer_heart', 1 / 300, 1]], 96]];
const MONSTERS = [...MONSTER_ROWS, ...BOUNTY_ROWS].map(([tier, id, name, kind, color, hp, att, str, def, ab, db, speed, max, coins, always, drops, bounty]) => ({
  id, name, kind, color, tier, lv: TIERS[tier], hp, att, str, def, ab, db, speed, max, coins, bounty: bounty || 0,
  always: [[B(tier), 1], ...always], drops }));
SKILLS.slayer.extraUnlocks = BOUNTY_ROWS.map(r => ({ lv: r[16], name: `bounty target ${r[2]}` }));

/* ======================= DELVING BOSSES =======================
   Every run goes through a random number of rooms (search rooms roll loot, fight rooms hold monsters), then the
   ruin's boss. Everything found goes into the dungeon loot box. Dungeons don't get stronger: instead, leaving the
   box unlooted and clearing again gives each stack a chance to grow. Being knocked out with loot in the box costs part of it. */
const DUNGEON = { rooms: [3, 6], fightShare: .45, roomTicks: 12, searchCoins: .35,
  grow: { chance: .5, mult: 1.25, maxStreak: 10 }, koLoss: .25, roomXp: .25 };
const BOSS_ROWS = [['Cellar Mother', 'critter', '#6a5a4a'], ['Captain Vey', 'humanoid', '#8a5a3a'], ['The Drowned Abbot', 'undead', '#7aa0a0'], ['Forgemaw', 'giant', '#8a4a2a'],
  ['Sister Brine', 'wraith', '#3a6a7a'], ['Warchief Gnashtusk', 'humanoid', '#5a8a2a'], ['The Ash Warden', 'undead', '#9a8a7a'], ['Lady of the Tide', 'wraith', '#2a4a8a'],
  ['Prism Golem', 'giant', '#a0e0ff'], ['Magmaw', 'dragon', '#d04a1a'], ['The Fallen Star', 'wraith', '#f0e080'], ['The Hollow Below', 'dragon', '#1a1a24']];
const BOSSES = BOSS_ROWS.map(([name, kind, color], i) => {
  const r = MONSTER_ROWS.find(x => x[0] === i && x[12] > 0);   // skip passive farm animals
  return { id: 'boss' + i, name, kind, color, tier: i, lv: TIERS[i], hp: Math.round(r[5] * 2.5), att: Math.round(r[6] * 1.1), str: Math.round(r[7] * 1.1), def: Math.round(r[8] * 1.1),
    ab: Math.round(r[9] * 1.1), db: Math.round(r[10] * 1.1), speed: r[11], max: Math.ceil(r[12] * 1.2), coins: [0, 0], always: [[BONES[i][0], 2]], drops: [], bounty: 0 };
});

/* ---------- Delving: room kinds, pace, deep runs, boss traits and a unique for every boss ----------
   Rooms resolve on their own from your levels: nothing here needs a click during a run.
   pace: time multiplies the walk between rooms; mishap multiplies getting lost, springing traps and snapping picks; loot multiplies what searches and vaults give.
   deep: after `clears` clears of a ruin you may go deeper: more rooms, a tougher boss, better loot and unique odds. */
const DELVE = {
  pace: { careful: { name: 'Careful', time: 1.4, mishap: .5, loot: 1.25, desc: 'Slower between rooms, half the mishaps, 25% more from searches and vaults' }, steady: { name: 'Steady', time: 1, mishap: 1, loot: 1, desc: 'The usual pace' },
    reckless: { name: 'Reckless', time: .5, mishap: 2, loot: .8, skip: .35, desc: 'Rush between rooms and dash past a third of the monsters; twice the mishaps, 20% less from searches and vaults' } },
  weights: { fight: 36, search: 30, trap: 11, vault: 9, cavein: 8, shrine: 3, camp: 3 },
  names: { fight: 'Monsters', search: 'Search', trap: 'Trapped corridor', vault: 'Locked vault', cavein: 'Cave-in', shrine: 'Shrine', camp: 'Camp' },
  trap: { base: .5, perLv: .015, min: .1, max: .95, dmg: [.12, .25], stun: 6, xp: .2 },          // dodge chance from Athletics against the ruin's level
  vault: { base: .45, perLv: .012, perTier: .06, min: .1, max: .95, force: .5, snap: .2, loot: 2.5, xp: .25 },   // Thievery + lockpick tier; no pick: forced with Strength at half the odds
  cavein: { ticks: 40, perLv: .012, min: .25, pick: .6, ore: 3, xp: .25 },                    // ticks to dig through; Mining levels over the ruin and a good enough pickaxe shorten it
  shrine: { base: .05, perLv: .001, pp: .25 },                                               // blessing strength from Prayer: 5% + 0.1% a level
  bless: { might: { name: 'Might', stat: 'dmg', mult: 1, text: p => `+${p}% damage dealt` }, guard: { name: 'Warding', stat: 'dr', mult: 1, text: p => `${p}% less damage taken` }, fortune: { name: 'Fortune', stat: 'rare', mult: 2.5, text: p => `+${p}% rare finds` } },
  camp: { heal: .4 },
  deep: { clears: 10, rooms: 2, hp: 1.5, hit: 1.2, stat: 1.1, pack: .5, loot: 1.6, uniq: 3, xp: 1.6 },   // loot and xp cover the whole run, not just the boss
  uniq: 1 / 30, stall: 1000 };   // stall: ticks before you give up on a boss you can't wear down
// One unique per boss, dropped only by that boss. The three older uniques belong to Forgemaw, the Lady of the Tide and the Hollow Below.
const BOSS_UNIQUE_ROWS = [
  [0, 'brood_fang', "Broodmother's fang", 'amulet', '#8a7a5a', 'neck', { acc: 3, str: 2, venom: 8 }, 1],
  [1, 'vey_tricorn', "Vey's tricorn", 'hood', '#5a3a2a', 'head', { def: 5, racc: 8, rstr: 3, crit: 2 }, 9],
  [2, 'abbot_stole', "Drowned abbot's stole", 'cape', '#5a8a8a', 'cape', { def: 6, mdef: 10, macc: 8, mdmg: 2 }, 18],
  [4, 'brine_wraps', 'Brine-soaked wraps', 'gloves', '#3a6a7a', 'hands', { def: 8, mdef: 8, macc: 12, mdmg: 3 }, 36],
  [5, 'gnashtusk_helm', "Gnashtusk's war helm", 'helm', '#5a8a2a', 'head', { def: 22, acc: 8, str: 10 }, 45],
  [6, 'ashen_cloak', "Ash Warden's cloak", 'cape', '#9a8a7a', 'cape', { def: 14, rdef: 10, mdef: 10, dr: 3 }, 54],
  [8, 'prism_heart', 'Prism heart', 'shield', '#a0e0ff', 'shield', { def: 34, rdef: 30, mdef: 34, dr: 2 }, 72],
  [9, 'magmaw_gauntlets', 'Magmaw-scale gauntlets', 'gloves', '#d04a1a', 'hands', { def: 16, acc: 12, str: 14, crit: 3 }, 81],
  [10, 'fallen_star_ring', 'Fallen star ring', 'ring', '#f0e080', 'ring', { racc: 16, rstr: 8, macc: 16, mdmg: 6, crit: 3 }, 90]];
const BOSS_UNIQUE = { 3: 'delver_band', 7: 'deepstone_amulet', 11: 'hollow_greaves' };
BOSS_UNIQUE_ROWS.forEach(([i, id, n, shape, c, slot, stats, lv]) => { add(id, n, shape, c, val(i, 12), `Only ${BOSS_ROWS[i][0]} carries this.`); wear(id, slot, stats, { dungeoneering: lv }); BOSS_UNIQUE[i] = id; });
// Boss traits: one signature mechanic each, answered by what you bring (see the hooks in hitFoe, enemyHit and fightTick).
const BOSS_TRAITS = [
  { k: 'plague', name: 'Plague bite', ch: .5, desc: 'Her bite poisons half the time. Bring cure potions: they are drunk for you.' },
  { k: 'evasive', name: 'Quick on his feet', acc: .7, speed: 5, desc: 'Slow weapons (3 seconds or more a swing) are 30% less accurate against him.' },
  { k: 'mend', name: 'Deathless', every: 8, heal: .01, desc: 'Heals 1% of his health every 5 seconds unless a burn, decay or frostbite is eating at him. Poison and bleeding do not take.' },
  { k: 'plated', name: 'Forge-plate', flat: .3, desc: 'Shrugs off the first few points of every hit. Heavy weapons punch through; quick light ones barely scratch.' },
  { k: 'chill', name: 'Grave chill', fire: 6000, slow: 1, desc: 'Her cold slows your attacks by 0.6s unless your bonfire has more than an hour of fire left.' },
  { k: 'frenzy', name: 'Warpath', every: 25, step: .1, max: 1, desc: 'Hits 10% harder for every 15 seconds the fight lasts, up to double. End it quickly.' },
  { k: 'thorns', name: 'Cinder skin', back: .12, desc: 'Melee attackers take 12% of the damage they deal. Arrows and spells are safe.' },
  { k: 'undertow', name: 'Undertow', drain: 3, per: 33, desc: 'Each of her hits drags 3 stamina out of you. Every 33 Athletics levels take 1 off that.' },
  { k: 'ward', name: 'Crystal shell', frac: .5, lv: 90, desc: 'A shell soaks up damage worth half its health first. Your Mining level cracks it before the fight: gone entirely at Mining 90.' },
  { k: 'dragonfire', name: 'Dragonfire', every: 10, mult: 1.2, shield: .5, desc: 'Breathes fire every 6 seconds that armour cannot turn aside. A shield halves it.' },
  { k: 'aloft', name: 'Out of reach', acc: .7, desc: 'Hovers overhead: melee weapons without reach are 30% less accurate. Spears, whips, bows and spells are unaffected.' },
  { k: 'hunger', name: 'Hollow hunger', heal: .25, desc: 'Heals for a quarter of the damage it deals to you. Armour, prayers and damage reduction starve it.' }];
BOSSES.forEach((b, i) => { b.trait = BOSS_TRAITS[i]; b.unique = BOSS_UNIQUE[i]; });

/* ======================= CULTIVATION (farming) ======================= */
const VEG = [['turnip', 'Turnip', '#e8d0e0'], ['leek', 'Leek', '#9ad07a'], ['kale', 'Kale', '#3a8a3a'], ['beetroot', 'Beetroot', '#9a2a4a'],
  ['squash', 'Squash', '#f0c040'], ['sunberry', 'Sunberry', '#ffa020'], ['honeymelon', 'Honeymelon', '#e8e070'], ['gourd', 'Gourd', '#e8802a'],
  ['moonmelon', 'Moonmelon', '#c8d0ff'], ['emberpepper', 'Emberpepper', '#ff4a1a'], ['starfruit', 'Starfruit', '#ffe04a'], ['dragonfruit', 'Dragonfruit', '#e0308a']];
const VEG_HEAL = [1, 2, 3, 4, 5, 6, 8, 9, 11, 13, 15, 18];
VEG.forEach(([k, n, c], i) => {
  add(k + '_seed', n + ' seed', 'seed', shade(c, -.2), val(i, .4), 'Plant three in a vegetable plot.', { stack: true });
  add(k, n, 'veg', c, val(i, .8), `Fresh from the plot. Heals ${VEG_HEAL[i]}.`, { heal: VEG_HEAL[i], veg: true });
});
add('flax_seed', 'Flax seed', 'seed', '#6a5a3a', 1, 'Plant two in a fibre bed.', { stack: true });
const treeSeed = i => WOODS[i][0] + '_tree_seed';
WOODS.forEach((w, i) => add(treeSeed(i), w[1] + ' seed', 'acorn', shade(w[2], -.1), val(i, 3), 'Plant it in a grove plot.'));
const PATCH_TYPES = {
  allotment: { name: 'Vegetable plot', blurb: 'Vegetables. Takes 3 seeds.' },
  herb: { name: 'Herb bed', blurb: 'Herbs for Apothecary. They come up unwashed.' },
  tree: { name: 'Grove plot', blurb: 'Trees. Checking their health gives big xp and logs.' },
  fibre: { name: 'Fibre bed', blurb: 'Flax for weaving linen.' }
};
const PATCHES = [['allot1', 'allotment', 1], ['herb1', 'herb', 9], ['fibre1', 'fibre', 1], ['tree1', 'tree', 9], ['allot2', 'allotment', 18],
  ['herb2', 'herb', 27], ['tree2', 'tree', 45], ['allot3', 'allotment', 54], ['herb3', 'herb', 63], ['herb4', 'herb', 81]].map(([id, type, lv]) => ({ id, type, lv }));
const fb = i => 8 * 1.25 ** i;
const CROPS = [
  ...VEG.map(([k, n], i) => ({ id: k, type: 'allotment', name: n, lv: TIERS[i], tier: i, seed: k + '_seed', seeds: 3, prod: k, yield: [4, 9], grow: 4 + 1.5 * i, plantXp: fb(i) * 1.5, harvestXp: fb(i) * .5 })),
  ...HERBS.map(([k, n], i) => ({ id: k, type: 'herb', name: n, lv: TIERS[i], tier: i, seed: k + '_seed', seeds: 1, prod: 'grimy_' + k, yield: [3, 6], grow: 5 + i, plantXp: fb(i), harvestXp: fb(i) * 1.2 })),
  { id: 'flax', type: 'fibre', name: 'Flax', lv: 1, tier: 0, seed: 'flax_seed', seeds: 2, prod: 'flax', yield: [6, 12], grow: 3, plantXp: 6, harvestXp: 1.5 },
  ...WOODS.map((w, i) => ({ id: 'tree' + i, type: 'tree', name: w[1], lv: TIERS[i], tier: i, seed: treeSeed(i), seeds: 1, prod: logId(i), yield: [12, 24], grow: 15 + 5 * i, plantXp: fb(i) * 2, harvestXp: fb(i) * .3, checkXp: fb(i) * 20 }))
].map(cr => Object.assign(cr, { plantXp: Math.round(cr.plantXp * 2) / 2, harvestXp: Math.round(cr.harvestXp * 2) / 2, checkXp: cr.checkXp && Math.round(cr.checkXp) }));
// ripe: minutes a grown crop waits to be picked before it rots (four times its growing time, 2 to 12 hours; better compost stretches it).
// workTicks: ticks the Cultivation worker takes to replant a plot after harvesting or clearing it (divided by their speed).
const FARM = { ripe: grow => Math.min(720, Math.max(120, grow * 4)), workTicks: 20, disease: .22, diseaseDrop: .003, diseaseMin: .05, compostDisease: .4, compostYield: 1.4, binCap: 15, binRot: 5 };
add('bait_worms', 'Bait worms', 'herb', '#c07a6a', 2, 'Wriggly worms from the soil. Used up while bait or fly fishing for a chance at an extra fish.', { stack: true });
// Weeding: pull weeds from around your plots. Uses stamina (1 per weed; you rest when it runs out). 2-3 xp a weed; weeds go in the compost bin (WEEDS_PER units of 3).
act('farming', { id: 'weeding', group: 'Weeding', name: 'Pull weeds', lv: 1, ticks: 3, xp: 2.5, xpR: [2, 3], out: { weeds: 1 }, stam: 1, icon: 'weeds',
  rare: [['flax_seed', .03, 1, 'You find a flax seed among the weeds!'], ['turnip_seed', .03, 1, 'You find a turnip seed among the weeds!'], ['bait_worms', .06, 2, 'You turn up some worms.']],
  desc: 'Uses 1 stamina a weed. 2-3 xp each. Weeds make compost.', msg: 'You pull up a weed.' });
const WEEDS_PER = 3;
const WORMS = { harvest: .35, qty: [3, 8], bait: .5 }; // chance per harvest; worms found; extra-fish chance per worm used
SKILLS.farming.extraUnlocks = [...CROPS, ...PATCHES.filter(p => p.lv > 1).map(p => ({ lv: p.lv, name: `a new ${low(PATCH_TYPES[p.type].name)}` }))];
SKILLS.thieving.actions.forEach((a, i) => { a.rare.push([VEG[i][0] + '_seed', .25, 3]); if (i < 2) a.rare.push(['flax_seed', .35, 2]); });

/* nest loot: seeds, unwashed herbs and jewellery (lower tiers more common) */
ITEMS.bird_nest.loot = [
  ...HERBS.map(([k], i) => [k + '_seed', 55 * .75 ** i, [1, 3]]),
  ...HERBS.map(([k], i) => ['grimy_' + k, 35 * .75 ** i, 1]),
  ...VEG.map(([k], i) => [k + '_seed', 30 * .75 ** i, [3, 6]]),
  ...WOODS.map((w, i) => [treeSeed(i), 8 * .75 ** i, 1]),
  ['flax_seed', 15, [2, 6]], ['garnet_ring', 6, 1], ['peridot_amulet', 3, 1], ['amethyst_ring', 1.5, 1]];

/* =====================================================================
   SIX NEWER SKILLS: Starlore, Invocation, Building, Tinkering, Excavation, Seafaring
   ===================================================================== */
// Actions can be one-time builds: once: true (+ perk, desc). Others can need a build first: needBuilt: '<action id>'.

/* ---------- STARCALLING (divination): siphon star motes; needs a star lens ---------- */
const STARS = ['Faint', 'Dim', 'Pale', 'Soft', 'Clear', 'Bright', 'Radiant', 'Brilliant', 'Luminous', 'Blazing', 'Celestial', 'Eternal'];
const STAR_COL = ['#b8c0d0', '#c0d0e8', '#c8e0ff', '#a0e8f0', '#a0f0c8', '#e8f0a0', '#ffe080', '#ffc080', '#ffa0c0', '#ff8060', '#d0a0ff', '#ffffff'];
STARS.forEach((n, i) => {
  add('starlight_' + i, `${n} starlight`, 'dust', STAR_COL[i], val(i, .5), 'Siphoned from a drifting star mote.', { stack: true });
  act('divination', { id: 'mote' + i, group: 'Motes', name: `${n} motes`, lv: TIERS[i], ticks: gt(i), xp: xpOf(i, gt(i)), out: { ['starlight_' + i]: [1, 3] },
    rare: i < 11 ? [['starlight_' + (i + 1), .04, 2, 'A brighter mote drifts close!']] : [], ...GATHER_FAIL, msg: `You siphon some ${low(n)} starlight.` });
  act('divination', { id: 'commune' + i, group: 'Communing', name: `Commune with ${low(n)} starlight`, lv: TIERS[i], ticks: 4, xp: xpOf(i, 4, 1.6), in: { ['starlight_' + i]: 10 }, out: {}, icon: 'starlight_' + i, msg: 'The starlight whispers old memories.' });
});
add('lifeward', 'Lifeward sign', 'sign', '#ff7a9a', 60, 'Kept in your bank. If you are knocked out, it breaks and fully heals you instead.', { stack: true });
act('divination', { id: 'lifeward', group: 'Signs', name: 'Weave lifeward sign', lv: 27, ticks: 6, xp: xpOf(3, 6, 1.5), in: { starlight_3: 25, garnet: 1 }, out: { lifeward: 1 }, msg: 'You weave a lifeward sign.' });
act('divination', { id: 'lifeward2', group: 'Signs', name: 'Weave lifeward signs (bright)', lv: 72, ticks: 6, xp: xpOf(8, 6, 1.5), in: { starlight_8: 25, amethyst: 1 }, out: { lifeward: 3 }, msg: 'You weave three lifeward signs.' });
[['glass_lens', 'Glass lens', 1, { glass: 2 }, .05, '#d8eef4'], ['garnet_lens', 'Garnet lens', 27, { glass: 2, garnet: 1 }, .15, '#b0203a'], ['peridot_lens', 'Peridot lens', 54, { glass: 2, peridot: 1 }, .25, '#7ac83a'],
 ['amethyst_lens', 'Amethyst lens', 72, { glass: 3, amethyst: 1 }, .35, '#9a4ad0'], ['starstone_lens', 'Starstone lens', 90, { glass: 3, starstone: 1 }, .45, '#e8f6ff']].forEach(([id, n, lv, inp, bonus, c]) => {
  add(id, n, 'lens', c, 20 + lv * 6, toolDesc('divination', bonus, lv), { tool: { skill: 'divination', bonus, lv } });
  act('crafting', { id, group: 'Star lenses', name: n, lv, ticks: 4, xp: xpOf(TIERS.findIndex(t => t >= lv), 4, 1.3), in: inp, out: { [id]: 1 }, msg: `You grind a ${low(n)}.` });
});

/* ---------- BONDING (summoning): charms from monsters + starlight + a secondary make pouches; summon familiars ---------- */
const CHARMS = [['wild_charm', 'Wild charm', '#7ac83a'], ['spirit_charm', 'Spirit charm', '#5ab0f0'], ['fang_charm', 'Fang charm', '#e05a2a'], ['storm_charm', 'Storm charm', '#c0a0ff']];
// Six charm types. Gold is common and binds early familiars; wild binds gatherers; spirit binds helpers (pack beasts,
// healers, foragers); fang binds fighters; storm binds elite familiars; elder (bosses and slayer creatures only) binds legends.
const CHARM_INFO = {
  gold_charm: ['Gold charm', '#e8b923', 'A common charm. Binds early familiars.'], wild_charm: ['Wild charm', '#7ac83a', 'Binds gathering familiars.'],
  spirit_charm: ['Spirit charm', '#5ab0f0', 'Binds helper familiars: pack beasts, foragers and healers.'], fang_charm: ['Fang charm', '#e05a2a', 'Binds fighting familiars.'],
  storm_charm: ['Storm charm', '#c0a0ff', 'Binds elite familiars.'], elder_charm: ['Elder charm', '#ff5a8a', 'Only bosses and slayer creatures drop these. Binds legendary familiars.'] };
for (const [id, [n, c, ex]] of Object.entries(CHARM_INFO)) add(id, n, 'charm', c, id === 'elder_charm' ? 200 : id === 'gold_charm' ? 6 : 15, `${ex} Monsters drop charms; you can also find them while gathering, or weave them with Starlore.`, { stack: true });
const charmOf = tier => CHARMS[Math.min(3, Math.floor(tier / 3))][0];
const FAM_SLOTS = [1, 50, 90];   // Invocation levels at which you can have 1, 2 and 3 familiars out at once
const FAMILIARS = [
  ['Spirit hare', '#d9cbb4', { skill: 'hunter', speed: .12 }, 'rabbit_fur', '+12% Trapping speed'],
  ['Ember sprite', '#ff8a3a', { skill: 'firemaking', speed: .12 }, 'ashes', '+12% Pyrecraft speed'],
  ['Rock beetle', '#8a7a6a', { skill: 'mining', speed: .12 }, 'copper_ore', '+12% Mining speed'],
  ['Wolfpup', '#8a8a90', { hit: 4 }, 'fox_fur', 'Fights beside you (max hit 4)'],
  ['River otter', '#7a5a3a', { skill: 'fishing', speed: .14 }, 'raw_rosegill', '+14% Fishing speed'],
  ['Thorn imp', '#a03a5a', { rare: .3 }, 'duskbloom', '+30% rare finds while skilling'],
  ['Anvil golem', '#70757e', { skill: 'smithing', speed: .14 }, 'verdite_bar', '+14% Smithing speed'],
  ['Shadow lynx', '#3a3048', { hit: 10 }, 'lynx_pelt', 'Fights beside you (max hit 10)'],
  ['Grove dryad', '#5fbf3a', { skill: 'woodcutting', speed: .16 }, 'silverleaf_logs', '+16% Woodcutting speed'],
  ['Storm hawk', '#c0a0ff', { hit: 15 }, 'griffin_feather', 'Fights beside you (max hit 15)'],
  ['Gilded fox', '#e8b923', { skill: 'thieving', speed: .16 }, 'gold_bar', '+16% Thievery speed'],
  ['Elder wyrmling', '#4a7a3a', { hit: 22 }, 'wyvern_scale', 'Fights beside you (max hit 22)']];
FAMILIARS.forEach(([n, c, fx, sec, desc], i) => {
  add('pouch_' + i, `${n} pouch`, 'pouch', c, val(i, 3), `Summon a ${low(n)} for 30 minutes: ${desc}. Needs Invocation ${TIERS[i]}.`,
    { stack: true, fam: Object.assign({ name: n, lv: TIERS[i], desc, sxp: xpOf(i, 2, .6) }, fx) });
  act('summoning', { id: 'pouch_' + i, group: 'Pouches', name: `${n} pouch`, lv: TIERS[i], ticks: 4, xp: xpOf(i, 4, 2.2), in: { [charmOf(i)]: 1, ['starlight_' + i]: 5 + i, [sec]: 1, linen: 1, [FISH[i][0]]: 1 }, out: { ['pouch_' + i]: 1 }, msg: `You bind a ${low(n)} pouch.` });
});

/* ---------- HOMESTEAD (construction): planks, furniture, and rooms with permanent perks ---------- */
const PLANK_FEE = i => 3 * (i + 1);   // gold to saw one log into two planks
WOODS.forEach(([k, n, c], i) => {
  // one log makes two planks for a small sawing fee. A plank is worth half a log plus half the fee, so buying logs to saw and sell never pays.
  add('plank_' + i, `${n} plank`, 'plank', c, Math.max(1, Math.floor((val(i, 1) + PLANK_FEE(i)) / 2)), 'Sawn and ready to build with.');
  act('construction', { id: 'plank_' + i, group: 'Sawing', name: `Saw ${low(n)} planks`, lv: TIERS[i], ticks: 3, xp: xpOf(i, 3, .9), in: { [logId(i)]: 1, coins: PLANK_FEE(i) }, out: { ['plank_' + i]: 2 }, msg: `You saw two ${low(n)} planks.` });
});
const FURN = ['Stool', 'Chair', 'Dining table', 'Bench', 'Bookcase', 'Wardrobe', 'Writing desk', 'Canopy bed', 'Grand table', 'Carved chest', 'Star clock', 'Worldroot throne'];
FURN.forEach((n, i) => {
  const p = 2 + Math.floor(i / 2), id = 'furn_' + i, wn = WOODS[i][1];
  add(id, `${wn} ${low(n)}`, 'furniture', WOODS[i][2], val(i, 2 * p), 'Fine furniture. Merchants pay well.');
  act('construction', { id, group: 'Furniture', name: `${wn} ${low(n)}`, lv: TIERS[i], ticks: 5, xp: xpOf(i, 5, 1.55), in: { ['plank_' + i]: p }, out: { [id]: 1 }, msg: `You build a ${low(wn)} ${low(n)}.` });
});
// Rooms: build the room once, then furnish each of its 3 hotspots (Basic, then Fine, then Grand).
// Every furnishing fitted adds an equal share (a ninth) of the bonus, so a fully Grand room gives all of it. Higher tiers need more levels.
// perk keys: speed {skill: x}, xp {skill: x}, xpAll, grow, dmg, def, fam, offline (hours),
// save {skill: x} (chance to keep the materials), extra {skill: x} (chance of a second product), safe {skill: x} (fewer failures).
// Values are the full (Grand) bonus.
// Bonuses were trimmed in 0.14 (none above 25%), every room has 4 spots, and furnishings come in 5 tiers. A 7th entry gives a
// room its own plank tier and level (rooms without one use their place in the list).
const ROOMS = [
  ['hearth', 'Kitchen', ['Stove', 'Larder', 'Sink', 'Spice rack'], { speed: { cooking: .08 }, safe: { cooking: .25 } }, 'Cooking speed, a quarter fewer burns', { bronze_bar: 5, clay_bowl: 9, glazed_pot: 6 }],
  ['workshop', 'Workshop', ['Workbench', 'Tool rack', 'Lathe', 'Vice'], { speed: { fletching: .07, crafting: .07 }, extra: { fletching: .06, crafting: .06 } }, 'Fletching and Crafting speed, chance of a second product', { iron_bar: 8 }],
  ['smithy', 'Smithy', ['Anvil', 'Bellows', 'Quench tub', 'Tool chest'], { speed: { smithing: .08 }, save: { smithing: .06 } }, 'Smithing speed, chance to save your bars', { steel_bar: 10 }],
  ['chapel', 'Chapel', ['Altar', 'Pews', 'Stained window', 'Font'], { xp: { prayer: .12 } }, 'Prayer xp', { silver_bar: 10, garnet: 1, glazed_vase: 3, antique_2: 3 }],
  ['study', 'Study', ['Desk', 'Bookcase', 'Rune lectern', 'Globe'], { speed: { runecrafting: .07, herblore: .07 }, extra: { runecrafting: .08 }, save: { herblore: .08 } }, 'Runebinding and Apothecary speed, extra runes, chance to save ingredients', { linen: 30 }],
  ['greenhouse', 'Greenhouse', ['Planters', 'Glass roof', 'Water barrel', 'Potting bench'], { grow: .12 }, 'faster crop growth', { glass: 40, clay_urn: 6 }],
  ['trophy_hall', 'Trophy hall', ['Mounted head', 'Weapon rack', 'Banner', 'Display case'], { dmg: .04 }, 'damage in all combat', { verdite_bar: 12, bow_6: 3 }],
  ['armoury', 'Armoury', ['Armour stand', 'Shield wall', 'Whetstone', 'Training dummy'], { def: .04 }, 'defence', { duskiron_bar: 12, cbow_7: 3 }],
  ['menagerie', 'Menagerie', ['Pet bed', 'Feeding trough', 'Spirit perch', 'Aviary'], { fam: .25 }, 'familiar duration', { azurite_bar: 12, starlight_8: 50 }],
  ['observatory', 'Observatory', ['Telescope', 'Star chart', 'Orrery', 'Sextant'], { speed: { divination: .12 }, save: { invention: .1 } }, 'Starlore speed, chance to save Tinkering materials', { glass: 60, amethyst: 1, antique_5: 3 }],
  ['vault_room', 'Strongroom', ['Vault door', 'Coffers', 'Lock wheel', 'Ledger'], { offline: 4 }, 'extra offline hours', { lunarite_bar: 15, pearl: 6 }],
  ['throne_room', 'Throne room', ['Throne', 'Carpet', 'Chandelier', 'Dais'], { xpAll: .03 }, 'xp in every skill', { celestium_bar: 15, starstone: 1, pearl: 12, antique_4: 3 }],
  ['lumber_yard', 'Lumber yard', ['Saw pit', 'Log rack', 'Drying shed', 'Chopping block'], { speed: { woodcutting: .06, construction: .06 } }, 'Woodcutting and Building speed', { bronze_bar: 6 }, { i: 0, lv: 5 }],
  ['masons_yard', "Mason's yard", ['Stone saw', 'Block hoist', 'Chisel bench', 'Rubble cart'], { speed: { mining: .06 }, xp: { mining: .04 } }, 'Mining speed and xp', { stone_block: 30 }, { i: 1, lv: 14 }],
  ['boathouse', 'Boathouse', ['Net loft', 'Slipway', 'Bait cellar', 'Rope walk'], { speed: { fishing: .06, sailing: .06 } }, 'Fishing and Seafaring speed', { linen: 30, coral: 30 }, { i: 2, lv: 23 }],
  ['stillroom', 'Stillroom', ['Drying racks', 'Copper still', 'Herb press', 'Vial shelf'], { xp: { herblore: .06 }, extra: { herblore: .05 } }, 'Apothecary xp, chance of a second potion', { glass: 30, stone_bowl: 9 }, { i: 3, lv: 32 }],
  ['stable', 'Stable', ['Stalls', 'Tack wall', 'Hay loft', 'Farrier’s corner'], { speed: { agility: .08, hunter: .06 } }, 'Athletics and Trapping speed', { steel_bar: 10 }, { i: 4, lv: 41 }],
  ['counting_house', 'Counting house', ['Ledger desk', 'Coin scales', 'Strongbox', 'Abacus'], { speed: { thieving: .06 }, xp: { thieving: .05 } }, 'Thievery speed and xp', { gold_bar: 8 }, { i: 5, lv: 50 }],
  ['war_room', 'War room', ['Map table', 'Bounty board', 'Trophy case', 'Drill yard'], { xp: { slayer: .08, dungeoneering: .06 } }, 'Slayer and Delving xp', { verdite_bar: 10 }, { i: 6, lv: 59 }],
  ['rune_gallery', 'Rune gallery', ['Rune racks', 'Focus stone', 'Scribe’s desk', 'Warding circle'], { xp: { magic: .06, summoning: .06 } }, 'Magic and Invocation xp', { amethyst: 2 }, { i: 7, lv: 68 }],
  ['museum', 'Museum', ['Display cases', 'Plinths', 'Tapestry wall', 'Curator’s desk'], { xp: { archaeology: .08 }, speed: { archaeology: .05 } }, 'Excavation xp and speed', { antique_0: 6, antique_1: 6 }, { i: 4, lv: 38 }]];
const ROOM_TIERS = ['Basic', 'Fine', 'Grand', 'Royal', 'Mythic'];
// Furnishing materials made by other skills: nails and gold leaf (Smithing), varnish (Apothecary), upholstery and star inlay (Crafting), marble (Mining).
add('nails', 'Nails', 'arrow', '#9097a0', 1, 'A handful of nails. Every furnishing needs them.', { stack: true });
add('varnish', 'Varnish', 'vial', '#c8862a', 12, 'Resin varnish for fine furniture.', { stack: true });
add('upholstery', 'Upholstery', 'fur', '#8a3a4a', 30, 'Stuffed, stitched cloth for grand furnishings.', { stack: true });
add('marble', 'Marble block', 'ore', '#e8e6e0', 30, 'Polished stone for royal furnishings.', { stack: true });
add('gold_leaf', 'Gold leaf', 'bar', '#f0cc50', 20, 'Gold beaten paper-thin, for gilding.', { stack: true });
add('star_inlay', 'Star inlay', 'gem', '#d0a0ff', 400, 'Starlight sealed in glass, set into mythic furnishings.', { stack: true });
act('smithing', { id: 'nails_bronze', group: 'Building supplies', name: 'Bronze nails', lv: 1, ticks: 4, xp: xpOf(0, 4, 1), in: { bronze_bar: 1 }, out: { nails: 10 }, icon: 'nails', msg: 'You cut a handful of nails.' });
act('smithing', { id: 'nails_iron', group: 'Building supplies', name: 'Iron nails', lv: 12, ticks: 4, xp: xpOf(1, 4, 1), in: { iron_bar: 1 }, out: { nails: 20 }, icon: 'nails', msg: 'You cut a heap of nails.' });
act('smithing', { id: 'gold_leaf', group: 'Building supplies', name: 'Gold leaf', lv: 50, ticks: 5, xp: xpOf(5, 5, 1.1), in: { gold_bar: 1 }, out: { gold_leaf: 2 }, msg: 'You beat the gold into leaf.' });
act('herblore', { id: 'varnish', group: 'Workshop supplies', name: 'Varnish', lv: 12, ticks: 4, xp: xpOf(1, 4, 1), in: { resin: 2, ashes: 1 }, out: { varnish: 1 }, msg: 'You boil up a pot of varnish.' });
act('crafting', { id: 'upholstery', group: 'Cloth', name: 'Upholstery', lv: 25, ticks: 5, xp: xpOf(2, 5, 1.1), in: { linen: 3, feather: 10 }, out: { upholstery: 1 }, msg: 'You stuff and stitch a panel of upholstery.' });
act('crafting', { id: 'star_inlay', group: 'Gems & trinkets', name: 'Star inlay', lv: 70, ticks: 6, xp: xpOf(7, 6, 1.3), in: { starlight_8: 20, glass: 2 }, out: { star_inlay: 1 }, msg: 'You seal starlight into an inlay.' });
act('mining', { id: 'marble', group: 'Rocks', name: 'Marble quarry', lv: 45, ticks: gt(5), xp: xpOf(5, gt(5), .9), out: { marble: 1 }, msg: 'You cut a block of marble.' });
const ROOM_SPOTS = [];
ROOMS.forEach(([id, n, spots, perk, what, extra, own], idx) => {
  const i = own ? own.i : idx, lv0 = own ? own.lv : TIERS[idx];
  act('construction', { id, group: n, name: `Build the ${low(n)}`, lv: lv0, ticks: 30, xp: xpOf(i, 30, 1.75), in: { ['plank_' + i]: 10 + 4 * i, nails: 20 + 10 * i }, out: {}, once: true, roomPerk: perk, icon: 'plank_' + i,
    desc: `Every furnishing you fit adds a share of its bonus (${what}): ${spots.length} spots, each in ${ROOM_TIERS.length} tiers from Basic to Mythic.`, msg: `The ${low(n)} is built! Now furnish it.` });
  spots.forEach((sp, j) => ROOM_TIERS.forEach((tn, t) => {
    const sid = `${id}_${j}_${t}`, w = Math.min(11, i + 2 * t);
    const inp = { ['plank_' + w]: 6 + 2 * i + 3 * t, nails: 10 + 4 * i + 5 * t };
    if (t >= 1) inp.varnish = 2 + i;
    if (t >= 2) inp.upholstery = 1 + Math.floor(i / 2);
    if (t === 2 || t === 4) for (const [k, q] of Object.entries(extra)) inp[k] = (inp[k] || 0) + Math.max(1, Math.ceil(q / 3));
    if (t >= 3) { inp.marble = 2 + Math.floor(i / 2); inp.gold_leaf = 1 + Math.floor(i / 3); }
    if (t === 4) inp.star_inlay = 1;
    if (t >= 3) inp['mp_cog_' + (t - 2)] = 2 + Math.floor(i / 4);   // machine parts (Tinkering) in the top furnishings
    ROOM_SPOTS.push({ id: sid, room: id, spot: j, tier: t });
    act('construction', { id: sid, group: n, name: `${tn} ${low(sp)}`, lv: Math.min(99, lv0 + 8 * t), ticks: 20, xp: xpOf(Math.min(11, i + t), 20, 1.9), in: inp, out: {}, once: true,
      needBuilt: t ? `${id}_${j}_${t - 1}` : id, icon: 'plank_' + w, desc: `${tn} furnishing for the ${low(n)}.`, msg: `You install a ${low(tn)} ${low(sp)}. The ${low(n)}'s bonus grows.` });
  }));
});

// Bunkhouse: houses your workers. Built: +1 worker at a time; each furnishing (3 spots x Basic/Fine/Grand) adds +1 more (see WORKER.capBase).
act('construction', { id: 'bucket', group: 'Sawing', name: 'Wooden buckets', lv: 1, ticks: 3, xp: xpOf(0, 3, .8), in: { plank_0: 1 }, out: { bucket: 2 }, msg: 'You cooper two wooden buckets.' });
act('construction', { id: 'bunkhouse', group: 'Bunkhouse', name: 'Build the bunkhouse', lv: 1, ticks: 30, xp: xpOf(0, 30, 1.3), in: { plank_0: 12 }, out: {}, once: true, bunk: true, icon: 'plank_0',
  desc: 'Workers need somewhere to live: building it lets 1 worker work at a time, and each furnishing adds 1 more.', msg: 'The bunkhouse is built! Your workers have somewhere to sleep.' });
['Bunk beds', 'Lockers', 'Mess table'].forEach((sp, j) => ROOM_TIERS.slice(0, 3).forEach((tn, t) => {
  const w = Math.min(11, 3 * t + j + 1), inp = { ['plank_' + w]: 8 + 4 * t + 2 * j };
  if (t === 1) inp.linen = 8 + 2 * j;
  if (t === 2) inp.steel_bar = 4 + 2 * j;
  act('construction', { id: `bunkhouse_${j}_${t}`, group: 'Bunkhouse', name: `${tn} ${low(sp)}`, lv: Math.min(99, 8 + 6 * j + 30 * t), ticks: 20, xp: xpOf(Math.min(11, w), 20, 1.4), in: inp, out: {}, once: true, bunk: true,
    needBuilt: t ? `bunkhouse_${j}_${t - 1}` : 'bunkhouse', icon: 'plank_' + w, desc: `${tn} furnishing for the bunkhouse: +1 worker at a time.`, msg: `You install ${low(tn)} ${low(sp)} in the bunkhouse. One more worker can work at a time.` });
}));

/* ---------- TINKERING (invention) ----------
   Only trained by destroying items (Salvage) and building attunements. Destroyed items give components that match
   what they're made of. Attunements go into slots on gear: one-handed weapons, shields, head, hands and feet have 1
   slot; two-handed weapons, body and legs have 2. Attunements stay with that kind of item. */
const COMPONENTS = [['metal_frag', 'Metal fragments', '#b8bcc4'], ['timber_splinter', 'Timber splinters', '#b07b3a'], ['hide_scrap', 'Hide scraps', '#a07850'],
  ['arcane_thread', 'Arcane threads', '#9a7af0'], ['gem_dust', 'Gem dust', '#e0d0ff'], ['alch_residue', 'Alchemical residue', '#7ac87a'], ['rare_essence', 'Rare essence', '#ffd84a']];
COMPONENTS.forEach(([id, n, c]) => add(id, n, 'parts', c, 3, 'An Tinkering component, salvaged from destroyed items. Kept in your component pouch (Gear tab), which has no limit.', { stack: true, comp: true }));
// Destroying items gives Tinkering xp by the item's value, capped by your Tinkering level so valuable items can't rocket you up.
const SALVAGE_XP = { perValue: .02, base: 4, perLv: .2 };
// attunement families: [key, name, components, stats per rank i (0..11), description]
const ATTUNE = [
  ['keen', 'Keen', { metal_frag: 1, gem_dust: 1 }, i => ({ acc: 2 + 2 * i, racc: 2 + 2 * i, macc: 2 + 2 * i }), 'accuracy'],
  ['brutal', 'Brutal', { metal_frag: 1, rare_essence: .2 }, i => ({ str: 1 + 2 * i, rstr: 1 + 2 * i, mdmg: Math.floor(i / 3) + 1 }), 'damage'],
  ['warding', 'Warding', { metal_frag: 1, hide_scrap: 1 }, i => ({ def: 3 + 3 * i }), 'defence'],
  ['bulwark', 'Bulwark', { hide_scrap: 1, metal_frag: .5 }, i => ({ dr: 1 + Math.floor(i / 2) }), '% less damage taken'],
  ['leeching', 'Leeching', { hide_scrap: 1, rare_essence: .2 }, i => ({ leech: 2 + i }), '% of damage dealt healed'],
  ['venomous', 'Venomous', { alch_residue: 1, gem_dust: .5 }, i => ({ venom: 3 + i }), '% chance to poison on hit'],
  ['swift', 'Swift', { timber_splinter: 1, arcane_thread: .5 }, i => ({ spd: 1 + Math.floor(i / 2) }), '% skilling speed'],
  ['scholar', 'Scholar', { arcane_thread: 1, gem_dust: .5 }, i => ({ xpb: 1 + Math.floor(i / 3) }), '% xp in every skill']];
const RANKS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
// 0.18: a family must be unlocked by researching its blueprint (Mk I: ranks I-IV, Mk II: V-VIII, Mk III: IX-XII). Rank I is built from
// components; every later rank is an upgrade of the one before, as in Smithing.
ATTUNE.forEach(([key, n, comp, stat, what]) => TIERS.forEach((lv, i) => {
  const id = `att_${key}_${i}`, st = stat(i), q = i ? 15 * i : 10;
  add(id, `${n} attunement ${RANKS[i]}`, 'gizmo', STAR_COL[i], val(i, 4), `Attune it to worn gear: ${Object.entries(st).map(([k, v]) => `+${v} ${k}`).join(', ')}.`, { attune: { key, stats: st, lv } });
  act('invention', { id, group: `${n} (${what})`, name: i ? `Upgrade to ${n} ${RANKS[i]}` : `${n} attunement ${RANKS[i]}`, lv, ticks: 8, xp: xpOf(i, 8, 1.6), att: { key, i },
    in: Object.assign(i ? { [`att_${key}_${i - 1}`]: 1 } : {}, Object.fromEntries(Object.entries(comp).map(([c, m]) => [c, Math.max(1, Math.round(q * m))]))), out: { [id]: 1 }, msg: i ? `You rework it into a ${low(n)} attunement ${RANKS[i]}.` : `You build a ${low(n)} attunement.` });
}));
const BP = { piece: 3000, kill: 1 / 80, boss: 1 / 6, need: n => 3 + Math.floor(n / 2), mk: i => Math.floor(i / 4) + 1, hours: [.5, 2, 6], names: ['Mk I', 'Mk II', 'Mk III'] };
add('blueprint_piece', 'Blueprint fragment', 'sign', '#7ab0e0', 0, 'A torn corner of an old schematic. Found now and then while skilling, and on rare kills. Piece them together at a drafting table (Tinkering).', { stack: true });
[['bp_table', 'Drafting table', 1, { plank_0: 6, linen: 2 }, 'Piece blueprint fragments together into a blueprint.'], ['bp_bench', 'Research bench', 5, { plank_0: 8, glass: 2 }, 'Research a blueprint to unlock its attunement. Takes time.'],
  ['bp_forge', 'Tinker’s forge', 20, { plank_2: 8, iron_bar: 4 }, 'Upgrade attunements to higher ranks.']].forEach(([id, n, lv, inp, d]) =>
  act('invention', { id, group: 'Workstations', name: n, lv, ticks: 20, xp: xpOf(TIERS.findIndex(t => t >= lv), 20, 1.3), in: inp, out: {}, once: true, icon: Object.keys(inp)[0], desc: d, msg: `You build the ${low(n)}.` }));
/* 0.34: Tinkering gives back. Machine parts (cogs, springs, lenses, power cores) go into other skills' late-game builds; devices
   are charged gadgets that boost another skill (one charge per action); auto machines gather on their own while powered. */
const PART_TIERS = [['Basic', 9, 'iron_bar'], ['Fine', 45, 'cobalt_bar'], ['Arcane', 81, 'embersteel_bar']];
const PARTS = [['cog', 'cogs', 'parts', ['#9aa0a8', '#5a7ad0', '#e0663a'], t => ({ metal_frag: 15 + 15 * t, [PART_TIERS[t][2]]: 1 })],
  ['spring', 'springs', 'parts', ['#c0c4ca', '#6a8ae0', '#f07a4a'], t => ({ metal_frag: 10 + 10 * t, [PART_TIERS[t][2]]: 2 })],
  ['lens', 'lenses', 'lens', ['#cfe8ff', '#9ad0ff', '#ffd0a0'], t => ({ gem_dust: 15 + 15 * t, glass: 2 })],
  ['core', 'power cores', 'gizmo', ['#d0e870', '#70e8c0', '#ff9ae0'], t => ({ rare_essence: 3 + 3 * t, arcane_thread: 10 + 10 * t })]];
PARTS.forEach(([k, nm, shape, cols, inp]) => PART_TIERS.forEach(([tn, lv], t) => {
  const id = `mp_${k}_${t}`, i = TIERS.findIndex(x => x >= lv);
  add(id, `${tn} ${nm}`, shape, cols[t], val(i, .6), `Machine parts (Tinkering). Used for devices, auto machines${t ? ', top room furnishings and big ships' : ''}.`, { stack: true });
  act('invention', { id, group: 'Machine parts', name: `${tn} ${nm}`, lv, ticks: 5, xp: xpOf(i, 5, 1.4), in: inp(t), out: { [id]: 2 }, msg: `You machine a pair of ${low(tn)} ${nm}.` });
}));
// devices: [id, name, skill, perk while charged, Tinkering level, parts per batch, colour, what it does]
const DEVICES = [
  ['dev_ore_scanner', 'Ore scanner', 'mining', { extra: { mining: .1 } }, 20, { mp_lens_0: 1, mp_core_0: 1 }, '#7ad0ff', '10% chance of a second ore'],
  ['dev_sap_tap', 'Sap tap', 'woodcutting', { extra: { woodcutting: .1 } }, 20, { mp_spring_0: 1, mp_cog_0: 1 }, '#b07b3a', '10% chance of a second log'],
  ['dev_fish_finder', 'Fish finder', 'fishing', { extra: { fishing: .1 } }, 25, { mp_lens_0: 1, mp_spring_0: 1 }, '#3aa0d0', '10% chance of a second fish'],
  ['dev_snare_trigger', 'Snare trigger', 'hunter', { speed: { hunter: .1 } }, 30, { mp_spring_0: 2 }, '#a07850', '10% faster Trapping'],
  ['dev_heat_reg', 'Heat regulator', 'cooking', { safe: { cooking: .3 } }, 35, { mp_cog_0: 1, mp_lens_0: 1 }, '#e0562a', '30% fewer burns'],
  ['dev_auto_bellows', 'Auto-bellows', 'smithing', { save: { smithing: .08 } }, 45, { mp_cog_1: 1, mp_spring_1: 1 }, '#c0c4ca', '8% chance to keep your bars or ore'],
  ['dev_crop_sprinkler', 'Crop sprinkler', 'farming', { grow: .15 }, 48, { mp_spring_1: 1, mp_cog_1: 1 }, '#5fbf3a', 'crops grow 15% faster (one charge per harvest)'],
  ['dev_loom', 'Loom shuttle', 'crafting', { speed: { crafting: .1 } }, 52, { mp_spring_1: 1, mp_cog_1: 1 }, '#e8e0c8', '10% faster Crafting'],
  ['dev_alembic', 'Alembic coil', 'herblore', { save: { herblore: .06 } }, 58, { mp_core_1: 1, mp_spring_1: 1 }, '#7ac87a', '6% chance to keep your ingredients'],
  ['dev_rune_lathe', 'Rune lathe', 'runecrafting', { extra: { runecrafting: .08 } }, 64, { mp_core_1: 1, mp_lens_1: 1 }, '#9a7af0', '8% chance of extra runes'],
  ['dev_star_lens', 'Star siphon', 'divination', { speed: { divination: .12 } }, 84, { mp_lens_2: 1, mp_core_2: 1 }, '#f2e6a0', '12% faster Starlore'],
  ['dev_deep_drill', 'Deep drill', 'mining', { speed: { mining: .1 } }, 86, { mp_cog_2: 1, mp_core_2: 1 }, '#e0663a', '10% faster Mining']];
const DEVICE_CHARGES = 50;
DEVICES.forEach(([id, n, sk, perk, lv, inp, c, what]) => { const i = TIERS.findIndex(x => x >= lv);
  add(id, n, 'gizmo', c, val(i, .025), `A ${SKILLS[sk].name} device: ${what}. Works while it's in your bank; each one is a single charge, used up per action.`, { stack: true, dev: { skill: sk, perk } });
  act('invention', { id, group: 'Build devices', name: n, lv, ticks: 8, xp: xpOf(i, 8, 1.6), in: inp, out: { [id]: DEVICE_CHARGES }, desc: `${SKILLS[sk].name}: ${what}. Makes ${DEVICE_CHARGES} charges.`, msg: `You assemble a ${low(n)} with ${DEVICE_CHARGES} charges.` }); });
// auto machines: built once, then set to a gathering action. They need power cells (one per hour) and fill their own hopper.
add('power_cell', 'Power cell', 'gizmo', '#ffe14a', 30, 'One hour of power for an auto machine (Tinkering).', { stack: true });
act('invention', { id: 'power_cell', group: 'Machine parts', name: 'Power cells', lv: 25, ticks: 5, xp: xpOf(2, 5, 1.2), in: { coal: 10, arcane_thread: 3 }, out: { power_cell: 4 }, msg: 'You charge four power cells.' });
const MACHINES = [['mach_drill', 'Auto-drill', 'mining', 30], ['mach_feller', 'Auto-feller', 'woodcutting', 30], ['mach_trawler', 'Auto-trawler', 'fishing', 40], ['mach_trapper', 'Auto-trapper', 'hunter', 50]];
const MACH = { mkLv: [36, 72, 99], mkNeed: [0, 60, 85], mkCost: [null, { mp_cog_1: 6, mp_core_1: 3 }, { mp_cog_2: 6, mp_core_2: 3 }],
  battery: [4, 8, 12, 18, 24], hopper: [200, 500, 1000, 2500, 5000], gearing: [1, 1.15, 1.3, 1.45, 1.6],
  upCost: (k, n) => { const t = Math.min(2, Math.floor(n / 2)); return { battery: { ['mp_core_' + t]: 2 + n }, hopper: { ['mp_spring_' + t]: 3 + n, plank_3: 5 }, gearing: { ['mp_cog_' + t]: 3 + 2 * n } }[k]; },
  upNeed: n => [20, 35, 50, 70][n],
  sec: i => (gt(i) + 1) * .6 * 2.5 };   // seconds per item: about 40% of a player at the same node, before gearing
MACHINES.forEach(([id, n, sk, lv]) => act('invention', { id, group: 'Machine shop', name: `Build an ${low(n)}`, lv, ticks: 30, xp: xpOf(TIERS.findIndex(t => t >= lv), 30, 1.6),
  in: { mp_cog_0: 4, mp_spring_0: 4, mp_core_0: 2, iron_bar: 10 }, out: {}, once: true, icon: 'mp_cog_0', mach: sk,
  desc: `Gathers ${SKILLS[sk].name} resources on its own, even while you're away, as long as it has power cells. Set it up on the Auto machines tab.`, msg: `Your ${low(n)} rattles to life. Set its job on the Auto machines tab.` }));
{ const ia = SKILLS.invention.actions, ws = ia.filter(a => a.group === 'Workstations'); SKILLS.invention.actions = [...ws, ...ia.filter(a => a.group !== 'Workstations')]; }

// what each kind of item breaks down into (set after all items exist, see end of file)
const ATTUNE_SLOTS = it => !it.slot ? 0 : it.slot === 'weapon' ? (it.twoHand ? 2 : 1) : ({ body: 2, legs: 2, shield: 1, head: 1, hands: 1, feet: 1 }[it.slot] || 0);

/* ---------- ANTIQUITY (archaeology): regions of dig areas; find every area's artefact to complete a region's collection ----------
   Each area has one artefact (found once). A complete region grants a permanent passive (perk keys as Building rooms,
   plus rare / speedAll). Higher regions: lower find chance, bigger passive. */
add('relic_shard', 'Relic shard', 'relic', '#c0a080', 2, 'Fragments of the past. Destroy them for Tinkering components.', { stack: true });
const REGIONS = [
  ['Hearthvale', ['Old farmstead', 'Mill ruins', 'Shepherd’s cairn', 'Hedge maze'], { xp: { farming: .05, cooking: .05 } }, '+5% Cultivation and Cooking xp'],
  ['The Old Roads', ['Waystation', 'Toll bridge', 'Milestone hill', 'Coach wreck'], { speed: { thieving: .05, agility: .05 } }, '+5% Thievery and Athletics speed'],
  ['Barrowmoor', ['Barrow field', 'Standing stones', 'Bone pit', 'Mourners’ rest'], { xp: { prayer: .08 } }, '+8% Prayer xp'],
  ['Sunken Bazaar', ['Spice row', 'Coin vault', 'Silk hall', 'Fountain court'], { rare: .1 }, '+10% rare finds while skilling'],
  ['Dwarfholm', ['Great forge', 'Ore cart line', 'Rune hall', 'Ancestor vault'], { speed: { smithing: .06, mining: .06 } }, '+6% Smithing and Mining speed'],
  ['Thornwild', ['Trapping’s lodge', 'Briar camp', 'Elder stump', 'Trapper’s hollow'], { speed: { woodcutting: .06, hunter: .06 } }, '+6% Woodcutting and Trapping speed'],
  ['Templefall', ['Collapsed nave', 'Bell tower', 'Reliquary', 'High altar'], { dmg: .04 }, '+4% damage in all combat'],
  ['Drowned Coast', ['Tidal caves', 'Old lighthouse', 'Sunken pier', 'Wreckers’ cove'], { speed: { fishing: .08, sailing: .08 } }, '+8% Fishing and Seafaring speed'],
  ['Crystal Reach', ['Geode hall', 'Prism stair', 'Singing cavern', 'Shard garden'], { xp: { runecrafting: .1, divination: .1 } }, '+10% Runebinding and Starlore xp'],
  ['Emberdeep', ['Slag fields', 'Magma vents', 'Foundry gate', 'Ashen throne'], { def: .05 }, '+5% defence'],
  ['Starfall Basin', ['Impact rim', 'Glass plains', 'Meteor core', 'Observatory ruin'], { xpAll: .03 }, '+3% xp in every skill'],
  ['The First City', ['Outer walls', 'Grand library', 'Palace steps', 'Crown vault'], { xpAll: .05, dmg: .05, speedAll: .05 }, '+5% xp, +5% speed in every skill and +5% damage']];
const ARTEFACT_NAMES = ['figurine', 'bell', 'mask', 'scales', 'idol', 'horn', 'censer', 'lantern', 'prism', 'crown', 'compass', 'seal', 'tablet', 'chalice', 'mirror', 'amulet'];
const AREAS = [];
REGIONS.forEach(([rn, areas, perk, desc], r) => areas.forEach((an, j) => {
  const id = `dig_${r}_${j}`, lv = Math.min(99, TIERS[r] + j * 2), chance = 1 / Math.round(400 * (1 + .3 * r));
  const art = `${an} ${ARTEFACT_NAMES[(r * 4 + j) % ARTEFACT_NAMES.length]}`;
  AREAS.push({ id, region: r, name: an, art: art[0].toUpperCase() + art.slice(1), chance });
  act('archaeology', { id, group: rn, name: an, lv, ticks: gt(r) + 1, xp: xpOf(r, gt(r) + 1, 1.1), out: { relic_shard: [1, 2 + Math.floor(r / 3)] }, ...GATHER_FAIL, artefact: id, msg: 'You sift through the soil.' });
}));
const COLLECTIONS = REGIONS.map(([name, , perk, desc], r) => ({ id: 'region' + r, name, perk, desc, areas: AREAS.filter(a => a.region === r).map(a => a.id) }));

/* ---------- SEAFARING (sailing): build ships, pack rations, sail voyages ---------- */
add('rations', "Ship's rations", 'rations', '#c8a070', 8, 'Packed food for a voyage.', { stack: true });
act('cooking', { id: 'rations', group: 'Provisions', name: "Pack ship's rations", lv: 9, ticks: 3, xp: xpOf(1, 3, 1), in: { silverfry: 1, turnip: 2 }, out: { rations: 2 }, msg: 'You pack two rations.' });
// Better rations: each is worth more "plain rations" on a voyage, so one pack feeds a harder day at sea. [id, name, worth, fish/veg tier, colour]
const RATIONS = [['rations', "Ship's rations", 1], ['rations_2', 'Salted provisions', 2, 3, '#d8b890'], ['rations_3', 'Hearty provisions', 3, 6, '#e0a060'], ['rations_4', "Captain's table", 4, 9, '#f0d070']];
RATIONS.slice(1).forEach(([id, n, pts, k, c]) => {
  add(id, n, 'rations', c, 8 * pts + 4 * k, `Better food for a voyage: each counts as ${pts} ship's rations.`, { stack: true });
  act('cooking', { id, group: 'Provisions', name: `Pack ${low(n)}`, lv: TIERS[k + 1], ticks: 3, xp: xpOf(k + 1, 3, 1), in: { [FISH[k][0]]: 1, [VEG[k][0]]: 2 }, out: { [id]: 2 }, msg: `You pack two lots of ${low(n)}.` });
});
ITEMS.rations.ex = "Packed food for a voyage. Better provisions count as several of these.";
SKILLS.cooking.actions.forEach(a => { if (!a.group) a.group = 'Cooking'; });
const SHIPS = [['raft', 'Raft', 0, { plank_0: 20, linen: 10 }], ['sloop', 'Sloop', 3, { plank_3: 40, linen: 30, iron_bar: 20 }],
  ['brig', 'Brigantine', 6, { plank_6: 60, linen: 60, verdite_bar: 30 }], ['galleon', 'Galleon', 9, { plank_9: 80, linen: 100, embersteel_bar: 40 }]];
SHIPS.forEach(([id, n, i, inp]) => act('sailing', { id, group: 'Shipyard', name: `Build a ${low(n)}`, lv: TIERS[i], ticks: 50, xp: xpOf(i, 50, 1.5), in: i >= 6 ? Object.assign({}, inp, { [i >= 9 ? 'mp_spring_2' : 'mp_spring_1']: 6 }) : inp, out: {}, once: true, icon: 'plank_' + i,
  desc: `Unlocks voyages up to level ${TIERS[Math.min(11, i + 2)]}`, msg: `Your ${low(n)} is ready to sail!` }));
add('coral', 'Coral', 'coral', '#ff7a6a', 25, 'Bright coral from the reefs.', { stack: true });
add('pearl', 'Pearl', 'pearl', '#f4f0ff', 120, 'A lustrous sea pearl.', { stack: true });
add('mariner_ring', "Mariner's ring", 'ring', '#3a8fe0', val(6, 12), 'Salt-worn and lucky.');
wear('mariner_ring', 'ring', { acc: 8, str: 8, racc: 8, macc: 8, def: 8, spd: 4 }, { sailing: 54 });
add('kraken_necklace', 'Kraken-tooth necklace', 'amulet', '#2a4a6a', val(10, 12), 'Each tooth as long as a finger.');
wear('kraken_necklace', 'neck', { acc: 18, str: 16, racc: 16, rstr: 10, macc: 16, mdmg: 6, def: 14 }, { sailing: 90 });
add('sea_chest', 'Sea chest', 'chest', '#8a5a2a', 200, 'Barnacled and locked. Needs a sea chest key from Thievery.', { key: 'chest_key', loot: [['coins', 40, [200, 1200]], ['pearl', 20, [1, 3]], ['coral', 20, [3, 8]], ['rough_amethyst', 8, 1], ['rough_starstone', 3, 1], ['mariner_ring', 1.2, 1], ['kraken_necklace', .4, 1]] });
const ISLANDS = ['Gull rock', 'Saltmarsh isle', "Smugglers' cove", 'Coral shelf', 'Misty atoll', 'Pearl lagoon', 'Leviathan reach', 'Sunken spires', 'Storm isles', 'Ember archipelago', 'Starlit sea', "World's edge"];
ISLANDS.forEach((n, i) => {
  const ship = SHIPS[Math.min(3, Math.floor(i / 3))][0];
  act('sailing', { id: 'voyage' + i, group: 'Voyages', name: `Voyage: ${n}`, lv: TIERS[i], ticks: 60, xp: xpOf(i, 60, 1.3), needBuilt: ship, icon: 'rations', place: n,
    desc: `Rations per haul: ${1 + Math.floor(i / 3)}. Tap to choose, then Set sail.`,
    rat: 1 + Math.floor(i / 3), out: { coins: [20 * (i + 1) ** 2, 45 * (i + 1) ** 2] },
    rare: [['coral', .5, 2 + i], ['pearl', .08 + .02 * i, 1], ...(i >= 5 ? [['brine_crystal', .1 + .02 * i, [1, 2]]] : []), ['sea_chest', .05 + .01 * i, 1, 'You haul a sea chest aboard!'], [VEG[i][0] + '_seed', .3, 4], [HERBS[i][0] + '_seed', .2, 2]],
    msg: `You return from ${n}.`, tier: i });
});

/* ---------- SEAFARING: crews, sea battles, islands ----------
   Tavern shows 3 crews, refreshed every SEA.offerHours. Crews: fight / sail / scout stats (1-25), one pro, one con,
   and pay either a wage (gold per real hour, while hired) or a share of voyage gold and sea chests.
   Every SEA.crewGrow voyages a kept crew gains a level: +1 to a stat.
   Encounters: chance per voyage; the crew flees if the odds are poor, otherwise fights. A lost fight costs hull.
   A hull at 0 doesn't sink the ship: you limp home and it needs planks before it sails again (SEA.repair). Islands are discovered on voyages; own up to SEA.maxIslands for passive loot. */
const SEA = { offerHours: 2, crewGrow: 3, maxIslands: 3, keepFound: 5,
  hull: { raft: 10, sloop: 35, brig: 70, galleon: 120 },
  // bigger ships hold more hauls, take more storm damage and carry more crews, but sail slower (speed multiplies progress)
  ships: { raft: { hold: 4, hp: 40, speed: 1, crew: 1 }, sloop: { hold: 8, hp: 80, speed: .87, crew: 2 }, brig: { hold: 14, hp: 140, speed: .76, crew: 3 }, galleon: { hold: 24, hp: 220, speed: .66, crew: 4 } },
  travel: 40, leg: 60,                                   // (voyages use leg = 60 as their ticks) ticks to reach the grounds (and to get home), ticks per haul (at speed 1)
  storm: (i, L) => Math.max(.05, .22 - (L - TIERS[i]) * .002), stormDmg: i => 8 + 3 * i, homeAt: .25, // storm chance per haul; hull damage; turn home below this hull share
  fleet: L => L >= 81 ? 3 : L >= 45 ? 2 : 1,           // ships you may own at Seafaring level L
  xp: { haul: 1.3, storm: .6, fight: 1.5, flee: .5, island: 2.5 },          // share of a haul's xp for each event
  enemyPower: i => 10 + 10 * i };
const SEA_ENEMIES = ['Gull-raider skiff', 'Smuggler cutter', 'Reef shark pack', 'Corsair sloop', 'Giant crab', 'Pirate brigantine', 'Sea serpent', 'Ghost ship', 'Storm drake', 'Kraken', 'Leviathan', 'The Drowned Armada'];
const CREW_TRAITS = {
  lucky: { name: 'Lucky', good: true, desc: '+25% treasure finds' },
  veteran: { name: 'Battle-hardened', good: true, desc: '+30% fighting power' },
  swift: { name: 'Swift sailors', good: true, desc: 'Voyages 15% faster' },
  keen: { name: 'Keen-eyed', good: true, desc: '+50% island discovery' },
  frugal: { name: 'Frugal', good: true, desc: 'Use one fewer ration' },
  drunk: { name: 'Rowdy drinkers', good: false, desc: '15% chance to drink an extra ration' },
  greedy: { name: 'Greedy', good: false, desc: 'Takes an extra 10% of all gold' },
  skittish: { name: 'Skittish', good: false, desc: '-30% fighting power' },
  clumsy: { name: 'Clumsy', good: false, desc: 'Storms are twice as likely' },
  fickle: { name: 'Fickle', good: false, desc: '10% chance to quit after a voyage' } };
const CREW_NAMES = [['Salt', 'Iron', 'Grim', 'Merry', 'Black', 'Gull', 'Storm', 'Tide', 'Rusty', 'Silver', 'Barnacle', 'Red'], ['Dogs', 'Hands', 'Raiders', 'Lads', 'Wolves', 'Rats', 'Mariners', 'Sharks', 'Gulls', 'Corsairs', 'Oars', 'Lanterns']];
const ISLAND_NAMES = [['Gull', 'Mist', 'Coral', 'Thorn', 'Amber', 'Wreck', 'Moon', 'Ember', 'Whale', 'Kelp', 'Lantern', 'Sorrow'], ['rock', 'cay', 'isle', 'atoll', 'reach', 'haven', 'spire', 'key', 'holm', 'shoal']];
// Island kinds: what they produce per hour at island tier i
const ISLAND_KINDS = [
  { kind: 'Timber', make: i => [[logId(i), 18 + 4 * i]] },
  { kind: 'Ore', make: i => [[oreId(ORES.filter(o => o[2] <= i && o[0] !== 'coal').pop()[0]), 14 + 3 * i], ['coal', 6 + i]] },
  { kind: 'Fishing', make: i => [['raw_' + FISH[i][0], 14 + 3 * i]] },
  { kind: 'Reef', make: i => [['coral', 6 + i], ['pearl', .5 + .15 * i]] },
  { kind: 'Herb', make: i => [['grimy_' + HERBS[i][0], 6 + i], [HERBS[i][0] + '_seed', 1 + .2 * i]] },
  { kind: 'Treasure', make: i => [['coins', Math.round(250 * (i + 1) ** 1.5)]] }];
/* ---------- SEAFARING: orders, fittings, the fleet, outposts and legends ----------
   Orders are set once in port and decide what each day at the grounds is spent on. Each leans on one crew stat.
   Fittings belong to the ship. Fleet ships sail by themselves (see fleetTick): slower, no xp, no risk.
   Outposts raise a claimed island's output. Legends are rare, strong encounters with a unique each. */
SEA.orders = {
  haul: { name: 'Haul', stat: 'sail', desc: 'Work the grounds for gold and goods. Steady, and seamanship keeps you fast and dry.' },
  dive: { name: 'Dive', stat: 'scout', time: 1.5, gold: .75, chest: 4, pearl: 4, coral: 2, island: 2, perScout: .04, desc: 'Dive on wrecks: each day takes half as long again, with less gold but four times the sea chests and pearls and twice the islands. Scouting finds more.' },
  raid: { name: 'Raid', stat: 'fight', sight: .5, perFight: .02, sightMax: .95, min: .7, plunder: 1.15, chest: .3, lossDmg: 2.5, desc: 'Hunt other ships. You only attack prey you should beat; a lost fight costs hull, not the ship, unless the hull gives out. Fighting crews sight more prey and win more.' } };
SEA.fit = {
  plate: { name: 'Hull plating', mat: 'bar', n: 12, hp: .2, text: '+20% hull' },
  sails: { name: 'Sails', mat: 'linen', n: 20, speed: .06, text: '+6% speed' },
  hold: { name: 'Hold', mat: 'plank', n: 15, hold: .15, text: '+15% hold' },
  ballista: { name: 'Ballista', mat: 'bar', n: 8, mat2: 'plank', n2: 10, power: si => 8 + 6 * si, text: 'battle power' } };
SEA.fitMax = 3; SEA.fitGold = [400, 3000, 15000, 60000];           // gold for tier 1 by ship; tiers cost ×1, ×4, ×9
SEA.fitMats = { raft: { bar: 'bronze_bar', plank: 'plank_0' }, sloop: { bar: 'iron_bar', plank: 'plank_3' }, brig: { bar: 'verdite_bar', plank: 'plank_6' }, galleon: { bar: 'embersteel_bar', plank: 'plank_9' } };
SEA.fleetRate = .3;                                                  // share of a full hold a ship sailing by itself brings home
SEA.outpost = { names: ['Landing', 'Jetty', 'Outpost', 'Colony'], mult: .5, gold: (t, lv) => Math.round(1500 * (t + 1) ** 1.5 * lv * lv / 100) * 100, planks: lv => 20 * lv, bars: lv => 10 * lv };
SEA.legendChance = .004; SEA.legendRaid = 2; SEA.legendDrop = .2; SEA.legendPower = 2.2; SEA.legendFlee = .5; SEA.legendDmg = .4;   // chance per day at sea (doubled when raiding); below legendFlee odds the crew steers clear; a lost fight costs legendDmg of the hull but never the ship
const SEA_LEGENDS = [
  { id: 'serpent', name: 'the Mother of Serpents', tier: 5, drop: 'serpent_buckler' },
  { id: 'lantern', name: 'the Lantern Fleet', tier: 7, drop: 'ghostlight_cowl' },
  { id: 'kraken', name: 'the Elder Kraken', tier: 9, drop: 'kraken_grips' },
  { id: 'admiral', name: 'the Drowned Admiral', tier: 11, drop: 'admirals_mantle' }];
add('serpent_buckler', 'Serpent-scale buckler', 'shield', '#3a8a6a', val(5, 12), 'Cut from the Mother of Serpents.'); wear('serpent_buckler', 'shield', { def: 24, rdef: 28, mdef: 20 }, { sailing: 45 });
add('ghostlight_cowl', 'Ghostlight cowl', 'hood', '#9ad0e0', val(7, 12), 'It still glows faintly, like the lanterns of the fleet it came from.'); wear('ghostlight_cowl', 'head', { def: 8, mdef: 12, macc: 12, mdmg: 4 }, { sailing: 63 });
add('kraken_grips', 'Kraken-hide grips', 'gloves', '#2a4a6a', val(9, 12), 'They never quite dry out.'); wear('kraken_grips', 'hands', { def: 12, acc: 10, str: 14, leech: 2 }, { sailing: 81 });
add('admirals_mantle', "Drowned admiral's mantle", 'cape', '#1a3a4a', val(11, 12), 'Heavy with salt and old command.'); wear('admirals_mantle', 'cape', { def: 18, acc: 12, racc: 12, macc: 12, dr: 3, spd: 3 }, { sailing: 99 });
// Repairs. A hull at 0: limp home, then restore the ship with planks (a little Building xp). Repair kits are built with Building
// and used by the crew at sea whenever the hull drops below SEA.kitAt of its full strength.
SEA.repair = { planks: { raft: 5, sloop: 10, brig: 15, galleon: 20 }, xp: sh => xpOf([0, 3, 6, 9][['raft', 'sloop', 'brig', 'galleon'].indexOf(sh)], 20, 1) };
SEA.kitAt = .5; SEA.lossDmg = 2.5;      // lossDmg: a lost ambush costs this many storms' worth of hull
const SHIP_KITS = [['ship_kit_0', 'Patching kit', 0, 20, 'bronze_bar', '#a8794a'], ['ship_kit_1', 'Caulking kit', 3, 45, 'iron_bar', '#8a8f96'], ['ship_kit_2', "Shipwright's kit", 6, 80, 'verdite_bar', '#3f8f6a'], ['ship_kit_3', "Master shipwright's kit", 9, 130, 'embersteel_bar', '#d06030']];
SHIP_KITS.forEach(([id, n, i, heal, bar, c]) => {
  add(id, n, 'toolbox', c, val(i, 3), `Planks, pitch and nails. Your crew uses it at sea to mend ${heal} hull when the ship is below half strength.`, { stack: true, hull: heal });
  act('construction', { id, group: 'Shipwright', name: n, lv: TIERS[i], ticks: 6, xp: xpOf(i, 6, 1.45), in: { ['plank_' + i]: 4, [bar]: 1, linen: 2 }, out: { [id]: 1 }, msg: `You pack ${/^[aeiou]/i.test(n) ? 'an' : 'a'} ${low(n)}.` });
});
// any ship you have the level for can be built without owning the one before it
SKILLS.sailing.actions.forEach(a => { if (a.group === 'Shipyard') { const x = SEA.ships[a.id]; a.desc += `. Hold ${x.hold} hauls, hull ${x.hp}, speed ${Math.round(x.speed * 100)}%, ${x.crew} crew${x.crew > 1 ? 's' : ''}, battle power ${SEA.hull[a.id]}`; } });

/* ---------- charms drop from monsters (bosses always drop two) ---------- */
// charm drops: a mix by monster level
MONSTERS.forEach(m => {
  if (m.bounty) { m.drops.push(['elder_charm', .05, 1], ['storm_charm', .1, 1]); return; }
  m.drops.push(['gold_charm', m.tier <= 5 ? .25 : .1, 1], ['wild_charm', .08, 1], ['spirit_charm', .06, 1]);
  if (m.tier >= 2) m.drops.push(['fang_charm', .06, 1]);
  if (m.tier >= 6) m.drops.push(['storm_charm', .03, 1]);
});
BOSSES.forEach(b => b.always.push([charmOf(b.tier), 2], ['elder_charm', 1]));

/* ======================= ATTRIBUTES, WEAKNESSES, DAMAGE OVER TIME =======================
   Your damage type: swords slash, mauls crush, bows pierce, spells use their rune's element.
   Weak: +35% damage and +15% accuracy. Resisted: -40% damage. Both cancel out. */
const DMG_NAMES = { slash: 'Slash', crush: 'Crush', pierce: 'Pierce', ...Object.fromEntries(RUNES.map(([k, n]) => [k, n])) };
/* Damage over time (modelled on RuneScape):
   - Each effect has a base damage per hit (set by whoever applied it), hits every `every` ticks, `hits` times.
   - Stacking: applying the same effect again adds a stack (up to DOT.maxStack), refreshes its duration and keeps the higher base.
     Each stack past the first adds DOT.perStack of the base to every hit (Poison 3 hits 1.6x as hard as Poison 1).
   - Every hit rolls DOT.roll (65-130% of its damage, like RS3 poison). For effects that `fade` (poison, decay), each hit since the
     last refresh narrows that roll: the low end drops 1.5 points and the high end 3 points (65-130%, 63.5-127%, 62-124%...).
     Bleed, burn and frostbite hit at a steady strength until they run out.
   - A target can suffer several different effects at once. Cure potions clear every stack of every effect. */
const DOT = { maxStack: 5, perStack: .3, roll: [.65, 1.3], fadeLo: .015, fadeHi: .03 };
const DOTS = {
  poison: { name: 'Poison', verb: 'poisoned', every: 3, hits: 6, color: '#3fae4a', fade: true },
  burn: { name: 'Burn', verb: 'burning', every: 2, hits: 4, color: '#ff7a1a' },
  bleed: { name: 'Bleed', verb: 'bleeding', every: 2, hits: 5, color: '#b01818' },
  decay: { name: 'Decay', verb: 'decaying', every: 3, hits: 5, color: '#9a4ad0', fade: true },
  frostbite: { name: 'Frostbite', verb: 'frostbitten', every: 3, hits: 4, color: '#7ad0f0' }
};
const ATTRS = {
  beast: { name: 'Beast', weak: ['pierce', 'flame'] },
  armoured: { name: 'Armoured', weak: ['crush', 'storm'], resist: ['slash', 'pierce'], immune: ['bleed'] },
  undead: { name: 'Undead', weak: ['light', 'crush', 'flame'], resist: ['shadow', 'void'], immune: ['poison', 'bleed'] },
  spectral: { name: 'Spectral', weak: ['light', 'void', 'star'], resist: ['slash', 'crush', 'pierce'], immune: ['poison', 'bleed'] },
  giant: { name: 'Giant', weak: ['pierce', 'frost'] },
  draconic: { name: 'Draconic', weak: ['frost', 'star'], resist: ['flame', 'wind'] },
  aquatic: { name: 'Aquatic', weak: ['storm', 'life'], resist: ['tide', 'frost'] },
  fiery: { name: 'Fiery', weak: ['tide', 'frost'], resist: ['flame'], immune: ['burn'], dot: 'burn' },
  icy: { name: 'Icy', weak: ['flame', 'stone'], resist: ['frost', 'tide'], immune: ['frostbite'], dot: 'frostbite' },
  venomous: { name: 'Venomous', immune: ['poison'], dot: 'poison' },
  savage: { name: 'Savage', dot: 'bleed' },
  regenerating: { name: 'Regenerating', regen: .01 },   // heals 1% max hp every 5 ticks
  swift: { name: 'Swift', swift: 1 }                    // attacks one tick faster
};
// Damage-over-time the player can inflict
const PLAYER_DOTS = { flame: ['burn', .3], void: ['decay', .3], frost: ['frostbite', .25], slash: ['bleed', .12] };
const MONSTER_ATTRS = {
  rat: ['beast'], beetle: ['beast', 'armoured'], goblin: [], hound: ['beast', 'savage'], bandit: ['savage'], shambler: ['undead', 'venomous'],
  skeleton: ['undead', 'armoured'], boar: ['beast', 'savage'], brute: ['armoured'], lurker: ['beast', 'aquatic', 'venomous'], ogre: ['giant'], grave_knight: ['undead', 'armoured'],
  troll: ['giant', 'regenerating'], stalker: ['beast', 'swift', 'savage'], wraith: ['spectral'], barrow_lord: ['undead', 'regenerating'], ember_giant: ['giant', 'fiery'],
  ash_drake: ['draconic', 'fiery'], shadow_knight: ['armoured', 'swift'], rime_colossus: ['giant', 'icy'], elder_wyrm: ['draconic', 'swift'], lich: ['undead', 'regenerating'],
  ancient_dragon: ['draconic', 'fiery'], hollow_king: ['undead', 'regenerating'],
  cave_crawler: ['beast', 'venomous', 'regenerating'], banshee: ['spectral'], cockatrice: ['beast', 'swift'], gargoyle: ['giant', 'armoured'], abyssal_horror: ['spectral', 'swift', 'savage'], soul_devourer: ['draconic', 'undead', 'regenerating'],
  bog_leech: ['beast', 'aquatic', 'venomous', 'regenerating'], gloom_bat: ['beast', 'swift'], mirror_wraith: ['spectral'], rot_hulk: ['giant', 'venomous', 'regenerating'],
  void_stalker: ['spectral', 'swift', 'savage'], hollow_tyrant: ['draconic', 'armoured', 'fiery'],
  boss0: ['beast', 'venomous'], boss1: ['savage', 'swift'], boss2: ['undead', 'aquatic'], boss3: ['giant', 'fiery', 'armoured'], boss4: ['spectral', 'aquatic'],
  boss5: ['savage', 'armoured'], boss6: ['undead', 'fiery'], boss7: ['spectral', 'aquatic', 'regenerating'], boss8: ['armoured', 'giant'], boss9: ['draconic', 'fiery', 'regenerating'],
  boss10: ['spectral', 'swift'], boss11: ['draconic', 'venomous', 'regenerating', 'armoured']
};
[...MONSTERS, ...BOSSES].forEach(m => {
  const at = (MONSTER_ATTRS[m.id] || []).map(k => ATTRS[k]), all = k => [...new Set(at.flatMap(x => x[k] || []))];
  const w = all('weak'), r = all('resist');
  Object.assign(m, { attrs: MONSTER_ATTRS[m.id] || [], weak: w.filter(x => !r.includes(x)), resist: r.filter(x => !w.includes(x)), immune: all('immune'),
    dots: at.map(x => x.dot).filter(Boolean), regen: Math.max(0, ...at.map(x => x.regen || 0)), speed: Math.max(2, m.speed - (at.some(x => x.swift) ? 1 : 0)) });
});
ITEMS.hulkbreaker_maul.dtype = 'crush';

/* ---------- salvage components for every destroyable item ---------- */
for (const id in ITEMS) {
  const it = ITEMS[id];
  if (it.stack || it.attune || id === 'coins') continue;
  let comp = null;
  if (/^(bounty|delver|deepstone|hollow_greaves|mariner|kraken|leechtooth|gloomwing|shardglass|hulkbreaker|voidstep|tyrant)/.test(id) || ['leechtooth_charm', 'gloomwing_cape', 'shardglass_wand', 'hulkbreaker_maul', 'voidstep_boots', 'tyrant_signet', 'delver_band', 'deepstone_amulet', 'hollow_greaves', 'mariner_ring', 'kraken_necklace', 'serpent_buckler', 'ghostlight_cowl', 'kraken_grips', 'admirals_mantle'].includes(id) || Object.values(BOSS_UNIQUE).includes(id)) comp = 'rare_essence';
  else if (it.shape === 'potion' && id.startsWith('potion_')) comp = 'alch_residue';
  else if (['ring', 'amulet', 'crown', 'lens', 'gem', 'ugem'].includes(it.shape)) comp = 'gem_dust';
  else if (['robe', 'skirt', 'orb'].includes(it.shape) || /^(staff|wand|orb)_/.test(id)) comp = 'arcane_thread';
  else if (['body', 'chaps', 'gloves', 'hood', 'cape'].includes(it.shape)) comp = 'hide_scrap';
  else if (['bow', 'longbow', 'stave', 'rod', 'trap', 'furniture', 'plank'].includes(it.shape)) comp = 'timber_splinter';
  else if (['sword', 'dagger', 'scimitar', 'mace', 'warhammer', 'spear', 'helm', 'platebody', 'platelegs', 'shield', 'boots', 'hatchet', 'pickaxe', 'trowel', 'maul', 'bar'].includes(it.shape)) comp = 'metal_frag';
  if (comp) it.salv = comp;
}
ITEMS.relic_shard.salv = 'gem_dust'; ITEMS.relic_shard.stackSalv = true;

// monster factions (for gods): from their attributes
[...MONSTERS, ...BOSSES].forEach(m => {
  const a = m.attrs || [];
  m.faction = a.includes('undead') || a.includes('spectral') ? 'death' : a.includes('draconic') || a.includes('fiery') || a.includes('icy') ? 'flame' : a.includes('beast') || a.includes('aquatic') ? 'wild' : 'war';
});

// Durability gathering (mining, woodcutting, fishing, hunter, divination, archaeology) never misses:
// node durability already sets the pace.
for (const k in GATHER) SKILLS[k].actions.forEach(a => { if (!a.in) for (const f of ['fail', 'failDrop', 'failMin', 'failMsg', 'failOut', 'failKeep']) delete a[f]; });

/* ======================= SKILL UPGRADES ======================= */
// Per-skill upgrades bought with gold and materials. Each has tiers; tier 0 means not built.
// box: gathered items go into the skill's own storage box (no bank slots, no bank stack limit) until it is full.
// furnace: holds heat longer (slower cooling per strike), reheats faster, and stores more ores, bars and logs.
const UPGRADES = {};
const BOX_TIERS = [
  ['Crate', 5, 1000, 1000, 0, 0], ['Sturdy crate', 20, 3000, 6000, 2, 1], ['Banded chest', 35, 8000, 25000, 4, 2],
  ['Strongbox', 50, 20000, 90000, 6, 4], ['Great chest', 65, 50000, 300000, 8, 6], ['Vault', 80, 120000, 1000000, 10, 9]];
for (const k in GATHER) UPGRADES[k] = [{
  id: 'box_' + k, kind: 'box', name: 'Storage box',
  desc: `Everything you gather with ${SKILLS[k].name} goes into this box first, so it doesn't use bank slots or hit bank stack limits. When it's full, items go to the bank as normal. You and your worker each choose this box or your bank; your worker pauses when the one it uses is full.`,
  tiers: BOX_TIERS.map(([name, lv, cap, gold, w, b], t) => ({ name, lv, cap, mats: { coins: gold, ['plank_' + w]: 20 + 10 * t, [BARS[b][0] + '_bar']: 10 + 5 * t } })) }];
const FURNACE_STORE = [500, 1500, 4000, 10000, 25000, 60000]; // ores, bars and logs it holds, by tier (0 = clay furnace)
const FURNACE_TIERS = [
  ['Brick furnace', 10, .85, 5, 2000, 1], ['Stone forge', 25, .72, 4, 10000, 2], ['Iron forge', 40, .6, 4, 40000, 4],
  ['Blast furnace', 55, .5, 3, 150000, 6], ['Dragonfire forge', 70, .4, 2, 500000, 9]];
UPGRADES.smithing = [{
  id: 'furnace', kind: 'furnace', name: 'Furnace', base: 'Clay furnace',
  desc: 'Smelted bars go into the furnace, and you can store ores and charcoal there too. Each reheat burns one charcoal. A better furnace cools more slowly, reheats faster and stores more.',
  tiers: FURNACE_TIERS.map(([name, lv, drain, reheat, gold, b], t) => ({ name, lv, drain, reheat, cap: FURNACE_STORE[t + 1], mats: { coins: gold, [BARS[b][0] + '_bar']: 20 + 10 * t, coal: 50 * (t + 1), stone_brick: 0 } })) }];
UPGRADES.smithing[0].tiers.forEach(t => delete t.mats.stone_brick);

// Endurance (Athletics): a bigger stamina pool and a shorter rest when it runs out, in fights (gathering doesn't use stamina).
UPGRADES.agility = [{
  id: 'stamina', kind: 'stamina', name: 'Endurance', base: 'Untrained',
  desc: 'More stamina for fighting and faster travel, and a quicker breather when it runs out.',
  tiers: [['Trained lungs', 10, 20, 9, 2000, 1], ['Steady stride', 30, 45, 8, 15000, 3], ['Iron will', 50, 80, 7, 75000, 5],
    ['Second wind', 70, 125, 6, 300000, 7], ['Tireless', 90, 180, 5, 1200000, 9]]
    .map(([name, lv, stam, rest, gold, f]) => ({ name, lv, stam, rest, mats: { coins: gold, [FISH[f][0]]: 50 + 25 * Math.floor(f / 2), linen: 20 + 10 * Math.floor(f / 2) } })) }];
// Hourglass (Starlore): more hours of offline progress.
UPGRADES.divination = [{
  id: 'hourglass', kind: 'offline', name: 'Hourglass of stilled time', base: 'No hourglass',
  desc: 'Captured starlight slows time while you are away: more hours of offline progress.',
  tiers: [['Cracked hourglass', 20, 2, 10000, 2], ['Glass hourglass', 40, 4, 60000, 4], ['Silver hourglass', 60, 6, 250000, 6],
    ['Starlit hourglass', 75, 9, 800000, 8], ['Eternal hourglass', 90, 12, 2500000, 10]]
    .map(([name, lv, hours, gold, s]) => ({ name, lv, hours, mats: { coins: gold, ['starlight_' + s]: 100 + 50 * Math.floor(s / 2), glass: 20 + 10 * Math.floor(s / 2) } })) }];

/* ======================= BANK ======================= */
// Everything goes straight to the bank. Each different item takes a slot (gold doesn't).
// More slots cost gold, and each purchase costs more than the last.
const BANK = { base: 120, step: 10, cost: n => { const v = 2000 * Math.pow(1.32, n); const m = Math.pow(10, Math.floor(Math.log10(v)) - 1); return Math.round(v / m) * m; } };
// Stack limits: gold is unlimited; runes and ammo stack very high; gear and tools stack low; everything else is a mid-size stack.
const STACK = { gear: 1000, bulk: 250000, base: 50000 };
const BULK_RX = /(_rune|_arrow|_arrowheads|arrow_shaft|headless_arrow|runestone|feather)$/;
const stackCap = id => id === 'coins' ? Infinity : (ITEMS[id].slot && ITEMS[id].slot !== 'ammo') || ITEMS[id].tool ? STACK.gear : BULK_RX.test(id.split('~')[0]) || ITEMS[id].slot === 'ammo' ? STACK.bulk : STACK.base;

/* ======================= COMBAT ABILITIES =======================
   Unlocked by combat skill levels (not Slayer). Up to 7 on the action bar. Passive ones work automatically while on the
   bar; active ones are used by tapping them in a fight (they cost stamina and have a cooldown, in ticks).
   style: needs that kind of weapon (null = any). fx keys for actives: mult (damage ×), aoe, dot, stun (ticks), heal (share of max hp),
   lifesteal (share of damage), tb: temporary buff {keys} for dur ticks. Passive keys go through the normal bonus system. */
const ABILITY_BAR = 7;
/* Each weapon style has its own resource that its abilities build and spend:
   melee  Fury (0-100): +6 for each hit you land, +4 each time you are hit; +1% melee damage per 10 Fury. Decimate spends it.
   ranged Marks (0-5, on each enemy): shots have a chance to Mark; each Mark is +3% ranged damage on that enemy. Deadshot spends them.
   magic  Charge (0-5): +1 for each spell that lands; +2% magic damage per Charge. Unleash spends it. Abilities marked elem take on
          the element of the spell you are casting (ELEM_FX); a burst spell (two elements) carries both effects.
   Auto-fire (AUTO_AB): abilities on the bar take turns firing themselves, one every `gap` ticks (heals, guards and finishers jump the queue). Tapping has no gap.
   Measured Dec 2026: auto-fire adds roughly 30-70% kills an hour; firing everything on cooldown by hand adds 100-180%. */
const STYLE_RES = { melee: { name: 'Fury', max: 100, hit: 6, hurt: 4, dmg: .001, color: '#e0562a' }, ranged: { name: 'Marks', max: 5, ch: .25, dmg: .03, color: '#7ad06a' }, magic: { name: 'Charge', max: 5, hit: 1, dmg: .02, color: '#b47cff' } };
const ELEM_FX = { flame: { dot: 'burn', t: 'sets the target burning' }, frost: { dot: 'frostbite', t: 'frostbites the target' }, void: { dot: 'decay', t: 'makes the target decay' }, storm: { stun: 2, t: 'stuns for 1.2s' },
  stone: { sunder: .15, t: 'cracks armour (15% less armour)' }, tide: { lifesteal: .25, t: 'heals you for 25% of the damage' }, wind: { acc: .5, t: 'has +50% accuracy' },
  life: { heal: .06, t: 'heals you for 6% of your health' }, shadow: { weaken: 10, t: 'weakens the target (it hits 20% softer for 6s)' }, light: { expose: 10, t: 'exposes the target (it takes 10% more damage for 6s)' },
  star: { charge: 1, t: 'gives back 1 Charge' }, primal: { bonus: .3, t: 'deals 30% more damage' } };
const ELEM_OTHER = { bonus: .15, t: 'deals 15% more damage' };
const ELEM_NUM = { weaken: .2, expose: .1 };   // how much a weakened enemy's hits lose, and how much more an exposed one takes
const AUTO_AB = { gap: 12, heal: .55, guard: .6, aoeMin: 2 };
const ABILITIES = [
  { id: 'cleave', name: 'Cleave', skill: 'attack', lv: 1, type: 'active', style: 'melee', cd: 10, stam: 4, fx: { mult: .7, aoe: true, gain: 10 }, desc: 'Hit every enemy for 70% damage. Builds 10 Fury.' },
  { id: 'rend', name: 'Rend', skill: 'attack', lv: 18, type: 'active', style: 'melee', cd: 12, stam: 4, fx: { mult: 1.1, dot: 'bleed', gain: 10 }, desc: '110% damage hit that makes the target bleed. Builds 10 Fury.' },
  { id: 'precision', name: 'Precision', skill: 'attack', lv: 45, type: 'passive', style: 'melee', passive: { acc: .1 }, desc: '+10% accuracy with melee.' },
  { id: 'whirlwind', name: 'Whirlwind', skill: 'attack', lv: 81, type: 'active', style: 'melee', cd: 20, stam: 8, fx: { mult: 1.4, aoe: true, dot: 'bleed' }, desc: 'Hit every enemy for 140% damage and make them bleed.' },
  { id: 'heavy_blow', name: 'Heavy Blow', skill: 'strength', lv: 1, type: 'active', style: 'melee', cd: 10, stam: 4, fx: { mult: 1.8, gain: 15 }, desc: 'A 180% damage hit. Builds 15 Fury.' },
  { id: 'slam', name: 'Stunning Slam', skill: 'strength', lv: 27, type: 'active', style: 'melee', cd: 20, stam: 6, fx: { mult: 1, stun: 4 }, desc: 'Hit and stun the target for 2.4s.' },
  { id: 'brute', name: 'Brute Force', skill: 'strength', lv: 36, type: 'passive', style: 'melee', passive: { double: .1 }, desc: '10% chance for a hit to deal double damage.' },
  { id: 'decimate', name: 'Decimate', skill: 'strength', lv: 45, type: 'active', style: 'melee', cd: 15, stam: 6, fx: { mult: 1, per: .02, spend: true }, desc: 'Finisher. Spends all your Fury: 100% damage plus 2% for every point of Fury (300% at full Fury).' },
  { id: 'berserk', name: 'Berserk', skill: 'strength', lv: 63, type: 'active', style: 'melee', cd: 60, stam: 10, fx: { tb: { dmg: .4 }, dur: 20 }, desc: '+40% damage for 12s.' },
  { id: 'brace', name: 'Brace', skill: 'defence', lv: 1, type: 'active', style: null, cd: 30, stam: 5, fx: { tb: { dr: .5 }, dur: 10 }, desc: 'Take 50% less damage for 6s.' },
  { id: 'thorns', name: 'Thorns', skill: 'defence', lv: 36, type: 'passive', style: null, passive: { reflect: .15 }, desc: 'Reflect 15% of damage you take.' },
  { id: 'stalwart', name: 'Stalwart', skill: 'defence', lv: 72, type: 'passive', style: null, passive: { dr: .1 }, desc: 'Take 10% less damage.' },
  { id: 'second_wind', name: 'Second Wind', skill: 'vitality', lv: 18, type: 'active', style: null, cd: 50, stam: 6, fx: { heal: .25 }, desc: 'Heal 25% of your max hp.' },
  { id: 'regrowth', name: 'Regrowth', skill: 'vitality', lv: 45, type: 'passive', style: null, passive: { regen: 1 }, desc: 'Heal 1 hp every 3 seconds in fights.' },
  { id: 'pierce', name: 'Piercing Shot', skill: 'ranged', lv: 1, type: 'active', style: 'ranged', cd: 10, stam: 4, fx: { mult: 1.5, acc: .5, mark: 1 }, desc: '150% damage shot with +50% accuracy. Marks the target.' },
  { id: 'hunters_mark', name: "Hunter's Mark", skill: 'ranged', lv: 9, type: 'active', style: 'ranged', cd: 20, stam: 3, fx: { markOnly: 3 }, desc: 'Put 3 Marks on your target without firing a shot.' },
  { id: 'volley', name: 'Volley', skill: 'ranged', lv: 27, type: 'active', style: 'ranged', cd: 12, stam: 5, fx: { mult: .7, aoe: true, mark: 1 }, desc: 'Hit every enemy for 70% damage and Mark each one.' },
  { id: 'eagle_eye', name: 'Eagle Eye', skill: 'ranged', lv: 36, type: 'passive', style: 'ranged', passive: { acc: .1, rng: .05 }, desc: '+10% accuracy and +5% damage with ranged.' },
  { id: 'deadshot', name: 'Deadshot', skill: 'ranged', lv: 45, type: 'active', style: 'ranged', cd: 15, stam: 6, fx: { mult: 1.2, per: .36, acc: 1, spend: true }, desc: 'Finisher. Spends the Marks on your target: 120% damage plus 36% for each Mark (300% at 5 Marks). Rarely misses.' },
  { id: 'crippling', name: 'Crippling Shot', skill: 'ranged', lv: 54, type: 'active', style: 'ranged', cd: 18, stam: 6, fx: { mult: 1.2, stun: 3, mark: 1 }, desc: '120% damage, stun for 1.8s and Mark the target.' },
  { id: 'barrage', name: 'Barrage', skill: 'ranged', lv: 72, type: 'active', style: 'ranged', cd: 20, stam: 8, fx: { mult: .6, hits: 3, mark: 1 }, desc: 'Three quick shots at 60% damage. Each one that lands Marks the target.' },
  { id: 'surge', name: 'Surge', skill: 'magic', lv: 1, type: 'active', style: 'magic', cd: 10, stam: 4, fx: { mult: 1.5, elem: true, gain: 1 }, desc: '150% damage hit that carries the effect of your spell\'s element. Builds 1 Charge.' },
  { id: 'firestorm', name: 'Spellstorm', skill: 'magic', lv: 18, type: 'active', style: 'magic', cd: 14, stam: 5, fx: { mult: .8, aoe: true, elem: true }, desc: 'Hit every enemy for 80% with the effect of your spell\'s element.' },
  { id: 'mastery', name: 'Spell Mastery', skill: 'magic', lv: 27, type: 'passive', style: 'magic', passive: { mag: .1 }, desc: '+10% magic damage.' },
  { id: 'frost_nova', name: 'Frost Nova', skill: 'magic', lv: 45, type: 'active', style: 'magic', cd: 25, stam: 7, fx: { mult: .5, aoe: true, stun: 3, dot: 'frostbite' }, desc: 'Stun every enemy for 1.8s and frostbite them.' },
  { id: 'unleash', name: 'Unleash', skill: 'magic', lv: 54, type: 'active', style: 'magic', cd: 18, stam: 7, fx: { mult: 0, per: .45, aoe: true, elem: true, spend: true }, desc: 'Finisher. Spends all your Charge: hits every enemy for 45% per Charge (225% at 5) with the effect of your spell\'s element.' },
  { id: 'drain_life', name: 'Drain Life', skill: 'magic', lv: 63, type: 'active', style: 'magic', cd: 16, stam: 6, fx: { mult: 1.3, lifesteal: .5 }, desc: '130% damage; heal half of it.' },
  { id: 'zealot', name: 'Zealot', skill: 'prayer', lv: 27, type: 'passive', style: null, passive: { favored: .1 }, desc: "+10% damage against your god's enemies." },
  { id: 'divine_shield', name: 'Divine Shield', skill: 'prayer', lv: 54, type: 'active', style: null, cd: 40, stam: 6, fx: { tb: { dr: .8 }, dur: 6 }, desc: 'Take 80% less damage for 3.6s.' },
  { id: 'soul_siphon', name: 'Soul Siphon', skill: 'prayer', lv: 81, type: 'passive', style: null, passive: { ppHit: .15 }, desc: '15% chance on hit to restore a prayer point.' }];
// Enemy abilities: used instead of an attack sometimes. kinds: summon (minion), dot, slam (big hit), stun, heal, enrage (below 30% hp), drain (prayer), shield (immune).
const BOSS_ABIL = {
  boss0: [{ k: 'summon', name: 'Call the brood', minion: 'rat' }, { k: 'dot', name: 'Plague bite', dot: 'poison' }],
  boss1: [{ k: 'slam', name: 'Cutlass flurry' }, { k: 'stun', name: 'Pistol whip' }],
  boss2: [{ k: 'drain', name: 'Silent vigil' }, { k: 'heal', name: 'Drowned rite' }],
  boss3: [{ k: 'dot', name: 'Molten spray', dot: 'burn' }, { k: 'slam', name: 'Hammerfall' }],
  boss4: [{ k: 'dot', name: 'Brine chill', dot: 'frostbite' }, { k: 'shield', name: 'Tide veil' }],
  boss5: [{ k: 'summon', name: 'Rally the warband', minion: 'goblin' }, { k: 'enrage', name: 'Bloodlust' }],
  boss6: [{ k: 'dot', name: 'Ember brand', dot: 'burn' }, { k: 'stun', name: 'Ash cloud' }],
  boss7: [{ k: 'heal', name: 'High tide' }, { k: 'drain', name: 'Undertow' }],
  boss8: [{ k: 'shield', name: 'Crystal ward' }, { k: 'slam', name: 'Prism crush' }],
  boss9: [{ k: 'dot', name: 'Magma breath', dot: 'burn' }, { k: 'enrage', name: 'Eruption' }],
  boss10: [{ k: 'stun', name: 'Starfall' }, { k: 'slam', name: 'Meteor strike' }],
  boss11: [{ k: 'summon', name: 'Hollow spawn', minion: 'stalker' }, { k: 'dot', name: 'Void venom', dot: 'poison' }, { k: 'enrage', name: 'Endless hunger' }],
  bog_leech: [{ k: 'heal', name: 'Blood feast' }], gloom_bat: [{ k: 'stun', name: 'Screech' }], mirror_wraith: [{ k: 'shield', name: 'Mirror image' }],
  rot_hulk: [{ k: 'slam', name: 'Rot slam' }], void_stalker: [{ k: 'stun', name: 'Void step' }], hollow_tyrant: [{ k: 'enrage', name: 'Tyrant’s fury' }, { k: 'dot', name: 'Hollow flame', dot: 'burn' }] };
[...MONSTERS, ...BOSSES].forEach(m => { m.abil = BOSS_ABIL[m.id] || []; });
const ENEMY_ABIL = { cd: 12, chance: .35, slam: 2, stun: 4, heal: .15, enrage: .5, drain: 5, shield: 5 }; // tuning
// Packs: ordinary monsters sometimes come in groups. You can run (Athletics helps).
const PACK = { two: .22, three: .08, runBase: .6, runPerAgility: .003 };

/* ======================= SAVE MIGRATION (old ids -> new ids) ======================= */
/* ======================= BONUS ITEMS FROM GATHERING (like stone spirits) =======================
   Rare finds while gathering. A processing action with a matching "boost" uses one for +1 product (or double xp). */
const BOOST_RATE = 1 / 150;
WOODS.forEach(([k, n, c], i) => { add(k + '_heartwood', `${n} heartwood`, 'log', shade(c, .2), val(i, 3), `Fletching or sawing ${low(n)} with this in your bank gives one extra.`, { stack: true });
  SKILLS.woodcutting.actions[i].rare.push([k + '_heartwood', BOOST_RATE, 1, `You split out some ${low(n)} heartwood!`]); });
FISH.forEach(([k, n, m, c], i) => { add(k + '_roe', `${n} roe`, 'pearl', shade(c, .2), val(i, 3), `Cooking ${low(n)} with this in your bank makes an extra portion.`, { stack: true });
  SKILLS.fishing.actions[i].rare = [[k + '_roe', BOOST_RATE, 1, `You find a cluster of ${low(n)} roe!`]]; });
STARS.forEach((n, i) => { add('star_shard_' + i, `${n} star shard`, 'gem', STAR_COL[i], val(i, 3), `Communing with ${low(n)} starlight while you have this gives double xp.`, { stack: true });
  SKILLS.divination.actions.find(a => a.id === 'mote' + i).rare.push(['star_shard_' + i, BOOST_RATE, 1, `A ${low(n)} star shard crystallises!`]); });
add('pristine_pelt', 'Pristine pelt', 'fur', '#f0e8d8', 120, 'Crafting archer armour or pelt trinkets with this in your bank makes one extra.', { stack: true });
SKILLS.hunter.actions.forEach(a => (a.rare = [['pristine_pelt', BOOST_RATE * 1.2, 1, 'You take a flawless, pristine pelt!']]));
add('survey_notes', 'Survey notes', 'sign', '#c8b090', 150, 'Kept in your bank, each one doubles your artefact chance on one break, then is used up.', { stack: true });
SKILLS.archaeology.actions.forEach(a => (a.rare = [['survey_notes', BOOST_RATE, 1, 'You find an old surveyor\u2019s notes!']]));
// hook boosts onto processing actions
SKILLS.smithing.actions.forEach(a => { if (a.group === 'Smelting') { const ore = Object.keys(a.in).find(k => k !== 'coal'); if (ITEMS[ore.replace('_ore', '_spirit')]) a.boost = ore.replace('_ore', '_spirit'); } });
const logBoost = a => { const lg = Object.keys(a.in || {}).find(k => k.endsWith('_logs')); if (lg) a.boost = lg.replace('_logs', '_heartwood'); };
SKILLS.fletching.actions.forEach(logBoost);
SKILLS.construction.actions.forEach(a => { if (a.group === 'Sawing') logBoost(a); });
SKILLS.cooking.actions.forEach(a => { const raw = Object.keys(a.in || {}).find(k => k.startsWith('raw_')); if (raw && a.group === 'Cooking') a.boost = raw.slice(4) + '_roe'; });
SKILLS.divination.actions.forEach(a => { if (a.group === 'Communing') { a.boost = 'star_shard_' + a.id.slice(7); a.boostXp = true; } });
SKILLS.crafting.actions.forEach(a => { if (a.group === 'Archer armour' || Object.keys(a.in || {}).some(k => /fur|pelt|hide|scale/.test(k))) a.boost = 'pristine_pelt'; });

const ITEM_MIGRATE = {};
const OLD_WOODS = ['', 'oak', 'willow', 'maple', 'cedar', 'yew', 'ironbark', 'silverleaf', 'duskwood', 'emberwood', 'starwood', 'worldroot'];
OLD_WOODS.forEach((k, i) => { ITEM_MIGRATE[k ? k + '_logs' : 'logs'] = logId(i); ITEM_MIGRATE[k ? k + '_tree_seed' : 'tree_seed'] = treeSeed(i); });
['shrimps', 'sardine', 'trout', 'pike', 'salmon', 'tuna', 'lobster', 'swordfish', 'halibut', 'shark', 'manta', 'starfin'].forEach((k, i) => { ITEM_MIGRATE['raw_' + k] = 'raw_' + FISH[i][0]; ITEM_MIGRATE[k] = FISH[i][0]; });
['sapphire', 'emerald', 'ruby', 'diamond'].forEach((k, i) => { ITEM_MIGRATE['uncut_' + k] = 'rough_' + GEMS[i][0]; ITEM_MIGRATE[k] = GEMS[i][0]; });
Object.assign(ITEM_MIGRATE, { sapphire_ring: 'garnet_ring', emerald_amulet: 'peridot_amulet', ruby_ring: 'amethyst_ring' });
['potato', 'onion', 'cabbage', 'tomato', 'sweetcorn', 'strawberry', 'watermelon', 'pumpkin'].forEach((k, i) => { ITEM_MIGRATE[k] = VEG[i][0]; ITEM_MIGRATE[k + '_seed'] = VEG[i][0] + '_seed'; });
TOOLMETALS.forEach(([k]) => { ITEM_MIGRATE[k + '_hatchet'] = k + '_axe'; ITEM_MIGRATE[k + '_pickaxe'] = k + '_pick'; });
HIDEMATS.forEach(([mat]) => { const p = mat.split('_')[0]; ITEM_MIGRATE[p + '_body'] = p + '_jerkin'; ITEM_MIGRATE[p + '_chaps'] = p + '_leggings'; });
ITEM_MIGRATE.parts = 'metal_frag';
const CROP_MIGRATE = { potato: 'turnip', onion: 'leek', cabbage: 'kale', tomato: 'beetroot', sweetcorn: 'squash', strawberry: 'sunberry', watermelon: 'honeymelon', pumpkin: 'gourd' };

// Display order in the skills panel
const SKILL_ORDER = ['attack', 'strength', 'defence', 'vitality', 'ranged', 'magic', 'prayer', 'slayer', 'summoning',
  'woodcutting', 'mining', 'fishing', 'hunter', 'farming', 'thieving', 'agility', 'dungeoneering', 'divination', 'archaeology', 'sailing',
  'firemaking', 'cooking', 'smithing', 'fletching', 'crafting', 'herblore', 'runecrafting', 'construction', 'invention'];
const GEAR = ['', 'head', '', 'cape', 'neck', 'ammo', 'weapon', 'body', 'shield', '', 'legs', '', 'hands', 'feet', 'ring'];

/* ======================= FISHING SPOTS ======================= */
// Each kind of spot needs its own gear in your bank on top of the rod on your toolbelt (which sets your fishing power).
const SPOTS = {
  Net: ['Shallows', 'fishing_net'], Bait: ['Riverbank', null], Lure: ['Fast stream', 'lure_kit'], Spear: ['Rocky shore', 'harpoon'],
  Trap: ['Reef', 'crab_cage'], 'Deep-line': ['Open sea', 'deep_reel'] };
add('fishing_net', 'Fishing net', 'trap', '#d8d0b0', 15, 'For netting small fish in the shallows.', { gear: 'fishing' });
add('lure_kit', 'Fly lure kit', 'arrow', '#e0c060', 40, 'Feathered lures for fast streams.', { gear: 'fishing' });
add('harpoon', 'Harpoon', 'wand', '#c2c8d0', 120, 'For spearing big fish off rocky shores.', { gear: 'fishing' });
add('crab_cage', 'Crustacean cage', 'chest', '#8a6a3a', 200, 'Set on the reef to catch armoured crawlers.', { gear: 'fishing' });
add('deep_reel', 'Deep-sea reel', 'rod', '#3a5fcd', 600, 'A long line for the open sea.', { gear: 'fishing' });
act('crafting', { id: 'fishing_net', group: 'Fishing gear', name: 'Fishing net', lv: 1, ticks: 6, xp: xpOf(0, 6, 1), in: { linen: 10 }, out: { fishing_net: 1 }, msg: 'You knot a fishing net.' });
act('fletching', { id: 'lure_kit', group: 'Fishing gear', name: 'Fly lure kit', lv: 10, ticks: 6, xp: xpOf(1, 6, 1), in: { feather: 30, birch_logs: 2 }, out: { lure_kit: 1 }, msg: 'You tie a box of fly lures.' });
act('smithing', { id: 'harpoon', group: 'Fishing gear', name: 'Harpoon', lv: 27, ticks: 6, xp: xpOf(3, 6, 1.2), in: { steel_bar: 3 }, out: { harpoon: 1 }, msg: 'You hammer out a harpoon.' });
act('construction', { id: 'crab_cage', group: 'Fishing gear', name: 'Crustacean cage', lv: 18, ticks: 8, xp: xpOf(2, 8, 1), in: { plank_1: 4, iron_bar: 2 }, out: { crab_cage: 1 }, msg: 'You build a crustacean cage.' });
act('crafting', { id: 'deep_reel', group: 'Fishing gear', name: 'Deep-sea reel', lv: 36, ticks: 8, xp: xpOf(4, 8, 1.2), in: { linen: 30, cobalt_bar: 2 }, out: { deep_reel: 1 }, msg: 'You wind a deep-sea reel.' });
SKILLS.fishing.actions.forEach(a => { const f = FISH.find(r => r[0] === a.id); if (!f) return; const [spot, gear] = SPOTS[f[2]];
  a.rare = [...(a.rare || []), ['pearl', .004, 1, 'Something gleams in your catch: a pearl!'], ['sea_chest', .0015, 1, 'You haul up a barnacled sea chest!']];
  a.group = `${spot} (${f[2].toLowerCase()})`; a.spot = spot; if (gear) a.needItem = gear; });
{ const SO = Object.values(SPOTS).map(([s]) => s); SKILLS.fishing.actions.sort((x, y) => SO.indexOf(x.spot) - SO.indexOf(y.spot) || x.lv - y.lv); }

/* 0.33.2 cross-skill links: Cooking, Fletching, Apothecary, Delving, Seafaring and Athletics now feed other skills. */
add('honey_glaze', 'Honey glaze', 'vial', '#e8a020', 12, 'Honey boiled down to a glaze (Cooking). Apothecary binds salves with it.', { stack: true });
act('cooking', { id: 'honey_glaze', group: 'Kitchen basics', name: 'Honey glaze', lv: 12, ticks: 3, xp: xpOf(1, 3, .9), in: { honeycomb: 2 }, out: { honey_glaze: 2 }, msg: 'You boil the honey down to a glaze.' });
act('cooking', { id: 'scrap_compost', group: 'Kitchen basics', name: 'Scraps into compost', lv: 1, ticks: 3, xp: xpOf(0, 3, .5), in: { burnt_fish: 3, bucket: 1 }, out: { compost: 1 }, desc: 'Burnt food is still good for the garden (Cultivation).', msg: 'You scrape the burnt scraps into a bucket of compost.' });
add('barbed_spear', 'Barbed hunting spear', 'arrow', '#8a6a4a', 90, 'Kept in your bank: 5% chance of a second catch when Trapping.', { bankPerk: { extra: { hunter: .05 } } });
act('fletching', { id: 'barbed_spear', group: 'Hunting gear', name: 'Barbed hunting spear', lv: 30, ticks: 8, xp: xpOf(3, 8, 1.2), in: { [logId(3)]: 2, steel_bar: 1, feather: 10 }, out: { barbed_spear: 1 }, msg: 'You fit a barbed head to the spear.' });
act('herblore', { id: 'tonic_rich', group: 'Growth tonics', name: 'Growth tonic (rich compost)', lv: 20, ticks: 5, xp: xpOf(2, 5, 1.1), in: { compost: 1, infusion_2: 1, ashes: 10 }, out: { rich_compost: 1 }, desc: 'Steeps a bucket of compost into rich compost for Cultivation.', msg: 'The compost darkens as the tonic soaks in.' });
act('herblore', { id: 'tonic_star', group: 'Growth tonics', name: 'Growth tonic (starloam)', lv: 56, ticks: 3, xp: xpOf(6, 3, 1.1), in: { rich_compost: 1, infusion_6: 1, starlight_6: 5 }, out: { star_compost: 1 }, desc: 'Steeps rich compost into starloam for Cultivation.', msg: 'The compost glitters faintly.' });
add('gloom_flux', 'Gloom flux', 'dust', '#4a3a5a', 40, 'Found deep in ruins (Delving). Smelt a high bar with it instead of coal.', { stack: true });
BARS.filter(b => b[3] >= 6).forEach(([k, n, c, i, inp]) => act('smithing', { id: k + '_bar_flux', group: 'Fluxed smelting', name: `${n} bar (gloom flux)`, lv: Math.min(99, TIERS[i] + 2), ticks: 4, xp: xpOf(i, 4, 1.1),
  in: Object.assign(Object.fromEntries(Object.entries(inp).filter(([o]) => o !== 'coal')), { gloom_flux: 1 }), out: { [k + '_bar']: 1 }, icon: k + '_bar', msg: `The flux burns clean: a ${low(n)} bar with no coal.` }));
add('brine_crystal', 'Brine crystal', 'ugem', '#7ad8e0', 60, 'Salt-grown crystal from the far seas (Seafaring). Gemsight splits a rough gem cleanly with it.', { stack: true });
/* Athletics shortcuts: built once with marks of grace, each a small permanent boost to another skill. */
const SHORTCUTS = [
  ['sc_stones', 'Mill-race stepping stones', 15, { speed: { fishing: .04 } }, '+4% Fishing speed', { grace_mark: 10, plank_1: 10 }],
  ['sc_log', 'Forest log balance', 22, { speed: { woodcutting: .04 } }, '+4% Woodcutting speed', { grace_mark: 15, plank_2: 10 }],
  ['sc_ledge', 'Quarry ledge climb', 30, { speed: { mining: .04 } }, '+4% Mining speed', { grace_mark: 20, linen: 20 }],
  ['sc_vine', 'Vine swing to the warrens', 38, { speed: { hunter: .05 } }, '+5% Trapping speed', { grace_mark: 25, linen: 30 }],
  ['sc_roofgap', 'Market rooftop gap', 46, { speed: { thieving: .05 } }, '+5% Thievery speed', { grace_mark: 30, plank_4: 10 }],
  ['sc_wall', 'Garden wall vault', 54, { grow: .05 }, 'crops grow 5% faster', { grace_mark: 35, stone_block: 20 }],
  ['sc_crawl', 'Barrow crawlway', 62, { speed: { archaeology: .05 } }, '+5% Excavation speed', { grace_mark: 40, plank_6: 10 }],
  ['sc_bridge', 'Harbour rope bridge', 70, { speed: { sailing: .05 } }, '+5% Seafaring speed', { grace_mark: 50, linen: 60 }],
  ['sc_rim', 'Crater rim scramble', 78, { speed: { divination: .05 } }, '+5% Starlore speed', { grace_mark: 60, plank_8: 10 }],
  ['sc_chimney', 'Ruin chimney climb', 86, { xp: { dungeoneering: .05 } }, '+5% Delving xp', { grace_mark: 75, plank_9: 10 }],
  ['sc_summit', 'Summit traverse', 94, { speedAll: .02 }, '+2% speed in every skill', { grace_mark: 100, plank_10: 10 }]];
SHORTCUTS.forEach(([id, n, lv, perk, what, inp]) => { const i = TIERS.findIndex(t => t >= lv);
  act('agility', { id, group: 'Shortcuts', name: n, lv, ticks: 15, xp: xpOf(i, 15, 1.5), in: inp, out: {}, once: true, shortcut: perk, icon: 'grace_mark', desc: `A shortcut you build once: ${what}, for good.`, msg: `You open up the ${low(n)}: ${what}.` }); });
/* Grace market: marks of grace buy short buffs. The stock changes every half hour; each offer can be bought once per stock. */
const GRACE_MKT = { slots: 4, every: 30 * 60e3, maxMin: 180,
  pool: [['second_wind', "Runner's second wind", { speedAll: .05 }, '+5% speed in every skill', 30, 8], ['keen_eye', 'Keen eye', { rare: .1 }, '+10% rare finds', 30, 6],
    ['scholar', "Scholar's focus", { xpAll: .05 }, '+5% xp in every skill', 30, 10], ['chalk', 'Quarry chalk', { speed: { mining: .1 } }, '+10% Mining speed', 60, 4],
    ['grip', "Lumberjack's grip", { speed: { woodcutting: .1 } }, '+10% Woodcutting speed', 60, 4], ['patience', "Angler's patience", { extra: { fishing: .08 } }, '8% chance of a second fish', 60, 5],
    ['soft_step', "Trapper's soft step", { speed: { hunter: .1 } }, '+10% Trapping speed', 60, 5], ['fingers', 'Light fingers', { xp: { thieving: .1 } }, '+10% Thievery xp', 60, 5],
    ['steady', 'Steady hands', { safe: { cooking: .4 } }, '40% fewer burns', 60, 3], ['rhythm', 'Forge rhythm', { speed: { smithing: .08 } }, '+8% Smithing speed', 60, 5],
    ['notes', "Herbalist's notes", { save: { herblore: .08 } }, '8% chance to keep ingredients', 60, 5], ['focus', 'Rune focus', { extra: { runecrafting: .06 } }, '6% chance of extra runes', 60, 6],
    ['thumb', "Gardener's whistle", { grow: .1 }, 'crops grow 10% faster', 60, 5], ['stargaze', "Stargazer's calm", { speed: { divination: .1 } }, '+10% Starlore speed', 60, 5],
    ['lamp', "Delver's lamp", { xp: { dungeoneering: .1 } }, '+10% Delving xp', 60, 6], ['sea_legs', 'Sea legs', { speed: { sailing: .1 } }, '+10% Seafaring speed', 60, 5],
    ['knack', "Crafter's knack", { speed: { crafting: .08, fletching: .08 } }, '+8% Crafting and Fletching speed', 60, 5], ['ember', 'Ember breath', { xp: { firemaking: .1 } }, '+10% Pyrecraft xp', 60, 4]] };
/* ======================= CROSS-SKILL RECIPES =======================
   Recipes that need products from several skills. Each set has a tier every 9 levels. */
// Cooking: stews from cooked fish (Fishing) and vegetables (Cultivation). Heal 60% more than the fish alone.
FISH.forEach(([k, n], i) => {
  const id = k + '_stew', v = VEG[i];
  add(id, `${n} & ${low(v[1])} stew`, 'cooked', v[2], val(i, 3.2) + 12, `A thick stew in a clay bowl. Heals ${Math.round(HEALS[i] * 1.6)}.`, { heal: Math.round(HEALS[i] * 1.6) });
  act('cooking', { id, group: 'Stews', name: `${n} & ${low(v[1])} stew`, lv: Math.min(99, TIERS[i] + 4), ticks: 5, xp: xpOf(i, 5, 1.6), in: { [k]: 1, [v[0]]: 2, clay_bowl: 1 }, out: { [id]: 1 },
    fail: .2, failDrop: .02, failOut: { burnt_fish: 1 }, failMsg: 'The stew catches and burns.', msg: `You simmer a ${low(n)} stew.` });
});
// Fletching: composite bows from logs (Woodcutting), hides and feathers (Trapping), linen (Crafting) and a metal grip (Smithing).
WOODS.forEach(([k, n], i) => {
  const base = ITEMS['bow_' + i]; if (!base) return;
  const id = 'cbow_' + i, hide = BEASTS[i][3];
  add(id, `${n} composite bow`, 'bow', base.color, val(i, 9), 'Layered wood, hide and metal: hits harder than a plain bow.');
  wear(id, 'weapon', Object.fromEntries(Object.entries(base.stats).map(([s, v]) => [s, Math.round(v * 1.3)])), { ranged: TIERS[i] }, { style: base.style, speed: base.speed, twoHand: base.twoHand, salv: 'timber_splinter' });
  act('fletching', { id, group: 'Composite bows', name: `${n} composite bow`, lv: Math.min(99, TIERS[i] + 5), ticks: 8, xp: xpOf(i, 8, 1.6), in: { [logId(i)]: 2, [hide]: 2, linen: 3, [BARS[i][0] + '_bar']: 1 }, out: { [id]: 1 }, msg: `You string a ${low(n)} composite bow.` });
});
/* ---------- Jewellery (Crafting): rings, amulets and bracelets (hands) in copper, silver, gold and every gem ---------- */
['garnet_ring', 'peridot_amulet', 'amethyst_ring'].forEach(id => { ITEMS[id].jewel = true; ITEMS[id].req = { vitality: SKILLS.crafting.actions.find(a => a.id === id).lv }; SKILLS.crafting.actions.find(a => a.id === id).group = 'Jewellery'; });
{
  const r = Math.round, mk = (id, n, shape, slot, lv, inp, stats, col) => {
    if (ITEMS[id]) return;
    const i = Math.max(0, TIERS.findIndex(t => t >= lv));
    add(id, n, shape, col, val(i, 3 + Object.keys(inp).length), 'Fine jewellery.', { jewel: true }); wear(id, slot, stats, lv > 1 ? { vitality: lv } : {});
    act('crafting', { id, group: 'Jewellery', name: n, lv, ticks: 4, xp: xpOf(i, 4, 1.3), in: inp, out: { [id]: 1 }, msg: `You craft a ${low(n)}.` });
  };
  const ring = p => ({ acc: r(2 + 14 * p), racc: r(2 + 14 * p), macc: r(2 + 14 * p), str: r(1 + 8 * p), rstr: r(1 + 6 * p), mdmg: r(4 * p) });
  const amulet = p => ({ acc: r(3 + 16 * p), str: r(2 + 12 * p), racc: r(3 + 14 * p), rstr: r(1 + 8 * p), macc: r(3 + 14 * p), mdmg: r(5 * p), def: r(2 + 10 * p) });
  const bracelet = p => ({ def: r(2 + 12 * p), acc: r(1 + 8 * p), racc: r(1 + 8 * p), macc: r(1 + 8 * p) });
  // [key, name, levels for ring/amulet/bracelet, materials, colour]
  [['copper', 'Copper', [1, 4, 7], { bronze_bar: 1 }, '#c87a3a'], ['silver', 'Silver', [15, 18, 21], { silver_bar: 1 }, '#e4ecf0'],
    ['garnet', 'Garnet', [27, 30, 33], { silver_bar: 1, garnet: 1 }, '#b0203a'], ['gold', 'Gold', [40, 43, 46], { gold_bar: 1 }, '#e8b923'],
    ['peridot', 'Peridot', [48, 45, 52], { gold_bar: 1, peridot: 1 }, '#7ac83a'], ['amethyst', 'Amethyst', [72, 75, 78], { gold_bar: 1, amethyst: 1 }, '#9a4ad0'],
    ['starstone', 'Starstone', [90, 93, 96], { gold_bar: 1, starstone: 1 }, '#e8f6ff']].forEach(([k, n, lvs, inp, col]) => {
    mk(k + '_ring', `${n} ring`, 'ring', 'ring', lvs[0], inp, ring(lvs[0] / 99), col);
    mk(k + '_amulet', `${n} amulet`, 'amulet', 'neck', lvs[1], Object.fromEntries(Object.entries(inp).map(([m, q]) => [m, /_bar$/.test(m) ? q + 1 : q])), amulet(lvs[1] / 99), col);
    mk(k + '_bracelet', `${n} bracelet`, 'ring', 'hands', lvs[2], inp, bracelet(lvs[2] / 99), col);
  });
  // Holy symbols (Prayer necklaces): slow your prayer drain
  [['Wooden', 10, { plank_1: 2 }], ['Bronze', 25, { bronze_bar: 2, bones: 5 }], ['Silver', 40, { silver_bar: 2, thick_bones: 5 }],
    ['Gold', 55, { gold_bar: 2, heavy_bones: 5 }], ['Blessed', 70, { gold_bar: 3, garnet: 1, cave_bones: 5 }], ['Radiant', 85, { gold_bar: 4, starstone: 1, giant_bones: 5 }]].forEach(([n, lv, inp], j) => {
    const id = 'holy_symbol_' + j, i = Math.max(0, TIERS.findIndex(t => t >= lv)), p = lv / 99;
    add(id, `${n} holy symbol`, 'amulet', ['#a07040', '#b8823d', '#e4ecf0', '#e8b923', '#ffe08a', '#fff8d0'][j], val(i, 5), `Prayer points drain ${5 * (j + 1)}% slower while worn.`, { jewel: true });
    wear(id, 'neck', { def: r(2 + 8 * p), acc: r(1 + 6 * p), racc: r(1 + 6 * p), macc: r(1 + 6 * p), pdr: 5 * (j + 1) }, { prayer: lv });
    add(id + '_u', `Unblessed ${low(n)} symbol`, 'amulet', shade(['#a07040', '#b8823d', '#e4ecf0', '#e8b923', '#ffe08a', '#fff8d0'][j], -.35), val(i, 4.8), 'Carved but not yet blessed. Bless it at the altar (Prayer) to wear it.');
    act('crafting', { id: id + '_u', group: 'Holy symbols', name: `Unblessed ${low(n)} symbol`, lv, ticks: 5, xp: xpOf(i, 5, 1.3), in: inp, out: { [id + '_u']: 1 }, msg: `You carve a ${low(n)} holy symbol. It needs blessing at the altar.` });
    act('prayer', { id: 'bless_' + j, group: 'Blessing', name: `Bless a ${low(n)} symbol`, lv, ticks: 6, xp: xpOf(i, 6, 1.6), in: { [id + '_u']: 1 }, out: { [id]: 1 }, icon: id, msg: `You bless the ${low(n)} symbol. It glows faintly.` });
  });
}
// Gloves for every style
TOOLMETALS.forEach(([k, n, c, i]) => {
  const id = k + '_gauntlets';
  add(id, `${n} gauntlets`, 'gloves', c, val(i, 2.4), `Forged from ${low(n)}.`); wear(id, 'hands', { def: lin(2, 3, i), acc: lin(1, 2, i), str: lin(1, 2, i) }, { defence: TIERS[i] });
  act('smithing', { id, group: 'Gauntlets', name: `${n} gauntlets`, lv: TIERS[i], ticks: 4, xp: xpOf(i, 4, 1.1), in: { [k + '_bar']: 1 }, out: { [id]: 1 }, msg: `You hammer out ${low(n)} gauntlets.` });
});
HIDEMATS.forEach(([mat, n, i]) => {
  const id = mat.split('_')[0] + '_vambraces';
  add(id, `${n} vambraces`, 'gloves', ITEMS[mat].color, val(i, 2), 'Light bracers for archers.'); wear(id, 'hands', { def: lin(2, 2, i), racc: lin(2, 3, i), rstr: lin(0, 1, i) }, { ranged: TIERS[i] });
  act('crafting', { id, group: 'Archer armour', name: `${n} vambraces`, lv: TIERS[i], ticks: 4, xp: xpOf(i, 4, 1.2), in: { [mat]: 1 }, out: { [id]: 1 }, msg: `You stitch ${low(n)} vambraces.` });
});
RUNES.forEach(([k, n, c], i) => {
  const id = k + '_gloves';
  add(id, `${n}-woven gloves`, 'gloves', c, val(i, 2.2), `Gloves woven with ${low(n)} runes.`); wear(id, 'hands', { def: lin(1, 2, i), macc: lin(2, 3, i), mdmg: Math.floor(i / 3) }, { magic: TIERS[i] });
  act('runecrafting', { id, group: 'Gloves', name: `${n}-woven gloves`, lv: TIERS[i], ticks: 5, xp: xpOf(i, 5, 1.2), in: { linen: 2, [k + '_rune']: 10 + 5 * i }, out: { [id]: 1 }, msg: `You weave ${low(n)} runes into a pair of gloves.` });
});
// Crafting: enchant jewellery with runes (Runebinding): stronger stats plus a little extra.
// Rings help skilling (+2% xp and speed), amulets help in fights (2% less damage taken), bracelets heal (2% of damage dealt).
const ENCHANT_EXTRA = { ring: { xpb: 2, spd: 2 }, neck: { dr: 2 }, hands: { leech: 2 } };
SKILLS.crafting.actions.filter(a => { const o = Object.keys(a.out || {})[0]; return o && ITEMS[o].jewel && !/^holy_symbol/.test(o); }).forEach((a, j) => {
  const o = Object.keys(a.out)[0], it = ITEMS[o], id = 'ench_' + o, r = RUNES[Math.min(RUNES.length - 1, Math.max(0, TIERS.findIndex(t => t >= a.lv)) + 1)];
  add(id, `Enchanted ${low(it.name)}`, it.shape, it.color, Math.round(it.value * 2.5), `Thrumming with ${low(r[1])} magic. ${{ ring: '+2% xp and skilling speed', neck: 'Take 2% less damage', hands: 'Heal 2% of the damage you deal' }[it.slot] || ''}.`);
  wear(id, it.slot, Object.assign(Object.fromEntries(Object.entries(it.stats || {}).map(([s, v]) => [s, Math.round(v * 1.5)])), ENCHANT_EXTRA[it.slot] || {}), Object.assign({}, it.req || {}, { crafting: Math.min(99, a.lv + 10) }));
  act('crafting', { id, group: 'Enchanting', name: `Enchant ${low(it.name)}`, lv: Math.min(99, a.lv + 10), ticks: 6, xp: a.xp * 2, in: { [o]: 1, [r[0] + '_rune']: 25 }, out: { [id]: 1 }, msg: `You bind ${low(r[1])} runes into the ${low(it.name)}.` });
});
// Building: fine furniture from planks, metal fittings (Smithing) and upholstery (Crafting). Sells for a lot and trains well.
FURN.forEach((n, i) => {
  const id = 'ffurn_' + i, wn = WOODS[i][1];
  add(id, `Fine ${low(wn)} ${low(n)}`, 'furniture', shade(WOODS[i][2], .15), val(i, 14), 'Fittings and upholstery: a collector\'s piece.');
  act('construction', { id, group: 'Fine furniture', name: `Fine ${low(wn)} ${low(n)}`, lv: Math.min(99, TIERS[i] + 6), ticks: 8, xp: xpOf(i, 8, 2), in: { ['plank_' + i]: 3 + Math.floor(i / 2), [BARS[i][0] + '_bar']: 2, linen: 4 }, out: { [id]: 1 }, msg: `You finish a fine ${low(wn)} ${low(n)}.` });
});
// keep each skill's recipe groups in a sensible order
{ const after = { cooking: 'Stews', fletching: 'Composite bows', crafting: 'Enchanting', construction: 'Fine furniture' };
  for (const [k, g] of Object.entries(after)) { const acts = SKILLS[k].actions, mine = acts.filter(a => a.group === g), rest = acts.filter(a => a.group !== g);
    const at = rest.findIndex(a => a.group === (k === 'construction' ? 'Kitchen' : k === 'fletching' ? 'Staves' : k === 'crafting' ? 'Archer armour' : 'Provisions'));
    rest.splice(at < 0 ? rest.length : at, 0, ...mine); SKILLS[k].actions = rest; } }

/* ======================= MORE RECIPES ======================= */
// New raw materials from gathering skills
add('clay', 'Clay', 'ore', '#b0704a', 3, 'Soft clay for pottery.', { stack: true });
add('resin', 'Tree resin', 'dust', '#d8a030', 8, 'Sticky sap. Seals arrows and salves.', { stack: true });
add('seaweed', 'Seaweed', 'herb', '#3a7a4a', 3, 'Burn it with sand for extra glass.', { stack: true });
add('honeycomb', 'Honeycomb', 'veg', '#f0c040', 10, 'Sweet and sticky. Used in cooking and salves.', { stack: true, heal: 2 });
add('mushroom', 'Wild mushrooms', 'veg', '#c0a080', 5, 'Foraged from the woods.', { stack: true });
add('berries', 'Wild berries', 'veg', '#9a2a6a', 12, 'Foraged from hedgerows.', { stack: true });
add('truffle', 'Black truffle', 'veg', '#3a2a20', 60, 'A rare, pungent prize.', { stack: true });
add('charcoal', 'Charcoal', 'ore', '#2a2a2e', 6, 'The only fuel hot enough for the forge: each reheat while smithing burns one.', { stack: true });
act('mining', { id: 'clay', name: 'Clay pit', lv: 5, ticks: gt(0), xp: xpOf(0, gt(0), .8), out: { clay: 1 }, group: 'Rocks', msg: 'You dig up some clay.' });
[[20, 2], [50, 5], [80, 8]].forEach(([lv, i]) => act('woodcutting', { id: 'resin' + i, name: `Tap ${low(WOODS[i][1])} resin`, lv, ticks: gt(i), xp: xpOf(i, gt(i), .8), out: { resin: 1 + Math.floor(i / 3) }, msg: 'You collect some sticky resin.' }));
act('fishing', { id: 'seaweed', group: 'Shallows (net)', spot: 'Shallows', needItem: 'fishing_net', name: 'Net seaweed', lv: 10, ticks: gt(1), xp: xpOf(1, gt(1), 1.1), out: { seaweed: 2 }, msg: 'You haul in some seaweed.' });
act('hunter', { id: 'beehive', name: 'Smoke a wild beehive', lv: 15, ticks: gt(2), xp: xpOf(2, gt(2), .9), out: { honeycomb: 1 }, msg: 'You smoke out the bees and take some honeycomb.' });
// Cultivation: foraging expeditions. Like a delve: you search an area, mostly finding wild produce, seeds and flowers,
// sometimes rare items from other skills, and now and then a thief or wild animal you have to fight (combat xp by your style).
[['daisy', 'Wild daisies', '#f0f0c0'], ['bluebell', 'Bluebells', '#6a7ad8'], ['moonpetal', 'Moonpetals', '#c8d0ff']].forEach(([k, n, col], i) =>
  add('flower_' + k, n, 'herb', col, 6 + 14 * i, 'Wild flowers. Florists and herbalists pay well.', { stack: true }));
const FORAGE_AREAS = [['meadow', 'Sunlit meadow', 1, ['rat', 'beetle', 'goblin']], ['woods', 'Old woods', 15, ['hound', 'goblin', 'bandit']], ['fen', 'Misty fen', 30, ['lurker', 'bandit', 'boar']],
  ['highland', 'Windy highlands', 45, ['boar', 'brute', 'stalker']], ['deepwood', 'Deepwood', 60, ['stalker', 'troll', 'brute']], ['feywild', 'Feywild glade', 80, ['stalker', 'shadow_knight', 'troll']]];
const FORAGE = { encounter: .08, extra: .03, better: 33 };   // encounter chance per search; extra-find chance (x(1+lvl/50)); 'better' finds get x(1+lvl/33) weight
FORAGE_AREAS.forEach(([k, n, lv, foes], a) => {
  const t = Math.min(10, a * 2), t1 = t + 1;
  // [item, weight, qty, better?]
  const finds = [[VEG[t][0], 20, [1, 3]], [VEG[t1][0], 8, [1, 2], 1], ['grimy_' + HERBS[t][0], 12, 1], ['grimy_' + HERBS[t1][0], 5, 1, 1],
    [VEG[t][0] + '_seed', 10, [1, 2]], [VEG[t1][0] + '_seed', 4, 1, 1], [HERBS[t][0] + '_seed', 6, 1], [HERBS[t1][0] + '_seed', 3, 1, 1],
    ['flower_' + ['daisy', 'bluebell', 'moonpetal'][Math.min(2, Math.floor(a / 2))], 14, [1, 3]], ['flax', 8, [2, 5]], ['honeycomb', 6, 1], ['bait_worms', 8, [3, 8]],
    ...(a <= 2 ? [['mushroom', 12, [1, 3]]] : []), ...(a >= 1 ? [['berries', 10, [1, 3]]] : []), ...(a >= 3 ? [['truffle', 3, 1, 1]] : [])];
  // rare finds from other skills
  const extras = [['rough_' + GEMS[Math.min(3, Math.floor(a / 2))][0], 3, 1], ['bird_nest', 4, 1], [logId(t), 4, [2, 6]], [oreId(ORES[Math.min(ORES.length - 1, t)][0]), 3, [2, 5]], ['chest_key', 1, 1]];
  act('farming', { id: 'forage_' + k, group: 'Foraging', name: `Forage the ${low(n)}`, lv, ticks: 6 + a, xp: xpOf(t, 6 + a, 1.25), out: {}, forage: { finds, extras, foes }, icon: VEG[t][0],
    desc: `Search for wild produce, seeds and flowers. Watch out for ${foes.map(f => MONSTERS.find(m => m.id === f).name.toLowerCase() + 's').join(', ')}.`, msg: 'You find something.' });
});
/* Thievery: heists. You sneak into a building, search its rooms, pick (or force) the locks on anything worth opening, loot it and
   then have to get out again. Everything you take rides in your sack: escape and it's yours, plus a big chunk of xp; get caught and
   you lose the sack.
     rooms    how many rooms each run has (rolled)                lock   lock tier: compare with your lockpick's tier
     guard    how watchful the place is (0-1)                     coins  gold range for a container
   Picking: PICK.base + PICK.perTier per lockpick tier above the lock + a little per Thievery level over the heist's and per Strength
   level. With no lockpick you force it open with Strength alone: much less likely and much louder. A failed attempt may snap the pick.
   Alert rises as you search, loot and fumble locks. Every tick there's a chance (alert x guard) of being spotted; Athletics and
   Thievery lower it. The escape roll at the end is harder the higher the alert, and easier with Athletics. */
const HEIST = { t: { sneak: 6, search: 8, pick: 4, loot: 6, escape: 8 }, stun: 10, tries: 6,   // t: ticks each step takes
  container: .6, loose: .2, full: .75,
  pick: { base: .4, perTier: .12, perLv: .006, perStr: .0015, snap: .25, noise: 5 },
  force: { base: .06, perStr: .0025, perLock: .015, noise: 12 },
  alert: { search: 4, loot: 2, spot: .012, perAth: .004, perLv: .004, maxCut: .65 },
  esc: { base: .6, perAth: .004, perLv: .005, perAlert: .004 },
  xp: { search: .7, pick: 1, loot: .7, escape: 1 } };   // multiples of the tier's normal xp rate for the time spent; `escape` is paid on the whole run's time
const HEISTS = [
  ['cottage', 'Cottage', 5, [2, 3], 0, .25, ['drawer', 'cupboard', 'trunk']],
  ['townhouse', "Merchant's townhouse", 15, [3, 4], 1, .35, ['drawer', 'writing desk', 'chest']],
  ['guildhall', 'Guildhall', 27, [3, 5], 2, .45, ['locker', 'cabinet', 'strongbox']],
  ['bank', 'Counting house', 40, [4, 5], 3, .6, ['deposit box', 'strongbox', 'safe']],
  ['manor', 'Manor house', 54, [4, 6], 5, .65, ['jewellery box', 'chest', 'wall safe']],
  ['castle', 'Castle keep', 68, [5, 7], 6, .8, ['armoury locker', 'treasury chest', 'coffer']],
  ['cathedral', 'Cathedral treasury', 82, [5, 7], 8, .85, ['reliquary', 'offertory box', 'vault']],
  ['royal', 'Royal treasury', 95, [6, 8], 9, 1, ['coffer', 'crown case', 'vault door']]];
HEISTS.forEach(([k, n, lv, rooms, lock, guard, boxes], h) => {
  const i = Math.max(0, TIERS.filter(t => t <= lv).length - 1), c = MARKS[i][2] * 24;
  act('thieving', { id: 'heist_' + k, group: 'Heists', name: `Burgle the ${low(n)}`, lv, ticks: HEIST.t.search, xp: xpOf(i, HEIST.t.search, HEIST.xp.search), out: {}, icon: TOOLMETALS[Math.min(9, lock)][0] + '_lockpick',
    heist: { rooms, lock, guard, boxes, tier: i, coins: [c, c * 2],
      loot: [[GEMS[Math.min(3, Math.floor(h / 2))][0] === 'starstone' ? 'rough_starstone' : 'rough_' + GEMS[Math.min(3, Math.floor(h / 2))][0], 10, 1], [BARS[Math.min(11, i)][0] + '_bar', 14, [1, 3]], [RUNES[Math.min(RUNES.length - 1, i)][0] + '_rune', 12, [5, 15]],
        ['spices', 6, [1, 2]], ['chest_key', 2 + h * .5, 1], [HERBS[i][0] + '_seed', 8, [1, 3]], ...(h >= 2 ? [['silver_bar', 6, [1, 2]]] : []), ...(h >= 4 ? [['gold_bar', 5, [1, 2]]] : [])] },
    desc: `${rooms[0]}-${rooms[1]} rooms · lock tier ${lock + 1} · ${guard >= .8 ? 'heavily guarded' : guard >= .5 ? 'guarded' : 'lightly watched'}. Escape with your sack for a big xp bonus.`, msg: '' });
});
// Thievery: market stalls
add('sweet_bun', 'Sweet bun', 'rations', '#e8c080', 6, 'Fresh from the baker. Heals 4.', { stack: true, heal: 4 });
add('spices', 'Spices', 'dust', '#c0502a', 25, 'Exotic spices for fine cooking.', { stack: true });
[['bakery', 'Baker\'s stall', 5, { sweet_bun: 1 }], ['furs', 'Fur stall', 18, { fox_fur: 1 }], ['silver', 'Silversmith\'s stall', 30, { silver_ore: 2 }],
  ['spice', 'Spice stall', 45, { spices: 1 }], ['gems', 'Gem stall', 60, { rough_peridot: 1 }], ['runes', 'Rune stall', 75, { [RUNES[7][0] + '_rune']: 6 }]].forEach(([k, n, lv, out], j) => {
  const i = TIERS.findIndex(t => t >= lv);
  act('thieving', { id: 'stall_' + k, group: 'Market stalls', name: `Steal from the ${low(n)}`, lv, ticks: 4 + Math.floor(j / 2), xp: xpOf(i, 4 + Math.floor(j / 2), 1.1), out,
    rare: [['chest_key', .006, 1, 'You lift a heavy iron key: a sea chest key!']], fail: .3, failDrop: .015, failMin: .04, stun: 6, failMsg: 'The stall owner spots you! You\'re stunned for a moment.', msg: `You swipe something from the ${low(n)}.` });
});
SKILLS.thieving.actions.forEach(a => { if (!a.group) a.group = 'Pickpocketing'; });
// Athletics: rooftop runs drop marks of grace, used for graceful clothing (Crafting)
add('grace_mark', 'Mark of grace', 'coin', '#5fd08a', 40, 'Left by rooftop runners. Crafters weave them into graceful clothing.', { stack: true });
['Market rooftops', 'Temple spires', 'Harbour cranes', 'Guild towers', 'Palace domes', 'Sky bridges'].forEach((n, j) => {
  const lv = 10 + 15 * j, i = TIERS.findIndex(t => t >= lv);
  act('agility', { id: 'roof' + j, group: 'Rooftop runs', name: n, lv, ticks: 12 + 2 * j, xp: xpOf(i, 12 + 2 * j, 1.15), out: {},
    rare: [['grace_mark', .12 + .02 * j, 1, 'You spot a mark of grace on the rooftop!']], fail: .2, failDrop: .01, failMin: .02, stun: 6, failMsg: 'You slip on a loose tile. Ouch!', msg: 'You finish the rooftop run.' });
});
SKILLS.agility.actions.forEach(a => { if (!a.group) a.group = 'Courses'; });
/* Athletics courses are laps of obstacles.
     - Each obstacle takes an equal share of the lap's time and 1 stamina; at 0 stamina you stop to rest (the Endurance upgrade helps).
     - You can stumble on any obstacle (the lap's fail chance, spread across them): you lose a moment, retry it, and your pace resets.
     - Pace: every clean lap adds AGI.paceStep to your lap xp multiplier, up to AGI.paceMax.
     - Shortcuts: at AGI.shortcuts levels above a course's requirement you learn a shortcut: one obstacle fewer and the lap AGI.cut (10%) quicker (at least 2 obstacles remain). */
const AGI = { paceStep: .03, paceMax: 1.3, shortcuts: [8, 16], cut: .1 };
{ const POOL = ['balance beam', 'rope swing', 'low wall', 'cargo net', 'monkey bars', 'stepping stones', 'narrow ledge', 'zip line', 'gap jump', 'drainpipe', 'tightrope', 'hurdles', 'tunnel crawl', 'climbing wall', 'swinging logs', 'roof gap', 'water jump'];
  SKILLS.agility.actions.filter(a => a.group !== 'Shortcuts').forEach((a, i) => { const n = a.group === 'Courses' ? 4 + Math.floor(i / 3) : 5 + Math.floor((i - COURSES.length) / 2);
    a.obs = Array.from({ length: n }, (_, k) => POOL[(i * 3 + k * 5) % POOL.length]); a.stam = 1; }); }
[['hood', 'Graceful hood', 'hood', 'head', 15], ['top', 'Graceful top', 'body', 'body', 25], ['legs', 'Graceful legs', 'chaps', 'legs', 20],
  ['gloves', 'Graceful gloves', 'gloves', 'hands', 12], ['boots', 'Graceful boots', 'boots', 'feet', 12], ['cape', 'Graceful cape', 'cape', 'cape', 18]].forEach(([k, n, shape, slot, marks], j) => {
  const id = 'graceful_' + k;
  add(id, n, shape, '#3aa06a', 400 * marks / 10, 'Light as a feather: +2% skilling speed.'); wear(id, slot, { spd: 2, def: 1 }, { agility: 40 });
  act('crafting', { id, group: 'Graceful', name: n, lv: 40 + 4 * j, ticks: 6, xp: xpOf(4, 6, 1.4), in: { grace_mark: marks, linen: 10 }, out: { [id]: 1 }, msg: `You stitch the ${low(n)}.` });
});
// Crafting: pottery from clay (Mining). Pie dishes are needed for pies (Cooking).
add('clay_bowl', 'Clay bowl', 'vial', '#b0704a', 12, 'A simple bowl.');
add('pie_dish', 'Pie dish', 'vial', '#c08060', 18, 'Needed to bake pies.', { stack: true });
add('clay_urn', 'Clay urn', 'relic', '#a0603a', 70, 'A fine urn. Collectors pay well.');
add('glazed_vase', 'Glazed vase', 'relic', '#5a8ac0', 260, 'A glazed vase, glass-bright.');
[['clay_bowl', 'Clay bowl', 5, { clay: 2 }], ['pie_dish', 'Pie dish', 15, { clay: 3 }], ['clay_urn', 'Clay urn', 35, { clay: 6 }], ['glazed_vase', 'Glazed vase', 60, { clay: 8, glass: 2 }]].forEach(([id, n, lv, inp]) => {
  const i = TIERS.findIndex(t => t >= lv);
  act('crafting', { id, group: 'Pottery', name: n, lv, ticks: 4, xp: xpOf(i, 4, 1.2), in: inp, out: { [id]: 1 }, msg: `You throw a ${low(n)} on the wheel.` });
});
// Cooking: pies and honey cakes, using pottery (Crafting), foraging (Cultivation), honey (Trapping), spices (Thievery)
add('honey_cake', 'Honey cake', 'rations', '#e8b050', 40, 'Sticky and filling. Heals 16.', { heal: 16 });
act('cooking', { id: 'honey_cake', group: 'Pies & cakes', name: 'Honey cake', lv: 25, ticks: 5, xp: xpOf(3, 5, 1.3), in: { honeycomb: 2, berries: 1 }, out: { honey_cake: 1 }, msg: 'You bake a honey cake.' });
[['mushroom_pie', 'Mushroom pie', 20, 20, { mushroom: 3 }], ['berry_pie', 'Berry pie', 35, 26, { berries: 3, honeycomb: 1 }], ['fish_pie', 'Fish pie', 50, 32, { [FISH[5][0]]: 1, leek: 2 }],
  ['spiced_pie', 'Spiced squash pie', 65, 38, { squash: 2, spices: 1 }], ['truffle_pie', 'Truffle pie', 80, 45, { truffle: 1, kale: 2, mushroom: 2 }],
  ['royal_pie', 'Royal pie', 92, 56, { starfin: 1, dragonfruit: 1, truffle: 1, spices: 1 }]].forEach(([id, n, lv, heal, inp]) => {
  const i = TIERS.findIndex(t => t >= lv);
  add(id, n, 'cooked', '#c88a4a', val(i, 4), `A hearty pie. Heals ${heal}.`, { heal });
  act('cooking', { id, group: 'Pies & cakes', name: n, lv, ticks: 6, xp: xpOf(i, 6, 1.6), in: Object.assign({ pie_dish: 1 }, inp), out: { [id]: 1 },
    fail: .15, failDrop: .01, failOut: { burnt_fish: 1 }, failMsg: 'The pie burns in the oven.', msg: `You bake a ${low(n)}.` });
});
// Apothecary: healing salves from herbs and honey (Trapping)
HERBS.filter((h, i) => i % 2 === 0).forEach(([k, n], j) => {
  const i = j * 2, id = k + '_salve', heal = 8 + 5 * i;
  add(id, `${n} salve`, 'potion', ITEMS[k].color, val(i, 3), `A soothing salve. Heals ${heal}.`, { heal });
  act('herblore', { id, group: 'Salves', name: `${n} salve`, lv: Math.min(99, TIERS[i] + 3), ticks: 4, xp: xpOf(i, 4, 1.3), in: { [k]: 1, honey_glaze: 1 }, out: { [id]: 1 }, msg: `You mix a ${low(n)} salve.` });
});
// Fletching: resin-sealed arrows hit harder (Woodcutting resin)
Object.keys(ITEMS).filter(id => /_arrow$/.test(id) && ITEMS[id].slot === 'ammo').forEach((a, i) => {
  const it = ITEMS[a], id = 'sealed_' + a;
  add(id, `Sealed ${low(it.name)}`, it.shape, it.color, Math.round(it.value * 1.6), 'Resin-sealed for a truer flight.', { stack: true });
  wear(id, 'ammo', { rstr: Math.round(it.stats.rstr * 1.25) }, it.req);
  act('fletching', { id, group: 'Sealed arrows', name: `Sealed ${low(it.name)}`, lv: Math.min(99, ((Object.values(it.req)[0]) || 1) + 4), ticks: 3, xp: xpOf(Math.max(0, TIERS.findIndex(t => t >= (Object.values(it.req)[0] || 1))), 3, 1), in: { [a]: 15, resin: 1 }, out: { [id]: 15 }, msg: 'You seal the arrows with resin.' });
});
// Smithing: studded archer armour (Crafting armour + bars)
SKILLS.crafting.actions.filter(a => a.group === 'Archer armour').forEach(a => {
  const o = Object.keys(a.out)[0], it = ITEMS[o], t = Math.max(0, TIERS.indexOf(Object.values(it.req)[0])), id = 'studded_' + o;
  add(id, `Studded ${low(it.name)}`, it.shape, shade(it.color, -.15), Math.round(it.value * 1.8), 'Archer armour riveted with metal studs.');
  wear(id, it.slot, Object.fromEntries(Object.entries(it.stats).map(([s, v]) => [s, Math.round(v * 1.25)])), it.req);
  act('smithing', { id, group: 'Studded armour', name: `Studded ${low(it.name)}`, lv: Math.min(99, TIERS[t] + 5), ticks: 5, xp: xpOf(t, 5, 1.2), in: { [o]: 1, [BARS[t][0] + '_bar']: 2 }, out: { [id]: 1 }, msg: `You rivet studs into the ${low(it.name)}.` });
});
// Pyrecraft: charcoal (better furnace fuel) and seaweed glass (Fishing)
[0, 3, 6, 9].forEach(i => act('firemaking', { id: 'charcoal' + i, group: 'Charcoal', name: `Burn ${low(WOODS[i][1])} charcoal`, lv: TIERS[i], ticks: 6, xp: xpOf(i, 6, 1.1), in: { [logId(i)]: 2 }, out: { charcoal: 2 + Math.floor(i / 3) }, msg: 'You bank the kiln and make charcoal.' }));
act('firemaking', { id: 'seaweed_glass', group: 'Glass', name: 'Seaweed glass', lv: 20, ticks: 4, xp: xpOf(2, 4, 1), in: { sand: 1, seaweed: 1 }, out: { glass: 2 }, msg: 'The seaweed ash helps the sand melt into extra glass.' });
// Starlore: bottled wisps (glass from Pyrecraft); Runebinding: talismans (gems from Mining). Both go into new Invocation pouches.
[0, 2, 4, 6, 8, 10].forEach((i, j) => {
  add('wisp_' + j, `Bottled ${low(ITEMS['starlight_' + i].name)}`, 'vial', ITEMS['starlight_' + i].color, val(i, 4), 'A glowing wisp in a jar. Summoners bind these into pouches.', { stack: true });
  act('divination', { id: 'wisp_' + j, group: 'Bottled wisps', name: `Bottle ${low(ITEMS['starlight_' + i].name)}`, lv: Math.min(99, TIERS[i] + 3), ticks: 5, xp: xpOf(i, 5, 1.3), in: { ['starlight_' + i]: 15, glass: 1 }, out: { ['wisp_' + j]: 1 }, msg: 'You coax a wisp into the jar.' });
  const r = RUNES[Math.min(11, i + 1)], g = GEMS[Math.min(3, Math.floor(j / 2))][0];
  add('talisman_' + j, `${r[1]} talisman`, 'charm', r[2], val(i, 4), `Hums with ${low(r[1])} magic. Summoners bind these into pouches.`, { stack: true });
  act('runecrafting', { id: 'talisman_' + j, group: 'Talismans', name: `${r[1]} talisman`, lv: Math.min(99, TIERS[i] + 4), ticks: 5, xp: xpOf(i, 5, 1.4), in: { runestone: 1, [r[0] + '_rune']: 10, ['rough_' + g]: 1 }, out: { ['talisman_' + j]: 1 }, msg: `You etch a ${low(r[1])} talisman.` });
});
// Invocation: six more familiars for production skills
[['Hearth spirit', '#ff9a4a', { skill: 'cooking', speed: .12 }, '+12% Cooking speed'], ['Weaver spider', '#8a6aa0', { skill: 'crafting', speed: .12 }, '+12% Crafting speed'],
  ['Featherling', '#c0e0a0', { skill: 'fletching', speed: .14 }, '+14% Fletching speed'], ['Mire toad', '#6a9a3a', { skill: 'herblore', speed: .14 }, '+14% Apothecary speed'],
  ['Rune wisp', '#9a7ae0', { skill: 'runecrafting', speed: .16 }, '+16% Runebinding speed'], ['Timber golem', '#a07040', { skill: 'construction', speed: .16 }, '+16% Building speed']].forEach(([n, c, fx, desc], j) => {
  const i = j * 2 + 1, id = 'pouch_' + (12 + j);
  add(id, `${n} pouch`, 'pouch', c, val(i, 3.5), `Summon a ${low(n)} for 30 minutes: ${desc}. Needs Invocation ${Math.min(99, TIERS[i] + 2)}.`, { stack: true, fam: Object.assign({ name: n, lv: Math.min(99, TIERS[i] + 2), desc, sxp: xpOf(i, 2, .6) }, fx) });
  act('summoning', { id, group: 'Crafting pouches', name: `${n} pouch`, lv: Math.min(99, TIERS[i] + 2), ticks: 4, xp: xpOf(i, 4, 2.3), in: { [charmOf(i)]: 1, ['wisp_' + j]: 1, ['talisman_' + j]: 1, linen: 1 }, out: { [id]: 1 }, msg: `You bind a ${low(n)} pouch.` });
});
// Excavation: restore antiques from relic shards and materials from other skills
[['Restored chalice', 10, { relic_shard: 30, bronze_bar: 2 }], ['Restored tapestry', 25, { relic_shard: 60, linen: 15 }], ['Restored reliquary', 40, { relic_shard: 100, plank_4: 4, silver_bar: 2 }],
  ['Restored astrolabe', 55, { relic_shard: 150, gold_bar: 3, glass: 4 }], ['Restored crown', 70, { relic_shard: 220, gold_bar: 5, amethyst: 1 }], ['Restored star-map', 85, { relic_shard: 300, starlight_10: 40, linen: 20 }]].forEach(([n, lv, inp], j) => {
  const i = TIERS.findIndex(t => t >= lv), id = 'antique_' + j;
  add(id, n, 'artifact', ['#b8823d', '#a04a3a', '#c2c8d0', '#e8b923', '#e8d070', '#b9c8ff'][j], val(i, 30), 'A carefully restored antique. Museums and collectors pay handsomely.');
  act('archaeology', { id, group: 'Restoration', name: n, lv, ticks: 10, xp: xpOf(i, 10, 1.5), in: inp, out: { [id]: 1 }, msg: `You finish restoring the ${low(n.replace('Restored ', ''))}.` });
});
// Prayer: offer bones with ashes (Pyrecraft) at the altar for far more xp than burying
// Prayer: offer bones or ashes at the altar (either, not both) for far more xp than burying.
// Burn a bundle of clean herbs on the altar to make offerings give 1.5x xp while it smoulders (better herbs last longer).
BONES.forEach(([b], i) => act('prayer', { id: 'offer_' + b, group: 'Altar offerings', name: `Offer ${low(ITEMS[b].name)}`, lv: TIERS[i], ticks: 4, xp: xpOf(i, 4, 1.8), in: { [b]: 1 }, out: {}, pp: 2, icon: b, offering: true, msg: 'The altar flares as you make your offering.' }));
act('prayer', { id: 'offer_ashes', group: 'Altar offerings', name: 'Offer ashes', lv: 1, ticks: 3, xp: xpOf(0, 3, 1.6), in: { ashes: 1 }, out: {}, pp: 1, icon: 'ashes', offering: true, msg: 'You scatter the ashes on the altar.' });
const ALTAR = { mult: 1.5, herbs: 5, relight: .1, max: 3600 / .6 };   // max: herb smoke stacks up to an hour
HERBS.forEach(([k, n], i) => act('prayer', { id: 'altar_' + k, group: 'Altar herbs', name: `Burn ${low(n)} on the altar`, lv: TIERS[i], ticks: 4, xp: xpOf(i, 4, .6), in: { [k]: ALTAR.herbs }, out: {}, icon: k,
  altar: (10 + 5 * i) * 100, desc: `Adds ${Math.min(60, 10 + 5 * i)} minutes in which offerings give ${ALTAR.mult}x xp. Keep burning herbs to stack it, up to an hour.`, msg: `Fragrant ${low(n)} smoke curls up from the altar.` }));
SKILLS.prayer.actions[0].group = 'Shrine';

/* ======================= MAGIC: SKILLING SPELLS =======================
   A standard spellbook of non-combat spells. Each cast uses runes, gives Magic xp, and some also train the skill they help. */
const R_ = k => k + '_rune', mxp = (lv, ticks, m = 1.2) => xpOf(Math.max(0, TIERS.findIndex(t => t >= lv)), ticks, m);
add('banana', 'Banana', 'veg', '#f0d040', 2, 'Conjured from bones. Heals 2.', { stack: true, heal: 2 });
add('peach', 'Peach', 'veg', '#f0a070', 6, 'Conjured from bones. Heals 8.', { stack: true, heal: 8 });
act('magic', { id: 'bones_bananas', group: 'Conversion', name: 'Bone Orchard', lv: 15, ticks: 3, xp: mxp(15, 3), in: { bones: 10, [R_('stone')]: 2, [R_('tide')]: 2, [R_('life')]: 1 }, out: { banana: 10 }, msg: 'The bones ripen into bananas.' });
act('magic', { id: 'bones_peaches', group: 'Conversion', name: 'Bone Grove', lv: 60, ticks: 3, xp: mxp(60, 3), in: { bones: 10, [R_('stone')]: 4, [R_('tide')]: 4, [R_('life')]: 2 }, out: { peach: 10 }, msg: 'The bones ripen into peaches.' });
act('magic', { id: 'humidify', group: 'Conversion', name: 'Rainfall', lv: 68, ticks: 3, xp: mxp(68, 3), in: { vial: 10, [R_('tide')]: 3, [R_('flame')]: 1, [R_('star')]: 1 }, out: { vial_water: 10 }, msg: 'Water beads inside the empty vials.' });
act('magic', { id: 'spin_flax', group: 'Conversion', name: 'Loomwind', lv: 76, ticks: 3, xp: mxp(76, 3), in: { flax: 10, [R_('wind')]: 5, [R_('star')]: 1 }, out: { linen: 5 }, xpAlso: { crafting: 15 }, msg: 'The flax spins itself into linen.' });
WOODS.forEach(([k, n], i) => act('magic', { id: 'plank_make_' + i, group: 'Shape Timber', name: `Shape Timber: ${low(n)}`, lv: Math.min(99, 86 + Math.floor(i / 2)), ticks: 2, xp: mxp(86, 2),
  in: { [logId(i)]: 1, [R_('stone')]: 15, [R_('star')]: 1 }, out: { ['plank_' + i]: 1 }, xpAlso: { construction: Math.round(xpOf(i, 3, .7) * .5) }, msg: 'The log reshapes into a plank.' }));
BARS.forEach(([k, n, c, i, inp]) => act('magic', { id: 'superheat_' + k, group: 'Forgefire', name: `Forgefire: ${low(n)}`, lv: Math.max(43, TIERS[i]), ticks: 3, xp: mxp(Math.max(43, TIERS[i]), 3),
  in: Object.assign({}, inp, { [R_('flame')]: 4, [R_('life')]: 1 }), out: { [k + '_bar']: 1 }, xpAlso: { smithing: xpOf(i, 4, 1.1) }, msg: `The ore melts into a ${low(n)} bar in your hand.` }));
// Original spells (0.29), spread across the levels, each feeding another skill.
act('magic', { id: 'ember_kiss', group: 'Elemental craft', name: 'Ember Kiss', lv: 3, ticks: 3, xp: mxp(3, 3), in: { pine_logs: 1, [R_('flame')]: 1 }, out: { charcoal: 1 }, xpAlso: { firemaking: 6 }, desc: 'Smoulders a log straight into charcoal.', msg: 'The log blackens into charcoal under your hand.' });
act('magic', { id: 'kiln_breath', group: 'Elemental craft', name: 'Kiln Breath', lv: 10, ticks: 3, xp: mxp(10, 3), in: { clay: 2, [R_('flame')]: 1, [R_('stone')]: 1 }, out: { brick: 1 }, xpAlso: { firemaking: 8 }, desc: 'Fires clay into a brick without a kiln.', msg: 'The clay hardens into a brick.' });
TOOLMETALS.forEach(([k], i) => act('magic', { id: 'edge_etch_' + k, group: 'Edge Etching', name: `Edge Etching: ${k}`, lv: Math.max(25, TIERS[i]), ticks: 3, xp: mxp(Math.max(25, TIERS[i]), 3), in: { [k + '_bar']: 1, [R_('stone')]: 3, [R_('wind')]: 1 }, out: { [k + '_arrowheads']: 20 }, xpAlso: { fletching: Math.round(xpOf(i, 3, .6)) }, desc: 'Cuts a bar into arrowheads: a third more than the anvil.', msg: 'Wind and stone carve the bar into arrowheads.' }));
act('magic', { id: 'quicken_soil', group: 'Elemental craft', name: 'Quicken Soil', lv: 32, ticks: 3, xp: mxp(32, 3), in: { compost: 2, [R_('life')]: 2, [R_('stone')]: 2 }, out: { rich_compost: 1 }, xpAlso: { farming: 30 }, desc: 'Turns ordinary compost rich.', msg: 'The compost darkens and steams.' });
act('magic', { id: 'glassfire', group: 'Elemental craft', name: 'Glassfire', lv: 38, ticks: 3, xp: mxp(38, 3), in: { sand: 3, [R_('flame')]: 3, [R_('wind')]: 1 }, out: { glass: 3 }, xpAlso: { crafting: 30 }, desc: 'Melts sand into glass, no ashes needed.', msg: 'The sand runs and sets into glass.' });
act('magic', { id: 'tideturn', group: 'Elemental craft', name: 'Tideturn Bait', lv: 48, ticks: 3, xp: mxp(48, 3), in: { raw_silverfry: 2, [R_('tide')]: 2 }, out: { cut_bait: 8 }, xpAlso: { fishing: 40 }, desc: 'Stretches two small fish into a lot of bait.', msg: 'The fish come apart into bait.' });
GEMS.forEach(([k, n], g) => act('magic', { id: 'gemsight_' + k, group: 'Gemsight', name: `Gemsight: ${low(n)}`, lv: [58, 66, 74, 86][g], ticks: 3, xp: mxp([58, 66, 74, 86][g], 3), in: { ['rough_' + k]: 1, [R_('light')]: 2, [R_('stone')]: 2 }, out: { [k]: 1 }, xpAlso: { crafting: Math.round(xpOf(g * 3, 3, .5)) }, desc: 'Cuts a gem by sight alone. Never slips, never flawless.', msg: 'The stone falls away from the gem.' }));
GEMS.slice(2).forEach(([k, n], g) => act('magic', { id: 'brinesight_' + k, group: 'Gemsight', name: `Brinesight: ${low(n)}`, lv: [78, 90][g], ticks: 4, xp: Math.round(mxp([78, 90][g], 4) * 1.3), in: { ['rough_' + k]: 1, brine_crystal: 1, [R_('light')]: 3, [R_('tide')]: 3 }, out: { [k]: 2 }, xpAlso: { crafting: Math.round(xpOf((g + 2) * 3, 3, .5)) }, desc: 'The brine splits the rough gem into two cut gems.', msg: `The brine crystal splits the ${low(n)} cleanly in two.` }));
act('magic', { id: 'ward_weave', group: 'Elemental craft', name: 'Ward Weave', lv: 80, ticks: 3, xp: mxp(80, 3), in: { linen: 5, [R_('shadow')]: 2, [R_('light')]: 2 }, out: { upholstery: 1 }, xpAlso: { construction: 120 }, desc: 'Weaves linen into upholstery.', msg: 'The linen folds itself into padding.' });
act('magic', { id: 'starloam', group: 'Elemental craft', name: 'Starloam Blessing', lv: 88, ticks: 4, xp: mxp(88, 4), in: { compost: 5, stardust: 5, [R_('star')]: 2 }, out: { star_compost: 1 }, xpAlso: { farming: 200 }, desc: 'Turns compost into starloam.', msg: 'Starlight sinks into the soil.' });
act('magic', { id: 'gilding', group: 'Elemental craft', name: 'Gilding', lv: 95, ticks: 3, xp: mxp(95, 3), in: { gold_bar: 1, [R_('light')]: 4, [R_('primal')]: 1 }, out: { gold_leaf: 4 }, xpAlso: { crafting: 200 }, desc: 'Beats a gold bar into twice the gold leaf an anvil gets.', msg: 'The bar thins into shining leaf.' });
// Alchemy turns any item into gold: choose the item on the Magic screen
act('magic', { id: 'low_alch', group: 'Alchemy', name: 'Lesser Transmute', lv: 21, ticks: 3, xp: mxp(21, 3, 1.1), in: { [R_('flame')]: 3, [R_('star')]: 1 }, out: {}, alch: .5, desc: 'Turns your chosen item into gold: half its value. Mostly a way to train Magic.', msg: 'The item turns to gold.' });
act('magic', { id: 'high_alch', group: 'Alchemy', name: 'Greater Transmute', lv: 55, ticks: 3, xp: mxp(55, 3, 1.3), in: { [R_('flame')]: 5, [R_('star')]: 1 }, out: {}, alch: .8, desc: 'Turns your chosen item into 80% of its value in gold. Trains Magic quickly.', msg: 'The item turns to gold.' });
{ const order = ['Conversion', 'Alchemy', 'Superheat Item', 'Plank Make']; SKILLS.magic.actions.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || a.lv - b.lv); }

/* ======================= CRAFTING: CAPES ======================= */
// Fur and feather capes (Trapping materials + linen), a tier every 9 levels.
['Hare-fur cape', 'Feathered cape', 'Fox-fur cape', 'Boar-hide cape', 'Stag-hide cape', 'Lynx-pelt cape', 'Wolf-pelt cape', 'Bear-hide cape',
  'Griffin-feather cape', 'Basilisk-scale cape', 'Wyvern-scale cape', 'Phoenix-feather cape'].forEach((n, i) => {
  const mat = BEASTS[i][3], id = 'cape_t' + i, q = mat === 'feather' ? 20 : 3 + Math.floor(i / 2);
  add(id, n, 'cape', ITEMS[mat].color, val(i, 6), 'A warm cape for any adventurer.');
  wear(id, 'cape', { def: 2 + 3 * i, acc: 1 + i, racc: 1 + i, macc: 1 + i }, { defence: TIERS[i] });
  act('crafting', { id, group: 'Capes', name: n, lv: TIERS[i], ticks: 5, xp: xpOf(i, 5, 1.3), in: { [mat]: q, linen: 4 + i }, out: { [id]: 1 }, msg: `You sew a ${low(n)}.` });
});
/* ======================= GUILDS ======================= */
// Expert areas that open at level 50 in a skill. The same resources, with much better rare-drop chances and a little more xp.
// Hired workers aren't allowed in.
const GUILD = { lv: 50, rare: 2.5, xp: 1.1, artefact: 2 };
const GUILDS = { mining: "Miners' Guild", woodcutting: "Woodcutters' Lodge", fishing: "Fishers' Guild", hunter: "Hunters' Lodge", divination: 'Hall of Stars',
  archaeology: "Diggers' Guild", thieving: "Rogues' Den" };
for (const k in GUILDS) {
  const src = SKILLS[k].actions.filter(a => a.lv >= GUILD.lv - 9 && !a.in && !a.once && !a.group?.startsWith('Fishing gear'));
  for (const a of src) SKILLS[k].actions.push(Object.assign({}, a, { id: 'g_' + a.id, group: GUILDS[k], guild: true, lv: Math.max(GUILD.lv, a.lv), xp: Math.round(a.xp * GUILD.xp * 10) / 10,
    rare: (a.rare || []).map(([id, ch, q, note]) => [id, Math.min(.5, ch * GUILD.rare), q, note]), name: a.name.replace(/^[A-Z][a-z]+ \(.*?\): /, '') }));
}


/* ======================= QUESTS ======================= */
// Steps: lv {skill, lv} · items {items: {id: n}} handed in · kill {mon, n} after starting the step · delve {i} clear a ruin
// after starting the step · total {n} total level · stat {key, n}. Rewards: xp, gold, items, qp, perk (permanent), unlock (a skill).
const QUESTS = [
  { id: 'spark', name: 'A Spark in the Dark', giver: 'Old Tamsin, the smith', story: 'The village forge has gone cold. Tamsin needs ore, then bars, to get it roaring again.',
    steps: [{ t: 'lv', skill: 'mining', lv: 5, text: 'Train Mining to level 5.' }, { t: 'items', items: { copper_ore: 10, tin_ore: 10 }, text: 'Bring Tamsin 10 copper ore and 10 tin ore.' },
      { t: 'items', items: { bronze_bar: 5 }, text: 'Smelt and hand over 5 bronze bars.' }],
    reward: { xp: { mining: 600, smithing: 600 }, gold: 1500, qp: 1 } },
  { id: 'woodsman', name: "The Woodsman's Debt", giver: 'Bram the woodsman', story: "Bram owes the sawmill a cartload of timber and his back has given out.",
    steps: [{ t: 'lv', skill: 'woodcutting', lv: 10, text: 'Train Woodcutting to level 10.' }, { t: 'items', items: { [logId(0)]: 30 }, text: `Bring 30 ${low(logName(0))}.` },
      { t: 'items', items: { plank_0: 10 }, text: 'Saw and hand over 10 pine planks.' }],
    reward: { xp: { woodcutting: 1500, construction: 1000 }, gold: 2000, qp: 1 } },
  { id: 'goblins', name: 'Goblin Trouble', giver: 'Captain Hale', after: ['spark'], story: 'Bog goblins raid the road, and bandits pick off whoever they miss.',
    steps: [{ t: 'kill', mon: 'goblin', n: 20, text: 'Defeat 20 bog goblins.' }, { t: 'kill', mon: 'bandit', n: 10, text: 'Defeat 10 highway brigands.' }],
    reward: { xp: { attack: 2500, strength: 2500, defence: 2500 }, gold: 5000, qp: 2 } },
  { id: 'folly', name: "Fisher's Folly", giver: 'Nell of the docks', after: ['woodsman'], story: "Nell promised a feast to the harbour guild and her nets came up empty.",
    steps: [{ t: 'lv', skill: 'fishing', lv: 20, text: 'Train Fishing to level 20.' }, { t: 'lv', skill: 'cooking', lv: 15, text: 'Train Cooking to level 15.' },
      { t: 'items', items: { [FISH[1][0]]: 25 }, text: `Cook and hand over 25 ${low(ITEMS[FISH[1][0]].name)}.` }],
    reward: { xp: { fishing: 3000, cooking: 3000 }, items: { lifeward: 1 }, qp: 1 } },
  { id: 'stars', name: 'Stars Beneath', giver: 'Seer Ilva', story: 'Ilva has seen fallen starlight pooling where it should not. She needs some to read it.',
    steps: [{ t: 'lv', skill: 'divination', lv: 20, text: 'Train Starlore to level 20.' }, { t: 'items', items: { starlight_2: 50 }, text: 'Bring Ilva 50 tier 3 starlight.' }],
    reward: { xp: { divination: 4000 }, gold: 4000, qp: 1, perk: { rare: .02 }, perkText: '+2% rare finds' } },
  { id: 'cellar', name: 'The Drowned Abbot', giver: 'Innkeeper Dorn', after: ['goblins'], story: "Dorn's brother went to pray at the flooded crypt on the coast and never came back. The monks say the old abbot still holds services down there.",
    steps: [{ t: 'delve', i: 2, text: 'Clear the flooded crypt (Delving).' }],
    reward: { xp: { dungeoneering: 3000 }, gold: 6000, qp: 2 } },
  { id: 'gambit', name: "The Merchant's Gambit", giver: 'Sela Goldhand', story: 'Sela bets you can\'t turn a profit at the market. Prove her wrong.',
    steps: [{ t: 'stat', key: 'mkTrades', n: 10, text: 'Make 10 trades at the market.' }, { t: 'stat', key: 'mkEarned', n: 50000, text: 'Earn 50,000 gold selling at the market.' }],
    reward: { gold: 25000, qp: 2, perk: { slots: 20 }, perkText: '+20 bank slots' } }];
const QUEST = Object.fromEntries(QUESTS.map(q => [q.id, q]));

/* ======================= PETS ======================= */
// One pet per non-combat skill (a rare roll whenever you finish an action, more likely on slower actions)
// and one per Delving boss (a roll on each clear). Pets aren't bank items: they live in your menagerie.
// Each skill pet gives +3% xp in its skill; each boss pet gives +1% damage.
const PET = { skillRate: 1 / 400000, bossRate: 1 / 150 }; // skill: per action tick spent; boss: per clear
const PETS = [];
const PET_ROWS = {
  summoning: ['Wisp', 'wraith', '#9fe0ff'], woodcutting: ['Barkling', 'critter', '#7a5a2a'], mining: ['Pebble', 'giant', '#8a8a90'],
  fishing: ['Finn', 'critter', '#3a8ad0'], hunter: ['Kit', 'critter', '#c88a3a'], farming: ['Sprout', 'critter', '#5fbf3a'],
  thieving: ['Pickpaw', 'critter', '#5a4a6a'], agility: ['Skipper', 'critter', '#e0c04a'], divination: ['Glimmer', 'wraith', '#f0e080'],
  archaeology: ['Dusty', 'critter', '#b89a6a'], sailing: ['Gull', 'critter', '#e8e8f0'], firemaking: ['Cinder', 'dragon', '#e05a1a'],
  cooking: ['Crumb', 'critter', '#d8a050'], smithing: ['Anvil', 'giant', '#606878'], fletching: ['Quill', 'critter', '#a0c060'],
  crafting: ['Thimble', 'humanoid', '#c070a0'], herblore: ['Toadstool', 'critter', '#6a9a3a'], runecrafting: ['Runelet', 'wraith', '#7a5ae0'],
  construction: ['Nailbiter', 'humanoid', '#a07040'], invention: ['Cogsworth', 'giant', '#c0a040'], prayer: ['Halo', 'wraith', '#ffffff'] };
for (const k in PET_ROWS) { const [n, kind, color] = PET_ROWS[k]; PETS.push({ id: 'pet_' + k, name: n, kind, color, skill: k, perk: { xp: { [k]: .03 } }, desc: `+3% ${SKILLS[k].name} xp` }); }
BOSSES.forEach((b, i) => PETS.push({ id: 'pet_boss' + i, name: `Little ${b.name.replace(/^The /, '')}`, kind: b.kind, color: b.color, boss: i, perk: { dmg: .01 }, desc: '+1% damage' }));
PETS.forEach(p => add(p.id, p.name, 'charm', p.color, 0, `A pet. ${p.desc}.`, { pet: p }));

/* ======================= COLLECTION LOG ======================= */
// Rare and unique finds, grouped. Anything with a 1-in-20 or rarer chance counts.
/* ======================= TREASURE TRAILS =======================
   Clue scrolls turn up while skilling and fighting. Each one starts a trail of steps (gather or make something,
   defeat a monster, travel somewhere, dig at a spot, or bring an item); the last step gives a reward casket.
   One trail of each tier at a time. */
const CLUE = { tiers: ['Easy', 'Medium', 'Hard', 'Elite', 'Master'], cols: ['#7ac83a', '#5a9ad8', '#b05ad0', '#e0b030', '#e0402a'],
  steps: [[2, 3], [3, 4], [4, 5], [5, 6], [6, 8]], skillCh: 1 / 1500, killCh: 1 / 150, masterFromElite: .05,
  tierOf: i => i < 3 ? 0 : i < 6 ? 1 : i < 9 ? 2 : i < 11 ? 3 : 4,
  actN: t => [15, 25, 40, 60, 90][t], killN: t => [5, 8, 12, 18, 25][t],
  rolls: [2, 3, 4, 5, 6], coins: t => [[100, 600], [500, 2500], [2500, 9000], [9000, 30000], [25000, 90000]][t], uniq: [1 / 30, 1 / 40, 1 / 55, 1 / 70, 1 / 90] };
CLUE.tiers.forEach((n, t) => {
  add('clue_' + t, `Clue scroll (${n.toLowerCase()})`, 'sign', CLUE.cols[t], 0, 'A riddle on old paper. Its trail is in Journal › Treasure trails.');
  add('casket_' + t, `Reward casket (${n.toLowerCase()})`, 'chest', shade(CLUE.cols[t], -.2), 0, 'The end of a treasure trail. Open it from your bank.', { casket: t });
});
// trail-only rewards: [id, name, shape, slot, stats, tier]
const TRAIL_UNIQ = [
  ['tt_boots_0', "Wayfarer's boots", 'boots', 'feet', { def: 2, spd: 1 }, 0], ['tt_hat_0', "Pilgrim's hat", 'hood', 'head', { def: 2, xpb: 1 }, 0], ['tt_cape_0', "Wanderer's cape", 'cape', 'cape', { def: 2, spd: 1 }, 0],
  ['tt_boots_1', 'Pathfinder boots', 'boots', 'feet', { def: 4, racc: 5 }, 1], ['tt_mono_1', "Cartographer's monocle", 'crown', 'head', { acc: 4, racc: 4, macc: 4 }, 1], ['tt_sash_1', "Treasure hunter's sash", 'cape', 'cape', { def: 3, spd: 2 }, 1],
  ['tt_gloves_2', "Seeker's gloves", 'gloves', 'hands', { acc: 6, def: 5 }, 2], ['tt_hat_2', 'Feathered tricorn', 'hood', 'head', { racc: 8, rstr: 3, def: 4 }, 2], ['tt_amulet_2', 'Compass amulet', 'amulet', 'neck', { acc: 5, def: 4, spd: 2 }, 2],
  ['tt_crown_3', "Explorer's circlet", 'crown', 'head', { def: 8, acc: 6, macc: 8 }, 3], ['tt_ring_3', 'Ring of the long road', 'ring', 'ring', { acc: 6, str: 4, spd: 2 }, 3], ['tt_cape_3', 'Gilded mantle', 'cape', 'cape', { def: 8, str: 3, xpb: 1 }, 3],
  ['tt_boots_4', 'Starlit treads', 'boots', 'feet', { def: 10, spd: 3 }, 4], ['tt_cape_4', "Runefinder's cape", 'cape', 'cape', { def: 12, str: 6, xpb: 2 }, 4], ['tt_amulet_4', "Master's sextant", 'amulet', 'neck', { acc: 10, def: 8, spd: 3, xpb: 1 }, 4]];
TRAIL_UNIQ.forEach(([id, n, shape, slot, stats, t], j) => { add(id, n, shape, shade(CLUE.cols[t], .15 * (j % 3)), [400, 1500, 5000, 15000, 40000][t], `A treasure trail reward (${CLUE.tiers[t].toLowerCase()}).`, { trail: t }); wear(id, slot, stats, {}); });
const CLOG = [];
{
  const rareOf = list => (list || []).filter(r => r[1] <= .05 && r[0] !== 'coins').map(r => r[0]);
  const uniq = a => [...new Set(a)].filter(id => ITEMS[id]);
  CLOG.push({ id: 'monsters', name: 'Monster drops', items: uniq(MONSTERS.filter(m => !m.bounty).flatMap(m => rareOf(m.drops))) });
  CLOG.push({ id: 'bounty', name: 'Bounty trophies', items: uniq(MONSTERS.filter(m => m.bounty).map(m => m.drops[0][0])) });
  CLOG.push({ id: 'delving', name: 'Delving', items: uniq(SKILLS.dungeoneering.actions.flatMap(a => rareOf(a.rare)).concat(Object.values(BOSS_UNIQUE))) });
  CLOG.push({ id: 'sea', name: 'Sea legends', items: SEA_LEGENDS.map(l => l.drop) });
  CLOG.push({ id: 'gathering', name: 'Gathering finds', items: uniq(Object.keys(GATHER).flatMap(k => SKILLS[k].actions.flatMap(a => rareOf(a.rare).concat(a.loot ? a.loot.map(l => l[0]) : [])))) });
  CLOG.push({ id: 'skilling', name: 'Other skilling finds', items: uniq(SKILL_ORDER.filter(k => !GATHER[k] && k !== 'dungeoneering').flatMap(k => SKILLS[k].actions.flatMap(a => rareOf(a.rare)))) });
  CLOG.push({ id: 'pets', name: 'Pets', items: PETS.map(p => p.id) });
  CLOG.push({ id: 'trails', name: 'Treasure trails', items: TRAIL_UNIQ.map(u => u[0]) });
}
const CLOG_IDS = new Set(CLOG.flatMap(c => c.items));

/* ======================= ACHIEVEMENTS ======================= */
// test(A) gets helpers from the engine: L(skill), total(), kills(), killsOf(id), clears(), maxDepth(), logged(), logTotal, pets(), gold(), st (stats), up(id)
const ACHIEVEMENTS = [];
const ach = (id, group, name, desc, pts, test) => ACHIEVEMENTS.push({ id, group, name, desc, pts, test });
SKILL_ORDER.forEach(k => {
  ach('lv50_' + k, 'Skills', `Adept ${SKILLS[k].name.toLowerCase()}`, `Reach level 50 in ${SKILLS[k].name}.`, 2, A => A.L(k) >= 50);
  ach('lv99_' + k, 'Skills', `Master ${SKILLS[k].name.toLowerCase()}`, `Reach level 99 in ${SKILLS[k].name}.`, 5, A => A.L(k) >= 99);
});
[[250, 2], [500, 3], [1000, 5], [1500, 6], [2000, 8], [2500, 10], [SKILL_ORDER.length * 99, 20]].forEach(([n, p]) =>
  ach('total' + n, 'Skills', `Total level ${n}`, `Reach a total level of ${n}.`, p, A => A.total() >= n));
[[100, 2], [1000, 4], [10000, 8]].forEach(([n, p]) => ach('kills' + n, 'Combat', `${n.toLocaleString('en-US')} kills`, `Defeat ${n.toLocaleString('en-US')} monsters.`, p, A => A.kills() >= n));
MONSTERS.filter(m => m.bounty).forEach(m => ach('bounty_' + m.id, 'Combat', `Hunted: ${m.name}`, `Defeat the ${m.name.toLowerCase()}.`, 3, A => A.killsOf(m.id) > 0));
BOSSES.forEach((b, i) => ach('delve_' + i, 'Delving', `Felled: ${b.name.replace(/^The /, '')}`, `Clear the ${SKILLS.dungeoneering.actions[i].name.toLowerCase()}.`, 3, A => A.depth(i) > 0));
[[5, 4], [10, 8], [20, 12]].forEach(([d, p]) => ach('depth' + d, 'Delving', `Deep delver ${d}`, `Reach depth ${d} in any ruin.`, p, A => A.maxDepth() >= d));
[[10, 2], [50, 5], [100, 8]].forEach(([n, p]) => ach('clog' + n, 'Collection', `Collector ${n}`, `Log ${n} different rare finds.`, p, A => A.logged() >= n));
ach('clog_all', 'Collection', 'Completionist', 'Log every rare find in the collection log.', 25, A => A.logged() >= A.logTotal);
[[1, 3], [5, 6], [10, 10], [PETS.length, 25]].forEach(([n, p]) => ach('pets' + n, 'Collection', n === PETS.length ? 'Zookeeper' : `${n} pet${n > 1 ? 's' : ''}`, n === PETS.length ? 'Own every pet.' : `Own ${n} pet${n > 1 ? 's' : ''}.`, p, A => A.pets() >= n));
[[100000, 2], [1000000, 5], [10000000, 10]].forEach(([n, p]) => ach('gold' + n, 'Wealth', `${n >= 1e6 ? n / 1e6 + 'M' : n / 1e3 + 'K'} gold`, `Have ${n.toLocaleString('en-US')} gold at once.`, p, A => A.gold() >= n));
ach('trade1', 'Wealth', 'Open for business', 'Make your first trade at the market.', 1, A => (A.st.mkTrades || 0) > 0);
[[100000, 3], [1000000, 6]].forEach(([n, p]) => ach('mk' + n, 'Wealth', `Merchant ${n >= 1e6 ? '1M' : '100K'}`, `Earn ${n.toLocaleString('en-US')} gold selling at the market.`, p, A => (A.st.mkEarned || 0) >= n));
ach('up_first', 'Upgrades', 'Home improvement', 'Build your first skill upgrade.', 2, A => A.upgrades() > 0);
ach('up_max', 'Upgrades', 'Top of the line', 'Fully upgrade any skill upgrade.', 6, A => A.maxedUpgrades() > 0);
ach('quest1', 'Quests', 'Adventurer', 'Complete your first quest.', 2, A => A.quests() >= 1);
ach('questall', 'Quests', 'Legend of the realm', 'Complete every quest.', 15, A => A.quests() >= QUESTS.length);
ach('made10k', 'Skills', 'Busy hands', 'Finish 10,000 skilling actions.', 4, A => (A.st.made || 0) >= 10000);
[[1, 'tt1', 'Treasure hunter', 'Finish a treasure trail.', 2], [25, 'tt25', 'Trail regular', 'Finish 25 treasure trails.', 5], [100, 'tt100', 'X marks the spot', 'Finish 100 treasure trails.', 10]]
  .forEach(([n, id, nm, d, p]) => ach(id, 'Treasure trails', nm, d, p, A => Object.values(A.st.clues || {}).reduce((a, b) => a + b, 0) >= n));
ach('tt_master', 'Treasure trails', 'Master of riddles', 'Finish a master treasure trail.', 8, A => ((A.st.clues || {})[4] || 0) >= 1);
ach('lone_1000', 'Game modes', 'Self-made', 'Reach total level 1,000 as a Lone Keeper (or Last Ember).', 6, A => !!A.mode() && A.total() >= 1000);
ach('ember_1500', 'Game modes', 'The ember still burns', 'Reach total level 1,500 in Last Ember mode without ever being knocked out.', 12, A => A.mode() === 'ember' && A.total() >= 1500);
// secret achievements: shown as "Secret achievement" until unlocked (and hidden on Steam)
[['sec_burnt', 'Charcoal chef', 'Collect 5,000 burnt food.', 5, A => (A.st.burnt || 0) >= 5000], ['sec_owl', 'Night owl', 'Be busy at 3 in the morning.', 2, A => A.hour() === 3 && A.busy()],
  ['sec_hoard', "Dragon's hoard", 'Hold 1,000,000 of a single item (gold doesn\'t count).', 5, A => A.bankMax() >= 1e6], ['sec_slip', 'Butterfingers', 'Stumble 1,000 times in Athletics.', 3, A => (A.st.slips || 0) >= 1000]]
  .forEach(([id, n, d, p, t]) => { ach(id, 'Secrets', n, d, p, t); ACHIEVEMENTS[ACHIEVEMENTS.length - 1].hidden = true; });
// rewards for achievement points (perk keys work like house perks)
const ACH_REWARDS = [
  [25, { xpAll: .01 }, '+1% xp in every skill'], [60, { slots: 10 }, '+10 bank slots'], [100, { offline: 1 }, '+1 offline hour'],
  [150, { rare: .03 }, '+3% rare finds'], [200, { xpAll: .02 }, '+2% xp in every skill'], [250, { slots: 20 }, '+20 bank slots'], [320, { offline: 2 }, '+2 offline hours']];

/* ======================= MARKET ======================= */
// The exchange: prices move every 10 minutes between 1x and 1.7x an item's value (the same for everyone, and while you are away),
// on a slow swing of a few hours, a faster wobble and some noise. Every 6 hours the news moves one whole category up or down.
// Both buying and selling pay a 2% tax. The bank's instant price (1x value) is the floor, so the market never beats itself.
// Each item has a buy limit per 4 hours (about 50,000 gold's worth), so trading rewards timing rather than bulk.
// Limit orders (6 slots) fill by themselves when the price crosses them, even while you are away.
const MARKET = { period: 10 * 60000, lo: 1, hi: 1.7, tax: .02, slots: 6, limGold: 50000, limMin: 10, limMax: 10000, limWin: 4 * 3600e3, news: 36, newsAmt: .2, chart: 36,
  uniq: new Set([...CLOG_IDS, ...PETS.map(p => p.id)]) };
const MARKET_CATS = [
  ['ores', 'Ores & bars', it => ['ore', 'bar', 'coal'].includes(it.shape) || / ore$| bar$|^Coal$/.test(it.name)],
  ['wood', 'Logs & planks', it => / logs$| plank$/.test(it.name)],
  ['food', 'Fish & food', it => !!it.heal || /^Raw /.test(it.name)],
  ['herbs', 'Herbs, seeds & potions', it => /seed$|^Grimy |herb|potion|vial/i.test(it.name) || !!it.fx],
  ['runes', 'Runes & magic', it => / rune$|starlight|runestone/i.test(it.name)],
  ['other', 'Other', () => true]];
const MARKET_IDS = Object.keys(ITEMS).filter(id => { const it = ITEMS[id]; return it.value > 0 && !it.slot && !it.tool && !it.pet && !it.loot && !MARKET.uniq.has(id) && id !== 'coins' && !it.attune; });

/* ======================= WORKERS ======================= */
// Every non-combat skill has its own worker, hired from that skill's Worker tab. They work slower than you, earn no xp, never find rare drops and take no wages.
// Gathering workers need their own tool (and their own fishing gear for spots that need it), given from your bank; the tool sets their power and which
// nodes they can work, same rule as yours. Crafting workers use materials from your bank.
// Upgrade shop: Speed (faster), Haul (gathering: chance of a double) or Thrift (crafting: chance to keep the materials), and Reach (the next tier of work:
// they start on the first tier only, e.g. pine). How many work at once is set by the Bunkhouse (Building): capBase, +1 once built, +1 per furnishing.
const WORKER = {
  names: { woodcutting: 'Bram', mining: 'Dunstan', fishing: 'Lark', hunter: 'Rook', divination: 'Ilse', archaeology: 'Pell' },
  hire: 150,                                   // gold to hire
  skip: new Set(['attack', 'strength', 'defence', 'vitality', 'ranged', 'magic', 'prayer', 'slayer', 'dungeoneering', 'sailing', 'agility']),
  capBase: 0, thriftStep: .06,
  base: .35, speedStep: .05, speedMax: 10,      // speed: share of a player's swing (same tool), +5% each upgrade, up to 85%
  speedCost: n => 250 * 2 ** n,
  haulStep: .08, haulMax: 5, haulCost: n => 1500 * 3 ** n,   // chance of a double
  reachCost: lv => { const i = Math.max(0, TIERS.filter(t => t <= lv).length - 1), g = 600 * val(i); const m = 10 ** Math.floor(Math.log10(g)) / 2; return Math.round(g / m) * m; } };
const HIRE_NAMES = ['Ada', 'Bram', 'Cora', 'Dunstan', 'Edda', 'Fenn', 'Gwyn', 'Hob', 'Ilse', 'Jory', 'Kesh', 'Lark', 'Mabel', 'Nod', 'Orrin', 'Pell', 'Quill', 'Rook', 'Sabe', 'Tam'];

/* ======================= SLAYER ======================= */
// Masters hand out tasks from their pool. Completing a task pays slayer tokens (more on every 10th and 50th task in a row).
// Slayer creatures (the ones with a Slayer level) can only be fought while you're assigned them.
const SLAYER_MASTERS = [
  { id: 'wren', name: 'Old Wren', where: 'the village green', req: {}, size: [10, 25], tokens: 2, pool: ['rat', 'beetle', 'goblin', 'hound', 'bandit', 'shambler', 'bog_leech', 'cave_crawler'] },
  { id: 'hale', name: 'Captain Hale', where: 'the road barracks', req: { cl: 20, quest: 'goblins' }, size: [15, 40], tokens: 5, pool: ['bandit', 'shambler', 'skeleton', 'boar', 'brute', 'lurker', 'bog_leech', 'gloom_bat', 'cave_crawler', 'banshee'] },
  { id: 'mira', name: 'Sister Mira', where: 'the hill chapel', req: { cl: 40, slayer: 30 }, size: [20, 50], tokens: 8, pool: ['brute', 'lurker', 'ogre', 'grave_knight', 'troll', 'stalker', 'gloom_bat', 'banshee', 'mirror_wraith', 'cockatrice'] },
  { id: 'warden', name: 'The Warden', where: 'the barrow gate', req: { cl: 65, slayer: 55 }, size: [30, 70], tokens: 12, pool: ['troll', 'stalker', 'wraith', 'barrow_lord', 'ember_giant', 'ash_drake', 'mirror_wraith', 'rot_hulk', 'cockatrice', 'gargoyle'] },
  { id: 'vex', name: 'Grandmaster Vex', where: 'the Hollow Deep', req: { cl: 85, slayer: 80, quest: 'story20' }, size: [40, 90], tokens: 20, pool: ['shadow_knight', 'rime_colossus', 'elder_wyrm', 'lich', 'ancient_dragon', 'hollow_king', 'rot_hulk', 'void_stalker', 'gargoyle', 'abyssal_horror', 'hollow_tyrant', 'soul_devourer'] }];
const SLAYER_STREAK = { every10: 5, every50: 15 };     // token multipliers on every 10th / 50th task in a row
// Superiors: a rare, tougher task creature. Mastery: on-task kills of one creature earn ranks. Hard contracts: tougher task
// creatures for more pay. Preferred creatures are assigned more often. Boss contracts send you after a Delving boss.
const SLAY = {
  superior: { chance: 1 / 60, hp: 3, hit: 1.3, def: 1.15, xp: 10, tokens: 1, drops: 5 },          // xp: slayer xp multiple; tokens: × the master's task pay; drops: × drop chances on that kill
  mastery: { at: [50, 150, 400, 1000, 2500], per: .02, unique: .25, names: ['Novice', 'Tracker', 'Hunter', 'Expert', 'Master', 'Nemesis'] },   // per: accuracy and damage per rank; unique: rare drop bonus at the top rank
  hard: { hp: 1.3, hit: 1.2, pay: 1.75 },
  prefer: { max: 3, weight: 2 },
  boss: { chance: .12, n: [2, 4], pay: 2, xp: 2, ruins: { wren: [0, 1], hale: [1, 3], mira: [3, 6], warden: [6, 9], vex: [9, 11] } } };
// The token shop. kind: use (one-off action), perk (permanent), unlock (lets masters assign a creature), item.
add('slayer_helm', 'Slayer helm', 'helm', '#3a4a3a', 2000, 'A full helm crammed with slayer tricks: +15% accuracy and damage against your task.');
wear('slayer_helm', 'head', { def: 20, acc: 10, str: 6, racc: 10, macc: 10 }, { defence: 40, slayer: 50 });
add('fortune_ring', 'Ring of fortune', 'ring', '#40c070', 1500, '+20% chance of drops from your slayer task.');
wear('fortune_ring', 'ring', { acc: 4, str: 4, racc: 4, macc: 4 }, { slayer: 40 });
const SLAYER_SHOP = [
  { id: 'skip', name: 'Skip task', cost: 30, kind: 'use', desc: 'Drop your current task without breaking your streak.' },
  { id: 'block', name: 'Block this creature', cost: 100, kind: 'use', desc: 'Never be assigned your current task creature again (3 blocks max).' },
  { id: 'ext', name: 'Longer tasks', cost: 150, kind: 'perk', desc: 'Tasks are 50% longer, for more xp and tokens.' },
  { id: 'instinct', name: 'Sharpened instincts', cost: 250, kind: 'perk', desc: '+10% Slayer xp.' },
  { id: 'focus', name: 'Slayer focus', cost: 300, kind: 'perk', desc: '+10% accuracy and damage against your task.' },
  { id: 'hoard', name: 'Token hoarder', cost: 400, kind: 'perk', desc: '+25% slayer tokens from tasks.' },
  { id: 'prefer', name: 'Prefer this creature', cost: 50, kind: 'use', desc: 'Your current task creature is assigned twice as often from now on (3 preferred max).' },
  { id: 'orders', name: 'Standing orders', cost: 200, kind: 'perk', desc: 'When a task ends you take the next one from the same master and go straight to it. Switch it on or off on this screen.' },
  { id: 'superior', name: 'Superior creatures', cost: 150, kind: 'perk', desc: 'About 1 in 60 task creatures is a superior: far tougher, worth 10 times the Slayer xp, extra tokens and 5 times the drop chances.' },
  { id: 'unlock_gargoyle', name: 'Unlock gargoyles', cost: 80, kind: 'unlock', mon: 'gargoyle', desc: 'Masters may assign gargoyles.' },
  { id: 'unlock_abyssal_horror', name: 'Unlock abyssal horrors', cost: 120, kind: 'unlock', mon: 'abyssal_horror', desc: 'Masters may assign abyssal horrors.' },
  { id: 'unlock_soul_devourer', name: 'Unlock soul devourers', cost: 200, kind: 'unlock', mon: 'soul_devourer', desc: 'Masters may assign soul devourers.' },
  { id: 'fortune_ring', name: 'Ring of fortune', cost: 500, kind: 'item', desc: '+20% chance of drops from your task.' },
  { id: 'slayer_helm', name: 'Slayer helm', cost: 600, kind: 'item', desc: 'Head armour: +15% accuracy and damage against your task.' }];

[[1, 2], [10, 4], [50, 8], [200, 15]].forEach(([n, p]) => ach('slay' + n, 'Combat', n === 1 ? 'First assignment' : `${n} slayer tasks`, `Complete ${n} slayer task${n > 1 ? 's' : ''}.`, p, A => (A.st.slayTasks || 0) >= n));

/* ======================= CRAFTING: SKILL CAPES ======================= */
// Skill capes: craftable once you reach 99 in that skill. Wearing one gives +5% xp in its skill.
// The cape of mastery needs 99 in every skill and gives +3% xp in all of them.
const SKILLCAPE = { xp: .05, gold: 99000 };
const CAPE_COLS = ['#b0201a', '#2a8a3a', '#3a5ab0', '#d02a3a', '#4a7a2a', '#3a6ad0', '#5a5a6a', '#e8e0a0', '#7a1a1a', '#3ab0d0', '#4a8a2a', '#6a7a8a', '#2a6ab0',
  '#a07a3a', '#3a9a3a', '#4a2a4a', '#2a2a7a', '#6a3a8a', '#e0d040', '#9a6a3a', '#2a5a8a', '#e06a1a', '#d0a060', '#5a6a7a', '#3a8a5a', '#9a5a2a', '#2a9a6a', '#9a7ae0', '#a07040', '#c0a040'];
SKILL_ORDER.forEach((k, j) => {
  const id = 'skillcape_' + k, n = `${SKILLS[k].name} cape`;
  add(id, n, 'cape', CAPE_COLS[j % CAPE_COLS.length], 9900, `The cape of a true master of ${SKILLS[k].name}. +5% ${SKILLS[k].name} xp while worn.`);
  wear(id, 'cape', { def: 12, acc: 8, racc: 8, macc: 8 }, { [k]: 99 }, { capeSkill: k });
  act('crafting', { id, group: 'Skill capes', name: n, lv: 50, ticks: 10, xp: xpOf(5, 10, 1), req: { [k]: 99 }, in: { linen: 30, gold_bar: 3, coins: SKILLCAPE.gold }, out: { [id]: 1 }, msg: `You sew a ${low(n)}. A mark of true mastery.` });
});
add('mastery_cape', 'Cape of mastery', 'cape', '#ffd84a', 99999, 'Worn only by those who have mastered every skill. +3% xp in every skill.');
wear('mastery_cape', 'cape', { def: 20, acc: 14, str: 6, racc: 14, rstr: 6, macc: 14, mdmg: 4, xpb: 3 }, Object.fromEntries(SKILL_ORDER.map(k => [k, 99])));
act('crafting', { id: 'mastery_cape', group: 'Skill capes', name: 'Cape of mastery', lv: 99, ticks: 20, xp: xpOf(11, 20, 1), req: Object.fromEntries(SKILL_ORDER.map(k => [k, 99])),
  in: { linen: 100, gold_bar: 20, starstone: 1, coins: 1000000 }, out: { mastery_cape: 1 }, msg: 'You sew the cape of mastery. Every skill, mastered.' });

/* ======================= BALANCE PASS ======================= */
// Woodcutting and Mining earned about 25-30% less xp than other skills at the same level; bring them in line.
for (const k of ['woodcutting', 'mining']) SKILLS[k].actions.forEach(a => { if (!a.in) a.xp = Math.round(a.xp * 1.3 * 2) / 2; });

/* ======================= PRESTIGE ======================= */
// Prestige resets the whole game and pays renown, spent in the Renown shop on bonuses that last through every reset.
// Kept through a prestige: renown, the Renown shop, achievements, the collection log, pets and your options.
// Renown only counts total level past 1000, and grows faster the higher you go. A prestige pays the renown for your
// total level minus what your best earlier prestige already paid, so each run must beat your best to earn more.
const PRESTIGE = { total: 1000, perShard: .05, renownAt: tl => Math.floor(Math.pow(Math.max(0, tl - 1000) / 15, 1.5)) };
const KEEPER_RANKS = ['', 'Initiate', 'Keeper', 'Rune-warden', 'Elder Keeper', 'High Keeper', 'Starkeeper'];   // by number of Rekindlings
const RENOWN_SHOP = [
  { id: 'wisdom', name: "Runekeepers' wisdom", max: 10, base: 4, perk: l => ({ xpAll: .05 * l }), desc: l => `+${5 * l}% xp in every skill` },
  { id: 'haste', name: 'Quickened hands', max: 10, base: 4, perk: l => ({ speedAll: .03 * l }), desc: l => `+${3 * l}% speed in every skill` },
  { id: 'thrift', name: 'Thrift', max: 5, base: 6, perk: l => ({ save: .02 * l }), desc: l => `${2 * l}% chance to keep the materials of anything you make` },
  { id: 'bounty', name: 'Bountiful hands', max: 5, base: 6, perk: l => ({ extra: .02 * l }), desc: l => `${2 * l}% chance to make or gather twice` },
  { id: 'luck', name: 'Star-touched', max: 5, base: 5, perk: l => ({ rare: .1 * l }), desc: l => `+${10 * l}% rare drops, pets and finds` },
  { id: 'might', name: "Keeper's might", max: 5, base: 6, perk: l => ({ dmg: .03 * l, def: .03 * l }), desc: l => `+${3 * l}% combat damage and defence` },
  { id: 'rest', name: 'Long rest', max: 4, base: 5, perk: l => ({ offline: 3 * l }), desc: l => `+${3 * l}h offline progress` },
  { id: 'vault', name: 'Deep vault', max: 5, base: 3, perk: l => ({ slots: 20 * l }), desc: l => `+${20 * l} free bank slots` },
  { id: 'green', name: 'Green thumb', max: 3, base: 5, perk: l => ({ grow: .05 * l }), desc: l => `Crops grow ${5 * l}% faster` },
  { id: 'purse', name: 'Heavy purse', max: 5, base: 3, start: l => ({ coins: 5000 * l * l }), desc: l => `Start each run with ${(5000 * l * l).toLocaleString()} gold` },
];
const RSHOP = Object.fromEntries(RENOWN_SHOP.map(x => [x.id, x]));
// every rank bought in the shop, of any bonus, makes the next rank cost more
const renownCost = (x, have, bought) => 5 + bought;   // one price for every bonus, rising by 1 with each rank bought
ach('prest1', 'Rekindling', 'A new age', 'Rekindle the Runestone for the first time.', 5, () => S.prestN >= 1);
ach('prest5', 'Rekindling', 'Old soul', 'Rekindle the Runestone 5 times.', 10, () => S.prestN >= 5);
ach('prest10', 'Rekindling', 'Starkeeper', 'Rekindle the Runestone 10 times.', 20, () => S.prestN >= 10);

/* ======================= FARM ANIMALS =======================
   Chickens, cows and sheep are level 1 fights for new players, and their drops feed early recipes. */
add('raw_chicken', 'Raw chicken', 'drumstick', '#f0c8b0', 2, 'I should cook this first.');
add('roast_chicken', 'Roast chicken', 'drumstick', '#b8702a', 6, 'Roast chicken. Heals 3.', { heal: 3 });
add('raw_beef', 'Raw beef', 'steak', '#d05050', 2, 'I should cook this first.');
add('cooked_beef', 'Cooked beef', 'steak', '#7a4020', 6, 'Cooked beef. Heals 3.', { heal: 3 });
add('cowhide', 'Cowhide', 'hide', '#e8e0d0', 4, 'A cow hide, ready to stitch into leather.');
add('wool', 'Wool', 'fur', '#f2eee0', 2, 'Fresh from the sheep.');
add('ball_of_wool', 'Ball of wool', 'pouch', '#f2eee0', 4, 'Spun wool, ready to knit.');
act('cooking', { id: 'roast_chicken', group: 'Meat', name: 'Roast chicken', lv: 1, ticks: 4, xp: xpOf(0, 4, 1.2), in: { raw_chicken: 1 }, out: { roast_chicken: 1 }, msg: 'You roast the chicken.' });
act('cooking', { id: 'cooked_beef', group: 'Meat', name: 'Cook beef', lv: 1, ticks: 4, xp: xpOf(0, 4, 1.2), in: { raw_beef: 1 }, out: { cooked_beef: 1 }, msg: 'You cook the beef.' });
act('crafting', { id: 'ball_of_wool', group: 'Cloth', name: 'Spin wool', lv: 1, ticks: 2, xp: xpOf(0, 2, .9), in: { wool: 1 }, out: { ball_of_wool: 1 }, msg: 'You spin a ball of wool.' });
[['woollen_hat', 'Woollen hat', 'hood', 'head', 2, 3, { def: 2 }], ['woollen_gloves', 'Woollen gloves', 'gloves', 'hands', 2, 2, { def: 1 }]].forEach(([id, n, shape, slot, lv, q, stats]) => {
  add(id, n, shape, '#e8e2d2', val(0, q), 'Warm and woolly.'); wear(id, slot, stats, {});
  act('crafting', { id, group: 'Cloth', name: n, lv, ticks: 3 + q, xp: xpOf(0, 3 + q, 1.1), in: { ball_of_wool: q }, out: { [id]: 1 }, msg: `You knit a ${low(n)}.` });
});
[['leather_gloves', 'Leather gloves', 'gloves', 'hands', 1, 1, { def: 2 }], ['leather_boots', 'Leather boots', 'boots', 'feet', 3, 1, { def: 2 }], ['leather_cowl', 'Leather cowl', 'helm', 'head', 5, 2, { def: 3, racc: 1 }],
 ['leather_chaps', 'Leather chaps', 'chaps', 'legs', 7, 2, { def: 4, racc: 1 }], ['leather_body', 'Leather body', 'body', 'body', 9, 3, { def: 6, racc: 2 }]].forEach(([id, n, shape, slot, lv, q, stats]) => {
  add(id, n, shape, '#9a6a3a', val(0, 2 * q), 'Basic leather armour.'); wear(id, slot, stats, {});
  act('crafting', { id, group: 'Leather', name: n, lv, ticks: 3 + q, xp: xpOf(0, 3 + q, 1.2), in: { cowhide: q }, out: { [id]: 1 }, msg: `You stitch some ${low(n)}.` });
});

/* ======================= RUNESCAPE-STYLE COMBAT STATS =======================
   Defence is split by the style of the incoming attack: melee, ranged and magic, with the combat triangle:
   melee armour is strong against ranged and weak against magic, ranged armour (leather, hide) is strong against
   magic, and magic robes are strong against melee. Armour also gives life points, and weapons a critical chance.
   Every monster attacks with one style, and only your defence against that style counts. */
const ARMOUR_TRI = { defence: [1, 1.15, .85], ranged: [.85, 1, 1.15], magic: [1.15, .85, 1] };   // [melee, ranged, magic] defence per armour class
const LP_SLOTS = { body: .12, legs: .1, head: .08, shield: .08 };                          // life points per point of defence
const CRIT = { mult: 1.5 };
for (const it of Object.values(ITEMS)) {
  if (!it.slot || !it.stats) continue;
  const r = it.req || {}, cls = ['defence', 'ranged', 'magic'].find(k => r[k]);
  if (it.stats.def && it.slot !== 'weapon' && it.slot !== 'ammo') {
    const f = ARMOUR_TRI[cls] || [1, 1, 1], b = it.stats.def;
    it.stats.def = Math.round(b * f[0]); it.stats.rdef = Math.round(b * f[1]); it.stats.mdef = Math.round(b * f[2]);
    if (LP_SLOTS[it.slot] && cls) it.stats.hp = Math.round(b * LP_SLOTS[it.slot]);
  }
  if (it.slot === 'weapon' && it.style) { const lv = Math.max(1, ...Object.values(r)); it.stats.crit = Math.round(1 + lv / 20); }
}
const MON_STYLE = { ranged: ['bandit', 'skeleton', 'troll', 'cockatrice', 'gloom_bat'] };
for (const m of MONSTERS) m.atk = MON_STYLE.ranged.includes(m.id) ? 'ranged' : (m.kind === 'wraith' || m.kind === 'dragon') ? 'magic' : 'melee';
for (const b of BOSSES) b.atk = b.name === 'Captain Vey' ? 'ranged' : (b.kind === 'wraith' || b.kind === 'dragon') ? 'magic' : 'melee';

/* Rings and amulets (necklaces) can be worn at any level. */
for (const it of Object.values(ITEMS)) if (it.slot === 'ring' || it.slot === 'neck') it.req = {};
/* Seeds say what Cultivation level they need. */
for (const cr of CROPS) if (ITEMS[cr.seed] && cr.lv > 1) ITEMS[cr.seed].ex = `${ITEMS[cr.seed].ex} Plant at ${SKILLS.farming.name} level ${cr.lv}.`;

/* ======================= SUMMONING: MORE FAMILIARS (ideas from RuneScape 3) =======================
   Familiar abilities beyond speed and fighting:
   slots  beast of burden: extra bank slots while it's out
   forage finds items on its own every so often       heal   heals you in combat
   pray   restores prayer points                       dr     takes some of the damage you'd take
   stam   restores stamina in fights                   grow   crops you plant grow faster
   xp     bonus xp in one skill */
const FAM_FX_TEXT = f => [
  f.skill && f.speed ? `+${Math.round(f.speed * 100)}% ${SKILLS[f.skill].name} speed` : '',
  f.xpSkill ? `+${Math.round(f.xp * 100)}% ${SKILLS[f.xpSkill].name} xp` : '',
  f.hit ? `fights beside you (max hit ${f.hit})` : '',
  f.haul ? `carries an extra load: ${Math.round(f.haul * 100)}% chance of a second resource whenever you gather` : '',
  f.trav ? `a fast mount: you travel ${Math.round(f.trav * 100)}% faster` : '',
  f.wk ? `a pack beast for your workers: they work ${Math.round(f.wk * 100)}% faster` : '',
  f.reflect ? `thorned shell: whatever hits you takes ${Math.round(f.reflect * 100)}% of that damage back (at least 1)` : '',
  f.forage ? `forages ${f.forage.pool.map(([id]) => ITEMS[id].name.toLowerCase()).join(', ')} about every ${Math.round(f.forage.every * .6)}s` : '',
  f.heal ? `heals you ${f.heal} hp every 6s in combat` : '',
  f.pray ? `restores 1 prayer point every ${(f.pray * .6).toFixed(1)}s` : '',
  f.dr ? `takes ${Math.round(f.dr * 100)}% of the damage you'd take` : '',
  f.stam ? `restores stamina in fights` : '',
  f.grow ? `crops you plant grow ${Math.round(f.grow * 100)}% faster` : '',
  f.rare ? `+${Math.round(f.rare * 100)}% rare finds while skilling` : '',
].filter(Boolean).join('; ');
const NEW_FAMILIARS = [
  // [id, name, colour, level, charm, secondary items, effects]
  ['wolf', 'Spirit wolf', '#9a9aa8', 1, 'gold_charm', { brittle_bones: 2 }, { hit: 3 }],
  ['snail', 'Thornshell snail', '#8a7a4a', 13, 'gold_charm', { thick_bones: 1, rabbit_fur: 1 }, { reflect: .3 }],
  ['crab', 'Granite crab', '#8a8a80', 16, 'gold_charm', { raw_reedperch: 3 }, { skill: 'fishing', speed: .06, forage: { every: 100, pool: [['raw_reedperch', 1], ['raw_brookfin', 1]] } }],
  ['mound', 'Loam mound', '#6a4a2a', 28, 'wild_charm', { compost: 3 }, { grow: .1, xpSkill: 'farming', xp: .05 }],
  ['magpie', 'Magpie', '#2a2a3a', 30, 'wild_charm', { rough_garnet: 1 }, { skill: 'thieving', speed: .05, forage: { every: 200, pool: [['rough_garnet', 1], ['rough_peridot', 1]] } }],
  ['beaver', 'Beaver', '#7a5030', 33, 'wild_charm', { elm_logs: 5 }, { skill: 'woodcutting', speed: .08, forage: { every: 120, pool: [['elm_logs', 3], ['cedar_logs', 2]] } }],
  ['leech', 'Bloat leech', '#6a2a3a', 34, 'fang_charm', { beast_bones: 2 }, { hit: 8 }],
  ['ant', 'Bull ant', '#a04a2a', 40, 'spirit_charm', { boar_hide: 2 }, { haul: .08 }],
  ['strider', 'Terror strider', '#c0a080', 52, 'spirit_charm', { deer_hide: 2, raw_bluefin: 2 }, { trav: .35, stam: 1 }],
  ['snowcat', 'Snow cat', '#e0e8f0', 57, 'fang_charm', { lynx_pelt: 2 }, { hit: 12, skill: 'hunter', speed: .06 }],
  ['owl', 'Moonlit owl', '#c8c0ff', 60, 'spirit_charm', { cave_bones: 3, starlight_6: 20 }, { pray: 10 }],
  ['tortoise', 'Iron tortoise', '#5a6a4a', 66, 'storm_charm', { cobalt_bar: 3, bear_hide: 1 }, { dr: .15 }],
  ['tide', 'Tide sprite', '#3ab0c8', 68, 'spirit_charm', { raw_rockclaw: 3, starlight_7: 20 }, { heal: 1, forage: { every: 150, pool: [['raw_rockclaw', 1], ['raw_bladefin', 1]] } }],
  ['ironcol', 'Iron colossus', '#8a8f98', 79, 'fang_charm', { duskiron_bar: 4, giant_bones: 2 }, { hit: 14, dr: .08 }],
  ['geyser', 'Geyser colossus', '#5ab0e0', 89, 'storm_charm', { azurite_bar: 4, starlight_9: 30 }, { hit: 20 }],
  ['stallion', 'Moon stallion', '#f0eaff', 88, 'spirit_charm', { amethyst: 2, starlight_9: 30 }, { heal: 2, pray: 20 }],
  ['reaver', 'Crimson reaver', '#a01a2a', 90, 'elder_charm', { wyrm_bones: 3 }, { hit: 18, heal: 1 }],
  ['yak', 'Spirit yak', '#6a5a4a', 96, 'storm_charm', { wyvern_scale: 2, starlight_10: 30 }, { wk: .15 }],
  ['ripper', 'Rift ripper', '#3a1a4a', 96, 'elder_charm', { elder_bones: 3, starlight_10: 40 }, { hit: 30 }],
  ['steelcol', 'Steel colossus', '#c4c8cf', 99, 'elder_charm', { celestium_bar: 4, elder_bones: 2 }, { hit: 25, dr: .05 }],
];
NEW_FAMILIARS.forEach(([k, n, col, lv, charm, sec, fx]) => {
  const i = TIERS.findIndex(t => t >= lv), id = 'fam_' + k, f = Object.assign({ name: n, lv, sxp: xpOf(i, 2, .6) }, fx);
  f.desc = FAM_FX_TEXT(f);
  add(id, `${n} pouch`, 'pouch', col, val(i, 3.5), `Summon a ${low(n)} for 30 minutes: ${f.desc}. Needs Invocation ${lv}.`, { stack: true, fam: f });
  act('summoning', { id, name: `${n} pouch`, lv, ticks: 4, xp: xpOf(i, 4, 2.3), in: Object.assign({ [charm]: 1, ['starlight_' + i]: 5 + i, linen: 1 }, sec), out: { [id]: 1 }, msg: `You bind a ${low(n)} pouch.` });
});
// Group every pouch recipe by the charm that binds it, and show what each familiar does on its card.
for (const a of SKILLS.summoning.actions) {
  const ch = Object.keys(a.in || {}).find(k => CHARM_INFO[k]);
  if (ch) a.group = CHARM_INFO[ch][0];
  const f = ITEMS[Object.keys(a.out || {})[0]] && ITEMS[Object.keys(a.out)[0]].fam;
  if (f) { f.desc = FAM_FX_TEXT(f) || f.desc; a.desc = `Familiar: ${f.desc}. Lasts 30 minutes.`; }
}
SKILLS.summoning.actions.sort((a, b) => Object.keys(CHARM_INFO).indexOf(Object.keys(a.in).find(k => CHARM_INFO[k])) - Object.keys(CHARM_INFO).indexOf(Object.keys(b.in).find(k => CHARM_INFO[k])) || a.lv - b.lv);

/* Charms can also be found: gathering turns up wild charms, thieving gold charms, digging spirit charms. */
for (const [k, charm, ch] of [['woodcutting', 'wild_charm', 1 / 400], ['mining', 'wild_charm', 1 / 400], ['fishing', 'wild_charm', 1 / 400], ['hunter', 'wild_charm', 1 / 300], ['thieving', 'gold_charm', 1 / 120], ['archaeology', 'spirit_charm', 1 / 250]])
  for (const a of SKILLS[k].actions) if (!a.in && a.out && Object.keys(a.out).length) (a.rare = a.rare || []).push([charm, ch, 1, `You find a ${low(CHARM_INFO[charm][0])}!`]);

/* ======================= DIVINATION: what things are for, charm weaving, portents ======================= */
// Portents sit in your bank. In a fight, when your health drops below a quarter, the best one you have breaks and heals you.
const PORTENT = { at: .25, list: [['greater_portent', .5], ['portent', .25]] };
add('portent', 'Portent of restoration', 'sign', '#7ae0a0', 40, 'Kept in your bank. In a fight, when your health drops below 25%, it breaks and heals a quarter of your health.', { stack: true });
add('greater_portent', 'Greater portent', 'sign', '#3ac870', 120, 'Kept in your bank. In a fight, when your health drops below 25%, it breaks and heals half your health.', { stack: true });
act('divination', { id: 'portent', group: 'Signs', name: 'Weave portents of restoration', lv: 15, ticks: 5, xp: xpOf(1, 5, 1.4), in: { starlight_1: 20, grimy_sweetleaf: 1 }, out: { portent: 2 }, msg: 'You weave two portents.' });
act('divination', { id: 'greater_portent', group: 'Signs', name: 'Weave greater portents', lv: 60, ticks: 6, xp: xpOf(6, 6, 1.5), in: { starlight_6: 25, grimy_ironthistle: 1 }, out: { greater_portent: 2 }, msg: 'You weave two greater portents.' });
// Charm weaving: turn starlight and a little of something else into summoning charms.
[['gold_charm', 5, 0, { brittle_bones: 2 }, 2], ['wild_charm', 20, 2, { flax: 5 }, 1], ['spirit_charm', 35, 3, { ashes: 5 }, 1],
 ['fang_charm', 50, 5, { beast_bones: 2 }, 1], ['storm_charm', 70, 7, { star_shard_7: 1 }, 1], ['elder_charm', 92, 10, { star_shard_10: 1, elder_bones: 1 }, 1]].forEach(([id, lv, t, extra, q]) => {
  act('divination', { id: 'weave_' + id, group: 'Charm weaving', name: `Weave ${low(CHARM_INFO[id][0])}${q > 1 ? 's' : ''}`, lv, ticks: 6, xp: xpOf(t, 6, 1.4), icon: id,
    in: Object.assign({ ['starlight_' + t]: 30 + 5 * t }, extra), out: { [id]: q }, msg: `You weave starlight into a ${low(CHARM_INFO[id][0])}.`,
    desc: `Makes ${q} ${low(CHARM_INFO[id][0])}${q > 1 ? 's' : ''} for Invocation. ${CHARM_INFO[id][2]}` });
});
// Explain every Starlore recipe on its card.
const STARLIGHT_USES = 'Starlight is spent communing (xp), bottling wisps (Invocation), weaving signs and portents, and weaving charms.';
for (const a of SKILLS.divination.actions) {
  if (a.desc) continue;
  const o = Object.keys(a.out || {})[0];
  if (a.group === 'Motes' || a.group === 'Hall of Stars') a.desc = `Gathers ${ITEMS[o].name.toLowerCase()}. Sometimes a brighter mote or a star shard drifts close. ${STARLIGHT_USES}`;
  else if (a.group === 'Communing') a.desc = `Spends starlight for Starlore xp, and nothing else. Holding a ${ITEMS[a.boost].name.toLowerCase()} doubles the xp.`;
  else if (a.group === 'Bottled wisps') a.desc = `A wisp in a jar. Invocation uses it to bind crafting familiars, which speed up production skills.`;
  else if (a.id.startsWith('lifeward')) a.desc = 'Kept in your bank. If you are knocked out, a sign breaks and fully heals you instead.';
  else if (a.id === 'portent') a.desc = 'Kept in your bank. Heals a quarter of your health when you drop below 25% in a fight.';
  else if (a.id === 'greater_portent') a.desc = 'Kept in your bank. Heals half your health when you drop below 25% in a fight.';
}
for (let i = 0; i < 12; i++) ITEMS['starlight_' + i].ex = `${ITEMS['starlight_' + i].ex} ${STARLIGHT_USES}`;

/* ======================= WORLD MAP =======================
   The world is split into regions. Each has its own monsters (by level), dungeons, quests to start, and a regional
   loot table that every kill there rolls on. Travelling takes time: the higher your Athletics level and stamina, the
   faster you travel. Starting a fight, dungeon or quest somewhere else walks you there first. Skilling works anywhere. */
const MAP_REGIONS = [
  { id: 'farms', name: 'Millbrook Farms', x: 14, y: 68, tiers: [0], color: '#7ac83a', quests: ['spark', 'cellar'],
    desc: 'Quiet fields and barns. Chickens, cows and sheep, with the odd rat in the grain store.',
    loot: [['flax_seed', .04, 1], ['turnip_seed', .04, 1], ['bait_worms', .06, 3]] },
  { id: 'greywood', name: 'Greywood', x: 30, y: 58, tiers: [1], color: '#3a8a3a', quests: ['woodsman', 'goblins'],
    desc: 'An old forest of goblin camps and hunting hounds.', loot: [['birch_tree_seed', .015, 1], ['alder_tree_seed', .008, 1], ['rough_garnet', .01, 1]] },
  { id: 'saltmarsh', name: 'Saltmarsh Coast', x: 18, y: 32, tiers: [2], color: '#3ab0c8', quests: ['folly', 'gambit'],
    desc: 'Smugglers, bandits and the restless dead of the marsh.', loot: [['raw_reedperch', .1, 2], ['bait_worms', .1, 5], ['rough_garnet', .015, 1]] },
  { id: 'ironpeak', name: 'Ironpeak', x: 46, y: 36, tiers: [3, 4], color: '#8a8f98', quests: ['stars'],
    desc: 'Mountain passes full of skeletons, boars and brutes guarding old mines.', loot: [['iron_ore', .12, 3], ['cobalt_ore', .06, 2], ['rough_peridot', .012, 1]] },
  { id: 'trollmarch', name: 'Trollmarch Hills', x: 60, y: 60, tiers: [5, 6], color: '#9a7a4a', quests: [],
    desc: 'Rolling hills of ogre camps and troll bridges, with grave knights guarding old barrows.', loot: [['gold_ore', .06, 2], ['rough_peridot', .015, 1], ['beast_bones', .1, 1]] },
  { id: 'ashen', name: 'Ashen Wastes', x: 72, y: 36, tiers: [7, 8], color: '#c8603a', quests: [],
    desc: 'Scorched badlands of fire giants and ash drakes, where wraiths drift over the barrows.', loot: [['ashes', .2, 3], ['azurite_ore', .05, 2], ['rough_amethyst', .012, 1]] },
  { id: 'frostmere', name: 'Frostmere', x: 84, y: 64, tiers: [9, 10], color: '#a0d8f0', quests: [],
    desc: 'Frozen lakes under a pale sky: rime colossi, shadow knights, liches and elder wyrms.', loot: [['lunarite_ore', .04, 2], ['rough_amethyst', .015, 1], ['starlight_9', .05, 5]] },
  { id: 'starfall', name: 'Starfall Crater', x: 92, y: 14, tiers: [11], color: '#ffd23f', quests: [],
    desc: 'Where the star came down. Ancient dragons and the Hollow King.', loot: [['celestium_ore', .04, 2], ['rough_starstone', .01, 1], ['star_shard_10', .004, 1]] },
];
const MAPR = Object.fromEntries(MAP_REGIONS.map(r => [r.id, r]));
const regionOfTier = t => (MAP_REGIONS.find(r => r.tiers.includes(t)) || MAP_REGIONS[MAP_REGIONS.length - 1]).id;
for (const m of MONSTERS) m.region = regionOfTier(m.tier);
// dungeons sit where they fit the land, not strictly by level
const RUIN_REGION = ['farms', 'saltmarsh', 'saltmarsh', 'ironpeak', 'greywood', 'greywood', 'trollmarch', 'frostmere', 'frostmere', 'ashen', 'starfall', 'starfall'];
SKILLS.dungeoneering.actions.forEach((a, i) => { a.region = RUIN_REGION[i]; });
BOSSES.forEach((b, i) => { b.region = RUIN_REGION[i]; });
const QUEST_REGION = Object.fromEntries(MAP_REGIONS.flatMap(r => r.quests.map(q => [q, r.id])));
// travel: ticks per map unit; Athletics and max stamina both speed you up
const TRAVEL = { perUnit: 1.2, speed: (ath, stam) => (1 + ath / 33) * Math.sqrt(stam / 41) };
for (const r of MAP_REGIONS) for (const [id] of r.loot) if (!ITEMS[id]) throw new Error('region loot missing ' + id);
ach('explorer', 'Exploration', 'Wanderer', 'Visit every region of the map.', 5, () => MAP_REGIONS.every(r => S.seen && S.seen[r.id]));
ach('first_worker', 'Homestead', 'Help wanted', 'Hire your first worker.', 2, () => Object.keys(S.wk).length >= 1);
ach('five_workers', 'Homestead', 'Foreman', 'Have 5 workers working at once.', 5, () => Object.values(S.wk).filter(w => w.on).length >= 5);
ach('full_bunkhouse', 'Homestead', 'Full house', 'Build the bunkhouse and fit every furnishing.', 10, () => SKILLS.construction.actions.filter(a => a.bunk).every(a => S.built[a.id]));
ach('dual_wield', 'Combat', 'Two of a kind', 'Wield a weapon in each hand.', 2, () => !!(S.equip.weapon && S.equip.shield && ITEMS[S.equip.shield.id].slot === 'weapon'));
ach('starloam', 'Homestead', 'Black gold', 'Fill a bucket with starloam.', 5, () => (S.bank.star_compost || 0) > 0);
ach('bank_tabs', 'Homestead', 'A place for everything', 'Sort your bank into at least 3 tabs.', 2, () => S.btabs.length >= 3);

/* ======================= MORE QUESTS (every region) ======================= */
// Step types: lv, total, kill (counted from when the step starts), delve (a clear after the step starts),
// stat, items (handed in), visit (be in a region).
const plural = s => /sheep$|s$/i.test(s) ? s : /(ch|sh|x)$/.test(s) ? s + 'es' : s + 's';
const qK = (mon, n) => ({ t: 'kill', mon, n, text: `Defeat ${n} ${low(n > 1 ? plural(MON_ROWS_NAME(mon)) : MON_ROWS_NAME(mon))}.` });
function MON_ROWS_NAME(id) { const m = MONSTERS.find(x => x.id === id); return m ? m.name : id; }
const qLV = (skill, lv) => ({ t: 'lv', skill, lv, text: `Train ${SKILLS[skill].name} to level ${lv}.` });
const qDV = i => ({ t: 'delve', i, text: `Clear the ${low(SKILLS.dungeoneering.actions[i].name)} (${SKILLS.dungeoneering.name}).` });
const qIT = (items, text) => ({ t: 'items', items, text: text || `Hand over ${Object.entries(items).map(([id, n]) => `${fmt0(n)} ${low(ITEMS[id].name)}`).join(' and ')}.` });
const fmt0 = n => n >= 1000 ? n.toLocaleString() : String(n);
const qVIS = r => ({ t: 'visit', r, text: `Travel to ${MAP_REGIONS.find(x => x.id === r).name}.` });
const NEW_QUESTS = [
  // Millbrook Farms
  { id: 'farm_hand', region: 'farms', name: 'A Hand on the Farm', giver: 'Farmer Wynn', story: "Wynn's back is out and the animals won't tend themselves.",
    steps: [qK('chicken', 15), qK('cow', 10), qK('sheep', 10), qIT({ roast_chicken: 10, ball_of_wool: 10 }, 'Hand over 10 roast chicken and 10 balls of wool.')],
    reward: { xp: { cooking: 800, crafting: 800 }, gold: 2000, items: { portent: 5 }, qp: 1 } },
  { id: 'crows', region: 'farms', name: 'Crows in the Corn', giver: 'Farmer Wynn', after: ['farm_hand'], story: 'Rats in the grain store, crows in the field, and the harvest is late.',
    steps: [qLV('farming', 10), qK('rat', 20), qIT({ flax: 30 }, 'Bring Wynn 30 flax for new sacks.')],
    reward: { xp: { farming: 2500 }, gold: 3000, items: { turnip_seed: 20, flax_seed: 20 }, qp: 1 } },
  // Greywood
  { id: 'hound_master', region: 'greywood', name: 'The Hound Master', giver: 'Huntress Kara', after: ['goblins'], story: "The goblins have been training Greywood's hounds to hunt travellers.",
    steps: [qLV('hunter', 15), qK('hound', 30), qIT({ rabbit_fur: 10 }, 'Bring Kara 10 rabbit furs for bait.')],
    reward: { xp: { hunter: 4000, attack: 2000 }, gold: 5000, qp: 1 } },
  { id: 'chapel_bells', region: 'greywood', name: 'Bells of the Sunken Chapel', giver: 'Brother Aldo', story: 'The bells of a chapel that sank into the forest floor still ring at midnight.',
    steps: [qLV('prayer', 25), qIT({ bones: 30 }, 'Bring 30 bones to bless the ground.'), qDV(4)],
    reward: { xp: { prayer: 8000 }, items: { holy_symbol_1: 1 }, qp: 2 } },
  { id: 'warchief', region: 'greywood', name: 'The Goblin Warchief', giver: 'Captain Hale', after: ['hound_master'], story: 'The raids have a leader, deep in the goblin warrens.',
    steps: [qK('goblin', 50), qDV(5)],
    reward: { xp: { attack: 8000, strength: 8000, defence: 8000 }, gold: 20000, qp: 2 } },
  // Saltmarsh Coast
  { id: 'smugglers', region: 'saltmarsh', name: "Smugglers' Run", giver: 'Harbourmaster Quill', story: 'Contraband moves through a tunnel under the docks, guarded by brigands.',
    steps: [qK('bandit', 25), qDV(1), qIT({ coins: 5000 }, 'Pay Quill 5,000 gold for the bribe that made it all possible.')],
    reward: { xp: { thieving: 5000 }, gold: 15000, qp: 1 } },
  { id: 'low_tide', region: 'saltmarsh', name: 'Low Tide', giver: 'Nell of the docks', after: ['folly'], story: "Nell's cousin was last seen sailing for the outer islands.",
    steps: [qLV('sailing', 20), { t: 'stat', key: 'voyages', n: 5, text: 'Complete 5 voyages.' }, qLV('fishing', 30)],
    reward: { xp: { sailing: 6000, fishing: 3000 }, items: { lifeward: 2 }, qp: 2 } },
  { id: 'marsh_lights', region: 'saltmarsh', name: 'Marsh Lights', giver: 'Seer Ilva', after: ['stars'], story: 'Lights drift over the marsh at night, and the dead follow them.',
    steps: [qK('shambler', 30), qLV('divination', 25), qDV(2)],
    reward: { xp: { divination: 8000, prayer: 3000 }, gold: 8000, qp: 2 } },
  // Ironpeak
  { id: 'deep_vein', region: 'ironpeak', name: 'The Deep Vein', giver: 'Foreman Dunrik', story: 'The dwarves sealed their best mine. Dunrik wants it open again.',
    steps: [qLV('mining', 30), qIT({ iron_ore: 100 }), qDV(3)],
    reward: { xp: { mining: 12000, smithing: 6000 }, gold: 15000, qp: 2 } },
  { id: 'bone_pass', region: 'ironpeak', name: 'Bones of the Pass', giver: 'Warden Sigrun', story: 'Skeletons and brutes have closed the only road through the mountains.',
    steps: [qK('skeleton', 40), qK('brute', 20), qK('lurker', 15)],
    reward: { xp: { attack: 10000, strength: 10000, defence: 10000, vitality: 5000 }, gold: 20000, qp: 2 } },
  { id: 'forgemaster', region: 'ironpeak', name: "The Forgemaster's Trial", giver: 'Old Tamsin, the smith', after: ['deep_vein', 'spark'], story: 'Tamsin will only teach her secrets to someone who can keep a forge alive.',
    steps: [qLV('smithing', 40), qIT({ cobalt_bar: 25 }), qIT({ steel_bar: 50 })],
    reward: { xp: { smithing: 25000 }, qp: 3, perk: { speed: { smithing: .05 } }, perkText: '+5% Smithing speed' } },
  // Trollmarch Hills
  { id: 'troll_bridge', region: 'trollmarch', name: 'Toll of the Troll Bridge', giver: 'Ferryman Bodo', story: 'The trolls charge a toll nobody can pay, and eat whoever tries.',
    steps: [qVIS('trollmarch'), qK('troll', 30), qIT({ coins: 10000 }, 'Pay Bodo 10,000 gold to rebuild the bridge.')],
    reward: { xp: { strength: 25000, vitality: 10000 }, gold: 30000, qp: 2 } },
  { id: 'ogre_feast', region: 'trollmarch', name: "An Ogre's Feast", giver: 'Grub the ogre', story: 'An unusually polite ogre will stop raiding farms if someone cooks him a proper meal.',
    steps: [qLV('cooking', 45), qIT({ [FISH[4][0]]: 30 }, `Cook 30 ${low(ITEMS[FISH[4][0]].name)} for Grub.`), qK('ogre', 25)],
    reward: { xp: { cooking: 20000 }, gold: 25000, qp: 2 } },
  { id: 'barrow_watch', region: 'trollmarch', name: 'The Barrow Watch', giver: 'Brother Aldo', after: ['chapel_bells'], story: 'Grave knights rise from the Trollmarch barrows every night.',
    steps: [qLV('prayer', 45), qK('grave_knight', 40), qDV(6)],
    reward: { xp: { prayer: 30000 }, qp: 3, perk: { pdr: 0 }, items: { holy_symbol_3: 1 } } },
  { id: 'stalker', region: 'trollmarch', name: 'Hunting the Stalker', giver: 'Huntress Kara', after: ['hound_master', 'troll_bridge'], story: 'Something hunts the hunters in the hills.',
    steps: [qLV('hunter', 50), qK('stalker', 30)],
    reward: { xp: { hunter: 30000, ranged: 15000 }, gold: 40000, qp: 2 } },
  // Ashen Wastes
  { id: 'ember_heart', region: 'ashen', name: 'Heart of Embers', giver: 'Pyromancer Vell', story: 'The molten halls burn hotter every year. Vell wants to know why.',
    steps: [qLV('firemaking', 60), qK('ember_giant', 30), qDV(9)],
    reward: { xp: { firemaking: 50000 }, gold: 60000, qp: 3 } },
  { id: 'drake_scales', region: 'ashen', name: 'Scales of the Drake', giver: 'Tanner Mott', story: 'Ash drake scale makes the finest armour, if you can get it.',
    steps: [qLV('crafting', 60), qK('ash_drake', 40)],
    reward: { xp: { crafting: 50000, defence: 20000 }, gold: 50000, qp: 2 } },
  { id: 'wraith_hunt', region: 'ashen', name: 'Whispers in the Ash', giver: 'The Hooded Stranger', after: [], story: 'The wraiths over the barrows answer to someone.',
    steps: [qLV('prayer', 40), qK('wraith', 40), qK('barrow_lord', 20)],
    reward: { xp: { prayer: 40000 }, items: { greater_portent: 10 }, qp: 3 } },
  // Frostmere
  { id: 'frozen_keep', region: 'frostmere', name: 'The Frozen Keep', giver: 'Jarl Eirik', story: 'A keep sank beneath the frozen lake with the jarl\'s ancestors inside.',
    steps: [qVIS('frostmere'), qK('rime_colossus', 20), qDV(7)],
    reward: { xp: { attack: 50000, defence: 50000 }, gold: 100000, qp: 3 } },
  { id: 'crystal_song', region: 'frostmere', name: 'Crystal Song', giver: 'Seer Ilva', after: ['marsh_lights'], story: 'The crystals under Frostmere sing in the voice of the fallen star.',
    steps: [qLV('mining', 75), qLV('divination', 70), qDV(8)],
    reward: { xp: { mining: 60000, divination: 60000 }, qp: 3, perk: { rare: .03 }, perkText: '+3% rare finds' } },
  { id: 'lich_bargain', region: 'frostmere', name: "The Lich's Bargain", giver: 'The Hooded Stranger', after: ['wraith_hunt', 'frozen_keep'], story: 'A lich offers knowledge for a price. The Stranger says don\'t pay it.',
    steps: [qLV('magic', 75), qK('lich', 30), qK('shadow_knight', 20)],
    reward: { xp: { magic: 120000 }, gold: 150000, qp: 3 } },
  { id: 'wyrmbane', region: 'frostmere', name: 'Wyrmbane', giver: 'Slayer master Mira', story: 'An elder wyrm has made its nest on the ice.',
    steps: [qLV('slayer', 80), qK('elder_wyrm', 25)],
    reward: { xp: { slayer: 80000 }, gold: 150000, qp: 3 } },
  // Starfall Crater
  { id: 'dragonfall', region: 'starfall', name: 'Dragonfall', giver: 'Slayer master Mira', after: ['wyrmbane'], story: 'The ancient dragons of the crater are waking.',
    steps: [qK('ancient_dragon', 25)],
    reward: { xp: { attack: 100000, strength: 100000, defence: 100000 }, gold: 300000, qp: 4 } }];
/* ---------- MAIN STORY: The Shattered Runestone (24 chapters, start to end game) ----------
   One long questline, from your first copper ore to the Hollow King. Each chapter follows the one before it and asks for a
   higher total level, so it paces itself against the rest of the game. `chapter` is its number (the Journal lists
   them first, in order). Side quests below teach the newer systems. */
const qTOT = n => ({ t: 'total', n, text: `Reach a total level of ${fmt0(n)}.` });
const qST = (key, n, text) => ({ t: 'stat', key, n, text });
// A talk step: go to someone and speak with them (the Journal shows their line; Talk finishes the step).
const qTK = (who, r, text, say) => ({ t: 'talk', who, r, text: text || `Talk to ${who}.`, say });
const sayAt = (st, who, say) => Object.assign(st, { who, say });
// Each chapter: region, title, giver, story, requirements { sk: skill levels, qp, cb (recommended combat level, advice only) },
// steps, reward (shard: the shard recovered; rekindle: teaches the Rite of Rekindling), and echo (what the giver says after a Rekindling).
const STORY = [
  // ---------- Act I: The Humming Stone ----------
  ['farms', 'A Stone That Hums', 'Elder Maren', 'The grey stone in the village square has begun to hum at night. Elder Maren wants to know what it is made of, and why it has woken.',
    {}, [
      sayAt(qIT({ copper_ore: 5, tin_ore: 5 }, 'Bring Maren 5 copper ore and 5 tin ore to test against the stone.'), 'Elder Maren', 'My grandmother told me never to move that stone. She never told me it would sing.'),
      qTK('Elder Maren', 'farms', 'Watch Maren strike the ore against the stone.', 'Neither copper nor tin. It is older than any ore in the Vale. The old word for it is runestone.')],
    { xp: { mining: 300, smithing: 200 }, gold: 500, qp: 1 }, 'The stone hums louder when you pass. Maren looks at you strangely: "It knows your hand. How can it know your hand?"'],
  ['farms', 'Smoke on the Hill', 'Elder Maren', 'A shard has worked loose from the stone and been dragged into the collapsed cellar on the hill. Something big has been gnawing at it.',
    { sk: { woodcutting: 5, firemaking: 5 } }, [
      sayAt(qIT({ pine_logs: 20 }, 'Bring 20 pine logs to smoke out the cellar.'), 'Elder Maren', 'Whatever is down there, it will not like smoke. Nothing that lives in a cellar does.'),
      sayAt(qDV(0), 'Elder Maren', 'The Cellar Mother. Rats the size of dogs, and she is bigger. Bring the shard back.'),
      qTK('Elder Maren', 'farms', 'Bring the shard back to Maren.', 'Warm. It is warm, like bread from the oven. This is the Shard of Life. There will be others.')],
    { xp: { woodcutting: 900, firemaking: 700, dungeoneering: 500 }, gold: 1500, qp: 1, shard: 'Life' }],
  ['greywood', 'Into Greywood', 'Ranger Holt', 'The stone hums toward the east. Goblins from Greywood were seen near Millbrook the night the shard woke, and Ranger Holt wants to know what they took.',
    { sk: { hunter: 8, attack: 10 }, cb: 15 }, [
      qVIS('greywood'),
      qTK('Ranger Holt', 'greywood', 'Report to Ranger Holt at the forest edge.', 'Goblins don\'t steal stones. Somebody paid them to. Show me you can hold a blade and I\'ll take you in.'),
      sayAt(qK('goblin', 15), 'Ranger Holt', 'Their camp is past the bog. Clear it and look for anything that hums.'),
      qTK('Ranger Holt', 'greywood', 'Tell Holt what you found in the camp.', 'No shard, but tracks. Hounds. They took it to the warrens, and the hounds guard the way.')],
    { xp: { hunter: 1500, attack: 1500, strength: 1000 }, gold: 2500, items: { rations: 10 }, qp: 2 }],
  ['greywood', 'The Hound Pack', 'Ranger Holt', 'The goblins\' hound pack guards the warrens where the shard was taken. Holt needs bait, a hunter\'s eye and a steady bow.',
    { sk: { hunter: 14, cooking: 10, ranged: 12 }, cb: 20 }, [
      sayAt(qIT({ reedperch: 20 }, 'Cook 20 reedperch to bait the hounds away from the warrens.'), 'Ranger Holt', 'Hounds think with their stomachs. Cook something that smells good and they\'ll follow it anywhere.'),
      sayAt(qK('hound', 20), 'Ranger Holt', 'Now. While they\'re eating. Shoot the pack leaders first.'),
      qTK('Ranger Holt', 'greywood', 'Bring Holt the shard the pack leader was wearing.', 'Tied to its collar like a bell. The Shard of Wind. Somebody wanted it hidden where only hounds could find it.')],
    { xp: { hunter: 2500, cooking: 1500, ranged: 2000 }, gold: 4000, qp: 2, shard: 'Wind' }],
  // ---------- Act II: Salt and Iron ----------
  ['saltmarsh', 'Salt and Shadow', 'Captain Ysolde', 'The goblins were paid in Saltmarsh silver. Captain Ysolde of the coast guard knows the smugglers who buy stolen stones, because she used to be one.',
    { sk: { thieving: 18, fishing: 16 }, cb: 25 }, [
      qVIS('saltmarsh'),
      qTK('Captain Ysolde', 'saltmarsh', 'Find Captain Ysolde on the docks.', 'Stones that hum? Vey\'s crew. They work out of a tunnel under the old customs house. First, make the brigands on the coast road talk.'),
      sayAt(qK('bandit', 20), 'Captain Ysolde', 'Brigands sell to Vey. Rough them up and one of them will tell you where the tunnel opens.'),
      qTK('Sela Goldhand', 'saltmarsh', 'Ask Sela Goldhand of the Rogues\' Den where the tunnel opens.', 'Vey owes me money, so I\'ll sell him to you for nothing. The tunnel opens under the fish market. Bring fire: he keeps his ledger in a locked chest.')],
    { xp: { thieving: 3000, fishing: 2500 }, gold: 6000, qp: 2 }],
  ['saltmarsh', 'The Smugglers\' Tunnel', 'Captain Ysolde', 'Captain Vey keeps his best goods underground, and a ledger of every buyer. Ysolde wants the shard back and the ledger burned before anyone else reads it.',
    { sk: { thieving: 22, dungeoneering: 9 }, cb: 28 }, [
      sayAt(qIT({ flame_rune: 100 }, 'Bring 100 flame runes to burn the ledger.'), 'Captain Ysolde', 'Paper burns slow when it\'s wet. Runes don\'t care.'),
      sayAt(qDV(1), 'Captain Ysolde', 'Vey will be at the bottom with his crew. He fights dirty. So do I.'),
      qTK('Captain Ysolde', 'saltmarsh', 'Report to Ysolde.', 'The Shard of Tide. And the ledger names the buyer before Vey: "a man in grey". Take the shard to Ironpeak. Forgemaster Dunn can read stone.')],
    { xp: { magic: 3000, thieving: 4000, dungeoneering: 3000 }, gold: 8000, qp: 2, shard: 'Tide' }],
  ['ironpeak', 'Ironpeak Ascent', 'Forgemaster Dunn', 'The pass to Ironpeak is held by bone sentries that should have stayed in their graves. At the top, Forgemaster Dunn keeps the only forge hot enough to read runestone.',
    { sk: { agility: 25, mining: 25 }, cb: 32 }, [
      qVIS('ironpeak'),
      sayAt(qK('skeleton', 20), 'Warden Sigrun', 'The dead walk the pass at night now. They started when your stone woke. Clear the way.'),
      sayAt(qIT({ iron_bar: 30 }, 'Bring Dunn 30 iron bars to stoke the old forge.'), 'Forgemaster Dunn', 'Runestone? Hah. Everyone says that. Feed my forge and we\'ll see.'),
      qTK('Forgemaster Dunn', 'ironpeak', 'Watch Dunn heat the shards.', 'Twelve colours in the flame. I\'ve read about this and never believed it. Three shards. There are nine more, and one of them is under this mountain.')],
    { xp: { smithing: 6000, mining: 5000, agility: 4000 }, gold: 12000, qp: 2 }],
  ['ironpeak', 'Under the Mountain', 'Forgemaster Dunn', 'The forge-light showed a shard deep in the old dwarf mine, where Forgemaw nests in the slag. The way down has to be dug, carefully.',
    { sk: { mining: 30, archaeology: 28, dungeoneering: 27 }, cb: 38 }, [
      sayAt(qST('digs', 1, 'Complete an excavation to find the dwarves\' old way down (Excavation).'), 'Forgemaster Dunn', 'The dwarves sealed that mine for a reason. Their old stair is buried somewhere under the dig sites.'),
      sayAt(qDV(3), 'Forgemaster Dunn', 'Forgemaw eats ore and anything else. If it swallowed the shard, you\'ll have to get it back out.'),
      qTK('Forgemaster Dunn', 'ironpeak', 'Bring the shard to Dunn.', 'The Shard of Stone. Heavy as the mountain. The diggers found carvings on the way down: a city on the edge of a crater, and a king with a crown of twelve stones.')],
    { xp: { archaeology: 9000, dungeoneering: 7000, mining: 6000 }, gold: 15000, qp: 3, shard: 'Stone', perk: { offline: 1 }, perkText: '+1 offline hour' }],
  ['ironpeak', 'The Brute\'s Toll', 'Forgemaster Dunn', 'With the mine open, warband brutes and marsh lurkers have moved into the upper tunnels. The pass wardens need armour before they can hold them.',
    { sk: { smithing: 35, defence: 32 }, cb: 42 }, [
      sayAt(qIT({ steel_bar: 50 }, 'Bring 50 steel bars for the wardens\' armour.'), 'Warden Sigrun', 'My people are fighting in leather. Give them steel and they\'ll give you the pass.'),
      qK('brute', 20), qK('lurker', 15),
      qTK('Warden Sigrun', 'ironpeak', 'Tell Sigrun the tunnels are clear.', 'The road to Trollmarch is open. The trolls burned the bridges a month ago. Warden Rook will be glad of you.')],
    { xp: { smithing: 10000, defence: 10000 }, gold: 20000, qp: 2 }],
  // ---------- Act III: The March of Barrows ----------
  ['trollmarch', 'Bridges Burned', 'Warden Rook', 'The trolls burned every bridge into the hills. Warden Rook needs them rebuilt before anyone can follow the shard trail into the barrows.',
    { sk: { construction: 42, woodcutting: 45 }, cb: 48 }, [
      qVIS('trollmarch'),
      qTK('Warden Rook', 'trollmarch', 'Find Warden Rook at the river.', 'Three bridges in a month. The hill brutes guard the crossings while the trolls burn them. I need wood, nails and someone who can swing a hammer and a sword.'),
      qIT({ plank_3: 60, nails: 100 }, 'Bring 60 elm planks and 100 nails for the bridge.'),
      sayAt(qK('ogre', 20), 'Ferryman Bodo', 'The brutes come at dusk. Hold them off while the bridge goes up.'),
      qTK('Warden Rook', 'trollmarch', 'Walk the new bridge with Rook.', 'Good work. The barrows are across the river. One of them has a knight in it who never left his post.')],
    { xp: { construction: 16000, woodcutting: 12000 }, gold: 30000, qp: 3 }],
  ['trollmarch', 'The Grave Knight\'s Oath', 'Warden Rook', 'A knight sworn to guard the next shard still walks the barrows three hundred years after he died. He will not rest until his oath is kept or ended.',
    { sk: { prayer: 43, dungeoneering: 36, slayer: 35 }, cb: 52 }, [
      sayAt(qIT({ bones: 50 }, 'Bring 50 bones for the burial rites.'), 'Brother Aldo', 'Solenne does not like the dead to wander. We will give him the rites he never had.'),
      sayAt(qDV(4), 'Brother Aldo', 'His order kept a chapel by the river. It flooded. Sister Brine keeps it now, and she is not a sister of anything good.'),
      sayAt(qK('grave_knight', 10), 'Warden Rook', 'His oath-brothers still march with him. Lay them down first.'),
      qTK('Warden Rook', 'trollmarch', 'Speak with the Grave Knight\'s spirit.', 'I swore to keep the light shard from the Hollow King. The trolls took it from my grave. Take it back, and I can sleep.')],
    { xp: { prayer: 18000, slayer: 10000, dungeoneering: 8000 }, gold: 36000, qp: 3 }],
  ['trollmarch', 'Troll Country', 'Warden Rook', 'The stonehides have the Shard of Light buried under their hall, out of the sun they hate. They will not trade it, and the march is hungry.',
    { sk: { cooking: 50, agility: 48, strength: 50 }, cb: 58 }, [
      sayAt(qIT({ bluefin: 60 }, 'Bring 60 cooked bluefin to feed the march.'), 'Grub the ogre', 'Grub cooks for wardens now. Wardens eat lots. Bring fish, Grub makes them strong.'),
      sayAt(qK('troll', 25), 'Warden Rook', 'Up the hill at dawn. Stonehides are slow in the light.'),
      qTK('Warden Rook', 'trollmarch', 'Bring the shard back across the bridge.', 'The Shard of Light. The knight can rest now. And there\'s a man in grey on the east road asking for you by name.')],
    { xp: { cooking: 22000, strength: 20000, agility: 15000 }, gold: 45000, qp: 3, shard: 'Light' }],
  // ---------- Act IV: The Burning Waste ----------
  ['ashen', 'Ash on the Wind', 'The Hooded Stranger', 'A stranger in grey has followed the shard trail since Saltmarsh. In the Ashen Wastes, where the First City\'s fire came down, he finally speaks to you.',
    { sk: { firemaking: 60, divination: 55 }, cb: 62 }, [
      qVIS('ashen'),
      qTK('The Hooded Stranger', 'ashen', 'Meet the stranger at the edge of the ash.', 'I bought the shard from Vey\'s crew to keep it from worse buyers. I could not hold it long. The shards do not like me. You have six. That is more than anyone in three hundred years.'),
      sayAt(qK('wraith', 25), 'The Hooded Stranger', 'The shades here are what is left of the First City. They are drawn to the shards. Lay them down.'),
      qTK('The Hooded Stranger', 'ashen', 'Hear what the stranger has to teach.', 'There is a rite the Runekeepers kept. When the Hollow pushes through, a keeper pours everything they know into the stone and lets it flare. It drives the Hollow back for an age, and the world begins again. It costs the keeper everything. I will teach it to you, in case it comes to that.')],
    { xp: { firemaking: 30000, divination: 30000 }, gold: 60000, qp: 3, rekindle: 1, perkText: 'You can now rekindle the stone (the Rekindling)' },
    'The stranger looks at you for a long time. "You have done this before. I can see it in the way the ash moves around you. Welcome back, keeper."'],
  ['ashen', 'The Barrow Lords', 'The Hooded Stranger', 'The barrow lords were King Oren\'s generals. They still serve him, and they keep the Shard of Shadow in the catacombs under the waste, warded by the Ash Warden.',
    { sk: { prayer: 62, magic: 60, dungeoneering: 54 }, cb: 68 }, [
      sayAt(qK('barrow_lord', 20), 'The Hooded Stranger', 'They swore to Oren before he was hollow. Mordaine has been waiting a long time for them.'),
      sayAt(qDV(6), 'The Hooded Stranger', 'The Ash Warden was a Runekeeper once. I knew him. Do not listen to anything he says.'),
      qTK('The Hooded Stranger', 'ashen', 'Bring the shard out of the catacombs.', 'The Shard of Shadow. Cold, even here. The cinder giants have the next one. They set it in a crown.')],
    { xp: { prayer: 40000, magic: 40000, dungeoneering: 20000 }, gold: 80000, qp: 3, shard: 'Shadow' }],
  ['ashen', 'Ember and Drake', 'The Hooded Stranger', 'The cinder giants have set the Shard of Flame in a forge-crown, and the ash drakes nest around their forge. Pyromancer Vell says the crown can be broken with the right metal.',
    { sk: { smithing: 68, crafting: 65, ranged: 65 }, cb: 72 }, [
      sayAt(qIT({ duskiron_bar: 40 }, 'Bring 40 duskiron bars to forge a crown-breaker.'), 'Pyromancer Vell', 'Duskiron does not melt in giant-fire. Hit the crown with it and the shard will fall out.'),
      sayAt(qK('ash_drake', 15), 'Tanner Mott', 'Drakes first. Shoot them out of the sky before they can dive.'),
      qK('ember_giant', 20),
      qTK('The Hooded Stranger', 'ashen', 'Meet the stranger outside the giants\' forge.', 'The Shard of Flame. Eight. The rest are in the north, where my sister lives. Take a ship from Saltmarsh. Do not take the coast road.')],
    { xp: { smithing: 50000, crafting: 45000, ranged: 40000 }, gold: 100000, qp: 3, shard: 'Flame', perk: { xpAll: .01 }, perkText: '+1% xp in every skill' }],
  // ---------- Act V: The Frozen Ledger ----------
  ['frostmere', 'Into the Cold', 'Seer Ilwen', 'The only safe way to Frostmere is by sea, past the drowned keep where the Lady of the Tide pulls ships under. Seer Ilwen is waiting on the other side.',
    { sk: { sailing: 70, fishing: 70, dungeoneering: 63 }, cb: 78 }, [
      sayAt(qIT({ rations: 30 }, 'Pack 30 rations for the crossing.'), 'Harbourmaster Quill', 'North? Nobody sails north. Fine. You\'ll need food for a week and a crew that doesn\'t ask questions.'),
      sayAt(qDV(7), 'Harbourmaster Quill', 'The Lady of the Tide sits in the drowned keep halfway across. Go in and stop her or you\'ll never reach the ice.'),
      qVIS('frostmere'),
      qTK('Jarl Eirik', 'frostmere', 'Present yourself to Jarl Eirik.', 'A southerner who beat the Lady. Ilwen said you would come. She says a lot of things.'),
      qTK('Seer Ilwen', 'frostmere', 'Find Seer Ilwen at the frozen lake.', 'My brother sent you. Cael. He will not have told you his name. The ice shows me three shards: one in the grotto, one in a lich\'s keeping, and one in a wyrm\'s song.')],
    { xp: { sailing: 60000, fishing: 60000, dungeoneering: 30000 }, gold: 130000, qp: 3 }],
  ['frostmere', 'The Rime Colossus', 'Seer Ilwen', 'A colossus of ice guards the crystal grotto, and the Prism Golem inside has grown into the Shard of Frost. Ilwen says the shard sings.',
    { sk: { runecrafting: 75, magic: 75, dungeoneering: 72 }, cb: 82 }, [
      sayAt(qIT({ frost_rune: 500, flame_rune: 500 }, 'Bring 500 frost and 500 flame runes to unbind the grotto\'s ward.'), 'Seer Ilwen', 'The grotto is warded with frost. Fight it with frost and fire together, the way the Runekeepers did.'),
      qK('rime_colossus', 15),
      sayAt(qDV(8), 'Seer Ilwen', 'The Golem is made of the shard\'s light. Break it and the shard is what is left.'),
      qTK('Seer Ilwen', 'frostmere', 'Bring the shard to Ilwen.', 'The Shard of Frost. Listen to it. Nine voices now. The lich has been listening too.')],
    { xp: { runecrafting: 80000, magic: 60000 }, gold: 160000, qp: 3, shard: 'Frost' }],
  ['frostmere', 'The Lich\'s Ledger', 'Seer Ilwen', 'The pale lich of Frostmere has kept a ledger of every shard since the Sundering, and holds the Shard of Void to write it with. Dusk knights guard his keep.',
    { sk: { thieving: 78, herblore: 76 }, cb: 85 }, [
      sayAt(qIT({ potion_8: 20 }, 'Brew 20 strong potions for the siege.'), 'Brother Aldo', 'The lich\'s cold gets into the blood. Drink one of these every hour.'),
      qK('shadow_knight', 20),
      sayAt(qK('lich', 10), 'Seer Ilwen', 'He will rise again if his ledger stays whole. Steal it while he is down.'),
      qTK('Seer Ilwen', 'frostmere', 'Bring Ilwen the ledger.', 'The Shard of Void, and the ledger. Every shard, every keeper, every age. And at the end, in fresh ink: your name.')],
    { xp: { thieving: 90000, herblore: 70000 }, gold: 200000, qp: 4, shard: 'Void' }],
  ['frostmere', 'Wyrm Song', 'Seer Ilwen', 'The thunder wyrms keep the Shard of Storm in their song. They do not give it to anyone who has not earned their trust, and they do not trust anything that walks.',
    { sk: { summoning: 80, hunter: 80, defence: 80 }, cb: 88 }, [
      sayAt(qST('slayTasks', 1, 'Finish a Slayer task to prove you hunt the Hollow\'s spawn.'), 'Slayer Master Mira', 'The wyrms hate the void stalkers more than they hate you. Kill what crawls out of the north and they will hear about it.'),
      sayAt(qK('elder_wyrm', 20), 'Seer Ilwen', 'The young wyrms will test you. Beat them without breaking.'),
      qTK('Seer Ilwen', 'frostmere', 'Sing with the eldest wyrm.', 'It gave you the Shard of Storm. Eleven. The last two are in the crater. Cael is waiting there.')],
    { xp: { summoning: 100000, hunter: 90000, defence: 80000 }, gold: 250000, qp: 4, shard: 'Storm' }],
  // ---------- Act VI: Starfall ----------
  ['starfall', 'The Crater\'s Edge', 'The Hooded Stranger', 'Every shard now points to Starfall Crater, where the star first fell and the First City fell after it. The crater wall is a hard climb, and primeval drakes hunt its ledges.',
    { sk: { agility: 85, divination: 85 }, cb: 92 }, [
      qVIS('starfall'),
      sayAt(qK('ancient_dragon', 15), 'The Hooded Stranger', 'The drakes were here before the star. They do not care about shards. They care about you being on their wall.'),
      qTK('The Hooded Stranger', 'starfall', 'Meet the stranger on the crater rim.', 'The Hall of Stars. My order\'s home. The vault below it answers to starlight, and the star itself still guards it.')],
    { xp: { agility: 150000, divination: 120000 }, gold: 300000, qp: 4 }],
  ['starfall', 'The Vault of Stars', 'The Hooded Stranger', 'The Starfall Vault opens only to starlight. Its keeper is the Fallen Star: the star\'s own spirit, gone mad guarding the Shard of Star for a thousand years.',
    { sk: { divination: 90, invention: 85, dungeoneering: 90 }, cb: 94 }, [
      sayAt(qST('stars', 3, 'Mine 3 fallen stars to the end to gather their light (Mining).'), 'The Hooded Stranger', 'The vault lock is a Runekeeper device. It needs starlight, and someone who understands machines.'),
      sayAt(qDV(10), 'The Hooded Stranger', 'Do not hate it. It has been alone longer than anything.'),
      qTK('The Hooded Stranger', 'starfall', 'Bring the shard out of the vault.', 'The Shard of Star. Only one left: the Primal, the heart of the heart. The Hollow Below has it. Before we go down there, there is something you should see.')],
    { xp: { divination: 200000, invention: 150000, dungeoneering: 100000 }, gold: 400000, qp: 4, shard: 'Star' }],
  ['starfall', 'Every Shard', 'Elder Maren', 'Under Starfall Basin lie the ruins of the First City. Elder Maren has walked all the way from Millbrook to see what her family hid, and to learn the truth about King Oren.',
    { sk: { archaeology: 90, crafting: 88, smithing: 88 }, cb: 94 }, [
      sayAt(qST('donated', 5, 'Give 5 restored artefacts to the collectors (Excavation).'), 'Elder Maren', 'The diggers say there are libraries down there. My grandmother\'s grandmother wrote in them.'),
      sayAt(qIT({ embersteel_bar: 25, starstone: 10 }, 'Bring 25 embersteel bars and 10 starstones to forge a frame for the shards.'), 'Forgemaster Dunn', 'I walked up from Ironpeak for this. Twelve shards need a frame that won\'t melt. Bring me the metal.'),
      qTK('Elder Maren', 'starfall', 'Read the last page of the Runekeepers\' library with Maren.', 'King Oren tried to hold the stone alone. It broke because nobody can. The keeper who hid it in Millbrook wrote one line at the end: "Whoever comes for it, let them carry it together."')],
    { xp: { archaeology: 250000, crafting: 200000, smithing: 150000 }, gold: 500000, qp: 5 }],
  ['starfall', 'The Hollow Deep', 'The Hooded Stranger', 'The last shard lies in the Hollow Deep, held by the hunger the star fell out of. The stranger is going with you, and he finally tells you his name.',
    { sk: { dungeoneering: 99, slayer: 92, prayer: 90 }, qp: 100, cb: 96 }, [
      qTK('The Hooded Stranger', 'starfall', 'Talk to the stranger before you go down.', 'My name is Cael. I was a Runekeeper when Oren broke the stone. The Hollow touched me then, and it has kept me alive ever since. When the stone is whole, it will let me go. I would like that.'),
      sayAt(qDV(11), 'Cael', 'It will show you what you want most. Do not take it.'),
      qTK('Cael', 'starfall', 'Climb out of the Deep with Cael.', 'The Shard of Primal. All twelve. Take them home. The Hollow King will follow the light. Let him.')],
    { xp: { dungeoneering: 300000, slayer: 250000, prayer: 200000 }, gold: 750000, qp: 5, shard: 'Primal', perk: { xpAll: .02, offline: 2 }, perkText: '+2% xp in every skill, +2 offline hours' }],
  ['farms', 'The Runestone Whole', 'Elder Maren', 'With every shard home, the Runestone can be made whole again in Millbrook\'s square. The Hollow King has followed the light all the way from the crater.',
    { sk: { runecrafting: 95, smithing: 95, construction: 95 }, cb: 98 }, [
      qVIS('farms'),
      sayAt(qIT({ lunarite_bar: 50, star_rune: 500, primal_rune: 100 }, 'Bring 50 lunarite bars, 500 star runes and 100 primal runes to bind the shards.'), 'Elder Maren', 'Set them in Dunn\'s frame, one rune at a time. Wind, Tide, Stone, Flame. All twelve.'),
      sayAt(qK('hollow_king', 1), 'Cael', 'He is at the crater rim, coming this way. Meet him there, keeper. End it.'),
      qTK('Elder Maren', 'farms', 'Stand with Maren as the stone wakes.', 'Listen. It is not humming any more. It is singing. Cael? He is gone. He was smiling.')],
    { xp: { runecrafting: 400000, smithing: 400000, construction: 400000, attack: 200000, strength: 200000, defence: 200000 }, gold: 2000000, qp: 8, perk: { xpAll: .06, rare: .03, offline: 4 }, perkText: '+6% xp in every skill, +3% rare finds, +4 offline hours' },
    'Maren smiles. "Again, keeper? The stone will be glad of you. It always is."'],
];
STORY.forEach(([region, name, giver, text, req, steps, reward, echo], i) => NEW_QUESTS.push({ id: 'story' + (i + 1), chapter: i + 1, region, name: `${i + 1}. ${name}`, giver, after: i ? ['story' + i] : [], req: { sk: req.sk || {}, qp: req.qp || 0, cb: req.cb || 0 }, story: text, echo, steps, reward }));
// side quests that show the newer systems
NEW_QUESTS.push(
  { id: 'side_star', region: 'ironpeak', name: 'Chasing Stars', giver: 'Forgemaster Dunn', after: ['story7'], story: 'A star has come down somewhere. Dunn wants stardust for his anvil.', steps: [qLV('mining', 30), qST('stars', 1, 'Mine a fallen star to the end (watch for it in Mining or on the Timers list).')], reward: { xp: { mining: 8000 }, items: { stardust: 200 }, qp: 1 } },
  { id: 'side_dig', region: 'saltmarsh', name: 'Treasure of the Tides', giver: 'Captain Ysolde', after: ['story6'], story: 'Ysolde’s grandmother buried something on the coast. Dig it up.', steps: [qLV('archaeology', 20), qST('digs', 3, 'Complete 3 excavations.'), qST('donated', 1, 'Give a restored artefact to the collectors.')], reward: { xp: { archaeology: 9000 }, gold: 15000, qp: 2 } },
  { id: 'side_trail', region: 'greywood', name: 'The Long Trail', giver: 'Ranger Holt', after: ['story4'], story: 'Holt wants to see you track something all the way home.', steps: [qLV('hunter', 20), qST('trails', 1, 'Follow a trail to its end (Trapping).')], reward: { xp: { hunter: 5000 }, gold: 6000, qp: 1 } },
  { id: 'side_errand', region: 'farms', name: 'Running Errands', giver: 'Elder Maren', after: ['story2'], story: 'The village needs a runner while the roads are safe.', steps: [qLV('agility', 10), qST('errands', 3, 'Finish 3 errands (Athletics).')], reward: { xp: { agility: 3000 }, gold: 4000, qp: 1 } },
  { id: 'side_exped', region: 'greywood', name: 'Beyond the Map', giver: 'Ranger Holt', after: ['story5'], story: 'Holt’s maps are blank past the river. Send a runner to fill them in.', steps: [qLV('agility', 25), qST('expeds', 2, 'Send 2 expeditions out and bring them home (Athletics).')], reward: { xp: { agility: 8000 }, gold: 10000, qp: 1 } },
  { id: 'side_plate', region: 'saltmarsh', name: 'A Perfect Plate', giver: 'Captain Ysolde', after: ['story5'], story: 'The captain’s table has standards.', steps: [qLV('cooking', 30), qST('perfect', 5, 'Cook 5 perfect dishes.')], reward: { xp: { cooking: 10000 }, gold: 12000, qp: 1 } },
  { id: 'side_gem', region: 'ironpeak', name: 'Without a Flaw', giver: 'Forgemaster Dunn', after: ['story8'], story: 'Dunn’s daughter is getting married and he wants the best stones.', steps: [qLV('crafting', 40), qST('flawless', 3, 'Cut 3 flawless gems.')], reward: { xp: { crafting: 15000 }, gold: 25000, qp: 1 } },
  { id: 'side_strike', region: 'ironpeak', name: 'Masterwork', giver: 'Forgemaster Dunn', after: ['story9'], story: 'Strike true and the metal remembers it.', steps: [qLV('smithing', 45), qST('master', 5, 'Land 5 masterwork strikes (Smithing).')], reward: { xp: { smithing: 20000 }, gold: 30000, qp: 2 } },
  { id: 'side_vats', region: 'trollmarch', name: 'Slow Brew', giver: 'Warden Rook', after: ['story11'], story: 'Rook’s men need tonics that take time to steep.', steps: [qLV('herblore', 45), qST('vats', 5, 'Finish 5 vats (Apothecary).')], reward: { xp: { herblore: 25000 }, gold: 35000, qp: 1 } },
  { id: 'side_prize', region: 'trollmarch', name: 'The Prize Marrow', giver: 'Warden Rook', after: ['story12'], story: 'The hill folk hold a harvest show, and Rook has a bet on.', steps: [qLV('farming', 50), qST('prize', 1, 'Grow a prize harvest.')], reward: { xp: { farming: 30000 }, gold: 40000, qp: 1 } },
  { id: 'side_heist', region: 'ashen', name: 'The Ash Vault Job', giver: 'The Hooded Stranger', after: ['story13'], story: 'The stranger needs something from a vault, quietly.', steps: [qLV('thieving', 55), qST('heists', 2, 'Pull off 2 heists (Thievery).')], reward: { xp: { thieving: 50000 }, gold: 80000, qp: 2 } },
  { id: 'side_finish', region: 'ashen', name: 'All or Nothing', giver: 'The Hooded Stranger', after: ['story14'], story: 'Hold back, build up, then spend it all in one blow.', steps: [qST('fullfin', 3, 'Use a finisher 3 times with a full Fury, Marks or Charge bar.')], reward: { xp: { attack: 30000, ranged: 30000, magic: 30000 }, gold: 60000, qp: 2 } },
  { id: 'side_slayer', region: 'trollmarch', name: "Slayer's Oath", giver: 'Warden Rook', after: ['story10'], story: 'The march needs a slayer it can count on.', steps: [qLV('slayer', 40), qST('slayTasks', 5, 'Finish 5 slayer tasks.')], reward: { xp: { slayer: 30000 }, gold: 40000, qp: 2 } },
  { id: 'side_sea', region: 'saltmarsh', name: 'Sea Legs', giver: 'Captain Ysolde', after: ['story6'], story: 'Every captain started as a deckhand.', steps: [qLV('sailing', 25), qST('voyages', 5, 'Complete 5 voyages (Seafaring).')], reward: { xp: { sailing: 12000 }, gold: 20000, qp: 2 } },
  { id: 'side_market', region: 'farms', name: 'Buy Low', giver: 'Elder Maren', after: ['story3'], story: 'Maren wants to see if you can make the market work for you.', steps: [qST('mkTrades', 10, 'Make 10 trades on the Market.')], reward: { gold: 15000, qp: 1 } },
  { id: 'side_tele', region: 'frostmere', name: 'Shortcuts', giver: 'Seer Ilwen', after: ['story16'], story: 'Ilwen walks nowhere. She can teach you the same.', steps: [qLV('magic', 60), qST('teles', 5, 'Teleport 5 times.')], reward: { xp: { magic: 60000 }, gold: 60000, qp: 1 } });
for (const q of NEW_QUESTS) { if (!q.reward.perkText && q.reward.perk) delete q.reward.perk; QUESTS.push(q); QUEST[q.id] = q; QUEST_REGION[q.id] = q.region; const R = MAPR[q.region]; if (!R.quests.includes(q.id)) R.quests.push(q.id); }
// RuneScape-style rules for every side quest: 'train to level X' steps become requirements to start, a ruin clear needs its
// Delving level, each region's quests need the main-story chapter that opens the region, and every quest ends by reporting back.
const REGION_GATE = { greywood: 'story3', saltmarsh: 'story5', ironpeak: 'story7', trollmarch: 'story10', ashen: 'story13', frostmere: 'story16', starfall: 'story20' };
for (const q of QUESTS) {
  if (q.chapter) continue;
  const R = q.req || (q.req = {}); R.sk = R.sk || {};
  for (const st of q.steps) {
    if (st.t === 'lv') R.sk[st.skill] = Math.max(R.sk[st.skill] || 0, st.lv);
    if (st.t === 'total') R.total = Math.max(R.total || 0, st.n);
    if (st.t === 'delve') R.sk.dungeoneering = Math.max(R.sk.dungeoneering || 0, SKILLS.dungeoneering.actions[st.i].lv);
  }
  q.steps = q.steps.filter(st => st.t !== 'lv' && st.t !== 'total');
  const where = QUEST_REGION[q.id] || q.region;
  q.steps.push(qTK(q.giver, where, q.steps.length ? `Report back to ${q.giver}.` : `Talk to ${q.giver}.`));
  const gate = REGION_GATE[where], later = (q.after || []).some(id => /^story\d+$/.test(id) && +id.slice(5) >= +(gate || 'story0').slice(5));
  if (gate && !later) q.after = [...new Set([...(q.after || []), gate])];
  const foes = q.steps.filter(st => st.t === 'kill').map(st => (MONSTERS.find(m => m.id === st.mon) || {}).lv || 0); if (foes.length) R.cb = Math.min(99, Math.max(...foes) + 4);
}
for (const q of QUESTS) for (const s of q.steps) { if (s.t === 'kill' && !MONSTERS.some(m => m.id === s.mon)) throw new Error('quest monster ' + s.mon); if (s.t === 'items') for (const i in s.items) if (!ITEMS[i]) throw new Error('quest item ' + i); }

/* ======================= REGIONAL CHALLENGES =======================
   Each region has Easy, Medium and Hard challenge tiers, each a checklist of tasks. Finish every task in a tier
   and its reward pays out by itself: gold, items and a permanent perk themed on the region. */
const cK = (mon, n) => ({ text: `Defeat ${n} ${low(n > 1 ? plural(MON_ROWS_NAME(mon)) : MON_ROWS_NAME(mon))}`, test: () => (S.kills[mon] || 0) >= n, prog: () => [Math.min(n, S.kills[mon] || 0), n] });
const cL = (sk, lv) => ({ text: `Reach ${SKILLS[sk].name} level ${lv}`, test: () => lvl(S.skills[sk]) >= lv, prog: () => [Math.min(lv, lvl(S.skills[sk])), lv] });
const cD = (i, n = 1) => ({ text: `Clear the ${low(SKILLS.dungeoneering.actions[i].name)}${n > 1 ? ` ${n} times` : ''}`, test: () => (S.delve[i] || 0) >= n, prog: () => [Math.min(n, S.delve[i] || 0), n] });
const cQ = id => ({ q: id, text: `Complete ${QUEST[id].name}`, test: () => !!S.qdone[id], prog: () => [S.qdone[id] ? 1 : 0, 1] });
const cS = (key, n, text) => ({ text, test: () => (S.st[key] || 0) >= n, prog: () => [Math.min(n, S.st[key] || 0), n] });
const cT = n => ({ text: `Reach a total level of ${n.toLocaleString()}`, test: () => total() >= n, prog: () => [Math.min(n, total()), n] });
const cV = r => ({ text: `Visit ${MAPR[r].name}`, test: () => !!S.seen[r], prog: () => [S.seen[r] ? 1 : 0, 1] });
const CHALLENGES = {
  farms: [
    { tasks: [cV('farms'), cK('chicken', 25), cK('cow', 25), cK('sheep', 25)], reward: { gold: 2000, perk: { xp: { cooking: .03 } }, text: '+3% Cooking xp' } },
    { tasks: [cQ('farm_hand'), cQ('spark'), cL('farming', 25), cL('cooking', 25)], reward: { gold: 10000, items: { portent: 10 }, perk: { grow: .03 }, text: 'Crops grow 3% faster' } },
    { tasks: [cQ('crows'), cQ('cellar'), cD(0, 10), cL('farming', 60)], reward: { gold: 50000, perk: { grow: .05, xp: { farming: .05 } }, text: 'Crops grow 5% faster, +5% Cultivation xp' } }],
  greywood: [
    { tasks: [cV('greywood'), cK('goblin', 25), cK('hound', 15), cL('woodcutting', 15)], reward: { gold: 3000, perk: { xp: { woodcutting: .03 } }, text: '+3% Woodcutting xp' } },
    { tasks: [cQ('woodsman'), cQ('goblins'), cL('hunter', 30), cD(4)], reward: { gold: 15000, perk: { speed: { woodcutting: .03, hunter: .03 } }, text: '+3% Woodcutting and Trapping speed' } },
    { tasks: [cQ('warchief'), cQ('chapel_bells'), cD(5, 10), cL('woodcutting', 70)], reward: { gold: 75000, perk: { speed: { woodcutting: .05 }, rare: .01 }, text: '+5% Woodcutting speed, +1% rare finds' } }],
  saltmarsh: [
    { tasks: [cV('saltmarsh'), cK('bandit', 25), cK('shambler', 15), cL('fishing', 20)], reward: { gold: 4000, perk: { xp: { fishing: .03 } }, text: '+3% Fishing xp' } },
    { tasks: [cQ('folly'), cQ('smugglers'), cD(1), cS('voyages', 10, 'Complete 10 voyages')], reward: { gold: 20000, items: { lifeward: 3 }, perk: { speed: { fishing: .03, sailing: .03 } }, text: '+3% Fishing and Seafaring speed' } },
    { tasks: [cQ('low_tide'), cQ('marsh_lights'), cQ('gambit'), cD(2, 10)], reward: { gold: 100000, perk: { speed: { thieving: .05 }, slots: 10 }, text: '+5% Thievery speed, +10 bank slots' } }],
  ironpeak: [
    { tasks: [cV('ironpeak'), cK('skeleton', 25), cK('boar', 25), cL('mining', 30)], reward: { gold: 6000, perk: { xp: { mining: .03 } }, text: '+3% Mining xp' } },
    { tasks: [cQ('stars'), cQ('deep_vein'), cK('brute', 30), cD(3)], reward: { gold: 30000, perk: { speed: { mining: .03, smithing: .03 } }, text: '+3% Mining and Smithing speed' } },
    { tasks: [cQ('bone_pass'), cQ('forgemaster'), cD(3, 10), cL('smithing', 75)], reward: { gold: 150000, perk: { speed: { mining: .05 }, save: .02 }, text: '+5% Mining speed, 2% chance to keep materials' } }],
  trollmarch: [
    { tasks: [cV('trollmarch'), cK('ogre', 25), cK('troll', 25), cL('slayer', 40)], reward: { gold: 10000, perk: { xp: { slayer: .03 } }, text: '+3% Slayer xp' } },
    { tasks: [cQ('troll_bridge'), cQ('ogre_feast'), cK('grave_knight', 50), cD(6)], reward: { gold: 50000, items: { greater_portent: 5 }, perk: { dmg: .02 }, text: '+2% combat damage' } },
    { tasks: [cQ('barrow_watch'), cQ('stalker'), cD(6, 10), cL('hunter', 70)], reward: { gold: 200000, perk: { def: .03, speed: { hunter: .05 } }, text: '+3% defence, +5% Trapping speed' } }],
  ashen: [
    { tasks: [cV('ashen'), cK('wraith', 25), cK('ember_giant', 25), cL('firemaking', 60)], reward: { gold: 15000, perk: { xp: { firemaking: .03 } }, text: '+3% Pyrecraft xp' } },
    { tasks: [cQ('drake_scales'), cK('ash_drake', 50), cD(9)], reward: { gold: 80000, perk: { speed: { crafting: .03, firemaking: .03 } }, text: '+3% Crafting and Pyrecraft speed' } },
    { tasks: [cQ('ember_heart'), cQ('wraith_hunt'), cD(9, 10), cL('crafting', 85)], reward: { gold: 300000, perk: { extra: .02, xp: { prayer: .05 } }, text: '2% chance to make or gather twice, +5% Prayer xp' } }],
  frostmere: [
    { tasks: [cV('frostmere'), cK('rime_colossus', 25), cK('shadow_knight', 25), cL('magic', 70)], reward: { gold: 25000, perk: { xp: { magic: .03 } }, text: '+3% Magic xp' } },
    { tasks: [cQ('frozen_keep'), cQ('wyrmbane'), cK('lich', 50), cD(7)], reward: { gold: 120000, perk: { speed: { divination: .03, magic: .03 } }, text: '+3% Starlore and Magic speed' } },
    { tasks: [cQ('crystal_song'), cQ('lich_bargain'), cD(8, 10), cL('divination', 90)], reward: { gold: 500000, perk: { rare: .02, offline: 1 }, text: '+2% rare finds, +1 offline hour' } }],
  starfall: [
    { tasks: [cV('starfall'), cK('ancient_dragon', 10), cT(1500), cL('dungeoneering', 80)], reward: { gold: 50000, perk: { xp: { dungeoneering: .03 } }, text: '+3% Delving xp' } },
    { tasks: [cQ('story21'), cQ('story23'), cK('hollow_king', 10), cD(10)], reward: { gold: 250000, items: { star_shard_10: 5 }, perk: { xpAll: .02 }, text: '+2% xp in every skill' } },
    { tasks: [cQ('dragonfall'), cQ('story24'), cD(11, 10), cT(2500)], reward: { gold: 1000000, perk: { xpAll: .03, speedAll: .03 }, text: '+3% xp and speed in every skill' } }],
};
const CHAL_TIERS = ['Easy', 'Medium', 'Hard'];
ach('chal_easy', 'Exploration', 'Pathfinder', 'Finish every Easy regional challenge.', 10, () => MAP_REGIONS.every(r => S.chal && S.chal[r.id + ':0']));
ach('chal_all', 'Exploration', 'Master of the realm', 'Finish every regional challenge.', 30, () => MAP_REGIONS.every(r => [0, 1, 2].every(t => S.chal && S.chal[r.id + ':' + t])));

/* ======================= REGIONAL SKILLING BONUSES =======================
   Skilling works anywhere, but each region suits some skills: while you're there they train faster and give more xp. */
const REGION_SKILLS = {
  farms: { farming: .1, cooking: .1, herblore: .1 },
  greywood: { woodcutting: .1, hunter: .1, fletching: .1 },
  saltmarsh: { fishing: .1, sailing: .1, thieving: .1 },
  ironpeak: { mining: .1, smithing: .1, construction: .1 },
  trollmarch: { agility: .1, slayer: .1, prayer: .1 },
  ashen: { firemaking: .1, crafting: .1, runecrafting: .1 },
  frostmere: { divination: .1, archaeology: .1, magic: .1 },
  starfall: { invention: .1, summoning: .1, dungeoneering: .1 },
};
for (const r of MAP_REGIONS) r.skills = REGION_SKILLS[r.id] || {};

/* ======================= GUIDE: the first hour =======================
   A short walkthrough for new players. Each step names a goal, can point at the thing to tap ("Show me"),
   and pays a small reward. New saves start with it; anyone can restart it from Options or skip it. */
const GUIDE = [
  { title: 'Chop some wood', text: `Open ${SKILLS.woodcutting.name} and tap the pine tree. Gather 10 pine logs.`, view: 'woodcutting', sel: '[data-act]', test: () => (S.bank.pine_logs || 0) >= 10 || lvl(S.skills.woodcutting) >= 5, reward: { coins: 100 } },
  { title: 'Light a fire', text: `In ${SKILLS.firemaking.name}, burn some logs. Bonfires keep burning while you add more.`, view: 'firemaking', sel: '[data-act]', test: () => lvl(S.skills.firemaking) >= 3, reward: { coins: 100 } },
  { title: 'Mine copper and tin', text: `${SKILLS.mining.name} the copper and tin rock until you have 5 of each ore.`, view: 'mining', sel: '[data-act]', test: () => (S.bank.copper_ore || 0) >= 5 && (S.bank.tin_ore || 0) >= 5 || lvl(S.skills.smithing) >= 3, reward: { coins: 150 } },
  { title: 'Smelt bronze', text: `In ${SKILLS.smithing.name}, smelt 3 bronze bars. Charcoal (from Pyrecraft) reheats the metal: white-hot metal counts two strikes a hit.`, view: 'smithing', sel: '[data-act]', test: () => (S.bank.bronze_bar || 0) >= 3 || lvl(S.skills.smithing) >= 5, reward: { coins: 150 } },
  { title: 'Arm yourself', text: 'Smith a bronze weapon, then open Gear (or tap it in your bank) and wear it.', view: 'smithing', sel: '[data-grp]', test: () => !!S.equip.weapon, reward: { coins: 200 } },
  { title: 'Your first fight', text: 'Open Attack and fight chickens. They don\'t fight back. Defeat 5.', view: 'combat', sel: '[data-mon="chicken"]', test: () => (S.kills.chicken || 0) >= 5, reward: { roast_chicken: 10 } },
  { title: 'Abilities and options', text: 'In the Attack screen, open the Options tab under the fight. Abilities fire by themselves while auto-fire is on; turn it off to fire them yourself. Food, potions, prayers and the ability bar are set up there too.', view: 'combat', sel: '[data-do="cbtab"][data-k="opt"]', test: () => S.guide && S.guide.sawCbOpt, reward: { coins: 150 } },
  { title: 'Cook a meal', text: `Cook 5 roast chickens in ${SKILLS.cooking.name}. Food heals you in fights.`, view: 'cooking', sel: '[data-act="roast_chicken"]', test: () => lvl(S.skills.cooking) >= 3, reward: { coins: 200 } },
  { title: 'Begin the story', text: 'Open the Journal and start Chapter 1 of the main story. The story takes you from here to the end of the game; side quests sit in the region tabs.', view: 'journal', sel: '[data-qstart]', test: () => Object.keys(S.quests).length + Object.keys(S.qdone).length > 0, reward: { coins: 300 } },
  { title: 'See the world', text: 'Open the Map and travel to Greywood. Each region has its own monsters, quests and skilling bonuses.', view: 'map', sel: '[data-region="greywood"]', test: () => !!S.seen.greywood, reward: { coins: 300 } },
  { title: 'Queue it up', text: 'Under the skill list, tap Add tasks, then tap a few actions. They run one after another, even offline.', view: null, sel: '[data-do="qmode"]', test: () => S.queue.length > 0 || (S.st.queued || 0) > 0, reward: { coins: 300 } },
  { title: 'Make a sale', text: 'Open the Market and sell something you don\'t need. Prices drift over time.', view: 'market', sel: '[data-mk]', test: () => (S.st.mkTrades || 0) >= 1, reward: { coins: 300 } },
  { title: 'Set an xp target', text: 'Every skill has a Set a target button under its xp bar. Pick a level or an xp total; the bar beside the skill list tracks it.', view: 'woodcutting', sel: '[data-do="tgt"]', test: () => (S.st.tgts || 0) > 0, reward: { coins: 300 } },
  { title: 'Save a gear set', text: 'Open the Gear tab and save what you are wearing as a melee, ranged or magic set. You can swap sets with one tap, even mid-fight.', view: null, tab: 'gear', sel: '[data-do="setsave"]', test: () => Object.keys(S.sets || {}).length > 0, reward: { coins: 300 } },
  { title: 'Grow something', text: `Open ${SKILLS.farming.name}: pull some weeds, then plant a crop in a plot. Pick it within a couple of hours of it ripening or it rots.`, view: 'farming', sel: '[data-gk]', test: () => Object.keys(S.farm.p).length > 0 || lvl(S.skills.farming) >= 5, reward: { coins: 200, turnip_seed: 10 } },
  { title: 'Build a bunkhouse', text: `Workers need somewhere to live. In ${SKILLS.construction.name}, saw pine planks and build the bunkhouse.`, view: 'construction', sel: '[data-grp="Bunkhouse"]', test: () => !!S.built.bunkhouse, reward: { coins: 300, plank_0: 10 } },
  { title: 'Hire a worker', text: 'Open a skill, pick its Worker tab, hire the worker, give them a tool and switch a job on. They keep working while you do something else.', view: 'woodcutting', sel: '[data-grp="Worker"]', test: () => Object.values(S.wk).some(w => w.made > 0), reward: { coins: 500 } },
  { title: 'Start a collection', text: 'Open Journal › Collection log. Every rare drop, trophy fish, artefact and pet you find is logged there, and filling it earns ranks.', view: 'journal', sel: '[data-jtab="log"]', test: () => S.guide && S.guide.sawLog, reward: { coins: 500 } },
  { title: 'Set your goals', text: 'Open Journal › Challenges. Each region has Easy, Medium and Hard tasks with permanent rewards. Later on, skilling turns up threads for expert tools and outfits (see the Gear tab). You\'re ready!', view: 'journal', sel: '[data-jtab="chal"]', test: () => S.guide && S.guide.sawChal, reward: { coins: 2000, portent: 5, lifeward: 1 } },
];

// Feature tips: once the guide is done, newer systems introduce themselves the first time they open up.
const TIPS = [
  { id: 'parts', title: 'Machine parts', text: 'Tinkering can now machine cogs, springs, lenses and power cores from components. They build devices and auto machines, and the finer grades go into top furnishings and big ships.', view: 'invention', grp: 'Machine parts', test: () => lvl(S.skills.invention) >= 9 },
  { id: 'devices', title: 'Devices', text: 'Build a device in Tinkering and keep it in your bank: it boosts another skill, using one charge per action. Switch devices on or off on the Devices tab.', view: 'invention', grp: 'Build devices', test: () => lvl(S.skills.invention) >= 20 },
  { id: 'machines', title: 'Auto machines', text: 'Build an auto machine in Tinkering (Machine shop). Give it a job and power cells and it gathers on its own, even while you are away.', view: 'invention', grp: 'Machine shop', test: () => lvl(S.skills.invention) >= 30 },
  { id: 'grace', title: 'The Grace market', text: 'Marks of grace from rooftop runs buy short buffs at the Grace market in Athletics. The stock changes every half hour.', view: 'agility', grp: 'Grace market', test: () => have('grace_mark') >= 3 },
  { id: 'shortcuts', title: 'Athletics shortcuts', text: 'Build shortcuts in Athletics with marks of grace. Each one is a small, permanent boost to another skill.', view: 'agility', grp: 'Shortcuts', test: () => lvl(S.skills.agility) >= 15 && have('grace_mark') >= 10 },
  { id: 'banktools', title: 'Bank tools', text: 'Some things work just by sitting in your bank: the harvest sack and pestle and mortar (Crafting) and the barbed hunting spear (Fletching).', view: 'crafting', grp: 'Pottery & stone', test: () => lvl(S.skills.crafting) >= 16 },
  { id: 'bless', title: 'Blessing symbols', text: 'Crafted holy symbols must be blessed at the altar (Prayer, Blessing tab) before you can wear them. Blessing gives Prayer xp.', view: 'prayer', grp: 'Blessing', test: () => Object.keys(S.bank).some(k => /^holy_symbol_\d+_u$/.test(k)) },
  { id: 'museum', title: 'The Museum', text: 'Building 38 opens the Museum: furnish it with restored antiques from Excavation for faster Excavation.', view: 'construction', grp: 'Museum', test: () => lvl(S.skills.construction) >= 38 },
  { id: 'rekindle', title: 'Rekindling', text: 'You have learned the Rite of Rekindling. Rekindle the stone to start a new age with Runemarks to spend in the Keepers\' Vault.', view: 'prestige', test: () => rekindleKnown() }];

/* Game modes, chosen once at the start of a new game (see modeModal in engine.js). */
const MODES = {
  lone: { name: 'Lone Keeper', badge: '◈', short: 'No buying from the Market: you gather and make everything yourself.',
    long: 'You make your own way. You can sell at the Market, but never buy from it, so every bar, potion and plank is one you gathered or made. You can leave this mode at any time from Options (and become a standard game), but never come back to it.' },
  ember: { name: 'Last Ember', badge: '✦', short: 'A Lone Keeper with one life: if you are knocked out, you become a regular Lone Keeper.',
    long: 'Everything a Lone Keeper has, with one ember of life. Get knocked out once, in any fight, delve or forage, and the ember goes out: you carry on as a regular Lone Keeper. Bragging rights only, and a couple of achievements.' } };

/* ======================= VERSION AND CHANGELOG ======================= */
const GAME_VERSION = '0.37.1-beta';
const CHANGELOG = [
  ['0.37.1-beta', [
    'You now choose where your own haul goes, just like your workers: the skill\'s storage box (or the furnace for Smithing) or straight to your bank. Set it in each skill\'s Upgrades and storage panel.']],
  ['0.37.0-beta', [
    "Keeper's Ledger (optional Steam DLC): a session tracker with xp gained, xp an hour and time to next level for every skill you train, gold an hour, and history graphs of total xp, total level, gold and daily xp per skill. Open it from the new Ledger button.",
    'Your history is recorded for everyone (hourly totals for a month, daily skill xp for four months), so it is all there the day you add the Ledger.']],
  ['0.36.0-beta', [
    'Game modes. A new game now asks how you want to play: Standard, Lone Keeper (you can sell at the Market but never buy, so you gather and make everything yourself) or Last Ember (a Lone Keeper with one life: get knocked out once and you carry on as a regular Lone Keeper).',
    'Your mode shows beside your total level. You can leave a mode from Options at any time, but never go back into it.',
    'Two game mode achievements.']],
  ['0.35.0-beta', [
    'Treasure trails! Clue scrolls turn up now and then while you skill and fight, in five tiers from easy to master (harder actions and monsters give harder clues). Each clue is a trail of steps: gather or make something, defeat monsters, travel somewhere, dig at a spot or bring an item. Follow them in Journal › Treasure trails.',
    'Finish a trail for a reward casket: gold, resources, seeds, runes and gems, plus a small chance of one of 15 trail-only rewards (boots, hats, capes, amulets and more), logged in a new Treasure trails collection log page. Elite caskets can hold a master clue.',
    'Four treasure trail achievements.']],
  ['0.34.3-beta', [
    'Steam Deck: button prompts along the bottom of the screen while you play with a controller, and Steam\'s on-screen keyboard opens when you pick a search box with the controller.',
    'Keyboard keys can be changed in Options (Skills, Bank, Gear, Options, Journal, Map, Market, plus new Workers and Rekindle keys). Picking a key that is already taken swaps the two.',
    'Feature tips: once the guide is done, newer systems introduce themselves the first time they open up, with a Show me button: machine parts, devices, auto machines, the Grace market, shortcuts, bank tools, blessing symbols, the Museum and Rekindling.',
    'The Welcome back window no longer pops up when you were away for less than a minute.']],
  ['0.34.2-beta', [
    'Fixed the skill progress bar: it no longer sits full for a moment before each action lands, and gathering bars glide between swings instead of jumping. Runebinding with a rune pouch no longer fills the bar early.',
    'A new device or bank tool (harvest sack, pestle and mortar, barbed spear) starts working the moment you make it.',
    'Balance: the rich compost growth tonic also needs 10 ashes (like the compost bin) and takes a little longer; machine parts and device charges are worth less when sold; blessing a holy symbol adds less to its value.',
    'The Grace market buff Green thumb is now Gardener\'s whistle, so it no longer shares a name with the Keepers\' Vault perk.']],
  ['0.34.1-beta', [
    'Athletics shortcuts: eleven shortcuts you build once with marks of grace, each a small permanent boost to another skill (Fishing, Woodcutting, Mining, Trapping, Thievery, Cultivation, Excavation, Seafaring, Starlore, Delving, and +2% speed in everything at 94).',
    'The Mark exchange is now the Grace market (Athletics): four short buffs for marks of grace, from +10% speed in one skill to +5% xp in everything. The stock changes every half hour, and each offer can be bought once per stock.',
    'Devices tab (Tinkering): see the charges left on each device and switch it on or off.',
    'A few secret achievements, hidden until you earn them.']],
  ['0.34.0-beta', [
    'Tinkering gives back. Machine parts: cogs, springs, lenses and power cores in Basic, Fine and Arcane grades. Fine and Arcane parts go into the top two tiers of every room furnishing and into the two biggest ships.',
    'Devices: charged gadgets that boost another skill while they sit in your bank, using one charge per action (50 charges a build). Ore scanner, sap tap and fish finder (10% chance of a second haul), snare trigger, heat regulator (30% fewer burns), auto-bellows, crop sprinkler, loom shuttle, alembic coil, rune lathe, star siphon and deep drill.',
    'Auto machines, like RuneScape: build an auto-drill, auto-feller, auto-trawler or auto-trapper, set its job, and it gathers on its own, even while you are away. It runs on power cells (one per hour) and stops when its hopper is full. Upgrade the Mk (higher nodes), battery (up to 24 hours), hopper (up to 5,000) and gearing (up to 60% faster). Machines give no xp.']],
  ['0.33.2-beta', [
    'Excavation: a new Museum room (Building 38) for Excavation xp and speed, furnished with restored antiques. Antiques also go into Chapel, Observatory and Throne room furnishings.',
    'Cooking feeds other skills: honey glaze (Apothecary salves now use it), burnt food scraped into compost (Cultivation), and every Invocation familiar pouch takes a cooked fish as familiar food.',
    'Fletching: a Barbed hunting spear that gives a 5% chance of a second catch when Trapping, just by being in your bank. Bows and crossbows hang on the Trophy hall and Armoury weapon racks.',
    'Apothecary: growth tonics turn compost into rich compost, and rich compost into starloam, for Cultivation.',
    'Delving drops gloom flux in the deeper ruins: smelt verdite and higher bars with it instead of coal. Seafaring brings back brine crystals from the far seas: Brinesight splits a rough amethyst or starstone into two cut gems.',
    'Athletics: the Mark exchange trades marks of grace for nails, rich compost, bait, linen, vials and coal.']],
  ['0.33.1-beta', [
    'Holy symbols work like RuneScape: Crafting carves an unblessed symbol, and you bless it at the altar for Prayer xp. Only blessed symbols can be worn.',
    'New Crafting tools that work just by sitting in your bank: a Harvest sack (linen and hare pelts) makes every Cultivation harvest 5% bigger, and a Pestle and mortar (two stone bowls) gives a 5% chance to keep your Apothecary ingredients.',
    'Stews are served in a clay bowl (Crafting pottery), and are worth a little more to match.',
    'Every Invocation pouch is stitched from one linen.']],
  ['0.33.0-beta', [
    'Skill balance pass for 1.0. Every non-combat skill was measured for content, xp per hour, gold per hour and how its products feed other skills.',
    'Gathering: every node now takes at least three swings, so a top tool can no longer strip pine, copper or hares faster than your best node pays. High-level nodes are now the best xp from level 70 up.',
    'Building: about 35% more xp from planks, furniture, rooms, furnishings, stonework and shipwright packs. 99 now takes about 185 hours instead of 237.',
    'Trapping: each catch gives 1 or 2 pelts (feathers 6 to 12), and pelts are worth a bit more. Trapping now earns about as much as the other gathering skills. Archer armour is repriced to match.',
    'Thievery: pickpocketing pays about 35% more coins, so mid levels are no longer flat.',
    'Smithing: bars are worth a little less (they earned far more per hour than anything else). Smithed gear keeps its value.',
    'New uses: pearls make a Pearl necklace and coral a Coral bracelet (Crafting). Coral goes into the Aquarium and Boathouse furnishings; pearls into Strongroom and Throne room furnishings. Pottery now furnishes rooms: clay bowls and glazed pots in the Kitchen, clay urns in the Greenhouse, stone bowls in the Stillroom and glazed vases in the Chapel.']],
  ['0.32.1-beta', [
    'Fletching: arrow shafts can be made from every kind of log, like RuneScape. Better wood gives more shafts per log, from 10 for pine up to 120 for worldroot, and more xp. Each one needs the same Fletching level as the Woodcutting level for its log. Shafts can no longer be sold (they would have earned more than the logs); they are for making arrows.']],
  ['0.32.0-beta', [
    'The story of the Vale: a star fell, its heart became the Runestone, and King Oren broke it into twelve shards trying to hold it alone. The main story, The Shattered Runestone, is rewritten around recovering those shards: 24 chapters across six acts, from the humming stone in Millbrook to the Hollow King.',
    'Quests work like RuneScape now. Each one has requirements to start (skill levels, earlier quests, sometimes quest points), shown in green or red on its card, plus a recommended combat level. Steps are story, not training: talk to people, travel, fight named monsters, clear ruins and hand in what they need.',
    'Characters speak: each step can carry a line of dialogue, shown on the quest card and in the chat log. Tap Talk to speak to someone; if they are in another region, you set off to find them.',
    'Every side quest follows the same rules: its old "train to level X" steps are now requirements, quests in each region open with the main-story chapter that reaches it, and every quest ends by reporting back. The Hollow Crown, The Starfall Vault and The Last Light are now part of the main story; The Cellar Below is now The Drowned Abbot.',
    'Prestige is now the Rekindling. The Hooded Stranger teaches the rite in chapter 13; after that you can pour everything into the stone, drive the Hollow back for an age and begin again. Renown is now Runemarks, the Renown shop is the Keepers\' Vault, each shard recovered this age adds 5% more Runemarks, and every Rekindling raises your keeper rank (Initiate, Keeper, Rune-warden...), which you can show as a title.']],
  ['0.31.2-beta', [
    'Every skill page uses the same buttons: Set a target and Unlocks sit together under the xp bar on every skill (Prayer, Slayer, Cultivation and Seafaring included).',
    'Tabs follow one rule everywhere: action tabs first, then the guild, then feature tabs (Fence, Kiln, Collectors and so on), with Expert kit and Worker last. Feature tabs, Expert kit and Worker always have the blue dashed outline, on every page.',
    'Cultivation now has an Expert kit tab like every other skill (it used to sit under every tab).',
    'Every tab is the same height (counts sit beside the name), and the upgrade buttons all read "Upgrades" or "Upgrades and storage".']],
  ['0.31.1-beta', [
    'Skill unlocks: every skill has an Unlocks button (where Compact used to be; Combat has one next to XP targets). It lists everything the skill unlocks, level by level: actions, tools, gear, spells, prayers, abilities and quests, with tabs by category and a marker at your level. Tap an action to jump straight to it.',
    'Compact cards is now a switch in Options.']],
  ['0.31.0-beta', [
    'New text font: Atkinson Hyperlegible, made by the Braille Institute so every character is easy to tell apart: 5 and S, 8 and B, 0 and O, and 1, l and I. Headings keep the old-book IM Fell English.',
    'Every card is laid out the same way: time, xp and xp an hour on the first line, then strikes and fail or miss chance on a line of their own. Monster cards show difficulty, level and hp, then max hit and your chance to hit.',
    'Tidier cards: monster drops use smaller icons so they fit on one row more often, long titles wrap evenly, the perfect-dish line is shorter, and huge stockpiles show as 9B instead of 9,000,000,000.',
    'XP milestones on the skill list are now a small coloured corner (gold, then blue, then purple at 200M) instead of a label over the skill name. Hover it to see which milestone.']],
  ['0.30.2-beta', [
    'New text font: Tiny5, a pixel font close to the original Pixelify Sans, but with numbers you can tell apart: 5 and S, 8 and B, and 0 and O all have different shapes. It ships with the game, so it works offline too.']],
  ['0.30.1-beta', [
    'Thievery: heat is gone. Every theft now gets the old cool-streets bonus, 15% more loot, wherever you steal and however long you stay.',
    'Loading screen: an out-of-date tip about old growth on trees is replaced.']],
  ['0.30.0-beta', [
    'Steam build: the game saves the moment you quit, keeps an hourly backup of your save (last 24) that you can restore from Options, and recovers by itself if the save file is ever damaged.',
    'Steam build: fullscreen switch and an "always start in fullscreen" option, the window remembers its size and place, Steam friends can see what you are doing, and Options shows whether Steam is connected.',
    'Controller and Steam Deck support: D-pad or left stick moves between buttons, A presses, B closes or goes back, LB and RB switch tabs, the right stick scrolls, Start opens Options.',
    'Keyboard shortcuts: S, B, G and O for the side tabs; J, M and K for the Journal, Map and Market; Backspace goes back. Options › Controls lists them all.',
    'New options: mute when the game is in the background, Credits, and Save and quit (Steam build).']],
  ['0.29.0-beta', [
    'Main story: The Shattered Runestone, 24 chapters that take you from your first copper ore to the Hollow King, with 16 side quests that show off newer systems (excavation, stars, trails, errands, heists, finishers and more). 73 quests in all; the main story is listed first in the Journal.',
    'Magic: two new families of combat spells. Flares (Tide, Stone, Frost, Light and Star) hit every enemy at once; siphons (Life, Shadow and Void) heal you for a fifth of the damage.',
    'Magic: ten new utility spells across the levels: Ember Kiss, Kiln Breath, Edge Etching (arrowheads for every metal), Quicken Soil, Glassfire, Tideturn Bait, Gemsight, Ward Weave, Starloam Blessing and Gilding. Older spells have new names of their own: Bone Orchard, Bone Grove, Rainfall, Loomwind, Lesser and Greater Transmute, Forgefire and Shape Timber.',
    'High scores and Necromancy have been taken out for 1.0. Both may return in a later update.',
    'Prestige now keeps a quarter of the threads in your thread pouch.',
    'XP milestones at 1M, 5M, 13M (level 99), 50M, 100M and 200M xp in every skill: a message when you pass one, a badge on the skill tile and a full table in Journal › Records.',
    'Collection log ranks: Collector, Curator, Archivist, Loremaster and Keeper of the Log, each with a small permanent perk. Ranks and finished categories unlock titles you can show beside your total level (Options › Title).',
    'Options › Interface size scales the whole game from 80% to 140%. Map labels are bigger, and on phones the map scrolls sideways instead of shrinking.',
    'The tutorial guide covers abilities and auto-fire, the main story, xp targets, gear sets and the collection log (19 steps).',
    'The time estimate on xp targets is gone: it reset every time the game reloaded.',
    '1.0 will start everyone from a fresh save. Your beta save is kept in the browser in case it is ever needed.']],
  ['0.28.1-beta', [
    'XP targets, as in RuneScape 3: set a target level or xp amount for any skill (Set a target under the skill\'s level bar, or XP targets on the Combat screen). A gold bar shows your progress, on the skill screen and in the skill list, with the xp still to go and roughly how long it will take at your recent rate. You get a message when you reach it.',
    'Skill screens and skill tooltips now show your total xp next to the xp still needed for the next level.']],
  ['0.28.0-beta', [
    'Collection log rebuilt along RuneScape 3 lines: six categories (Bosses, Slayer, Monsters, Skilling, Artefacts, Pets) with a page for every source. Each page shows what you have found, how many, the drop rate, and your kill count or clears. Star a page to open it first.',
    'Restored artefacts are now logged (one page per excavation region). Anything you have already restored or given to the collectors counts.',
    'Journal: a new Records page with your lifetime stats, and eight new achievements for expert kits, threads, excavations, finishers, gear sets and completing a collection log page.']],
  ['0.27.1-beta', [
    'New text font: Alegreya Sans replaces the pixel font. It keeps the old-book feel, and every number has a clear, even shape, so 5, S and 8 no longer look alike.',
    'The game now fills the whole window on any size of screen. On large monitors the text, skill cards and log grow with it, and the sidebar widens.']],
  ['0.27.0-beta', [
    'Woodcutting: techniques (fell, tap, coppice), old growth, clear grain and ancient trees are gone. Every log can now drop sticks (common), kindling and leaves, resin (uncommon) and the odd honeycomb; fallen nests stay a rare find.',
    'Fishing: the Tackle tab, lures and the tackle box are gone (any you had were sold for you). The fish still bite harder at a random spot that moves every 10 minutes. Trophy fish no longer take bank space: they go straight into a new Trophy fish page of the collection log, and a trophy wall gives +1% Fishing xp for each kind logged. The aquarium has its own tab once it is built.',
    'Trapping: the trap line is gone. Instead, every trap you have unlocked works on the creature you are hunting, so each round catches one per trap (1 trap at level 1, up to 6 at level 95). Anything waiting in your old traps has been put in your bank.',
    'Athletics: the Training tab (second wind, regimens and course mastery) and the daily race are gone. Expeditions and errands stay.']],
  ['0.26.0-beta', [
    'Excavation reworked. Every dig fills the hotspot\'s excavation bar; when it is full you unearth a damaged artefact, guaranteed. No more luck-of-the-draw digging. Each hotspot keeps its own progress.',
    'Each hotspot now holds two kinds of artefact: its own and its neighbour\'s. A kind you found recently is half as likely to come up again, so you see the one you are missing sooner.',
    'Digging also turns up each region\'s own material (pottery sherds, barrow bronze, crystal splinters and so on). Restoring an artefact now needs that material as well as relic shards.',
    'Threads for expert kits now have bad-luck protection: you roll for one every few minutes of training, and every miss raises the chance of the next. The average is still about 2 an hour, but a long dry streak cannot happen. The thread pouch shows your current chance.',
    'Magic elements: all twelve elements now give Surge, Spellstorm and Unleash their own effect. Life heals, shadow weakens the enemy\'s hits, light makes it take more damage, star gives back a Charge and primal hits harder. Burst spells carry both of their elements\' effects. Each spell shows its effect in the spell list.']],
  ['0.25.3-beta', [
    'Fixed: in a brand-new game, expert-kit thread tracking threw an error on every xp gain and the Gear tab would not open. Saves from before 0.23 were not affected.',
    'Fixed: saves made in 0.23 to 0.25.2 could be handed the second starter kit again on each load.']],
  ['0.25.2-beta', [
    'Bank sorting tidy-up: fish roe and foraged food now sort with Food, salves with Potions, pets and remains with Creature drops, smelting spirits and glass-making sand with Ores and bars, and starlight, wisps, star shards and stardust with Magic. Tap Auto-organize in the bank to re-sort.']],
  ['0.25.1-beta', [
    'A fourth gear set, Skilling, on the Gear tab: save what you train in and put it back on in one tap.']],
  ['0.25.0-beta', [
    'Gear sets: save a melee, a ranged and a magic loadout on the Gear tab and switch between them in one tap. Each set remembers your worn gear, the arrows in your quiver, your ability bar and (for magic) your spell.',
    'The fight screen has the same three buttons, so you can change sets in the middle of a battle. Changing over costs about a second before your next attack.']],
  ['0.24.1-beta', [
    'Expert kit items only give their bonuses while worn or held: outfit pieces in their gear slots, the expert tool in your weapon hand, the off-hand in the shield slot. The Expert kit tab has a Wear kit button that puts on everything you own for that skill.']],
  ['0.24.0-beta', [
    'Expert kits reworked as a very late-game goal. Outfit pieces, expert tools and off-hands are now real items in your bank (anything you had already made has been turned into its item). Outfit pieces can be worn, and work from the bank too.',
    'Threads are much rarer (about 2 an hour) and each skill has a fixed number to find: 300 for the outfit, plus 60 for its tool and 40 for its off-hand. Once you have found them all, no more turn up. The log shows found / total every time.',
    'Thread pouch on the Gear tab: one slot per skill. Hover or tap a slot to see how many you have found and how many are left.',
    'Expert tools and off-hands now use materials that suit them: staves for hafts and handles, bars for blades and heads, glass for lenses, and thread to bind it all.']],
  ['0.23.0-beta', [
    'Expert kits: every non-combat skill has a new Expert kit tab. Training a skill slowly earns its own threads (about 20 an hour). Spend them, with gold and linen, on a five-piece outfit: +1% xp a piece, with set bonuses at 3, 4 and 5 pieces.',
    'Expert tools for the sixteen gathering and production skills (level 75): big builds that need threads, 500,000 gold and materials from other skills. Eight of them have an off-hand partner (level 85) that adds a set effect when you own both.',
    'Kit pieces are not bank items. Once made they are yours for good and work whenever you train that skill, alongside the tool on your belt.']],
  ['0.22.0-beta', [
    'Rune pouches now hold your runes. Wear one in the ammo slot, fill it from your bank (tap a rune and choose Put in rune pouch), and your spells draw from it first and save 10%, 20% or 30% of the runes they use. Runes in the pouch take no bank slots. Each pouch is upgraded from the one before it.',
    'Quivers are worn in the ammo slot too. Equip the quiver, then equip arrows to load it: it shoots from those arrows, saves more of them, and refills itself from your bank when it runs dry. A quiver left in the bank no longer saves arrows.',
    'Binding several runestones at once now needs a binding mould (Crafting, pottery) instead of a pouch. Everything can still be bound by hand, one at a time. If you owned a pouch you have been given the matching mould.']],
  ['0.21.2-beta', [
    'Bank: tap an item and choose Store-All to move it into the storage box of the skill that gathers it (ores, bars and charcoal can also go to the furnace). If the box is full, the log tells you and the item stays in your bank.']],
  ['0.21.1-beta', [
    'The fight screen has two tabs. Battle keeps the fight, your ability bar and Retreat. Options holds the ability editor, prayers, the special-attack switch, and the food and potion bags.']],
  ['0.21.0-beta', [
    'Each weapon style now fights its own way. Melee builds Fury as you trade blows and spends it on Decimate. Ranged puts Marks on enemies and cashes them in with Deadshot. Magic builds Charge with every spell, and its abilities take on the element of the spell you are casting; Unleash spends the Charge.',
    'New abilities: Decimate (Strength 45), Hunter\'s Mark (Ranged 9), Deadshot (Ranged 45), Barrage (Ranged 72), Surge (Magic 1) and Unleash (Magic 54). Firestorm is now Spellstorm.',
    'Auto-fire: switch it on above the action bar and your abilities take turns firing themselves, one every 7 seconds, online and offline. Open Edit abilities to reorder the bar or keep an ability on manual. Tapping abilities yourself has no wait, so playing actively still kills a good deal faster.']],
  ['0.20.1-beta', [
    'Every item now has its own picture. Perfect dishes have a gold frame; reforged gear (what a masterwork strike makes) has a platinum frame with a pip for each step; flawless gems and jewellery have a platinum frame and a sparkle.',
    'New drawings for items that borrowed another item\'s picture: stews, pies, pots, bricks, nails, lures, geodes, artefacts, scrolls, stonework and more.',
    'Bank sorting: newer items are filed where they belong (fishing tackle with tools, building supplies together, artefacts together, scrolls with magic).']],
  ['0.20.0-beta', [
    'Combat is easier to read. A battle card puts you and the enemy side by side with health and next-attack timers, and damage numbers pop over whoever was hit.',
    'A battle feed under it says what just happened in plain words, and a status line gives your hit chance and roughly how long the fight will take.',
    'Out of a fight the monsters come first and your setup sits below; in a fight the battle comes first. Prayers and fighting style fold to one line.',
    'Monster cards are tagged Harmless, Easy, Even fight, Hard or Deadly for your level. On phones a slim bar keeps both health bars in view while you scroll.',
    'Plainer labels: stamina spelled out, Retreat with its chance, and a named switch for using your weapon special.']],
  ['0.19.0-beta', [
    'Interface pass. On phones the title, banner and search row are slimmer, so actions sit much higher on the screen.',
    'Skills with many tabs group them into sections: Building has Rooms, Smithing has Gear and Supplies, and so on. Special tabs (Worker, Kiln, Blueprints) are outlined differently.',
    'A Timers button in the header lists everything on a clock (vats, kiln, furnace, traps, crops, research, runners, parcels, market orders) with a Go button. Tabs with something ready get a gold dot.',
    'A ? Help button hides or shows the explanations on every screen. The Market has a Watchlist and shows 20 rows at a time.',
    'Skill names are shown in full on desktop, switches and small text are larger, and burnt dishes are now simply Burnt food.']],
  ['0.18.1-beta', [
    'Stardust: two new things to buy. Brighter stars raises how high the star bonus can climb (to ×2.5 over ten ranks); Lingering light raises how low it can fall (to ×1.25 over five).',
    'Fixed: a fallen star no longer keeps being mined after its timer ends.']],
  ['0.18.0-beta', [
    'Tinkering rework: blueprints. Blueprint fragments turn up while skilling and on rare kills. Piece them together at a drafting table for a random blueprint, then research it (it takes time) to unlock that attunement.',
    'Attunements are now built at rank I and upgraded rank by rank, like Smithing. Mk I blueprints open ranks I to IV, Mk II ranks V to VIII, Mk III ranks IX to XII. Three workstations to build in Tinkering.',
    'Attunement families you already owned stay unlocked.',
    'Necromancy and its unlock quest are shelved until after 1.0. It no longer shows or counts toward total level.']],
  ['0.17.0-beta', [
    'Athletics rework. Expeditions: send a runner to a region you know for its finds, xp and the odd new region, in real time.',
    'Second wind: laps build charges; spend one to sprint every non-combat skill (+20% speed for 3 minutes).',
    'Errands: courier jobs between regions pay gold and standing. Regimens: train speed, endurance or balance for lasting perks.',
    'Course mastery cuts stumbles and unlocks elite courses. A daily race against the high score rivals pays marks of grace.']],
  ['0.16.0-beta', [
    'Smithing: one Upgrades list that shows each item\'s next upgrade; a blast furnace that smelts in real time; masterwork strikes that make gear come out a tier better. Smithing xp is about a fifth lower.',
    'Smithing: building supplies, fishing gear, gauntlets and studded armour now take hammer strikes like every other recipe.',
    'Pyrecraft: kindling makes 1 charcoal from 5 (was 3 from 10), so it no longer beats pine logs.',
    'Trapping: catches grouped by method, prime catches, a trail that ends in a big haul, and a second bait on the trap line at level 50.',
    'Pickpocketing coins are cut sharply: it was paying about seven times what gathering earns at the same level, and now pays about twice.',
    'Thievery: 30% more xp, heat that builds where you steal (cool streets pay more, hot streets less), and a fence who pays 30% over value up to a daily limit.',
    'Invocation: scrolls that empower a familiar, and a bond with each familiar that lengthens its stay.',
    'Prayer: cremate bones on your bonfire, offerings raise your god\'s admiration, and each god has a lasting blessing at 6,000.']],
  ['0.15.0-beta', [
    'High scores: a top-ten table overall and for every skill, with gold, silver and bronze for the first three places. Find it under Scores. Until a score server is connected it is filled with sample rivals to race.',
    'The desktop version opens with a loading screen.',
    'Gold leaf: one gold bar now makes two.']],
  ['0.14.0-beta', [
    'Market rework: a live exchange with price charts, market news that moves whole categories, your holdings with profit and loss, and limit orders that fill while you are away.',
    'Every trade now opens a ticket to confirm (amount, price, tax, total) and tells you plainly whether it went through. Buying and selling both pay a 2% tax, and each item has a buy limit every 4 hours.',
    'Magic: burst spells strike with both of their elements, so they hit a weakness to either one.',
    'Building: 8 new rooms, a fourth spot in every room, and five furnishing tiers (Basic to Mythic). Furnishings need new materials: nails and gold leaf (Smithing), varnish (Apothecary), upholstery and star inlay (Crafting), marble (Mining).',
    'Room bonuses are smaller and none goes above 25%. As before, rooms and their bonuses are lost when you prestige.']],
  ['0.13.1-beta', [
    'Gold balance: things made from market materials (furniture, arrow coatings, lures, lenses, fishing gear, some potions) now sell for their materials plus a fair wage, so buying, making and selling no longer prints money. Gathering your own materials still pays for both steps.',
    'Feathers are worth 1 gold each (pheasants were earning several times what other trapping did).']],
  ['0.13.0-beta', [
    'Mining: ore rocks now drop geodes to crack open for gems. Shooting stars land around the map: travel there and mine them for stardust, spent on permanent Mining perks.',
    'Fishing: a tackle box and lures (Fletching), a hot spot that moves every 10 minutes, rare trophy fish to mount on a trophy wall, and an aquarium (Building) whose fish give small bonuses.',
    'Pyrecraft: a kiln fires charcoal, glass, bricks and pots in real time. Stoke your bonfire with charcoal so logs last half as long again.',
    'Crafting: gems can be cut flawless for flawless jewellery (30% better); slips leave a flawed gem. New pottery and stoneware.',
    'Runebinding: nine combination runes, each powering a stronger burst spell in Magic. Rune pouches bind several runestones in one go.',
    'Excavation: artefacts come up damaged. Restore them, give the first of each to the collectors, and sell or destroy extras.',
    'Starlore: choose to siphon for memories or for light, and chart constellations for permanent bonuses.',
    'Your gold is now shown in one place, at the top of the screen, and it stays in view everywhere.']],
  ['0.12.0-beta', [
    'Mining: a Stone quarry (level 12) gives stone blocks, which Building carves into stonework to sell.',
    'Fishing: Net baitfish (level 5) gives cut bait, used at bait and fly spots for a chance at an extra fish. Dive for coral (level 50) on the reef, with a good chance of pearls.']],
  ['0.11.0-beta', [
    'Woodcutting rework: fell, tap or coppice each tree; byproducts (kindling, leaves, honeycomb); heartwood and clear-grain logs; old growth for staying on one tree; and ancient trees.',
    'Xp balance: Delving gives about four times the xp it did, Slayer three times; smithing recipes need 40% more strikes (white-hot metal had made them twice as fast as meant); Invocation pouches give a little less.',
    '18 new achievements for heists, Athletics laps, the trap line, perfect dishes, vats, prize harvests, teleports, superiors, mastery, boss uniques, sea legends, the fleet, outposts and fittings.']],
  ['0.10.0-beta', [
    'Prayers drain at their own rate, shown in points a minute on every prayer, on the prayer bars and in the header; prayer points now go down smoothly, to a tenth of a point.',
    'Food bag on the Combat screen: for each food, choose when it is eaten (always, bosses and tasks, or never) and how many to keep; for the bag, when to eat and whether the biggest or smallest heal goes first.',
    'Six skills get new depth: Cooking has perfect dishes; Apothecary has brewing vats that work while you are away; Fletching makes quivers and arrow coatings; Ranged has Accurate, Rapid and Longrange stances; Magic teleports, and elemental staves supply their own runes; Cultivation has flower beds that protect your plots, and prize harvests.',
    'Familiars no longer add bank slots: the Bull ant carries extra resources while you gather, the Terror strider speeds up travel, the Iron tortoise takes more damage for you and the Spirit yak makes your workers faster.',
    'Your gold now shows at the top of the screen and no longer sits in the bank. Combat prayers only list the ones for the weapon style you are using. The Thornshell snail now has a thorned shell that hurts whatever hits you, instead of adding bank slots.',
    'Sawing a log now makes two planks (the fee is half as much again). Altar herbs stack up to an hour. The Market has its own tab between Bank and Gear.',
    'Slayer: standing orders (take the next task automatically), superior creatures, creature mastery ranks, hard contracts, preferred creatures and boss contracts against Delving bosses.',
    'Seafaring: ships no longer sink. A hull at 0 limps home and needs planks to restore (a little Building xp); a lost ambush costs hull instead of the ship. Building can make repair kits your crew uses at sea, and Cooking has three better grades of rations.',
    'Seafaring: voyage orders (haul, dive, raid), ship fittings, spare ships that sail by themselves, island outposts and four legendary sea monsters with their own uniques.',
    'Workers: choose whether each worker deposits into the skill\'s storage box (or furnace) or straight into your bank. They pause when the box is full or a bank stack hits its limit.',
    'Delving: five new room kinds (trapped corridors, locked vaults, cave-ins, shrines, camps) settled by your other skills; every boss has a signature trait and its own unique drop; a pace setting; and deeper runs after 10 clears of a ruin.',
    'Cultivation: grown crops rot if you don\'t pick them in time (clear rotten crops into the compost bin); no more auto harvest. The Cultivation worker plants and harvests for you.',
    'Trapping: a trap line. Set up to six traps, pick a style and bait, and come back to check them; your Trapping worker can mind them for you.',
    'Athletics: courses are now laps of obstacles with stamina, stumbles, a pace bonus for clean laps and shortcuts you learn as you outlevel a course.',
    'Thievery heists: sneak into eight buildings, search rooms, pick or force locks, loot, and escape with your sack for bonus xp. Lockpicks are made in Smithing; Athletics and Strength help.',
    'Smithing: white-hot metal counts two strikes a hit. Only charcoal (Pyrecraft) heats the forge now: each reheat burns one, and you choose how hot to keep the metal.',
    'Building: every furnishing adds its own share of the room bonus (shown on each one); built furnishings are hidden, and rooms can be removed.',
    'Level-up banners list what you just unlocked. Back buttons on Market, Journal, Workers, Map, Prestige and Slayer pages.',
    'Bank: Auto-organize files every item into tabs and sorts them.',
    'Familiars appear beside you in combat with a timer; sacrifice a matching pouch to renew one. One familiar at a time, two from Invocation 50 and three from 90.',
    'Weeding (Cultivation): pull weeds for xp and compost. Compost now comes in three grades with their own stats; empty the bin into buckets you can sell.',
    'Production chains: see every step and raw material behind an item (bank menu, or the Chains button in a skill).',
    'Search and a compact view in every skill; skill banners show their full art again.',
    'Fixes: off-hand weapons no longer vanish on reload; new weapons can be salvaged; crops last 2-12 hours before rotting; steel and cobalt bars are worth smelting.',
    'Sound: every skill, creature (each with its own voice), combat style, level-up, level 99, quests, eating, drinking and equipping has its own sound. Preview them in Options.',
    'Damage over time stacks (Poison 2, Bleed 3...), each stack hitting harder; poison and decay fade as they wear on. Cure potions clear every stack.',
    'Skill tooltips explain what each skill does, what your level gives you and every bonus it gets right now.',
    'Prayers on the combat screen, with quick prayers and prayer flicking (a prayer costs nothing for its first tick).',
    'Bank tabs: make up to 9 tabs, move items between them, or sort the bank into tabs automatically.',
    'Shorter save codes (compressed), plus loading a downloaded save file. Old codes still work.',
    'Workers screen lists every skill\'s worker; gathering cards name the tool you need; a tidier ability bar.',
    'Weapon classes: daggers, scimitars, maces, spears, warhammers, longbows, wands and orbs, each with its own speed, damage type, reach, passive and special attack. Dual-wield one-handed melee weapons.',
    'Smelting: iron bars take 2 iron ore, higher metals need much more coal, and silver and gold often fail to refine.',
    'Workers need a Bunkhouse before they can work.',
    'Workers: switch each job on or off; they take turns between the jobs that are on.',
    'Workers rebuilt: every skill has its own worker on its Worker tab, with Speed, Haul/Thrift and Reach upgrades. No wages, no xp, no rare drops.',
    'Gathering workers need their own tool (and fishing gear); old hires became free workers in their skill.',
    'New Bunkhouse room (Building) sets how many workers can work at once.',
    'Gathering no longer uses stamina; nodes are 15% tougher instead. Tools show their stats, and fishing gear can go on your toolbelt.',
  ]],
  ['0.9.0-beta', [
    'World map with eight regions: travel, regional monsters, dungeons, quests, loot and skilling bonuses.',
    '34 quests, and Easy/Medium/Hard challenges for every region with permanent rewards.',
    'Dungeons: random rooms, a loot box you can let grow, and bosses that no longer scale.',
    'Invocation: six charm types and 20 new familiars (pack beasts, foragers, healers and more).',
    'Starlore: charm weaving and portents; every recipe explains what it makes.',
    'Combat: melee, ranged and magic defence with a combat triangle, life points, critical hits, and timers for every foe.',
    'Chickens, cows and sheep for new players; a 12-step guide for the first hour.',
    'Prestige resets for renown; sound effects and music; desktop layout that fits the screen.']],
];

/* ======================= SKILL PASS: Cooking, Apothecary, Fletching, Ranged, Magic, Cultivation ======================= */
// Cooking: every fish or stew you cook has a chance to come out perfect: it heals half as much again and sells for double.
// The chance grows with your level above the recipe. Workers never cook perfect dishes.
const PERFECT = { base: .03, perLv: .005, max: .25, heal: 1.5, value: 2 };
SKILLS.cooking.actions.filter(a => a.group === 'Cooking' || a.group === 'Stews').forEach(a => {
  const [id] = Object.keys(a.out), it = ITEMS[id]; if (!it || !it.heal) return;
  const pid = 'perfect_' + id;
  add(pid, 'Perfect ' + low(it.name), it.shape, it.color, it.value * PERFECT.value, `Cooked to perfection: heals ${Math.round(it.heal * PERFECT.heal)} instead of ${it.heal}.`, { stack: true, heal: Math.round(it.heal * PERFECT.heal), perfect: id });
  a.perfect = pid;
});

// Apothecary: brewing vats. Fill a vat with the makings of up to VATS.cap potions; it brews in real time (also while you are
// away) and gives a quarter more potions than brewing them by hand, for half the xp. "Keep brewing" refills it with the same potion.
const VATS = { slots: [1, 40, 75], cap: 20, mins: i => 2 + i / 4, yield: 1.25, xp: .5 };
SKILLS.herblore.extraUnlocks = (SKILLS.herblore.extraUnlocks || []).concat(VATS.slots.map(lv => ({ lv, name: lv === 1 ? 'a brewing vat' : 'another brewing vat' })));

// Fletching: quivers (the best one you own saves arrows) and arrow coatings (Ranged: each shot uses one for a chance of an effect).
const QUIVER_CAP = [500, 2000, 8000, 30000];
const QUIVERS = [['quiver_0', 'Hide quiver', 10, .1, { rabbit_fur: 4, plank_0: 2 }, '#b08a5a'], ['quiver_1', 'Studded quiver', 35, .2, { boar_hide: 3, plank_3: 2, iron_bar: 1 }, '#8a6a4a'],
  ["quiver_2", "Ranger's quiver", 60, .3, { lynx_pelt: 3, plank_6: 2, verdite_bar: 2 }, '#3f6a3a'], ['quiver_3', 'Bottomless quiver', 85, .4, { bear_hide: 4, plank_9: 3, embersteel_bar: 2 }, '#5a3a6a']];
QUIVERS.forEach(([id, n, lv, save, inp, c]) => {
  const cap = QUIVER_CAP[QUIVERS.findIndex(q => q[0] === id)];
  add(id, n, 'quiver', c, Object.entries(inp).reduce((v, [k, q]) => v + ITEMS[k].value * q, 0), `Worn in the ammo slot. Holds ${cap.toLocaleString('en-US')} arrows of one kind, shoots from them, and saves ${Math.round(save * 100)}% more of your arrows. Refills itself from your bank when it runs dry.`, { quiver: save, cap, slot: 'ammo', stats: {}, req: { ranged: lv > 10 ? lv - 5 : 1 } });
  act('fletching', { id, group: 'Quivers', name: n, lv, ticks: 8, xp: xpOf(TIERS.findIndex(t => t >= lv), 8, 1.4), in: inp, out: { [id]: 1 }, msg: `You stitch together a ${low(n)}.` });
});
const COATS = {
  fire_pitch: { name: 'Fire pitch', lv: 15, dot: 'burn', ch: .3, in: { charcoal: 2, resin: 1 }, n: 25, c: '#e05a1a', desc: '30% chance a hit sets the target burning' },
  barbed_tips: { name: 'Barbed tips', lv: 30, dot: 'bleed', ch: .3, in: { iron_bar: 1, bones: 2 }, n: 25, c: '#b01818', desc: '30% chance a hit makes the target bleed' },
  weighted_tips: { name: 'Weighted tips', lv: 50, stun: 3, ch: .12, in: { verdite_bar: 1, resin: 1 }, n: 25, c: '#8a8f96', desc: '12% chance a hit staggers the target for 1.8s' },
  rime_glaze: { name: 'Rime glaze', lv: 70, dot: 'frostbite', ch: .35, in: { frost_rune: 10, resin: 1 }, n: 25, c: '#7ad0f0', desc: '35% chance a hit leaves the target frostbitten' } };
for (const [id, C] of Object.entries(COATS)) {
  add(id, C.name, 'coating', C.c, 3 + C.lv, `Arrow coating (Ranged): choose it in a fight and each shot uses one. ${C.desc}.`, { stack: true, coat: 1 });
  act('fletching', { id, group: 'Arrow coatings', name: C.name, lv: C.lv, ticks: 4, xp: xpOf(TIERS.findIndex(t => t >= C.lv), 4, 1.2), in: C.in, out: { [id]: C.n }, msg: `You prepare ${C.n} doses of ${low(C.name)}.` });
}
// Ranged stances. Accurate: +3 effective Ranged levels for accuracy. Rapid: shoots one tick (0.6s) sooner. Longrange: +3 defence
// levels and one more tick of reach, with the xp split between Ranged and Defence.
const RSTANCES = { accurate: { name: 'Accurate', desc: '+accuracy · Ranged xp' }, rapid: { name: 'Rapid', desc: 'shoots 0.6s faster · Ranged xp' }, longrange: { name: 'Longrange', desc: '+defence, more reach · Ranged and Defence xp' } };

// Magic: an elemental staff supplies its own runes for combat spells and teleports. Teleports take you to any region at once.
const TELEPORT = { rune: r => RUNES[Math.min(RUNES.length - 1, r)][0] + '_rune', n: 3, wind: 2, xp: r => xpOf(r, 5, 2) };

// Cultivation: flower beds protect every other plot while they grow or bloom, and prize harvests (vegetables and herbs) now and then.
PATCH_TYPES.flower = { name: 'Flower bed', blurb: 'Flowers protect your other plots: while one is growing or in bloom, every plot gets less disease and a bigger harvest.' };
PATCHES.push({ id: 'flower1', type: 'flower', lv: 5 }, { id: 'flower2', type: 'flower', lv: 40 });
const FLOWERS = [['daisy', 'Daisie', 5, 20, .25, .05, '#f0f0c0'], ['bluebell', 'Bluebell', 30, 40, .4, .1, '#6a7ad8'], ['moonpetal', 'Moonpetal', 60, 60, .55, .15, '#c8d0ff']];
FLOWERS.forEach(([k, n, lv, grow, protect, boost, c], i) => {
  add(k + '_seed', (n === 'Daisie' ? 'Daisy' : n) + ' seed', 'seed', c, 4 + 10 * i, `Plant two in a flower bed. In bloom it cuts disease in your other plots by ${Math.round(protect * 100)}% and raises their harvest by ${Math.round(boost * 100)}%.`, { stack: true });
  const cr = { id: 'fl_' + k, type: 'flower', name: n + 's', lv, tier: TIERS.findIndex(t => t >= lv), seed: k + '_seed', seeds: 2, prod: 'flower_' + k, yield: [3, 6], grow, plantXp: Math.round(fb(i * 3) * 3), harvestXp: Math.round(fb(i * 3) * .8 * 2) / 2, protect, boost };
  CROPS.push(cr);
});
const FLOWER_FX = { protectMax: .75, boostMax: .25 };
const PRIZE = { ch: .03, mult: 3, xp: 5 };   // prize harvest: chance, yield multiple, harvest xp multiple
// where flower seeds come from: foraging (every area), weeding, and a seed back now and then when you pick flowers
SKILLS.farming.actions.filter(a => a.forage).forEach((a, i) => { const k = FLOWERS[Math.min(FLOWERS.length - 1, Math.floor(i / 2))][0]; a.forage.finds.push([k + '_seed', 6, [1, 2]]); });
SKILLS.farming.actions.find(a => a.id === 'weeding').rare.push(['daisy_seed', .02, 1, 'You find a daisy seed among the weeds!']);
SKILLS.farming.extraUnlocks.push(...CROPS.filter(c => c.type === 'flower'), { lv: 40, name: 'a second flower bed' });

/* ======================= WOODCUTTING: random drops =======================
   Every log you cut can also drop something: sticks often, kindling and leaves now and then, resin less often, the odd
   honeycomb. Fallen nests are a rare find (in each tree's rare list). Workers find them at half the rate. */
const WOOD_BY = [['sticks', .12, [1, 3]], ['kindling', .08, [1, 2]], ['leaves', .08, [2, 4]], ['resin', .03, i => 1 + Math.floor(i / 3), 'You tap a little resin from the trunk.'], ['honeycomb', .015, 1, 'A honeycomb drops from a hollow in the tree!']];
add('kindling', 'Kindling', 'shaft', '#c8a070', 1, 'Twigs and split offcuts. Burn it down to charcoal in Pyrecraft.', { stack: true });
add('leaves', 'Leaves', 'herb', '#6a9a3a', 1, 'A pile of fallen leaves. They rot down nicely in the compost bin.', { stack: true });
add('sticks', 'Sticks', 'shaft', '#a07a4a', 1, 'Straight sticks that fall while you chop. Fletching turns them into arrow shafts.', { stack: true });
SKILLS.woodcutting.actions.forEach(a => { const i = WOODS.findIndex((w, j) => a.out && a.out[logId(j)]); if (i >= 0) { a.tree = i; a.by = WOOD_BY.map(([id, ch, q, say]) => [id, ch, typeof q === 'function' ? q(i) : q, say]); } });
SKILLS.woodcutting.actions = SKILLS.woodcutting.actions.filter(a => !/^(g_)?resin\d+$/.test(a.id));   // resin is a random drop from every tree
act('firemaking', { id: 'kindling_charcoal', group: 'Charcoal', name: 'Burn kindling into charcoal', lv: 1, ticks: 4, xp: xpOf(0, 4, 1), in: { kindling: 5 }, out: { charcoal: 1 }, msg: 'The kindling smoulders down into charcoal.' });
act('fletching', { id: 'stick_shafts', group: 'Arrows', name: 'Shafts from sticks', lv: 1, ticks: 2, xp: xpOf(0, 2, .9), in: { sticks: 2 }, out: { arrow_shaft: 10 }, msg: 'You trim the sticks into shafts.' });
{ const fa = SKILLS.fletching.actions, j = fa.findIndex(a => a.id === 'stick_shafts'), x = fa.splice(j, 1)[0]; fa.splice(fa.findIndex(a => a.id === 'shafts_' + (WOODS.length - 1)) + 1, 0, x); }
{ const fm = SKILLS.firemaking.actions, j = fm.findIndex(a => a.id === 'kindling_charcoal'), x = fm.splice(j, 1)[0]; fm.splice(fm.findIndex(a => a.group === 'Charcoal'), 0, x); }

/* ---------- Mining and Fishing extras (Dec 2026): plain actions with their own level requirements ---------- */
const CUT_BAIT = .3;   // extra-fish chance per cut bait used at bait and fly spots (used before worms)
add('stone_block', 'Stone block', 'ore', '#a09a8e', 2, 'A rough-split block of stone from quarrying. Building carves it into stonework.', { stack: true });
add('cut_bait', 'Cut bait', 'herb', '#c8705a', 1, 'Chopped fish. Used up while bait or fly fishing for a chance at an extra fish (before your worms).', { stack: true });
{ const ms = SKILLS.mining.actions, at = ms.findIndex(a => a.id === 'iron_ore');
  ms.splice(at < 0 ? ms.length : at + 1, 0, { id: 'stone', group: 'Rocks', name: 'Stone quarry', lv: 12, ticks: gt(1), xp: xpOf(1, gt(1), .9), out: { stone_block: 2 }, msg: 'You split off some stone blocks.' }); }
act('fishing', { id: 'baitfish', group: 'Shallows (net)', spot: 'Shallows', needItem: 'fishing_net', name: 'Net baitfish', lv: 5, ticks: gt(0), xp: xpOf(0, gt(0), .9), out: { cut_bait: 2 }, msg: 'You net some baitfish and cut them up.' });
act('fishing', { id: 'coral_dive', group: 'Reef (trap)', spot: 'Reef', needItem: 'crab_cage', name: 'Dive for coral', lv: 50, ticks: gt(5) + 1, xp: xpOf(5, gt(5) + 1, .85), out: { coral: 1 },
  rare: [['pearl', .03, 1, 'You prise a pearl from the reef!'], ['sea_chest', .004, 1, 'You haul up a barnacled sea chest!']], msg: 'You dive and come up with some coral.' });
[[1, 'Stone birdbath', 8, 6, 26], [30, 'Garden statue', 20, 10, 70], [60, 'Stone fountain', 40, 14, 150]].forEach(([lv, n, q, ticks, v], j) => {
  const id = 'stonework_' + j, i = TIERS.findIndex(t => t >= lv);
  add(id, n, 'furniture', '#a8a294', v, 'Carved stonework. Merchants pay well.');
  act('construction', { id, group: 'Stonework', name: n, lv, ticks, xp: xpOf(i, ticks, 1.35), in: { stone_block: q }, out: { [id]: 1 }, msg: `You carve a ${low(n)}.` }); });

/* ======================= 0.13: Mining, Fishing, Pyrecraft, Crafting, Runebinding, Excavation, Starlore =======================
   MINING   Geodes replace the flat gem roll on ore rocks: crack them open for gems. Shooting stars land in a random region
            now and then: travel there and mine the star for stardust, spent on permanent perks.
   FISHING  One kind of spot is "hot" at a time (faster while you are playing). Rare trophy fish are recorded in the collection
            log (a trophy wall turns each kind into a small bonus); an aquarium holds fish that give small bonuses. */
const GEODES = [['geode', 'Geode', '#8a8a90', [70, 25, 5, 0]], ['large_geode', 'Large geode', '#7a6a9a', [40, 35, 20, 5]], ['starlit_geode', 'Starlit geode', '#c8d8f0', [15, 30, 35, 20]]];
const GEODE_CH = 1 / 110;
GEODES.forEach(([id, n, c, w], g) => add(id, n, 'ore', c, 20 + 60 * g, 'A hollow stone that rattles. Crack it open for a gem.', { stack: true, loot: GEMS.map(([k], j) => ['rough_' + k, w[j], 1]).filter(x => x[1]) }));
SKILLS.mining.actions.forEach(a => { if (!a.rare || a.loot) return; const had = a.rare.some(r => r[0].startsWith('rough_')); if (!had) return;
  const g = Math.min(2, Math.floor(TIERS.findIndex(t => t >= (a.guild ? SKILLS.mining.actions.find(x => 'g_' + x.id === a.id).lv : a.lv)) / 4));
  a.rare = a.rare.filter(r => !r[0].startsWith('rough_')); a.rare.push([GEODES[g][0], GEODE_CH * (a.guild ? GUILD.rare : 1), 1, `A ${GEODES[g][1].toLowerCase()} tumbles out of the rock!`]); });
const STAR = { every: 75, life: 45, size: [250, 450],   // minutes between stars, minutes a star lasts, breaks in it
  shop: {
    keen: { name: 'Keen edge', max: 5, cost: n => 120 * (n + 1), perk: n => ({ speed: { mining: .02 * n } }), desc: '+2% Mining speed a rank' },
    lore: { name: 'Star-touched', max: 5, cost: n => 120 * (n + 1), perk: n => ({ xp: { mining: .02 * n } }), desc: '+2% Mining xp a rank' },
    eye: { name: "Prospector's eye", max: 5, cost: n => 200 * (n + 1), perk: n => ({ rare: .01 * n }), desc: '+1% rare finds a rank' },
    // the star bonus (tapping the glowing spot while gathering): raise how high it can go, and how low it can fall
    peak: { name: 'Brighter stars', max: 10, cost: n => 400 * (n + 1), perk: () => ({}), peak: .1, desc: 'Star bonus can climb 0.1 higher a rank (×1.5 up to ×2.5)' },
    floor: { name: 'Lingering light', max: 5, cost: n => 600 * (n + 1), perk: () => ({}), floor: .05, desc: 'Raises the lowest the star bonus can fall by 0.05 a rank (to ×1.25), even if you never tap' } },
  geode: 60 };   // stardust for a large geode
add('stardust', 'Stardust', 'dust', '#ffe9a0', 6, 'Glittering dust from a fallen star. Spend it at the Shooting star tab in Mining.', { stack: true });
act('mining', { id: 'fallen_star', group: 'Shooting star', name: 'Fallen star', lv: 1, ticks: gt(0), xp: xpOf(0, gt(0), 1.3), out: { stardust: [1, 2] }, star: true, icon: 'stardust', msg: 'You chip stardust from the fallen star.' });

const GONE_ITEMS = { feather_lure: 7, spinner_lure: 13, heavy_sinker: 18, tackle_box: 80 };   // removed in 0.27: any left in a save are paid out at this price
const HOT = { mins: 10, bonus: .25 };
const TROPHY = { ch: 1 / 400, xp: .01, wall: 'trophy_wall' };   // trophy fish go straight to the collection log; with a trophy wall, each species logged: +1% Fishing xp
FISH.forEach(([k, n, m, c], i) => add('trophy_' + k, `Trophy ${low(n)}`, 'fish', shade(c, .25), val(i, 15), `A huge ${low(n)}, recorded in your collection log. With a trophy wall built, each kind you have logged gives +1% Fishing xp.`));
SKILLS.fishing.actions.forEach(a => { const i = FISH.findIndex(f => a.out && a.out['raw_' + f[0]]); if (i >= 0) a.fish = i; });
act('construction', { id: 'trophy_wall', group: 'Fishing rooms', name: 'Trophy wall', lv: 20, ticks: 20, xp: xpOf(2, 20, 1.3), in: { plank_2: 12 }, out: {}, once: true, icon: 'plank_2', desc: 'Shows off your trophy fish: each kind in your collection log gives +1% Fishing xp.', msg: 'The trophy wall is up.' });
act('construction', { id: 'aquarium', group: 'Fishing rooms', name: 'Aquarium', lv: 40, ticks: 30, xp: xpOf(4, 30, 1.3), in: { plank_4: 10, glass: 40, coral: 20 }, out: {}, once: true, icon: 'glass', desc: 'Three tanks. Each holds one kind of fish, which gives a small bonus while it lives there.', msg: 'The aquarium is built.' });
CLOG.push({ id: 'trophies', name: 'Trophy fish', items: FISH.map(f => 'trophy_' + f[0]) }); FISH.forEach(f => CLOG_IDS.add('trophy_' + f[0]));
const AQUA = { tanks: 3, cost: 25,
  fx: i => { const m = 1 + Math.floor(i / 4); return [[{ speed: { fishing: .02 * m } }, `+${2 * m}% Fishing speed`], [{ xp: { cooking: .02 * m } }, `+${2 * m}% Cooking xp`], [{ rare: .01 * m }, `+${m}% rare finds`], [{ speed: { sailing: .02 * m } }, `+${2 * m}% Seafaring speed`]][i % 4]; } };

/* PYRECRAFT  A kiln fires batches in real time (charcoal, glass, bricks, pots), like the Apothecary vats. Stoking a bonfire with
              charcoal makes it burn hot: logs added while it is hot last half as long again. */
const KILN = { slots: [10, 45, 80], cap: 40, mins: i => 1 + i / 4, yield: 1.25, xp: .5, groups: ['Charcoal', 'Glass', 'Firing'] };
const STOKE = { ticks: 3000, max: 6000, mult: 1.5 };   // 30 minutes a stoke, up to an hour
add('brick', 'Brick', 'bar', '#b0553a', 6, 'A fired clay brick. Building uses them.', { stack: true });
add('unfired_pot', 'Unfired pot', 'vial', '#b08a6a', 6, 'Shaped clay. Fire it in Pyrecraft.', { stack: true });
add('glazed_pot', 'Glazed pot', 'vial', '#4a8a9a', 45, 'A fired and glazed pot. Merchants pay well.', { stack: true });
add('stone_bowl', 'Stone bowl', 'vial', '#a09a8e', 12, 'A bowl ground out of stone.', { stack: true });
add('grindstone', 'Grindstone', 'ore', '#8a8a86', 95, 'A wheel of stone on an iron axle. Merchants pay well.');
add('garden_wall', 'Garden wall', 'furniture', '#b0553a', 130, 'A neat brick wall. Merchants pay well.');
act('firemaking', { id: 'brick', group: 'Firing', name: 'Fire bricks', lv: 8, ticks: 4, xp: xpOf(0, 4, 1.1), in: { clay: 2 }, out: { brick: 1 }, msg: 'You fire a brick.' });
act('firemaking', { id: 'glazed_pot', group: 'Firing', name: 'Fire and glaze a pot', lv: 25, ticks: 5, xp: xpOf(2, 5, 1.3), in: { unfired_pot: 1, sand: 1 }, out: { glazed_pot: 1 }, msg: 'You fire and glaze a pot.' });
act('firemaking', { id: 'stoke', group: 'Bonfires', name: 'Stoke the bonfire', lv: 20, ticks: 4, xp: xpOf(2, 4, 1.2), in: { charcoal: 5 }, out: {}, stoke: STOKE.ticks, icon: 'charcoal', desc: 'Makes your bonfire burn hot for 30 minutes (up to an hour): logs added while it is hot last half as long again.', msg: 'You stoke the bonfire with charcoal.' });
/* CRAFTING  Cutting a gem can come out flawless (better with level); a slip leaves a flawed gem instead of nothing.
             Flawless gems make flawless jewellery with 30% better stats. Clay and stone are shaped into pots and stoneware. */
const GEMCUT = { base: .05, perLv: .005, max: .3, stat: 1.3 };
GEMS.forEach(([k, n, c], g) => {
  add('flawed_' + k, 'Flawed ' + low(n), 'gem', shade(c, -.25), Math.max(1, Math.round(ITEMS[k].value * .25)), `A badly cut ${low(n)}. Sell it or destroy it for gem dust.`, { stack: true });
  add('flawless_' + k, 'Flawless ' + low(n), 'gem', shade(c, .25), Math.round(ITEMS[k].value * 2.5), `A perfectly cut ${low(n)}. Makes flawless jewellery.`, { stack: true });
  ITEMS['flawed_' + k].salv = 'gem_dust'; ITEMS['flawed_' + k].stackSalv = true;
  const a = SKILLS.crafting.actions.find(x => x.id === k); a.failOut = { ['flawed_' + k]: 1 }; a.failMsg = `Your chisel slips: the ${low(n)} comes out flawed.`; a.flawless = 'flawless_' + k; });
TRINKETS.forEach(([id, n, shape, c, i, inp, slot, stats, req]) => { const gem = GEMS.map(g => g[0]).find(g => inp[g]); if (!gem) return;
  const fid = 'fl_' + id, fin = Object.assign({}, inp); delete fin[gem]; fin['flawless_' + gem] = inp[gem];
  add(fid, 'Flawless ' + low(n), shape, shade(c, .2), Math.round(val(i, 3.5) * 2.5), 'Set with a flawless gem.'); wear(fid, slot, Object.fromEntries(Object.entries(stats).map(([k2, v]) => [k2, Math.ceil(v * GEMCUT.stat)])), req);
  ITEMS[fid].salv = 'gem_dust';
  act('crafting', { id: fid, group: 'Gems & trinkets', name: 'Flawless ' + low(n), lv: Math.min(99, TIERS[i] + 3), ticks: 5, xp: xpOf(i, 5, 2), in: fin, out: { [fid]: 1 }, msg: `You craft a flawless ${low(n)}.` }); });
act('crafting', { id: 'unfired_pot', group: 'Pottery & stone', name: 'Shape a pot', lv: 20, ticks: 4, xp: xpOf(2, 4, 1), in: { clay: 3 }, out: { unfired_pot: 1 }, msg: 'You shape a pot from clay.' });
add('mortar_pestle', 'Pestle and mortar', 'vial', '#8a857c', 40, 'Kept in your bank: 5% chance to keep your Apothecary ingredients.', { bankPerk: { save: { herblore: .05 } } });
act('crafting', { id: 'mortar_pestle', group: 'Pottery & stone', name: 'Pestle and mortar', lv: 16, ticks: 6, xp: xpOf(1, 6, 1.2), in: { stone_bowl: 2 }, out: { mortar_pestle: 1 }, msg: 'You grind a pestle to fit the bowl.' });
add('harvest_sack', 'Harvest sack', 'pouch', '#c8b080', 60, 'Kept in your bank: every harvest yields 5% more.', { bankPerk: { yield: { farming: .05 } } });
act('crafting', { id: 'harvest_sack', group: 'Cloth', name: 'Harvest sack', lv: 22, ticks: 6, xp: xpOf(2, 6, 1.2), in: { linen: 20, rabbit_fur: 2 }, out: { harvest_sack: 1 }, msg: 'You stitch a sturdy harvest sack.' });
act('crafting', { id: 'stone_bowl', group: 'Pottery & stone', name: 'Stone bowl', lv: 14, ticks: 4, xp: xpOf(1, 4, 1), in: { stone_block: 3 }, out: { stone_bowl: 1 }, msg: 'You grind out a stone bowl.' });
act('crafting', { id: 'grindstone', group: 'Pottery & stone', name: 'Grindstone', lv: 40, ticks: 6, xp: xpOf(4, 6, 1.2), in: { stone_block: 8, iron_bar: 1 }, out: { grindstone: 1 }, msg: 'You true up a grindstone.' });
act('construction', { id: 'garden_wall', group: 'Stonework', name: 'Garden wall', lv: 20, ticks: 8, xp: xpOf(2, 8, 1), in: { brick: 12, stone_block: 4 }, out: { garden_wall: 1 }, msg: 'You lay a garden wall.' });
/* RUNEBINDING  Combination runes are bound from two kinds of rune and power stronger "burst" spells in Magic.
                A rune pouch (Crafting) lets you bind several runestones in one go. */
const COMBOS = [['mist', 'Mist', 'wind', 'tide', '#b8d8f0'], ['dust', 'Dust', 'wind', 'stone', '#d8c8a0'], ['mud', 'Mud', 'tide', 'stone', '#7a6a4a'], ['smoke', 'Smoke', 'wind', 'flame', '#9a9a9a'],
  ['steam', 'Steam', 'tide', 'flame', '#e8f0f4'], ['lava', 'Lava', 'stone', 'flame', '#ff7a1f'], ['blizzard', 'Blizzard', 'frost', 'storm', '#c8e8ff'], ['eclipse', 'Eclipse', 'shadow', 'light', '#6a4a8a'], ['nova', 'Nova', 'void', 'star', '#ff9ad8']];
COMBOS.forEach(([k, n, a, b, c]) => { const ia = RUNES.findIndex(r => r[0] === a), ib = RUNES.findIndex(r => r[0] === b), i = Math.max(ia, ib), lv = Math.min(99, TIERS[i] + 5), r = k + '_rune';
  add(r, n + ' rune', 'rune', c, Math.round((val(ia, .7) + val(ib, .7)) * 1.3), `A combination rune of ${low(RUNES[ia][1])} and ${low(RUNES[ib][1])}. Powers the ${low(n)} burst spell.`, { stack: true });
  act('runecrafting', { id: k, group: 'Combination runes', name: `${n} runes`, lv, ticks: 3, xp: xpOf(i, 3, 1.6), in: { [a + '_rune']: 1, [b + '_rune']: 1 }, out: { [r]: 1 }, pouch: true, msg: `You bind ${low(RUNES[ia][1])} and ${low(RUNES[ib][1])} into ${low(n)} runes.` });
  SPELLS.push({ id: k, el: b, els: [b, a], name: `${n} burst`, lv, max: Math.round((2 + 2 * i) * 1.25), xp: Math.round((5 + 3 * i) * 1.4), runes: { [r]: 2 } }); });
// Flares hit every enemy for less; siphons hit a single enemy and heal you for part of the damage (0.29).
[['tide', 12], ['stone', 30], ['frost', 48], ['light', 66], ['star', 84]].forEach(([k, lv]) => { const i = RUNES.findIndex(r => r[0] === k), t = TIERS.reduce((n, x, j) => lv >= x ? j : n, 0);
  SPELLS.push({ id: 'flare_' + k, el: k, aoe: true, name: `${RUNES[i][1]} flare`, lv, max: Math.max(2, Math.round((2 + 2 * t) * .6)), xp: Math.round((5 + 3 * t) * 1.2), runes: { [k + '_rune']: 3, wind_rune: 2 } }); });
[['life', 40], ['shadow', 58], ['void', 75]].forEach(([k, lv]) => { const i = RUNES.findIndex(r => r[0] === k), t = TIERS.reduce((n, x, j) => lv >= x ? j : n, 0);
  SPELLS.push({ id: 'siphon_' + k, el: k, leech: .2, name: `${RUNES[i][1]} siphon`, lv, max: Math.round((2 + 2 * t) * .85), xp: Math.round((5 + 3 * t) * 1.1), runes: { [k + '_rune']: 2, life_rune: 1 } }); });
SPELLS.sort((x, y) => x.lv - y.lv);
SKILLS.runecrafting.actions.forEach(a => { if (a.group === 'Runes') a.pouch = true; });
/* Binding moulds (Crafting, pottery): kept in the bank, they let you bind several runestones in one go.
   Rune pouches (Crafting, cloth): worn in the ammo slot. They hold your runes outside the bank (kinds x cap of each), spells draw
   from the pouch first, and a share of the runes a spell would use is saved. Each pouch is made from the one before it. */
const MOULD = { time: .5, tiers: [['rune_mould_1', 'Small binding mould', 15, { clay: 8 }, '#b0704a'], ['rune_mould_2', 'Binding mould', 45, { clay: 20, iron_bar: 2 }, '#8a8f96'], ['rune_mould_3', 'Giant binding mould', 75, { clay: 40, verdite_bar: 2 }, '#3f8a5a']] };
MOULD.tiers.forEach(([id, n, lv, inp, c], j) => { add(id, n, 'chest', c, 60 * (j + 1) ** 2, `Kept in your bank: bind ${j + 2} runestones in one go (each extra one takes half the time).`);
  act('crafting', { id, group: 'Pottery', name: n, lv, ticks: 6, xp: xpOf(TIERS.findIndex(t => t >= lv), 6, 1.3), in: inp, out: { [id]: 1 }, msg: `You shape and fire a ${low(n)}.` }); });
const POUCH = { tiers: [['rune_pouch_1', 'Small rune pouch', 15, { linen: 6 }, '#b8a080', 3, 1000, .1], ['rune_pouch_2', 'Rune pouch', 45, { rune_pouch_1: 1, linen: 12, wolf_pelt: 1 }, '#8a6a9a', 5, 5000, .2], ['rune_pouch_3', 'Giant rune pouch', 75, { rune_pouch_2: 1, linen: 20, basilisk_scale: 1 }, '#5a8a6a', 8, 25000, .3]] };
POUCH.tiers.forEach(([id, n, lv, inp, c, kinds, cap, sv], j) => { add(id, n, 'chest', c, 60 * (j + 1) ** 2, `Worn in the ammo slot. Holds ${kinds} kinds of rune, ${cap.toLocaleString('en-US')} of each, outside your bank. Your spells draw from it first and ${Math.round(sv * 100)}% of the runes they use are saved.${j ? ' Made from the pouch before it; what is inside stays inside.' : ''}`, { pouch: j, slot: 'ammo', stats: {}, req: { magic: lv > 15 ? lv - 5 : 1 } });
  act('crafting', { id, group: 'Cloth', name: j ? `${n} (upgrade)` : n, lv, ticks: 6, xp: xpOf(TIERS.findIndex(t => t >= lv), 6, 1.3), in: inp, out: { [id]: 1 }, msg: `You stitch a ${low(n)}.` }); });
/* EXCAVATION  Each dig area is a hotspot. Every dig can turn up that region's material, and fills the hotspot's excavation
               bar: when it is full you unearth a damaged artefact, guaranteed (ARCH.digs digs). A hotspot holds two kinds: its own
               and its neighbour's. A kind you found recently is half as likely for each time it is among your last five finds.
               Restore one with relic shards, the region's material and a part from another skill, then give the first of each
               to the collectors (a full region still gives its permanent bonus). Extras can be sold or destroyed for components. */
const ARCH = { digs: r => Math.round(260 * (1 + .3 * r)),   // the same average as the old 1-in-400 chance, but certain
   matCh: .35, matNeed: r => 5 + r, recent: 5,
  mats: ['Hearth pottery sherds', 'Old road flint', 'Barrow bronze', 'Bazaar glass beads', 'Dwarven steel scraps', 'Thornwild amber', 'Temple marble chips', 'Coast coral stone', 'Crystal splinters', 'Ember slag glass', 'Starfall iron', 'First City gilding'] };
ARCH.mats.forEach((n, r) => add('arch_mat_' + r, n, 'ugem', '#b0a090', val(r, .8), `Dug up in ${REGIONS[r][0]}. Used to restore that region's artefacts.`, { stack: true }));
const RESTORE = { find: 1.5, shards: r => 8 + 4 * r, mat: r => r % 2 ? { ['plank_' + r]: 2 } : { [TOOLMETALS[Math.min(TOOLMETALS.length - 1, r)][0] + '_bar']: 1 } };
AREAS.forEach(ar => { const r = ar.region, a0 = SKILLS.archaeology.actions.find(x => x.id === ar.id), sib = AREAS.filter(x => x.region === r);
  ar.finds = [ar.id, sib[(sib.indexOf(ar) + 1) % sib.length].id];
  add('dmg_' + ar.id, 'Damaged ' + low(ar.art), 'relic', '#8a7a68', val(r, 1.5), 'Dug up in pieces. Restore it in Excavation.', { stack: true });
  add('art_' + ar.id, ar.art, 'relic', '#e0c070', val(r, 12), 'A restored artefact. Give the first to the collectors; sell or destroy extras.');
  ITEMS['art_' + ar.id].salv = COMPONENTS[r % COMPONENTS.length][0];
  act('archaeology', { id: 'restore_' + ar.id, group: REGIONS[r][0], name: 'Restore ' + low(ar.art), lv: a0.lv, ticks: 8, xp: xpOf(r, 8, 4), in: Object.assign({ ['dmg_' + ar.id]: 1, relic_shard: RESTORE.shards(r), ['arch_mat_' + r]: ARCH.matNeed(r) }, RESTORE.mat(r)), out: { ['art_' + ar.id]: 1 }, icon: 'art_' + ar.id, restore: ar.id, msg: `You restore the ${low(ar.art)}.` }); });
/* STARLORE  Choose how you siphon motes: balanced, for memories (more xp, less starlight) or for light (more starlight, less xp).
             Chart constellations over real time for small permanent bonuses, one at a time. */
const DIVMODE = { both: { name: 'Balanced', small: 'the usual', speed: 1, xp: 1, light: 1 }, memory: { name: 'Memories', small: '+30% xp, half light', speed: 1, xp: 1.3, light: .5 }, light: { name: 'Light', small: '+50% light, less xp', speed: 1, xp: .7, light: 1.5 } };
const CONS = [['The Plough', { xp: { farming: .02 } }, '+2% Cultivation xp'], ['The Axe', { speed: { woodcutting: .02 } }, '+2% Woodcutting speed'], ['The Anvil', { speed: { smithing: .02 } }, '+2% Smithing speed'],
  ['The Net', { speed: { fishing: .02 } }, '+2% Fishing speed'], ['The Pick', { speed: { mining: .02 } }, '+2% Mining speed'], ['The Hare', { speed: { agility: .03 } }, '+3% Athletics speed'],
  ['The Chalice', { xp: { herblore: .03 } }, '+3% Apothecary xp'], ['The Mask', { xp: { thieving: .03 } }, '+3% Thievery xp'], ['The Lantern', { xp: { dungeoneering: .03 } }, '+3% Delving xp'],
  ['The Blade', { dmg: .02 }, '+2% damage in all combat'], ['The Shield', { def: .02 }, '+2% defence'], ['The Crown', { xpAll: .02 }, '+2% xp in every skill']];
const CHART = { light: i => 150 + 50 * i, hours: i => 1 + i };

/* ---------- xp balance (Dec 2026 audit) ----------
   Delving gave about a fifth of the xp of other skills for the time a run takes, so all Delving xp (rooms and bosses) is raised.
   Invocation pouches gave about three times the usual rate; they now give about twice (charms limit them anyway). */
const XP_TUNE = { delving: 4, pouch: .7, slayer: 3 };
SKILLS.dungeoneering.actions.forEach(a => { a.xp = Math.round(a.xp * XP_TUNE.delving); });
SKILLS.summoning.actions.forEach(a => { if (Object.keys(a.out || {}).some(id => ITEMS[id].fam)) a.xp = Math.round(a.xp * XP_TUNE.pouch * 2) / 2; });

/* ---------- achievements for the newer systems ---------- */
[['heist1', 'Skills', 'In and out', 'Escape from your first heist.', 2, () => (S.st.heists || 0) >= 1],
 ['heist50', 'Skills', 'Master thief', 'Escape from 50 heists.', 5, () => (S.st.heists || 0) >= 50],
 ['laps100', 'Skills', 'Lap of honour', 'Finish 100 laps of Athletics courses.', 3, () => (S.st.laps || 0) >= 100],
 ['perfect100', 'Skills', 'Chef', 'Cook 100 perfect dishes.', 3, () => (S.st.perfect || 0) >= 100],
 ['vat1', 'Skills', 'Slow brew', 'Collect a brewing vat.', 2, () => (S.st.vats || 0) >= 1],
 ['vat100', 'Skills', 'Master brewer', 'Collect 100 brewing vats.', 5, () => (S.st.vats || 0) >= 100],
 ['star1', 'Skills', 'Wish upon a star', 'Mine a shooting star until it crumbles.', 3, () => (S.st.stars || 0) >= 1],
 ['trophy1', 'Skills', 'One for the wall', 'Catch a trophy fish.', 3, () => Object.values(S.trophy || {}).some(n => n > 0)],
 ['collector1', 'Skills', 'Curator', 'Give a restored artefact to the collectors.', 2, () => (S.st.donated || 0) >= 1],
 ['cons1', 'Skills', 'First light', 'Chart a constellation.', 3, () => Object.keys(S.cons || {}).length >= 1],
 ['flawless1', 'Skills', 'Not a scratch', 'Cut a flawless gem.', 2, () => (S.st.flawless || 0) >= 1],
 ['master1', 'Skills', 'Masterwork', 'Land a masterwork strike at the anvil.', 2, () => (S.st.master || 0) >= 1],
 ['trail1', 'Skills', 'Run to ground', 'Follow a trail to its end.', 2, () => (S.st.trails || 0) >= 1],
 ['bond5', 'Skills', 'Old friends', 'Reach bond level 5 with a familiar.', 4, () => Object.values(S.bond || {}).some(t => t >= 15 * 6000)],
 ['bless1', 'Skills', 'Blessed', 'Earn a god\'s lasting blessing.', 5, () => Object.values((S.pray || {}).adm || {}).some(v => v >= 6000)],
 ['exped1', 'Skills', 'There and back', 'Complete an expedition.', 2, () => (S.st.expeds || 0) >= 1],
 ['bp1', 'Skills', 'Back to the drawing board', 'Research a blueprint.', 3, () => Object.keys((S.bp || {}).done || {}).length >= 1],
 ['prize1', 'Skills', 'Blue ribbon', 'Grow a prize-winning harvest.', 3, () => (S.st.prize || 0) >= 1],
 ['tele1', 'Exploration', 'Blink', 'Teleport for the first time.', 2, () => (S.st.teles || 0) >= 1],
 ['superior1', 'Combat', 'A cut above', 'Slay a superior creature.', 3, () => (S.slay.sup || 0) >= 1],
 ['nemesis', 'Combat', 'Nemesis', `Reach the top mastery rank with any slayer creature.`, 8, () => Object.values(S.slay.mk || {}).some(k => k >= SLAY.mastery.at[SLAY.mastery.at.length - 1])],
 ['clogpage', 'Collection', 'Page turner', 'Complete a page of the collection log.', 5, () => CLOG_TABS.some(t => t.pages.some(p => p.items.every(([id]) => S.clog[id])))],
 ['kittool', 'Skills', 'Tools of the trade', 'Make an expert tool.', 4, () => Object.keys(S.bank).concat(Object.values(S.equip).map(e => e.id)).some(id => /^kit_.*_tool$/.test(id))],
 ['kitpair', 'Skills', 'Both hands full', 'Hold an expert tool and its off-hand together.', 3, () => { const w = S.equip.weapon && S.equip.weapon.id, o = S.equip.shield && S.equip.shield.id; return !!w && !!o && /^kit_.*_tool$/.test(w) && o === w.replace(/_tool$/, '_off'); }],
 ['kitset', 'Skills', 'Dressed for the job', 'Wear a full five-piece skilling outfit.', 6, () => { const ids = ['head', 'hands', 'feet', 'legs', 'body'].map(k => S.equip[k] && S.equip[k].id); return ids.every(x => x && /^kit_/.test(x)) && new Set(ids.map(x => x.split('_')[1])).size === 1; }],
 ['thread100', 'Skills', 'Spool', 'Find 100 threads for expert kits.', 3, () => Object.values((S.xk || {}).fd || {}).reduce((n, v) => n + v, 0) >= 100],
 ['arch10', 'Skills', 'Dig deep', 'Complete 10 excavations.', 3, () => (S.st.digs || 0) >= 10],
 ['finisher', 'Combat', 'All in', 'Use a finisher with full Fury, five Marks or five Charge.', 3, () => (S.st.fullfin || 0) >= 1],
 ['sets3', 'Combat', 'Quick change', 'Save a melee, a ranged and a magic gear set.', 2, () => ['melee', 'ranged', 'magic'].every(k => S.sets && S.sets[k])],
 ['story12', 'Quests', 'Halfway home', 'Finish chapter 12 of the main story.', 5, () => !!S.qdone.story12],
 ['story24', 'Quests', 'The Runestone whole', 'Finish the main story.', 15, () => !!S.qdone.story24],
 ['bossuniq1', 'Delving', 'One of a kind', 'Find a boss unique in Delving.', 4, () => Object.values(BOSS_UNIQUE).some(id => S.clog[id])],
 ['bossuniqall', 'Delving', 'The full hoard', 'Find all twelve boss uniques.', 15, () => Object.values(BOSS_UNIQUE).every(id => S.clog[id])],
 ['legend1', 'Exploration', 'Here be monsters', 'Beat a legend of the sea.', 5, () => Object.keys(S.sea.legends || {}).length >= 1],
 ['legendall', 'Exploration', 'Master of the waves', 'Beat all four legends of the sea.', 12, () => SEA_LEGENDS.every(l => (S.sea.legends || {})[l.id])],
 ['fleet1', 'Exploration', 'Admiral', 'Bring a spare ship home from a trip of its own.', 3, () => Object.values(S.sea.runs || {}).some(r => r && r.trips > 0)],
 ['colony', 'Exploration', 'Colonist', 'Build a colony on one of your islands.', 6, () => (S.sea.isl || []).some(i => (i.lv || 0) >= 3)],
 ['fittedout', 'Exploration', 'Shipshape', 'Fit a ship with every fitting at its best.', 6, () => Object.values(S.sea.fit || {}).some(f => Object.keys(SEA.fit).every(k => (f[k] | 0) >= SEA.fitMax))]
].forEach(([id, g, n, d, p, t]) => ach(id, g, n, d, p, t));

// weapons that don't have a class yet (uniques and ranged variants): pick the closest one, keeping their own stats and speed
for (const id in ITEMS) { const it = ITEMS[id]; if (it.slot !== 'weapon' || it.wclass) continue;
  wclassify(id, it.style === 'ranged' ? (/longbow/.test(id) ? 'longbow' : 'shortbow') : it.style === 'magic' ? (it.twoHand ? 'staff' : 'wand') : it.shape === 'maul' ? 'warhammer' : it.shape === 'wand' ? 'whip' : 'sword', false); }

/* ---------- item tags (hidden from players): [bank category, sub-group] for every item. The bank's Auto-organize files items by
   category and orders them by sub-group, then value. ---------- */
const BANK_CATS = ['Weapons', 'Armour', 'Tools', 'Food', 'Ores & bars', 'Gems', 'Wood', 'Farming', 'Magic', 'Potions', 'Creature drops', 'Materials'];

/* ======================= 0.16: Smithing, Trapping, Thievery, Invocation, Prayer =======================
   SMITHING   One Upgrades list (each item shows its next upgrade). A blast furnace smelts batches in real time. A masterwork
              strike can make gear come out one tier better. Smithing xp is trimmed by about a fifth. */
const SMITH2 = { xp: .78, mw: { base: .03, perLv: .004, max: .2 } };
const FURNACE = { slots: [15, 50, 85], cap: 40, mins: i => 1 + i / 4, yield: 1.1, xp: .5, groups: ['Smelting'] };
// recipes added after the forge was set up (building supplies, fishing gear, gauntlets, studded armour) had no strike count: give them one like the rest
SKILLS.smithing.actions.forEach(a => { if (!a.once && !a.strikes) { a.ticks = Math.round(a.ticks * 1.4); a.strikes = a.ticks; } });
SKILLS.smithing.actions.forEach(a => { a.xp = Math.max(.5, Math.round(a.xp * SMITH2.xp * 2) / 2); const m = /^Upgrades \+(\d)$/.exec(a.group || ''); if (m) { a.upg = +m[1]; a.group = 'Upgrades'; } });
/* TRAPPING   Catches are grouped by method. A prime catch gives a second pelt (and sometimes a pristine one). Every catch adds to
              a trail; at the end of it you run the quarry down for a big haul. */
const HUNT = { prime: { base: .05, perLv: .005, max: .25, pristine: .02 }, trail: 60, big: 8, bigXp: 8, bait2: 50 };
SKILLS.hunter.actions.forEach(a => { if (a.guild || a.in) return; const w = a.name.split(' ')[0]; a.group = ({ Snare: 'Snares', Net: 'Nets', Track: 'Tracking', Lure: 'Lures', Smoke: 'Smoking' })[w] || (w.endsWith('trap') ? 'Traps' : w + 's'); });
/* THIEVERY   More xp, 15% more loot from every theft (not heists), and a fence who pays over the odds for
              stolen goods, up to a daily limit. (Regional heat was removed in 0.30.1.) */
const THIEF = { xp: 1.3, loot: 1.15, fence: 1.3, daily: L => 500 + 150 * L };
SKILLS.thieving.actions.forEach(a => { if (a.group === 'Pickpocketing' || a.group === 'Market stalls' || (a.guild && !a.heist)) a.xp = Math.round(a.xp * THIEF.xp * 2) / 2; });
// Pickpocketing paid about five times what gathering earns at the same level (coins never went through the gold audit, which
// priced them wrongly). Coins are now about 0.4x a tier's base value; with seeds, keys and gems that lands at about twice gathering.
SKILLS.thieving.actions.forEach(a => { if (!a.out || !a.out.coins || a.heist) return; let i = 0; TIERS.forEach((t, j) => { if (t <= (a.guild ? SKILLS.thieving.actions.find(x => 'g_' + x.id === a.id).lv : a.lv)) i = j; }); const c = Math.max(2, Math.round(val(i) * .55)); a.out = Object.assign({}, a.out, { coins: [c, Math.round(c * 1.5)] }); });
const STOLEN = [...new Set(SKILLS.thieving.actions.flatMap(a => [...Object.keys(a.out || {}), ...(a.rare || []).map(r => r[0]), ...(a.loot || []).map(r => r[0])]))].filter(id => id !== 'coins' && ITEMS[id] && !ITEMS[id].loot && id !== 'chest_key');
/* INVOCATION Scrolls (made from a pouch) empower a familiar: half as strong again while one burns. Each familiar has a bond that
              grows the longer it is out and lengthens its stay. */
const SCROLL = { n: 8, ticks: 300, mult: 1.5 };
const BOND = { hour: 6000, max: 10, time: .025 };   // level n after n(n+1)/2 hours out; +2.5% time a level
Object.keys(ITEMS).filter(id => ITEMS[id].fam).forEach(id => { const f = ITEMS[id].fam, sid = 'scroll_' + id, i = TIERS.findIndex(t => t >= f.lv);
  add(sid, `${f.name} scroll`, 'sign', ITEMS[id].color, Math.max(1, Math.round(ITEMS[id].value / SCROLL.n)), `Burns for 3 minutes while your ${low(f.name)} is out, making it half as strong again. Used by itself.`, { stack: true, scroll: id });
  act('summoning', { id: sid, group: 'Scrolls', name: `${f.name} scrolls`, lv: f.lv, ticks: 3, xp: xpOf(Math.max(0, i), 3, .8), in: { [id]: 1 }, out: { [sid]: SCROLL.n }, msg: `You tear the pouch into ${SCROLL.n} scrolls.` }); });
/* PRAYER     Bones can be cremated on your bonfire (no altar needed, less xp, leaves ashes to offer). Offerings and cremations now
              raise your god's admiration. At 6,000 admiration a god gives a blessing you keep even if you follow another. */
const PYRE = { xp: .7 };
BONES.forEach(([b], i) => act('prayer', { id: 'cremate_' + b, group: 'Pyre', name: `Cremate ${low(ITEMS[b].name)}`, lv: TIERS[i], ticks: 3, xp: Math.round(xpOf(i, 3, 1.8) * PYRE.xp * 2) / 2, in: { [b]: 1 }, out: { ashes: 1 }, icon: b, pyre: true, favor: i + 1,
  desc: 'Needs a lit bonfire. Leaves ashes you can offer at the altar.', msg: 'The bones burn down to ash on your bonfire.' }));
SKILLS.prayer.actions.forEach(a => { if (a.offering && !a.favor) { const i = BONES.findIndex(b => a.in && a.in[b[0]]); a.favor = i >= 0 ? i + 1 : 1; } });
const GOD_BLESS = { at: 6000, solenne: [{ def: .02 }, '+2% defence'], varrok: [{ dmg: .02 }, '+2% damage'], sylvara: [{ speed: .02 }, '+2% skilling speed'], mordaine: [{ acc: .02 }, '+2% accuracy'] };

/* ======================= 0.17: ATHLETICS =======================
   Expeditions  a runner sets out for a region you know and comes back, in real time, with that region's finds, xp and sometimes a new region.
   Second wind  laps build charges; spend one to sprint every non-combat skill for a few minutes.
   Errands      courier jobs between regions you know, in real time, for gold and standing.
   Regimens     train speed (travel), endurance (stamina, wind charges) or balance (less damage taken); laps level the one you chose.
   Mastery      every course is mastered by running it: fewer stumbles, then an elite version (more xp and marks, harder).
   (Races and the Training tab were removed in 0.27.) */
const ATH = {   // 0.27: the Training tab (second wind, regimens, course mastery) and the daily race were removed
  exped: { runs: { short: { name: 'Short run', h: 1 }, long: { name: 'Long run', h: 4 }, far: { name: 'Far run', h: 8 } }, rolls: 60, xp: .2, find: .15 },
  wind: { laps: 50, max: 3, ticks: 300, speed: .2 },
  errand: { every: 30 * 60000, n: 3, wage: .25, rep: 10, repMax: 10, repPay: .02, xp: .1 },
  regi: { speed: { name: 'Speed', per: .02, desc: 'travel 2% quicker a level' }, endurance: { name: 'Endurance', per: 2, desc: '+2 stamina a level, and another wind charge at levels 5 and 10' }, balance: { name: 'Balance', per: .005, desc: 'take 0.5% less damage a level' }, laps: 250, max: 10 },
  mast: { at: [100, 400, 1200, 3000, 6000], safe: .1, elite: { xp: 1.25, fail: 2, rare: 2 } },
  race: { laps: 3, prize: [10, 6, 4], top10: 2, rest: 1, xp: 12 } };

/* ---------- Necromancy was removed for 1.0 (it may return, reworked, in a later update) ---------- */
for (let i = MARKET_IDS.length - 1; i >= 0; i--) if (!ITEMS[MARKET_IDS[i]]) MARKET_IDS.splice(i, 1);

/* ---------- gold balance (Dec 2026 audit) ----------
   Market materials can be bought for as little as 1.035x their value, so anything made from them must not sell for much more
   than its materials plus a fair wage for the time it takes, or buying, making and selling prints money. The wage is what
   gathering earns at that level (about 800 x a tier's base value an hour). Recipes gated by drops (artefacts, charms, uniques)
   are left alone. Gathering your own materials still earns both the gathering and the making. */
const GOLD_BAL = { wage: 800, buy: 1.02, flawless: 1.8, flawed: .25 };
ITEMS.feather.value = 1;   // pheasants give six at a time
{ const tierOf = lv => { let i = 0; TIERS.forEach((t, j) => { if (t <= lv) i = j; }); return i; };
  for (let pass = 0; pass < 8; pass++) { const cap = {}; let changed = false;
    GEMS.forEach(([k]) => { ITEMS['flawless_' + k].value = Math.round(ITEMS[k].value * GOLD_BAL.flawless); ITEMS['flawed_' + k].value = Math.max(1, Math.round(ITEMS[k].value * GOLD_BAL.flawed)); });
    for (const k in SKILLS) { if (k === 'summoning') continue; for (const a of SKILLS[k].actions) {
      if (!a.in || a.once || a.restore || a.alch || a.guild) continue; const outs = Object.entries(a.out || {}); if (outs.length !== 1) continue;
      const [id, q] = outs[0], it = ITEMS[id]; if (!it || id === 'coins' || it.pet || it.loot) continue;
      if (Object.keys(a.in).some(x => MARKET.uniq.has(x))) { cap[id] = Infinity; continue; }
      const cost = Object.entries(a.in).reduce((n, [x, c]) => n + (x === 'coins' ? 1 : ITEMS[x].value) * c, 0), n = Array.isArray(q) ? (q[0] + q[1]) / 2 : q;
      cap[id] = Math.max(cap[id] || 0, (cost * GOLD_BAL.buy + GOLD_BAL.wage * val(tierOf(a.lv)) * Math.max(1, a.ticks) * .6 / 3600) / n); } }
    for (const id in cap) { const c = Math.max(1, Math.floor(cap[id])); if (ITEMS[id].value > c) { ITEMS[id].value = c; changed = true; } }
    if (!changed) break; } }

/* ======================= EXPERT KITS =======================
   Very late-game goals for every non-combat skill. Training a skill slowly finds that skill's own thread (about XKIT.perHour an hour:
   a roll every few minutes whose chance rises with every miss, so a dry streak cannot last),
   and only that skill's: Cooking finds chef's thread and nothing else. Each skill has a fixed number to find (what its kit needs
   in total); after that no more turn up. Threads are kept in the thread pouch on the Gear tab, not in the bank.
   Threads, gold and fitting materials make real items that live in your bank:
     an outfit of five pieces (head, hands, feet, legs, body): +1% xp each, with set bonuses at 3, 4 and 5 pieces;
     an expert tool (gathering and production skills): a handle or frame, a working part, and thread to bind them;
     for some skills an off-hand, which adds a set effect when you own both.
   A piece only works while worn (outfit) or held (tool in the weapon slot, off-hand in the shield slot). Bonuses use the normal perk keys (speed, xp, extra = chance of double output,
   save = chance to keep materials, safe = fewer failures, grow). */
const XKIT = { perHour: 2, rolls: 20, base: .05, step: .01,   // a roll every 1/20 of an hour's xp; chance = base + step for every miss since your last thread
 
  pieces: [['head', 'hat', 'hood', 70, 40, 100000, 60], ['hands', 'gloves', 'gloves', 75, 40, 100000, 60], ['feet', 'boots', 'boots', 80, 40, 100000, 60], ['legs', 'trousers', 'chaps', 85, 80, 200000, 120], ['body', 'jacket', 'body', 90, 100, 300000, 160]],   // slot, noun, shape, level, threads, gold, linen
  pieceXp: .01, set3: { speed: .03 }, set5: { xp: .05 },
  set4: { gather: { extra: .05 }, make: { save: .05 }, thieving: { safe: .05 }, farming: { grow: .05 }, other: { xp: .03 } },
  tool: { lv: 80, th: 60, gold: 500000 }, off: { lv: 90, th: 40, gold: 300000 } };
// tool / off: [name, shape, bonus, materials, what the materials are for]
const KITS = {
  woodcutting: { who: 'Lumberjack', c: '#5a8a3a', cat: 'gather', tool: ['Heartwood greataxe', 'hatchet', { speed: .08, extra: .08 }, { stave_8: 40, embersteel_bar: 120 }, 'Staves for the haft, bars for the blade, thread to bind them.'], off: ['Splitting wedge', 'arrowheads', { extra: .04 }, { embersteel_bar: 60, charcoal: 400 }, 'Bars for the wedge, charcoal to temper it, thread for the lanyard.'], pair: ['Clean split', { xp: .06 }] },
  mining: { who: 'Prospector', c: '#a07a4a', cat: 'gather', tool: ['Deepvein pick', 'pickaxe', { speed: .08, extra: .08 }, { stave_8: 40, embersteel_bar: 120, amethyst: 10 }, 'Staves for the haft, bars for the head, amethyst for the tip.'], off: ["Miner's lantern", 'torch', { xp: .04 }, { azurite_bar: 40, glass: 80, charcoal: 500 }, 'Bars for the frame, glass for the panes, charcoal to burn.'], pair: ['Seam sight', { extra: .06 }] },
  fishing: { who: 'Angler', c: '#3a7ab0', cat: 'gather', tool: ['Tidecaller rod', 'rod', { speed: .08, extra: .08 }, { stave_8: 60, linen: 200, embersteel_bar: 20 }, 'Staves for the rod, linen for the line, bars for the reel and hooks.'], off: ['Woven creel', 'chest', { xp: .04 }, { flax: 400, plank_7: 20 }, 'Flax to weave the basket, planks for the lid.'], pair: ['Full creel', { extra: .06 }] },
  hunter: { who: 'Trapper', c: '#8a6a3a', cat: 'gather', tool: ["Master's snare kit", 'trap', { speed: .1, extra: .08 }, { plank_7: 60, azurite_bar: 80, linen: 200 }, 'Planks for the frames, bars for the springs, linen for the cord.'] },
  farming: { who: 'Farmer', c: '#7aa83a', cat: 'farming', tool: ['Verdant trowel', 'trowel', { grow: .1, xp: .08 }, { stave_7: 20, embersteel_bar: 80 }, 'A stave for the grip, bars for the blade.'] },
  divination: { who: 'Stargazer', c: '#7a6ad0', cat: 'gather', tool: ['Brass astrolabe', 'lens', { speed: .08, xp: .08 }, { azurite_bar: 100, glass: 150, starstone: 10 }, 'Bars for the rings, glass for the lens, starstones for the sights.'] },
  archaeology: { who: 'Excavator', c: '#b09060', cat: 'gather', tool: ["Curator's brush", 'stave', { speed: .1, xp: .06 }, { stave_7: 30, wolf_pelt: 20, azurite_bar: 20 }, 'Staves for the handle, wolf pelt for the bristles, bars for the ferrule.'] },
  firemaking: { who: 'Pyromancer', c: '#e0602a', cat: 'make', tool: ['Ever-ember tinderbox', 'chest', { speed: .1, xp: .08 }, { embersteel_bar: 60, plank_7: 20, charcoal: 1000 }, 'Bars for the box and striker, planks for the lining, charcoal for the ember.'] },
  cooking: { who: 'Chef', c: '#e8e0d0', cat: 'make', tool: ["Chef's cleaver", 'dagger', { speed: .08, safe: .25 }, { stave_7: 20, embersteel_bar: 100 }, 'A stave for the handle, bars for the blade.'], off: ['Seasoning pouch', 'pouch', { extra: .04 }, { linen: 100, spices: 100 }, 'Linen for the pouch, spices to fill it.'], pair: ['Mise en place', { save: .08 }] },
  smithing: { who: 'Blacksmith', c: '#6a6a72', cat: 'make', tool: ["Mastersmith's hammer", 'warhammer', { speed: .08, save: .06 }, { stave_8: 40, embersteel_bar: 150 }, 'Staves for the haft, bars for the head.'], off: ['Tempering tongs', 'key', { xp: .04 }, { embersteel_bar: 80, linen: 20 }, 'Bars for the jaws, linen to wrap the grips.'], pair: ['Perfect heat', { extra: .06 }] },
  fletching: { who: 'Fletcher', c: '#6a9a5a', cat: 'make', tool: ["Fletcher's knife", 'dagger', { speed: .1, extra: .06 }, { stave_7: 20, embersteel_bar: 60, amethyst: 5 }, 'A stave for the handle, bars for the blade, amethyst for the pommel.'] },
  crafting: { who: 'Artisan', c: '#c05a8a', cat: 'make', tool: ["Artisan's needle", 'spear', { speed: .08, save: .06 }, { silver_bar: 40, azurite_bar: 40 }, 'Silver for the needle, bars for its case.'], off: ['Silver thimble', 'ring', { xp: .04 }, { silver_bar: 60 }, 'Silver, and thread for the lining.'], pair: ['Fine stitch', { extra: .06 }] },
  herblore: { who: 'Apothecary', c: '#3aa86a', cat: 'make', tool: ["Alchemist's pestle", 'mace', { speed: .08, save: .08 }, { stave_7: 20, marble: 60 }, 'A stave for the grip, marble for the head.'], off: ['Crystal mortar', 'vial', { extra: .04 }, { glass: 200, starstone: 5 }, 'Glass for the bowl, starstones to harden it.'], pair: ['Fine grind', { xp: .06 }] },
  runecrafting: { who: 'Runebinder', c: '#b47cff', cat: 'make', tool: ["Runebinder's chisel", 'dagger', { speed: .08, extra: .08 }, { stave_7: 20, embersteel_bar: 60, starstone: 5 }, 'A stave for the handle, bars for the blade, starstones for the edge.'], off: ['Focus stone', 'orb', { xp: .04 }, { starstone: 15, amethyst: 20 }, 'Starstones and amethyst, bound in thread.'], pair: ['Deep focus', { save: .08 }] },
  construction: { who: 'Builder', c: '#c8a05a', cat: 'make', tool: ["Master's mallet", 'maul', { speed: .1, save: .08 }, { stave_8: 40, plank_8: 80, embersteel_bar: 40 }, 'Staves for the haft, planks for the head, bars to band it.'] },
  invention: { who: 'Tinkerer', c: '#d0a030', cat: 'make', tool: ["Tinkerer's spanner", 'key', { speed: .1, save: .06 }, { embersteel_bar: 120, charcoal: 500 }, 'Bars for the spanner, charcoal to forge it, thread for the grip.'] },
  summoning: { who: 'Invoker', c: '#4ab0c8', cat: 'make' }, thieving: { who: 'Rogue', c: '#4a4a5a', cat: 'thieving' }, agility: { who: 'Runner', c: '#e08a3a', cat: 'other' }, sailing: { who: 'Mariner', c: '#2a5a9a', cat: 'other' } };
const kitId = (k, p) => `kit_${k}_${p}`;
const kitCap = k => XKIT.pieces.reduce((n, p) => n + p[4], 0) + (KITS[k].tool ? XKIT.tool.th : 0) + (KITS[k].off ? XKIT.off.th : 0);   // threads this skill can ever find
{ const fr = '<rect x="1.2" y="1.2" width="29.6" height="29.6" rx="4.5" fill="none" stroke="#000" stroke-width="3.2"/><rect x="1.2" y="1.2" width="29.6" height="29.6" rx="4.5" fill="none" stroke="#5fd6c8" stroke-width="1.8"/>';
  for (const k in KITS) { const K2 = KITS[k]; if (!SKILLS[k]) { delete KITS[k]; continue; }
    for (const P of XKIT.pieces) { const id = kitId(k, P[0]); add(id, `${K2.who}'s ${P[1]}`, P[2], K2.c, 0, `Part of the ${low(K2.who)}'s outfit: +1% ${SKILLS[k].name} xp, and it counts toward the set. It only works while you wear it.`, { slot: P[0], stats: {}, kit: [k, P[0]] }); ITEMS[id].art = SHAPE[P[2]](K2.c) + fr; }
    for (const part of ['tool', 'off']) { const T = K2[part]; if (!T) continue; for (const id in T[3]) if (!ITEMS[id]) throw new Error('KITS ' + k + ': no item ' + id);
      const id = kitId(k, part); add(id, T[0], T[1], K2.c, 0, `${part === 'tool' ? 'An expert tool' : 'An expert off-hand'} for ${SKILLS[k].name}. ${part === 'tool' ? 'Hold it in your weapon hand' : 'Hold it in your off-hand (the shield slot)'} to use it; it works alongside the tool on your belt.`, { kit: [k, part], slot: part === 'tool' ? 'weapon' : 'shield', stats: {} }); ITEMS[id].art = SHAPE[T[1]](part === 'tool' ? shade(K2.c, .25) : K2.c) + fr; } } }

/* ======================= COLLECTION LOG (RS3 style) =======================
   Categories, each with one page per source: every boss, slayer creature, monster region, skill and excavation region.
   Each slot shows how many you have found and the drop rate where there is one. An item can sit on more than one page; it is
   logged once and counts everywhere it appears. Restored artefacts are logged when you restore them (or give them away). */
/* Collection log ranks (0.29): each rank is a share of every slot in the log, and gives a small permanent perk.
   Finishing a whole category (Bosses, Slayer...) earns a title you can show beside your total level. */
const CLOG_RANKS = [
  [.10, 'Collector', { rare: .01 }, '+1% rare finds'],
  [.25, 'Curator', { rare: .01, offline: 1 }, '+1% rare finds, +1 hour offline time'],
  [.45, 'Archivist', { rare: .01, xpAll: .01 }, '+1% rare finds, +1% xp in every skill'],
  [.70, 'Loremaster', { rare: .01, xpAll: .01 }, '+1% rare finds, +1% xp in every skill'],
  [1, 'Keeper of the Log', { rare: .02, xpAll: .01 }, '+2% rare finds, +1% xp in every skill'],
];
const CLOG_TITLE = { bosses: 'the Boss Hunter', slayer: 'the Slayer', monsters: 'the Monster Collector', skilling: 'the Hard Worker', artefacts: 'the Antiquarian', pets: 'the Beastmaster' };
/* XP milestones (0.29): marks in every skill, shown on the skill tile and in the Journal records. */
const XP_MILES = [[1e6, '1M'], [5e6, '5M'], [13034431, '13M'], [5e7, '50M'], [1e8, '100M'], [2e8, '200M']];
const CLOG_TABS = (() => {
  const N = x => Math.round(x).toLocaleString('en-US'), rate = (ch, per) => ch >= .5 ? 'common' : `1/${N(1 / ch)}${per ? ' ' + per : ''}`;
  const rares = (list, per) => (list || []).filter(r => r[1] <= .05 && r[0] !== 'coins' && ITEMS[r[0]]).map(r => [r[0], rate(r[1], per)]);
  const dedupe = list => { const seen = new Set(); return list.filter(([id]) => !seen.has(id) && seen.add(id)); };
  const page = (id, name, items, src) => ({ id, name, items: dedupe(items), src: src || {} });
  const tabs = [];
  tabs.push({ id: 'bosses', name: 'Bosses', pages: [...BOSSES.map((b, i) => page('boss' + i, b.name, [...(b.unique ? [[b.unique, rate(DELVE.uniq, 'a clear')]] : []), ...rares(SKILLS.dungeoneering.actions[i] && SKILLS.dungeoneering.actions[i].rare, 'a clear'), ...(ITEMS['pet_boss' + i] ? [['pet_boss' + i, rate(PET.bossRate, 'a clear')]] : [])], { delve: i })),
    page('legends', 'Sea legends', SEA_LEGENDS.map(l => [l.drop, l.name.replace(/^the /, '')]), { legends: 1 })] });
  tabs.push({ id: 'slayer', name: 'Slayer', pages: MONSTERS.filter(m => m.bounty).map(m => page('sl_' + m.id, m.name, [[m.drops[0][0], 'trophy'], ...rares(m.drops.slice(1), 'a kill')], { kills: [m.id] })) });
  tabs.push({ id: 'monsters', name: 'Monsters', pages: MAP_REGIONS.map(r => { const ms = MONSTERS.filter(m => !m.bounty && (m.region || 'farms') === r.id);
    return page('mon_' + r.id, r.name, ms.flatMap(m => rares(m.drops).map(([id, t]) => [id, `${m.name.toLowerCase()} ${t}`])), { kills: ms.map(m => m.id) }); }).filter(p => p.items.length) });
  const skp = SKILL_ORDER.filter(k => !SKILLS[k].combat && k !== 'dungeoneering' && k !== 'prayer').map(k => page('sk_' + k, SKILLS[k].name,
    SKILLS[k].actions.flatMap(a => rares(a.rare, 'an action').concat(a.loot ? a.loot.map(l => [l[0], 'loot']) : [])), { skill: k })).filter(p => p.items.length);
  skp.splice(skp.findIndex(p => p.id === 'sk_fishing') + 1, 0, page('trophies', 'Trophy fish', FISH.map(f => ['trophy_' + f[0], rate(TROPHY.ch, 'a catch')]), { trophy: 1 }));
  tabs.push({ id: 'skilling', name: 'Skilling', pages: skp });
  tabs.push({ id: 'artefacts', name: 'Artefacts', pages: REGIONS.map((reg, r) => page('art_r' + r, reg[0], AREAS.filter(a => a.region === r).map(a => ['art_' + a.id, 'restore']), { region: r })) });
  tabs.push({ id: 'pets', name: 'Pets', pages: [page('pets_skill', 'Skill pets', PETS.filter(p => p.skill).map(p => [p.id, 'very rare'])), page('pets_boss', 'Boss pets', PETS.filter(p => !p.skill).map(p => [p.id, rate(PET.bossRate, 'a clear')]))] });
  for (const t of tabs) { t.pages = t.pages.filter(p => p.items.length); for (const p of t.pages) for (const [id] of p.items) CLOG_IDS.add(id); }
  return tabs;
})();
const CLOG_PAGE = Object.fromEntries(CLOG_TABS.flatMap(t => t.pages.map(p => [p.id, Object.assign(p, { tab: t.id })])));

/* ---------- bank tags (run last so every item is covered) ----------
   Tags come from an item's shape; TAG_FIX corrects items that borrow a shape from something else. */
const TAG_FIX = [
  [/^(cut_bait|bait_worms)$/, 'Tools', 'fishing'], [/^rune_pouch_/, 'Tools', 'rune pouch'], [/^rune_mould_/, 'Tools', 'runebinding'], [/^kit_.*_(tool|off)$/, 'Tools', 'zz-expert'], [/^kit_/, 'Armour', 'zz-skilling'], [/^quiver_/, 'Tools', 'quiver'],
  [/^trophy_/, 'Creature drops', 'zz-trophy'], [/^(geode|large_geode|starlit_geode)$/, 'Gems', 'geode'],
  [/^(nails|varnish|upholstery|marble|gold_leaf|star_inlay|brick|stone_block)$/, 'Materials', 'building'],
  [/^(unfired_pot|glazed_pot|stone_bowl|grindstone|garden_wall|clay_bowl|pie_dish|clay_urn|glazed_vase)$|^stonework_/, 'Materials', 'pottery and stone'],
  [/^arch_mat_/, 'Materials', 'artefact-material'], [/^dmg_/, 'Materials', 'artefact-damaged'], [/^art_/, 'Materials', 'artefact-restored'], [/^blueprint_piece$/, 'Materials', 'blueprint'],
  [/^scroll_/, 'Magic', 'zz-scroll'], [/_roe$/, 'Food', 'zz-roe'], [/^(mushroom|berries|truffle)$/, 'Food', 'veg'], [/_salve$/, 'Potions', 'salve'],
  [/^pet_/, 'Creature drops', 'zz-pet'], [/^(shadow_relic|spirit_dust)$/, 'Creature drops', 'remains'], [/_spirit$/, 'Ores & bars', 'zz-spirit'],
  [/^(star_shard_|starlight_|wisp_)/, 'Magic', 'starlore'], [/^stardust$/, 'Magic', 'starlore'], [/^(linen|ball_of_wool)$/, 'Materials', 'cloth'], [/^sand$/, 'Ores & bars', 'glass'], [/^seaweed$/, 'Ores & bars', 'glass'], [/^(kindling|sticks)$/, 'Wood', 'kindling'], [/^(resin|spices)$/, 'Materials', 'supplies'], [/^burnt_fish$/, 'Materials', 'burnt']];
for (const id in ITEMS) {
  const it = ITEMS[id], sh = it.shape, has = l => l.includes(sh);
  let cat, sub = sh;
  if (it.tool || it.pick != null || Object.values(SKILLS).some(s => s.actions.some(a => a.needItem === id)) || id === 'bucket') { cat = 'Tools'; sub = it.tool ? it.tool.skill : 'kit'; }
  else if (it.quiver) { cat = 'Tools'; sub = 'quiver'; }
  else if (it.coat) { cat = 'Weapons'; sub = 'zz-coating'; }
  else if (it.slot === 'weapon' || it.slot === 'ammo') { cat = 'Weapons'; sub = it.slot === 'ammo' ? 'zz-ammo' : (it.style || '') + '-' + (it.wclass || sh); }
  else if (it.slot) { cat = 'Armour'; sub = ['head', 'body', 'legs', 'hands', 'feet', 'shield', 'cape', 'neck', 'ring'].indexOf(it.slot) + '-' + it.slot; }
  else if (it.heal || has(['fish', 'cooked', 'drumstick', 'steak', 'rations'])) cat = 'Food';
  else if (has(['ore', 'bar', 'arrowheads', 'glass'])) cat = 'Ores & bars';
  else if (has(['gem', 'ugem', 'pearl', 'coral'])) cat = 'Gems';
  else if (has(['log', 'plank', 'shaft', 'stave', 'furniture', 'ash', 'arrow'])) cat = 'Wood';
  else if (has(['seed', 'herb', 'grimy', 'veg', 'flax', 'linen', 'compost', 'acorn', 'nest'])) cat = 'Farming';
  else if (has(['rune', 'blank', 'charm', 'pouch', 'incense', 'sign'])) cat = 'Magic';
  else if (has(['potion', 'vial'])) cat = 'Potions';
  else if (has(['bones', 'hide', 'fur', 'feather', 'scale'])) cat = 'Creature drops';
  else cat = 'Materials';
  const fix = TAG_FIX.find(([re]) => re.test(id)); if (fix) { cat = fix[1]; sub = fix[2]; }
  it.tags = [cat, sub];
}

/* ---------- item pictures (run last) ----------
   Every item gets its own picture: a drawing that suits its name where it used to borrow another item's, and marks that tell
   look-alikes apart. Perfect dishes have a gold frame; reforged (+1 to +3) gear, which is what a masterwork strike makes, has a
   platinum frame with a pip for each step; flawless gems and jewellery have a platinum frame and a sparkle. */
{ const FR = c => `<rect x="1.2" y="1.2" width="29.6" height="29.6" rx="4.5" fill="none" stroke="#000" stroke-width="3.2"/><rect x="1.2" y="1.2" width="29.6" height="29.6" rx="4.5" fill="none" stroke="${c}" stroke-width="1.8"/>`;
  const GOLD = '#ffd23f', PLAT = '#e8f1f8';
  const pips = n => Array.from({ length: n }, (_, i) => `<path d="M${26.5 - i * 5} 23.5l2.2 2.5-2.2 2.5-2.2-2.5z" fill="${PLAT}" stroke="#000" stroke-width=".8"/>`).join('');
  const spark = (x, y, c = '#fff') => `<path d="M${x} ${y - 4}l1.2 2.8 2.8 1.2-2.8 1.2-1.2 2.8-1.2-2.8-2.8-1.2 2.8-1.2z" fill="${c}" stroke="#000" stroke-width=".6"/>`;
  const crack = `<path d="M9 7l5 7-3 4 6 8" fill="none" stroke="#000" stroke-width="2.2"/><path d="M9 7l5 7-3 4 6 8" fill="none" stroke="#d8d0c0" stroke-width=".9"/>`;
  const X = {
    stew: c => `<path d="M3 15h26c0 8-5 13-13 13S3 23 3 15z" fill="#8a5a2a" ${K}/><ellipse cx="16" cy="15" rx="13" ry="3.5" fill="#c98a3a" ${K}/><path d="M9 14.5c3-3.5 8-3.5 11 0-3 2.5-8 2.5-11 0z" fill="${c}" ${K}/><path d="M20 14.5l4-2.5v5z" fill="${shade(c, -.15)}" ${K}/><path d="M11 6c-1 2 1 3 0 5M17 4c-1 2 1 3 0 5" fill="none" stroke="#e8e0d0" stroke-width="1.3"/>`,
    pie: c => `<path d="M3 17h26l-3 9H6z" fill="#b9803a" ${K}/><path d="M3 17c2-8 24-8 26 0z" fill="#e0b060" ${K}/><path d="M11 12l2 3M16 11v4M21 12l-2 3" stroke="${c}" stroke-width="2"/><circle cx="16" cy="8" r="2" fill="${c}" ${K}/>`,
    cake: c => `<path d="M5 14h22v12H5z" fill="${c}" ${K}/><path d="M5 14c0-4 22-4 22 0v3c-3 3-4-1-7 1s-5-2-8 0-4 0-7-1z" fill="#fff0c0" ${K}/><path d="M5 21h22" stroke="${shade(c, -.25)}" stroke-width="1.5"/>`,
    bun: c => `<path d="M4 22c0-9 5-13 12-13s12 4 12 13z" fill="${c}" ${K}/><path d="M9 14l2 3M15 12l1 4M21 14l-1 3" stroke="#fff4d8" stroke-width="1.6"/><path d="M4 22h24v3H4z" fill="${shade(c, -.2)}" ${K}/>`,
    charred: () => `<path d="M5 20c2-7 16-9 21-3 2 5-3 9-11 9S3 24 5 20z" fill="#1c1714" ${K}/><path d="M10 18l3 2M17 16l3 3" stroke="#5a4a3a" stroke-width="1.4"/><path d="M12 8c-1 2 1 3 0 5M19 7c-1 2 1 3 0 5" fill="none" stroke="#8a8a8a" stroke-width="1.3"/>`,
    bowl: c => `<path d="M3 13h26c0 9-5 14-13 14S3 22 3 13z" fill="${c}" ${K}/><ellipse cx="16" cy="13" rx="13" ry="3.5" fill="${shade(c, -.3)}" ${K}/>`,
    dish: c => `<path d="M2 15h28l-4 8H6z" fill="${c}" ${K}/><ellipse cx="16" cy="15" rx="14" ry="3.5" fill="${shade(c, -.25)}" ${K}/><path d="M6 15c1-1 2-1 3 0M12 15c1-1 2-1 3 0M18 15c1-1 2-1 3 0M24 15c1-1 2-1 3 0" fill="none" stroke="${shade(c, .2)}"/>`,
    pot: c => `<path d="M11 5h10v4c5 3 7 7 7 11 0 5-4 8-12 8S4 25 4 20c0-4 2-8 7-11z" fill="${c}" ${K}/><path d="M10 5h12" stroke="#000" stroke-width="3" stroke-linecap="round"/><path d="M8 17c5 2 11 2 16 0" fill="none" stroke="${shade(c, .3)}" stroke-width="1.5"/>`,
    tin: c => `<path d="M7 9h18v18H7z" fill="#8a8f96" ${K}/><ellipse cx="16" cy="9" rx="9" ry="3" fill="${c}" ${K}/><path d="M9 16h14v6H9z" fill="#e8e0c8" ${K}/><path d="M20 6l6-3" stroke="#7a4b22" stroke-width="2.5" stroke-linecap="round"/>`,
    block: c => `<path d="M4 12l10-6 14 4v12l-10 6-14-4z" fill="${c}" ${K}/><path d="M4 12l14 4 10-6M18 16v12" fill="none" stroke="${shade(c, -.3)}" stroke-width="1.3"/>`,
    brick: c => `<path d="M3 11h26v12H3z" fill="${c}" ${K}/><path d="M3 17h26M12 11v6M21 11v6M8 17v6M17 17v6M25 17v6" stroke="${shade(c, .35)}" stroke-width="1.3"/>`,
    wall: c => `<path d="M2 8h28v18H2z" fill="${c}" ${K}/><path d="M2 14h28M2 20h28M10 8v6M20 8v6M6 14v6M15 14v6M25 14v6M10 20v6M20 20v6" stroke="${shade(c, .35)}" stroke-width="1.2"/><path d="M2 8h28" stroke="#6a8a4a" stroke-width="3"/>`,
    wheel: c => `<circle cx="16" cy="16" r="12" fill="${c}" ${K}/><circle cx="16" cy="16" r="3.5" fill="#4a4038" ${K}/><path d="M16 4v5M16 23v5M4 16h5M23 16h5" stroke="${shade(c, -.3)}" stroke-width="1.4"/>`,
    nail: c => `<path d="M8 6l5-3 3 5-5 3z" fill="${c}" ${K}/><path d="M11 9l12 19" stroke="#000" stroke-width="4" stroke-linecap="round"/><path d="M11 9l12 19" stroke="${c}" stroke-width="2.2" stroke-linecap="round"/><path d="M17 5l5-2 2 4-4 2z" fill="${c}" ${K}/><path d="M20 8l7 13" stroke="#000" stroke-width="3.4" stroke-linecap="round"/><path d="M20 8l7 13" stroke="${shade(c, .2)}" stroke-width="1.8" stroke-linecap="round"/>`,
    cushion: c => `<path d="M5 9c7-3 15-3 22 0 2 5 2 10 0 15-7 3-15 3-22 0-2-5-2-10 0-15z" fill="${c}" ${K}/><circle cx="16" cy="16.5" r="2" fill="#e8c050" ${K}/><path d="M7 11l7 4M25 11l-7 4M7 22l7-4M25 22l-7-4" stroke="${shade(c, -.3)}" stroke-width="1.2"/>`,
    leaf: c => `<path d="M5 8l20-3 3 18-20 4z" fill="${c}" ${K}/><path d="M9 11l14-2M10 16l14-2M11 21l12-2" stroke="${shade(c, .4)}" stroke-width="1.2"/>`,
    inlay: c => `<circle cx="16" cy="16" r="12" fill="#cfe3ea" fill-opacity=".5" ${K}/><path d="M16 6l2.8 6.5 7 .7-5.3 4.7 1.6 6.9L16 21.2l-6.1 3.6 1.6-6.9L6.2 13.2l7-.7z" fill="${c}" ${K}/>`,
    geode: c => `<path d="M4 18c0-8 6-13 13-13 6 0 11 4 11 11 0 8-6 12-13 12S4 25 4 18z" fill="#6b6259" ${K}/><path d="M9 18c0-5 4-8 8-8 4 0 7 3 7 7 0 5-4 7-8 7s-7-2-7-6z" fill="#2a2030" ${K}/><path d="M12 20l2-5 2 5zM16 21l2-7 2 7zM20 20l1.5-4 1.5 4z" fill="${c}" stroke="#000" stroke-width=".7"/>`,
    hook: c => `<path d="M17 4v13c0 5-8 5-8 0" fill="none" stroke="#000" stroke-width="4.2" stroke-linecap="round"/><path d="M17 4v13c0 5-8 5-8 0" fill="none" stroke="#c8ccd4" stroke-width="2.2" stroke-linecap="round"/><path d="M9 17l-2-4" stroke="#c8ccd4" stroke-width="2" stroke-linecap="round"/>`,
    lureF: c => X.hook(c) + `<path d="M17 6c6 1 10 6 9 13-5-1-9-6-9-13z" fill="${c}" ${K}/><path d="M18 8l7 10" stroke="${shade(c, -.3)}"/>`,
    lureS: c => X.hook(c) + `<path d="M17 7c5 2 7 7 4 13-5-2-7-7-4-13z" fill="${c}" ${K}/><circle cx="18" cy="12" r="1.2" fill="#000"/>`,
    sinker: c => X.hook(c) + `<path d="M22 9l5 9c0 4-10 4-10 0z" fill="${c}" ${K}/>`,
    chunk: c => `<path d="M5 12l9-5 12 3 2 9-8 7-12-3z" fill="${c}" ${K}/><path d="M9 13l5 9M15 11l5 10" stroke="#fff0e0" stroke-width="1.3"/><path d="M5 12l9 2 12-4" fill="none" stroke="${shade(c, -.3)}"/>`,
    pouchbag: c => `<path d="M9 11c-5 4-6 11-3 15 3 3 17 3 20 0 3-4 2-11-3-15z" fill="${c}" ${K}/><path d="M9 11c2-3 12-3 14 0" fill="none" stroke="#000" stroke-width="3.5"/><path d="M9 11c2-3 12-3 14 0" fill="none" stroke="#e8c050" stroke-width="1.6"/><path d="M12 5l4 5 4-5z" fill="${shade(c, -.2)}" ${K}/><path d="M16 15v8M12.5 18l3.5 3 3.5-3" fill="none" stroke="#b47cff" stroke-width="1.8"/>`,
    sherd: c => `<path d="M4 22l5-9 6 3-2 9zM14 12l7-6 6 7-6 5zM15 20l7 0 4 6-9 2z" fill="${c}" ${K}/><path d="M7 20l4-4M18 11l4 3M18 23l5 1" stroke="${shade(c, .4)}" stroke-width="1.2"/><path d="M3 28h26" stroke="#6b5a45" stroke-width="2" stroke-linecap="round"/>`,
    mould: c => `<path d="M3 10h26l-3 16H6z" fill="${c}" ${K}/><path d="M3 10h26" stroke="#000" stroke-width="3" stroke-linecap="round"/><circle cx="11" cy="18" r="3.4" fill="${shade(c, -.4)}" ${K}/><circle cx="21" cy="18" r="3.4" fill="${shade(c, -.4)}" ${K}/><path d="M11 16v4M9.5 18h3M21 16v4M19.5 18h3" stroke="#b47cff" stroke-width="1.2"/>`,
    blueprint: c => `<path d="M5 5h18l4 4v18H5z" fill="#2f5f9a" ${K}/><path d="M23 5v4h4" fill="#7ab0e0" ${K}/><path d="M9 12h10M9 17h14M9 22h8M19 20l4 4" stroke="#cfe3ff" stroke-width="1.3"/><path d="M5 20l5 2-2 5H5z" fill="#1a150f"/>`,
    scroll: c => `<path d="M8 6h16v20H8z" fill="#efe2bd" ${K}/><path d="M6 6h20M6 26h20" stroke="#000" stroke-width="4.5" stroke-linecap="round"/><path d="M6 6h20M6 26h20" stroke="#b9803a" stroke-width="2.6" stroke-linecap="round"/><circle cx="16" cy="16" r="4.5" fill="${c}" ${K}/>`,
    birdbath: c => `<path d="M5 9h22c0 5-5 7-11 7S5 14 5 9z" fill="${c}" ${K}/><ellipse cx="16" cy="9" rx="11" ry="2.5" fill="#6ab0e0" ${K}/><path d="M14 16h4l1 9h-6z" fill="${shade(c, -.15)}" ${K}/><path d="M9 25h14v3H9z" fill="${c}" ${K}/>`,
    statue: c => `<circle cx="16" cy="7" r="3.5" fill="${c}" ${K}/><path d="M10 12h12l-1 11H11z" fill="${c}" ${K}/><path d="M10 13l-4 6M22 13l4-5" stroke="#000" stroke-width="4" stroke-linecap="round"/><path d="M10 13l-4 6M22 13l4-5" stroke="${c}" stroke-width="2.2" stroke-linecap="round"/><path d="M7 23h18v5H7z" fill="${shade(c, -.2)}" ${K}/>`,
    fountain: c => `<path d="M3 20h26c0 5-5 8-13 8S3 25 3 20z" fill="${c}" ${K}/><ellipse cx="16" cy="20" rx="13" ry="3" fill="#6ab0e0" ${K}/><path d="M14.5 20v-9h3v9" fill="${shade(c, -.15)}" ${K}/><path d="M16 10c-5-6-8 0-8 5M16 10c5-6 8 0 8 5M16 10V4" fill="none" stroke="#9fd8ff" stroke-width="1.8" stroke-linecap="round"/>`,
    bracelet: c => `<ellipse cx="16" cy="17" rx="11" ry="7" fill="none" stroke="#000" stroke-width="6.5"/><ellipse cx="16" cy="17" rx="11" ry="7" fill="none" stroke="#e0b52a" stroke-width="4"/><circle cx="16" cy="10" r="3.2" fill="${c}" ${K}/><circle cx="7" cy="13" r="1.5" fill="${c}"/><circle cx="25" cy="13" r="1.5" fill="${c}"/>`,
    holy: c => `<path d="M9 3c0 7 3 10 7 10s7-3 7-10" fill="none" stroke="#000" stroke-width="3.2"/><path d="M9 3c0 7 3 10 7 10s7-3 7-10" fill="none" stroke="#c8ccd4" stroke-width="1.4"/><path d="M13.5 13h5v5h5v5h-5v6h-5v-6h-5v-5h5z" fill="${c}" ${K}/>`,
    mattock: c => haft(8, 28, 21, 9) + `<path d="M10 8c4-5 10-6 14-3l-4 5c-3-2-6-2-10-2z" fill="${c}" ${K}/><path d="M22 6l7 2-1 8-6-3z" fill="${shade(c, -.15)}" ${K}/>`,
    vambrace: c => `<path d="M9 5h14l2 20c-6 3-12 3-18 0z" fill="${c}" ${K}/><path d="M10 10h12M9.5 15h13M9 20h14" stroke="${shade(c, -.3)}" stroke-width="1.4"/><path d="M13 5v22M19 5v22" stroke="${shade(c, .25)}"/>`,
    honeycomb: c => `<path d="M10 4l6 3.5v7L10 18l-6-3.5v-7zM22 4l6 3.5v7L22 18l-6-3.5v-7zM16 14.5l6 3.5v7L16 28.5 10 25v-7z" fill="${c}" ${K}/><path d="M10 8l3 1.8v3.4L10 15l-3-1.8V9.8zM22 8l3 1.8v3.4L22 15l-3-1.8V9.8z" fill="#b9780a"/><path d="M26 22c2 3-2 5-2 2 0-1 1-2 2-2z" fill="#ffd23f" ${K}/>`,
    mushroom: c => `<path d="M12 17h8l1 10c-3 2-7 2-10 0z" fill="#efe2bd" ${K}/><path d="M3 17c0-8 6-12 13-12s13 4 13 12z" fill="${c}" ${K}/><circle cx="11" cy="12" r="2" fill="#fff"/><circle cx="19" cy="10" r="1.6" fill="#fff"/><circle cx="23" cy="14" r="1.3" fill="#fff"/>`,
    truffle: c => `<path d="M6 19c-2-7 4-12 10-12s12 4 11 12c-1 6-6 8-11 8S7 25 6 19z" fill="${c}" ${K}/><circle cx="12" cy="14" r="1.3" fill="${shade(c, .4)}"/><circle cx="19" cy="12" r="1.1" fill="${shade(c, .4)}"/><circle cx="21" cy="19" r="1.4" fill="${shade(c, .4)}"/><circle cx="13" cy="21" r="1.1" fill="${shade(c, .4)}"/>`,
    berries: c => `<path d="M16 4c-3 3-3 6 0 9M16 4c4 1 6 3 6 6" fill="none" stroke="#2d6a1a" stroke-width="1.8"/><circle cx="11" cy="18" r="5.5" fill="${c}" ${K}/><circle cx="21" cy="17" r="5.5" fill="${c}" ${K}/><circle cx="16" cy="23" r="5.5" fill="${shade(c, .12)}" ${K}/><circle cx="9.5" cy="16.5" r="1.2" fill="#fff" fill-opacity=".7"/><circle cx="14.5" cy="21.5" r="1.2" fill="#fff" fill-opacity=".7"/>`,
    banana: c => `<path d="M6 8c1 12 9 18 21 17-2 3-6 4-10 3C9 26 4 18 4 9z" fill="${c}" ${K}/><path d="M5 7l2-3 2 2-2 3z" fill="#5a4a2a" ${K}/><path d="M8 13c2 7 8 11 16 12" fill="none" stroke="${shade(c, -.25)}"/>`,
    peach: c => `<path d="M16 9c-7-3-12 2-12 9 0 6 5 10 12 10s12-4 12-10c0-7-5-12-12-9z" fill="${c}" ${K}/><path d="M16 9c-2 6-2 12 0 18" fill="none" stroke="${shade(c, -.25)}" stroke-width="1.4"/><path d="M16 9c1-4 5-6 9-5-1 4-5 6-9 5z" fill="#4a9a2a" ${K}/>`,
    leek: c => `<path d="M12 28l2-14h4l2 14z" fill="#f0f0d8" ${K}/><path d="M14 14c-5-3-8-7-8-11 5 1 8 5 10 11zM18 14c5-3 8-7 8-11-5 1-8 5-10 11zM16 14V3" fill="${c}" ${K}/>`,
    melon: c => `<circle cx="16" cy="17" r="12" fill="${c}" ${K}/><path d="M16 5c-6 6-6 18 0 24M16 5c6 6 6 18 0 24M8 8c-4 6-4 12 0 18M24 8c4 6 4 12 0 18" fill="none" stroke="${shade(c, -.3)}" stroke-width="1.4"/><path d="M16 5c0-2 2-3 4-3" fill="none" stroke="#5a4a2a" stroke-width="2"/>`,
    pepper: c => `<path d="M12 9c-6 3-7 14 0 19 6-1 11-8 10-17z" fill="${c}" ${K}/><path d="M15 8c0-3 2-5 5-5" fill="none" stroke="#2d6a1a" stroke-width="2.6" stroke-linecap="round"/><path d="M11 9c3-2 8-2 11 2-4 1-8 0-11-2z" fill="#3a8a2a" ${K}/>`,
    starfruit: c => `<path d="M16 3l3.5 8.2 8.8.9-6.6 5.9 2 8.7L16 22.3 8.3 26.7l2-8.7L3.7 12.1l8.8-.9z" fill="${c}" ${K}/><path d="M16 9v10M11.5 14.5L16 19l4.5-4.5" fill="none" stroke="${shade(c, -.3)}" stroke-width="1.2"/>`,
    trophy: c => SHAPE.fish(c) + `<path d="M3 24h26v5H3z" fill="#7a4b22" ${K}/><path d="M10 25.5h12v2H10z" fill="#e8c050"/>`,
    cloak: c => SHAPE.cape(c) + `<path d="M8 4c2 4 14 4 16 0l1 4c-4 4-14 4-18 0z" fill="#efe6d8" ${K}/>`,
    cbow: c => SHAPE.bow(c) + `<path d="M10 4c4 1.5 6 4 7 7M10 28c4-1.5 6-4 7-7" fill="none" stroke="#e8e0c8" stroke-width="2.2" stroke-linecap="round"/>`,
    resinband: `<path d="M20 9l3 3" stroke="#000" stroke-width="5" stroke-linecap="round"/><path d="M20 9l3 3" stroke="#d8a030" stroke-width="3" stroke-linecap="round"/>` };
  // artefacts: 16 kinds, in the colour of their region
  const AK = {
    figurine: c => `<circle cx="16" cy="7" r="4" fill="${c}" ${K}/><path d="M11 12h10l2 12H9z" fill="${c}" ${K}/><path d="M8 24h16v4H8z" fill="${shade(c, -.25)}" ${K}/>`,
    bell: c => `<path d="M16 4c6 0 8 6 8 13l3 5H5l3-5c0-7 2-13 8-13z" fill="${c}" ${K}/><circle cx="16" cy="25" r="2.5" fill="${shade(c, -.3)}" ${K}/>`,
    mask: c => `<path d="M6 6c6-3 14-3 20 0 1 10-3 19-10 22C9 25 5 16 6 6z" fill="${c}" ${K}/><path d="M9 12l5 1-1 3-4-1zM23 12l-5 1 1 3 4-1z" fill="#000"/><path d="M13 22h6" stroke="#000" stroke-width="1.6"/>`,
    scales: c => `<path d="M16 4v22M7 9h18" stroke="#000" stroke-width="3.5" stroke-linecap="round"/><path d="M16 4v22M7 9h18" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/><path d="M3 17h8c0 3-8 3-8 0zM21 17h8c0 3-8 3-8 0z" fill="${c}" ${K}/><path d="M7 9l-4 8M7 9l4 8M25 9l-4 8M25 9l4 8" stroke="${shade(c, -.2)}"/><path d="M10 26h12v3H10z" fill="${c}" ${K}/>`,
    idol: c => `<path d="M10 4h12v8l3 4v8l-3 4H10l-3-4v-8l3-4z" fill="${c}" ${K}/><circle cx="13" cy="9" r="1.5" fill="#000"/><circle cx="19" cy="9" r="1.5" fill="#000"/><path d="M12 20h8M12 24h8" stroke="${shade(c, -.3)}" stroke-width="1.4"/>`,
    horn: c => `<path d="M4 9c10 0 20 4 24 14l-5 3C20 18 13 15 5 15z" fill="${c}" ${K}/><path d="M23 26l5-3 1 3-4 3z" fill="${shade(c, -.3)}" ${K}/><path d="M4 9v6" stroke="#e8c050" stroke-width="3"/>`,
    censer: c => `<path d="M16 3v6M9 9l7-3 7 3" fill="none" stroke="#000" stroke-width="1.6"/><path d="M8 14h16c2 8-3 14-8 14s-10-6-8-14z" fill="${c}" ${K}/><path d="M8 14h16" stroke="#000" stroke-width="3"/><circle cx="13" cy="20" r="1.3" fill="#000"/><circle cx="19" cy="20" r="1.3" fill="#000"/><circle cx="16" cy="24" r="1.3" fill="#000"/>`,
    lantern: c => `<path d="M12 4h8M16 4v4" stroke="#000" stroke-width="2.5" stroke-linecap="round"/><path d="M9 8h14l2 4v12l-2 4H9l-2-4V12z" fill="${c}" ${K}/><path d="M11 12h10v12H11z" fill="#ffe9a0" ${K}/><path d="M16 12v12" stroke="#000"/>`,
    prism: c => `<path d="M16 3l11 20H5z" fill="${c}" fill-opacity=".85" ${K}/><path d="M16 3v20M5 23l11-6 11 6" fill="none" stroke="#fff" stroke-opacity=".7"/><path d="M8 27h16" stroke="#000" stroke-width="3" stroke-linecap="round"/>`,
    crown: c => `<path d="M4 24l2-14 5 6 5-10 5 10 5-6 2 14z" fill="${c}" ${K}/><circle cx="16" cy="19" r="2.5" fill="#e02a4a" ${K}/><path d="M4 24h24v4H4z" fill="${shade(c, -.2)}" ${K}/>`,
    compass: c => `<circle cx="16" cy="16" r="12" fill="${c}" ${K}/><circle cx="16" cy="16" r="8.5" fill="#efe2bd" ${K}/><path d="M16 9l2.5 7-2.5 7-2.5-7z" fill="#c01818" ${K}/><circle cx="16" cy="16" r="1.3" fill="#000"/>`,
    seal: c => `<circle cx="16" cy="13" r="9" fill="${c}" ${K}/><path d="M12 21l-2 8 6-3 6 3-2-8z" fill="${shade(c, -.25)}" ${K}/><path d="M12 13l3 3 5-6" fill="none" stroke="#000" stroke-width="2"/>`,
    tablet: c => `<path d="M7 4h18v24H7z" fill="${c}" ${K}/><path d="M10 9h12M10 13h9M10 17h12M10 21h7" stroke="${shade(c, -.35)}" stroke-width="1.5"/>`,
    chalice: c => `<path d="M7 5h18c0 8-4 12-9 12S7 13 7 5z" fill="${c}" ${K}/><path d="M14.5 17h3v7h-3z" fill="${shade(c, -.2)}" ${K}/><path d="M10 24h12v4H10z" fill="${c}" ${K}/>`,
    mirror: c => `<ellipse cx="16" cy="12" rx="9" ry="10" fill="${c}" ${K}/><ellipse cx="16" cy="12" rx="6" ry="7" fill="#cfe9f4" ${K}/><path d="M13 9l3-2" stroke="#fff" stroke-width="1.5"/><path d="M14.5 22h3v7h-3z" fill="${shade(c, -.2)}" ${K}/>`,
    amulet: c => SHAPE.amulet(c) };
  const REG_COL = ['#c8a45a', '#b08a6a', '#9aa0a8', '#e0b52a', '#c0703a', '#6a9a4a', '#d8d4c0', '#5a9ac8', '#b47cff', '#e0562a', '#9fd8ff', '#f2eeb0'];
  // attunements: a mark for each family, on the gizmo
  const GLY = { keen: `<circle cx="16" cy="16" r="5" fill="none" stroke="#fff" stroke-width="1.6"/><path d="M16 8v5M16 19v5M8 16h5M19 16h5" stroke="#fff" stroke-width="1.6"/>`,
    brutal: `<path d="M10 22l9-12 3 3-9 12zM18 8l3-2 5 5-2 3z" fill="#fff" stroke="#000" stroke-width=".8"/>`, warding: `<path d="M16 8l7 3c0 6-3 10-7 13-4-3-7-7-7-13z" fill="#fff" stroke="#000" stroke-width=".8"/>`,
    bulwark: `<path d="M9 11h14v11H9z" fill="#fff" stroke="#000" stroke-width=".8"/><path d="M9 16.5h14M14 11v5.5M19 16.5v5.5" stroke="#000"/>`, leeching: `<path d="M16 8c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z" fill="#e02a4a" stroke="#000" stroke-width=".8"/>`,
    venomous: `<path d="M16 8c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z" fill="#5fd65a" stroke="#000" stroke-width=".8"/>`, swift: `<path d="M18 7l-8 10h5l-2 8 9-11h-5z" fill="#ffe066" stroke="#000" stroke-width=".8"/>`,
    scholar: `<path d="M8 11c3-1 6-1 8 1 2-2 5-2 8-1v11c-3-1-6-1-8 1-2-2-5-2-8-1z" fill="#fff" stroke="#000" stroke-width=".8"/><path d="M16 12v11" stroke="#000"/>` };
  const base = id => SHAPE[ITEMS[id].shape](ITEMS[id].color);
  const set = (id, art) => { if (ITEMS[id]) ITEMS[id].art = art; };
  const ONE = {       // items that borrowed another item's picture
    burnt_fish: X.charred(), stone_block: X.block('#a09a8e'), marble: X.block('#eceae4'), brick: X.brick('#b0553a'), garden_wall: X.wall('#b0553a'), grindstone: X.wheel('#8a8a86'),
    nails: X.nail('#9097a0'), varnish: X.tin('#c8862a'), upholstery: X.cushion('#8a3a4a'), gold_leaf: X.leaf('#f0cc50'), star_inlay: X.inlay('#d0a0ff'),
    geode: X.geode('#b0203a'), large_geode: X.geode('#9a4ad0'), starlit_geode: X.geode('#e8f6ff'), cut_bait: X.chunk('#c8705a'),
    unfired_pot: X.pot('#b08a6a'), glazed_pot: X.pot('#4a8a9a'), stone_bowl: X.bowl('#a09a8e'), clay_bowl: X.bowl('#b0704a'), pie_dish: X.dish('#c08060'),
    rune_mould_1: X.mould('#b0704a'), rune_mould_2: X.mould('#8a8f96'), rune_mould_3: X.mould('#3f8a5a'), rune_pouch_1: X.pouchbag('#b8a080'), rune_pouch_2: X.pouchbag('#8a6a9a'), rune_pouch_3: X.pouchbag('#5a8a6a'), blueprint_piece: X.blueprint(),
    stonework_0: X.birdbath('#a8a294'), stonework_1: X.statue('#a8a294'), stonework_2: X.fountain('#a8a294'),
    honeycomb: X.honeycomb('#f0c040'), honey_cake: X.cake('#e8b050'), sweet_bun: X.bun('#e8c080') };
  for (const id in ONE) set(id, ONE[id]);
  for (const [id, f] of [['mushroom', X.mushroom], ['truffle', X.truffle], ['berries', X.berries], ['sunberry', X.berries], ['banana', X.banana], ['peach', X.peach], ['leek', X.leek], ['honeymelon', X.melon], ['moonmelon', X.melon], ['emberpepper', X.pepper], ['starfruit', X.starfruit]]) if (ITEMS[id]) set(id, f(ITEMS[id].color));
  for (const id in ITEMS) { const it = ITEMS[id]; let m;
    if (/_stew$/.test(id) && !id.startsWith('perfect_')) set(id, X.stew(it.color));
    else if (/_pie$/.test(id) && !id.startsWith('perfect_')) set(id, X.pie(['#8a6a4a', '#b0204a', '#5b8fc7', '#c0502a', '#3a2a22', '#e8c050'][['mushroom_pie', 'berry_pie', 'fish_pie', 'spiced_pie', 'truffle_pie', 'royal_pie'].indexOf(id)] || it.color));
    else if (id.startsWith('scroll_')) set(id, X.scroll(it.color));
    else if (id.startsWith('trophy_')) set(id, X.trophy(it.color));
    else if (/_mattock$/.test(id)) set(id, X.mattock(it.color));
    else if (/^cbow_/.test(id)) set(id, X.cbow(it.color));
    else if (/_bracelet$/.test(id) && !id.startsWith('ench_')) set(id, X.bracelet(it.color));
    else if (/^holy_symbol_/.test(id)) set(id, X.holy(it.color));
    else if (/_vambraces$/.test(id)) set(id, X.vambrace(it.color));
    else if (/^sealed_.*_arrow$/.test(id)) set(id, base(id) + X.resinband);
    else if (id === 'wolf_cloak') set(id, X.cloak(it.color));
    else if ((m = /^(dmg|art)_dig_(\d+)_(\d+)$/.exec(id))) { const r = +m[2], kind = ARTEFACT_NAMES[(r * 4 + +m[3]) % ARTEFACT_NAMES.length]; set(id, m[1] === 'art' ? AK[kind](REG_COL[r]) : AK[kind](shade('#8a8378', (r - 6) * .03)) + crack); }
    else if ((m = /^arch_mat_(\d+)$/.exec(id))) set(id, X.sherd(REG_COL[+m[1]]));
    else if ((m = /^att_([a-z]+)_\d+$/.exec(id)) && GLY[m[1]]) set(id, base(id) + GLY[m[1]]);
    else if (/^flawed_/.test(id)) set(id, base(id) + crack); }
  // marks that sit on top of whatever the item already shows
  for (const id in ITEMS) { const it = ITEMS[id], cur = () => it.art || base(id); let m;
    if (id.startsWith('ench_')) { const src = ITEMS[id.slice(5)]; set(id, (src && src.art ? src.art : base(id)) + spark(25, 8, '#9fd8ff')); }
    if ((m = /_p([123])$/.exec(id))) { const b0 = ITEMS[id.replace(/_p\d$/, '')]; set(id, (b0 && b0.art ? b0.art : base(id)) + FR(PLAT) + pips(+m[1])); }
    if (id.startsWith('perfect_')) { const b0 = ITEMS[id.slice(8)]; set(id, (b0 && b0.art ? b0.art : base(id)) + FR(GOLD) + spark(25, 8, GOLD)); }
    if (id.startsWith('flawless_') || id.startsWith('fl_')) set(id, cur() + FR(PLAT) + spark(25, 8)); }
  if (ITEMS.lure_kit) set('lure_kit', base('lure_kit') + `<path d="M22 20v5c0 3-5 3-5 0" fill="none" stroke="#c8ccd4" stroke-width="1.8" stroke-linecap="round"/>`);
  if (ITEMS.pet_boss10) set('pet_boss10', base('pet_boss10') + spark(24, 9, '#ff8a7a'));
  if (ITEMS.rabbit_vambraces) set('rabbit_vambraces', X.vambrace(ITEMS.rabbit_vambraces.color));
  if (ITEMS.cape_t6) set('cape_t6', base('cape_t6') + `<path d="M16 9v14M12 14l4 4 4-4" fill="none" stroke="#000" stroke-opacity=".5" stroke-width="1.5"/>`);
  if (ITEMS.star_shard_10) set('star_shard_10', base('star_shard_10') + spark(16, 17, '#fff')); if (ITEMS.star_shard_11) set('star_shard_11', base('star_shard_11') + spark(16, 17, '#ffe066')); }
