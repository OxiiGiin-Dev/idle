// ===== Runestone engine: ticks, xp, items, actions, save, UI =====
{
const TICK = 600;                 // one game tick, ms
const MAXLV = 99;
const OFFLINE_BASE = 12;          // hours of offline progress (Building strongroom adds more)
const KEY = 'runestone-idle-v1';
const XPCAP = 200e6;
const AGI_PER_LV = 0.002;         // Athletics: +0.2% speed to every skill per level above 1

// Classic exponential XP curve: XP[L] = xp needed to reach level L
const XP = [0, 0];
{ let p = 0; for (let L = 2; L <= MAXLV; L++) { const l = L - 1; p += Math.floor(l + 300 * 2 ** (l / 7)); XP[L] = Math.floor(p / 4); } }
const lvl = x => { let L = 1; while (L < MAXLV && x >= XP[L + 1]) L++; return L; };

const ORDER = SKILL_ORDER.filter(k => SKILLS[k]);
// old saves may hold random-stat gear (id = base~affix~set); it becomes the plain base item
const baseId = id => String(id).split('~')[0];
const PRAYER = Object.fromEntries(PRAYERS.map(p => [p.id, p])), GOD = Object.fromEntries(GODS.map(g => [g.id, g]));
// ---- potion buffs ----
const POTS = Object.keys(ITEMS).filter(id => ITEMS[id].fx);
// The potion bag: for each potion, when it's drunk for you. c: in fights (0 never, 1 always, 2 bosses and slayer tasks only);
// s: while skilling (0/1); keep: never drink the last N. The two switches in Options turn all auto-drinking on or off.
const POT_KEEP = [0, 1, 5, 10, 25, 50];
const FOOD_AT = [0, 30, 40, 50, 60, 75];   // food bag: eat at this % of health (0 = automatic)
// gathering depth (Woodcutting, Mining, Fishing): here so the save loader can use it
const DEP = {};   // gathering techniques: none since 0.27 (woodcutting's were removed)
const dep = (s, ac) => DEP[s] && ac && ac[DEP[s].idx] != null ? DEP[s] : null;      // the config, if this action has techniques
const dTechOk = (D, ac, t) => !!D.tech[t] && (!D.tech[t].only || D.tech[t].only(ac));
const potCfg = id => Object.assign({ c: 1, s: 1, keep: 0 }, S.potcfg[id]);
const potKinds = id => { const k = ITEMS[id].fx.kind; return { c: k === 'combat' || k === 'both' || k === 'cure', s: k === 'skill' || k === 'both' }; };
const bigFight = a => !!a && ((a.s === 'dungeoneering' && a.ph === 'boss') || (a.s === 'combat' && (onTask(a.a) || !!MON[a.a].bounty)));
const potFight = (id, a) => { const c = potCfg(id); return !!S.opt.autoPotC && have(id) > c.keep && (c.c === 1 || (c.c === 2 && bigFight(a))); };
const potSkill = id => { const c = potCfg(id); return !!S.opt.autoPotS && have(id) > c.keep && c.s === 1; };
// all temporary and conditional bonuses: potions, active prayers, god boons, gear set bonuses
function buffSources() {
  const out = [];
  for (const i in S.buffs) out.push(ITEMS['potion_' + i].fx.buff || {});
  for (const id of S.pray.on) out.push(PRAYER[id].buff);
  for (const id in S.inc) out.push(ITEMS[id].incense.buff);
  for (const id of S.bar) { const x = ABIL[id]; if (x && x.type === 'passive' && abilOpen(x) && abilStyleOk(x)) out.push(x.passive); }
  for (const t of S.cb.tb || []) out.push(t.b);
  const rb = S.act && S.act.s === 'dungeoneering' && S.act.run && S.act.run.bless; if (rb && DELVE.bless[rb.k]) out.push({ [DELVE.bless[rb.k].stat]: rb.v * DELVE.bless[rb.k].mult });
  const g = GOD[S.pray.god]; if (g) g.boons.forEach((b, i) => { if ((S.pray.adm[g.id] || 0) >= GOD_THRESHOLDS[i]) out.push(b); });
  if (regiLv('balance')) out.push({ dr: regiLv('balance') * ATH.regi.balance.per });
  for (const k in S.pray.adm) if (GOD_BLESS[k] && S.pray.adm[k] >= GOD_BLESS.at) out.push(GOD_BLESS[k][0]);   // lasting blessings
  return out;
}
const buff = k => buffSources().reduce((v, b) => v + (typeof b[k] === 'number' ? b[k] : 0), 0);
// ---- Building perks (built rooms) ----
const ROOM_ACTS = SKILLS.construction.actions.filter(a => a.roomPerk);
// a room's tier = the lowest furnishing tier across its spots (0 if a spot is empty or the room isn't built)
function roomTier(id) {
  if (!S.built[id]) return 0;
  const spots = [...new Set(ROOM_SPOTS.filter(x => x.room === id).map(x => x.spot))];
  return Math.min(...spots.map(j => { let t = 0; ROOM_SPOTS.forEach(x => { if (x.room === id && x.spot === j && S.built[x.id]) t = Math.max(t, x.tier + 1); }); return t; }));
}
// Every furnishing adds an equal share of its room's bonus (3 spots x Basic/Fine/Grand = ninths), so a fully Grand room gives it all.
const roomFurn = id => ROOM_SPOTS.filter(x => x.room === id);
const roomFrac = id => S.built[id] ? roomFurn(id).filter(x => S.built[x.id]).length / roomFurn(id).length : 0;
const furnRoom = a => (ROOM_SPOTS.find(x => x.id === a.id) || {}).room || (a.bunk && a.id !== 'bunkhouse' ? 'bunkhouse' : null);
// a room perk scaled by `sc`, in words
function roomPerkText(perk, sc) {
  const pc = v => { const x = v * sc * 100; return (x >= 10 || Math.abs(x - Math.round(x)) < .05 ? Math.round(x) : x.toFixed(1)) + '%'; }, out = [];
  const per = (o, f) => Object.entries(o).forEach(([s, v]) => out.push(f(SKILLS[s].name, pc(v))));
  if (perk.speed) per(perk.speed, (n, p) => `+${p} ${n} speed`);
  if (perk.xp) per(perk.xp, (n, p) => `+${p} ${n} xp`);
  if (perk.save) per(perk.save, (n, p) => `${p} chance to keep ${n} materials`);
  if (perk.extra) per(perk.extra, (n, p) => `${p} chance of a second ${n} product`);
  if (perk.safe) per(perk.safe, (n, p) => `${p} fewer ${n} failures`);
  if (perk.xpAll) out.push(`+${pc(perk.xpAll)} xp in every skill`);
  if (perk.grow) out.push(`crops grow ${pc(perk.grow)} faster`);
  if (perk.dmg) out.push(`+${pc(perk.dmg)} damage`);
  if (perk.def) out.push(`+${pc(perk.def)} defence`);
  if (perk.fam) out.push(`familiars last ${pc(perk.fam)} longer`);
  if (perk.offline) out.push(`+${(perk.offline * sc).toFixed(sc < 1 ? 1 : 0).replace(/\.0$/, '')} offline hours${sc < 1 ? ' (whole hours count)' : ''}`);
  return out.join(', ');
}
function removeRoom(id) {
  const ac = findA('construction', id); if (!ac || !S.built[id]) return;
  delete S.built[id]; for (const a of SKILLS.construction.actions) if (furnRoom(a) === id) delete S.built[a.id];
  msg(`You tear down the ${ac.group.toLowerCase()}. Its furnishings are gone with it.`, 'warn'); refreshSpeed(); jver++; dirty = true;
}
const collDone = c => c.areas.every(id => S.coll[id]);
let perkCache = {};
const BANK_PERKS = Object.keys(ITEMS).filter(id => ITEMS[id].bankPerk);
const DEVICE_IDS = Object.keys(ITEMS).filter(id => ITEMS[id].dev);
const SHORTCUT_ACTS = SKILLS.agility.actions.filter(a => a.shortcut);
const GM = Object.fromEntries(GRACE_MKT.pool.map(o => [o[0], o]));
// a finished action in skill s uses one charge of each of that skill's devices
function devUse(s) { for (const id of DEVICE_IDS) { if (ITEMS[id].dev.skill !== s || (S.opt.devOff || {})[id] || have(id) <= 0) continue; take(id, 1);
  if (have(id) <= 0) { perkCache = {}; refreshSpeed(); msg(`Your ${ITEMS[id].name.toLowerCase()} runs out of charges.`, 'warn'); } } }
const ACH = Object.fromEntries(ACHIEVEMENTS.map(a => [a.id, a]));
const achPts = () => Object.keys(S.ach).reduce((n, id) => n + (ACH[id] ? ACH[id].pts : 0), 0);
// Expert kits: what you own for a skill, as one perk object (see KIT / KITS in content.js)
const kitWorn = id => Object.values(S.equip).some(e => e.id === id);
const kitHas = id => S.bank[id] > 0 || kitWorn(id);                    // made (in the bank or on you)
const KPARTS = ['tool', 'off', ...XKIT.pieces.map(q => q[0])];
const kitMade = k => { const o = {}; for (const p of KPARTS) if (ITEMS[kitId(k, p)] && kitHas(kitId(k, p))) o[p] = 1; return o; };
const kitOwn = k => { const o = {}; for (const p of KPARTS) if (ITEMS[kitId(k, p)] && kitWorn(kitId(k, p))) o[p] = 1; return o; };   // worn or held: only these give bonuses
const kitN = k => XKIT.pieces.filter(p => kitOwn(k)[p[0]]).length;
function kitParts(k) {     // [label, bonus] for everything that is switched on
  const K2 = KITS[k], o = kitOwn(k), n = kitN(k), out = [];
  if (n) out.push([`${n} outfit piece${n > 1 ? 's' : ''}`, { xp: XKIT.pieceXp * n }]);
  if (n >= 3) out.push(['3-piece set', XKIT.set3]); if (n >= 4) out.push(['4-piece set', XKIT.set4[K2.cat]]); if (n >= 5) out.push(['5-piece set', XKIT.set5]);
  if (o.tool && K2.tool) out.push([K2.tool[0], K2.tool[2]]); if (o.off && K2.off) out.push([K2.off[0], K2.off[2]]);
  if (o.tool && o.off && K2.pair) out.push([K2.pair[0], K2.pair[1]]);
  return out;
}
function kitPerk(k) { const t = {}; for (const [, b] of kitParts(k)) for (const key in b) { if (key === 'grow') t.grow = (t.grow || 0) + b[key]; else (t[key] = t[key] || {})[k] = ((t[key] || {})[k] || 0) + b[key]; } return t; }
function perk(key, sk) {
  const ck = key + '|' + sk; if (ck in perkCache) return perkCache[ck];
  let v = 0; const addP = p => { if (p[key] != null) v += typeof p[key] === 'object' ? (p[key][sk] || 0) : p[key]; };
  for (const a of ROOM_ACTS) { const sc = roomFrac(a.id); if (sc) { addP(JSON.parse(JSON.stringify(a.roomPerk), (k, v) => typeof v === 'number' ? (k === 'offline' ? Math.round(v * sc) : v * sc) : v)); } }
  for (const c of COLLECTIONS) if (collDone(c)) addP(c.perk);
  for (const id in S.pets) addP(ITEMS[id].pet.perk);
  for (const id in S.qdone) if (QUEST[id] && QUEST[id].reward.perk) addP(QUEST[id].reward.perk);
  const pts = achPts(); for (const r of ACH_REWARDS) if (pts >= r[0]) addP(r[1]);
  for (const id in S.rshop) if (RSHOP[id] && RSHOP[id].perk) addP(RSHOP[id].perk(S.rshop[id]));
  for (const k in S.starshop) if (STAR.shop[k] && S.starshop[k]) addP(STAR.shop[k].perk(S.starshop[k]));
  { const n = Object.values(S.trophy).filter(v => v > 0).length; if (n && S.built[TROPHY.wall]) addP({ xp: { fishing: TROPHY.xp * n } }); }
  if (S.built.aquarium) for (const k of S.aqua) { const i = FISH.findIndex(f => f[0] === k); if (i >= 0) addP(AQUA.fx(i)[0]); }
  for (const k in S.cons) if (CONS[k]) addP(CONS[k][1]);
  for (const k in KITS) addP(kitPerk(k));
  for (const id of BANK_PERKS) if (have(id) > 0) addP(ITEMS[id].bankPerk);   // tools that work just by being in your bank
  for (const id of DEVICE_IDS) if (have(id) > 0 && !(S.opt.devOff || {})[id]) addP(ITEMS[id].dev.perk);   // charged Tinkering devices
  for (const a of SHORTCUT_ACTS) if (S.built[a.id]) addP(a.shortcut);   // Athletics shortcuts
  { const now = Date.now(); for (const k in S.gm.on) if (S.gm.on[k] > now && GM[k]) addP(GM[k][2]); }   // grace market buffs
  for (const x of CLOG_RANKS.slice(0, clogRank())) addP(x[2]);
  for (const k in S.chal) { const [r, t] = k.split(':'); const T = CHALLENGES[r] && CHALLENGES[r][+t]; if (T) addP(T.reward.perk); }
  return (perkCache[ck] = v);
}
const offlineCap = () => (OFFLINE_BASE + perk('offline') + ((upCur('hourglass') || {}).hours || 0)) * 3600e3;
// ---- familiars ----
// Familiars: S.fams holds the ones you have out. Slots come with Invocation level (FAM_SLOTS in content.js): 1, then 2, then 3.
const famDefs = () => S.fams.map(x => ITEMS[x.id].fam);
const famEach = () => S.fams.map(x => [ITEMS[x.id].fam, x.emp > 0 ? SCROLL.mult : 1]);   // [familiar, strength]: a burning scroll makes it half as strong again
const bondLv = id => { const h = (S.bond[id] || 0) / BOND.hour; let n = 0; while (n < BOND.max && h >= (n + 1) * (n + 2) / 2) n++; return n; };
const famSlots = () => FAM_SLOTS.filter(lv => lvl(S.skills.summoning) >= lv).length;
const famSpeed = s => famEach().reduce((n, [f, m]) => n + (f.skill === s ? (f.speed || 0) * m : 0), 0);
const regionBonus = s => { const R = !S.trav && MAPR[S.loc]; return (R && R.skills[s]) || 0; };   // while you're in a region that suits the skill
const famFx = k => famEach().reduce((n, [f, m]) => n + (typeof f[k] === 'number' ? f[k] * m : 0), 0);
const famXp = sk => famEach().reduce((n, [f, m]) => n + (f.xpSkill === sk ? (f.xp || 0) * m : 0), 0);
const buffImmune = t => Object.keys(S.buffs).some(i => ((ITEMS['potion_' + i].fx.buff || {}).immune || []).includes(t));
const TOOLS = Object.keys(ITEMS).filter(id => ITEMS[id].tool);
const findA = (s, a) => SKILLS[s] && SKILLS[s].actions.find(x => x.id === a);
const MON = Object.fromEntries(MONSTERS.map(m => [m.id, m]));
const MARKET_SET = new Set(MARKET_IDS);
const SPELL = Object.fromEntries(SPELLS.map(s => [s.id, s]));
const FOODS = Object.keys(ITEMS).filter(id => ITEMS[id].heal).sort((a, b) => ITEMS[b].heal - ITEMS[a].heal);
const STATK = ['acc', 'str', 'def', 'rdef', 'mdef', 'hp', 'crit', 'racc', 'rstr', 'macc', 'mdmg', 'pdr', 'spd', 'dr', 'leech', 'venom', 'xpb'];
const STATN = { rdef: 'Ranged defence', mdef: 'Magic defence', hp: 'Life points', crit: 'Critical chance %', pdr: 'Prayer bonus (slower drain %)', acc: 'Melee accuracy', str: 'Melee strength', def: 'Melee defence', racc: 'Ranged accuracy', rstr: 'Ranged strength', macc: 'Magic accuracy', mdmg: 'Magic damage %', spd: 'Skilling speed %', dr: 'Damage reduction %', leech: 'Leech %', venom: 'Poison chance %', xpb: 'Bonus xp %' };
const CROP = Object.fromEntries(CROPS.map(c => [c.id, c])), PATCH = Object.fromEntries(PATCHES.map(p => [p.id, p]));
const startXp = k => SKILLS[k].start ? XP[SKILLS[k].start] : 0;

/* ============ STATE & SAVE ============ */
const QMAX = 6;
const questDone = id => !!(S && S.qdone[id]);
// a skill can need levels in other skills before it can be trained
const Rq = k => lvl(S.skills[k]);
const skillLock = k => { const sk = SKILLS[k]; if (sk.quest && !questDone(sk.quest)) return `complete the quest ${QUEST[sk.quest].name}`; const miss = Object.entries(sk.needs || {}).filter(([s, l]) => Rq(s) < l); return miss.length ? `reach level ${miss.map(([s, l]) => `${l} ${SKILLS[s].name}`).join(', ')}` : ''; };
const fresh = () => ({ pdep: {}, led: { h: [], d: [] }, mode: '', clue: {}, tips: { seen: {}, cur: null }, gm: { per: 0, bought: {}, on: {} }, mach: {}, v: 15, ep: SAVE_EPOCH, autoOff: {}, rp: {}, qv: null, mig22: 1, tgt: {}, xk: { th: {}, x: {}, fd: {}, f: {} }, arch: { p: {}, last: [] }, sets: {}, bar: ['cleave', 'heavy_blow', 'brace'], cd: {}, inc: {}, heat: { v: 100, re: 0, at: 35 }, mine: { stam: 41, rest: 0 }, belt: { woodcutting: 'bronze_axe', mining: 'bronze_pick', farming: 'bronze_trowel', fishing: 'pine_rod', hunter: 'pine_trap', divination: 'glass_lens', archaeology: 'bronze_mattock' }, pray: { on: [], bar: [], quick: [], fl: {}, pp: 10, god: null, adm: {}, d: {} }, bonfire: null, coll: {}, att: {}, sea: { crews: [], offers: [], offAt: 0, isl: [], found: [], dest: 'voyage0', auto: 1, order: 'haul', fit: {}, runs: {}, legends: {}, dmg: {}, crumbs: 0 }, kit: 2, built: {}, fams: [], trap: { style: 'cage', bait: 'none', bait2: 'none', t: {} }, buffs: {}, delve: {}, starter: true, bty: null, farm: { p: {}, bin: { n: 0, r: 0, k: 'compost' }, auto: true, useC: true }, cb: { hp: 10, style: 'accurate', spell: 'wind', regen: 0, stun: 0, tb: [] }, kills: {}, skills: Object.fromEntries(ORDER.map(k => [k, startXp(k)])), bankX: 0, comp: {}, slay: { tokens: 0, streak: 0, tasks: 0, perks: {}, blocks: [], drops: {}, prefs: [], mk: {}, hard: 0, auto: 1, sup: 0 }, potcfg: {}, bp: { done: {}, have: [], res: null }, exped: null, wind: { n: 0, laps: 0, t: 0 }, cour: { job: null, rep: 0, done: {} }, regi: { cur: 'speed', laps: { speed: 0, endurance: 0, balance: 0 } }, agm: {}, agElite: {}, race: { day: 0, place: 0, time: 0, medals: [0, 0, 0] }, furn: [], furnAuto: 1, hunt: { trail: 0 }, fence: { day: 0, used: 0 }, bond: {}, mk: { pos: {}, lim: {}, orders: [], watch: [], pl: 0, tax: 0, last: 0 }, star: { loc: '', i: 0, left: 0, until: 0, next: Date.now() + 600000 }, starshop: {}, tackle: { lure: '' }, mounted: {}, trophy: {}, aqua: [null, null, null], kiln: [], kilnAuto: 1, stoke: 0, div: { mode: 'both' }, cons: {}, chart: null, wc: { tech: {}, grove: { id: '', n: 0 }, anc: null, sel: '' }, foodcfg: {}, foodOpt: { at: 0, order: 'big' }, vat: [], vatAuto: 1, dv: { pace: 'steady', deep: {} }, dbox: { items: {}, streak: 0, auto: 'loot' }, guide: { i: 0, on: 1 }, tkit: {}, wk: {}, btabs: [], btab: 0, loc: 'farms', trav: null, seen: { farms: 1 }, chal: {}, prestN: 0, prestBest: 0, renown: 0, renownAll: 0, rshop: {}, streak: 1, up: {}, box: {}, boxSell: {}, pets: {}, clog: {}, ach: {}, st: {}, quests: {}, qdone: {}, queue: [], qHold: 0, hire: [], bank: { coins: 25 }, equip: {}, act: null, view: 'woodcutting', tab: 'skills', opt: { autoBank: false, autoPotC: true, autoPotS: false, autoFam: true, autoInc: true, pickMode: 1 }, t: Date.now() });
function merge(o) {
  const s = fresh();
  if (!o || typeof o !== 'object') return s;
  for (const k in s.skills) s.skills[k] = Math.max(startXp(k), +(o.skills && o.skills[k]) || 0);
  const mig = id => ITEM_MIGRATE[baseId(id)] || baseId(id);
  if (o.bank && typeof o.bank === 'object') { s.bank = {}; for (const k in o.bank) if (ITEMS[mig(k)] && +o.bank[k] > 0) s.bank[mig(k)] = (s.bank[mig(k)] || 0) + Math.floor(o.bank[k]); }
  // the old 28-slot pack is gone: its contents move into the bank
  if (Array.isArray(o.inv)) for (const x of o.inv) if (x && ITEMS[mig(x.id)]) s.bank[mig(x.id)] = (s.bank[mig(x.id)] || 0) + Math.max(1, Math.floor(x.q) || 1);
  s.bankX = Math.max(0, Math.floor(+o.bankX || 0));
  s.prestN = Math.max(0, Math.floor(+o.prestN || 0)); s.renownAll = Math.max(0, Math.floor(+o.renownAll || 0)); s.prestBest = Math.max(0, Math.floor(+o.prestBest || 0)) || (s.prestN ? PRESTIGE.total : 0);
  s.renown = Math.max(0, Math.floor(+o.renown || 0));
  if (o.rshop && typeof o.rshop === 'object') for (const k in o.rshop) if (RSHOP[k] && +o.rshop[k] > 0) s.rshop[k] = Math.min(RSHOP[k].max, Math.floor(o.rshop[k]));
  s.streak = Math.min(STREAK.max + 1, Math.max(1, +o.streak || 1));
  if (o.comp && typeof o.comp === 'object') for (const k in o.comp) if (+o.comp[k] > 0 && COMPONENTS.some(c => c[0] === k)) s.comp[k] = Math.floor(o.comp[k]);
  for (const [k] of COMPONENTS) if (s.bank[k]) { s.comp[k] = (s.comp[k] || 0) + s.bank[k]; delete s.bank[k]; }   // components moved out of the bank
  if (o.up && typeof o.up === 'object') for (const sk in UPGRADES) for (const u of UPGRADES[sk]) { const t = Math.floor(+o.up[u.id] || 0); if (t > 0) s.up[u.id] = Math.min(u.tiers.length, t); }
  if (o.qdone && typeof o.qdone === 'object') for (const x in o.qdone) if (QUEST[x]) s.qdone[x] = 1;
  if (o.quests && typeof o.quests === 'object') for (const x in o.quests) if (QUEST[x] && !s.qdone[x] && o.quests[x]) s.quests[x] = { s: Math.min(QUEST[x].steps.length - 1, Math.max(0, o.quests[x].s | 0)), b: +o.quests[x].b || 0 };
  if (Array.isArray(o.queue)) s.queue = o.queue.filter(q => q && findA(q.s, q.a)).slice(0, QMAX).map(q => ({ s: q.s, a: q.a, n: q.n > 0 ? Math.floor(q.n) : 0 }));
  s.qHold = o.qHold ? 1 : 0;
  if (Array.isArray(o.hire)) for (const w of o.hire) if (w && SKILLS[w.s] && wSkill(w.s) && !s.wk[w.s]) s.wk[w.s] = newWorker();  // old-style hires become that skill's worker, free
  for (const k of ['pets', 'clog', 'ach', 'st']) if (o[k] && typeof o[k] === 'object') for (const x in o[k]) if (+o[k][x] > 0) s[k][x] = +o[k][x];
  for (const x in s.pets) if (!ITEMS[x] || !ITEMS[x].pet) delete s.pets[x];
  for (const x in s.ach) if (!ACHIEVEMENTS.some(a => a.id === x)) delete s.ach[x];
  if (o.pdep && typeof o.pdep === 'object') for (const k in o.pdep) if (SKILLS[k] && o.pdep[k] === 'bank') s.pdep[k] = 'bank';
  if (o.boxSell && typeof o.boxSell === 'object') for (const k in o.boxSell) if (GATHER[k] && o.boxSell[k]) s.boxSell[k] = 1;
  if (o.box && typeof o.box === 'object') for (const sk in o.box) if ((GATHER[sk] || sk === 'smithing') && o.box[sk]) { s.box[sk] = {}; for (const k in o.box[sk]) if (ITEMS[mig(k)] && o.box[sk][k] > 0) s.box[sk][mig(k)] = Math.floor(o.box[sk][k]); }
  if (!o.starter) for (const id in STARTER_KIT) s.bank[id] = (s.bank[id] || 0) + STARTER_KIT[id];
  // (a build on 2026-12-12 briefly stored the toolbelt's fishing gear in o.kit, clobbering this version number)
  if (typeof o.kit === 'object' && o.kit && !('th' in o.kit)) { if (!(s.bank.glass_lens || s.bank.bronze_mattock || Object.values(s.belt).some(t => t === 'glass_lens' || t === 'bronze_mattock'))) for (const id in STARTER_KIT_2) s.bank[id] = (s.bank[id] || 0) + STARTER_KIT_2[id]; }
  else if (typeof o.kit !== 'object' && (o.kit || 0) < 2) for (const id in STARTER_KIT_2) s.bank[id] = (s.bank[id] || 0) + STARTER_KIT_2[id];
  if (o.pray && typeof o.pray === 'object') {
    s.pray.on = (o.pray.on || []).filter(id => PRAYER[id]); s.pray.quick = (o.pray.quick || []).filter(id => PRAYER[id]).slice(0, 4); s.pray.bar = (o.pray.bar || []).filter(id => PRAYER[id]).slice(0, PRAYER_BAR); s.pray.pp = Math.max(0, +o.pray.pp || 0); s.pray.god = GOD[o.pray.god] ? o.pray.god : null;
    for (const g in o.pray.adm || {}) if (GOD[g]) s.pray.adm[g] = Math.max(0, +o.pray.adm[g] || 0);
  }
  if (o.belt && typeof o.belt === 'object') { s.belt = {}; for (const k in o.belt) { const id = mig(o.belt[k]); if (ITEMS[id] && ITEMS[id].tool && ITEMS[id].tool.skill === k) s.belt[k] = id; } }
  else { // first load with a toolbelt: move the best tool of each kind from the bank onto the belt
    s.belt = {};
    const L = k => lvl(s.skills[k]);
    for (const id of TOOLS.filter(id => s.bank[id]).sort((a, b) => ITEMS[b].tool.bonus - ITEMS[a].tool.bonus)) {
      const t = ITEMS[id].tool; if (s.belt[t.skill] || t.lv > L(t.skill)) continue;
      s.belt[t.skill] = id; if (--s.bank[id] <= 0) delete s.bank[id];
    }
  }
  if (o.sea && o.sea.ship) s.sea.ship = o.sea.ship;
  if (Array.isArray(o.bar)) s.bar = o.bar.filter(id => ABILITIES.some(x => x.id === id)).slice(0, ABILITY_BAR);
  s.cb.tb = []; s.cb.stun = 0;
  s.rp = {}; if (o.rp && typeof o.rp === 'object') for (const k in o.rp) if (ITEMS[k] && ITEMS[k].shape === 'rune' && o.rp[k] > 0) s.rp[k] = Math.floor(o.rp[k]);
  s.qv = o.qv && ITEMS[o.qv.id] && ITEMS[o.qv.id].slot === 'ammo' && ITEMS[o.qv.id].stats.rstr != null && o.qv.q > 0 ? { id: o.qv.id, q: Math.floor(o.qv.q) } : null;
  s.mig22 = o.mig22 ? 1 : 0; s.ep = SAVE_EPOCH;
  s.tgt = {}; if (o.tgt && typeof o.tgt === 'object') for (const k in o.tgt) { const T = o.tgt[k]; if (SKILLS[k] && T && (T.t === 'lv' || T.t === 'xp') && +T.v > 0) s.tgt[k] = { t: T.t, v: T.t === 'lv' ? Math.min(MAXLV, Math.floor(T.v)) : Math.min(XPCAP, Math.floor(T.v)) }; }
  s.sets = {}; if (o.sets && typeof o.sets === 'object') for (const k of ['melee', 'ranged', 'magic', 'skilling']) { const T = o.sets[k]; if (!T || typeof T.eq !== 'object') continue;
    const eq = {}; for (const sl in T.eq) if (GEAR.includes(sl) && sl && ITEMS[T.eq[sl]] && ITEMS[T.eq[sl]].slot) eq[sl] = T.eq[sl];
    s.sets[k] = { eq, qv: ITEMS[T.qv] ? T.qv : null, spell: typeof T.spell === 'string' ? T.spell : null, bar: Array.isArray(T.bar) ? T.bar.filter(id => ABILITIES.some(x => x.id === id)).slice(0, ABILITY_BAR) : null }; }
  // expert-kit threads live in s.xk (0.23 to 0.25.2 kept them in o.kit, which is the starter-kit version number: see above)
  s.xk = { th: {}, x: {}, fd: {}, f: {} }; s.kit = 2;
  s.arch = { p: {}, last: [] }; if (o.arch && typeof o.arch === 'object') { for (const k in o.arch.p || {}) if (AREAS.some(a => a.id === k) && o.arch.p[k] > 0) s.arch.p[k] = +o.arch.p[k]; if (Array.isArray(o.arch.last)) s.arch.last = o.arch.last.filter(k => AREAS.some(a => a.id === k)).slice(-ARCH.recent); }
  const ok = o.xk && typeof o.xk === 'object' ? o.xk : o.kit && typeof o.kit === 'object' && 'th' in o.kit ? o.kit : null;
  if (ok) for (const k in KITS) { const cap = kitCap(k); let spent = 0;
    if (ok.own && ok.own[k]) for (const p in ok.own[k]) { const id = kitId(k, p); if (ITEMS[id] && !s.bank[id]) { s.bank[id] = 1; spent += XKIT[p] ? XKIT[p].th : XKIT.pieces.find(q => q[0] === p)[4]; } }   // 0.23 kits were flags: make them items
    const th = Math.floor(Math.max(0, +((ok.th || {})[k]) || 0)), fd = ok.fd ? Math.floor(+ok.fd[k] || 0) : th + spent;
    s.xk.fd[k] = Math.max(0, Math.min(cap, Math.max(fd, spent))); s.xk.th[k] = Math.max(0, Math.min(th, cap - spent, s.xk.fd[k]));
    if (ok.x && ok.x[k] > 0) s.xk.x[k] = +ok.x[k]; if (ok.f && ok.f[k] > 0) s.xk.f[k] = Math.floor(ok.f[k]); }
  s.autoOff = {}; if (o.autoOff && typeof o.autoOff === 'object') for (const k in o.autoOff) if (o.autoOff[k] && ABILITIES.some(x => x.id === k)) s.autoOff[k] = 1;
  if (o.inc && typeof o.inc === 'object') for (const k in o.inc) if (ITEMS[k] && ITEMS[k].incense && o.inc[k] > 0) s.inc[k] = o.inc[k] | 0;
  if (o.heat && typeof o.heat === 'object') s.heat = { v: Math.max(0, Math.min(100, +o.heat.v || 0)), re: Math.max(0, o.heat.re | 0), at: SMITH.reheatAt.includes(+o.heat.at) ? +o.heat.at : 35 };
  if (o.mine && typeof o.mine === 'object') s.mine = { stam: Math.max(0, +o.mine.stam || 0), rest: Math.max(0, o.mine.rest | 0) };
  if (o.altar && o.altar.left > 0) s.altar = { left: o.altar.left | 0, full: o.altar.full | 0 || o.altar.left | 0 };
  if (o.bonfire && o.bonfire.left > 0) s.bonfire = { t: o.bonfire.t | 0, left: o.bonfire.left | 0, full: o.bonfire.full | 0 || o.bonfire.left | 0 };
  if (o.coll && typeof o.coll === 'object') for (const k in o.coll) if (o.coll[k]) s.coll[k] = 1;
  if (o.att && typeof o.att === 'object') for (const k in o.att) if (ITEMS[mig(k)] && Array.isArray(o.att[k]) && !s.att[mig(k)]) s.att[mig(k)] = o.att[k].filter(a => ITEMS[a] && ITEMS[a].attune).slice(0, ATTUNE_SLOTS(ITEMS[k]));
  if (o.built && typeof o.built === 'object') for (const k in o.built) if (o.built[k]) s.built[k] = 1;
  if (o.sea && typeof o.sea === 'object') {
    s.sea.crews = (Array.isArray(o.sea.crews) ? o.sea.crews : o.sea.crew && typeof o.sea.crew === 'object' ? [o.sea.crew] : []).filter(x => x && x.pay).slice(0, 6);
    for (const c of s.sea.crews) if (c.ship && !SEA.ships[c.ship]) delete c.ship;
    if (SEA.orders[o.sea.order]) s.sea.order = o.sea.order;
    if (o.sea.dmg && typeof o.sea.dmg === 'object') for (const sh in SEA.ships) if (o.sea.dmg[sh]) s.sea.dmg[sh] = 1;
    s.sea.crumbs = Math.max(0, Math.min(8, o.sea.crumbs | 0));
    if (o.sea.fit && typeof o.sea.fit === 'object') for (const sh in SEA.ships) if (o.sea.fit[sh] && typeof o.sea.fit[sh] === 'object') { s.sea.fit[sh] = {}; for (const k in SEA.fit) { const t = Math.min(SEA.fitMax, Math.max(0, o.sea.fit[sh][k] | 0)); if (t) s.sea.fit[sh][k] = t; } }
    if (o.sea.runs && typeof o.sea.runs === 'object') for (const sh in SEA.ships) { const r = o.sea.runs[sh]; if (r && typeof r === 'object') s.sea.runs[sh] = { dest: findA('sailing', r.dest) && findA('sailing', r.dest).tier != null ? r.dest : 'voyage0', on: r.on ? 1 : 0, at: +r.at || 0, trips: Math.max(0, r.trips | 0), last: r.last && typeof r.last === 'object' ? Object.fromEntries(Object.entries(r.last).filter(([id, q]) => ITEMS[id] && +q > 0)) : null }; }
    if (o.sea.legends && typeof o.sea.legends === 'object') for (const l of SEA_LEGENDS) if (o.sea.legends[l.id] > 0) s.sea.legends[l.id] = o.sea.legends[l.id] | 0;
    if (findA('sailing', o.sea.dest)) s.sea.dest = o.sea.dest; s.sea.auto = o.sea.auto === 0 ? 0 : 1;
    s.sea.offers = Array.isArray(o.sea.offers) ? o.sea.offers.slice(0, 3) : [];
    s.sea.offAt = +o.sea.offAt || 0;
    s.sea.isl = Array.isArray(o.sea.isl) ? o.sea.isl.filter(x => x && ISLAND_KINDS[x.k]).slice(0, SEA.maxIslands) : [];
    for (const x of s.sea.isl) x.lv = Math.min(SEA.outpost.names.length - 1, Math.max(0, x.lv | 0));
    s.sea.found = Array.isArray(o.sea.found) ? o.sea.found.filter(x => x && ISLAND_KINDS[x.k]).slice(0, SEA.keepFound) : [];
  }
  for (const x of [...(Array.isArray(o.fams) ? o.fams : []), o.fam]) if (x && ITEMS[x.id] && ITEMS[x.id].fam && x.left > 0 && s.fams.length < 3 && !s.fams.some(y => y.id === x.id)) s.fams.push({ id: x.id, left: x.left | 0, full: Math.max(x.left | 0, x.full | 0), fg: 0, pt: 0, ht: 0, st: 0 });
  if (o.bty && o.bty.left > 0 && (o.bty.boss != null ? !!BOSSES[o.bty.boss] : !!MON[o.bty.m])) s.bty = { m: o.bty.boss != null ? null : o.bty.m, left: o.bty.left | 0, n: Math.max(o.bty.left | 0, o.bty.n | 0), master: SLAYER_MASTERS.some(M => M.id === o.bty.master) ? o.bty.master : 'wren', hard: o.bty.hard && o.bty.boss == null ? 1 : 0, ...(o.bty.boss != null ? { boss: o.bty.boss | 0 } : {}) };
  if (o.slay && typeof o.slay === 'object') {
    s.slay.tokens = Math.max(0, +o.slay.tokens || 0); s.slay.streak = Math.max(0, o.slay.streak | 0); s.slay.tasks = Math.max(0, o.slay.tasks | 0);
    for (const k in o.slay.perks || {}) if (SLAYER_SHOP.some(x => x.id === k)) s.slay.perks[k] = 1;
    s.slay.blocks = (o.slay.blocks || []).filter(id => MON[id]).slice(0, 3);
    s.slay.prefs = [...new Set((Array.isArray(o.slay.prefs) ? o.slay.prefs : []).filter(id => MON[id] && !s.slay.blocks.includes(id)))].slice(0, SLAY.prefer.max);
    for (const m in o.slay.mk || {}) if (MON[m] && o.slay.mk[m] > 0) s.slay.mk[m] = Math.floor(+o.slay.mk[m]);
    s.slay.hard = o.slay.hard ? 1 : 0; s.slay.auto = o.slay.auto === 0 ? 0 : 1; s.slay.sup = Math.max(0, o.slay.sup | 0);
    for (const m in o.slay.drops || {}) if (MON[m]) { s.slay.drops[m] = {}; for (const i in o.slay.drops[m]) if (ITEMS[i]) s.slay.drops[m][i] = +o.slay.drops[m][i] || 0; }
  }
  if (o.act && ORDER.includes(o.act.s) && findA(o.act.s, o.act.a)) s.act = { s: o.act.s, a: o.act.a, p: +o.act.p || 0 };
  if (s.act && s.act.s === 'sailing' && /^voyage/.test(s.act.a)) Object.assign(s.act, { halt: o.act.halt ? 1 : 0, ph: ['out', 'sea', 'home'].includes(o.act.ph) ? o.act.ph : null, ship: o.act.ship || null, hull: +o.act.hull || 0, hold: o.act.hold && typeof o.act.hold === 'object' ? o.act.hold : {}, hauls: +o.act.hauls || 0, legs: +o.act.legs || 0, order: SEA.orders[o.act.order] ? o.act.order : 'haul', dry: Math.max(0, o.act.dry | 0), flop: o.act.flop ? 1 : 0, crip: o.act.crip ? 1 : 0 });
  if (s.act && s.act.s === 'dungeoneering') Object.assign(s.act, { run: o.act.run && Array.isArray(o.act.run.rooms) ? { rooms: o.act.run.rooms.filter(x => DELVE.weights[x]), r: Math.max(0, o.act.run.r | 0), deep: o.act.run.deep ? 1 : 0, bless: o.act.run.bless && DELVE.bless[o.act.run.bless.k] ? { k: o.act.run.bless.k, v: Math.max(0, Math.min(.5, +o.act.run.bless.v || 0)) } : null } : null, foes: Array.isArray(o.act.foes) ? o.act.foes.map(f => Object.assign(f, { cd: f.cd || {} })) : null, tgt: 0, ph: ['boss', 'room'].includes(o.act.ph) ? o.act.ph : null, lit: o.act.lit ? 1 : 0, mh: +o.act.mh || 0, pt: +o.act.pt || 1, mt: +o.act.mt || 1 });
  if (o.act && o.act.s === 'combat' && MON[o.act.a]) s.act = { s: 'combat', a: o.act.a, pt: +o.act.pt || 1, r: 0, tgt: 0, foes: Array.isArray(o.act.foes) ? o.act.foes.filter(f => f && MON[f.id]).map(f => Object.assign(f, { cd: f.cd || {} })) : null };
  if (o.cb && typeof o.cb === 'object') Object.assign(s.cb, o.cb);
  if (!RSTANCES[s.cb.rstyle]) s.cb.rstyle = 'accurate'; if (!(s.cb.coat && ITEMS[s.cb.coat] && ITEMS[s.cb.coat].coat)) s.cb.coat = '';
  s.cb.hp = Math.max(1, Math.min(lvl(s.skills.vitality), +s.cb.hp || 10)); s.cb.fury = Math.max(0, Math.min(100, +s.cb.fury || 0)); s.cb.charge = Math.max(0, Math.min(5, +s.cb.charge || 0));
  if (o.kills && typeof o.kills === 'object') s.kills = o.kills;
  if (o.buffs && typeof o.buffs === 'object') for (const k in o.buffs) if (ITEMS['potion_' + k] && o.buffs[k] > 0) s.buffs[k] = o.buffs[k] | 0;
  if (o.delve && typeof o.delve === 'object') for (const k in o.delve) if (BOSSES[k]) s.delve[k] = Math.max(0, o.delve[k] | 0);
  if (o.dv && typeof o.dv === 'object') { if (DELVE.pace[o.dv.pace]) s.dv.pace = o.dv.pace; if (o.dv.deep && typeof o.dv.deep === 'object') for (const k in o.dv.deep) if (BOSSES[k] && o.dv.deep[k]) s.dv.deep[k] = 1; }
  if (o.dbox && typeof o.dbox === 'object') { s.dbox.auto = o.dbox.auto === 'press' ? 'press' : 'loot'; s.dbox.streak = Math.max(0, o.dbox.streak | 0); if (o.dbox.items) for (const k in o.dbox.items) if (ITEMS[k] && +o.dbox.items[k] > 0) s.dbox.items[k] = Math.floor(o.dbox.items[k]); }
  if (o.trap && typeof o.trap === 'object') {
    if (TRAPS.styles[o.trap.style]) s.trap.style = o.trap.style; if (TRAPS.baits[o.trap.bait]) s.trap.bait = o.trap.bait;
    for (const k in o.trap.t || {}) { const x = o.trap.t[k]; if (+k >= 0 && +k < TRAPS.slots.length && x && SKILLS.hunter.actions.some(a => a.id === x.b && !a.guild))
      s.trap.t[k] = { b: x.b, at: +x.at || Date.now(), r: +x.r || Date.now(), d: +x.d || 0, st: ['set', 'caught', 'empty', 'gone'].includes(x.st) ? x.st : 'set', style: TRAPS.styles[x.style] ? x.style : 'cage', bait: TRAPS.baits[x.bait] ? x.bait : 'none', n: Math.max(0, +x.n || 0) }; }
  }
  if (o.farm && typeof o.farm === 'object') {
    for (const pid in o.farm.p || {}) { const x = o.farm.p[pid]; if (x && CROP_MIGRATE[x.c]) x.c = CROP_MIGRATE[x.c]; if (PATCH[pid] && x && CROP[x.c] && CROP[x.c].type === PATCH[pid].type) s.farm.p[pid] = { c: x.c, t: +x.t || Date.now(), r: +x.r || Date.now(), cp: x.cp === true ? 'compost' : COMPOST[x.cp] ? x.cp : false, st: ['grow', 'ready', 'dead'].includes(x.st) ? x.st : 'grow', ...(x.d ? { d: +x.d } : {}), ...(x.why === 'rot' || x.why === 'dis' ? { why: x.why } : {}) };
      const q = s.farm.p[pid]; if (q && q.st === 'ready' && !q.d) q.d = Math.max(Date.now(), q.r) + FARM.ripe(CROP[q.c].grow) * 60000 * (q.cp ? COMPOST[q.cp].keep : 1); }
    if (o.farm.bin) s.farm.bin = { n: Math.max(0, Math.min(FARM.binCap, o.farm.bin.n | 0)), r: +o.farm.bin.r || 0, k: COMPOST[o.farm.bin.k] ? o.farm.bin.k : 'compost' };
    if ('useC' in o.farm) s.farm.useC = !!o.farm.useC;
  }
  if ((SKILLS[o.view] && ORDER.includes(o.view)) || ['combat', 'market', 'journal', 'workers', 'prestige', 'map', 'ledger'].includes(o.view)) s.view = o.view;
  if (MAPR[o.loc]) s.loc = o.loc;
  if (o.wk && typeof o.wk === 'object') for (const sk in o.wk) if (SKILLS[sk] && wSkill(sk) && o.wk[sk]) { const w = o.wk[sk], acs = wActs(sk);
    const en = {}; if (w.en && typeof w.en === 'object') { for (const k in w.en) if (acs.some(x => x.id === k)) en[k] = 1; } else if (acs.some(x => x.id === w.a)) en[w.a] = 1;
    s.wk[sk] = { en, a: acs.some(x => x.id === w.a) ? w.a : '', on: w.on ? 1 : 0, p: Math.max(0, +w.p || 0), made: Math.max(0, +w.made || 0), sp: Math.min(WORKER.speedMax, Math.max(0, w.sp | 0)), ha: Math.min(WORKER.haulMax, Math.max(0, w.ha | 0)),
      re: Math.min(wTiers(sk).length - 1, Math.max(0, w.re | 0)), since: +w.since || 0, dep: w.dep === 'bank' ? 'bank' : '', tool: ITEMS[w.tool] && ITEMS[w.tool].tool && ITEMS[w.tool].tool.skill === sk ? w.tool : '', kit: {} };
    if (s.wk[sk].on && !Object.keys(en).length) s.wk[sk].on = 0;
    if (w.kit && typeof w.kit === 'object') for (const k in w.kit) if (ITEMS[k]) s.wk[sk].kit[k] = 1; }
  if (Array.isArray(o.btabs)) s.btabs = o.btabs.slice(0, 12).filter(T => T && Array.isArray(T.ids)).map(T => ({ n: String(T.n || 'Tab').slice(0, 16), ids: [...new Set(T.ids.map(mig).filter(id => ITEMS[id]))] }));
  s.btab = Math.min(s.btabs.length, Math.max(0, o.btab | 0));
  for (const src of [o.tkit, typeof o.kit === 'object' ? o.kit : null]) if (src && typeof src === 'object') for (const k in src) if (ITEMS[k]) s.tkit[k] = 1;
  s.guide = o.guide && typeof o.guide === 'object' ? { i: Math.max(0, o.guide.i | 0), on: o.guide.on ? 1 : 0, sawChal: o.guide.sawChal ? 1 : 0, sawCbOpt: o.guide.sawCbOpt ? 1 : 0, sawLog: o.guide.sawLog ? 1 : 0 } : { i: 0, on: 0 };   // older saves: guide off unless restarted
  if (o.chal && typeof o.chal === 'object') for (const k in o.chal) { const [r, t] = k.split(':'); if (CHALLENGES[r] && CHALLENGES[r][+t]) s.chal[k] = 1; }
  if (o.seen && typeof o.seen === 'object') for (const k in o.seen) if (MAPR[k]) s.seen[k] = 1;
  if (o.trav && MAPR[o.trav.to] && o.trav.left > 0) s.trav = { to: o.trav.to, from: MAPR[o.trav.from] ? o.trav.from : s.loc, left: o.trav.left | 0, total: Math.max(1, o.trav.total | 0), then: o.trav.then && typeof o.trav.then === 'object' ? o.trav.then : null };
  if (ITEMS[o.alch]) s.alch = o.alch;
  if (['skills', 'bank', 'gear', 'options'].includes(o.tab)) s.tab = o.tab;
  if (o.opt && typeof o.opt === 'object') Object.assign(s.opt, o.opt);
  s.opt.ui = Math.min(1.4, Math.max(.8, +s.opt.ui || 1));
  if (Array.isArray(o.vat)) s.vat = o.vat.slice(0, VATS.slots.length).map(v => v && SKILLS.herblore.actions.some(a => a.id === v.a && a.group === 'Potions') && v.n > 0 ? { a: v.a, n: Math.min(VATS.cap, v.n | 0), at: +v.at || Date.now(), r: +v.r || Date.now() } : null);
  s.vatAuto = o.vatAuto === 0 ? 0 : 1;
  { const fam = k => ATTUNE.some(a => a[0] === k), okId = x => typeof x === 'string' && fam(x.split(':')[0]) && +x.split(':')[1] >= 1 && +x.split(':')[1] <= 3;
    if (o.led && typeof o.led === 'object') { s.led.h = (Array.isArray(o.led.h) ? o.led.h : []).filter(x => Array.isArray(x) && x.length === 4).slice(-720); s.led.d = (Array.isArray(o.led.d) ? o.led.d : []).filter(x => Array.isArray(x) && x[1] && typeof x[1] === 'object').slice(-120); }
    s.mode = MODES[o.mode] ? o.mode : ''; if (o.opt && o.opt.pickMode) s.opt.pickMode = 1; else delete s.opt.pickMode;
    if (o.clue && typeof o.clue === 'object') for (const t in o.clue) { const c = o.clue[t]; if (CLUE.tiers[t] && c && Array.isArray(c.steps) && c.steps.length) s.clue[t] = { steps: c.steps.slice(0, 10), i: Math.max(0, c.i | 0), n: Math.max(0, c.n | 0) }; }
    if (o.tips && typeof o.tips === 'object') { for (const k in o.tips.seen || {}) s.tips.seen[k] = 1; if (TIPS.some(t => t.id === o.tips.cur)) s.tips.cur = o.tips.cur; }
    if (o.gm && typeof o.gm === 'object') { s.gm.per = o.gm.per | 0; for (const k in o.gm.bought || {}) if (GM[k]) s.gm.bought[k] = 1; for (const k in o.gm.on || {}) if (GM[k] && +o.gm.on[k] > Date.now()) s.gm.on[k] = +o.gm.on[k]; }
    if (o.mach && typeof o.mach === 'object') for (const [id] of MACHINES) { const m = o.mach[id]; if (!m || typeof m !== 'object') continue; const cl = (v, n) => Math.max(0, Math.min(n, v | 0));
      s.mach[id] = { a: typeof m.a === 'string' ? m.a : null, mk: cl(m.mk, 2), battery: cl(m.battery, 4), hopper: cl(m.hopper, 4), gearing: cl(m.gearing, 4), pow: Math.max(0, +m.pow || 0), t: +m.t || Date.now(), acc: +m.acc || 0,
        store: Object.fromEntries(Object.entries(m.store || {}).filter(([k, q]) => ITEMS[k] && q > 0).map(([k, q]) => [k, Math.floor(q)])) }; }
    if (o.bp && typeof o.bp === 'object') { for (const k in o.bp.done || {}) if (fam(k)) s.bp.done[k] = Math.max(1, Math.min(3, o.bp.done[k] | 0));
      if (Array.isArray(o.bp.have)) s.bp.have = o.bp.have.filter(okId).slice(0, 30);
      if (o.bp.res && okId(o.bp.res.id)) s.bp.res = { id: o.bp.res.id, at: +o.bp.res.at || Date.now(), r: +o.bp.res.r || Date.now() }; }
    else {     // a save from before blueprints: keep every family (and rank) it already owns or has fitted
      const own = [...Object.keys(o.bank || {}), ...Object.values(o.att || {}).flat(), ...Object.values(o.box || {}).flatMap(b => Object.keys(b || {}))];
      for (const id of own) { const m = /^att_([a-z]+)_(\d+)$/.exec(id); if (m && fam(m[1])) s.bp.done[m[1]] = Math.max(s.bp.done[m[1]] || 0, BP.mk(+m[2])); } } }
  if (o.exped && MAPR[o.exped.to] && ATH.exped.runs[o.exped.k]) s.exped = { to: o.exped.to, k: o.exped.k, at: +o.exped.at || Date.now(), r: +o.exped.r || Date.now() };
  if (o.wind) s.wind = { n: Math.max(0, Math.min(9, o.wind.n | 0)), laps: Math.max(0, o.wind.laps | 0), t: Math.max(0, o.wind.t | 0) };
  if (o.cour) { s.cour.rep = Math.max(0, +o.cour.rep || 0); if (o.cour.job && MAPR[o.cour.job.from] && MAPR[o.cour.job.to]) s.cour.job = { from: o.cour.job.from, to: o.cour.job.to, at: +o.cour.job.at || Date.now(), r: +o.cour.job.r || Date.now(), pay: Math.max(0, o.cour.job.pay | 0) }; if (o.cour.done && typeof o.cour.done === 'object') for (const k in o.cour.done) s.cour.done[k] = 1; }
  if (o.regi) { if (ATH.regi[o.regi.cur] && o.regi.cur !== 'laps' && o.regi.cur !== 'max') s.regi.cur = o.regi.cur; for (const k in s.regi.laps) s.regi.laps[k] = Math.max(0, +((o.regi.laps || {})[k]) || 0); }
  for (const k in o.agm || {}) if (findA('agility', k)) s.agm[k] = Math.max(0, o.agm[k] | 0);
  for (const k in o.agElite || {}) if (findA('agility', k) && o.agElite[k]) s.agElite[k] = 1;
  if (o.race) s.race = { day: o.race.day | 0, place: o.race.place | 0, time: +o.race.time || 0, medals: [0, 1, 2].map(i => Math.max(0, ((o.race.medals || [])[i]) | 0)) };
  if (Array.isArray(o.furn)) s.furn = o.furn.slice(0, FURNACE.slots.length).map(v => v && findA('smithing', v.a) && v.n > 0 ? { a: v.a, n: v.n | 0, at: +v.at || Date.now(), r: +v.r || Date.now() } : null);
  s.furnAuto = o.furnAuto === 0 ? 0 : 1;
  if (o.hunt) s.hunt.trail = Math.max(0, o.hunt.trail | 0);
  if (o.fence) s.fence = { day: o.fence.day | 0, used: Math.max(0, +o.fence.used || 0) };
  for (const k in o.bond || {}) if (ITEMS[k] && ITEMS[k].fam) s.bond[k] = Math.max(0, +o.bond[k] || 0);
  if (o.trap && TRAPS.baits[o.trap.bait2]) s.trap.bait2 = o.trap.bait2;
  if (o.mk && typeof o.mk === 'object') { const M = s.mk;
    for (const k in o.mk.pos || {}) { const P = o.mk.pos[k]; if (ITEMS[k] && P && P.q > 0) M.pos[k] = { q: P.q | 0, cost: +P.cost || 0 }; }
    for (const k in o.mk.lim || {}) { const L = o.mk.lim[k]; if (ITEMS[k] && Array.isArray(L)) M.lim[k] = [+L[0] || 0, L[1] | 0]; }
    if (Array.isArray(o.mk.orders)) M.orders = o.mk.orders.filter(x => x && ITEMS[x.id] && MARKET_SET.has(x.id) && (x.side === 'buy' || x.side === 'sell') && x.q > 0 && x.px > 0).slice(0, MARKET.slots).map(x => ({ side: x.side, id: x.id, q: x.q | 0, px: x.px | 0, at: +x.at || 0, ...(x.side === 'buy' ? { hold: +x.hold || 0 } : {}), ...(x.fp > 0 ? { fp: x.fp | 0 } : {}) }));
    if (Array.isArray(o.mk.watch)) M.watch = o.mk.watch.filter(id => MARKET_SET.has(id)).slice(0, 40);
    M.pl = +o.mk.pl || 0; M.tax = +o.mk.tax || 0; M.last = o.mk.last | 0; }
  if (o.star && typeof o.star === 'object') s.star = { loc: MAPR[o.star.loc] ? o.star.loc : '', i: Math.max(0, Math.min(11, o.star.i | 0)), left: Math.max(0, o.star.left | 0), until: +o.star.until || 0, next: +o.star.next || 0 };
  for (const k in o.starshop || {}) if (STAR.shop[k]) s.starshop[k] = Math.max(0, Math.min(STAR.shop[k].max, o.starshop[k] | 0));
  for (const k in o.mounted || {}) if (ITEMS['trophy_' + k]) s.mounted[k] = 1;
  for (const k in o.trophy || {}) if (ITEMS['trophy_' + k]) s.trophy[k] = Math.max(0, o.trophy[k] | 0);
  if (Array.isArray(o.aqua)) s.aqua = [0, 1, 2].map(i => FISH.some(f => f[0] === o.aqua[i]) ? o.aqua[i] : null);
  if (Array.isArray(o.kiln)) s.kiln = o.kiln.slice(0, KILN.slots.length).map(v => v && findA('firemaking', v.a) && v.n > 0 ? { a: v.a, n: v.n | 0, at: +v.at || Date.now(), r: +v.r || Date.now() } : null);
  s.kilnAuto = o.kilnAuto === 0 ? 0 : 1; s.stoke = Math.max(0, o.stoke | 0);
  if (o.div && DIVMODE[o.div.mode]) s.div.mode = o.div.mode;
  for (const k in o.cons || {}) if (CONS[k]) s.cons[k] = 1;
  if (o.chart && CONS[o.chart.i] && !s.cons[o.chart.i]) s.chart = { i: o.chart.i | 0, at: +o.chart.at || Date.now(), r: +o.chart.r || Date.now() };
  if (o.cb && RSTANCES[o.cb.rstyle]) s.cb.rstyle = o.cb.rstyle;
  if (o.cb && o.cb.coat && ITEMS[o.cb.coat] && ITEMS[o.cb.coat].coat) s.cb.coat = o.cb.coat; else s.cb.coat = '';
  for (const sk in DEP) { const D = DEP[sk], x = o[D.key]; if (!x || typeof x !== 'object') continue; const y = s[D.key];
    for (const k in x.tech || {}) { const ac = findA(sk, k); if (ac && dep(sk, ac) && dTechOk(D, ac, x.tech[k])) y.tech[k] = x.tech[k]; }
    if (x.grove && findA(sk, x.grove.id)) y.grove = { id: x.grove.id, n: Math.max(0, x.grove.n | 0) };
    if (x.anc && findA(sk, x.anc.id)) y.anc = { id: x.anc.id, t: Math.max(1, x.anc.t | 0) };
    if (findA(sk, x.sel)) y.sel = x.sel; }
  if (o.foodcfg && typeof o.foodcfg === 'object') for (const id of FOODS) { const c = o.foodcfg[id]; if (c && typeof c === 'object') s.foodcfg[id] = { c: [0, 1, 2].includes(c.c) ? c.c : 1, keep: POT_KEEP.includes(c.keep) ? c.keep : 0 }; }
  if (o.foodOpt && typeof o.foodOpt === 'object') s.foodOpt = { at: FOOD_AT.includes(o.foodOpt.at) ? o.foodOpt.at : 0, order: o.foodOpt.order === 'small' ? 'small' : 'big' };
  if (o.potcfg && typeof o.potcfg === 'object') for (const id of POTS) { const c = o.potcfg[id]; if (c && typeof c === 'object') s.potcfg[id] = { c: [0, 1, 2].includes(c.c) ? c.c : 1, s: c.s === 0 ? 0 : 1, keep: POT_KEEP.includes(c.keep) ? c.keep : 0 }; }
  if (o.equip && typeof o.equip === 'object') for (const sl in o.equip) {
    const v0 = typeof o.equip[sl] === 'string' ? { id: o.equip[sl], q: 1 } : o.equip[sl], v = v0 && { id: mig(v0.id), q: v0.q };
    if (v && ITEMS[v.id] && (ITEMS[v.id].slot === sl || (sl === 'shield' && ITEMS[v.id].slot === 'weapon' && (WCLASS[ITEMS[v.id].wclass] || {}).off))) s.equip[sl] = { id: v.id, q: Math.max(1, v.q | 0) };
  }
  // older saves: anything already owned counts as found
  const own = [s.bank, ...Object.values(s.box || {})]; for (const o2 of own) for (const x in o2) if (CLOG_IDS.has(x) && !s.clog[x]) s.clog[x] = o2[x];
  for (const sl in s.equip) if (CLOG_IDS.has(s.equip[sl].id) && !s.clog[s.equip[sl].id]) s.clog[s.equip[sl].id] = 1;
  for (const id in s.coll || {}) if (CLOG_IDS.has('art_' + id) && !s.clog['art_' + id]) s.clog['art_' + id] = 1;   // 0.28: artefacts given to the collectors are logged
  // 0.27: lures and the tackle box are gone (paid out); trophy fish live in the collection log, not the bank; the trap line is gone
  { let gold = 0; for (const k in GONE_ITEMS) { const q = Math.floor(+((o.bank || {})[k]) || 0); if (q > 0) gold += q * GONE_ITEMS[k]; } if (gold) s.bank.coins = (s.bank.coins || 0) + gold;
    for (const f of FISH) { const id = 'trophy_' + f[0]; let q = 0; for (const o2 of own) if (o2[id]) { q += o2[id]; delete o2[id]; }
      if (q) { gold += q * ITEMS[id].value; s.bank.coins = (s.bank.coins || 0) + q * ITEMS[id].value; }
      const n = Math.max(s.trophy[f[0]] || 0, (s.mounted || {})[f[0]] ? 1 : 0, q ? 1 : 0); if (n) { s.trophy[f[0]] = n; s.clog[id] = Math.max(s.clog[id] || 0, n); } }
    if (gold && o.v) s.gone27 = gold;
    for (const k in s.trap.t || {}) { const x = s.trap.t[k], ac = x && SKILLS.hunter.actions.find(a => a.id === x.b); if (ac && x.st === 'caught' && x.n > 0) { const id = Object.keys(ac.out)[0]; s.bank[id] = (s.bank[id] || 0) + x.n; } }
    s.trap.t = {}; }
  s.t = +o.t || Date.now();
  // 0.22: batch binding moved from pouches to moulds; quivers only work when worn. Give the mould, and put the quiver on.
  if (!s.mig22) { s.mig22 = 1;
    POUCH.tiers.forEach((T, j) => { if (s.bank[T[0]] > 0 && !s.bank[MOULD.tiers[j][0]]) s.bank[MOULD.tiers[j][0]] = 1; });
    const am = s.equip.ammo, best = [...QUIVERS].reverse().find(q => s.bank[q[0]] > 0);
    if (best && am && ITEMS[am.id] && ITEMS[am.id].stats && ITEMS[am.id].stats.rstr != null) { const cap = ITEMS[best[0]].cap, n = Math.min(cap, am.q);
      if (--s.bank[best[0]] <= 0) delete s.bank[best[0]]; s.equip.ammo = { id: best[0], q: 1 }; s.qv = { id: am.id, q: n }; if (am.q > n) s.bank[am.id] = (s.bank[am.id] || 0) + am.q - n; } }
  return s;
}
// The desktop (Steam) build also keeps a save file, which Steam Cloud syncs; the newer of the two wins.
const DESK = typeof window !== 'undefined' && window.desktop ? window.desktop : null;
// Save epochs: 1.0 starts everyone fresh. A beta save (epoch 0) is set aside, never loaded, once the game is 1.x.
const SAVE_EPOCH = window.RS_EPOCH != null ? window.RS_EPOCH : /^0\./.test(GAME_VERSION) ? 0 : 1;
let wiped = null;
function load() {
  let best = null;
  for (const get of [() => localStorage.getItem(KEY), () => DESK && DESK.loadSave()]) { try { const r = get(); if (r) { const o = JSON.parse(r); if (o && (!best || (+o.t || 0) > (+best.t || 0))) best = o; } } catch (e) {} }
  if (best && (+best.ep || 0) < SAVE_EPOCH) { wiped = best; try { localStorage.setItem(KEY + '-beta-archive', JSON.stringify(best)); } catch (e) {} return null; }
  return best ? merge(best) : null;
}
let S = load(); const isNew = !S; if (!S) S = fresh();
// content.js checks (challenges, some achievements) read the live state through these
Object.defineProperty(window, 'S', { get: () => S, configurable: true }); window.lvl = lvl; window.total = () => total();
function save() { S.t = Date.now(); const j = JSON.stringify(S); try { localStorage.setItem(KEY, j); } catch (e) {} if (DESK) try { DESK.writeSave(j); } catch (e) {} }

/* ============ INVENTORY & BANK ============ */
// owned = bank + every storage box
const COMP_SET = new Set(COMPONENTS.map(c => c[0]));
const have = id => { let n = (S.bank[id] || 0) + (S.comp[id] || 0) + (S.rp[id] || 0); for (const sk in S.box) n += S.box[sk][id] || 0; return n; };
const bankSlots = () => BANK.base + BANK.step * S.bankX + perk('slots');
const usedSlots = () => Object.keys(S.bank).filter(id => id !== 'coins').length;
const bankFull = () => usedSlots() >= bankSlots();
// is there room for q more of this item? Returns '' or the reason there isn't.
function noRoom(id, q = 1) {
  const cur = S.bank[id] || 0;
  if (!cur && id !== 'coins' && bankFull()) return `Your bank is full (${bankSlots()} slots). Sell or destroy something, or buy more slots.`;
  if (cur + q > stackCap(id)) return `You can't hold any more ${ITEMS[id].name.toLowerCase()}: the stack limit is ${fmt(stackCap(id))}.`;
  return '';
}
let lostLog = {}; const lostAt = {};
// put items in the bank; anything that doesn't fit is lost. Returns how many were kept.
let routeBox = null; // set while a gathering skill hands out its items
const pBox = s => S.pdep[s] === 'bank' ? null : s;   // your own haul goes to the skill's box unless you chose the bank
function giveRaw(id, q) {
  if (!(q > 0)) return 0;
  if (ITEMS[id] && (ITEMS[id].dev || ITEMS[id].bankPerk) && S && !have(id)) { perkCache = {}; if (S.act) refreshSpeed(); }   // a new device or bank tool starts working at once
  if (COMP_SET.has(id)) { S.comp[id] = (S.comp[id] || 0) + q; return q; }
  if (routeBox && id !== 'coins' && boxAllows(routeBox, id)) { const f = boxFree(routeBox), n = Math.min(q, f); if (n > 0) { const b = S.box[routeBox] || (S.box[routeBox] = {}); b[id] = (b[id] || 0) + n; q -= n; if (!q) return n; }
    if (boxCap(routeBox) && S.boxSell[routeBox] && ITEMS[id].value) { S.bank.coins = (S.bank.coins || 0) + ITEMS[id].value * q; return n + q; } }
  const cur = S.bank[id] || 0;
  const n = !cur && id !== 'coins' && bankFull() ? 0 : Math.min(q, stackCap(id) - cur);
  if (n > 0) S.bank[id] = cur + n;
  if (n < q) {
    lostLog[id] = (lostLog[id] || 0) + q - n;
    const now = Date.now();
    if (!quiet && !(now - (lostAt[id] || 0) < 30000)) { lostAt[id] = now; msg(`${noRoom(id, q - n) || 'No room.'} ${fmt(q - n)} × ${ITEMS[id].name} ${q - n > 1 ? 'were' : 'was'} lost.`, 'fail'); }
  }
  return Math.max(0, n);
}
// put items in the bank (or a storage box) and note rare finds in the collection log
function give(id, q) {
  if (ITEMS[id] && ITEMS[id].pet) { gainPet(id); return 1; }
  const n = giveRaw(id, q);
  if (n > 0 && CLOG_IDS.has(id)) { if (!S.clog[id]) { msg(`New collection log entry: ${ITEMS[id].name}!`, 'rare'); jver++; } S.clog[id] = (S.clog[id] || 0) + n; }
  return n;
}
let jver = 0, mver = 0;
function gainPet(id) {
  if (S.pets[id]) return;
  S.pets[id] = 1; S.clog[id] = 1; jver++; refreshSpeed(); dirty = true;
  const p = ITEMS[id].pet;
  msg(`You have a funny feeling like you're being followed... ${p.name} the pet has joined you! (${p.desc})`, 'lvl');
}
// blueprint fragments turn up while skilling (about one every half hour of work) and on rare kills
function bpRoll(ch) { if (Math.random() < ch * (1 + perk('rare'))) { giveRaw('blueprint_piece', 1); msg('You find a blueprint fragment!', 'rare'); jver++; } }
// star bonus limits: stardust upgrades raise the ceiling and the floor
const starMax = () => Math.round((STREAK.max + (S.starshop.peak || 0) * STAR.shop.peak.peak) * 100) / 100;
const starMin = () => Math.round((1 + (S.starshop.floor || 0) * STAR.shop.floor.floor) * 100) / 100;
const starNow = () => Math.min(starMax(), Math.max(starMin(), S.streak || 1));
function petRoll(sk, ticks) {
  if (sk !== 'combat') bpRoll(ticks / BP.piece);
  const id = 'pet_' + sk; if (!ITEMS[id] || S.pets[id]) return;
  if (Math.random() < ticks * PET.skillRate * (1 + perk('rare'))) gainPet(id);
}
// returning your own things (unequipping etc.) always fits
const bankAdd = (id, q) => { S.bank[id] = (S.bank[id] || 0) + q; };
function bankRemove(id, q) { if (!(S.bank[id] > 0)) { delete S.bank[id]; return 0; } const t = Math.min(q, S.bank[id]); S.bank[id] -= t; if (S.bank[id] <= 0) delete S.bank[id]; return t; }
function take(id, q) {
  if (S.comp[id]) { const t = Math.min(q, S.comp[id]); S.comp[id] -= t; q -= t; if (!S.comp[id]) delete S.comp[id]; }
  q -= bankRemove(id, q);
  for (const sk in S.box) { if (q <= 0) break; const b = S.box[sk], t = Math.min(q, b[id] || 0); if (t) { b[id] -= t; q -= t; if (!b[id]) delete b[id]; } }
  if (q > 0 && S.rp[id]) { const t = Math.min(q, S.rp[id]); S.rp[id] -= t; if (!S.rp[id]) delete S.rp[id]; }
}
function buySlots() {
  const c = BANK.cost(S.bankX);
  if (have('coins') < c) return msg(`You need ${fmt(c)} gold for ${BANK.step} more bank slots.`, 'warn');
  take('coins', c); S.bankX++; msg(`You buy ${BANK.step} more bank slots for ${fmt(c)} gold. Your bank now holds ${bankSlots()} items.`, 'sys');
}
/* ---------- skill upgrades ---------- */
const UPG = Object.fromEntries(Object.values(UPGRADES).flat().map(u => [u.id, u]));
const upTier = id => S.up[id] || 0;
const upCur = id => upTier(id) ? UPG[id].tiers[upTier(id) - 1] : null;
const boxCap = sk => { if (sk === 'smithing') return FURNACE_STORE[upTier('furnace')]; const t = upCur('box_' + sk); return t ? t.cap : 0; };
const furnaceOk = id => /_ore$|^coal$|_bar$|^charcoal$/.test(id);
const boxAllows = (sk, id) => sk !== 'smithing' || furnaceOk(id);
const charcoalHave = () => have('charcoal');   // furnace storage and bank both count
const boxUsed = sk => Object.values(S.box[sk] || {}).reduce((n, q) => n + q, 0);
const boxFree = sk => Math.max(0, boxCap(sk) - boxUsed(sk));
const furnaceDrain = () => { const t = upCur('furnace'); return t ? t.drain : 1; };
const furnaceReheat = () => { const t = upCur('furnace'); return t ? t.reheat : SMITH.reheat; };
function upSkillOf(id) { for (const sk in UPGRADES) if (UPGRADES[sk].some(u => u.id === id)) return sk; }
function buyUpgrade(id) {
  const u = UPG[id], t = upTier(id), nx = u.tiers[t], sk = upSkillOf(id);
  if (!nx) return msg(`Your ${u.name.toLowerCase()} is fully upgraded.`, 'warn');
  if (lvl(S.skills[sk]) < nx.lv) return msg(`You need ${SKILLS[sk].name} level ${nx.lv} for the ${nx.name.toLowerCase()}.`, 'warn');
  const miss = Object.entries(nx.mats).filter(([m, q]) => have(m) < q);
  if (miss.length) return msg(`You need ${miss.map(([m, q]) => `${fmt(q - have(m))} more ${ITEMS[m].name.toLowerCase()}`).join(' and ')}.`, 'warn');
  for (const [m, q] of Object.entries(nx.mats)) take(m, q);
  S.up[id] = t + 1; refreshSpeed(); dirty = true;
  msg(t ? `You upgrade to the ${nx.name.toLowerCase()}!` : `You build the ${nx.name.toLowerCase()}!`, 'lvl');
}
function furnaceDeposit() {
  let n = 0; const order = Object.keys(S.bank).filter(furnaceOk).sort((a, b) => (b === 'charcoal' ? 1 : 0) - (a === 'charcoal' ? 1 : 0));
  for (const id of order) { const q = Math.min(S.bank[id] || 0, boxFree('smithing')); if (q <= 0) continue; bankRemove(id, q); const b = S.box.smithing || (S.box.smithing = {}); b[id] = (b[id] || 0) + q; n += q; }
  msg(n ? `You store ${fmt(n)} ores, bars and charcoal in the furnace.` : boxFree('smithing') ? 'You have no ores, bars or charcoal in your bank.' : 'Your furnace storage is full. Upgrade the furnace for more room.', n ? 'sys' : 'warn');
}
/* ---------- expert kits ---------- */
const spoolSvg = c => `<path d="M9 5h14v4H9zM9 23h14v4H9z" fill="#b9803a" ${K}/><path d="M11 9h10v14H11z" fill="${c}" ${K}/><path d="M11 12l10 2M11 15l10 2M11 18l10 2" stroke="${shade(c, -.3)}" stroke-width="1.2"/><path d="M21 20c5 1 6 4 3 7" fill="none" stroke="${c}" stroke-width="1.6" stroke-linecap="round"/>`;
const threadChance = k => Math.min(1, XKIT.base + XKIT.step * (S.xk.f[k] || 0));
const kitThread = k => `${KITS[k].who}'s thread`;
const PERKW = { speed: 'faster', xp: 'xp', extra: 'chance of double output', save: 'chance to keep materials', safe: 'fewer failures', grow: 'faster growing' };
const kitFx = b => Object.entries(b).map(([key, v]) => `+${Math.round(v * 100)}% ${PERKW[key]}`).join(', ');
function kitCost(k, p) {      // { lv, th, gold, mats }
  const K2 = KITS[k], P = XKIT.pieces.find(q => q[0] === p);
  if (P) return { lv: P[3], th: P[4], gold: P[5], mats: { linen: P[6] } };
  return { lv: XKIT[p].lv, th: XKIT[p].th, gold: XKIT[p].gold, mats: K2[p][3] };
}
const kitLeft = k => { let need = 0; const o = kitMade(k); for (const p of ['tool', 'off', ...XKIT.pieces.map(q => q[0])]) if (ITEMS[kitId(k, p)] && !o[p]) need += kitCost(k, p).th; return need; };   // threads still to spend
function kitWhy(k, p) {
  const c = kitCost(k, p), th = S.xk.th[k] || 0;
  if (p === 'off' && !kitMade(k).tool) return `Make the ${KITS[k].tool[0].toLowerCase()} first.`;
  if (Lv(k) < c.lv) return `Needs ${SKILLS[k].name} level ${c.lv}.`;
  if (th < c.th) return `Needs ${fmt(c.th)} threads (you have ${fmt(th)}).`;
  if (have('coins') < c.gold) return `Needs ${fmt(c.gold)} gold (you have ${fmt(have('coins'))}).`;
  for (const id in c.mats) if (have(id) < c.mats[id]) return `Needs ${fmt(c.mats[id])} ${ITEMS[id].name.toLowerCase()} (you have ${fmt(have(id))}).`;
  if (usedSlots() >= bankSlots()) return 'Your bank is full: it needs a free slot.';
  return '';
}
function kitMake(k, p) {
  const id = KITS[k] && kitId(k, p); if (!id || !ITEMS[id] || kitHas(id)) return;
  const why = kitWhy(k, p); if (why) return msg(why, 'warn');
  const c = kitCost(k, p); S.xk.th[k] -= c.th; take('coins', c.gold); for (const m in c.mats) take(m, c.mats[m]);
  bankAdd(id, 1); refreshSpeed(); sfx('level');
  msg(`You make the ${ITEMS[id].name.toLowerCase()}. It is in your bank: ${ITEMS[id].slot === 'weapon' || ITEMS[id].slot === 'shield' ? 'hold' : 'wear'} it to use it.`, 'rare');
}
function kitWear(k) {
  let n = 0; for (const p of KPARTS) { const id = kitId(k, p); if (ITEMS[id] && S.bank[id] > 0 && !kitWorn(id)) { equipItem(id); if (kitWorn(id)) n++; } }
  if (!n) return msg(Object.keys(kitMade(k)).length ? `You are already wearing all of your ${KITS[k].who.toLowerCase()}'s kit.` : `You have not made any of the ${KITS[k].who.toLowerCase()}'s kit yet.`, 'warn');
  const w = kitN(k), o = kitOwn(k), parts = kitParts(k).filter(([l]) => /set$/.test(l) || (KITS[k].pair && l === KITS[k].pair[0])).map(([l, b]) => `${l} (${kitFx(b)})`);
  msg(`You put on your ${KITS[k].who.toLowerCase()}'s kit: ${w} outfit piece${w === 1 ? '' : 's'}${o.tool ? ', tool' : ''}${o.off ? ', off-hand' : ''}.${parts.length ? ' Active: ' + parts.join(', ') + '.' : ''}`, 'gain');
}
// thread pouch (Gear tab): what a slot says when you hover or tap it
function threadInfo(k) {
  const cap = kitCap(k), fd = S.xk.fd[k] || 0, th = S.xk.th[k] || 0, need = kitLeft(k);
  return `<div><b>${esc(kitThread(k))}</b><span class="dim">${esc(SKILLS[k].name)}</span></div><div>Found ${fmt(fd)} of ${fmt(cap)}. ${fd >= cap ? 'You have found them all.' : `${fmt(cap - fd)} left to find.`}</div>
    <div>${fmt(th)} in the pouch. ${need ? `The rest of the kit needs ${fmt(need)}.` : 'The kit is complete.'}</div><div class="dim">Only found while training ${esc(SKILLS[k].name)}, about ${XKIT.perHour} an hour.${fd < cap ? ` Next roll: ${Math.round(threadChance(k) * 100)}% (${S.xk.f[k] || 0} misses in a row; each miss adds ${Math.round(XKIT.step * 100)}%).` : ''}</div>`;
}
const threadPouchHtml = () => `<div class="ph" style="margin-top:10px"><h3>Thread pouch</h3></div>
  <div class="grid comp thr">${Object.keys(KITS).map(k => `<span class="slot ${S.xk.fd[k] ? '' : 'missing'} ${(S.xk.fd[k] || 0) >= kitCap(k) ? 'full' : ''}" data-thr="${k}" tabindex="0" aria-label="${esc(kitThread(k))}: ${fmt(S.xk.th[k] || 0)} held, found ${fmt(S.xk.fd[k] || 0)} of ${fmt(kitCap(k))}">${svg(spoolSvg(KITS[k].c))}<span class="q">${shortN(S.xk.th[k] || 0)}</span></span>`).join('')}</div>
  <p class="empty">Threads for expert kits live here, one kind for each skill. Hover or tap one to see how many are left to find.</p>`;
function kitHtml(k) {
  const K2 = KITS[k], o = kitOwn(k), made = kitMade(k), th = S.xk.th[k] || 0, fd = S.xk.fd[k] || 0, cap = kitCap(k), n = kitN(k), idle = Object.keys(made).filter(p => !o[p]).length;
  const costLine = c => `<span>${fmt(c.th)} threads</span><span>${itemSvg('coins')}${fmt(c.gold)}</span>${Object.entries(c.mats).map(([id, q]) => `<span class="${have(id) >= q ? '' : 'lock'}" data-item="${id}">${itemSvg(id)}${fmt(q)}</span>`).join('')}`;
  const card = (p, fx, note) => { const id = kitId(k, p), own = made[p], on = o[p], c = kitCost(k, p), why = own ? '' : kitWhy(k, p);
    return `<div class="kitc ${on ? 'own' : own ? 'bnk' : ''}"><span class="pi" data-item="${id}">${itemSvg(id)}</span><div class="kt"><b>${esc(ITEMS[id].name)}</b><small class="good">${esc(fx)}</small>${own ? `<small class="${on ? 'dim' : 'lock'}">${on ? (p === 'tool' || p === 'off' ? 'Held. Working.' : 'Worn. Working.') : (p === 'tool' ? 'In your bank. Hold it to use it.' : p === 'off' ? 'In your bank. Hold it in your off-hand to use it.' : 'In your bank. Wear it to use it.')}</small>` : `${note ? `<small class="dim">${esc(note)}</small>` : ''}<small class="kcost">${costLine(c)}</small><small class="${why ? 'lock' : 'good'}">${why ? esc(why) : 'Ready to make.'}</small>`}</div>${own ? `<span class="tag ${on ? 'weak' : 'resist'}">${on ? (p === 'tool' || p === 'off' ? 'Held' : 'Worn') : 'In bank'}</span>` : `<button class="btn" data-do="kitmake" data-k="${k}" data-p="${p}" ${why ? 'aria-disabled="true"' : ''}>Make</button>`}</div>`; };
  const total = {}; for (const [, b] of kitParts(k)) for (const key in b) total[key] = (total[key] || 0) + b[key];
  let h = `<div class="fight kit"><div class="ph"><h3>${esc(K2.who)}'s kit</h3><span class="dim">${fmt(th)} ${esc(kitThread(k))}s · ${itemSvg('coins')} ${fmt(have('coins'))} gold</span></div>
    <p class="info">Threads found: <b>${fmt(fd)} / ${fmt(cap)}</b> <span class="bar kbar"><i style="width:${fd / cap * 100}%"></i></span> ${fd >= cap ? 'You have found every one.' : `Training ${esc(SKILLS[k].name)} rolls for one every ${Math.round(60 / XKIT.rolls)} minutes or so, online or offline: about ${XKIT.perHour} an hour. Every miss raises the next chance (now ${Math.round(threadChance(k) * 100)}%). Only ${esc(SKILLS[k].name)} finds them, and they stop once you have all ${fmt(cap)}.`}</p>
    <p class="info">${Object.keys(total).length ? `<b>Worn and held right now:</b> ${kitFx(total)}` : Object.keys(made).length ? 'Nothing from this kit is worn or held, so it is giving no bonus.' : 'You have not made anything yet. Kit items only work while worn or held.'}${Object.keys(made).length ? ` <button class="btn mini" data-do="kitwear" data-k="${k}" ${idle ? '' : 'aria-disabled="true"'}>${idle ? `Wear kit (${idle} in bank)` : 'All worn'}</button>` : ''}</p>`;
  if (K2.tool) { h += `<h4 class="grp">Expert tool${K2.off ? ' and off-hand' : ''}</h4><div class="kitg">${card('tool', kitFx(K2.tool[2]) + '. Works with the tool on your belt.', K2.tool[4])}${K2.off ? card('off', kitFx(K2.off[2]), K2.off[4]) : ''}</div>`;
    if (K2.pair) h += `<p class="info ${o.tool && o.off ? 'good' : 'dim'}">${o.tool && o.off ? '✔' : '○'} Hold both: <b>${esc(K2.pair[0])}</b> · ${kitFx(K2.pair[1])}</p>`; }
  h += `<h4 class="grp">${esc(K2.who)}'s outfit <small class="dim">${n}/5 worn · ${XKIT.pieces.filter(q => made[q[0]]).length}/5 made</small></h4><div class="kitg">${XKIT.pieces.map(p => card(p[0], `+${Math.round(XKIT.pieceXp * 100)}% xp`)).join('')}</div>
    <div class="kset">${[[3, XKIT.set3], [4, XKIT.set4[K2.cat]], [5, XKIT.set5]].map(([q, b]) => `<p class="info ${n >= q ? 'good' : 'dim'}">${n >= q ? '✔' : '○'} ${q} pieces worn: ${kitFx(b)}</p>`).join('')}</div></div>`;
  return h;
}
// which storage boxes take an item: the gathering skills that produce it (or already hold some), and the furnace for ores, bars and fuel
const BOX_FOR = {}; for (const sk in GATHER) for (const a of SKILLS[sk].actions) for (const id in a.out || {}) if (ITEMS[id] && id !== 'coins') (BOX_FOR[id] = BOX_FOR[id] || new Set()).add(sk);
const boxName = sk => sk === 'smithing' ? 'furnace storage' : `${SKILLS[sk].name} storage box`;
const boxesFor = id => [...new Set([...(BOX_FOR[id] || []), ...Object.keys(S.box).filter(sk => sk !== 'smithing' && (S.box[sk] || {})[id] > 0), ...(furnaceOk(id) ? ['smithing'] : [])])].filter(sk => boxCap(sk) > 0);
// move an item from the bank into a storage box; says so when the box is full
function boxPut(sk, id, q) {
  const nm = ITEMS[id].name.toLowerCase(), free = boxFree(sk); q = Math.min(q, S.bank[id] || 0); if (q <= 0) return;
  if (free <= 0) return msg(`Your ${boxName(sk)} is full (${fmt(boxUsed(sk))}/${fmt(boxCap(sk))}), so the ${nm} stays in your bank. Empty it or upgrade it for more room.`, 'warn');
  const n = Math.min(q, free); bankRemove(id, n); const b = S.box[sk] || (S.box[sk] = {}); b[id] = (b[id] || 0) + n;
  if (n < q) msg(`You store ${fmt(n)} × ${nm} in your ${boxName(sk)}. It is now full (${fmt(boxCap(sk))}/${fmt(boxCap(sk))}), so ${fmt(q - n)} stay in your bank.`, 'warn');
  else msg(`You store ${fmt(n)} × ${nm} in your ${boxName(sk)} (${fmt(boxUsed(sk))}/${fmt(boxCap(sk))}).`, 'sys');
}
// take some of one item out of a storage box (or sell it straight from the box)
function boxTake(sk, id, q) {
  const b = S.box[sk] || {}; q = Math.min(q, b[id] || 0); if (!q) return;
  b[id] -= q; if (b[id] <= 0) delete b[id];
  const n = give(id, q); if (n < q) b[id] = (b[id] || 0) + q - n;
  msg(n ? `You move ${fmt(n)} × ${ITEMS[id].name.toLowerCase()} to your bank.${n < q ? " The rest didn't fit." : ''}` : "That doesn't fit in your bank.", n ? 'sys' : 'warn');
}
function boxSellItem(sk, id) {
  const b = S.box[sk] || {}, q = b[id] || 0; if (!q || !ITEMS[id].value) return msg("That can't be sold.", 'warn');
  delete b[id]; bankAdd('coins', q * ITEMS[id].value); sfx('coin'); msg(`You sell ${fmt(q)} × ${ITEMS[id].name} for ${fmt(q * ITEMS[id].value)} gold.`, 'sys');
}
function boxToBank(sk) {
  const b = S.box[sk] || {}; let moved = 0, left = 0;
  for (const id of Object.keys(b)) { const q = b[id]; delete b[id]; const n = give(id, q); moved += n; if (n < q) { b[id] = q - n; left += q - n; } }
  msg(moved ? `You move ${fmt(moved)} items to your bank.${left ? ` ${fmt(left)} didn't fit and stay in the box.` : ''}` : 'Nothing fits in your bank.', 'sys');
}
function boxSell(sk) {
  const b = S.box[sk] || {}; let g = 0;
  for (const id of Object.keys(b)) { g += (ITEMS[id].value || 0) * b[id]; if (ITEMS[id].value) delete b[id]; }
  if (!g) return msg('Nothing in the box can be sold.', 'warn');
  give('coins', g); msg(`You sell the box's contents for ${fmt(g)} gold.`, 'sys');
}
// would an action's output fit? Inputs it uses up completely free their slot first.
function outRoom(out, mult, inp) {
  let free = bankSlots() - usedSlots();
  if (inp) for (const [id, q] of Object.entries(inp)) if (id !== 'coins' && have(id) && have(id) <= q) free++;
  for (const [id, q] of Object.entries(out)) {
    const n = maxQ(q) * mult, cur = S.bank[id] || 0;
    if (!cur && id !== 'coins') { if (free <= 0) return `Your bank is full (${bankSlots()} slots). Sell or destroy something, or buy more slots.`; free--; }
    if (cur + n > stackCap(id)) return `You can't hold any more ${ITEMS[id].name.toLowerCase()}: the stack limit is ${fmt(stackCap(id))}.`;
  }
  return '';
}
function sell(id, q) {
  const it = ITEMS[id]; q = bankRemove(id, q); if (!q) return;
  bankAdd('coins', q * it.value); sfx('coin'); msg(`You sell ${fmt(q)} × ${it.name} for ${fmt(q * it.value)} gold.`, 'sys');
}
const maxQ = v => Array.isArray(v) ? v[1] : v;
const rollQ = v => Array.isArray(v) ? v[0] + Math.floor(Math.random() * (v[1] - v[0] + 1)) : v;
const counts = () => { const m = { ...S.bank }; for (const id in S.comp) m[id] = (m[id] || 0) + S.comp[id]; for (const sk in S.box) for (const id in S.box[sk]) m[id] = (m[id] || 0) + S.box[sk][id]; for (const id in S.rp) m[id] = (m[id] || 0) + S.rp[id]; return m; };

/* ============ MODIFIERS ============ */
const agiBonus = () => (S.skills.agility != null ? lvl(S.skills.agility) - 1 : 0) * AGI_PER_LV;
// tools only work from the toolbelt
// Kit (fishing gear and the like) can live on the toolbelt: one spot per kit item, no bank space, works everywhere.
const KIT = [...new Set(Object.values(SKILLS).flatMap(sk => sk.actions.map(a => a.needItem).filter(Boolean)))];
const hasKit = id => !!S.tkit[id] || have(id) > 0;
function beltKit(id) { if (!have(id)) return; take(id, 1); S.tkit[id] = 1; msg(`You add the ${ITEMS[id].name.toLowerCase()} to your toolbelt.`, 'sys'); jver++; }
function unbeltKit(id) { if (!S.tkit[id]) return; if (give(id, 1) <= 0) return msg('Your bank is full.', 'warn'); delete S.tkit[id]; msg(`You put the ${ITEMS[id].name.toLowerCase()} in your bank.`, 'sys'); jver++; }
function bestTool(s) { const id = S.belt[s]; return id && ITEMS[id] && Rq(s) >= ITEMS[id].tool.lv ? id : null; }
function beltTool(id) {
  const t = ITEMS[id].tool; if (!t || !have(id)) return;
  if (Rq(t.skill) < t.lv) msg(`You can't use that yet: it needs ${SKILLS[t.skill].name} ${t.lv}. It stays on your belt until you can.`, 'warn');
  take(id, 1); if (S.belt[t.skill]) bankAdd(S.belt[t.skill], 1);
  S.belt[t.skill] = id; msg(`You hang the ${ITEMS[id].name.toLowerCase()} on your toolbelt.`, 'sys'); refreshSpeed();
}
function unbelt(sk) { const id = S.belt[sk]; if (!id) return; bankAdd(id, 1); delete S.belt[sk]; msg(`You put the ${ITEMS[id].name.toLowerCase()} in your bank.`, 'sys'); refreshSpeed(); }
const needTool = s => SKILLS[s].tool && !bestTool(s) ? `You need a usable ${SKILLS[s].tool} on your toolbelt. Tap one in your bank and choose Put on toolbelt, or make one with ${SKILLS[s].toolMaker}.` : '';
const speedOf = s => { const t = SKILLS[s].tool && !GATHER[s] ? bestTool(s) : null; return (1 + (t ? ITEMS[t].tool.bonus : 0)) * (1 + agiBonus()) * (1 + buff('speed') + perk('speed', s) + famSpeed(s) + regionBonus(s) + gearStats().spd / 100 + (s === 'sailing' ? crewSpeed() : 0)  + perk('speedAll') + (S.wind.t > 0 && s !== 'combat' ? ATH.wind.speed : 0)); };
const failChance = (ac, L) => ac.fail ? Math.max(ac.failMin || 0, ac.fail - (L - ac.lv) * (ac.failDrop || .02)) : 0;
const multOf = (ac, L) => ac.scale ? 1 + Math.floor((L - ac.lv) / ac.scale) : 1;
const needMsg = ac => ac.need || 'You need ' + Object.entries(ac.in).map(([id, q]) => `${q} × ${ITEMS[id].name}`).join(' and ') + '.';
let SP = 1;
const refreshSpeed = () => { perkCache = {}; SP = S.act && S.act.s !== 'combat' ? speedOf(S.act.s) : 1; };

/* ============ EVENTS & CORE LOOP ============ */
let quiet = false, dirty = true, lastStop = '', pendingWarn = '';
let AC = null, master = null, musicBus = null, sfxBus = null, musicTimer = null, lastHit = 0;   // sound (see the audio section)
// sound tables (here, before anything renders; the players for them are in the audio section at the end)
let noiseBuf = null;
function nz(t0, d, g = .2, type = 'bandpass', f = 1000, q = 1, f2 = 0) {
  if (!noiseBuf) { noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate); const a = noiseBuf.getChannelData(0); for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1; }
  const s = AC.createBufferSource(), fl = AC.createBiquadFilter(), v = AC.createGain();
  s.buffer = noiseBuf; s.loop = true; fl.type = type; fl.frequency.setValueAtTime(f, t0); fl.Q.value = q;
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t0 + d);
  v.gain.setValueAtTime(0, t0); v.gain.linearRampToValueAtTime(g, t0 + .005); v.gain.exponentialRampToValueAtTime(.0001, t0 + d);
  s.connect(fl); fl.connect(v); v.connect(sfxBus); s.start(t0, Math.random() * .5); s.stop(t0 + d + .05);
}
const metal = (t, f, d, g) => [1, 2.76, 5.4, 8.93].forEach((m, i) => tone(f * m, t, d / (1 + i * .6), 'sine', g / (1 + i)));
const rr = (a, b) => a + Math.random() * (b - a);   // small random variation so repeats don't sound identical
// one sound per skill: s(t, v) with v the volume (1 = a finished action, lower for gathering swings)
const SKILL_SND = {
  woodcutting: (t, v) => { nz(t, .09, .35 * v, 'bandpass', rr(700, 900), 2); tone(rr(110, 130), t, .12, 'triangle', .25 * v, sfxBus, .6); },
  mining: (t, v) => { metal(t, rr(1700, 1900), .25, .1 * v); nz(t, .04, .15 * v, 'highpass', 3000); },
  fishing: (t, v) => { nz(t, .35, .25 * v, 'lowpass', 2500, 1, 300); [0, .07, .15].forEach(d => tone(rr(500, 900), t + .1 + d, .06, 'sine', .08 * v, sfxBus, 1.8)); },
  hunter: (t, v) => { nz(t, .03, .3 * v, 'highpass', 2000); tone(800, t, .05, 'square', .06 * v, sfxBus, .4); nz(t + .05, .2, .1 * v, 'bandpass', 1500, .7); },
  farming: (t, v) => { nz(t, .25, .2 * v, 'lowpass', 900, .8); tone(rr(330, 392), t + .05, .2, 'triangle', .1 * v); },
  thieving: (t, v) => [0, .05, .11].forEach(d => metal(t + d, rr(2400, 3200), .12, .05 * v)),
  agility: (t, v) => nz(t, .3, .25 * v, 'bandpass', 400, 1.5, 2500),
  dungeoneering: (t, v) => { tone(rr(70, 90), t, .4, 'sawtooth', .08 * v, sfxBus, .8); nz(t, .3, .1 * v, 'lowpass', 600); },
  divination: (t, v) => [0, 4, 7, 12].forEach((n, i) => tone(mtof(rr(79, 81) + n), t + i * .05, .4, 'sine', .07 * v)),
  archaeology: (t, v) => { nz(t, .18, .2 * v, 'highpass', 2500, 1, 5000); metal(t + .12, 1300, .12, .05 * v); },
  sailing: (t, v) => nz(t, .9, .22 * v, 'lowpass', 300, .7, 1200),
  firemaking: (t, v) => { nz(t, .4, .18 * v, 'bandpass', 900, .6, 300); for (let i = 0; i < 5; i++) nz(t + rr(0, .35), .02, .2 * v, 'highpass', 3000); },
  cooking: (t, v) => nz(t, .5, .16 * v, 'highpass', 4000, .5, 6000),
  smithing: (t, v) => { metal(t, rr(600, 680), .5, .16 * v); nz(t, .05, .25 * v, 'bandpass', 2500, 1); },
  fletching: (t, v) => { tone(rr(200, 240), t, .3, 'triangle', .18 * v, sfxBus, .9); nz(t, .03, .12 * v, 'highpass', 3000); },
  crafting: (t, v) => [0, .09].forEach(d => tone(rr(1100, 1300), t + d, .07, 'sine', .12 * v)),
  herblore: (t, v) => [0, .06, .13, .2].forEach(d => tone(rr(300, 600), t + d, .08, 'sine', .09 * v, sfxBus, 1.9)),
  runecrafting: (t, v) => { tone(330, t, .6, 'sine', .1 * v); tone(495, t + .02, .6, 'sine', .07 * v); tone(660, t + .04, .5, 'triangle', .04 * v, sfxBus, 1.02); },
  construction: (t, v) => [0, .14].forEach(d => { tone(rr(90, 110), t + d, .12, 'triangle', .3 * v, sfxBus, .7); nz(t + d, .05, .2 * v, 'bandpass', 600, 1); }),
  summoning: (t, v) => { tone(220, t, .7, 'sine', .1 * v, sfxBus, 2); tone(330, t + .1, .6, 'sine', .06 * v, sfxBus, 1.5); },
  invention: (t, v) => [0, .06, .12].forEach((d, i) => tone([880, 1320, 1760][i], t + d, .05, 'square', .05 * v)),
  prayer: (t, v) => metal(t, 520, 1.2, .1 * v),
  magic: (t, v) => tone(rr(700, 900), t, .25, 'sawtooth', .07 * v, sfxBus, .3)
};
// creature voices by kind; pitch and length vary per creature (from its id and tier) so each one sounds a little different
const sndHash = s => { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); };
const CREATURE_SND = {
  chicken: (t, p, v) => [0, .09, .16].forEach(d => tone(900 * p, t + d, .07, 'square', .05 * v, sfxBus, 1.3)),
  cow: (t, p, v) => { tone(140 * p, t, .7, 'sawtooth', .08 * v, sfxBus, .85); nz(t, .6, .05 * v, 'bandpass', 500, 3); },
  sheep: (t, p, v) => { for (let i = 0; i < 6; i++) tone(320 * p, t + i * .07, .08, 'sawtooth', .05 * v, sfxBus, .95); },
  critter: (t, p, v) => tone(1400 * p, t, .12, 'square', .05 * v, sfxBus, 1.6),
  humanoid: (t, p, v) => { tone(170 * p, t, .25, 'sawtooth', .08 * v, sfxBus, .75); nz(t, .2, .06 * v, 'bandpass', 900 * p, 2); },
  undead: (t, p, v) => { tone(110 * p, t, .8, 'sawtooth', .06 * v, sfxBus, .7); nz(t, .7, .07 * v, 'bandpass', 400 * p, 5, 250); },
  giant: (t, p, v) => { tone(60 * p, t, .6, 'sawtooth', .12 * v, sfxBus, .6); nz(t, .5, .1 * v, 'lowpass', 300); },
  wraith: (t, p, v) => { tone(600 * p, t, .9, 'sine', .07 * v, sfxBus, 1.6); tone(606 * p, t, .9, 'sine', .05 * v, sfxBus, 1.55); },
  dragon: (t, p, v) => { nz(t, .9, .22 * v, 'bandpass', 700 * p, 1, 200); tone(80 * p, t, .8, 'sawtooth', .12 * v, sfxBus, .5); }
};
const ATTACK_SND = {
  melee: t => { nz(t, .12, .2, 'bandpass', 900, 1, 2400); },
  ranged: t => { tone(240, t, .15, 'triangle', .14, sfxBus, .8); nz(t + .02, .12, .1, 'highpass', 3000, 1, 1500); },
  magic: t => { tone(900, t, .3, 'sawtooth', .06, sfxBus, .3); tone(1300, t, .25, 'sine', .05, sfxBus, .5); },
  _: () => {}
};
// the battle feed: the last few things that happened in a fight, shown under the battle card
let cbFeed = [];
const feedAdd = (t, cls = '') => { if (quiet) return; const last = cbFeed[cbFeed.length - 1]; if (last && last.t === t) { last.n = (last.n || 1) + 1; return; } cbFeed.push({ t, cls }); if (cbFeed.length > 5) cbFeed.shift(); };
function msg(t, cls = '') {
  if (quiet) { if (cls === 'warn') pendingWarn = t; return; }
  if (S.act && (S.act.s === 'combat' || S.act.s === 'dungeoneering') && cls !== 'sys' && cls !== 'lvl') feedAdd(t, cls);
  const log = document.getElementById('log'), p = document.createElement('p');
  p.textContent = t; if (cls) p.className = cls; log.appendChild(p);
  if (cls === 'rare') sfx('rare'); else if (cls === 'warn') sfx('warn'); else if (cls === 'fail') sfx('fail');
  while (log.children.length > 80) log.firstChild.remove();
  log.scrollTop = log.scrollHeight;
}
function gainXp(sk, amt) {
  const b = lvl(S.skills[sk]);
  amt *= 1 + buff('xp') + perk('xp', sk) + perk('xpAll') + gearStats().xpb / 100 + (S.equip.cape && ITEMS[S.equip.cape.id].capeSkill === sk ? SKILLCAPE.xp : 0) + famXp(sk) + regionBonus(sk);
  if (S.act && S.act.s === sk && GATHER[sk]) amt *= starNow();
  const x0 = S.skills[sk]; S.skills[sk] = Math.min(XPCAP, S.skills[sk] + amt);
  if (!quiet) for (const [m, nm] of XP_MILES) if (x0 < m && S.skills[sk] >= m) { msg(`Milestone: ${nm} xp in ${SKILLS[sk].name}!`, 'lvl'); sfx('level'); }
  if (S.tgt[sk] && S.skills[sk] >= tgtXp(sk)) { msg(`Target reached: ${SKILLS[sk].name} ${tgtName(sk)}!`, 'lvl'); delete S.tgt[sk]; sfx('level'); }
  if (KITS[sk] && (S.xk.fd[sk] || 0) < kitCap(sk)) { const cap = kitCap(sk), need = XPH(TIERS.reduce((n, t, i) => b >= t ? i : n, 0)) / XKIT.rolls; let x = (S.xk.x[sk] || 0) + amt;
    while (x >= need && (S.xk.fd[sk] || 0) < cap) { x -= need;      // a roll: every miss makes the next one likelier
      if (Math.random() >= threadChance(sk)) { S.xk.f[sk] = (S.xk.f[sk] || 0) + 1; continue; }
      S.xk.f[sk] = 0; S.xk.fd[sk] = (S.xk.fd[sk] || 0) + 1; S.xk.th[sk] = (S.xk.th[sk] || 0) + 1;
      msg(S.xk.fd[sk] >= cap ? `You find a ${kitThread(sk).toLowerCase()} (${fmt(cap)}/${fmt(cap)}). That is every one there is to find.` : `You find a ${kitThread(sk).toLowerCase()} (${fmt(S.xk.fd[sk])}/${fmt(cap)}).`, 'gain'); }
    S.xk.x[sk] = S.xk.fd[sk] >= cap ? 0 : x; }
  const a = lvl(S.skills[sk]);
  if (a > b) refreshSpeed();
  if (quiet) return;
  xpDrop(sk, amt);
  if (a > b) {
    const n = SKILLS[sk].name;
    msg(`Congratulations, you just advanced a ${n} level. Your ${n} level is now ${a}.`, 'lvl'); sfx('level', a);
    const un = unlocksAt(sk, b, a);
    if (un.length) msg(`New unlock${un.length > 1 ? 's' : ''}: ${un.join(', ')}.`, 'lvl');
    levelBanner(sk, a, un);
  }
}
function start(s, a) {
  const sk = SKILLS[s], ac = findA(s, a);
  if (S.trav) return msg(`You're on the road to ${MAPR[S.trav.to].name}.`, 'warn');
  if (ac && ac.star) { starSync(); if (!starOn()) return msg('There is no fallen star to mine right now. Watch the Shooting star tab.', 'warn'); }
  if (ac && ac.region && S.loc !== ac.region) return travel(ac.region, { act: [s, a] });
  if (atSea() && !(s === 'sailing' && S.act.a === a)) return msg('Your ship is at sea. Tap Return home on the Seafaring screen first, or wait for it to dock.', 'warn');
  if (skillLock(s)) return msg(`To train ${sk.name} you first need to ${skillLock(s)}.`, 'warn');
  if (lvl(S.skills[s]) < ac.lv) return msg(`You need a ${sk.name} level of ${ac.lv} to do that.`, 'warn');
  if (ac.req && Object.entries(ac.req).some(([k, l]) => Rq(k) < l)) return msg(`You need ${Object.entries(ac.req).filter(([k, l]) => Rq(k) < l).map(([k, l]) => `${SKILLS[k].name} ${l}`).join(', ')} to make that.`, 'warn');
  if (needTool(s)) return msg(needTool(s), 'warn');
  if (ac.needItem && !hasKit(ac.needItem)) return msg(`You need a ${ITEMS[ac.needItem].name.toLowerCase()} in your bank to fish here.`, 'warn');
  if (ac.guild && lvl(S.skills[s]) < GUILD.lv) return msg(`The ${ac.group} only admits members with level ${GUILD.lv} ${sk.name}.`, 'warn');
  if (gatherAct(s, ac) && toolTooWeak(s, ac)) return msg(toolTooWeak(s, ac), 'warn');
  if (ac.altar && altarLit() && S.altar.left + ac.altar > ALTAR.max) return msg(`The altar is already thick with smoke (${dur(S.altar.left * TICK)} left, up to ${dur(ALTAR.max * TICK)}). Burn more when there is room for another ${minsText(ac.altar)}.`, 'warn');
  if (ac.bonfire && bonfireLit() && S.bonfire.left + ac.bonfire > BONFIRE_MAX) return msg(`Your bonfire is already stacked high (${dur(S.bonfire.left * TICK)} left, up to ${dur(BONFIRE_MAX * TICK)}).`, 'warn');
  if (ac && ac.star && starKey !== S.star.loc + '|' + (S.star.i | 0)) starSync();
  if (ac.star && !starOn()) return msg('There is no fallen star to mine right now. Watch the Shooting star tab.', 'warn');
  if (ac.att) { const need = BP.mk(ac.att.i), nm = ATTUNE.find(a => a[0] === ac.att.key)[1];
    if ((S.bp.done[ac.att.key] || 0) < need) return msg(`You have not researched the ${nm} blueprint ${BP.names[need - 1]} yet. Find blueprint fragments, piece them together and research them (Blueprints tab).`, 'warn');
    if (ac.att.i > 0 && !S.built.bp_forge) return msg("Upgrading attunements needs a Tinker's forge (Workstations).", 'warn'); }
  if (ac.pyre && !bonfireLit()) return msg(`Cremating needs a lit bonfire. Light one with ${SKILLS.firemaking.name} first.`, 'warn');
  if (ac.stoke && !bonfireLit()) return msg('Light a bonfire first, then stoke it.', 'warn');
  if (ac.stoke && S.stoke + ac.stoke > STOKE.max) return msg(`The bonfire is already burning hot (${dur(S.stoke * TICK)} left, up to ${dur(STOKE.max * TICK)}).`, 'warn');
  if (ac.needFire && !bonfireLit()) return msg(`It's pitch black down there. Light a bonfire with ${SKILLS.firemaking.name} first.`, 'warn');
  if (ac.once && S.built[ac.id]) return msg('You have already built that.', 'warn');
  if (s === 'sailing' && SHIP_IDS.includes(ac.id) && ownedShips().length >= SEA.fleet(lvl(S.skills.sailing))) return msg(`Your fleet is full: you can own ${SEA.fleet(lvl(S.skills.sailing))} ship${SEA.fleet(lvl(S.skills.sailing)) > 1 ? 's' : ''} at your Seafaring level (2 at 45, 3 at 81).`, 'warn');
  if (ac.needBuilt && !builtOk(ac.needBuilt)) return msg(`You need to ${findA(s, ac.needBuilt).name.toLowerCase()} first.`, 'warn');
  if (ac.in && Object.entries(ac.in).some(([id, q]) => have(id) < q)) return msg(needMsg(ac), 'warn');
  if (ac.alch && !(S.alch && have(S.alch))) return msg('Choose an item to alchemise on the Magic screen first.', 'warn');
  S.act = { s, a, p: 0 }; lastTick = Date.now(); dirty = true; refreshSpeed();
  msg(`You begin ${sk.verb.toLowerCase()}: ${ac.name.toLowerCase()}.`, 'sys');
  render();
}
function stop(reason) { if (reason) msg(reason, 'warn'); if (quiet && S.act) lastStop = reason || pendingWarn || lastStop; S.act = null; S.cb.dots = {}; S.cb.stun = 0; S.cb.tb = []; S.cb.fury = 0; S.cb.charge = 0; dirty = true; }
function complete(ac, s) {
  if (s === 'smithing') routeBox = pBox('smithing');
  try { return completeInner(ac, s); } finally { routeBox = null; }
}
const mwNext = id => { const m = /_p(\d)$/.exec(id); if (m) return +m[1] < SMITH.upgrades ? id.replace(/_p\d$/, '_p' + (+m[1] + 1)) : null; return ITEMS[id + '_p1'] ? id + '_p1' : null; };
const perfectChance = (ac, L) => Math.max(0, Math.min(PERFECT.max, PERFECT.base + PERFECT.perLv * (L - ac.lv)));
function completeInner(ac, s) {
  if (ac.in) for (const [id, q] of Object.entries(ac.in)) if (have(id) < q) return stop(needMsg(ac));
  const PB = ac.pouch ? Math.max(1, Math.min(pouchN(), ...Object.entries(ac.in).map(([id, q]) => Math.floor(have(id) / q)))) : 1;   // rune pouch: several in one go
  const L = lvl(S.skills[s]), mult = multOf(ac, L) * PB;
  const toFurnace = s === 'smithing' && Object.keys(ac.out).every(furnaceOk) && boxFree('smithing') >= Object.values(ac.out).reduce((n, q) => n + maxQ(q), 0) * mult * 2;
  const full = toFurnace ? '' : outRoom(ac.out, mult, ac.in); if (full) return stop(full);
  dirty = true;
  if (ac.pyre && !bonfireLit()) return stop('Your bonfire has gone out.');
  const failed = Math.random() < failChance(ac, L) * (1 - Math.min(.9, perk('safe', s)));
  const saved = !failed && ac.in && !ac.once && Math.random() < perk('save', s);
  if (ac.in && !saved && !(failed && ac.failKeep)) for (const [id, q] of Object.entries(ac.in)) take(id, q * PB);
  if (saved) msg('Your house pays off: you keep your materials.', 'rare');
  if (failed) {
    if (ac.failOut) for (const [id, q] of Object.entries(ac.failOut)) { give(id, q); if (/^burnt_/.test(id)) S.st.burnt = (S.st.burnt || 0) + q; }
    if (ac.failMsg) msg(ac.failMsg, 'fail');
    if (ac.stun && S.act) S.act.p = -ac.stun;
    return;
  }
  if (ac.alch) {
    const id = S.alch;
    if (!id || !ITEMS[id] || !have(id)) { stop(id && ITEMS[id] ? `You have no more ${ITEMS[id].name.toLowerCase()} to alchemise.` : 'Choose an item to alchemise on the Magic screen.'); return; }
    take(id, 1); giveRaw('coins', Math.max(1, Math.floor(ITEMS[id].value * ac.alch)));
  }
  const twice = !ac.once && Object.keys(ac.out).length && Math.random() < perk('extra', s);
  const heatM = s === 'thieving' && !ac.heist ? THIEF.loot : 1;   // a thief's eye: a little more loot from every theft
  for (let [id, q] of Object.entries(ac.out)) {
    let n = rollQ(q) * mult * (twice ? 2 : 1);
    if (heatM !== 1) n = id === 'coins' ? Math.max(1, Math.round(n * heatM)) : heatM < 1 ? (Math.random() < heatM ? n : 0) : n + (Math.random() < heatM - 1 ? 1 : 0);
    if (s === 'smithing' && mwNext(id) && Math.random() < Math.min(SMITH2.mw.max, SMITH2.mw.base + SMITH2.mw.perLv * Math.max(0, L - ac.lv))) { id = mwNext(id); S.st.master = (S.st.master || 0) + 1; if (!quiet) msg(`A masterwork strike! It comes out as ${an(ITEMS[id].name.toLowerCase())}.`, 'rare'); }
    if (ac.perfect && id !== ac.perfect) { let p = 0; const ch = perfectChance(ac, L); for (let i = 0; i < n; i++) if (Math.random() < ch) p++;
      if (p) { give(ac.perfect, p); n -= p; S.st.perfect = (S.st.perfect || 0) + p; if (!quiet) msg(`Perfect! ${ITEMS[ac.perfect].name}${p > 1 ? ` ×${p}` : ''}.`, 'rare'); } }
    if (ac.flawless) { let p = 0; const ch = Math.min(GEMCUT.max, GEMCUT.base + GEMCUT.perLv * (L - ac.lv)); for (let i = 0; i < n; i++) if (Math.random() < ch) p++;
      if (p) { give(ac.flawless, p); n -= p; S.st.flawless = (S.st.flawless || 0) + p; if (!quiet) msg(`A flawless cut! ${ITEMS[ac.flawless].name}.`, 'rare'); } }
    if (n > 0) give(id, n);
  }
  if (twice) msg('Your house pays off: you make a second batch.', 'rare');
  let boostXp = 1;
  if (ac.boost && have(ac.boost)) {
    take(ac.boost, 1);
    if (ac.boostXp) { boostXp = 2; msg(`Your ${ITEMS[ac.boost].name.toLowerCase()} doubles the xp.`, 'rare'); }
    else { const o = Object.entries(ac.out)[0]; if (o) { give(o[0], maxQ(o[1])); msg(`Your ${ITEMS[ac.boost].name.toLowerCase()} gives you an extra ${ITEMS[o[0]].name.toLowerCase()}.`, 'rare'); } }
  }
  if (ac.rare) for (const [id, ch, q = 1, note] of ac.rare) if (Math.random() < ch * (1 + buff('rare') + perk('rare') + famFx('rare'))) { give(id, q); msg(note || `You also find ${q > 1 ? fmt(q) + ' × ' : ''}${ITEMS[id].name.toLowerCase()}!`, 'rare'); }
  msg(ac.msg || 'You make something.', ac.once ? 'rare' : 'gain'); sfx('skill', s);
  gainXp(s, (ac.xpR ? ac.xpR[0] + Math.random() * (ac.xpR[1] - ac.xpR[0]) : ac.xp) * boostXp * PB * (ac.offering && altarLit() ? ALTAR.mult : 1));
  for (const [k, x] of Object.entries(ac.xpAlso || {})) gainXp(k, x);
  S.st.made = (S.st.made || 0) + 1; petRoll(s, ac.ticks); devUse(s); clueAct(s, ac);
  if (queueDone()) return;
  if (ac.once) { S.built[ac.id] = 1; refreshSpeed(); stop(); }
  if (ac.pp) S.pray.pp = Math.min(maxPP(), S.pray.pp + ac.pp);
  if (ac.favor) godFavor(ac.favor);
  if (ac.stoke) { S.stoke = Math.min(STOKE.max, S.stoke + ac.stoke); if (S.stoke + ac.stoke > STOKE.max || !bonfireLit()) stop(); }
  if (ac.bonfire) {   // adding logs to a lit fire keeps it burning: the time stacks, up to BONFIRE_MAX
    const t = TIERS.indexOf(ac.lv), lit = bonfireLit(), add = Math.round(ac.bonfire * (S.stoke > 0 && lit ? STOKE.mult : 1));   // a stoked fire makes logs last longer
    S.bonfire = lit ? { t: Math.max(S.bonfire.t, t), left: S.bonfire.left + add, full: S.bonfire.left + add } : { t, left: ac.bonfire, full: ac.bonfire };
    if (lit) msg(`You add logs to the bonfire: ${dur(S.bonfire.left * TICK)} of fire left.`, 'gain');
    if (S.bonfire.left + ac.bonfire > BONFIRE_MAX) stop();
  }
  if (ac.altar) {   // herb smoke stacks like a bonfire, up to ALTAR.max
    const lit = altarLit(), left = Math.min(ALTAR.max, (lit ? S.altar.left : 0) + ac.altar);
    S.altar = { left, full: left }; if (lit) msg(`You add more herbs: ${dur(left * TICK)} of smoke left.`, 'gain');
    if (left + ac.altar > ALTAR.max) stop();
  }
  rollArtefact(ac);
}
// Excavating a hotspot: each dig may turn up the region's material and fills the excavation bar; a full bar is a damaged artefact.
const archNeed = ar => ARCH.digs(ar.region);
const archPct = ar => Math.min(1, (S.arch.p[ar.id] || 0) / archNeed(ar));
const archWeights = ar => ar.finds.map(id => [id, .5 ** S.arch.last.filter(x => x === id).length]);   // found lately: half as likely each time
function rollArtefact(ac) {
  if (!ac.artefact) return;
  const ar = AREAS.find(x => x.id === ac.artefact), r = ar.region, notes = have('survey_notes') ? 2 : 1;
  if (notes > 1) take('survey_notes', 1);
  if (Math.random() < ARCH.matCh) give('arch_mat_' + r, 1);
  S.arch.p[ar.id] = (S.arch.p[ar.id] || 0) + notes * (ac.guild ? GUILD.artefact : 1) * (1 + buff('rare') + perk('rare'));
  const need = archNeed(ar);
  while (S.arch.p[ar.id] >= need) { S.arch.p[ar.id] -= need;
    const w = archWeights(ar), tot = w.reduce((n, x) => n + x[1], 0); let roll = Math.random() * tot, id = w[0][0]; for (const [k, v] of w) { if (roll < v) { id = k; break; } roll -= v; }
    const got = AREAS.find(x => x.id === id); S.arch.last.push(id); if (S.arch.last.length > ARCH.recent) S.arch.last.shift();
    S.st.digs = (S.st.digs || 0) + 1; give('dmg_' + id, 1); msg(`The excavation is complete: you unearth a damaged ${got.art.toLowerCase()}! Restore it${S.coll[id] ? '' : ', then give it to the collectors'}.`, 'rare'); jver++; }
}
function donate(id) {
  const ar = AREAS.find(x => x.id === id); if (!ar || S.coll[id] || have('art_' + id) < 1) return;
  take('art_' + id, 1); S.coll[id] = 1; S.st.donated = (S.st.donated || 0) + 1;
  msg(`The collectors take the ${ar.art.toLowerCase()} for the ${REGIONS[ar.region][0]} collection.`, 'rare');
  const col = COLLECTIONS[ar.region];
  if (collDone(col)) { msg(`${col.name} collection complete! Permanent bonus: ${col.desc}.`, 'lvl'); levelBanner('archaeology', lvl(S.skills.archaeology)); }
  refreshSpeed(); jver++; dirty = true;
}
/* ---------- Shooting stars (see STAR in content.js) ---------- */
const starOn = () => !!S.star.loc && S.star.left > 0 && Date.now() < S.star.until;
let starKey = null;
function starSync() {
  const ac = findA('mining', 'fallen_star'), i = S.star.i | 0; starKey = S.star.loc + '|' + i;
  Object.assign(ac, { lv: TIERS[i], ticks: gt(i), xp: xpOf(i, gt(i), 1.3), out: { stardust: [1, 2 + Math.floor(i / 3)] } });
  if (S.star.loc) ac.region = S.star.loc; else delete ac.region;
}
function starEnd(mined) {
  const a = S.act, on = a && a.s === 'mining' && a.a === 'fallen_star'; if (on) stop(mined ? '' : 'The fallen star has faded away, so you stop mining.');
  if (mined) { S.st.stars = (S.st.stars || 0) + 1; msg('The fallen star crumbles to dust. You mined it out!', 'rare'); } else if (S.star.loc && !quiet && !on) msg('The fallen star has faded away.', 'sys');
  S.star = { loc: '', i: 0, left: 0, until: 0, next: Date.now() + STAR.every * 60000 }; starSync(); jver++; dirty = true;
}
function processStar(now) {
  const st = S.star; if (starKey !== st.loc + '|' + (st.i | 0)) starSync();
  if (st.loc && (now >= st.until || st.left <= 0)) { starEnd(false); return; }   // the star is gone when its time is up, even if you are on it
  if (!st.loc && now >= st.next) {
    const locs = Object.keys(S.seen).filter(k => MAPR[k]), loc = locs[Math.floor(Math.random() * locs.length)] || S.loc;
    S.star = { loc, i: tierOfLv(lvl(S.skills.mining)), left: Math.round(STAR.size[0] + Math.random() * (STAR.size[1] - STAR.size[0])), until: now + STAR.life * 60000, next: 0 };
    starSync(); msg(`A shooting star has landed in ${MAPR[loc].name}! Mine it for stardust (Mining, Shooting star tab) before it fades.`, 'rare'); jver++; dirty = true;
  }
}
const hotSpot = () => { const L = [...new Set(Object.values(SPOTS).map(x => x[0]))]; return L[(Math.floor(Date.now() / (HOT.mins * 60000)) * 7 + 3) % L.length]; };
/* ---------- Real-time batches: the Pyrecraft kiln and the Smithing blast furnace (see KILN and FURNACE in content.js), like the Apothecary vats ---------- */
const BATCH = { kiln: { C: KILN, skill: 'firemaking', key: 'kiln', auto: 'kilnAuto', stat: 'kilns', noun: 'kiln', Noun: 'Kiln', verb: 'Fire', load: 'firings', takes: 'logs or kindling (charcoal), sand (glass), clay (bricks) and unfired pots' },
  furnace: { C: FURNACE, skill: 'smithing', key: 'furn', auto: 'furnAuto', stat: 'furnaces', noun: 'furnace', Noun: 'Furnace', verb: 'Smelt', load: 'bars', takes: 'ore, and coal for the harder metals' } };
const bSlots = B => B.C.slots.filter(lv => lvl(S.skills[B.skill]) >= lv).length;
const bActs = B => SKILLS[B.skill].actions.filter(a => B.C.groups.includes(a.group) && a.in && !a.guild && lvl(S.skills[B.skill]) >= a.lv);
const bMax = (B, ac) => Math.min(B.C.cap, ...Object.entries(ac.in).map(([id, q]) => Math.floor(have(id) / q)));
const bMs = (B, ac, n) => n * B.C.mins(tierOfLv(ac.lv)) * 60000;
function bFill(B, i, aid, at = Date.now()) {
  const ac = findA(B.skill, aid); if (!ac || i >= bSlots(B)) return false;
  const n = bMax(B, ac); if (n < 1) return false;
  for (const [id, q] of Object.entries(ac.in)) take(id, q * n);
  S[B.key][i] = { a: aid, n, at, r: at + bMs(B, ac, n) }; dirty = true; return true;
}
function bCollect(B, i, at = Date.now(), quietly) {
  const v = S[B.key][i]; if (!v || v.r > at) return;
  const ac = findA(B.skill, v.a), [pid, pq] = Object.entries(ac.out)[0], got = Math.floor(maxQ(pq) * v.n * B.C.yield + Math.random());
  give(pid, got); gainXp(B.skill, ac.xp * v.n * B.C.xp); S.st[B.stat] = (S.st[B.stat] || 0) + 1;
  if (!quietly && !quiet) msg(`Your ${B.noun} is done: ${fmt(got)} ${ITEMS[pid].name.toLowerCase()} from ${v.n} ${B.load}.`, 'gain');
  S[B.key][i] = null;
  if (S[B.auto] && !bFill(B, i, v.a, v.r) && !quiet) msg(`Nothing left to load another ${B.noun} of ${ITEMS[pid].name.toLowerCase()}.`, 'sys');
  dirty = true;
}
function processKiln(now) {
  for (const B of Object.values(BATCH)) for (let i = 0; i < B.C.slots.length; i++) for (let g = 0; g < 200; g++) { const v = S[B.key][i]; if (!v || v.r > now) break; if (!S[B.auto]) break; bCollect(B, i, now, true); if (!S[B.key][i]) break; }
  if (S.chart && S.chart.r <= now) { const i = S.chart.i; S.cons[i] = 1; S.chart = null; msg(`You finish charting ${CONS[i][0]}. Permanent bonus: ${CONS[i][2]}.`, 'lvl'); refreshSpeed(); jver++; dirty = true; }
}
function drink(id, auto) {
  const it = ITEMS[id], fx = it.fx; if (!fx || !have(id)) return false;
  take(id, 1); give('vial', 1); sfx('drink');
  const i = id.split('_')[1];
  if (fx.kind === 'cure') { S.cb.dots = {}; S.cb.hp = Math.min(maxHp(), S.cb.hp + fx.heal); }
  else S.buffs[i] = fx.dur;
  if (!auto || fx.kind === 'cure') msg(`You drink the ${it.name.toLowerCase()}. ${fx.desc}`, 'sys');
  refreshSpeed(); dirty = true; return true;
}
// skip potions that wouldn't help in this fight (wrong style, or immunity to effects the foe can't inflict)
function potUseful(b, a) {
  const st = styleOf(), m = a.s === 'combat' ? MON[a.a] : BOSSES[ruinIdx(a.a)];
  const keys = Object.keys(b).filter(k => k !== 'immune');
  if (keys.some(k => ['acc', 'def', 'dr', 'xp', 'speed'].includes(k) || (k === 'mel' && st === 'melee') || (k === 'rng' && st === 'ranged') || (k === 'mag' && st === 'magic'))) return true;
  return (b.immune || []).some(t => m.dots.includes(t));
}
const famTime = id => Math.round(3000 * (1 + perk('fam') + (id ? bondLv(id) * BOND.time : 0)));
// sacrifice another pouch of the familiar you have out to renew its time (up to twice the normal time banked)
function renewFamiliar(id) {
  const x = S.fams.find(y => y.id === id); if (!x) return;
  const f = ITEMS[id].fam, cap = famTime(id) * 2;
  if (!have(id)) return msg(`You need another ${ITEMS[id].name.toLowerCase()} to renew your ${f.name.toLowerCase()}.`, 'warn');
  if (x.left > cap - famTime(id) * .25) return msg(`Your ${f.name.toLowerCase()} already has plenty of time left.`, 'warn');
  take(id, 1); x.left = Math.min(cap, x.left + famTime(id)); x.full = Math.max(x.full || 0, x.left);
  gainXp('summoning', f.sxp * .5); msg(`You sacrifice a pouch: your ${f.name.toLowerCase()} stays for ${dur(x.left * TICK)}.`, 'gain'); dirty = true;
}
function dismissFamiliar(id) { const x = S.fams.find(y => y.id === id); if (!x) return; S.fams = S.fams.filter(y => y !== x); msg(`You send your ${ITEMS[id].fam.name.toLowerCase()} back to the spirit realm.`, 'sys'); refreshSpeed(); dirty = true; }
const famKind = f => /drake|wyrm|dragon|serpent|phoenix/i.test(f.name) ? 'dragon' : /wisp|wraith|ghost|shade|sprite|spectre|phantom/i.test(f.name) ? 'wraith' : /golem|titan|giant|ogre|colossus|bear/i.test(f.name) ? 'giant' : /skelet|bone|zombie|lich/i.test(f.name) ? 'undead' : /imp|minion|guard|knight|squire|man\b/i.test(f.name) ? 'humanoid' : 'critter';
function partyHtml() {
  const me = `<span class="pface" title="You">${svg(MONART.humanoid('#d8b48a'), '0 0 64 64')}<small>You</small></span>`, slots = famSlots();
  return `<div class="party">${me}${S.fams.map(x => { const id = x.id, f = ITEMS[id].fam, full = Math.max(x.full || famTime(id), x.left);
    return `<div class="pfam"><span class="pface fam" data-item="${id}">${famSvg(f.name, ITEMS[id].color)}<small>${esc(f.name)}</small></span>
      <div class="pfi"><div class="hp fm"><span class="bar"><i style="width:${x.left / full * 100}%"></i></span><b>${dur(x.left * TICK)}</b></div><small class="dim">${esc(f.desc)}</small>
      <span class="btns" style="margin:2px 0 0">${x.emp > 0 ? `<small class="good">Empowered ${dur(x.emp * TICK)}</small>` : ''}${bondLv(id) ? `<small class="dim">Bond ${bondLv(id)}</small>` : ''}<button class="btn mini" data-famrenew="${id}" ${have(id) ? '' : 'aria-disabled="true"'} title="Sacrifice another ${esc(ITEMS[id].name.toLowerCase())} to add ${dur(famTime(id) * TICK)}">Renew <small>${fmt(have(id))}</small></button><button class="btn mini" data-famdismiss="${id}">Dismiss</button></span></div></div>`; }).join('')}
    <small class="dim pslots">Familiars ${S.fams.length}/${slots}${slots < FAM_SLOTS.length ? ` · next slot at ${SKILLS.summoning.name} ${FAM_SLOTS[slots]}` : ''}</small></div>`;
}
function summon(id, auto) {
  const f = ITEMS[id].fam; if (!f || !have(id)) return false;
  if (Lv('summoning') < f.lv) return msg(`You need ${SKILLS.summoning.name} level ${f.lv} to summon a ${f.name.toLowerCase()}.`, 'warn'), false;
  if (S.fams.some(x => x.id === id)) return auto ? false : (renewFamiliar(id), false);
  if (S.fams.length >= famSlots()) return msg(`You can only have ${famSlots()} familiar${famSlots() > 1 ? 's' : ''} out at once${famSlots() < FAM_SLOTS.length ? ` (another slot opens at ${SKILLS.summoning.name} ${FAM_SLOTS[famSlots()]})` : ''}. Dismiss one first, on the Combat screen.`, 'warn'), false;
  take(id, 1); S.fams.push({ id, left: famTime(id), full: famTime(id), fg: 0, pt: 0, ht: 0, st: 0, emp: 0 });
  gainXp('summoning', f.sxp); if (!auto) msg(`You summon a ${f.name.toLowerCase()}. ${f.desc}.`, 'sys');
  refreshSpeed(); dirty = true; return true;
}
const maxPP = () => PRAYER_PTS(lvl(S.skills.prayer));
const prayCap = () => lvl(S.skills.prayer) >= 63 ? 4 : 3;
const clashes = (a, b) => a.fam === b.fam || (PRAYER_CLASH[a.fam] || []).includes(b.fam);
function prayOn(id, quietly) {
  const p = PRAYER[id], P = S.pray;
  if (lvl(S.skills.prayer) < p.lv) return quietly ? 0 : msg(`You need ${SKILLS.prayer.name} level ${p.lv} for ${p.name}.`, 'warn');
  if (P.pp <= 0) return quietly ? 0 : msg('You have no prayer points left. Pray at the shrine or bury some bones.', 'warn');
  P.on = P.on.filter(x => !clashes(PRAYER[x], p));
  if (P.on.length >= prayCap()) P.on = P.on.slice(1);
  P.on.push(id); return 1;
}
// Prayer flicking: a prayer you switch on yourself costs nothing for its first tick (it still works that tick), so switching it
// on just before an attack lands and off right after keeps you protected for free. Idle-bar prayers don't get this.
let gTick = 0;
// drain rates, in points a minute (prayer-drain gear stretches them)
const prayRate = id => PRAYER[id].rate / (1 + gearStats().pdr / 100);
const prayDrain = (ids = S.pray.on) => ids.reduce((n, id) => n + prayRate(id), 0);
const pts1 = v => (Math.floor(v * 10 + 1e-6) / 10).toFixed(1);
const rate1 = r => (Math.round(r * 10) / 10).toFixed(1);
// what the points are doing right now: [text, class]
function prayFlow() {
  const P = S.pray, d = prayDrain();
  if (P.on.length && S.act) return [`−${rate1(d)}/min · ${dur(P.pp / d * 60000)} left`, 'fail'];
  if (P.on.length) return [`−${rate1(d)}/min when you're busy (paused while idle)`, 'dim'];
  if (P.pp < maxPP()) return [`+${rate1(PRAY_REGEN)}/min (no prayers on)`, 'good'];
  return ['full', 'dim'];
}
function flickPrayer(id) {   // the combat screen's prayer buttons
  const P = S.pray;
  if (P.on.includes(id)) { P.on = P.on.filter(x => x !== id); return; }
  if (prayOn(id)) P.fl[id] = gTick;
}
function quickPrayers() {
  const P = S.pray, q = P.quick.filter(id => lvl(S.skills.prayer) >= PRAYER[id].lv);
  if (!q.length) return msg('Set your quick prayers first: switch on the prayers you want and tap Save as quick.', 'warn');
  if (q.some(id => P.on.includes(id))) { P.on = P.on.filter(x => !q.includes(x)); return; }
  for (const id of q) if (prayOn(id, true)) P.fl[id] = gTick;
  if (!P.on.length) msg('You have no prayer points left.', 'warn');
}
function togglePrayer(id) {
  const P = S.pray;
  if (uiPB) { if (P.bar.includes(id)) P.bar = P.bar.filter(x => x !== id); else if (P.bar.length >= PRAYER_BAR) msg(`Your idle prayer bar is full (${PRAYER_BAR}). Remove one first.`, 'warn'); else if (lvl(S.skills.prayer) < PRAYER[id].lv) msg(`You need ${SKILLS.prayer.name} level ${PRAYER[id].lv} for that.`, 'warn'); else P.bar.push(id); return; }
  if (P.on.includes(id)) { P.on = P.on.filter(x => x !== id); return; }
  prayOn(id);
}
let uiPB = false;
// idle prayers: bar prayers switch on by themselves while you're doing something they help with, and off otherwise
function idlePrayers() {
  const P = S.pray; if (!P.bar.length) return;
  const fight = inFight(), act = !!S.act;
  for (const id of P.bar) {
    const p = PRAYER[id], want = act && P.pp > 0 && (p.combat ? fight : !fight);
    if (want && !P.on.includes(id)) prayOn(id, true);
    else if (!want && P.on.includes(id)) P.on = P.on.filter(x => x !== id);
  }
}
function tickPrayers() {
  idlePrayers();
  const P = S.pray, busy = !!S.act;
  if (P.on.length && busy) {
    for (const id of P.on) {
      const p = PRAYER[id];
      if (P.fl[id] === gTick - 1) { delete P.fl[id]; continue; }   // flicked on since the last tick: free
      delete P.fl[id];
      P.pp -= prayRate(id) * TICK / 60000;   // a smooth drain: its rate in points a minute
      gainXp('prayer', XPH(p.tier) * TICK / 3600e3 * .5);
    }
    if (P.pp <= 1e-6) { P.pp = 0; P.on = []; msg('Your prayer points run dry and your prayers fade.', 'warn'); }
    dirty = true;
  } else if (!P.on.length && P.pp < maxPP()) { P.pp = Math.min(maxPP(), P.pp + PRAY_REGEN * TICK / 60000); if (gTick % 5 === 0) dirty = true; }
  if (S.altar && --S.altar.left <= 0) { S.altar = null; msg('The herbs on the altar burn out.', 'sys'); dirty = true; }
}
const altarLit = () => !!(S.altar && S.altar.left > 0);
const BONE_IDS = new Set(BONES.map(b => b[0]));
function bury(id, n) {
  n = Math.min(n, have(id)); if (!n) return;
  const tier = BONES.findIndex(b => b[0] === id), room = maxPP() - S.pray.pp, per = 2 + tier;
  n = Math.min(n, Math.ceil(room / per)); if (n <= 0) return msg('Your prayer points are already full.', 'warn');
  take(id, n); S.pray.pp = Math.min(maxPP(), S.pray.pp + per * n); sfx('skill', 'prayer');
  msg(`You bury ${n > 1 ? n + ' ' : 'the '}${ITEMS[id].name.toLowerCase()} and restore your prayer points.`, 'sys');
}
// gods: killing your god's sworn enemies auto-buries their bones for Prayer xp and admiration
function godFavor(n) {       // offerings and cremations please the god you follow
  const g = GOD[S.pray.god]; if (!g || !(n > 0)) return; const before = S.pray.adm[g.id] || 0; S.pray.adm[g.id] = before + n;
  GOD_THRESHOLDS.forEach((t, i) => { if (before < t && before + n >= t) { msg(`${g.short}'s admiration grows! New boon: ${boonText(g.boons[i])}.`, 'lvl'); refreshSpeed(); } });
  if (before < GOD_BLESS.at && before + n >= GOD_BLESS.at) { msg(`${g.short} gives you a lasting blessing: ${GOD_BLESS[g.id][1]}, kept even if you follow another god.`, 'lvl'); refreshSpeed(); jver++; }
}
function godKill(m, boss) {
  const g = GOD[S.pray.god]; if (!g || m.faction !== g.enemy) return false;
  const before = S.pray.adm[g.id] || 0, gain = (m.tier + 1) * (boss ? 5 : 1);
  S.pray.adm[g.id] = before + gain;
  S.pray.pp = Math.min(maxPP(), S.pray.pp + 1 + Math.floor(m.tier / 3)); // offering the bones restores a little prayer
  gainXp('prayer', xpOf(m.tier, 3, 1.6) * (boss ? 2 : 1));
  GOD_THRESHOLDS.forEach((t, i) => { if (before < t && before + gain >= t) msg(`${g.short}'s admiration grows! New boon: ${boonText(g.boons[i])}.`, 'lvl'); });
  return true;
}
const boonText = b => Object.entries(b).map(([k, v]) => k === 'regen' ? BOON_TEXT.regen : `+${Math.round(v * 100)}% ${BOON_TEXT[k]}`).join(', ');
// how many strikes one hit counts for at the current heat (2 when white-hot), and the band's name
const heatBand = () => SMITH.bands.find(b => S.heat.v >= b[0]) || SMITH.bands[SMITH.bands.length - 1];
const strikeVal = () => heatBand()[1];
// put the metal back in the forge: burns one charcoal. Without charcoal the forge is cold and nothing happens.
function reheat(manual) {
  const H = S.heat; if (H.re > 0) return true;
  if (!charcoalHave()) { if (manual) msg('The forge is cold: you need charcoal (Pyrecraft) to reheat the metal.', 'warn'); else if (!H.out) { H.out = 1; stopWarn("You're out of charcoal, so the metal can't be reheated: every hit now counts for less. Burn logs into charcoal with Pyrecraft."); } return false; }
  take('charcoal', 1); H.out = 0; H.re = furnaceReheat(); S.st.charcoal = (S.st.charcoal || 0) + 1;
  if (manual) msg('You put the metal back in the forge to reheat.', 'sys');
  return true;
}
const bonfireLit = () => !!(S.bonfire && S.bonfire.left > 0);
function lightIncense(id, n = 1, auto) {
  n = Math.min(n, have(id), Math.ceil((INCENSE_MAX - (S.inc[id] || 0)) / INCENSE_TIME)); if (n <= 0) return msg(auto ? '' : 'That incense is already burning as long as it can.', 'warn');
  take(id, n); S.inc[id] = Math.min(INCENSE_MAX, (S.inc[id] || 0) + INCENSE_TIME * n);
  gainXp('firemaking', 2 * n); if (!auto) msg(`You light ${n > 1 ? n + ' sticks of ' : 'the '}${ITEMS[id].name.toLowerCase()}. ${ITEMS[id].incense.desc}.`, 'sys');
  refreshSpeed(); dirty = true;
}
function tickBuffs() {
  tickPrayers();
  { const now = Date.now(); for (const k in S.gm.on) if (S.gm.on[k] <= now) { delete S.gm.on[k]; perkCache = {}; refreshSpeed(); dirty = true; if (GM[k]) msg(`${GM[k][1]} wears off.`, 'sys'); } }
  for (const id in S.inc) if (--S.inc[id] <= 0) { delete S.inc[id]; refreshSpeed(); dirty = true; if (S.opt.autoInc && have(id)) lightIncense(id, 1, true); else msg(`Your ${ITEMS[id].name.toLowerCase()} burns out.`, 'sys'); }
  if (!inFight() && !(S.act && (findA(S.act.s, S.act.a) || {}).stam) && S.mine.stam < maxStam()) { S.mine.stam = Math.min(maxStam(), S.mine.stam + 2); S.mine.rest = 0; }
  if (S.stoke > 0) S.stoke--;
  if (S.wind.t > 0 && --S.wind.t === 0) { refreshSpeed(); msg('Your second wind fades.', 'sys'); dirty = true; }
  if (S.bonfire && --S.bonfire.left <= 0) { S.bonfire = null; S.stoke = 0; msg('Your bonfire burns down to embers.', 'sys'); dirty = true; }
  for (const x of [...S.fams]) {   // familiar abilities that work over time
    const f = ITEMS[x.id].fam;
    { const b0 = bondLv(x.id); S.bond[x.id] = (S.bond[x.id] || 0) + 1; if (bondLv(x.id) > b0) { msg(`Your bond with the ${f.name.toLowerCase()} deepens (level ${b0 + 1}): it stays ${((b0 + 1) * BOND.time * 100).toFixed(1)}% longer.`, 'rare'); jver++; } }
    if (x.emp > 0) { if (--x.emp === 0) refreshSpeed(); } else if (S.opt.autoScroll !== false && have('scroll_' + x.id) > 0) { take('scroll_' + x.id, 1); x.emp = SCROLL.ticks; refreshSpeed(); dirty = true; }
    if (f.forage && ++x.fg >= f.forage.every) { x.fg = 0; const [id, q] = f.forage.pool[Math.floor(Math.random() * f.forage.pool.length)]; if (give(id, q) > 0) msg(`Your ${f.name.toLowerCase()} brings you ${q > 1 ? q + ' × ' : ''}${ITEMS[id].name.toLowerCase()}.`, 'gain'); }
    if (f.pray && S.pray.pp < maxPP() && ++x.pt >= f.pray) { x.pt = 0; S.pray.pp = Math.min(maxPP(), S.pray.pp + 1); dirty = true; }
    if (f.heal && inFight() && S.cb.hp > 0 && S.cb.hp < maxHp() && ++x.ht >= 10) { x.ht = 0; S.cb.hp = Math.min(maxHp(), S.cb.hp + f.heal); splat(f.heal, 'you', 'heal'); dirty = true; }
    if (f.stam && S.mine.stam < maxStam() && ++x.st >= 5) { x.st = 0; S.mine.stam = Math.min(maxStam(), S.mine.stam + f.stam); }
    if (--x.left <= 0) {
      const id = x.id; S.fams = S.fams.filter(y => y !== x); msg(`Your ${f.name.toLowerCase()} fades back to the spirit realm.`, 'sys');
      if (S.opt.autoFam) summon(id, true);
      refreshSpeed(); dirty = true;
    }
  }
  for (const i in S.buffs) if (--S.buffs[i] <= 0) { delete S.buffs[i]; msg(`Your ${ITEMS['potion_' + i].name.toLowerCase()} wears off.`, 'sys'); refreshSpeed(); dirty = true; }
  const a = S.act; if (!a) return;
  const fighting = a.s === 'combat' || (a.s === 'dungeoneering' && (a.ph === 'boss' || a.ph === 'room'));
  for (const id of POTS) {
    const fx = ITEMS[id].fx, i = id.split('_')[1];
    if (fx.kind === 'cure' || S.buffs[i] || !have(id)) continue;
    if ((fx.kind === 'combat' || fx.kind === 'both') && fighting && potFight(id, a) && potUseful(fx.buff, a)) drink(id, true);
    else if ((fx.kind === 'skill' || fx.kind === 'both') && !fighting && potSkill(id)) drink(id, true);
  }
}
let achT = 0, qT = 0;
function step() {
  pendingWarn = ''; gTick++;
  if (!quiet && ++achT >= 20) { achT = 0; checkAch(); }
  if (++qT >= 20) { qT = 0; questTick(); }
  wkTick();
  if (S.trav) { travelTick(); tickBuffs(); regen(); return; }
  if (!S.act && S.queue.length && !S.qHold) nextQueue();
  tickBuffs();
  const a = S.act;
  if (!a || a.s !== 'combat') regen();
  if (!a) return;
  if (a.s === 'combat') return combatTick();
  if (a.s === 'dungeoneering') return delveTick(a);
  if (a.s === 'farming' && (findA('farming', a.a) || {}).forage) return forageTick(a);
  if (a.s === 'thieving' && (findA('thieving', a.a) || {}).heist) return heistTick(a);
  if (a.s === 'agility' && (findA('agility', a.a) || {}).obs) return agiTick(a);
  if (gatherAct(a.s, findA(a.s, a.a))) return gatherTick(a);
  if (a.s === 'sailing' && a.a.startsWith('voyage')) return sailTick(a);
  const ac = findA(a.s, a.a);
  if (!ac || lvl(S.skills[a.s]) < ac.lv) return stop('You can no longer do that.');
  if (needTool(a.s)) return stop(needTool(a.s));
  if (a.s === 'smithing') {
    const H = S.heat;
    if (H.re > 0) { if (--H.re === 0) { H.v = SMITH.heatMax; msg('The metal glows white-hot again.', 'sys'); } dirty = true; return; }
  }
  if (ac.needBuilt && !builtOk(ac.needBuilt)) return stop(`You need to ${findA(a.s, ac.needBuilt).name.toLowerCase()} first.`);
  if (ac.stam && S.mine.rest > 0) { if (--S.mine.rest === 0) { S.mine.stam = maxStam(); msg('You catch your breath and get back to work.', 'sys'); } dirty = true; return; }
  a.p += SP * (a.s === 'smithing' ? strikeVal() : 1);
  if (a.s === 'smithing') sfx('strike');   // a light hammer tap on every strike; the finished piece gets the full clang
  if (a.s === 'smithing') {
    S.heat.v = Math.max(0, S.heat.v - SMITH.drain * furnaceDrain());
    dirty = true;
    if (S.heat.v < (S.heat.at || 35)) reheat(false);
  }
  const need = ac.pouch ? ac.ticks * (1 + MOULD.time * (pouchN() - 1)) : ac.ticks;
  if (a.p >= need) {
    a.p -= need; a.p0 = a.p; complete(ac, a.s);
    if (ac.stam && (S.mine.stam -= ac.stam) <= 0) { S.mine.stam = 0; S.mine.rest = restTicks(); msg('You run out of stamina and stop to catch your breath.', 'sys'); }
    if (S.act === a && ac.in && Object.entries(ac.in).some(([id, q]) => have(id) < q)) { a.p = 0; stop(`You've run out of ${Object.entries(ac.in).filter(([id, q]) => have(id) < q).map(([id]) => ITEMS[id].name.toLowerCase()).join(' and ')}.`); }
  }
}
const achHelp = () => ({
  L: k => lvl(S.skills[k]), total: () => total(), kills: () => Object.values(S.kills).reduce((n, x) => n + x, 0), killsOf: id => S.kills[id] || 0,
  depth: i => S.delve[i] || 0, maxDepth: () => Math.max(0, ...Object.values(S.delve)), logged: () => Object.keys(S.clog).filter(id => CLOG_IDS.has(id)).length,
  mode: () => S.mode, logTotal: CLOG_IDS.size, pets: () => Object.keys(S.pets).length, gold: () => S.bank.coins || 0, st: S.st,
  bankMax: () => Math.max(0, ...Object.entries(S.bank).filter(([k]) => k !== 'coins').map(([, q]) => q)), hour: () => new Date().getHours(), busy: () => !!S.act,
  quests: () => Object.keys(S.qdone).length, upgrades: () => Object.values(S.up).filter(t => t > 0).length, maxedUpgrades: () => Object.keys(S.up).filter(id => UPG[id] && S.up[id] >= UPG[id].tiers.length).length });
/* ---------- quests ---------- */
const qp = () => Object.keys(S.qdone).reduce((n, id) => n + (QUEST[id].reward.qp || 0), 0);
// What a quest needs before it can start: earlier quests, skill levels, quest points, total level (RuneScape style).
function qReqs(q) {
  const R = q.req || {}, out = [];
  for (const id of q.after || []) if (QUEST[id]) out.push({ ok: !!S.qdone[id], text: QUEST[id].name, kind: 'quest' });
  for (const [k, lv] of Object.entries(R.sk || {})) if (SKILLS[k]) out.push({ ok: lvl(S.skills[k]) >= lv, text: `${SKILLS[k].name} ${lv}`, kind: 'skill', have: lvl(S.skills[k]) });
  if (R.qp) out.push({ ok: qp() >= R.qp, text: `${R.qp} quest points`, kind: 'qp', have: qp() });
  if (R.total) out.push({ ok: total() >= R.total, text: `Total level ${fmt(R.total)}`, kind: 'total', have: total() });
  return out;
}
function qStatus(q) {
  if (S.qdone[q.id]) return 'done';
  if (S.quests[q.id]) return 'active';
  return qReqs(q).every(r => r.ok) ? 'ready' : 'locked';
}
const qStory = q => (S.prestN > 0 && q.echo) || q.story;   // after a Rekindling, some characters remember you
// baseline for a step when it begins (kills so far, ruin depth)
const stepBase = st => st.t === 'kill' ? S.kills[st.mon] || 0 : st.t === 'delve' ? S.delve[st.i] || 0 : 0;
function stepProg(st, b) {
  if (st.t === 'lv') return [Math.min(st.lv, lvl(S.skills[st.skill])), st.lv];
  if (st.t === 'total') return [Math.min(st.n, total()), st.n];
  if (st.t === 'kill') return [Math.min(st.n, (S.kills[st.mon] || 0) - b), st.n];
  if (st.t === 'delve') return [(S.delve[st.i] || 0) > b ? 1 : 0, 1];
  if (st.t === 'stat') return [Math.min(st.n, S.st[st.key] || 0), st.n];
  if (st.t === 'visit') return [S.loc === st.r && !S.trav ? 1 : 0, 1];
  if (st.t === 'talk') return [!st.r || (S.loc === st.r && !S.trav) ? 1 : 0, 1];
  const ks = Object.keys(st.items); return [ks.filter(id => have(id) >= st.items[id]).length, ks.length];
}
function questStart(id) {
  const q = QUEST[id]; if (qStatus(q) !== 'ready') return;
  if (QUEST_REGION[id] && S.loc !== QUEST_REGION[id]) return travel(QUEST_REGION[id], { quest: id });
  S.quests[id] = { s: 0, b: stepBase(q.steps[0]) }; jver++;
  msg(`Quest started: ${q.name}. ${qStory(q)}`, 'lvl'); questSay(q, q.steps[0]);
}
// a step can carry a line of dialogue, shown when the step begins and on the quest card
function questSay(q, st) { if (st && st.say) msg(`${st.who || q.giver}: “${st.say}”`, 'say'); }
function questAdvance(id, auto) {
  const q = QUEST[id], Q = S.quests[id]; if (!Q) return;
  const st = q.steps[Q.s], [c, n] = stepProg(st, Q.b);
  if (st.t === 'talk' && auto) return;   // talking is always the player's choice
  if (c < n) { if (!auto) { if (st.t === 'talk' && st.r && MAPR[st.r]) { msg(`${st.who || q.giver} is in ${MAPR[st.r].name}. You set off.`, 'sys'); travel(st.r); return; } msg(`Not yet: ${st.text}`, 'warn'); } return; }
  if (st.t === 'items') for (const [i, k] of Object.entries(st.items)) take(i, k);
  jver++; dirty = true;
  if (Q.s + 1 < q.steps.length) { Q.s++; Q.b = stepBase(q.steps[Q.s]); msg(`${q.name}: ${q.steps[Q.s].text}`, 'sys'); questSay(q, q.steps[Q.s]); return; }
  delete S.quests[id]; S.qdone[id] = 1;
  const r = q.reward;
  for (const [k, x] of Object.entries(r.xp || {})) gainXp(k, x);
  if (r.gold) giveRaw('coins', r.gold);
  for (const [i, k] of Object.entries(r.items || {})) bankAdd(i, k);
  sfx('quest'); msg(`Quest complete: ${q.name}! ${r.shard ? `You recover the Shard of ${r.shard} (${shardsHeld()}/12). ` : ''}${r.unlock ? `You can now train ${SKILLS[r.unlock].name}! ` : ''}${r.rekindle && !S.prestN ? 'You have learned the Rite of Rekindling. ' : ''}${r.perkText ? `Permanent reward: ${r.perkText}. ` : ''}(+${r.qp} quest point${r.qp > 1 ? 's' : ''})`, 'lvl');
  levelBanner(r.unlock || Object.keys(r.xp || { prayer: 0 })[0] || 'prayer', lvl(S.skills[r.unlock || Object.keys(r.xp || { prayer: 0 })[0] || 'prayer']));
  refreshSpeed();
}
// steps that don't hand in items finish by themselves
function questTick() { for (const id in S.quests) { const st = QUEST[id].steps[S.quests[id].s]; if (st.t !== 'items' && st.t !== 'talk') questAdvance(id, true); } }
const shardsHeld = () => QUESTS.filter(q => q.reward.shard && S.qdone[q.id]).length;
/* ---------- workers: one per skill, hired and upgraded on that skill's Worker tab ---------- */
// Each worker has a set of jobs switched on (w.en). They take turns: one job per cycle, skipping any they can't do right now.
// The Cultivation worker is different: it tends your plots (plants the crops you've switched on, harvests the moment they're grown,
// clears dead ones into the compost bin) and runs from processFarm, on real time like the crops.
// (function declarations are hoisted: merge() uses these while loading the save)
function wSkill(s) { return !!SKILLS[s] && !WORKER.skip.has(s) && wActs(s).length > 0; }
function wActs(s) {
  if (s === 'farming') return CROPS.map(cr => ({ id: cr.id, name: cr.name, lv: cr.lv, group: PATCH_TYPES[cr.type].name + 's', crop: cr }));
  return SKILLS[s].actions.filter(a => !a.once && !a.guild && !a.req && !a.bonfire && !a.forage && !a.needBuilt && (Object.keys(a.out || {}).length || a.loot));
}
function wFind(s, id) { return wActs(s).find(a => a.id === id); }
function wTierOf(lv) { return Math.max(0, TIERS.filter(t => t <= lv).length - 1); }
function wTiers(s) { return [...new Set(wActs(s).map(a => wTierOf(a.lv)))].sort((a, b) => a - b); }
function wName(s) { if (WORKER.names[s]) return WORKER.names[s]; const used = Object.values(WORKER.names), pool = HIRE_NAMES.filter(n => !used.includes(n)), rest = ORDER.filter(k => !WORKER.names[k] && wSkill(k)); return pool[rest.indexOf(s) % pool.length] || 'Worker'; }
function newWorker() { return { a: '', en: {}, on: 0, p: 0, made: 0, sp: 0, ha: 0, re: 0, tool: '', kit: {}, dep: '' }; }
const wRate = w => (WORKER.base + WORKER.speedStep * w.sp) * (1 + famFx('wk'));
const wPower = w => w.tool ? GATHER_TOOL.power(toolTier(w.tool)) : 0;
const wNeedsTool = s => !!GATHER[s] || s === 'farming';
const wThrift = s => !GATHER[s] && s !== 'farming' && wActs(s).some(a => a.in);      // crafting workers save materials instead of hauling doubles
const wOn = () => Object.values(S.wk).filter(w => w.on).length;
// workers that can work at once: 1, +1 for building the Bunkhouse, +1 per furnishing
const wCap = () => WORKER.capBase + (S.built.bunkhouse ? 1 : 0) + SKILLS.construction.actions.filter(a => a.bunk && a.id !== 'bunkhouse' && S.built[a.id]).length;
const wCapMax = () => WORKER.capBase + SKILLS.construction.actions.filter(a => a.bunk).length;
// why a worker can't do this job at all ('' if they can)
function wWhy(s, w, ac) {
  if (!ac) return 'Nothing switched on.';
  if (ac.star) return 'Workers cannot mine fallen stars.';
  const T = wTiers(s);
  if (wTierOf(ac.lv) > T[w.re]) return `Needs the Reach upgrade for level ${TIERS[wTierOf(ac.lv)]} work.`;
  if (lvl(S.skills[s]) < ac.lv) return `You need ${SKILLS[s].name} ${ac.lv} first.`;
  if (skillLock(s)) return skillLock(s);
  if (wNeedsTool(s) && !w.tool) return `Give them ${an(SKILLS[s].tool || SKILLS[s].patchTool || 'tool')} first.`;
  if (GATHER[s] && toolTier(w.tool) < needTier(ac)) return `Their ${ITEMS[w.tool].name.toLowerCase()} is too weak for this.`;
  if (ac.needItem && !w.kit[ac.needItem]) return `Give them ${an(ITEMS[ac.needItem].name.toLowerCase())} for this.`;
  return '';
}
const boxed = s => !!GATHER[s] || s === 'smithing';
const outNeed = ac => Object.values(ac.out).reduce((n, q) => n + maxQ(q), 0) + (ac.loot ? 1 : 0);
// why they can't do it right now (adds missing materials and a full bank to wWhy)
function wBlock(s, w, ac) {
  const why = wWhy(s, w, ac); if (why) return why;
  if (ac.crop) return '';
  if (ac.in && Object.entries(ac.in).some(([id, q]) => have(id) < q)) return `out of ${Object.entries(ac.in).filter(([id, q]) => have(id) < q).map(([id]) => ITEMS[id].name.toLowerCase()).join(' and ')}.`;
  return wRoom(s, w, ac);
}
// Where a worker puts what they make: their skill's storage box (when one is built and chosen) or your bank.
// Either way they stop when it's full: the box at its capacity (unless it's set to sell what doesn't fit), the bank at a stack limit.
const wHasBox = s => boxed(s) && boxCap(s) > 0;
const wToBox = (s, w) => wHasBox(s) && w.dep !== 'bank';
const wBoxName = s => s === 'smithing' ? 'furnace' : 'storage box';
function wRoom(s, w, ac, mult = 1) {   // '' or why there's no room for `mult` lots of this job's output
  if (!wToBox(s, w)) return outRoom(ac.out, mult, ac.in);
  const rest = {}; let need = ac.loot ? mult : 0;
  for (const [id, q] of Object.entries(ac.out)) { if (boxAllows(s, id)) need += maxQ(q) * mult; else rest[id] = q; }
  if (need && boxFree(s) < need && !S.boxSell[s]) return `the ${wBoxName(s)} is full (${fmt(boxUsed(s))}/${fmt(boxCap(s))}). Empty it, upgrade it, or switch them to your bank.`;
  return Object.keys(rest).length ? outRoom(rest, mult, ac.in) : '';
}
const wOnList = (s, w) => wActs(s).filter(a => w.en[a.id]);
// the next job after `from` (in list order) they can do right now
function wNext(s, w, from) { const L = wOnList(s, w); if (!L.length) return null; const i = L.findIndex(a => a.id === from); for (let k = 1; k <= L.length; k++) { const a = L[(i + k + L.length) % L.length]; if (!wBlock(s, w, a)) return a; } return null; }
const wTicks = (s, w, ac) => GATHER[s] && !ac.in ? rockDur(ac) / (wPower(w) * wRate(w) * (((s === 'hunter' ? null : dTx(s, ac)) || {}).speed || 1)) : Math.max(1, ac.ticks) / wRate(w);
const outAvg = ac => ac.loot ? 1 : Object.values(ac.out).reduce((n, q) => n + (Array.isArray(q) ? (q[0] + q[1]) / 2 : q), 0);
const wPerHour = (s, w, ac) => 3600e3 / (wTicks(s, w, ac) * TICK) * outAvg(ac) * (ac.in ? 1 : 1 + WORKER.haulStep * w.ha);
function wStop(s, w, why) { w.on = 0; stopWarn(`${wName(s)} (${SKILLS[s].name}) stopped: ${why}`); }
function wkTick() {
  let on = 0; const cap = wCap();
  for (const s in S.wk) {
    const w = S.wk[s]; if (!w.on) continue;
    if (++on > cap) { wStop(s, w, cap ? 'your Bunkhouse has no room for more workers.' : 'workers need a Bunkhouse (Building) to live in.'); continue; }
    if (s === 'farming') { if (!w.tool) wStop(s, w, `give them ${an(SKILLS.farming.patchTool || 'trowel')} first.`); else if (!wOnList(s, w).length) wStop(s, w, 'no crops switched on.'); continue; }
    let ac = findA(s, w.a);
    if (!ac || !w.en[w.a] || wBlock(s, w, ac)) {
      const nx = wNext(s, w, w.a);
      if (!nx) { const L = wOnList(s, w); wStop(s, w, L.length ? `${L[0].name}: ${wBlock(s, w, L[0])}` : 'no jobs switched on.'); continue; }
      ac = nx; w.a = nx.id; w.p = 0;
    }
    if ((w.p += 1) < wTicks(s, w, ac)) continue;
    w.p = 0;
    const failed = !GATHER[s] && Math.random() < failChance(ac, lvl(S.skills[s]));
    const keep = ac.in && Math.random() < WORKER.thriftStep * w.ha;
    if (ac.in && !keep && !(failed && ac.failKeep)) for (const [id, q] of Object.entries(ac.in)) take(id, q);
    if (!failed) {
      let n = !ac.in && Math.random() < WORKER.haulStep * w.ha ? 2 : 1;
      if (n === 2 && wRoom(s, w, ac, 2)) n = 1;      // no room for the double
      if (wToBox(s, w)) routeBox = s;
      try { const OUT = dOut(s, ac); for (let i = 0; i < n; i++) { for (const [id, q] of Object.entries(OUT)) give(id, rollQ(q)); if (ac.loot) give(rollLoot(ac.loot)[0], 1); if (ac.by) rollBy(ac, .5); } } finally { routeBox = null; }
      w.made += n;
    } else if (ac.failOut) for (const [id, q] of Object.entries(ac.failOut)) give(id, q);
    const nx = wNext(s, w, ac.id); if (nx) w.a = nx.id;     // take turns between the jobs that are on
    dirty = true;
  }
}
function wkStart(s, w) {
  const L = wOnList(s, w);
  if (!L.length) return msg(`Switch on at least one job for ${wName(s)} first.`, 'warn');
  if (wNeedsTool(s) && !w.tool) return msg(wWhy(s, w, L[0]), 'warn');
  if (s !== 'farming' && !wNext(s, w, w.a)) return msg(`${wName(s)} can't do any of the jobs that are on: ${L[0].name}: ${wBlock(s, w, L[0])}`, 'warn');
  if (!wCap()) return msg(`Workers need somewhere to live: build the Bunkhouse (Building, level 1) first.`, 'warn');
  if (wOn() >= wCap()) return msg(`Your Bunkhouse only has room for ${wCap()} worker${wCap() > 1 ? 's' : ''} at a time. Pause another worker, or build and furnish the Bunkhouse (Building).`, 'warn');
  w.on = 1; w.p = 0; w.since = Date.now(); if (s === 'farming') processFarm(Date.now()); return true;
}
function wkDo(s, op, arg) {
  const w = S.wk[s], nm = wName(s);
  const pay = (g, what) => { if (have('coins') < g) { msg(`You need ${fmt(g)} gold for that.`, 'warn'); return false; } take('coins', g); msg(what, 'sys'); return true; };
  if (op === 'hire') { if (w || !wSkill(s)) return; if (pay(WORKER.hire, `You hire ${nm} for ${SKILLS[s].name}. ${wNeedsTool(s) ? `Give them ${an(SKILLS[s].tool || 'trowel')}, then switch` : 'Switch'} on the jobs they should do.`)) S.wk[s] = newWorker(); }
  else if (op === 'open') { S.tab = 'skills'; S.view = s; uiG[s] = 'Worker'; if (s === 'farming') uiG['farming:sec'] = 'Worker'; }
  else if (op === 'openb') { S.tab = 'skills'; S.view = 'construction'; uiG.construction = 'Bunkhouse'; }
  else if (!w) return;
  else if (op === 'sp') { if (w.sp < WORKER.speedMax && pay(WORKER.speedCost(w.sp), `${nm} works faster.`)) w.sp++; }
  else if (op === 'ha') { if (w.ha < WORKER.haulMax && pay(WORKER.haulCost(w.ha), wThrift(s) ? `${nm} wastes less.` : `${nm} hauls more.`)) w.ha++; }
  else if (op === 're') { const T = wTiers(s), nx = T[w.re + 1]; if (nx == null) return; const lv = TIERS[nx]; if (lvl(S.skills[s]) < lv) return msg(`You need ${SKILLS[s].name} ${lv} before you can teach ${nm} level ${lv} work.`, 'warn'); if (pay(WORKER.reachCost(lv), `${nm} can now do level ${lv} work.`)) w.re++; }
  else if (op === 'tool') { if (!((S.bank[arg] || 0) > 0)) return; take(arg, 1); if (w.tool) give(w.tool, 1); w.tool = arg; msg(`You give ${nm} your ${ITEMS[arg].name.toLowerCase()}.`, 'sys'); }
  else if (op === 'untool') { if (!w.tool) return; give(w.tool, 1); msg(`${nm} hands back the ${ITEMS[w.tool].name.toLowerCase()}.`, 'sys'); w.tool = ''; w.on = 0; }
  else if (op === 'kit') { if (w.kit[arg] || !((S.bank[arg] || 0) > 0)) return; take(arg, 1); w.kit[arg] = 1; msg(`You give ${nm} your ${ITEMS[arg].name.toLowerCase()}.`, 'sys'); }
  else if (op === 'unkit') { if (!w.kit[arg]) return; give(arg, 1); delete w.kit[arg]; msg(`${nm} hands back the ${ITEMS[arg].name.toLowerCase()}.`, 'sys'); }
  else if (op === 'a') { const a = wFind(s, arg); if (!a) return; if (w.en[arg]) delete w.en[arg]; else { const why = wWhy(s, w, a); if (why && !/^Give them/.test(why)) return msg(why, 'warn'); w.en[arg] = 1; } if (w.on && !wOnList(s, w).length) { w.on = 0; msg(`${nm} has nothing to do and takes a break.`, 'sys'); } }
  else if (op === 'all') { for (const a of wActs(s)) { const why = wWhy(s, w, a); if (!why || /^Give them/.test(why)) w.en[a.id] = 1; } }
  else if (op === 'none') { w.en = {}; if (w.on) { w.on = 0; msg(`${nm} has nothing to do and takes a break.`, 'sys'); } }
  else if (op === 'dep') { if (arg === 'box' && !wHasBox(s)) return msg(s === 'smithing' ? 'Build a furnace with storage first.' : `Build a storage box for ${SKILLS[s].name} first (Open storage).`, 'warn'); w.dep = arg === 'bank' ? 'bank' : ''; msg(`${nm} will put everything in ${w.dep === 'bank' ? 'your bank' : `the ${wBoxName(s)}`}.`, 'sys'); }
  else if (op === 'go') { if (w.on) { w.on = 0; msg(`${nm} takes a break.`, 'sys'); } else if (wkStart(s, w)) msg(`${nm} gets to work.`, 'sys'); }
  jver++;
}
function wStatus(s, w) {
  const L = wOnList(s, w);
  if (s === 'farming') return w.on ? `<span class="good">Tending your plots</span> · ${L.length} crop${L.length === 1 ? '' : 's'} on` : `Paused · ${L.length} crop${L.length === 1 ? '' : 's'} on`;
  const ac = findA(s, w.a);
  if (w.on && ac) return `<span class="good">Working: ${esc(ac.name)}</span>${L.length > 1 ? ` · taking turns between ${L.length} jobs` : ` · about ${fmt(Math.round(wPerHour(s, w, ac)))} an hour`}`;
  return L.length ? `Paused · ${L.length} job${L.length === 1 ? '' : 's'} on` : 'No jobs on yet';
}
function workerHtml(s) {
  const w = S.wk[s], nm = wName(s), sk = SKILLS[s], gat = !!GATHER[s], farm = s === 'farming', toolName = sk.tool || 'trowel';
  const capLine = wCap() ? `<span class="dim">Bunkhouse: ${wOn()}/${wCap()} working${wCap() < wCapMax() ? ' (furnish the Bunkhouse in Building for more)' : ''}.</span>` : `<span style="color:#ff9a7a">Workers need a Bunkhouse to live in: build it in Building (level 1) before they can work.</span>`;
  if (!w) return `<p class="info">${nm} can ${farm ? 'tend your plots: planting the crops you choose, harvesting them the moment they\'re grown and clearing dead ones' : `${gat ? 'gather' : 'work'} ${sk.name} for you`} while you do something else, offline too. Workers are slower than you, earn no xp and never find rare drops${wNeedsTool(s) ? `. They need their own ${toolName}${gat ? ' (and fishing gear where a spot needs it)' : ''}` : ''}${farm ? ', and use seeds from your bank' : gat ? '' : ', and use materials from your bank'}. You choose which jobs they do; they start on the easiest work only: upgrade them to reach further. ${capLine}</p>
    <div class="btns"><button class="btn" data-wk="hire" data-ws="${s}" ${have('coins') >= WORKER.hire ? '' : 'aria-disabled="true"'}>Hire ${nm} <small>${fmt(WORKER.hire)} gold</small></button></div>`;
  const T = wTiers(s), reachLv = TIERS[T[w.re]], nx = T[w.re + 1], nxLv = nx == null ? null : TIERS[nx];
  const tools = wNeedsTool(s) ? TOOLS.filter(id => ITEMS[id].tool.skill === s && (S.bank[id] || 0) > 0).sort((a, b) => ITEMS[b].tool.lv - ITEMS[a].tool.lv) : [];
  const kits = KIT.filter(id => wActs(s).some(a => a.needItem === id));
  const row = (lbl, has, next, cost, op, ok) => `<div class="wrow"><span><b>${lbl}</b> <small class="dim">${has}</small></span><span class="dim">${next}</span>${cost == null ? '<span class="dim">Max</span>' : `<button class="btn mini" data-wk="${op}" data-ws="${s}" ${ok && have('coins') >= cost ? '' : 'aria-disabled="true"'}>${fmt(cost)} gold</button>`}</div>`;
  const thr = wThrift(s), hs = thr ? WORKER.thriftStep : WORKER.haulStep;
  const acts = wActs(s).filter(a => wTierOf(a.lv) <= (nx == null ? 99 : nx)).sort((a, b) => a.lv - b.lv);
  const btn = a => { const r = wWhy(s, w, a), lock = r && !/^Give them/.test(r), on = !!w.en[a.id], cur = w.on && w.a === a.id && !farm;
    return `<button class="btn mini wj${on ? ' on' : ''}" role="switch" aria-checked="${on}" data-wk="a" data-ws="${s}" data-wa="${a.id}" ${lock ? `title="${esc(r)}" aria-disabled="true"` : ''}>${on ? '✓ ' : ''}${esc(a.name)}${cur ? ' <i class="good">●</i>' : ''} <small>lv ${a.lv}${lock ? ' · ' + esc(r.replace(/\.$/, '')) : farm ? ` · ${a.crop.grow}m to grow` : ` · ~${fmt(Math.round(wPerHour(s, w, a)))}/h`}</small></button>`; };
  const shown = uiAQ && s === S.view ? acts.filter(a => a.name.toLowerCase().includes(uiAQ)) : acts;
  const groups = [...new Set(shown.map(a => a.group || ''))], fold = shown.length > 24 && !(uiAQ && s === S.view);   // long lists: one group open at a time
  const list = groups.length > 1 && shown.length > 6 ? groups.map(g => { const ga = shown.filter(a => (a.group || '') === g), nOn = ga.filter(a => w.en[a.id]).length, open = !fold || uiWG[s] === g;
    return `<div class="wgrp">${fold ? `<button class="btn mini wgh" data-wg="${esc(g)}" data-ws="${s}" aria-expanded="${open}">${open ? '▾' : '▸'} ${esc(g || 'Other')} <small>${nOn}/${ga.length} on</small></button>` : `<small class="dim">${esc(g || 'Other')}</small>`}${open ? `<div class="wspots">${ga.map(btn).join('')}</div>` : ''}</div>`; }).join('')
    : shown.length ? `<div class="wspots">${shown.map(btn).join('')}</div>` : '<p class="dim">No jobs match your search.</p>';
  return `<p class="info"><b>${nm}</b> · ${wStatus(s, w)} · ${farm ? 'harvested' : 'made'} ${fmt(w.made)}. No xp, no rare drops. ${capLine}</p>
    <div class="btns"><button class="btn mini" data-wk="go" data-ws="${s}">${w.on ? 'Pause' : 'Start work'}</button>
      ${w.tool ? `<button class="btn mini" data-wk="untool" data-ws="${s}" data-item="${w.tool}">Take back ${esc(ITEMS[w.tool].name.toLowerCase())}</button>` : ''}
      ${tools.filter(id => !w.tool || ITEMS[id].tool.lv > ITEMS[w.tool].tool.lv).slice(0, 3).map(id => `<button class="btn mini" data-wk="tool" data-ws="${s}" data-wa="${id}" data-item="${id}">Give ${esc(ITEMS[id].name.toLowerCase())}</button>`).join('')}
      ${kits.map(id => w.kit[id] ? `<button class="btn mini" data-wk="unkit" data-ws="${s}" data-wa="${id}" data-item="${id}">Take back ${esc(ITEMS[id].name.toLowerCase())}</button>` : (S.bank[id] || 0) > 0 ? `<button class="btn mini" data-wk="kit" data-ws="${s}" data-wa="${id}" data-item="${id}">Give ${esc(ITEMS[id].name.toLowerCase())}</button>` : '').join('')}</div>
    ${wNeedsTool(s) ? `<p class="dim" style="margin:2px 0">Tool: ${w.tool ? `${esc(ITEMS[w.tool].name)}${gat ? ` (power ${wPower(w)})` : ''}` : `<span style="color:#ff9a7a">none: give them ${an(toolName)} from your bank</span>`}${kits.length ? ` · Gear: ${kits.filter(id => w.kit[id]).map(id => esc(ITEMS[id].name.toLowerCase())).join(', ') || 'none'}` : ''}</p>` : ''}
    ${boxed(s) ? (() => { const hb = wHasBox(s), tb = wToBox(s, w), bn = wBoxName(s), Bn = bn[0].toUpperCase() + bn.slice(1);
      return `<div class="wdep"><span class="lab">Deposit into</span><span class="styles" role="group" aria-label="Deposit into"><button data-wk="dep" data-ws="${s}" data-wa="box" aria-pressed="${tb}" ${hb ? '' : 'aria-disabled="true"'}>${Bn}<small>${hb ? `${fmt(boxUsed(s))}/${fmt(boxCap(s))}` : 'not built yet'}</small></button><button data-wk="dep" data-ws="${s}" data-wa="bank" aria-pressed="${!tb}">Bank<small>stack limit ${fmt(stackCap(Object.keys((wOnList(s, w)[0] || wActs(s)[0] || { out: {} }).out || {})[0] || 'coins'))}</small></button></span>
        <span class="dim">${tb ? `They pause when the ${bn} is full${S.boxSell[s] ? ' (yours is set to sell what doesn\'t fit, so they keep going)' : ''}.${s === 'smithing' ? ' Anything the furnace can\'t hold goes to your bank.' : ''}` : 'They pause when a stack reaches your bank\'s limit, or the bank has no free slot.'}</span></div>`; })() : ''}
    <h5 class="wh">Upgrades</h5>
    <div class="wshop">
      ${row('Speed', `${w.sp}/${WORKER.speedMax}`, farm ? `replants ${dur(FARM.workTicks / wRate(w) * TICK)} after a harvest${w.sp < WORKER.speedMax ? ` → ${dur(FARM.workTicks / (wRate(w) + WORKER.speedStep) * TICK)}` : ''}` : `${Math.round(wRate(w) * 100)}% of your speed${w.sp < WORKER.speedMax ? ` → ${Math.round((wRate(w) + WORKER.speedStep) * 100)}%` : ''}`, w.sp < WORKER.speedMax ? WORKER.speedCost(w.sp) : null, 'sp', 1)}
      ${row(thr ? 'Thrift' : 'Haul', `${w.ha}/${WORKER.haulMax}`, `${Math.round(hs * w.ha * 100)}% chance ${thr ? 'to keep the materials' : farm ? 'of a double harvest' : 'of a double'}${w.ha < WORKER.haulMax ? ` → ${Math.round(hs * (w.ha + 1) * 100)}%` : ''}`, w.ha < WORKER.haulMax ? WORKER.haulCost(w.ha) : null, 'ha', 1)}
      ${row('Reach', `level ${reachLv}`, nxLv ? `next: level ${nxLv} ${farm ? 'crops' : 'work'}${lvl(S.skills[s]) < nxLv ? ` (you need ${sk.name} ${nxLv})` : ''}` : 'everything', nxLv ? WORKER.reachCost(nxLv) : null, 're', nxLv && lvl(S.skills[s]) >= nxLv)}
    </div>
    <h5 class="wh">${farm ? 'Crops' : gat ? 'Spots' : 'Jobs'} <small class="dim">tap to switch on or off${farm ? ': they plant the best crop that\'s on (and you have seeds for) in each empty plot' : ': they take turns between the ones that are on'}</small> <button class="btn mini" data-wk="all" data-ws="${s}">All</button> <button class="btn mini" data-wk="none" data-ws="${s}">None</button></h5>
    ${list}`;
}
// a warning that matters even offline (shown in the welcome-back report)
function stopWarn(t) { msg(t, 'warn'); if (quiet) lastStop = t; }
/* ---------- action queue ---------- */
function nextQueue() {
  for (let tries = S.queue.length; tries > 0 && !S.act && S.queue.length; tries--) {
    const q = S.queue.shift(); start(q.s, q.a);
    if (S.act) { S.act.qn = q.n || 0; if (!quiet) msg(`Queue: ${findA(q.s, q.a).name}${q.n ? ` × ${fmt(q.n)}` : ' until you run out'}.`, 'sys'); }
  }
  dirty = true;
}
function queueDone() { const a = S.act; if (a && a.qn && --a.qn <= 0) { stop(); msg('Queued task finished.', 'sys'); return true; } return false; }
/* ---------- save backups ---------- */
const BAK = 'runestone-idle-bak';
const backups = () => { try { return JSON.parse(localStorage.getItem(BAK)) || []; } catch (err) { return []; } };
function backup(force) { try { const b = backups(); if (!force && b[0] && Date.now() - b[0].t < 300000) return; b.unshift({ t: Date.now(), tl: total(), d: enc(S) }); localStorage.setItem(BAK, JSON.stringify(b.slice(0, 6))); } catch (err) {} }
function checkChallenges() {
  for (const r of MAP_REGIONS) CHALLENGES[r.id].forEach((T, t) => {
    const k = r.id + ':' + t; if (S.chal[k] || (t > 0 && !S.chal[r.id + ':' + (t - 1)])) return;
    let ok = false; try { ok = T.tasks.every(x => x.test()); } catch (err) {} if (!ok) return;
    S.chal[k] = 1; if (T.reward.gold) giveRaw('coins', T.reward.gold); for (const [i, q] of Object.entries(T.reward.items || {})) bankAdd(i, q);
    perkCache = {}; refreshSpeed(); jver++; dirty = true;
    msg(`${r.name} ${CHAL_TIERS[t]} challenges complete! ${T.reward.gold ? fmt(T.reward.gold) + ' gold. ' : ''}Permanent reward: ${T.reward.text}.`, 'lvl');
  });
}
function checkAch() {
  checkChallenges(); guideTick();
  { const r = clogRank(); if (lastClogRank >= 0 && r > lastClogRank) { const x = CLOG_RANKS[r - 1]; msg(`Collection log rank: ${x[1]}! Permanent reward: ${x[3]}. You can now take the title "the ${x[1]}" (Options).`, 'lvl'); sfx('level'); perkCache = {}; jver++; } lastClogRank = r; }
  const A = achHelp(), before = achPts(); let got = 0;
  for (const a of ACHIEVEMENTS) if (!S.ach[a.id]) { let ok = false; try { ok = a.test(A); } catch (err) {} if (ok) { S.ach[a.id] = Date.now(); if (DESK) DESK.achieve(a.id); got++; msg(`Achievement unlocked: ${a.name} (+${a.pts} points). ${a.desc}`, 'lvl'); } }
  if (!got) return;
  const after = achPts(); jver++; refreshSpeed(); dirty = true;
  for (const r of ACH_REWARDS) if (before < r[0] && after >= r[0]) msg(`${r[0]} achievement points! Permanent reward: ${r[2]}.`, 'lvl');
}
/* ---------- prestige ---------- */
const prestBase = () => Math.max(PRESTIGE.total, S.prestBest || 0);   // total level your earlier prestiges already paid for
const prestGain = (tl = total()) => Math.floor(Math.max(0, PRESTIGE.renownAt(tl) - PRESTIGE.renownAt(prestBase())) * (1 + PRESTIGE.perShard * shardsHeld()));
const keeperRank = (n = S.prestN) => !n ? '' : KEEPER_RANKS[Math.min(n, KEEPER_RANKS.length - 1)] + (n >= KEEPER_RANKS.length ? ' ' + romanN(n - KEEPER_RANKS.length + 2) : '');
const romanN = n => [['M',1000],['CM',900],['D',500],['CD',400],['C',100],['XC',90],['L',50],['XL',40],['X',10],['IX',9],['V',5],['IV',4],['I',1]].reduce((s, [r, v]) => { while (n >= v) { s += r; n -= v; } return s; }, '');
const prestOk = () => rekindleKnown() && total() > prestBase() && prestGain() > 0;
const rekindleKnown = () => S.prestN > 0 || QUESTS.some(q => q.reward.rekindle && S.qdone[q.id]);   // Cael teaches the rite in the story; a keeper remembers it after that
const shopBought = () => Object.values(S.rshop).reduce((a, b) => a + b, 0);
const PRESTIGE_THREADS = .25;   // share of the threads in your thread pouch that survive a prestige (they count as found)
function prestige() {
  if (!rekindleKnown()) return msg('You do not know the Rite of Rekindling yet. The Hooded Stranger teaches it in chapter 13 of the main story.', 'warn');
  if (!prestOk()) return msg(S.prestBest ? `Beat your best Rekindling total of ${fmt(prestBase())} to earn more Runemarks.` : `You need a total level above ${PRESTIGE.total} to rekindle the stone.`, 'warn');
  backup(true);
  const kept = Object.fromEntries(Object.entries(S.xk.th).map(([k, n]) => [k, Math.floor(n * PRESTIGE_THREADS)]).filter(([, n]) => n > 0));
  const gain = prestGain(), keep = { xk: { th: { ...kept }, fd: { ...kept }, x: {}, f: {} }, renown: S.renown + gain, renownAll: S.renownAll + gain, prestN: S.prestN + 1, prestBest: Math.max(S.prestBest || 0, total()), rshop: S.rshop, ach: S.ach, clog: S.clog, pets: S.pets, opt: S.opt };
  S = Object.assign(fresh(), keep);
  for (const id in S.rshop) if (RSHOP[id] && RSHOP[id].start) for (const [i, q] of Object.entries(RSHOP[id].start(S.rshop[id]))) S.bank[i] = (S.bank[i] || 0) + q;
  S.view = 'prestige';
  reboot(`You rekindle the Runestone for the ${ordinal(S.prestN)} time and gain ${gain} Runemarks. The stone flares, the Hollow falls back, and the shards scatter again. A new age begins: you are now ${keeperRank()}. Your Keepers' Vault bonuses carry on${Object.keys(kept).length ? `, and a quarter of the threads in your thread pouch (${fmt(Object.values(kept).reduce((n, v) => n + v, 0))}) stay with you` : ''}.`);
  checkAch();
}
const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
function buyRenown(id) {
  const x = RSHOP[id], have = S.rshop[id] || 0; if (!x || have >= x.max) return;
  const cost = renownCost(x, have, shopBought()); if (S.renown < cost) return msg(`You need ${cost} Runemarks for that.`, 'warn');
  S.renown -= cost; S.rshop[id] = have + 1; refreshSpeed(); jver++;
  msg(`${x.name} is now rank ${have + 1}: ${x.desc(have + 1)}.`, 'lvl');
}
/* ---------- world map and travel ---------- */
const travelTicks = (from, to) => { const a = MAPR[from], b = MAPR[to]; return Math.max(5, Math.round(Math.hypot(a.x - b.x, a.y - b.y) * TRAVEL.perUnit / TRAVEL.speed(lvl(S.skills.agility), maxStam()) / (1 + famFx('trav')) * (1 - regiLv('speed') * ATH.regi.speed.per))); };
const here = r => S.loc === r && !S.trav;
// Head to a region. `then` runs on arrival: { fight: monsterId } | { act: [skill, action] } | { quest: id }
function travel(to, then) {
  if (!MAPR[to]) return;
  if (atSea()) return msg('Your ship is at sea. Bring it home before you travel.', 'warn');
  if (S.trav && S.trav.to === to) { if (then) S.trav.then = then; return; }
  if (S.loc === to && !S.trav) { arrive(then); return; }
  if (S.opt.autoTele && to !== S.loc && !teleWhy(to)) { teleport(to, then); return; }
  if (S.act) stop();
  const from = S.trav ? S.trav.to : S.loc, t = travelTicks(from, to);
  S.trav = { to, from, left: t, total: t, then: then || null }; refreshSpeed();
  msg(`You set off for ${MAPR[to].name} (${dur(t * TICK)}).`, 'sys'); dirty = true; jver++;
}
// Magic teleports: any region at once, for runes (an elemental staff supplies its own). Auto-teleport (on the map) uses them for every trip you can afford.
const teleTier = to => MAPR[to].tiers[0];
const teleLv = to => TIERS[teleTier(to)];
const teleCost = to => { const r = TELEPORT.rune(teleTier(to)), c = { wind_rune: TELEPORT.wind }; c[r] = (c[r] || 0) + TELEPORT.n; return c; };
const teleWhy = to => Lv('magic') < teleLv(to) ? `Teleporting to ${MAPR[to].name} needs ${SKILLS.magic.name} ${teleLv(to)}.` : Object.entries(teleCost(to)).filter(([r, q]) => !runeFree(r) && have(r) < q).map(([r, q]) => `${q} ${ITEMS[r].name.toLowerCase()}s`).join(' and ').replace(/^(.+)$/, 'You need $1 to teleport.');
function teleport(to, then) {
  const why = teleWhy(to); if (why) { msg(why, 'warn'); return false; }
  if (atSea()) { msg('Your ship is at sea. Bring it home before you teleport.', 'warn'); return false; }
  for (const [r, q] of Object.entries(teleCost(to))) if (!runeFree(r)) take(r, q);
  if (S.act) stop();
  S.trav = null; S.loc = to; S.seen[to] = 1; gainXp('magic', TELEPORT.xp(teleTier(to))); S.st.teles = (S.st.teles || 0) + 1;
  msg(`You teleport to ${MAPR[to].name}.`, 'gain'); refreshSpeed(); dirty = true; jver++;
  arrive(then); return true;
}
function arrive(then) {
  if (then && then.fight) startFight(then.fight);
  else if (then && then.act) start(then.act[0], then.act[1]);
  else if (then && then.quest) questStart(then.quest);
}
function travelTick() {
  const T = S.trav; if (--T.left > 0) return;
  S.trav = null; S.loc = T.to; S.seen[T.to] = 1; dirty = true; jver++; refreshSpeed();
  msg(`You arrive in ${MAPR[T.to].name}.`, 'gain');
  arrive(T.then);
}
function regionLoot(add) { const R = MAPR[S.loc]; if (R) for (const [id, ch, q] of R.loot) if (Math.random() < ch * (1 + buff('rare') + perk('rare'))) add(id, rollQ(q)); }
/* ---------- market ---------- */
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 100000) / 100000; };
const mSlot = (t = Date.now()) => Math.floor(t / MARKET.period);
const mCatMap = {}; const mCat = id => mCatMap[id] || (mCatMap[id] = MARKET_CATS.find(([, , f]) => f(ITEMS[id]))[0]);
// the news: every MARKET.news slots one category (or none) is pushed up or down
function mNews(slot = mSlot()) { const w = Math.floor(slot / MARKET.news), k = Math.floor(hash('news' + w) * (MARKET_CATS.length + 1)), c = MARKET_CATS[k];
  return c && c[0] !== 'other' ? { cat: c[0], name: c[1], dir: hash('dir' + w) > .5 ? 1 : -1, left: ((w + 1) * MARKET.news - slot) * MARKET.period - Date.now() % MARKET.period } : null; }
function mMult(id, slot = mSlot()) {
  const ph = hash(id) * Math.PI * 2, long = Math.sin(slot / (18 + hash(id + 'p') * 30) * Math.PI * 2 + ph), short = Math.sin(slot / (5 + hash(id + 'q') * 6) * Math.PI * 2 + ph * 1.7), n = hash(id + ':' + slot) * 2 - 1;
  const nw = mNews(slot), w = .5 + .5 * (.6 * long + .25 * short + .15 * n) + (nw && nw.cat === mCat(id) ? nw.dir * MARKET.newsAmt : 0);
  return MARKET.lo + (MARKET.hi - MARKET.lo) * Math.min(1, Math.max(0, w));
}
const mPrice = (id, slot) => Math.max(1, Math.round(ITEMS[id].value * mMult(id, slot)));
const mTax = gold => Math.ceil(gold * MARKET.tax);
const mBuyP = (id, slot) => mPrice(id, slot), mSellP = (id, slot) => mPrice(id, slot);
const mLimit = id => Math.max(MARKET.limMin, Math.min(MARKET.limMax, Math.round(MARKET.limGold / ITEMS[id].value)));
function mLimLeft(id) { const L = S.mk.lim[id]; if (L && Date.now() - L[0] >= MARKET.limWin) delete S.mk.lim[id]; return mLimit(id) - ((S.mk.lim[id] || [0, 0])[1]); }
const mLimReset = id => S.mk.lim[id] ? Math.max(0, S.mk.lim[id][0] + MARKET.limWin - Date.now()) : 0;
function mLimUse(id, q) { if (!S.mk.lim[id]) S.mk.lim[id] = [Date.now(), 0]; S.mk.lim[id][1] += q; }
function mPosBuy(id, q, cost) { const P = S.mk.pos[id] || (S.mk.pos[id] = { q: 0, cost: 0 }); P.q += q; P.cost += cost; }
function mPosSell(id, q, got) { const P = S.mk.pos[id]; if (!P || P.q <= 0) return; const k = Math.min(q, P.q), basis = P.cost * k / P.q; S.mk.pl += Math.round(got * k / q - basis); P.q -= k; P.cost -= basis; if (P.q <= 0) delete S.mk.pos[id]; }
// every trade returns { ok, text } so the ticket can say plainly what happened
function mBuy(id, q) {
  if (S.mode) return { ok: false, text: `As a ${MODES[S.mode].name} you make your own way: you can sell at the Market, but not buy.` };
  q = Math.floor(q); if (!(q > 0)) return { ok: false, text: 'Enter how many to buy.' };
  const p = mPrice(id), sub = p * q, cost = sub + mTax(sub);
  if (q > mLimLeft(id)) return { ok: false, text: mLimLeft(id) > 0 ? `Only ${fmt(mLimLeft(id))} more ${ITEMS[id].name.toLowerCase()} can be bought for now (the buy limit resets in ${dur(mLimReset(id))}).` : `You have hit the buy limit for ${ITEMS[id].name.toLowerCase()}. It resets in ${dur(mLimReset(id))}.` };
  if (have('coins') < cost) return { ok: false, text: `Not enough gold: this costs ${fmt(cost)} and you have ${fmt(have('coins'))}.` };
  if (stackCap(id) - (S.bank[id] || 0) < q || (!S.bank[id] && bankFull())) return { ok: false, text: noRoom(id) || "Your bank can't hold that many." };
  take('coins', cost); giveRaw(id, q); mLimUse(id, q); mPosBuy(id, q, cost); S.mk.tax += cost - sub; S.st.mkTrades = (S.st.mkTrades || 0) + 1; mver++;
  const text = `Bought ${fmt(q)} × ${ITEMS[id].name} at ${fmt(p)} each: ${fmt(cost)} gold (${fmt(cost - sub)} tax).`; msg(text, 'sys'); sfx('coin'); return { ok: true, text };
}
function mSell(id, q) {
  q = Math.floor(q); if (!(q > 0)) return { ok: false, text: 'Enter how many to sell.' };
  if ((S.bank[id] || 0) < q) return { ok: false, text: `You only have ${fmt(S.bank[id] || 0)} ${ITEMS[id].name.toLowerCase()} in your bank.` };
  const p = mPrice(id), sub = p * q, got = sub - mTax(sub);
  take(id, q); giveRaw('coins', got); mPosSell(id, q, got); S.mk.tax += sub - got; S.st.mkTrades = (S.st.mkTrades || 0) + 1; S.st.mkEarned = (S.st.mkEarned || 0) + got; mver++;
  const text = `Sold ${fmt(q)} × ${ITEMS[id].name} at ${fmt(p)} each: ${fmt(got)} gold after ${fmt(sub - got)} tax.`; msg(text, 'sys'); sfx('coin'); return { ok: true, text };
}
function mOrder(side, id, q, px) {
  q = Math.floor(q); px = Math.floor(px); if (!(q > 0) || !(px > 0)) return { ok: false, text: 'Enter an amount and a price.' };
  if (S.mk.orders.length >= MARKET.slots) return { ok: false, text: `All ${MARKET.slots} order slots are in use. Collect or cancel one first.` };
  if (side === 'buy' && S.mode) return { ok: false, text: `As a ${MODES[S.mode].name} you can't place buy orders.` };
  if (side === 'buy') {
    const sub = px * q, cost = sub + mTax(sub);
    if (q > mLimLeft(id)) return { ok: false, text: `That is over the buy limit: ${fmt(Math.max(0, mLimLeft(id)))} left (resets in ${dur(mLimReset(id))}).` };
    if (have('coins') < cost) return { ok: false, text: `Not enough gold: the order needs ${fmt(cost)} set aside and you have ${fmt(have('coins'))}.` };
    take('coins', cost); mLimUse(id, q); S.mk.orders.push({ side, id, q, px, hold: cost, at: Date.now() });
  } else {
    if ((S.bank[id] || 0) < q) return { ok: false, text: `You only have ${fmt(S.bank[id] || 0)} ${ITEMS[id].name.toLowerCase()} in your bank.` };
    take(id, q); S.mk.orders.push({ side, id, q, px, at: Date.now() });
  }
  mver++; const text = `Order placed: ${side} ${fmt(q)} × ${ITEMS[id].name} when the price is ${side === 'buy' ? 'at or below' : 'at or above'} ${fmt(px)}. It fills by itself; collect it from the Orders tab.`; msg(text, 'sys'); return { ok: true, text };
}
function mCancel(i) { const o = S.mk.orders[i]; if (!o || o.fp) return; if (o.side === 'buy') giveRaw('coins', o.hold); else giveRaw(o.id, o.q); S.mk.orders.splice(i, 1); mver++; msg('Order cancelled: everything set aside is back in your bank.', 'sys'); }
function mCollect(i) {
  const o = S.mk.orders[i]; if (!o || !o.fp) return;
  if (o.side === 'buy') {
    if (stackCap(o.id) - (S.bank[o.id] || 0) < o.q || (!S.bank[o.id] && bankFull())) return msg(noRoom(o.id) || 'Your bank has no room to collect that.', 'warn');
    const sub = o.fp * o.q, cost = sub + mTax(sub); giveRaw(o.id, o.q); if (o.hold > cost) giveRaw('coins', o.hold - cost); mPosBuy(o.id, o.q, cost); S.mk.tax += cost - sub;
    msg(`Collected ${fmt(o.q)} × ${ITEMS[o.id].name}, bought at ${fmt(o.fp)} each${o.hold > cost ? ` (${fmt(o.hold - cost)} gold back)` : ''}.`, 'gain');
  } else { const sub = o.fp * o.q, got = sub - mTax(sub); giveRaw('coins', got); mPosSell(o.id, o.q, got); S.mk.tax += sub - got; S.st.mkEarned = (S.st.mkEarned || 0) + got; msg(`Collected ${fmt(got)} gold for ${fmt(o.q)} × ${ITEMS[o.id].name}, sold at ${fmt(o.fp)} each.`, 'gain'); }
  S.st.mkTrades = (S.st.mkTrades || 0) + 1; S.mk.orders.splice(i, 1); mver++; sfx('coin');
}
function processMarket(now) {
  const cur = mSlot(now), M = S.mk; if (!M.last || M.last > cur) M.last = cur;
  if (M.last === cur) return;
  const open = M.orders.filter(o => !o.fp);
  if (open.length) for (let sl = Math.max(M.last + 1, cur - 1008); sl <= cur; sl++) for (const o of open) { if (o.fp) continue; const p = mPrice(o.id, sl);
    if (o.side === 'buy' ? p <= o.px : p >= o.px) { o.fp = p; mver++; dirty = true; if (!quiet) msg(`Your order to ${o.side} ${fmt(o.q)} × ${ITEMS[o.id].name} has filled at ${fmt(p)} each. Collect it at the Market.`, 'rare'); } }
  M.last = cur;
}
let simNow = 0;
function catchUp(ms) {
  if (ms < TICK) return null;
  const busy = () => S.act || (S.trav && S.trav.then && (S.trav.then.fight || S.trav.then.act)) || (S.queue.length && !S.qHold) || Object.values(S.wk).some(w => w.on);   // walking to a fight or a job counts
  const n = busy() ? Math.floor(Math.min(ms, offlineCap()) / TICK) : 0;
  const xp0 = { ...S.skills }, c0 = counts(), lv0 = Object.fromEntries(ORDER.map(k => [k, lvl(S.skills[k])]));
  quiet = true; lastStop = ''; lostLog = {}; refreshSpeed();
  processFarm(Date.now()); processSea(Date.now()); processVats(Date.now()); processKiln(Date.now());
  { const t0 = Date.now() - n * TICK; for (let i = 0; i < n && busy(); i++) { simNow = t0 + i * TICK; step(); } simNow = 0; }
  processStar(Date.now());
  quiet = false;
  checkAch();
  if (!S.act || S.act.s !== 'combat') S.cb.hp = maxHp();
  const c1 = counts(), items = [];
  for (const id of new Set([...Object.keys(c0), ...Object.keys(c1)])) { const d = (c1[id] || 0) - (c0[id] || 0); if (d) items.push([id, d]); }
  const xp = ORDER.map(k => [k, S.skills[k] - xp0[k], lvl(S.skills[k]) - lv0[k]]).filter(x => x[1] > 0);
  dirty = true;
  return { ms: Math.min(ms, offlineCap()), xp, items, stopped: lastStop, lost: Object.entries(lostLog) };
}

/* ============ OPENABLE ITEMS (bird's nests etc.) ============ */
function rollLoot(table) {
  let r = Math.random() * table.reduce((n, x) => n + x[1], 0);
  for (const x of table) if ((r -= x[1]) < 0) return x;
  return table[table.length - 1];
}
function openItem(id, n) {
  const it = ITEMS[id]; n = Math.min(n, have(id)); if (!n) return;
  if (it.key) { n = Math.min(n, have(it.key)); if (!n) return msg(`It's locked. You need a ${ITEMS[it.key].name.toLowerCase()}.`, 'warn'); take(it.key, n); }
  take(id, n);
  const got = {};
  for (let i = 0; i < n; i++) { const [lid, , q] = rollLoot(it.loot), k = rollQ(q); give(lid, k); got[lid] = (got[lid] || 0) + k; }
  const list = Object.entries(got).map(([lid, q]) => `${fmt(q)} × ${ITEMS[lid].name}`).join(', ');
  const jewel = Object.keys(got).some(lid => ITEMS[lid].slot);
  msg(`You open ${n > 1 ? fmt(n) + ' ' + it.name.toLowerCase() + 's' : 'the ' + it.name.toLowerCase()} and find: ${list}.`, jewel ? 'rare' : 'sys');
}

/* ============ FARMING ============ */
const dur = ms => { const s = Math.max(0, Math.ceil(ms / 1000)), m = Math.floor(s / 60), h = Math.floor(m / 60); return h ? `${h}h ${m % 60}m` : m ? `${m}m ${s % 60}s` : `${s}s`; };
// flower beds in bloom (growing or ready to pick) protect every other plot
function flowerFx() { let protect = 0, boost = 0; for (const P of PATCHES) { const x = P.type === 'flower' && S.farm.p[P.id], cr = x && CROP[x.c]; if (cr && (x.st === 'grow' || x.st === 'ready')) { protect += cr.protect; boost += cr.boost; } }
  return { protect: Math.min(FLOWER_FX.protectMax, protect), boost: Math.min(FLOWER_FX.boostMax, boost) }; }
const diseaseChance = (cr, comp) => { const d = Math.max(FARM.diseaseMin, FARM.disease - (lvl(S.skills.farming) - cr.lv) * FARM.diseaseDrop) * (cr.type === 'flower' ? 1 : 1 - flowerFx().protect); return comp ? d * cpOf(comp).disease : d; };
const cpOf = k => COMPOST[k] || COMPOST.compost;
const bestCompost = () => COMPOST_IDS.find(id => have(id) > 0);
const patchName = P => { const same = PATCHES.filter(x => x.type === P.type); return PATCH_TYPES[P.type].name + (same.length > 1 ? ' ' + (same.indexOf(P) + 1) : ''); };
function plant(pid, cid, at = Date.now(), auto = false, wk = null) {
  const cr = CROP[cid], P = PATCH[pid], L = lvl(S.skills.farming);
  if (L < P.lv) return msg(`That plot unlocks at ${SKILLS.farming.name} level ${P.lv}.`, 'warn'), false;
  if (L < cr.lv) return msg(`You need ${SKILLS.farming.name} level ${cr.lv} to grow ${cr.name.toLowerCase()}.`, 'warn'), false;
  if (!wk && !bestTool('farming')) return msg(`You need a usable trowel on your toolbelt. Make one with ${SKILLS.farming.toolMaker}.`, 'warn'), false;
  if (have(cr.seed) < cr.seeds) { if (wk) return false; msg(auto ? `You're out of ${ITEMS[cr.seed].name.toLowerCase()}s, so ${patchName(P).toLowerCase()} is left empty.` : `You need ${cr.seeds} × ${ITEMS[cr.seed].name} to plant that.`, auto ? 'sys' : 'warn'); return false; }
  take(cr.seed, cr.seeds);
  const cp = (S.farm.useC && bestCompost()) || false; if (cp) { take(cp, 1); give('bucket', 1); }
  S.farm.p[pid] = { c: cid, t: at, r: at + cr.grow * 60000 * Math.max(.2, 1 - perk('grow') - famFx('grow') - (cp ? cpOf(cp).grow : 0)), cp, st: 'grow' };
  if (!wk) gainXp('farming', cr.plantXp); dirty = true;
  if (!auto) { sfx('swing', 'farming'); }
  if (!auto) msg(`You plant ${cr.name.toLowerCase()} in ${patchName(P).toLowerCase()}${cp ? `, mixing in ${cpOf(cp).name.toLowerCase()}` : ''}.`, 'gain');
  return true;
}
// The bin: fill it (weeds, dead crops, vegetables), it closes and rots for FARM.binRot minutes, then you empty it into buckets.
const binReady = (at = Date.now()) => { const b = S.farm.bin; return !!b.r && b.r <= at; };
function emptyBin(auto) {
  const b = S.farm.bin; if (!binReady()) return;
  const n = Math.min(b.n, have('bucket'));
  if (!n) return auto ? 0 : msg('You need empty wooden buckets to empty the bin. Make them in Building from a pine plank, or buy them at the Market.', 'warn');
  take('bucket', n); give(b.k || 'compost', n); b.n -= n;
  msg(`${auto ? `${wName('farming')} fills` : 'You fill'} ${n} bucket${n > 1 ? 's' : ''} with ${cpOf(b.k).name.toLowerCase()}${b.n ? ` (${b.n} more to go: you're out of buckets)` : ''}.`, 'gain');
  if (!b.n) S.farm.bin = { n: 0, r: 0, k: 'compost' };
  dirty = true;
}
function collectBin(at) { if (binReady(at) && farmWorker() && have('bucket')) emptyBin(true); }
function binAdd(n, at = Date.now()) {
  collectBin(at);
  const b = S.farm.bin; if (b.r) return 0;
  const add = Math.min(n, FARM.binCap - b.n); b.n += add;
  if (b.n >= FARM.binCap) { b.r = at + FARM.binRot * 60000; msg('The compost bin is full. You close the lid and leave it to rot.', 'sys'); }
  dirty = true; return add;
}
function binEnrich() {
  const b = S.farm.bin; if (b.r) return msg('The bin is closed while it rots.', 'warn');
  const nx = Object.keys(COMPOST).find(k => COMPOST[k].from === (b.k || 'compost')); if (!nx) return;
  const [what, q] = Object.entries(COMPOST[nx].add)[0];
  if (what === 'starlight') {
    const ids = Object.keys(ITEMS).filter(id => /^starlight_\d+$/.test(id)).sort((x, y) => ITEMS[x].value - ITEMS[y].value);
    if (ids.reduce((s, id) => s + have(id), 0) < q) return msg(`You need ${q} starlight (any kind, from Starlore) to make starloam.`, 'warn');
    let left = q; for (const id of ids) { const t = Math.min(left, have(id)); if (t) { take(id, t); left -= t; } }
  } else { if (have(what) < q) return msg(`You need ${q} ${ITEMS[what].name.toLowerCase()} to make ${COMPOST[nx].name.toLowerCase()}.`, 'warn'); take(what, q); }
  b.k = nx; msg(`You mix it in: this bin will make ${COMPOST[nx].name.toLowerCase()}.`, 'gain'); dirty = true;
}
function binFillWeeds(id = 'weeds') {
  const b = S.farm.bin; if (b.r) return msg('The bin is closed while it rots.', 'warn');
  const units = Math.min(FARM.binCap - b.n, Math.floor(have(id) / WEEDS_PER)), nm = id === 'leaves' ? 'leaves' : 'weeds';
  if (!units) return msg(`You need ${WEEDS_PER} ${nm} for each scoop of compost.`, 'warn');
  take(id, units * WEEDS_PER); msg(`You throw ${units * WEEDS_PER} ${nm} into the compost bin.`, 'sys'); binAdd(units);
}
function harvest(pid, wk = null) {
  const s = S.farm.p[pid], cr = CROP[s.c];
  const tw = wk ? wk.tool : bestTool('farming');
  let q = rollQ(cr.yield) * (s.cp ? cpOf(s.cp).yield : 1) * (1 + (tw ? ITEMS[tw].tool.bonus : 0)) * (cr.type === 'flower' ? 1 : 1 + flowerFx().boost) * (1 + perk('yield', 'farming')); q = Math.max(1, Math.round(q));
  if (wk) { if (Math.random() < WORKER.haulStep * wk.ha) q *= 2; give(cr.prod, q); delete S.farm.p[pid]; wk.made += q; dirty = true; return s.c; }
  const prize = (cr.type === 'allotment' || cr.type === 'herb') && Math.random() < PRIZE.ch; if (prize) { q *= PRIZE.mult; S.st.prize = (S.st.prize || 0) + 1; }
  give(cr.prod, q); delete S.farm.p[pid]; sfx('skill', 'farming'); devUse('farming');
  if (cr.type === 'flower' && Math.random() < .35) { give(cr.seed, 1); msg(`A ${ITEMS[cr.seed].name.toLowerCase()} falls from the flowers.`, 'sys'); }
  if (prize) msg(`A prize-winning harvest! Your ${cr.name.toLowerCase()} came up ${PRIZE.mult} times as big.`, 'rare');
  if (Math.random() < WORMS.harvest) { const w = rollQ(WORMS.qty); give('bait_worms', w); msg(`You dig up ${w} worms while harvesting.`, 'sys'); }
  gainXp('farming', (cr.harvestXp * q + (cr.checkXp || 0)) * (prize ? PRIZE.xp / PRIZE.mult : 1)); dirty = true;
  msg(`You harvest ${q} × ${ITEMS[cr.prod].name.toLowerCase()}${cr.checkXp ? " and check the tree's health" : ''}.`, 'gain');
  return s.c;
}
function clearDead(pid, at, wk = null) {
  const s = S.farm.p[pid], cr = CROP[s.c], what = s.why === 'rot' ? 'rotten' : 'dead'; delete S.farm.p[pid];
  const put = binAdd({ allotment: 3, herb: 1, fibre: 2, tree: 3 }[cr.type], at);
  msg(put ? `${wk ? `${wName('farming')} clears` : 'You clear'} the ${what} ${cr.name.toLowerCase()} into the compost bin.` : `${wk ? `${wName('farming')} clears` : 'You clear'} the ${what} ${cr.name.toLowerCase()}. The compost bin is busy, so it's thrown away.`, 'sys');
  return s.c;
}
// Grown crops wait in the plot for FARM.ripe(grow) minutes, then rot. Rotten and diseased crops have to be cleared (into the compost bin).
// The Cultivation worker, while working, harvests the moment a crop is grown, clears dead ones and replants (FARM.workTicks / speed later).
const ripeMs = cr => FARM.ripe(cr.grow) * 60000;
function farmWorker() { const w = S.wk.farming; return w && w.on && wCap() > 0 && w.tool && wOnList('farming', w).length ? w : null; }
function wCropFor(P, w) {
  const T = wTiers('farming'), L = lvl(S.skills.farming);
  return CROPS.filter(cr => cr.type === P.type && w.en[cr.id] && wTierOf(cr.lv) <= T[w.re] && L >= cr.lv && have(cr.seed) >= cr.seeds).sort((a, b) => b.lv - a.lv)[0];
}
function processFarm(now) {
  collectBin(now);
  const w = farmWorker(), gap = w ? FARM.workTicks / wRate(w) * TICK : 0, L = lvl(S.skills.farming), from = w ? w.since || 0 : 0;   // the worker doesn't act before they were started
  for (const P of PATCHES) for (let g = 0; g < 500; g++) {
    const s = S.farm.p[P.id];
    if (!s) {   // empty plot: the worker plants the best crop that's switched on
      if (!w || L < P.lv) break;
      const cr = wCropFor(P, w); if (!cr) break;
      const at = Math.max(from, Math.min(now, P._free || now)); delete P._free;
      if (!plant(P.id, cr.id, at, true, w)) break;
      continue;
    }
    const cr = CROP[s.c];
    if (s.st === 'grow') {
      if (s.r > now) break;
      if (Math.random() < diseaseChance(cr, s.cp)) { s.st = 'dead'; s.why = 'dis'; msg(`Your ${cr.name.toLowerCase()} in ${patchName(P).toLowerCase()} became diseased and died.`, 'fail'); }
      else { s.st = 'ready'; s.d = s.r + ripeMs(cr) * (s.cp ? cpOf(s.cp).keep : 1); }
      dirty = true; continue;
    }
    if (s.st === 'ready') {
      if (w && Math.max(s.r, from) <= (s.d || Infinity)) { const at = Math.max(s.r, from); harvest(P.id, w); P._free = at + gap; continue; }
      if (s.d > now) break;
      s.st = 'dead'; s.why = 'rot'; dirty = true;
      msg(`Your ${cr.name.toLowerCase()} in ${patchName(P).toLowerCase()} wasn't picked in time and rotted. Clear it into the compost bin.`, 'fail');
      continue;
    }
    // dead (diseased or rotten): the worker clears it
    if (!w) break;
    const at = Math.min(now, Math.max(from, s.why === 'rot' ? s.d : s.r) + gap); clearDead(P.id, at, w); P._free = at + gap;
  }
  for (const P of PATCHES) delete P._free;
  collectBin(now);
}
function binFillVeg() {
  const b = S.farm.bin; if (b.r) return msg('The bin is closed while it rots.', 'warn');
  let need = FARM.binCap - b.n, used = 0;
  for (const id of Object.keys(ITEMS).filter(id => ITEMS[id].veg).sort((x, y) => ITEMS[x].value - ITEMS[y].value)) {
    const t = Math.min(need - used, have(id)); if (t > 0) { take(id, t); used += t; }
    if (used >= need) break;
  }
  if (!used) return msg('You have no vegetables to compost.', 'warn');
  msg(`You throw ${used} vegetables into the compost bin.`, 'sys'); binAdd(used);
}

/* ============ GATHERING: durability, opportunities (mining, woodcutting, fishing, divination, archaeology, hunter) ============ */
const regiLv = k => 0;   // regimens were removed in 0.27
const maxStam = () => MINING.stamina(lvl(S.skills.agility)) + ((upCur('stamina') || {}).stam || 0) + regiLv('endurance') * ATH.regi.endurance.per;
const restTicks = () => (upCur('stamina') || {}).rest || MINING.rest;
const tierOfLv = lv => { let i = 0; TIERS.forEach((t, j) => { if (t <= lv) i = j; }); return i; };
const nodeTier = ac => tierOfLv(ac.lv);
const rockDur = ac => Math.round((ac.dur || GATHER_TOOL.nodeDur(nodeTier(ac))) * GATHER_TOOL.durMult);
const toolTier = id => tierOfLv(ITEMS[id].tool.lv);
const toolPower = s => { const t = bestTool(s); return t ? GATHER_TOOL.power(toolTier(t)) : 0; };
// lowest tool tier that may work this node, and the name of the first tool of that tier or better
const needTier = ac => ac.star ? 0 : Math.max(0, nodeTier(ac) - GATHER_TOOL.gap);
function toolTooWeak(s, ac) {
  if (ac.star) return '';      // any pick can work a fallen star
  const t = bestTool(s); if (!t || toolTier(t) >= needTier(ac)) return '';
  const ok = TOOLS.filter(id => ITEMS[id].tool.skill === s && toolTier(id) >= needTier(ac)).sort((a, b) => ITEMS[a].tool.lv - ITEMS[b].tool.lv)[0];
  return `Your ${ITEMS[t].name.toLowerCase()} is too weak for this. You need ${ok ? an(ITEMS[ok].name.toLowerCase()) : 'a better tool'} or better on your toolbelt.`;
}
const isGather = s => !!GATHER[s];
const gatherAct = (s, ac) => isGather(s) && !!ac && !ac.in;
/* ---------- Gathering depth: Woodcutting, Mining, Fishing (see WC, MN, FS in content.js) ---------- */
const dTech = (s, ac) => { const D = DEP[s], t = S[D.key].tech[ac.id]; return dTechOk(D, ac, t) ? t : D.def; };
const pouchN = () => { for (let j = MOULD.tiers.length - 1; j >= 0; j--) if (have(MOULD.tiers[j][0]) > 0) return j + 2; return 1; };
const dTx = (s, ac) => { if (s === 'divination' && ac && /^(g_)?mote\d+$/.test(ac.id)) return DIVMODE[S.div.mode] || DIVMODE.both;
  if (ac && ac.pouch && pouchN() > 1) { const b = pouchN(); return { speed: 1, xp: b / (1 + MOULD.time * (b - 1)) }; }
  if (s === 'hunter' && ac && !ac.in && !ac.star) { const n = Math.max(1, trapSlots()); return { speed: 1 / (TRAP_RUN.base + TRAP_RUN.per * n), xp: TRAP_RUN.xp * n, n }; }   // every trap catches
  const D = dep(s, ac); return D ? D.tech[dTech(s, ac)] : null; };
const dOut = (s, ac) => { const D = dep(s, ac); if (!D) return ac.out; const x = D.tech[dTech(s, ac)]; return x.out ? x.out(ac[D.idx], ac) : ac.out; };
const dStreak = (s, ac) => { const D = DEP[s], G = S[D.key].grove; return G.id === ac.id ? Math.min(D.streakMax, G.n / D.streak) : 0; };
function dGrade(s, ac) {   // multiplier on grade and rare-find chances: level over the node, tool tiers over it, the streak bar
  const D = DEP[s], lvB = Math.min(D.lvMax, Math.max(0, lvl(S.skills[s]) - ac.lv) * D.perLv), tl = S.belt[s] ? Math.max(0, toolTier(S.belt[s]) - ac[D.idx]) * D.perTool : 0;
  return (1 + lvB + tl) * (1 + dStreak(s, ac));
}
const dRare = (s, ac, id) => { const D = dep(s, ac); return D ? D.rare(id, dTech(s, ac), dGrade(s, ac), dStreak(s, ac)) : 1; };
// after each break: byproducts, a graded second product, the streak, maybe a big find. wk: a worker did it (byproducts only, at a reduced rate)
function dAfter(s, ac, wk) {
  const D = dep(s, ac); if (!D) return; const st = S[D.key], gb = wk ? 0 : dStreak(s, ac);
  for (const [id, ch, q] of D.by) if (Math.random() < ch * (wk ? D.worker : 1 + gb)) give(id, rollQ(q));
  if (wk) return;
  if (dTech(s, ac) === D.def && Math.random() < D.second * dGrade(s, ac)) { const [id, q] = Object.entries(ac.out)[0]; give(id, rollQ(q)); if (!quiet) msg(D.text.secondMsg, 'gain'); }
  if (st.grove.id === ac.id) st.grove.n++; else st.grove = { id: ac.id, n: 1 };
  if (!st.anc && Math.random() < D.big.ch) { st.anc = { id: ac.id, t: D.big.ticks }; if (quiet) bigFind(s, false); else msg(D.text.spawn(ac), 'rare'); }
}
function bigFind(s, tapped) {
  const D = DEP[s], st = S[D.key], x = st.anc; if (!x) return; st.anc = null;
  const ac = findA(s, x.id); if (!ac || !dep(s, ac)) return;
  const m = tapped ? D.big.tap : 1, n = Math.round(D.big.n * m), out = dOut(s, ac);
  routeBox = pBox(s);
  try { for (const [id, q] of Object.entries(out)) give(id, rollQ(q) * n); for (const [id, q] of Object.entries(D.big.extra(ac, tapped))) give(id, q); } finally { routeBox = null; }
  gainXp(s, ac.xp * D.big.xp * m); if (s === 'woodcutting') S.st.ancient = (S.st.ancient || 0) + 1; S.st['big_' + s] = (S.st['big_' + s] || 0) + 1;
  msg(D.text.done(tapped, n), 'rare'); dirty = true; jver++;
}
// random drops while gathering (ac.by: [id, chance, amount, message]); workers find them at `rate`
function rollBy(ac, rate) { for (const [id, ch, q, say] of ac.by) if (Math.random() < ch * rate) { give(id, rollQ(q)); if (say && rate >= 1 && !quiet) msg(say, 'gain'); } }
function huntTrail(ac, n) {      // every catch follows the trail a little further; at its end you run the quarry down
  S.hunt.trail += n; if (S.hunt.trail < HUNT.trail) return; S.hunt.trail -= HUNT.trail;
  const [hid, hq] = Object.entries(ac.out)[0]; give(hid, maxQ(hq) * HUNT.big); gainXp('hunter', ac.xp * HUNT.bigXp); S.st.trails = (S.st.trails || 0) + 1;
  msg(`The trail ends: you run your quarry to ground for ${HUNT.big}× the usual haul.`, 'rare'); jver++;
}
function gatherSwing(a, ac, mult) {
  const s = a.s, L = lvl(S.skills[s]), dur = rockDur(ac);
  if (a.hp == null) a.hp = dur;
  const TX = dTx(s, ac);
  let dmg = toolPower(s) * SP * (.6 + Math.random() * .8) * (1 + (L - ac.lv) * .005) * mult * (TX ? TX.speed : 1);
  if (s === 'fishing' && !quiet && ac.spot === hotSpot()) dmg *= 1 + HOT.bonus;
  dmg = Math.min(dmg, a.hp + dur * 2, dur / GATHER_TOOL.minTicks * (TX && TX.speed ? TX.speed : 1) * (mult > 1 ? mult : 1));   // at least minTicks swings a node (lucky strikes still cut it short)
  a.hp -= dmg; a.ld = dmg; if (dmg && GATHER_TOOL.xpPerSwing) gainXp(s, ac.xp * dmg / dur * (TX ? TX.xp : 1));
  while (a.hp <= 0) {
    a.hp += dur;
    const OUT = dOut(s, ac), NC = (TX && TX.n) || 1;   // catches this round: one for each trap (Trapping), otherwise 1
    { const need = Object.values(OUT).reduce((n, q) => n + maxQ(q), 0) * NC + (ac.loot ? 1 : 0), full = pBox(s) && (boxFree(s) >= need || (S.boxSell[s] && boxCap(s))) ? '' : outRoom(OUT, 1); if (full) return stop(full); }
    routeBox = pBox(s);
    try {
      for (let c = 0; c < NC; c++) for (const [id, q] of Object.entries(OUT)) { const n = TX && TX.light != null ? Math.floor(rollQ(q) * TX.light + Math.random()) : rollQ(q); if (n > 0) give(id, n); }
      if (ac.by) rollBy(ac, 1);
      if (Math.random() < perk('extra', s)) for (const [id, q] of Object.entries(OUT)) give(id, rollQ(q));   // expert kit: a second haul
      if (TX) dAfter(s, ac);
      const LU = null;
      if (s === 'fishing' && ac.fish != null && Math.random() < TROPHY.ch * (LU && LU.trophy || 1) * (ac.guild ? GUILD.rare : 1)) logTrophy(ac.fish);
      if (s === 'hunter' && !ac.in) { const H = HUNT.prime, [hid, hq] = Object.entries(ac.out)[0];
        for (let c = 0; c < NC; c++) if (Math.random() < Math.min(H.max, H.base + H.perLv * Math.max(0, L - ac.lv))) { give(hid, rollQ(hq)); if (Math.random() < H.pristine) { give('pristine_pelt', 1); msg('A prime catch, and the pelt is pristine!', 'rare'); } else if (!quiet) msg('A prime catch: twice the haul.', 'gain'); }
        huntTrail(ac, NC); }
      if (ac.star && --S.star.left <= 0) { routeBox = null; gainXp(s, ac.xp); starEnd(true); return; }
      if (famFx('haul') && Math.random() < famFx('haul')) { const [hid, hq] = Object.entries(OUT)[0] || []; if (hid) { give(hid, rollQ(hq)); if (!quiet) msg(`Your familiar hauls an extra ${ITEMS[hid].name.toLowerCase()}.`, 'gain'); } }
      if (s === 'fishing' && (ac.spot === 'Riverbank' || ac.spot === 'Fast stream') && (have('cut_bait') || have('bait_worms'))) { const cb = have('cut_bait') > 0; take(cb ? 'cut_bait' : 'bait_worms', 1); if (Math.random() < (cb ? CUT_BAIT : WORMS.bait)) { const [fid] = Object.keys(ac.out); give(fid, 1); msg(`The worm bait lands you an extra ${ITEMS[fid].name.toLowerCase()}.`, 'gain'); } }
      if (ac.loot) { const g = rollLoot(ac.loot); give(g[0], 1); msg(`You chip out a ${ITEMS[g[0]].name.toLowerCase()}.`, 'gain'); }
      if (ac.rare) for (const [id, ch, q = 1, note] of ac.rare) { const dm = (TX ? dRare(s, ac, id) : 1) * (LU ? (id.endsWith('_roe') ? LU.roe : id === 'pearl' || id === 'sea_chest' ? LU.pearl : 1) || 1 : 1); if (!dm) continue;   // techniques, grades and streaks change rare finds
        if (Math.random() < ch * dm * (1 + buff('rare') + perk('rare') + famFx('rare'))) { give(id, q); msg(note || `You also find ${ITEMS[id].name.toLowerCase()}!`, 'rare'); } }
      rollArtefact(ac);
    } finally { routeBox = null; }
    if (!GATHER_TOOL.xpPerSwing) gainXp(s, ac.xp * (TX ? TX.xp : 1));
    S.st.made = (S.st.made || 0) + 1; petRoll(s, ac.ticks); devUse(s); clueAct(s, ac);
    if (queueDone()) return;
    if (!ac.loot) msg((TX && TX.msg || ac.msg) + (NC > 1 ? ` (${NC} traps)` : ''), 'gain'); sfx('skill', s);
  }
  dirty = true;
}
function gatherTick(a) {
  const ac = findA(a.s, a.a), M = S.mine;
  if (!ac || lvl(S.skills[a.s]) < ac.lv) return stop('You can no longer do that.');
  if (needTool(a.s)) return stop(needTool(a.s));
  if (toolTooWeak(a.s, ac)) return stop(toolTooWeak(a.s, ac));
  if (ac.needItem && !hasKit(ac.needItem)) return stop(`You no longer have a ${ITEMS[ac.needItem].name.toLowerCase()}.`);
  if (a.rk > 0 && --a.rk === 0) { dirty = true; if (starNow() > starMin()) { S.streak = Math.max(starMin(), Math.round((starNow() - STREAK.miss) * 100) / 100); msg(`You missed the ${GATHER[a.s].opp.toLowerCase()}. Star bonus down to ×${S.streak.toFixed(2)} xp.`, 'sys'); } }
  if (!a.rk && Math.random() < MINING.rockChance) { a.rk = MINING.rockTicks; dirty = true; }
  if (ac.star && starKey !== S.star.loc + '|' + (S.star.i | 0)) starSync();
  if (ac.star && S.star.loc && (simNow || Date.now()) >= S.star.until) { starEnd(false); return; }   // its time is up (simNow: the clock while catching up on time away)
  if (ac.star && (!S.star.loc || S.star.left <= 0 || S.loc !== S.star.loc)) return stop(S.star.loc && S.star.left > 0 ? 'The fallen star is somewhere else now.' : 'The fallen star has crumbled away.');
  if (DEP[a.s]) { const st = S[DEP[a.s].key]; if (st.anc && --st.anc.t <= 0) bigFind(a.s, false); if (dep(a.s, ac)) st.sel = ac.id; }
  gatherSwing(a, ac, 1); sfx('swing', a.s);
}
function hitRocker() {
  const a = S.act; if (!a || !gatherAct(a.s, findA(a.s, a.a)) || !a.rk) return;
  a.rk = 0; S.streak = Math.min(starMax(), Math.round((starNow() + STREAK.step) * 100) / 100);
  gatherSwing(a, findA(a.s, a.a), MINING.rockMult); msg(`${GATHER[a.s].hit} Star bonus ×${S.streak.toFixed(2)} xp${S.streak >= starMax() ? ' (max)' : ''}.`, 'rare'); render();
}

/* ============ SEAFARING: crews, battles, islands ============ */
const rnd = arr => arr[Math.floor(Math.random() * arr.length)];
const fitOf = (sh, k) => Math.min(SEA.fitMax, ((S && S.sea && S.sea.fit && S.sea.fit[sh]) || {})[k] | 0);
const shipStat = sh => { const b = SEA.ships[sh]; if (!b) return SEA.ships.raft;
  return { hold: Math.round(b.hold * (1 + SEA.fit.hold.hold * fitOf(sh, 'hold'))), hp: Math.round(b.hp * (1 + SEA.fit.plate.hp * fitOf(sh, 'plate'))), speed: b.speed * (1 + SEA.fit.sails.speed * fitOf(sh, 'sails')), crew: b.crew }; };
const crewCap = () => Math.max(1, ...ownedShipsAll().map(id => shipStat(id).crew)) + Math.max(0, ownedShipsAll().length - 1);   // one captain for each spare ship
const flagship = () => (S.act && S.act.s === 'sailing' && S.act.ship) || activeShip();
const isCaptain = c => !!(c.ship && S.built[c.ship] && c.ship !== flagship());      // captains of spare ships aren't aboard yours
const aboard = () => S.sea.crews.filter(c => !isCaptain(c)).slice(0, shipStat(flagship()).crew);
const crew = () => aboard()[0] || null;
const hasTrait = t => aboard().some(c => c.traits.includes(t));
const crewBest = k => Math.max(0, ...aboard().map(c => c[k]));
const crewSpeed = () => aboard().length ? crewBest('sail') * .02 + (hasTrait('swift') ? .15 : 0) : 0;
const crewShare = () => Math.min(.6, aboard().reduce((n, c) => n + (c.pay.type === 'share' ? c.pay.amt : 0), 0));
const ownedShipsAll = () => ['raft', 'sloop', 'brig', 'galleon'].filter(id => S.built[id]);
const SHIP_IDS = ['raft', 'sloop', 'brig', 'galleon'];
const ownedShips = () => SHIP_IDS.filter(id => S.built[id]);
const activeShip = () => S.built[S.sea.ship] ? S.sea.ship : ownedShips().pop() || null;
const bestShip = activeShip;
const builtOk = id => SHIP_IDS.includes(id) ? !!activeShip() && SHIP_IDS.indexOf(activeShip()) >= SHIP_IDS.indexOf(id) : !!S.built[id];
const shipPower = () => { const sh = activeShip(); return sh ? SEA.hull[sh] + SEA.fit.ballista.power(SHIP_IDS.indexOf(sh)) * fitOf(sh, 'ballista') : 0; };
function seaPower() {
  let f = aboard().reduce((n, c) => n + c.fight * 4, 0) * (hasTrait('veteran') ? 1.3 : 1) * (hasTrait('skittish') ? .7 : 1);
  return shipPower() + f + combatLv() * .4;
}
const winChance = (P, E) => P * P / (P * P + E * E);
const encounterChance = i => Math.min(.3, .08 + .01 * i) * (1 - crewBest('scout') * .02);
const fleeChance = () => .35 + crewBest('sail') * .04 + (hasTrait('swift') ? .1 : 0);
function makeCrew() {
  const L = lvl(S.skills.sailing), base = 2 + Math.floor(L / 10), st = () => Math.max(1, Math.min(25, base + Math.floor(Math.random() * 5) - 2));
  const good = Object.keys(CREW_TRAITS).filter(k => CREW_TRAITS[k].good), bad = Object.keys(CREW_TRAITS).filter(k => !CREW_TRAITS[k].good);
  const traits = [rnd(good)]; if (Math.random() < .85) traits.push(rnd(bad));
  const c = { name: `The ${rnd(CREW_NAMES[0])} ${rnd(CREW_NAMES[1])}`, fight: st(), sail: st(), scout: st(), traits, lv: 1, v: 0 };
  const worth = c.fight + c.sail + c.scout + (traits.length === 1 ? 6 : 0);
  if (Math.random() < .5) c.pay = { type: 'wage', amt: Math.round(worth * 12 * (1 + L / 15)), at: 0 };
  else c.pay = { type: 'share', amt: Math.min(.4, .12 + worth * .006) };
  return c;
}
function refreshOffers(now) { if (now >= S.sea.offAt) { S.sea.offers = [makeCrew(), makeCrew(), makeCrew()]; S.sea.offAt = now + SEA.offerHours * 3600e3; dirty = true; } }
const atSea = () => !!(S.act && S.act.s === 'sailing' && S.act.ph);
function hireCrew(i) {
  if (atSea()) return msg('You can only hire crews in port, between voyages.', 'warn');
  const c = S.sea.offers[i]; if (!c) return;
  if (S.sea.crews.length >= crewCap()) return msg(`Your biggest ship only has room for ${crewCap()} crew${crewCap() > 1 ? 's' : ''}. Dismiss one or build a bigger ship.`, 'warn');
  S.sea.crews.push(c); S.sea.offers.splice(i, 1); if (c.pay.type === 'wage') c.pay.at = Date.now();
  msg(`You hire ${c.name}. ${c.pay.type === 'wage' ? `Wage: ${fmt(c.pay.amt)} gold an hour.` : `They take ${Math.round(c.pay.amt * 100)}% of the loot.`}`, 'sys');
  refreshSpeed(); dirty = true;
}
function dismissCrew(idx, reason) { const c = S.sea.crews[idx]; if (!c) return; S.sea.crews.splice(idx, 1); msg(reason || `You part ways with ${c.name}.`, 'sys'); refreshSpeed(); dirty = true; }
const islandRates = isl => ISLAND_KINDS[isl.k].make(isl.t).map(([id, r]) => [id, r * (1 + SEA.outpost.mult * (isl.lv || 0))]);
/* ---------- fittings, outposts, the fleet ---------- */
const costOk = c => Object.entries(c).every(([id, q]) => have(id) >= q);
const costChips = c => Object.entries(c).map(([id, q]) => `<span class="chip ${have(id) >= q ? '' : 'no'}" data-item="${id}">${itemSvg(id)}${fmt(q)}</span>`).join('');
function fitCost(sh, k) {
  const t = fitOf(sh, k) + 1, F = SEA.fit[k], M = SEA.fitMats[sh], si = SHIP_IDS.indexOf(sh); if (t > SEA.fitMax || !F || !M) return null;
  const c = { coins: SEA.fitGold[si] * t * t }; c[F.mat === 'linen' ? 'linen' : M[F.mat]] = F.n * t * (si + 1); if (F.mat2) c[M[F.mat2]] = F.n2 * t * (si + 1);
  return c;
}
const fitText = (sh, k, t) => k === 'ballista' ? `+${SEA.fit.ballista.power(SHIP_IDS.indexOf(sh)) * t} battle power` : k === 'plate' ? `+${Math.round(SEA.fit.plate.hp * t * 100)}% hull` : k === 'sails' ? `+${Math.round(SEA.fit.sails.speed * t * 100)}% speed` : `+${Math.round(SEA.fit.hold.hold * t * 100)}% hold`;
function buyFit(sh, k) {
  if (!S.built[sh]) return;
  if ((atSea() && S.act.ship === sh) || (S.sea.runs[sh] && S.sea.runs[sh].on && sh !== activeShip())) return msg('That ship is at sea. Fit it out when it is back in port.', 'warn');
  const c = fitCost(sh, k); if (!c) return;
  if (!costOk(c)) return msg(`You need ${Object.entries(c).map(([id, q]) => `${fmt(q)} ${id === 'coins' ? 'gold' : ITEMS[id].name.toLowerCase()}`).join(', ')}.`, 'warn');
  for (const [id, q] of Object.entries(c)) take(id, q);
  (S.sea.fit[sh] || (S.sea.fit[sh] = {}))[k] = fitOf(sh, k) + 1;
  msg(`Your ${shipName(sh)} is fitted with better ${SEA.fit[k].name.toLowerCase()} (${fitText(sh, k, fitOf(sh, k))}). `, 'gain'); refreshSpeed(); dirty = true; jver++;
}
function outpostCost(isl) {
  const lv = (isl.lv || 0) + 1; if (lv >= SEA.outpost.names.length) return null;
  const bar = BARS[Math.min(BARS.length - 1, isl.t)][0] + '_bar';
  return { coins: SEA.outpost.gold(isl.t, lv), ['plank_' + Math.min(11, isl.t)]: SEA.outpost.planks(lv), [bar]: SEA.outpost.bars(lv) };
}
function buildOutpost(i) {
  const isl = S.sea.isl[i]; if (!isl) return; const c = outpostCost(isl); if (!c) return;
  if (!costOk(c)) return msg(`You need ${Object.entries(c).map(([id, q]) => `${fmt(q)} ${id === 'coins' ? 'gold' : ITEMS[id].name.toLowerCase()}`).join(', ')}.`, 'warn');
  for (const [id, q] of Object.entries(c)) take(id, q);
  isl.lv = (isl.lv || 0) + 1;
  msg(`You build a ${SEA.outpost.names[isl.lv].toLowerCase()} on ${isl.name}: it now sends ${Math.round(SEA.outpost.mult * isl.lv * 100)}% more.`, 'gain'); dirty = true; jver++;
}
// Spare ships sail by themselves: a captain, a destination, rations for a full hold. No xp, no storms or battles, and they bring
// home SEA.fleetRate of a hold. Trips run on real time, so they carry on while you do other things or are away.
const fleetShips = () => ownedShips().filter(id => id !== activeShip());
const runOf = id => S.sea.runs[id] || (S.sea.runs[id] = { dest: 'voyage0', on: 0, at: 0, trips: 0, last: null });
const captainOf = id => S.sea.crews.find(c => c.ship === id) || null;
const fleetRations = (id, c, ac) => shipStat(id).hold * Math.max(1, ac.rat - (c && c.traits.includes('frugal') ? 1 : 0));
const fleetTripMs = (id, c, ac) => (2 * SEA.travel + shipStat(id).hold * ac.ticks) / (shipStat(id).speed * (1 + (c ? c.sail * .02 + (c.traits.includes('swift') ? .15 : 0) : 0))) * TICK;
function fleetWhy(id) {   // why this ship can't be sent out ('' if it can)
  const r = runOf(id), ac = findA('sailing', r.dest), c = captainOf(id);
  if (!c) return 'It needs a captain: assign one of your crews.';
  if (lvl(S.skills.sailing) < ac.lv) return `${ac.place} needs Seafaring ${ac.lv}.`;
  if (SHIP_IDS.indexOf(id) < SHIP_IDS.indexOf(ac.needBuilt)) return `${ac.place} needs a ${shipName(ac.needBuilt)} or better.`;
  if (S.sea.dmg[id]) return 'It is holed and needs repairing first.';
  if (rationPts() < fleetRations(id, c, ac)) return `It needs ${fmt(fleetRations(id, c, ac))} rations for the trip (yours are worth ${fmt(rationPts())}).`;
  return '';
}
function fleetSend(id, at = Date.now()) {
  const why = fleetWhy(id); if (why) return why;
  const r = runOf(id), ac = findA('sailing', r.dest), c = captainOf(id);
  eatRations(fleetRations(id, c, ac)); r.on = 1; r.at = at; dirty = true; return '';
}
function fleetUnload(id) {
  const r = runOf(id), ac = findA('sailing', r.dest), c = captainOf(id), st = shipStat(id), got = {};
  const hauls = Math.max(1, Math.round(st.hold * SEA.fleetRate)), share = c && c.pay.type === 'share' ? c.pay.amt : 0, greed = c && c.traits.includes('greedy') ? .1 : 0, lucky = c && c.traits.includes('lucky') ? .25 : 0;
  for (let h = 0; h < hauls; h++) {
    for (const [oid, q] of Object.entries(ac.out)) got[oid] = (got[oid] || 0) + Math.max(1, Math.round(rollQ(q) * (1 - share - greed)));
    for (const [rid, ch, q = 1] of ac.rare) if (Math.random() < ch * (1 + lucky)) { if (rid === 'sea_chest' && Math.random() < share) continue; got[rid] = (got[rid] || 0) + q; }
  }
  for (const [gid, q] of Object.entries(got)) give(gid, q);
  r.trips++; r.last = got;
  if (c) { c.v++; if (c.v % SEA.crewGrow === 0) { const k = rnd(['fight', 'sail', 'scout']); if (c[k] < 25) c[k]++; c.lv++; if (c.pay.type === 'wage') c.pay.amt = Math.round(c.pay.amt * 1.04); } }
  msg(`Your ${shipName(id)} comes home from ${ac.place}${c ? ` under ${c.name}` : ''}: ${holdText(got)}.`, 'gain');
}
function processFleet(now) {
  for (const c of S.sea.crews) if (c.ship && (!S.built[c.ship] || c.ship === activeShip())) delete c.ship;
  for (const id of SHIP_IDS) {
    const r = S.sea.runs[id]; if (!r || !r.on) continue;
    if (!S.built[id] || id === activeShip()) { r.on = 0; continue; }
    if (now - r.at > offlineCap()) r.at = now - offlineCap();
    for (let g = 0; g < 2000 && r.on; g++) {
      const c = captainOf(id), ac = findA('sailing', r.dest);
      if (!c) { r.on = 0; stopWarn(`Your ${shipName(id)} has no captain, so it stays in port.`); break; }
      const ms = fleetTripMs(id, c, ac); if (now - r.at < ms) break;
      fleetUnload(id); const back = r.at + ms, why = fleetSend(id, back);
      if (why) { r.on = 0; stopWarn(`Your ${shipName(id)} stays in port: ${why}`); }
      dirty = true;
    }
  }
}
function processSea(now) {
  refreshOffers(now); processFleet(now);
  for (const c of [...S.sea.crews]) if (c.pay.type === 'wage') {
    while (now - c.pay.at >= 3600e3) {
      if (have('coins') < c.pay.amt) { dismissCrew(S.sea.crews.indexOf(c), `You can't pay ${c.name}'s wages, so they walk off the job.`); break; }
      take('coins', c.pay.amt); c.pay.at += 3600e3; dirty = true;
    }
  }
  for (const isl of S.sea.isl) {
    const chunks = Math.floor(Math.min(now - isl.at, offlineCap()) / 600000); if (chunks < 1) continue;
    isl.at = now - ((now - isl.at) % 600000);
    for (const [id, perHour] of islandRates(isl)) { isl.acc = isl.acc || {}; isl.acc[id] = (isl.acc[id] || 0) + perHour * chunks / 6; const n = Math.floor(isl.acc[id]); if (n) { give(id, n); isl.acc[id] -= n; } }
    dirty = true;
  }
}
function claimIsland(fi, releaseIdx) {
  const f = S.sea.found[fi]; if (!f) return;
  if (S.sea.isl.length >= SEA.maxIslands) {
    if (releaseIdx == null) return;
    const r = S.sea.isl.splice(releaseIdx, 1)[0]; msg(`You give up your claim on ${r.name}.`, 'sys');
  }
  S.sea.found.splice(fi, 1); S.sea.isl.push(Object.assign(f, { at: Date.now(), acc: {} }));
  msg(`You plant your flag on ${f.name}! It will send ${ISLAND_KINDS[f.k].kind.toLowerCase()} goods to your bank.`, 'rare'); dirty = true;
}
// Rations: better provisions count as several plain ones. The plainest are eaten first; what's left of a rich pack carries over.
const rationPts = () => RATIONS.reduce((n, r) => n + have(r[0]) * r[2], S.sea.crumbs || 0);
function eatRations(n) {
  if (rationPts() < n) return false;
  let left = n; const c = Math.min(S.sea.crumbs || 0, left); left -= c; S.sea.crumbs = (S.sea.crumbs || 0) - c;
  for (const [id, , pts] of RATIONS) { if (left <= 0) break; const use = Math.min(have(id), Math.ceil(left / pts)); if (use > 0) { take(id, use); left -= use * pts; } }
  if (left < 0) S.sea.crumbs = Math.min(8, (S.sea.crumbs || 0) - left);
  return true;
}
const rationChips = () => RATIONS.filter(r => have(r[0]) > 0).map(r => `<span class="chip" data-item="${r[0]}">${itemSvg(r[0])}${fmt(have(r[0]))}</span>`).join('');
// Hull damage. Repair kits (Building) are used at sea when the hull is below SEA.kitAt. A hull at 0 doesn't sink the ship:
// you limp home with what's in the hold, and the ship stays in port until it's restored with planks.
const kitCount = () => SHIP_KITS.reduce((n, k) => n + have(k[0]), 0);
function useKits(a, st) {
  for (let g = 0; g < 20 && a.hull < st.hp * SEA.kitAt; g++) {
    const own = SHIP_KITS.filter(k => have(k[0]) > 0); if (!own.length) break;
    const miss = st.hp - Math.max(0, a.hull), k = [...own].reverse().find(x => x[3] <= miss) || own[0];
    take(k[0], 1); a.hull = Math.min(st.hp, Math.max(0, a.hull) + k[3]);
    msg(`Your crew mends the hull with ${an(k[1].toLowerCase())} (+${k[3]}). Hull ${a.hull}/${st.hp}.`, 'gain');
  }
}
function hullHit(a, st, cause) {   // call after lowering a.hull: true if the ship is now heading home
  useKits(a, st);
  if (a.hull <= 0) {
    a.hull = 0; a.crip = 1; if (a.ph !== 'home') { a.ph = 'home'; a.p = 0; } dirty = true;
    msg(`${cause} leaves your ${shipName(a.ship)} holed and barely afloat. You limp home with ${a.hauls} haul${a.hauls === 1 ? '' : 's'} in the hold. It needs ${repairText(a.ship)} before it can sail again.`, 'warn');
    return true;
  }
  if (a.hull < st.hp * SEA.homeAt) { headHome(a, 'The hull is badly damaged.'); return true; }
  return false;
}
const repairCost = sh => [SEA.fitMats[sh].plank, SEA.repair.planks[sh]];
const repairText = sh => `${repairCost(sh)[1]} ${ITEMS[repairCost(sh)[0]].name.toLowerCase()}s`;
function repairShip(sh, auto) {
  if (!S.sea.dmg[sh]) return true;
  const [pid, n] = repairCost(sh);
  if (have(pid) < n) { if (!auto) msg(`You need ${n} ${ITEMS[pid].name.toLowerCase()}s to repair your ${shipName(sh)} (saw them with ${SKILLS.construction.name}).`, 'warn'); return false; }
  take(pid, n); delete S.sea.dmg[sh]; gainXp('construction', SEA.repair.xp(sh));
  msg(`${auto ? 'Your crew restores' : 'You restore'} the hull of your ${shipName(sh)} with ${n} ${ITEMS[pid].name.toLowerCase()}s.`, 'gain'); dirty = true; jver++;
  return true;
}
const shipName = sh => sh ? findA('sailing', sh).name.slice(8).toLowerCase() : 'ship';
const capShip = sh => { const n = shipName(sh); return n[0].toUpperCase() + n.slice(1); };
const rationsPerHaul = ac => Math.max(1, ac.rat - (hasTrait('frugal') ? 1 : 0));
const holdText = h => Object.entries(h).map(([id, q]) => `${fmt(q)} ${ITEMS[id].name.toLowerCase()}`).join(', ');
function headHome(a, why) {
  if (a.ph === 'home') return;
  a.ph = 'home'; a.p = 0; dirty = true;
  msg(`${why} You turn for home with ${a.hauls} haul${a.hauls === 1 ? '' : 's'} in the hold.`, 'sys');
}
function dock(a, ac) {
  const n = a.hauls;
  for (const [id, q] of Object.entries(a.hold)) give(id, q);
  msg(n ? `You dock at port and unload: ${holdText(a.hold)}.` : 'You dock at port with an empty hold.', n ? 'rare' : 'sys');
  for (const c of aboard()) {
    c.v++;
    if (c.v % SEA.crewGrow === 0) { const k = rnd(['fight', 'sail', 'scout']); if (c[k] < 25) c[k]++; c.lv++; if (c.pay.type === 'wage') c.pay.amt = Math.round(c.pay.amt * 1.04); msg(`${c.name} grow more seasoned (level ${c.lv}).`, 'lvl'); }
    if (c.traits.includes('fickle') && Math.random() < .1) dismissCrew(S.sea.crews.indexOf(c), `${c.name} decide they've had enough of the sea and quit.`);
  }
  S.st.voyages = (S.st.voyages || 0) + 1; petRoll('sailing', ac.ticks * Math.max(1, n));
  const sh = a.ship; if (a.crip && SEA.ships[sh]) S.sea.dmg[sh] = 1;
  Object.assign(a, { ph: null, p: 0, hold: {}, hauls: 0, legs: 0, crip: 0 }); dirty = true;
  if (queueDone()) return;
  const flop = a.flop; a.flop = 0;
  if (flop) return stop(`Your crew found no prey they could beat at ${ac.place}. Try an easier destination, a stronger fighting crew or a ballista.`);
  if (!S.sea.auto || a.halt) { if (a.halt) msg('Your ship stays in port.', 'sys'); stop(); return; }
  if (S.sea.dmg[sh] && !repairShip(sh, true)) return stop(`Your ${shipName(sh)} is holed and stays in port: it needs ${repairText(sh)} to repair.`);
  if (rationPts() < rationsPerHaul(ac)) return stop(`You don't have enough rations to set sail again.`);
  msg('The crew restocks and you set sail again.', 'sys');
}
function sailTick(a) {
  const ac = findA('sailing', a.a), i = ac.tier, L = lvl(S.skills.sailing);
  if (!a.ph) {
    if (!builtOk(ac.needBuilt)) return stop(`You need a ${findA('sailing', ac.needBuilt).name.slice(8).toLowerCase()} or better for that voyage.`);
    const sh = activeShip();
    if (S.sea.dmg[sh]) return stop(`Your ${shipName(sh)} is holed. Repair it with ${repairText(sh)} on the Seafaring screen first.`);
    if (rationPts() < rationsPerHaul(ac)) return stop(`You need rations worth ${rationsPerHaul(ac)} to set sail (pack them with ${SKILLS.cooking.name}).`);
    Object.assign(a, { ph: 'out', p: 0, ship: sh, hull: shipStat(sh).hp, hold: {}, hauls: 0, legs: 0, order: SEA.orders[S.sea.order] ? S.sea.order : 'haul', dry: 0, flop: 0 });
    msg(`You set sail for ${ac.place} to ${a.order} aboard your ${shipName(sh)}${aboard().length ? ` with ${aboard().map(c => c.name).join(' and ')}` : ', alone'}.`, 'sys');
    dirty = true; return;
  }
  const st = shipStat(a.ship);
  a.p += SP * st.speed;
  if (a.ph === 'out') { if (a.p >= SEA.travel) { a.ph = 'sea'; a.p = 0; msg(`You reach ${ac.place}. Time to fill the hold (${st.hold} hauls).`, 'sys'); dirty = true; } return; }
  if (a.ph === 'home') { if (a.p >= SEA.travel) dock(a, ac); return; }
  const ord = SEA.orders[a.order] ? a.order : 'haul', O = SEA.orders[ord];
  if (a.p < ac.ticks * (O.time || 1)) return;
  a.p = 0; a.legs++; dirty = true;
  const need = rationsPerHaul(ac) + (hasTrait('drunk') && Math.random() < .15 ? 1 : 0);
  if (rationPts() < need) return headHome(a, 'The rations are running out.');
  eatRations(need);
  const day = `Day ${a.legs}:`;
  // storms
  if (Math.random() < SEA.storm(i, L) * (hasTrait('clumsy') ? 2 : 1)) {
    const dmg = Math.max(1, Math.round(SEA.stormDmg(i) * (.6 + Math.random() * .8) * (1 - crewBest('sail') * .02)));
    a.hull -= dmg; gainXp('sailing', ac.xp * SEA.xp.storm);
    msg(`${day} a storm batters the ship. Hull ${Math.max(0, a.hull)}/${st.hp} (−${dmg}).`, 'fail');
    hullHit(a, st, 'The storm');
    return;
  }
  // legends: rare, strong, and each carries something no one else does
  const lg = SEA_LEGENDS.find(l => i >= l.tier && i <= l.tier + 1);
  if (lg && Math.random() < SEA.legendChance * (ord === 'raid' ? SEA.legendRaid : 1)) {
    const E = SEA.enemyPower(lg.tier) * SEA.legendPower * (.9 + .2 * Math.random()), P = seaPower() + a.hull * .3, wc = winChance(P, E);
    if (wc < SEA.legendFlee) { gainXp('sailing', ac.xp * SEA.xp.flee); msg(`${day} ${lg.name} rises on the horizon. Your crew wants no part of it and you steer well clear.`, 'warn'); return; }
    if (Math.random() < wc) {
      const loot = Math.round(300 * (lg.tier + 1) ** 2 * (1 - crewShare())), dmg = Math.round(SEA.stormDmg(i) * (.5 + Math.random()));
      a.hold.coins = (a.hold.coins || 0) + loot; a.hold.sea_chest = (a.hold.sea_chest || 0) + 2; a.hull = Math.max(1, a.hull - dmg);
      S.sea.legends[lg.id] = (S.sea.legends[lg.id] || 0) + 1; gainXp('sailing', ac.xp * 4);
      const drop = Math.random() < SEA.legendDrop * (1 + buff('rare') + perk('rare')); if (drop) a.hold[lg.drop] = (a.hold[lg.drop] || 0) + 1;
      msg(`${day} you meet ${lg.name} and win! ${fmt(loot)} gold and two sea chests go into the hold${drop ? `, along with ${an(ITEMS[lg.drop].name.toLowerCase())}` : ''}. Hull ${a.hull}/${st.hp}.`, 'rare'); jver++;
    } else {
      const dmg = Math.min(a.hull - 1, Math.round(st.hp * SEA.legendDmg)); a.hull -= dmg; gainXp('sailing', ac.xp * SEA.xp.flee);
      msg(`${day} ${lg.name} mauls the ship before you break away. Hull ${a.hull}/${st.hp} (−${dmg}).`, 'fail');
    }
    hullHit(a, st, lg.name[0].toUpperCase() + lg.name.slice(1));
    return;
  }
  // raiding: look for prey, and only take on what you should beat
  if (ord === 'raid') {
    if (Math.random() >= Math.min(O.sightMax, O.sight + crewBest('fight') * O.perFight)) { if (++a.dry >= 8) { if (!a.hauls) a.flop = 1; headHome(a, 'No prey worth the risk in these waters.'); } else msg(`${day} no sails on the horizon.`, 'sys'); return; }
    const name = SEA_ENEMIES[Math.min(11, Math.max(0, i + Math.floor(Math.random() * 3) - 1))], E = SEA.enemyPower(i) * (.8 + Math.random() * .5), P = seaPower() + a.hull * .3, wc = winChance(P, E);
    if (wc < O.min) { gainXp('sailing', ac.xp * SEA.xp.flee * .5); if (++a.dry >= 8) { if (!a.hauls) a.flop = 1; headHome(a, 'No prey worth the risk in these waters.'); } else msg(`${day} you sight a ${name.toLowerCase()}, too strong to take on. You let it pass.`, 'sys'); return; }
    if (Math.random() < wc) {
      const share = crewShare(), loot = Math.round(50 * (i + 1) ** 2 * O.plunder * (1 - share - (hasTrait('greedy') ? .1 : 0))), dmg = Math.round(SEA.stormDmg(i) * .5 * Math.random()), chest = Math.random() < O.chest * (1 + (hasTrait('lucky') ? .25 : 0)) && Math.random() >= share;
      a.hold.coins = (a.hold.coins || 0) + loot; if (chest) a.hold.sea_chest = (a.hold.sea_chest || 0) + 1;
      a.hull = Math.max(1, a.hull - dmg); a.hauls++; a.dry = 0; gainXp('sailing', ac.xp * SEA.xp.fight);
      msg(`${day} you run down a ${name.toLowerCase()} and plunder ${fmt(loot)} gold${chest ? ' and a sea chest' : ''}. Hold ${a.hauls}/${st.hold}.${dmg ? ` Hull ${a.hull}/${st.hp}.` : ''}`, 'rare');
    } else {
      const dmg = Math.round(SEA.stormDmg(i) * O.lossDmg * (.7 + .6 * Math.random())); a.hull -= dmg; gainXp('sailing', ac.xp * SEA.xp.flee);
      msg(`${day} a ${name.toLowerCase()} beats you off. Hull ${Math.max(0, a.hull)}/${st.hp} (−${dmg}).`, 'fail');
    }
    if (!hullHit(a, st, `The ${name.toLowerCase()}`) && a.hauls >= st.hold) headHome(a, 'The hold is full.');
    return;
  }
  // sea battles
  if (Math.random() < encounterChance(i)) {
    const name = SEA_ENEMIES[Math.min(11, Math.max(0, i + Math.floor(Math.random() * 3) - 1))], E = SEA.enemyPower(i) * (.8 + Math.random() * .5), P = seaPower() + a.hull * .3;
    if (winChance(P, E) < .5 && Math.random() < fleeChance()) { msg(`${day} a ${name.toLowerCase()} gives chase, but your crew outruns it.`, 'sys'); gainXp('sailing', ac.xp * SEA.xp.flee); return; }
    if (Math.random() < winChance(P, E)) {
      const loot = Math.round(50 * (i + 1) ** 2 * (1 - crewShare())), dmg = Math.round(SEA.stormDmg(i) * .5 * Math.random());
      a.hold.coins = (a.hold.coins || 0) + loot; if (Math.random() < .25) a.hold.sea_chest = (a.hold.sea_chest || 0) + 1;
      a.hull = Math.max(1, a.hull - dmg); gainXp('sailing', ac.xp * SEA.xp.fight);
      msg(`${day} you fight off a ${name.toLowerCase()} and plunder ${fmt(loot)} gold!${dmg ? ` Hull ${a.hull}/${st.hp}.` : ''}`, 'rare');
      hullHit(a, st, `The ${name.toLowerCase()}`);
      return;
    }
    const dmg = Math.round(SEA.stormDmg(i) * SEA.lossDmg * (.7 + .6 * Math.random())); a.hull -= dmg; gainXp('sailing', ac.xp * SEA.xp.flee);
    msg(`${day} a ${name.toLowerCase()} gets the better of you before you break away. Hull ${Math.max(0, a.hull)}/${st.hp} (−${dmg}).`, 'fail');
    hullHit(a, st, `The ${name.toLowerCase()}`);
    return;
  }
  // a normal day's haul
  const share = crewShare(), greed = hasTrait('greedy') ? .1 : 0, haul = {};
  const dive = ord === 'dive', scoutM = dive ? 1 + crewBest('scout') * O.perScout : 1;
  for (const [id, q] of Object.entries(ac.out)) haul[id] = Math.max(1, Math.round(rollQ(q) * (1 - share - greed) * (dive ? O.gold : 1)));
  for (const [id, ch, q = 1, note] of ac.rare) if (Math.random() < Math.min(.95, ch * (dive && id === 'sea_chest' ? O.chest * scoutM : dive && id === 'pearl' ? O.pearl * scoutM : 1) * (1 + buff('rare') + (hasTrait('lucky') ? .25 : 0)))) {
    if (id === 'sea_chest' && Math.random() < share) continue;
    haul[id] = (haul[id] || 0) + q * (dive && id === 'coral' ? O.coral : 1);
  }
  for (const [id, q] of Object.entries(haul)) a.hold[id] = (a.hold[id] || 0) + q;
  a.hauls++; gainXp('sailing', ac.xp * SEA.xp.haul);
  msg(`${day} you haul in ${holdText(haul)}. Hold ${a.hauls}/${st.hold}.`, haul.sea_chest || haul.pearl ? 'rare' : 'gain');
  if (Math.random() < (.03 + .002 * i) * (1 + crewBest('scout') * .08) * (hasTrait('keen') ? 1.5 : 1) * (dive ? O.island : 1)) {
    const isl = { name: `${rnd(ISLAND_NAMES[0])}${rnd(ISLAND_NAMES[1])}`, k: Math.floor(Math.random() * ISLAND_KINDS.length), t: i };
    S.sea.found.unshift(isl); S.sea.found = S.sea.found.slice(0, SEA.keepFound);
    gainXp('sailing', ac.xp * SEA.xp.island);
    msg(`${day} land ho! You discover ${isl.name}, a tier ${i + 1} ${ISLAND_KINDS[isl.k].kind.toLowerCase()} island. Claim it from the Seafaring screen.`, 'rare');
  }
  if (a.hauls >= st.hold) headHome(a, 'The hold is full.');
}

/* ============ SALVAGE (Tinkering) ============ */
const salvageable = id => !!ITEMS[id].salv && (!ITEMS[id].stack || ITEMS[id].stackSalv);
function salvage(id, n) {
  if (skillLock('invention')) return msg(`To destroy items for components you first need to ${skillLock('invention')}.`, 'warn');
  n = Math.min(n, have(id)); if (!n) return;
  const it = ITEMS[id], per = it.stackSalv ? .2 : Math.max(1, Math.round(it.value / 12)), parts = Math.max(1, Math.floor(per * n));
  take(id, n); give(it.salv, parts); gainXp('invention', Math.min(it.value * SALVAGE_XP.perValue, SALVAGE_XP.base + SALVAGE_XP.perLv * lvl(S.skills.invention)) * n);
  msg(`You destroy ${fmt(n)} × ${it.name} for ${fmt(parts)} ${ITEMS[it.salv].name.toLowerCase()}.`, 'sys');
}
// attunements live on a kind of item (by id) and apply whenever it's worn
const attFree = id => ATTUNE_SLOTS(ITEMS[id]) - (S.att[id] || []).length;
function attune(attId, itemId) {
  if (attFree(itemId) <= 0) return msg(`The ${ITEMS[itemId].name.toLowerCase()} has no free attunement slots.`, 'warn');
  if (!have(attId)) return;
  take(attId, 1); (S.att[itemId] = S.att[itemId] || []).push(attId);
  msg(`You fit the ${ITEMS[attId].name.toLowerCase()} into your ${ITEMS[itemId].name.toLowerCase()}.`, 'rare'); refreshSpeed();
}

/* ============ COMBAT ============ */
const Lv = k => lvl(S.skills[k]);
const maxHp = () => Math.round((Lv('vitality') + gearStats().hp) * (1 + buff('hp')));
const weapon = () => S.equip.weapon && ITEMS[S.equip.weapon.id];
const styleOf = () => (weapon() && weapon().style) || 'melee';
const wClass = () => WCLASS[(weapon() || {}).wclass] || {};
const wSpec = () => WSPECIALS[wClass().spec] || null;
// an off-hand weapon (dual wielding) sits in the shield slot
const offWeapon = () => S.equip.shield && ITEMS[S.equip.shield.id].slot === 'weapon' ? ITEMS[S.equip.shield.id] : null;
const canOffhand = it => !!it && it.slot === 'weapon' && !!(WCLASS[it.wclass] || {}).off && it.style === 'melee';
const devBonus = () => (Lv('prayer') - 1) * 0.002;
const combatLv = () => Math.floor(.25 * (Lv('defence') + Lv('vitality') + Math.floor(Lv('prayer') / 2)) + Math.max(.325 * (Lv('attack') + Lv('strength')), .4875 * Lv('ranged'), .4875 * Lv('magic')));
const hitChance = (A, D) => A > D ? 1 - (D + 2) / (2 * (A + 1)) : A / (2 * (D + 1));
function gearStats() {
  const t = Object.fromEntries(STATK.map(k => [k, 0]));
  for (const sl in S.equip) { const id = S.equip[sl].id, it = ITEMS[id];
    if (sl === 'shield' && it && it.slot === 'weapon') { if (styleOf() === 'melee') { t.acc += Math.round((it.stats.acc || 0) / 2); t.str += Math.round((it.stats.str || 0) / 2); } continue; }
    if (it && it.stats) for (const k in it.stats) t[k] += it.stats[k]; for (const at of S.att[id] || []) for (const k in ITEMS[at].attune.stats) t[k] += ITEMS[at].attune.stats[k]; }
  if (quiverWorn() && S.qv) for (const k in ITEMS[S.qv.id].stats) t[k] += ITEMS[S.qv.id].stats[k];
  return t;
}
function reqFail(it) { for (const [k, v] of Object.entries(it.req || {})) if (Rq(k) < v) return `You need ${SKILLS[k].name} level ${v} to equip that.`; return ''; }
function equipOff(id) {
  const it = ITEMS[id]; if (!canOffhand(it)) return msg("You can't hold that in your off-hand.", 'warn');
  const r = reqFail(it); if (r) return msg(r, 'warn');
  if (weapon() && (weapon().twoHand || weapon().style !== 'melee')) return msg('You need a one-handed melee weapon in your main hand to dual-wield.', 'warn');
  if (!have(id)) return; take(id, 1); unequip('shield'); S.equip.shield = { id, q: 1 };
  msg(`You hold the ${it.name.toLowerCase()} in your off-hand.`, 'sys');
}
function unequip(slot) { const x = S.equip[slot]; if (!x) return; bankAdd(x.id, x.q); delete S.equip[slot]; if (ITEMS[x.id].kit) refreshSpeed(); }
// Rune pouch and quiver (both worn in the ammo slot). The pouch holds runes in S.rp; the quiver holds one kind of arrow in S.qv.
const wornAmmo = () => S.equip.ammo ? ITEMS[S.equip.ammo.id] : null;
const pouchWorn = () => { const it = wornAmmo(); return it && it.pouch != null ? POUCH.tiers[it.pouch] : null; };
const pouchBest = () => { let b = pouchWorn(); for (const T of POUCH.tiers) if (S.bank[T[0]] > 0 && (!b || T[6] > b[6])) b = T; return b; };
const quiverWorn = () => { const it = wornAmmo(); return it && it.quiver ? it : null; };
const arrows = () => quiverWorn() ? S.qv : S.equip.ammo && ITEMS[S.equip.ammo.id].pouch == null ? S.equip.ammo : null;   // the stack you are shooting from
function rpPut(id, q) {
  const T = pouchBest(), nm = ITEMS[id].name.toLowerCase() + 's'; if (!T) return msg('You need a rune pouch first (Crafting).', 'warn');
  q = Math.min(q, S.bank[id] || 0); if (q <= 0) return;
  if (!S.rp[id] && Object.keys(S.rp).length >= T[5]) return msg(`Your ${T[1].toLowerCase()} already holds ${T[5]} kinds of rune, so the ${nm} stay in your bank. Take a kind out or upgrade the pouch.`, 'warn');
  const free = T[6] - (S.rp[id] || 0); if (free <= 0) return msg(`Your ${T[1].toLowerCase()} is full of ${nm} (${fmt(T[6])}), so the rest stay in your bank.`, 'warn');
  const n = Math.min(q, free); bankRemove(id, n); S.rp[id] = (S.rp[id] || 0) + n;
  msg(n < q ? `You put ${fmt(n)} ${nm} in your pouch. It is now full of them (${fmt(T[6])}), so ${fmt(q - n)} stay in your bank.` : `You put ${fmt(n)} ${nm} in your pouch (${fmt(S.rp[id])}/${fmt(T[6])}).`, n < q ? 'warn' : 'sys');
}
function rpEmpty(id) {
  let left = 0; for (const k of id ? [id] : Object.keys(S.rp)) { const q = S.rp[k] || 0; if (!q) continue; delete S.rp[k]; const n = give(k, q); if (n < q) { S.rp[k] = q - n; left += q - n; } }
  msg(left ? `Your bank has no room for ${fmt(left)} of the runes, so they stay in the pouch.` : id ? `You take the ${ITEMS[id].name.toLowerCase()}s out of your pouch.` : 'You empty your rune pouch into your bank.', left ? 'warn' : 'sys');
}
const rpLine = () => { const T = pouchBest(); if (!T) return ''; const ks = Object.keys(S.rp); return `${esc(T[1])}${pouchWorn() ? '' : ' (not worn)'}: ${ks.length ? ks.map(k => `${itemSvg(k)}${fmt(S.rp[k])}`).join(' ') : 'empty'} · ${ks.length}/${T[5]} kinds, up to ${fmt(T[6])} each`; };
// a spell uses runes: from the worn pouch first (which also saves some), then from wherever else you keep them
function useRune(r, q) {
  const T = pouchWorn();
  if (T) { if (Math.random() < T[7]) return; const t = Math.min(q, S.rp[r] || 0); if (t) { S.rp[r] -= t; if (!S.rp[r]) delete S.rp[r]; q -= t; } }
  if (q > 0) take(r, q);
}
function quiverLoad(id) {
  const Q = quiverWorn(), nm = ITEMS[id].name.toLowerCase(); if (!Q) return;
  if (S.qv && S.qv.id !== id) { bankAdd(S.qv.id, S.qv.q); S.qv = null; }
  const cur = S.qv ? S.qv.q : 0, n = Math.min(Q.cap - cur, S.bank[id] || 0);
  if (n <= 0) return msg(cur >= Q.cap ? `Your ${Q.name.toLowerCase()} is full (${fmt(Q.cap)} ${nm}s).` : `You have no ${nm}s in your bank.`, 'warn');
  bankRemove(id, n); S.qv = { id, q: cur + n };
  msg(`You load ${fmt(n)} ${nm}s into your ${Q.name.toLowerCase()} (${fmt(S.qv.q)}/${fmt(Q.cap)}).`, 'sys');
}
/* ---------- gear sets: one saved loadout each for melee, ranged and magic ---------- */
const GSETS = [['melee', 'Melee', 'sword'], ['ranged', 'Ranged', 'bow'], ['magic', 'Magic', 'wand'], ['skilling', 'Skilling', 'hatchet']];
const setOn = k => { const T = S.sets[k]; if (!T) return false; const sl = GEAR.filter(Boolean); return sl.every(x => (S.equip[x] ? S.equip[x].id : undefined) === T.eq[x]) && (!T.qv || !quiverWorn() || (S.qv && S.qv.id === T.qv)); };
function setSave(k) {
  const eq = {}; for (const sl in S.equip) eq[sl] = S.equip[sl].id;
  if (!Object.keys(eq).length) return msg('You are not wearing anything to save.', 'warn');
  S.sets[k] = { eq, qv: quiverWorn() && S.qv ? S.qv.id : null, spell: k === 'magic' ? S.cb.spell : null, bar: k === 'skilling' ? null : [...S.bar] };
  msg(`Saved what you are wearing as your ${k} set (${Object.keys(eq).length} item${Object.keys(eq).length === 1 ? "" : "s"}${k === 'skilling' ? '' : ', with your ability bar'}${k === 'magic' && SPELL[S.cb.spell] ? ' and spell' : ''}).`, 'sys');
}
function setEquip(k) {
  const T = S.sets[k], nm = GSETS.find(g => g[0] === k)[1]; if (!T) return msg(`You have not saved a ${nm.toLowerCase()} set yet. Wear the gear, then save it on the Gear tab.`, 'warn');
  if (setOn(k)) return msg(`Your ${nm.toLowerCase()} set is already on.`, 'sys');
  const was = quiet, miss = []; quiet = true;
  try {
    for (const sl of GEAR.filter(Boolean)) { const cur = S.equip[sl]; if (cur && cur.id !== T.eq[sl]) unequip(sl); }
    for (const sl of ['weapon', ...GEAR.filter(x => x && x !== 'weapon')]) { const want = T.eq[sl]; if (!want || S.equip[sl]) continue;
      if (S.bank[want] > 0) { if (sl === 'shield' && ITEMS[want].slot === 'weapon') equipOff(want); else equipItem(want); }
      if (!S.equip[sl] || S.equip[sl].id !== want) miss.push(ITEMS[want].name + (S.bank[want] > 0 ? ` (${reqFail(ITEMS[want]) ? 'level too low' : "can't be worn with the rest"})` : '')); }
    if (T.qv && quiverWorn() && (!S.qv || S.qv.id !== T.qv)) { quiverLoad(T.qv); if (!S.qv || S.qv.id !== T.qv) miss.push(ITEMS[T.qv].name + 's'); }
  } finally { quiet = was; pendingWarn = ''; }
  if (T.spell && SPELL[T.spell] && Lv('magic') >= SPELL[T.spell].lv) S.cb.spell = T.spell;
  if (T.bar) S.bar = T.bar.filter(id => ABIL[id]);
  if (S.act && S.act.foes) S.act.pt = Math.max(S.act.pt || 0, 2);   // a moment to change over in a fight
  refreshSpeed(); sfx('equip');
  msg(miss.length ? `${nm} set on, but you are missing: ${miss.join(', ')}.` : `${nm} set on.`, miss.length ? 'warn' : 'sys');
}
const setBarHtml = () => `<div class="gsets"><span class="sl">Gear set</span>${GSETS.filter(g => g[0] !== 'skilling').map(([k, n, sh]) => { const T = S.sets[k], on = T && setOn(k);
  return `<button class="btn mini ${on ? 'on' : ''}" data-do="setwear" data-k="${k}" aria-pressed="${!!on}" ${T ? '' : 'aria-disabled="true" title="Save this set on the Gear tab first"'}>${svg(SHAPE[sh]('#c8ccd4'))}${n}${T ? '' : ' <small>not saved</small>'}</button>`; }).join('')}</div>`;
let uiSet = 'melee';
function setTabHtml() {
  const T = S.sets[uiSet], nm = GSETS.find(g => g[0] === uiSet)[1], on = T && setOn(uiSet), worn = Object.keys(S.equip).length;
  return `<div class="ph" style="margin-top:10px"><h3>Gear sets</h3></div>
    <div class="cbtabs" role="tablist">${GSETS.map(([k, n]) => `<button role="tab" data-do="settab" data-k="${k}" aria-selected="${uiSet === k}" class="${uiSet === k ? 'on' : ''}">${n}${S.sets[k] && setOn(k) ? ' <small>on</small>' : S.sets[k] ? '' : ' <small>empty</small>'}</button>`).join('')}</div>
    ${T ? `<div class="grid comp">${GEAR.filter(x => T.eq[x]).map(x => `<span class="slot ${have(T.eq[x]) || (S.equip[x] && S.equip[x].id === T.eq[x]) ? '' : 'missing'}" data-item="${T.eq[x]}" aria-label="${x}: ${esc(ITEMS[T.eq[x]].name)}">${itemSvg(T.eq[x])}</span>`).join('')}${T.qv ? `<span class="slot" data-item="${T.qv}">${itemSvg(T.qv)}</span>` : ''}</div>
      <p class="empty">${Object.keys(T.eq).length} items${T.spell && SPELL[T.spell] ? ` · casts ${esc(SPELL[T.spell].name)}` : ''}${T.bar ? ` · ability bar: ${T.bar.filter(id => ABIL[id]).map(id => esc(ABIL[id].name)).join(', ') || 'empty'}` : ''}</p>` : `<p class="empty">${uiSet === 'skilling' ? 'No skilling set saved. Put on what you train in (an expert kit, a skill cape, your pouch or quiver), then save it here.' : `No ${nm.toLowerCase()} set saved. Put on the gear you fight with in ${nm.toLowerCase()}, set up your ability bar, then save it here.`}</p>`}
    <div class="btns"><button class="btn" data-do="setwear" data-k="${uiSet}" ${T && !on ? '' : 'aria-disabled="true"'}>${on ? 'Wearing it now' : `Put on ${nm.toLowerCase()} set`}</button><button class="btn" data-do="setsave" data-k="${uiSet}" ${worn ? '' : 'aria-disabled="true"'}>${T ? 'Replace with what I am wearing' : 'Save what I am wearing'}</button></div>
    <p class="empty">Putting on a set takes off anything that is not part of it. You can also switch combat sets from the fight screen.</p>`;
}
function quiverEmpty() { if (!S.qv) return; bankAdd(S.qv.id, S.qv.q); S.qv = null; msg('You empty your quiver into your bank.', 'sys'); }
function equipItem(id) {
  const it = ITEMS[id], r = reqFail(it); if (r) return msg(r, 'warn');
  if (it.slot === 'ammo' && it.stats.rstr != null && quiverWorn()) return quiverLoad(id);
  const was = it.quiver && S.equip.ammo && ITEMS[S.equip.ammo.id].stats.rstr != null ? S.equip.ammo.id : null;
  const q = it.stack ? (S.bank[id] || 0) : 1; if (!q) return;
  bankRemove(id, q); if (was) setTimeout(() => { if (quiverWorn() && !S.qv) { quiverLoad(was); save(); renderSide(true); render(); } }, 0);
  if (S.equip[it.slot] && S.equip[it.slot].id === id) { S.equip[it.slot].q += q; return; }
  unequip(it.slot);
  if (it.twoHand || (it.slot === 'weapon' && offWeapon() && it.style !== 'melee')) unequip('shield');
  if (it.slot === 'shield' && weapon() && weapon().twoHand) unequip('weapon');
  S.equip[it.slot] = { id, q }; sfx('equip'); if (it.kit) refreshSpeed();
  msg(`You equip the ${it.name.toLowerCase()}.`, 'sys');
}
const statLine = it => (it.stats ? Object.entries(it.stats).filter(([, v]) => v).map(([k, v]) => `${STATN[k]} +${v}`).join(', ') : '') +
  (it.req && Object.keys(it.req).length ? '. Requires ' + Object.entries(it.req).map(([k, v]) => `${SKILLS[k].name} ${v}`).join(', ') : '') + (it.speed ? `. Attacks every ${(it.speed * .6).toFixed(1)}s` : '');
// Examine: the item's full info card (what it does, its uses, value), centred on screen; the next tap closes it.
const examine = id => {
  const it = ITEMS[id]; msg(it.slot ? `${it.ex} ${statLine(it)}.` : it.ex);
  setTimeout(() => {
    tipEl.innerHTML = itemInfo(id); tipEl.hidden = false; tipTarget = null;
    const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    tipEl.style.left = Math.max(8, (innerWidth - w) / 2) + 'px'; tipEl.style.top = Math.max(8, (innerHeight - h) / 2) + 'px';
    const close = () => { hideTip(); document.removeEventListener('pointerdown', close, true); };
    document.addEventListener('pointerdown', close, true);
  }, 30);
};

// Player's current offence numbers
// an elemental staff in hand supplies its own rune for spells and teleports
const runeFree = r => { const w = S.equip.weapon && S.equip.weapon.id, m = w && /^staff_(\d+)$/.exec(w); return !!m && RUNES[+m[1]] && RUNES[+m[1]][0] + '_rune' === r; };
function offence() {
  const g = gearStats(), st = styleOf(), s = S.cb.style;
  if (st === 'ranged') { const am = arrows(), ok = am && ITEMS[am.id].stats.rstr != null, rs = S.cb.rstyle; return { st, rs, A: (Lv('ranged') + (rs === 'accurate' ? 3 : 0) + 8) * (g.racc + 64), max: Math.floor(.5 + (Lv('ranged') + 8) * (g.rstr + 64) / 640), xp: rs === 'longrange' ? 'longrange' : 'ranged', ok, why: 'You have no arrows equipped.' }; }
  if (st === 'magic') {
    const sp = SPELL[S.cb.spell];
    const ok = sp && Lv('magic') >= sp.lv && Object.entries(sp.runes).every(([r, q]) => runeFree(r) || have(r) >= q);
    return { st, sp, A: (Lv('magic') + 8) * (g.macc + 64), max: sp ? Math.floor(sp.max * (1 + g.mdmg / 100)) : 0, xp: 'magic', ok, why: !sp || Lv('magic') < sp.lv ? 'Choose a spell you can cast.' : `You're out of runes for ${sp.name}.` };
  }
  return { st, A: (Lv('attack') + (s === 'accurate' ? 3 : s === 'balanced' ? 1 : 0) + 8) * (g.acc + 64), max: Math.floor(.5 + (Lv('strength') + (s === 'aggressive' ? 3 : s === 'balanced' ? 1 : 0) + 8) * (g.str + 64) / 640),
    xp: s === 'aggressive' ? 'strength' : s === 'defensive' ? 'defence' : s === 'balanced' ? 'balanced' : 'attack', ok: true };
}
const dmgType = (o, def) => o.st === 'magic' ? (o.sp ? (o.sp.els && def ? o.sp.els.find(e => def.weak.includes(e)) || o.sp.els.find(e => !def.resist.includes(e)) || o.sp.el : o.sp.el || o.sp.id) : 'wind') : o.st === 'ranged' ? 'pierce' : (weapon() && weapon().dtype) || (weapon() ? 'slash' : 'crush');
const matchup = (m, t) => m.weak.includes(t) ? 'weak' : m.resist.includes(t) ? 'resist' : '';
// damage over time (see DOT in content.js): target.dots = { type: { st (stacks), base, left (hits), next (ticks), n (hits since refreshed) } }
function applyDot(target, type, dmg) {
  const D = DOTS[type], ds = target.dots || (target.dots = {}), x = ds[type];
  if (x) { x.st = Math.min(DOT.maxStack, x.st + 1); x.base = Math.max(x.base, dmg); x.left = D.hits; x.n = 0; }
  else ds[type] = { st: 1, base: Math.max(1, dmg), left: D.hits, next: D.every, n: 0 };
  return ds[type].st;
}
const dotPer = x => x.base * (1 + DOT.perStack * (x.st - 1));
const dotRange = (type, x) => { const f = DOTS[type].fade ? x.n : 0; return [DOT.roll[0] - DOT.fadeLo * f, DOT.roll[1] - DOT.fadeHi * f]; };
const dotLeft = (type, x) => DOTS[type].every * (x.left - 1) + x.next;
// this tick's damage from every effect on target: [[type, dmg], ...]
function tickDots(target) {
  const ds = target.dots, out = []; if (!ds) return out;
  for (const t in ds) {
    const x = ds[t]; if (--x.next > 0) continue;
    x.next = DOTS[t].every;
    const [lo, hi] = dotRange(t, x); out.push([t, Math.max(1, Math.round(dotPer(x) * (lo + Math.random() * (hi - lo))))]);
    x.n++; if (--x.left <= 0) delete ds[t];
  }
  return out;
}
const dotChips = ds => Object.entries(ds || {}).map(([t, x]) => { const [lo, hi] = dotRange(t, x), per = dotPer(x);
  return `<span class="tag" style="border-color:${DOTS[t].color};color:${DOTS[t].color}" title="${DOTS[t].name}${x.st > 1 ? ` ×${x.st} stacks` : ''}: ${Math.max(1, Math.round(per * lo))}-${Math.max(1, Math.round(per * hi))} damage a hit, ${x.left} more hits${DOTS[t].fade ? ', weakening each hit' : ''}">${DOTS[t].name}${x.st > 1 ? ' ' + x.st : ''} · ${Math.round(per)} × ${x.left} · ${secs(dotLeft(t, x))}</span>`; }).join('');
const defRoll = (vs = 'melee') => (Lv('defence') + (styleOf() === 'melee' ? { defensive: 3, balanced: 1 }[S.cb.style] || 0 : styleOf() === 'ranged' && S.cb.rstyle === 'longrange' ? 3 : 0) + 9) * (gearStats()[{ melee: 'def', ranged: 'rdef', magic: 'mdef' }[vs] || 'def'] + 64) * (1 + devBonus()) * (1 + buff('def') + perk('def'));
const monDef = m => (m.def + 9) * (m.db + 64), monAcc = m => (m.att + 9) * (m.ab + 64);
// The food bag: for each food, when it's eaten in fights (0 never, 1 always, 2 bosses and slayer tasks only) and how many to keep;
// for the whole bag, when to eat (at: % of health, 0 = automatic) and which food first (biggest or smallest heal).
const foodCfg = id => Object.assign({ c: 1, keep: 0 }, S.foodcfg[id]);
const foodOk = (id, a) => { const c = foodCfg(id); return have(id) > c.keep && (c.c === 1 || (c.c === 2 && bigFight(a))); };
function bestFood(a = S.act) { const list = S.foodOpt.order === 'small' ? [...FOODS].reverse() : FOODS; for (const id of list) if (foodOk(id, a)) return id; return null; }
const eatAt = worst => S.foodOpt.at ? Math.ceil(maxHp() * S.foodOpt.at / 100) : Math.max(Math.ceil(maxHp() / 2), worst);
/* ---------- Slayer ---------- */
const MASTER = Object.fromEntries(SLAYER_MASTERS.map(M => [M.id, M]));
const onTask = id => !!(S.bty && S.bty.m === id);
const slayPerk = id => !!S.slay.perks[id];
function masterLock(M) {
  const r = M.req, miss = [];
  if (r.cl && combatLv() < r.cl) miss.push(`combat level ${r.cl}`);
  if (r.slayer && Lv('slayer') < r.slayer) miss.push(`${SKILLS.slayer.name} ${r.slayer}`);
  if (r.quest && !questDone(r.quest)) miss.push(`the quest ${QUEST[r.quest].name}`);
  return miss.join(', ');
}
const unlockNeeded = id => SLAYER_SHOP.find(x => x.kind === 'unlock' && x.mon === id);
const assignable = (M, id) => { const m = MON[id]; return m && (!m.bounty || Lv('slayer') >= m.bounty) && !S.slay.blocks.includes(id) && !(unlockNeeded(id) && !slayPerk(unlockNeeded(id).id)); };
const tkBoss = b => b && b.boss != null ? BOSSES[b.boss] : null;
const tkName = b => tkBoss(b) ? tkBoss(b).name : MON[b.m].name;
const masteryRank = id => { const k = S.slay.mk[id] || 0; return SLAY.mastery.at.filter(n => k >= n).length; };
const masteryBonus = id => masteryRank(id) * SLAY.mastery.per;
// a tougher copy of a creature: superior (rare spawn) and/or on a hard contract
const VARIANT = {};
function variantDef(base, sup, hd) {
  const k = base.id + (sup ? ':s' : '') + (hd ? ':h' : '');
  if (!VARIANT[k]) VARIANT[k] = Object.assign({}, base, { hp: Math.round(base.hp * (sup ? SLAY.superior.hp : 1) * (hd ? SLAY.hard.hp : 1)), max: Math.ceil(base.max * (sup ? SLAY.superior.hit : 1) * (hd ? SLAY.hard.hit : 1)),
    def: Math.round(base.def * (sup ? SLAY.superior.def : 1)), name: sup ? `Superior ${base.name.toLowerCase()}` : base.name, sup: sup ? 1 : 0, hard: hd ? 1 : 0 });
  return VARIANT[k];
}
const monOf = f => (f.sup || f.hd) && MON[f.id] ? variantDef(MON[f.id], f.sup, f.hd) : MON[f.id];
function getTask(mid, auto) {
  const M = MASTER[mid]; if (!M) return;
  if (S.bty) return msg(`You already have a task: ${S.bty.left} × ${tkName(S.bty)} left.`, 'warn');
  if (masterLock(M)) return msg(`${M.name} won't give you tasks yet. You need ${masterLock(M)}.`, 'warn');
  // boss contracts: a Delving boss you've beaten before, a few times over (standing orders only take one if your bonfire is lit)
  const BR = SLAY.boss.ruins[mid], ruins = BR ? SKILLS.dungeoneering.actions.map((x, i) => i).filter(i => i >= BR[0] && i <= BR[1] && (S.delve[i] || 0) > 0 && lvl(S.skills.dungeoneering) >= SKILLS.dungeoneering.actions[i].lv) : [];
  if (ruins.length && Math.random() < SLAY.boss.chance && (!auto || bonfireLit())) {
    const i = ruins[Math.floor(Math.random() * ruins.length)], n = rollQ(SLAY.boss.n);
    S.bty = { boss: i, m: null, left: n, n, master: mid, hard: 0 }; jver++;
    return msg(`${M.name} says: "I have a contract for you. Bring down ${BOSSES[i].name} in the ${SKILLS.dungeoneering.actions[i].name.toLowerCase()}, ${n} times."`, 'sys');
  }
  const pool = M.pool.filter(id => assignable(M, id)); if (!pool.length) return msg(`${M.name} has nothing for you right now.`, 'warn');
  const bag = pool.flatMap(id => Array(S.slay.prefs.includes(id) ? SLAY.prefer.weight : 1).fill(id));
  const id = bag[Math.floor(Math.random() * bag.length)], n = Math.round(rollQ(M.size) * (slayPerk('ext') ? 1.5 : 1));
  S.bty = { m: id, left: n, n, master: mid, hard: S.slay.hard ? 1 : 0 }; jver++;
  msg(`${M.name} says: "Go and slay ${n} ${MON[id].name.toLowerCase()}s."${S.bty.hard ? ' (hard contract)' : ''}`, 'sys');
}
// finishing a task: tokens, the completion xp, and (with standing orders) the next task from the same master
function taskComplete(b, xp) {
  const M = MASTER[b.master] || SLAYER_MASTERS[0], nm = tkName(b);
  S.slay.streak++; S.slay.tasks++; S.st.slayTasks = (S.st.slayTasks || 0) + 1;
  const mult = S.slay.streak % 50 === 0 ? SLAYER_STREAK.every50 : S.slay.streak % 10 === 0 ? SLAYER_STREAK.every10 : 1;
  const tok = Math.round(M.tokens * mult * (b.hard ? SLAY.hard.pay : 1) * (b.boss != null ? SLAY.boss.pay : 1) * (slayPerk('hoard') ? 1.25 : 1));
  S.slay.tokens += tok; gainXp('slayer', xp);
  msg(`Task complete: ${b.n} × ${nm}! ${M.name} rewards you ${tok} slayer token${tok > 1 ? 's' : ''}${mult > 1 ? ` (task streak ${S.slay.streak}: ×${mult})` : ''}. Streak: ${S.slay.streak}.`, 'rare');
  S.bty = null; jver++;
  if (slayPerk('orders') && S.slay.auto) { getTask(b.master, true); if (S.bty && S.act) S.act.handoff = 1; }
}
// go to your current task (used by standing orders): true if you're now fighting it or on the way
function slayGo() {
  const b = S.bty, a = S.act; if (!b) return false;
  if (b.boss != null) { const ac = SKILLS.dungeoneering.actions[b.boss]; if (a && a.s === 'dungeoneering' && a.a === ac.id) return true; start('dungeoneering', ac.id); }
  else { if (a && a.s === 'combat' && a.a === b.m) return true; startFight(b.m); }
  return S.act !== a || !!S.trav;
}
function slayBoss(i) {   // a Delving boss falls while you hold a contract on it
  const b = S.bty; if (!b || b.boss !== i) return;
  gainXp('slayer', Math.round(BOSSES[i].hp * SLAY.boss.xp * XP_TUNE.slayer * (slayPerk('instinct') ? 1.1 : 1)));
  if (--b.left <= 0) taskComplete(b, Math.round(BOSSES[i].hp * b.n * .5)); else { msg(`Contract: ${b.left} more of ${BOSSES[i].name} to go.`, 'sys'); jver++; }
}
function slayShop(id) {
  const x = SLAYER_SHOP.find(y => y.id === id); if (!x) return;
  if ((x.kind === 'perk' || x.kind === 'unlock') && slayPerk(id)) return msg('You already have that.', 'warn');
  if (x.kind === 'use' && !S.bty) return msg('You need a task for that.', 'warn');
  if ((id === 'block' || id === 'prefer') && S.bty.boss != null) return msg('That only works on a creature task, not a boss contract.', 'warn');
  if (id === 'block' && S.slay.blocks.length >= 3) return msg('You can only block 3 creatures.', 'warn');
  if (id === 'prefer' && S.slay.prefs.includes(S.bty.m)) return msg(`${MON[S.bty.m].name} is already preferred.`, 'warn');
  if (id === 'prefer' && S.slay.prefs.length >= SLAY.prefer.max) return msg(`You can only prefer ${SLAY.prefer.max} creatures. Remove one first.`, 'warn');
  if (S.slay.tokens < x.cost) return msg(`You need ${x.cost} slayer tokens (you have ${S.slay.tokens}).`, 'warn');
  S.slay.tokens -= x.cost; jver++;
  if (id === 'skip') { msg(`You drop your task (${tkName(S.bty)}). Your streak is safe.`, 'sys'); S.bty = null; }
  else if (id === 'prefer') { S.slay.prefs.push(S.bty.m); msg(`Masters will send you after ${MON[S.bty.m].name.toLowerCase()}s twice as often.`, 'sys'); }
  else if (id === 'block') { S.slay.prefs = S.slay.prefs.filter(x => x !== S.bty.m); S.slay.blocks.push(S.bty.m); msg(`You'll never be assigned ${MON[S.bty.m].name.toLowerCase()}s again.`, 'sys'); S.bty = null; }
  else if (x.kind === 'item') { bankAdd(id, 1); msg(`You buy a ${x.name.toLowerCase()}. It's in your bank.`, 'sys'); }
  else { S.slay.perks[id] = 1; msg(`Unlocked: ${x.name}. ${x.desc}`, 'lvl'); }
  refreshSpeed();
}
// bonus against your current task: Slayer focus and the slayer helm
const taskBonus = def => (onTask(def.id) ? (slayPerk('focus') ? .1 : 0) + (S.equip.head && S.equip.head.id === 'slayer_helm' ? .15 : 0) : 0) + masteryBonus(def.id);
const ABIL = Object.fromEntries(ABILITIES.map(x => [x.id, x]));
const abilOpen = x => Lv(x.skill) >= x.lv;
const abilStyleOk = x => !x.style || x.style === styleOf();
// enemies in the current fight; a boss fight in Delving uses the scaled boss for non-minion foes
const inFight = () => !!(S.act && (S.act.s === 'combat' || (S.act.s === 'dungeoneering' && (S.act.ph === 'boss' || S.act.ph === 'room')) || (S.act.s === 'farming' && S.act.ph === 'fight')));
const foeDef = (a, f) => a.s === 'combat' || a.s === 'farming' || f.minion || (a.s === 'dungeoneering' && a.ph === 'room') ? monOf(f) : bossAt(ruinIdx(a.a), a.run && a.run.deep);
const reachDelay = () => ((wClass().reach || 0) + (styleOf() === 'ranged' && S.cb.rstyle === 'longrange' ? 1 : 0)) * ((weapon() && weapon().speed) || 4);
const quiverSave = () => (quiverWorn() || {}).quiver || 0;
const ammoSave = () => .2 + quiverSave();
const newFoe = (def, minion) => ({ id: def.id, hp: def.hp, mt: def.speed + (minion ? 0 : reachDelay()), cd: {}, minion: !!minion });
const liveFoes = a => (a.foes || []).filter(f => f.hp > 0);
function target(a) { let f = a.foes[a.tgt]; if (!f || f.hp <= 0) { a.tgt = a.foes.findIndex(x => x.hp > 0); f = a.foes[a.tgt]; } return f; }
function spawnPack(a) {
  const m = MON[a.a], r = Math.random(), task = onTask(m.id), hd = task && S.bty.hard ? 1 : 0, sup = task && slayPerk('superior') && Math.random() < SLAY.superior.chance ? 1 : 0;
  const n = m.bounty || sup ? 1 : r < PACK.three ? 3 : r < PACK.three + PACK.two ? 2 : 1;
  a.foes = Array.from({ length: n }, () => { const f = newFoe(sup || hd ? variantDef(m, sup, hd) : m); if (sup) f.sup = 1; if (hd) f.hd = 1; return f; }); a.tgt = 0; a.mt0 = 0;
  if (sup) msg(`A superior ${m.name.toLowerCase()} lumbers into view!`, 'rare');
  if (n > 1 && !quiet) msg(`A pack of ${n} ${m.name.toLowerCase()}s attacks!`, 'warn');
}
function startFight(id) {
  const o = offence(); if (!o.ok) return msg(o.why, 'warn');
  const m = MON[id];
  if (S.trav) return msg(`You're on the road to ${MAPR[S.trav.to].name}.`, 'warn');
  if (m.bounty && Lv('slayer') < m.bounty) return msg(`You need ${SKILLS.slayer.name} level ${m.bounty} to hunt the ${m.name.toLowerCase()}.`, 'warn');
  if (m.bounty && !onTask(id)) return msg(`The ${m.name.toLowerCase()} is a slayer creature: you can only hunt it while a slayer master has assigned it to you.`, 'warn');
  if (m.region && S.loc !== m.region) return travel(m.region, { fight: id });
  S.act = { s: 'combat', a: id, pt: 1, r: 0 }; spawnPack(S.act); dirty = true; refreshSpeed();
  msg(`You attack the ${m.name.toLowerCase()}.`, 'sys'); render();
}
function runAway() {
  const a = S.act; if (!inFight()) return;
  const ch = PACK.runBase + Lv('agility') * PACK.runPerAgility;
  if (Math.random() < ch) { if (a.s === 'farming') { msg('You slip away into the undergrowth and keep foraging.', 'sys'); Object.assign(a, { ph: null, foes: null, p: 0 }); dirty = true; return; }
    msg('You get away safely.', 'sys'); if (a.s === 'dungeoneering') { a.ph = null; a.p = 0; a.run = null; } stop(); return; }
  msg("You try to run but can't break away! Your enemies strike as you turn.", 'warn');
  for (const f of liveFoes(a)) enemyHit(a, f, foeDef(a, f), 1);
}
function regen() { if (S.cb.hp > maxHp()) S.cb.hp = maxHp(); if (S.cb.hp < maxHp() && ++S.cb.regen >= 10) { S.cb.regen = 0; S.cb.hp++; dirty = true; } }
// damage one enemy. o = offence(); opts: mult, acc, dot, stun, lifesteal
function hitFoe(a, f, def, o, opts = {}) {
  if (f.shield > 0) { splat(0, 'mon', 'resist'); return 0; }
  let crit = false;
  const wc = wClass(), armour = 1 - Math.min(.6, (wc.pen || 0) + (f.sund || 0));
  const tr = def.trait || null, tAcc = tr && ((tr.k === 'evasive' && ((weapon() && weapon().speed) || 4) >= tr.speed) || (tr.k === 'aloft' && o.st === 'melee' && !wc.reach)) ? tr.acc : 1;
  const t = dmgType(o, def), mu = matchup(def, t), favored = GOD[S.pray.god] && def.faction === GOD[S.pray.god].enemy ? buff('favored') : 0;
  let dmg = Math.random() < hitChance(o.A * (1 + devBonus()) * (1 + buff('acc') + buff({ melee: 'melAcc', ranged: 'rngAcc', magic: 'magAcc' }[o.st]) + taskBonus(def) + (opts.acc || 0)) * (mu === 'weak' ? 1.15 : 1) * tAcc, monDef(def) * armour) ? 1 + Math.floor(Math.random() * Math.max(1, o.max)) : 0;
  if (dmg) dmg = Math.max(1, Math.round(dmg * (opts.mult || 1) * (1 + (wc.dmg || 0)) * (mu === 'weak' ? 1.35 : mu === 'resist' ? .6 : 1) * (1 + buff({ melee: 'mel', ranged: 'rng', magic: 'mag' }[o.st]) + perk('dmg') + buff('dmg') + favored + taskBonus(def) + resBonus(o, f) + (f.expo > 0 ? ELEM_NUM.expose : 0)) * (Math.random() < buff('double') ? 2 : 1) * (crit = Math.random() < (gearStats().crit + (wc.crit || 0)) / 100, crit ? CRIT.mult : 1)));
  if (dmg && tr && tr.k === 'plated') dmg = Math.max(1, dmg - platedFlat(def));
  const pd = opts.dot ? [opts.dot, 1] : wc.bleed && t === 'slash' ? ['bleed', wc.bleed] : PLAYER_DOTS[t];
  if (dmg && pd && !def.immune.includes(pd[0]) && Math.random() < pd[1]) applyDot(f, pd[0], Math.round(o.max * .15));
  if (dmg && opts.coat) { const C = COATS[opts.coat]; if (C && Math.random() < C.ch) { if (C.dot && !def.immune.includes(C.dot)) applyDot(f, C.dot, Math.max(1, Math.round(o.max * .2))); if (C.stun) f.stun = Math.max(f.stun || 0, C.stun); } }
  if (dmg && opts.stun) f.stun = Math.max(f.stun || 0, opts.stun);
  else if (dmg && wc.stunCh && Math.random() < wc.stunCh) f.stun = Math.max(f.stun || 0, 2);
  if (dmg && f.ward > 0) { const ab = Math.min(dmg, f.ward); f.ward -= ab; dmg -= ab; if (f.ward <= 0) msg(`The crystal shell around ${def.name} shatters!`, 'gain'); if (!dmg) { splat(ab, 'mon', 'resist'); dirty = true; return 0; } }
  const dealt = Math.min(dmg, f.hp); f.hp -= dealt;
  if (dealt && tr && tr.k === 'thorns' && o.st === 'melee') { const bk = Math.max(1, Math.round(dealt * tr.back)); S.cb.hp -= bk; splat(bk, 'you', 'dot-burn'); }
  if (dealt) {
    if (o.xp === 'balanced') for (const k of ['attack', 'strength', 'defence']) gainXp(k, dealt * 4 / 3);
    else if (o.xp === 'longrange') { gainXp('ranged', dealt * 2); gainXp('defence', dealt * 2); }
    else gainXp(o.xp, dealt * (o.st === 'magic' ? 2 : 4));
    gainXp('vitality', dealt * 4 / 3);
    const g = gearStats();
    if (g.leech || opts.lifesteal) S.cb.hp = Math.min(maxHp(), S.cb.hp + Math.floor(dealt * ((g.leech || 0) / 100 + (opts.lifesteal || 0))));
    if (g.venom && !def.immune.includes('poison') && !(f.dots && f.dots.poison) && Math.random() < g.venom / 100) applyDot(f, 'poison', Math.max(1, Math.round(o.max * .15)));
    if (Math.random() < buff('ppHit')) S.pray.pp = Math.min(maxPP(), S.pray.pp + 1);
  }
  splat(dealt, 'mon', (mu + (crit && dealt ? ' crit' : '')).trim()); dirty = true;
  return dealt;
}
// normal auto-attack: uses ammo / runes and stamina
function playerAttack(a) {
  const o = offence(); if (!o.ok) { stop(o.why); return false; }
  const f = target(a); if (!f) return true;
  if (o.st === 'ranged' && Math.random() >= ammoSave()) { const am = arrows();
    if (--am.q <= 0) { if (quiverWorn()) { const id = am.id, n = Math.min(quiverWorn().cap, S.bank[id] || 0); if (n > 0) { bankRemove(id, n); S.qv = { id, q: n }; if (!quiet) msg(`Your quiver runs dry: you refill it with ${fmt(n)} ${ITEMS[id].name.toLowerCase()}s from your bank.`, 'sys'); } else S.qv = null; } else delete S.equip.ammo; } }
  let coat = null;
  if (o.st === 'ranged' && S.cb.coat) { if (have(S.cb.coat) > 0) { take(S.cb.coat, 1); coat = S.cb.coat; } else { msg(`You're out of ${ITEMS[S.cb.coat].name.toLowerCase()}.`, 'warn'); S.cb.coat = ''; } }
  if (o.st === 'magic') { for (const [r, q] of Object.entries(o.sp.runes)) if (!runeFree(r)) useRune(r, q); gainXp('magic', o.sp.xp); }
  sfx('atk', o.st); { const R = STYLE_RES[o.st], sp = o.st === 'magic' ? o.sp : null, opts = coat ? { coat } : sp && sp.leech ? { lifesteal: sp.leech } : {};
    let hit = 0; for (const t of sp && sp.aoe ? liveFoes(a) : [f]) if (hitFoe(a, t, foeDef(a, t), o, opts)) hit = 1;   // flares hit every enemy
    if (hit && R) { if (o.st === 'ranged') { if (Math.random() < R.ch) resGain('ranged', 1, f); } else resGain(o.st, R.hit); } }
  if (--S.mine.stam <= 0) { S.mine.stam = 0; S.mine.rest = restTicks(); msg('You run out of stamina and back off to catch your breath.', 'sys'); }
  return true;
}
// style resource: Fury (melee), Marks on an enemy (ranged), Charge (magic). See STYLE_RES.
const resNow = (st, f) => st === 'melee' ? S.cb.fury || 0 : st === 'magic' ? S.cb.charge || 0 : st === 'ranged' ? (f && f.mk) || 0 : 0;
const resBonus = (o, f) => STYLE_RES[o.st] ? resNow(o.st, f) * STYLE_RES[o.st].dmg : 0;
function resGain(st, n, f) {
  const R = STYLE_RES[st]; if (!R || !n) return;
  if (st === 'melee') S.cb.fury = Math.min(R.max, (S.cb.fury || 0) + n); else if (st === 'magic') S.cb.charge = Math.min(R.max, (S.cb.charge || 0) + n); else if (f) f.mk = Math.min(R.max, (f.mk || 0) + n);
}
const elemOne = e => ELEM_FX[e] || ELEM_OTHER;
const spellEls = sp => sp ? (sp.els || [sp.el || sp.id]) : [];
function elemOf(o) {       // the effect an elemental ability carries: one element, or both of a burst spell's
  const out = {}; for (const e of spellEls(o.sp)) { const x = elemOne(e); for (const k in x) if (k !== 't') out[k] = k === 'dot' ? (out.dot || x.dot) : Math.max(out[k] || 0, x[k]); if (x.dot && out.dot !== x.dot) out.dot2 = x.dot; }
  return out;
}
const elemText = sp => [...new Set(spellEls(sp).map(e => elemOne(e).t))].join(' and ');
function useAbility(id, auto) {
  const x = ABIL[id], a = S.act, say = (t) => auto ? 0 : msg(t, 'warn');
  if (!x || x.type !== 'active') return 0;
  if (!inFight()) return say('Abilities can only be used in a fight.');
  if (!abilOpen(x)) return say(`${x.name} needs ${SKILLS[x.skill].name} level ${x.lv}.`);
  if (!abilStyleOk(x)) return say(`${x.name} needs a ${x.style} weapon.`);
  if ((S.cd[id] || 0) > 0) return 0;
  if (S.cb.stun > 0) return say("You're stunned!");
  if (S.mine.stam < x.stam) return say(`Not enough stamina for ${x.name}.`);
  const fx = x.fx, o = offence(), st = o.st, tg = target(a);
  if ((fx.mult != null || fx.markOnly) && !tg) return 0;
  if (fx.spend && !resNow(st, tg)) return say(`${x.name} needs ${STYLE_RES[st].name} to spend.`);
  if (fx.spend && resNow(st, tg) >= STYLE_RES[st].max) S.st.fullfin = (S.st.fullfin || 0) + 1;
  S.mine.stam -= x.stam; S.cd[id] = x.cd;
  if (fx.heal) S.cb.hp = Math.min(maxHp(), S.cb.hp + Math.round(maxHp() * fx.heal));
  if (fx.tb) S.cb.tb.push({ id, b: fx.tb, left: fx.dur });
  if (fx.markOnly) resGain('ranged', fx.markOnly, tg);
  if (fx.mult != null) {
    const list = fx.aoe ? liveFoes(a) : [tg], spent = fx.spend ? resNow(st, tg) : 0; let healed = 0, refund = 0;
    for (const f of list) for (let h = 0; h < (fx.hits || 1); h++) { if (f.hp <= 0) break;
      const def = foeDef(a, f), el = fx.elem ? elemOf(o) : null, per = fx.spend ? (st === 'ranged' ? resNow(st, f) : spent) : 0;
      const opts = { mult: (fx.mult + (fx.per || 0) * per) * (el && el.bonus ? 1 + el.bonus : 1), acc: (fx.acc || 0) + ((el && el.acc) || 0), dot: fx.dot || (el && el.dot), stun: fx.stun || (el && el.stun), lifesteal: fx.lifesteal || (el && el.lifesteal) };
      if (fx.spend && st === 'ranged') f.mk = 0;
      const dealt = hitFoe(a, f, def, o, opts);
      if (dealt && el) { if (el.sunder) f.sund = Math.max(f.sund || 0, el.sunder); if (el.weaken) f.weak = Math.max(f.weak || 0, el.weaken); if (el.expose) f.expo = Math.max(f.expo || 0, el.expose);
        if (el.dot2 && !def.immune.includes(el.dot2) && f.hp > 0) applyDot(f, el.dot2, Math.round(o.max * .15)); if (el.heal && !healed) { healed = 1; S.cb.hp = Math.min(maxHp(), S.cb.hp + Math.round(maxHp() * el.heal)); } if (el.charge && !fx.spend && !refund) { refund = 1; resGain('magic', el.charge); } }
      if (dealt && fx.mark) resGain('ranged', fx.mark, f); }
    if (fx.spend && st === 'melee') S.cb.fury = 0; if (fx.spend && st === 'magic') S.cb.charge = 0;
    if (fx.gain) resGain(st, fx.gain);
  }
  if (!quiet) msg(`You use ${x.name}!`, 'sys'); dirty = true; if (!auto) render();
  return 1;
}
// Auto-fire: is this a sensible moment for the ability? (Players tapping it themselves are not held to any of this.)
function autoWants(x, a) {
  const fx = x.fx, st = styleOf(), tg = target(a), R = STYLE_RES[st];
  if (fx.heal) return S.cb.hp < maxHp() * AUTO_AB.heal;
  if (fx.tb && fx.tb.dr) return S.cb.hp < maxHp() * AUTO_AB.guard && !S.cb.tb.some(t => t.b.dr);
  if (fx.tb) return !!tg && !S.cb.tb.some(t => t.id === x.id);
  if (!tg || tg.shield > 0) return false;
  if (fx.spend) return resNow(st, tg) >= R.max;
  if (fx.markOnly) return (tg.mk || 0) <= STYLE_RES.ranged.max - fx.markOnly;
  if (fx.aoe && !fx.dot && !fx.elem && !fx.stun && liveFoes(a).length < AUTO_AB.aoeMin) return false;
  if (fx.stun && !fx.aoe && tg.stun > 0) return false;
  return true;
}
function autoAbilities(a) {
  if (S.opt.autoAb === false || S.cb.stun > 0 || S.mine.rest > 0) return;
  if ((a.ag = (a.ag || 0) - 1) > 0) return;
  // heals and guards first when they are needed; then take turns along the bar, starting after the last one used
  const ok = id => { const x = ABIL[id]; return x && x.type === 'active' && !S.autoOff[id] && !(S.cd[id] > 0) && S.mine.stam >= x.stam && abilOpen(x) && abilStyleOk(x) && autoWants(x, a); };
  const n = S.bar.length, from = (S.bar.indexOf(a.al) + 1) % Math.max(1, n), turn = Array.from({ length: n }, (_, i) => S.bar[(from + i) % n]);
  const pick = S.bar.find(id => ok(id) && (ABIL[id].fx.heal || (ABIL[id].fx.tb && ABIL[id].fx.tb.dr) || ABIL[id].fx.spend)) || turn.find(ok);
  if (pick && useAbility(pick, true)) { a.ag = AUTO_AB.gap; a.al = pick; }
}
// weapon special attack (WSPECIALS): costs stamina, has a cooldown; auto-special uses it when your stamina is high
function useSpecial(auto) {
  const a = S.act, x = wSpec(); if (!x || !inFight()) return;
  if ((S.cd.spec || 0) > 0 || S.mine.rest > 0) return;
  if (S.cb.stun > 0) return auto ? 0 : msg("You're stunned!", 'warn');
  if (S.mine.stam < x.stam) return auto ? 0 : msg(`Not enough stamina for ${x.name}.`, 'warn');
  const o = offence(); if (!o.ok) return auto ? 0 : msg(o.why, 'warn');
  S.mine.stam -= x.stam; S.cd.spec = x.cd;
  if (x.guard) S.cb.tb.push({ id: 'spec', b: { dr: x.guard }, left: 5 });
  const list = x.aoe ? liveFoes(a) : [target(a)].filter(Boolean);
  for (let h = 0; h < (x.hits || 1); h++) for (const f of list) if (f.hp > 0) {
    hitFoe(a, f, foeDef(a, f), o, { mult: x.mult, acc: (x.acc || 0) + (x.sure ? 50 : 0), stun: x.stun, dot: x.dot });
    if (x.sunder) f.sund = Math.max(f.sund || 0, x.sunder);
  }
  if (!auto && !quiet) msg(`You use ${x.name}!`, 'sys');
  dirty = true; if (!auto) render();
}
// an enemy attacks (or uses one of its abilities)
function enemyHit(a, f, def, mult = 1) {
  if (Math.random() < .35) sfx('voice', def);
  let dmg = Math.random() < hitChance(monAcc(def), defRoll(def.atk)) ? 1 + Math.floor(Math.random() * def.max) : 0;
  const tr = (!f.minion && def.trait) || null;
  if (dmg) dmg = Math.max(1, Math.round(dmg * mult * (f.weak > 0 ? 1 - ELEM_NUM.weaken : 1) * (f.enr ? 1 + ENEMY_ABIL.enrage : 1) * (tr && tr.k === 'frenzy' ? frenzyMult(f, tr) : 1) * (1 - Math.min(.9, buff('dr') + gearStats().dr / 100 + famFx('dr')))));
  S.cb.hp -= dmg; splat(dmg, 'you'); dirty = true; if (dmg && styleOf() === 'melee') resGain('melee', STYLE_RES.melee.hurt);
  { const rf = buff('reflect') + famFx('reflect'); if (dmg && rf) { const r = Math.max(1, Math.round(dmg * rf)); f.hp -= r; if (famFx('reflect')) splat(r, 'mon', 'fam'); } }
  const dt = def.dots.length && def.dots[Math.floor(Math.random() * def.dots.length)];
  if (dmg && tr && tr.k === 'plague') { if (Math.random() < tr.ch) inflict(def, 'poison'); }
  else if (dmg && dt && !buffImmune(dt) && Math.random() < .2) inflict(def, dt);
  if (dmg && tr && tr.k === 'undertow') { const d = undertowDrain(tr); if (d && S.mine.rest <= 0) { S.mine.stam -= d; if (S.mine.stam <= 0) { S.mine.stam = 0; S.mine.rest = restTicks(); msg(`${def.name} drags the breath out of you: you back off to recover.`, 'fail'); } } }
  if (dmg && tr && tr.k === 'hunger' && f.hp > 0) f.hp = Math.min(def.hp, f.hp + Math.round(dmg * tr.heal));
  return dmg;
}
function inflict(def, dt) {
  if (buffImmune(dt)) return;
  const st = applyDot(S.cb, dt, Math.round(def.max * .2));
  msg(st > 1 ? `${def.depth != null ? def.name : 'The ' + def.name.toLowerCase()} deepens it: ${DOTS[dt].name} ${st}!` : `${def.depth != null ? def.name : 'The ' + def.name.toLowerCase()} leaves you ${DOTS[dt].verb}!`, 'fail');
  if (potFight('potion_0', S.act)) drink('potion_0', true);
}
function enemyAbility(a, f, def) {
  if (!def.abil || !def.abil.length || Math.random() >= ENEMY_ABIL.chance) return false;
  const ready = def.abil.filter(x => x.k !== 'enrage' && !(f.cd[x.name] > 0) && !(x.k === 'heal' && f.hp > def.hp * .6) && !(x.k === 'summon' && liveFoes(a).length >= 3));
  if (!ready.length) return false;
  const x = ready[Math.floor(Math.random() * ready.length)]; f.cd[x.name] = ENEMY_ABIL.cd;
  const nm = def.name;
  if (x.k === 'summon') { const m = MON[x.minion]; a.foes.push(newFoe(m, true)); msg(`${nm} uses ${x.name}: a ${m.name.toLowerCase()} joins the fight!`, 'warn'); }
  else if (x.k === 'dot') { msg(`${nm} uses ${x.name}!`, 'warn'); enemyHit(a, f, def); inflict(def, x.dot); }
  else if (x.k === 'slam') { msg(`${nm} uses ${x.name}!`, 'warn'); enemyHit(a, f, def, ENEMY_ABIL.slam); }
  else if (x.k === 'stun') { msg(`${nm} uses ${x.name}! You're stunned.`, 'warn'); enemyHit(a, f, def); S.cb.stun = ENEMY_ABIL.stun; }
  else if (x.k === 'heal') { f.hp = Math.min(def.hp, f.hp + Math.round(def.hp * ENEMY_ABIL.heal)); msg(`${nm} uses ${x.name} and recovers.`, 'warn'); }
  else if (x.k === 'drain') { S.pray.pp = Math.max(0, S.pray.pp - ENEMY_ABIL.drain - def.tier); msg(`${nm} uses ${x.name}, draining your prayer.`, 'warn'); }
  else if (x.k === 'shield') { f.shield = ENEMY_ABIL.shield; msg(`${nm} uses ${x.name} and can't be hurt for a moment.`, 'warn'); }
  dirty = true; return true;
}
function bookDrop(m, id, n) { const d = S.slay.drops[m.id] || (S.slay.drops[m.id] = {}); d[id] = (d[id] || 0) + n; }
function kill(m) {
  S.kills[m.id] = (S.kills[m.id] || 0) + 1; clueKill(m);
  regionLoot((id, q) => { give(id, q); });
  give('coins', rollQ(m.coins));
  bpRoll(BP.kill * (m.bounty ? 3 : 1));
  const buried = godKill(m, false);
  for (const [id, q] of m.always) if (!(buried && BONE_IDS.has(id))) { give(id, q); bookDrop(m, id, q); }
  const b = S.bty, task = b && b.boss == null && b.m === m.id, base = MON[m.id] || m, top = masteryRank(m.id) >= SLAY.mastery.at.length;
  if (task) {
    gainXp('slayer', base.hp * XP_TUNE.slayer * (slayPerk('instinct') ? 1.1 : 1) * (m.sup ? SLAY.superior.xp : 1) * (b.hard ? SLAY.hard.pay : 1));
    const r0 = masteryRank(m.id); S.slay.mk[m.id] = (S.slay.mk[m.id] || 0) + 1;
    if (masteryRank(m.id) > r0) { const r1 = masteryRank(m.id); msg(`Mastery: you are now ${an(SLAY.mastery.names[r1].toLowerCase())} of the ${base.name.toLowerCase()} (rank ${r1}): +${Math.round(r1 * SLAY.mastery.per * 100)}% accuracy and damage against it${r1 >= SLAY.mastery.at.length ? `, and +${Math.round(SLAY.mastery.unique * 100)}% to its rare drops` : ''}.`, 'lvl'); jver++; }
    if (m.sup) { const tk = Math.max(1, Math.round((MASTER[b.master] || SLAYER_MASTERS[0]).tokens * SLAY.superior.tokens * (slayPerk('hoard') ? 1.25 : 1))); S.slay.tokens += tk; S.slay.sup++; msg(`The superior ${base.name.toLowerCase()} falls: ${tk} slayer token${tk > 1 ? 's' : ''} and a rich haul of Slayer xp.`, 'rare'); jver++; }
    if (--b.left <= 0) taskComplete(b, Math.round(base.hp * b.n * .25 * (b.hard ? SLAY.hard.pay : 1)));
  }
  const luck = (task && S.equip.ring && S.equip.ring.id === 'fortune_ring' ? 1.2 : 1) * (m.sup ? SLAY.superior.drops : 1);
  for (const [id, ch, q] of m.drops) if (Math.random() < Math.min(.95, ch * luck * (top && ch <= .02 ? 1 + SLAY.mastery.unique : 1))) { const n = rollQ(q); give(id, n); bookDrop(m, id, n); msg(`The ${m.name.toLowerCase()} drops ${n > 1 ? n + ' × ' : ''}${ITEMS[id].name.toLowerCase()}!`, 'rare'); }
  msg(`You defeat the ${m.name.toLowerCase()}.`, 'gain');
}
// One tick of a fight (combat or a Delving boss). Enemies that die are passed to onDie. Returns 'down', 'stop' or null.
function fightTick(a, onDie) {
  a.ft = (a.ft || 0) + 1;   // fight timer, shown on the combat panel
  // ticking effects
  for (const k in S.cd) if (--S.cd[k] <= 0) delete S.cd[k];
  S.cb.tb = S.cb.tb.filter(t => --t.left > 0);
  if (buff('regen') && (a.hr = (a.hr || 0) + 1) >= 5) { a.hr = 0; if (S.cb.hp < maxHp()) { S.cb.hp = Math.min(maxHp(), S.cb.hp + buff('regen')); dirty = true; } }
  for (const [pdt, pdmg] of tickDots(S.cb)) { S.cb.hp -= pdmg; splat(pdmg, 'you', 'dot-' + pdt); dirty = true; }
  for (const f of liveFoes(a)) {
    const def = foeDef(a, f);
    for (const k in f.cd) f.cd[k]--;
    if (f.shield > 0) f.shield--; if (f.weak > 0) f.weak--; if (f.expo > 0) f.expo--;
    f.age = (f.age || 0) + 1;
    const tr = (!f.minion && def.trait) || null;
    if (tr && tr.k === 'mend' && f.age % tr.every === 0 && f.hp > 0 && f.hp < def.hp && !(f.dots && Object.keys(f.dots).length)) { f.mnd = (f.mnd || 0) + def.hp * tr.heal; const up = Math.floor(f.mnd); if (up > 0) { f.mnd -= up; f.hp = Math.min(def.hp, f.hp + up); dirty = true; } }
    if (tr && tr.k === 'dragonfire' && f.age % tr.every === 0 && !(f.stun > 0)) { const fd = Math.max(1, Math.round(def.max * tr.mult * (.6 + .4 * Math.random()) * (hasShield() ? tr.shield : 1)));
      if (!f.df) { f.df = 1; msg(`${def.name} breathes fire${hasShield() ? ': you raise your shield' : ' and you have no shield to hide behind'}!`, 'warn'); }
      S.cb.hp -= fd; splat(fd, 'you', 'dot-burn'); dirty = true; }
    for (const [mdt, md] of tickDots(f)) { f.hp -= md; splat(md, 'mon', 'dot-' + mdt); dirty = true; }
    if (def.regen && f.hp > 0 && f.hp < def.hp && (f.rg = (f.rg || 0) + 1) >= 5) { f.rg = 0; f.hp = Math.min(def.hp, f.hp + Math.ceil(def.hp * def.regen * (def.depth != null ? .5 : 1))); }
    if (!f.enr && def.abil && def.abil.some(x => x.k === 'enrage') && f.hp > 0 && f.hp < def.hp * .3) { f.enr = 1; msg(`${def.name} becomes enraged!`, 'warn'); }
  }
  // familiar
  const fighters = famDefs().filter(f => f.hit);
  if (fighters.length && target(a) && (a.fmt = (a.fmt || 4) - 1) <= 0) {
    a.fmt = 4;
    for (const fm of fighters) { const ft = target(a); if (!ft) break; const fd = Math.random() < .8 ? Math.min(ft.hp, 1 + Math.floor(Math.random() * fm.hit)) : 0;
      ft.hp -= fd; splat(fd, 'mon', 'fam'); if (fd) gainXp('summoning', fd * .5); dirty = true; }
  }
  // player: stunned, resting, or attacking
  if (S.cb.stun > 0) S.cb.stun--;
  else if (S.mine.rest > 0) { if (--S.mine.rest === 0) S.mine.stam = maxStam(); }
  else if (--a.pt <= 0) { a.pt = ((weapon() && weapon().speed) || 4) - (styleOf() === 'ranged' && S.cb.rstyle === 'rapid' ? 1 : 0) + liveFoes(a).reduce((v, f) => { const tr = !f.minion && foeDef(a, f).trait; return Math.max(v, tr && tr.k === 'chill' && chilled(tr) ? tr.slow : 0); }, 0); if (!playerAttack(a)) return 'stop'; }
  if (S.opt.autoSpec !== false && wSpec() && S.cb.stun <= 0 && !(S.cd.spec > 0) && S.mine.stam >= Math.max(wSpec().stam, maxStam() * .7)) useSpecial(true);
  autoAbilities(a);
  // deaths so far
  for (const f of a.foes) if (f.hp <= 0 && !f.dead) { f.dead = 1; f.dots = null; sfx('die', foeDef(a, f)); onDie(f, foeDef(a, f)); }
  // enemies act
  for (const f of liveFoes(a)) {
    const def = foeDef(a, f);
    if (f.stun > 0) { f.stun--; continue; }
    if (--f.mt <= 0) { f.mt = def.speed; if (def.max > 0 && !enemyAbility(a, f, def)) enemyHit(a, f, def); }   // max hit 0: a passive animal that never fights back
  }
  for (const f of a.foes) if (f.hp <= 0 && !f.dead) { f.dead = 1; f.dots = null; sfx('die', foeDef(a, f)); onDie(f, foeDef(a, f)); }
  // eating, lifeward, knock-out
  const worst = Math.max(0, ...liveFoes(a).map(f => foeDef(a, f).max));
  // portents (Starlore) heal you automatically when your health drops below a quarter
  if (liveFoes(a).length && S.cb.hp > 0 && S.cb.hp < maxHp() * PORTENT.at) for (const [id, pct] of PORTENT.list) if (have(id)) { take(id, 1); S.cb.hp = Math.min(maxHp(), S.cb.hp + Math.ceil(maxHp() * pct)); msg(`Your ${ITEMS[id].name.toLowerCase()} flares and heals you.`, 'gain'); dirty = true; break; }
  if (liveFoes(a).length && (S.cb.hp <= eatAt(worst) || S.cb.hp <= worst)) {
    const fd = bestFood(a);
    if (fd) { take(fd, 1); S.cb.hp = Math.min(maxHp(), S.cb.hp + ITEMS[fd].heal); a.pt++; sfx('eat'); msg(`You eat the ${ITEMS[fd].name.toLowerCase()}.`, 'sys'); dirty = true; }
    else if (S.cb.hp > 0 && S.cb.hp <= worst) { stop("You're out of food, so you retreat to safety."); return 'stop'; }
  }
  if (S.cb.hp <= 0 && have('lifeward')) { take('lifeward', 1); S.cb.hp = maxHp(); S.cb.dots = {}; msg('Your lifeward sign shatters and pulls you back from the brink!', 'rare'); dirty = true; return null; }
  if (S.cb.hp <= 0) { S.cb.hp = maxHp(); S.cb.dots = {}; S.cb.stun = 0; emberOut(); return 'down'; }
  return null;
}
function combatTick() {
  const a = S.act, m = MON[a.a];
  if (!a.foes) spawnPack(a);
  if (a.r > 0) { if (--a.r === 0) { if (a.handoff) { a.handoff = 0; if (slayGo() && S.act !== a) return; } if (S.act !== a) return; if (m.bounty && !onTask(m.id)) return stop('Your slayer task is done, so you leave the lair.'); spawnPack(a); } dirty = true; return; }
  const r = fightTick(a, (f, def) => { if (!f.minion) kill(def); });
  if (r === 'down') return stop(`The ${m.name.toLowerCase()} knocks you out! You retreat and recover. Nothing was lost.`);
  if (S.act === a && !liveFoes(a).length) { a.r = 3; a.foes = []; }
}
/* ============ DELVING: explore, then fight a boss that grows with every clear ============ */
const depthOf = i => S.delve[i] || 0;
function bossAt(i, deep) {   // bosses don't scale with clears; a deep run is a fixed tougher version
  const b = BOSSES[i], D = DELVE.deep;
  return Object.assign({}, b, { depth: depthOf(i) }, deep ? { deep: 1, hp: Math.round(b.hp * D.hp), max: Math.ceil(b.max * D.hit), att: Math.round(b.att * D.stat), str: Math.round(b.str * D.stat), def: Math.round(b.def * D.stat) } : null);
}
const canDeep = i => depthOf(i) >= DELVE.deep.clears;
const platedFlat = def => Math.max(1, Math.round(def.max * def.trait.flat));
const hasShield = () => !!(S.equip.shield && ITEMS[S.equip.shield.id].slot === 'shield' && !ITEMS[S.equip.shield.id].kit);
const wardOf = def => Math.round(def.hp * def.trait.frac * Math.max(0, 1 - Lv('mining') / def.trait.lv));
const undertowDrain = tr => Math.max(0, tr.drain - Math.floor(Lv('agility') / tr.per));
const frenzyMult = (f, tr) => 1 + Math.min(tr.max, Math.floor((f.age || 0) / tr.every) * tr.step);
const chilled = tr => !(S.bonfire && S.bonfire.left > tr.fire);
// what a boss's trait means for you right now (shown on the ruin card and in the fight)
function traitNow(def) {
  const tr = def.trait, o = offence(), wc = wClass(), sp = (weapon() && weapon().speed) || 4;
  switch (tr.k) {
    case 'plague': { const cc = potCfg('potion_0'), on = !!S.opt.autoPotC && cc.c > 0 && have('potion_0') > cc.keep; return [on, have('potion_0') > 0 ? (on ? `${fmt(have('potion_0'))} cure potions ready` : 'You have cure potions, but they are switched off in your potion bag') : 'You have no cure potions']; }
    case 'evasive': return [sp < tr.speed, sp < tr.speed ? 'Your weapon is quick enough' : 'Your weapon is too slow: 30% less accurate'];
    case 'mend': { const t = dmgType(o), pd = wc.bleed && t === 'slash' ? 'bleed' : (PLAYER_DOTS[t] || [])[0], ok = pd && !def.immune.includes(pd); return [!!ok, ok ? `Your attacks can cause ${DOTS[pd].name.toLowerCase()}` : 'Your attacks cause nothing that stops it']; }
    case 'plated': { const fl = platedFlat(def), ok = o.max >= fl * 4; return [ok, `Each hit loses ${fl} damage (your max hit is ${o.max})`]; }
    case 'chill': return [!chilled(tr), chilled(tr) ? 'Your bonfire is too low: attacks slowed' : 'Your bonfire keeps the cold off'];
    case 'frenzy': return [null, 'Bring your hardest-hitting gear'];
    case 'thorns': return [o.st !== 'melee', o.st !== 'melee' ? 'You are fighting from a distance' : 'You are in melee: you will be burned'];
    case 'undertow': { const d = undertowDrain(tr); return [d === 0, d ? `Costs you ${d} stamina a hit` : 'Your Athletics shrugs it off']; }
    case 'ward': { const w = wardOf(def); return [w === 0, w ? `Shell of ${fmt(w)} left after your Mining` : 'Your Mining shatters it outright']; }
    case 'dragonfire': return [hasShield(), hasShield() ? 'Your shield halves it' : 'No shield: full damage'];
    case 'aloft': { const ok = o.st !== 'melee' || !!wc.reach; return [ok, ok ? 'You can reach it' : 'Your weapon is too short: 30% less accurate']; }
    case 'hunger': return [null, 'The less it hurts you, the less it heals'];
  }
  return [null, ''];
}
const traitHtml = def => { const [ok, txt] = traitNow(def); return `<span class="wk trait" title="${esc(def.trait.desc)}"><b>Trait: ${esc(def.trait.name)}.</b> ${esc(def.trait.desc)}${txt ? ` <i class="${ok === true ? 'good' : ok === false ? 'fail' : 'dim'}">${esc(txt)}.</i>` : ''}</span>`; };
const ruinIdx = id => +id.slice(5);
// Foraging: search an area; mostly wild finds, sometimes a fight
function forageTick(a) {
  const ac = findA('farming', a.a), F = ac.forage, L = lvl(S.skills.farming);
  if (L < ac.lv) return stop('You can no longer do that.');
  if (a.ph === 'fight') {
    const r = fightTick(a, (f, def) => kill(def));
    if (r === 'down') return stop('You were knocked out while foraging. You limp home and recover. Nothing was lost.');
    if (r === 'stop' || S.act !== a) return;
    if (!liveFoes(a).length) { Object.assign(a, { ph: null, foes: null, p: 0 }); msg('The way is clear. You go back to foraging.', 'sys'); dirty = true; }
    return;
  }
  a.p += SP; if (a.p < ac.ticks) return;
  a.p = 0; dirty = true;
  if (Math.random() < FORAGE.encounter) {
    const m = MON[F.foes[Math.floor(Math.random() * F.foes.length)]], o = offence();
    if (!o.ok) { msg(`A ${m.name.toLowerCase()} blocks your path, but you can't fight right now (${o.why}) so you slip away.`, 'fail'); return; }
    // out of your league: you usually spot it first and sneak around (better with Athletics)
    if (combatLv() < m.lv && Math.random() < Math.min(.95, .6 + lvl(S.skills.agility) / 250)) { msg(`You spot a ${m.name.toLowerCase()} before it spots you, and sneak around it.`, 'sys'); return; }
    Object.assign(a, { ph: 'fight', foes: [newFoe(m)], tgt: 0, pt: 1 });
    msg(`${(m.attrs || []).includes('beast') ? 'A wild' : 'A'} ${m.name.toLowerCase()} jumps out at you!`, 'fail'); return;
  }
  const pick = list => rollLoot(list.map(([id, w, q, b]) => [id, w * (b ? 1 + L / FORAGE.better : 1), q]));
  const [id, , q] = pick(F.finds), full = outRoom({ [id]: q }, 1); if (full) return stop(full);
  const n = rollQ(q); give(id, n); msg(`You find ${n > 1 ? fmt(n) + ' × ' : ''}${ITEMS[id].name.toLowerCase()}.`, 'gain');
  if (Math.random() < FORAGE.extra * (1 + L / 50) * (1 + buff('rare') + perk('rare'))) { const [x, , xq] = pick(F.extras), k = rollQ(xq); give(x, k); msg(`Tucked away nearby you also find ${k > 1 ? fmt(k) + ' × ' : ''}${ITEMS[x].name.toLowerCase()}!`, 'rare'); }
  gainXp('farming', ac.xp); S.st.made = (S.st.made || 0) + 1; petRoll('farming', ac.ticks); queueDone();
}
/* ---------- Trapping: trap count (see TRAPS and TRAP_RUN in content.js); the trap line itself was removed in 0.27 ---------- */
const trapSlots = () => TRAPS.slots.filter(lv => lvl(S.skills.hunter) >= lv).length;
const trapBeasts = () => SKILLS.hunter.actions.filter(a => !a.guild && !a.in && Object.keys(a.out).length && BEASTS.some(b => b[0] === a.id));
// the item a bait setting would use right now (null if you have none)
function baitItem(k) {
  const B = TRAPS.baits[k]; if (!B || k === 'none') return null;
  if (B.item) return have(B.item) ? B.item : null;
  const ids = Object.keys(S.bank).filter(id => B.veg ? ITEMS[id].veg : /^raw_/.test(id) && ITEMS[id].shape === 'fish').sort((x, y) => ITEMS[x].value - ITEMS[y].value);
  return ids[0] || null;
}
function trapWhy(ac) {
  if (lvl(S.skills.hunter) < ac.lv) return `You need ${SKILLS.hunter.name} ${ac.lv}.`;
  if (needTool('hunter')) return needTool('hunter');
  return toolTooWeak('hunter', ac);
}
function setTrap(slot, bid, at = Date.now(), wk = null) {
  const ac = findA('hunter', bid); if (!ac || slot >= trapSlots()) return false;
  const why = trapWhy(ac); if (why) { if (!wk) msg(why, 'warn'); return false; }
  const style = S.trap.style, bk = S.trap.bait, bi = baitItem(bk), bait = bi ? bk : 'none'; if (bi) take(bi, 1);
  const bk2 = lvl(S.skills.hunter) >= HUNT.bait2 && S.trap.bait2 !== bk ? S.trap.bait2 : 'none', bi2 = baitItem(bk2), bait2 = bi2 ? bk2 : 'none'; if (bi2) take(bi2, 1);
  const B = TRAPS.baits[bait], B2 = TRAPS.baits[bait2], mins = TRAPS.wait(nodeTier(ac)) * TRAPS.styles[style].wait * (B.wait || 1) * (B2.wait || 1);
  S.trap.t[slot] = { b: bid, at, r: at + mins * 60000, d: 0, st: 'set', style, bait, bait2, n: 0 };
  if (!wk) msg(`You set a ${TRAPS.styles[style].name.toLowerCase()} for ${ac.name.replace(/^\S+ /, '')}${bi ? `, baited with ${ITEMS[bi].name.toLowerCase()}` : bk !== 'none' ? ' (no bait left)' : ''}.`, 'sys');
  dirty = true; return true;
}
// what a set trap turns into when its wait is over
function trapSpring(x) {
  const ac = findA('hunter', x.b), B = TRAPS.baits[x.bait], B2 = TRAPS.baits[x.bait2] || TRAPS.baits.none, C = TRAPS.chance, L = lvl(S.skills.hunter);
  if (Math.random() >= Math.min(C.max, C.base + Math.max(0, L - ac.lv) * C.perLv + (B.chance || 0) + (B2.chance || 0))) { x.st = 'empty'; return; }
  const mins = (x.r - x.at) / 60000, dbl = (B.double || 0) + (B2.double || 0);
  x.n = Math.max(1, Math.round(mins * TRAPS.haul * TRAPS.styles[x.style].haul / (TRAPS.styles[x.style].wait * (B.wait || 1) * (B2.wait || 1)) * (B.haul || 1) * (B2.haul || 1))) * (dbl && Math.random() < dbl ? 2 : 1);
  x.st = 'caught'; x.d = x.r + TRAPS.keep * 60000;
}
function checkTrap(slot, at = Date.now(), wk = null) {
  const x = S.trap.t[slot]; if (!x) return;
  const ac = findA('hunter', x.b), nm = ac.name.replace(/^\S+ /, '');
  if (x.st === 'set') return;
  if (x.st === 'caught') {
    routeBox = wk && !wToBox('hunter', wk) ? null : 'hunter';
    try {
      let got = [];
      for (const [id, q] of Object.entries(ac.out)) { let n = 0; for (let i = 0; i < x.n; i++) n += rollQ(q); give(id, n); got.push(`${fmt(n)} × ${ITEMS[id].name.toLowerCase()}`); }
      if (!wk && ac.rare) for (const [id, ch, q = 1, note] of ac.rare) if (Math.random() < Math.min(.9, ch * x.n * (1 + buff('rare') + perk('rare') + famFx('rare')))) { give(id, q); msg(note || `You also find ${ITEMS[id].name.toLowerCase()}!`, 'rare'); }
      if (wk) wk.made += x.n; else { huntTrail(ac, x.n); gainXp('hunter', XPH(nodeTier(ac)) * TRAPS.xpShare / (60 * TRAPS.haul) * x.n); S.st.traps = (S.st.traps || 0) + 1; sfx('skill', 'hunter'); msg(`Your trap held ${nm}: ${got.join(', ')}.`, 'gain'); }
    } finally { routeBox = null; }
  } else if (!wk) msg(x.st === 'gone' ? `The ${nm} in this trap got away before you came back.` : `This trap is empty: the ${nm} didn't take it.`, 'sys');
  delete S.trap.t[slot]; setTrap(slot, x.b, at, wk); dirty = true;
}
function trapWorker() { const w = S.wk.hunter; return w && w.on && w.tool && wCap() > 0 ? w : null; }
function processTraps(now) {
  let w = trapWorker(); const from = w ? w.since || 0 : 0;
  for (let slot = 0; slot < TRAPS.slots.length; slot++) for (let g = 0; g < 400; g++) {
    const x = S.trap.t[slot]; if (!x) break;
    if (x.st === 'set') { if (x.r > now) break; trapSpring(x); dirty = true; if (x.st === 'caught' && !quiet && !w) msg(`Something's in your trap (${findA('hunter', x.b).name.replace(/^\S+ /, '')}).`, 'sys'); continue; }
    if (w && x.st === 'caught') { const why = wRoom('hunter', w, findA('hunter', x.b), x.n); if (why) { wStop('hunter', w, `no room for the catch in your traps: ${why}`); w = null; continue; } }
    if (w && Math.max(x.r, from) <= now) { checkTrap(slot, Math.max(x.r, from) + 15000, w); if (S.trap.t[slot] && S.trap.t[slot].at > now) { S.trap.t[slot].r -= S.trap.t[slot].at - now; S.trap.t[slot].at = now; } continue; }
    if (x.st === 'caught' && x.d <= now) { x.st = 'gone'; dirty = true; }
    break;
  }
}
/* ---------- Apothecary: brewing vats (see VATS in content.js) ---------- */
const vatSlots = () => VATS.slots.filter(lv => lvl(S.skills.herblore) >= lv).length;
const vatActs = () => SKILLS.herblore.actions.filter(a => a.group === 'Potions' && lvl(S.skills.herblore) >= a.lv);
const vatMax = ac => Math.min(VATS.cap, ...Object.entries(ac.in).map(([id, q]) => Math.floor(have(id) / q)));
const vatMs = (ac, n) => n * VATS.mins(TIERS.findIndex(t => t >= ac.lv)) * 60000;
function vatFill(i, aid, at = Date.now()) {
  const ac = findA('herblore', aid); if (!ac || i >= vatSlots()) return false;
  const n = vatMax(ac); if (n < 1) return false;
  for (const [id, q] of Object.entries(ac.in)) take(id, q * n);
  S.vat[i] = { a: aid, n, at, r: at + vatMs(ac, n) }; dirty = true; return true;
}
function vatCollect(i, at = Date.now(), quietly) {
  const v = S.vat[i]; if (!v || v.r > at) return;
  const ac = findA('herblore', v.a), [pid] = Object.keys(ac.out), got = Math.floor(v.n * VATS.yield + Math.random());
  give(pid, got); gainXp('herblore', ac.xp * v.n * VATS.xp); S.st.vats = (S.st.vats || 0) + 1;
  if (!quietly && !quiet) msg(`Your vat of ${ITEMS[pid].name.toLowerCase()} is ready: ${got} potions from ${v.n} brews.`, 'gain');
  S.vat[i] = null;
  if (S.vatAuto && !vatFill(i, v.a, v.r) && !quiet) msg(`Not enough ingredients to brew another vat of ${ITEMS[pid].name.toLowerCase()}.`, 'sys');
  dirty = true;
}
function processVats(now) {
  for (let i = 0; i < VATS.slots.length; i++) for (let g = 0; g < 200; g++) { const v = S.vat[i]; if (!v || v.r > now) break; if (!S.vatAuto) break; vatCollect(i, now, true); if (!S.vat[i]) break; }
}
function vatHtml() {
  const n = vatSlots(), now = Date.now(), nxt = VATS.slots[n];
  return `<p class="info">Fill a vat with the makings of up to ${VATS.cap} potions and let it brew. Vats work in real time, even while you train something else or are away, and give ${Math.round((VATS.yield - 1) * 100)}% more potions than brewing by hand, for half the xp.</p>
    <div class="row"><span>Keep brewing <small class="dim">when a vat is done, collect it and refill it with the same potion</small></span><button class="tog" role="switch" data-do="vatauto" aria-checked="${!!S.vatAuto}" aria-label="Keep brewing"></button></div>
    <div class="acts">${VATS.slots.map((lv, i) => { const v = S.vat[i], locked = i >= n, ac = v && findA('herblore', v.a), pid = ac && Object.keys(ac.out)[0];
      const f = v ? Math.min(1, (now - v.at) / Math.max(1, v.r - v.at)) : 0, done = v && v.r <= now;
      const line = locked ? `<span class="lock">Unlocks at ${SKILLS.herblore.name} ${lv}</span>` : !v ? '<span>Empty. Tap to fill.</span>' : done ? `<span class="good">Ready: about ${Math.floor(v.n * VATS.yield)} ${esc(ITEMS[pid].name.toLowerCase())}. Tap to collect.</span>` : `<span>${v.n} × ${esc(ITEMS[pid].name.toLowerCase())}</span><span class="dim">ready in ${dur(v.r - now)}</span>`;
      return `<button class="act patch trap ${done ? 'caught' : ''}" data-vat="${i}" ${locked ? 'disabled' : ''}><span class="pi">${pid ? itemSvg(pid) : svg(SKICON.herblore)}</span><h3 class="sh">Vat ${i + 1}</h3><span class="meta">${line}</span>${v && !done ? `<span class="prog"><i style="width:${(f * 100).toFixed(1)}%"></i></span>` : ''}</button>`; }).join('')}</div>
    ${nxt ? `<p class="more">Another vat at ${SKILLS.herblore.name} ${nxt}.</p>` : ''}`;
}
// skills with many tabs: which section each tab sits under (a section with one tab shows as that tab)
const TABCAT = {
  construction: g => ROOMS.some(r => r[1] === g) ? 'Rooms' : ['Furniture', 'Fine furniture', 'Stonework'].includes(g) ? 'Furniture' : ['Shipwright', 'Fishing gear', 'Fishing rooms'].includes(g) ? 'Boats and fishing' : g,
  archaeology: g => REGIONS.some(r => r[0] === g) ? 'Dig sites' : g,
  smithing: g => ['Tools', 'Weapons', 'Armour', 'Gauntlets', 'Studded armour'].includes(g) ? 'Gear' : ['Arrowheads', 'Lockpicks', 'Building supplies', 'Fishing gear'].includes(g) ? 'Supplies' : g,
  crafting: g => ['Cloth', 'Leather', 'Capes', 'Skill capes', 'Graceful', 'Archer armour'].includes(g) ? 'Cloth and leather' : ['Gems & trinkets', 'Jewellery', 'Enchanting', 'Holy symbols'].includes(g) ? 'Jewellery' : ['Glassblowing', 'Star lenses', 'Pottery', 'Pottery & stone'].includes(g) ? 'Glass and pottery' : ['Trap kits', 'Fishing gear'].includes(g) ? 'Kits' : g,
  invention: g => / \(/.test(g) ? 'Attunements' : g,
  fletching: g => ['Bows', 'Longbows', 'Composite bows', 'Staves'].includes(g) ? 'Bows and staves' : ['Arrows', 'Sealed arrows', 'Arrow coatings', 'Quivers'].includes(g) ? 'Arrows' : ['Fishing rods', 'Fishing gear'].includes(g) ? 'Fishing' : g };
/* ---------- everything that runs on a timer, in one list (the Timers button in the header) ---------- */
function timers() {
  const now = Date.now(), out = [], add = (name, r, view, grp, ready) => out.push({ name, left: Math.max(0, r - now), ready: ready != null ? ready : r <= now, view, grp });
  S.vat.forEach((v, i) => v && add(`Vat ${i + 1}: ${findA('herblore', v.a).name}`, v.r, 'herblore', 'Vats'));
  for (const B of Object.values(BATCH)) S[B.key].forEach((v, i) => v && add(`${B.Noun} ${i + 1}: ${findA(B.skill, v.a).name}`, v.r, B.skill, B.key === 'kiln' ? 'Kiln' : 'Blast furnace'));
  for (const pid in S.farm.p) { const x = S.farm.p[pid]; if (!x || !CROP[x.c]) continue; if (x.st === 'ready') add(`${CROP[x.c].name} ready to harvest`, now, 'farming', null, true); else if (x.st === 'grow') add(`${CROP[x.c].name} growing`, x.r, 'farming', null, false); }
  if (S.bp.res) add(`Research: ${bpName(S.bp.res.id)}`, S.bp.res.r, 'invention', 'Blueprints', false);
  if (S.bp.have.length && !S.bp.res && S.built.bp_bench) add(`${S.bp.have.length} blueprint${S.bp.have.length > 1 ? 's' : ''} waiting to be researched`, now, 'invention', 'Blueprints', true);
  if (S.chart) add(`Charting ${CONS[S.chart.i][0]}`, S.chart.r, 'divination', 'Constellations', false);
  if (S.exped) add(`Runner out to ${MAPR[S.exped.to].name}`, S.exped.r, 'agility', 'Expeditions', false);
  if (S.cour.job) add(`Parcel for ${MAPR[S.cour.job.to].name}`, S.cour.job.r, 'agility', 'Errands', false);
  S.mk.orders.forEach(o => o.fp ? add(`Market order filled: ${ITEMS[o.id].name}`, now, 'market', null, true) : out.push({ name: `Market order waiting: ${ITEMS[o.id].name}`, left: -1, ready: false, view: 'market', grp: null }));
  if (starOn()) add(`Fallen star in ${MAPR[S.star.loc].name} (fades)`, S.star.until, 'mining', 'Shooting star', false);
  return out;
}
function timersModal() {
  const d = document.createElement('div'); d.className = 'modal';
  const draw = () => { const T = timers().sort((a, b) => b.ready - a.ready || a.left - b.left);
    d.innerHTML = `<div class="panel tkt" role="dialog" aria-modal="true" aria-label="Timers"><h2>Timers</h2>${T.length ? T.map((x, i) => `<div class="row"><span>${esc(x.name)}<br><small class="${x.ready ? 'good' : 'dim'}">${x.ready ? 'Ready' : x.left < 0 ? 'waiting for your price' : 'in ' + dur(x.left)}</small></span><button class="btn mini" data-tgo="${i}">Go</button></div>`).join('') : '<p class="dim">Nothing is running. Vats, kilns, traps, crops, research, runners, parcels and market orders show up here.</p>'}<div class="btns"><button class="btn" data-tgo="x">Close</button></div></div>`; return T; };
  let T = draw();
  d.onclick = e => { e.stopPropagation(); const b = e.target.closest('[data-tgo]'); if (e.target === d || (b && b.dataset.tgo === 'x')) { d.remove(); return; } if (!b) return; const x = T[+b.dataset.tgo]; d.remove(); if (!x) return;
    S.view = x.view; if (x.grp) uiG[x.view] = x.grp; if (x.view === 'market' && x.name.startsWith('Market order')) uiM.tab = 'orders'; shownView = null; stageEl.scrollTop = 0; render(); renderSide(true); save(); if (innerWidth < 900) { document.body.classList.remove('sheet'); mnavSync(); scrollTo({ top: 0 }); } };
  fx.appendChild(d);
}
const SPECT = { invention: ['Blueprints', 'Auto machines', 'Devices'], agility: ['Grace market', 'Expeditions', 'Errands'], smithing: 'Blast furnace', thieving: 'Fence', firemaking: 'Kiln', archaeology: 'Collectors', divination: 'Constellations' };
for (const k in KITS) SPECT[k] = [].concat(SPECT[k] || [], 'Expert kit');
const SPECH = { 'Expert kit': k => kitHtml(k), Aquarium: () => aquaHtml(), Blueprints: () => bpHtml(), 'Auto machines': () => machHtml(), Devices: () => devHtml(), 'Grace market': () => gmHtml(), Expeditions: () => expedHtml(), Errands: () => errandHtml(), Kiln: () => batchHtml(BATCH.kiln), 'Blast furnace': () => batchHtml(BATCH.furnace), Fence: () => fenceHtml(), Collectors: () => collectorsHtml(), Constellations: () => consHtml(), 'Shooting star': () => starHtml() };
const tile = (attr, icon, name, lines, cls = '', prog = null, off = false) => `<button class="act patch trap ${cls}" ${attr} ${off ? 'disabled' : ''}><span class="pi">${icon}</span><h3 class="sh">${esc(name)}</h3><span class="meta">${lines}</span>${prog != null ? `<span class="prog"><i style="width:${(prog * 100).toFixed(1)}%"></i></span>` : ''}</button>`;
function expedHtml() {
  const E = S.exped, now = Date.now(), seen = MAP_REGIONS.filter(r => S.seen[r.id]);
  return `<p class="info">Send a runner to a region you know. They are gone in real time (you carry on as usual) and come back with that region's finds, some Athletics xp, and now and then the way to a region you have not seen. One runner at a time.</p>
    ${E ? `<div class="acts">${tile('', svg(SKICON.agility), `Out to ${MAPR[E.to].name}`, `<span>${ATH.exped.runs[E.k].name}</span><span class="dim">back in ${dur(E.r - now)}</span>`, '', Math.min(1, (now - E.at) / Math.max(1, E.r - E.at)), true)}</div>` :
      `<div class="acts">${seen.map(r => tile(`data-exped="${r.id}"`, svg(SKICON.agility), r.name, `<span class="dim">${r.loot.slice(0, 3).map(x => esc(ITEMS[x[0]].name.toLowerCase())).join(', ')}</span><span>Tap to choose a run</span>`)).join('')}</div>`}`;
}
/* ---- Grace market: a rotating stock of short buffs bought with marks of grace ---- */
function gmStock() { const per = Math.floor(Date.now() / GRACE_MKT.every); if (S.gm.per !== per) { S.gm.per = per; S.gm.bought = {}; }
  let x = (per * 2654435761) >>> 0; const r = () => ((x = (x * 1103515245 + 12345) >>> 0) / 4294967296);
  const pool = GRACE_MKT.pool.slice(); for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, GRACE_MKT.slots); }
function gmBuy(k) { const o = GM[k]; if (!o || !gmStock().some(x => x[0] === k)) return; if (S.gm.bought[k]) return msg('Sold out until the stock changes.', 'warn');
  if (have('grace_mark') < o[5]) return msg(`You need ${o[5]} marks of grace.`, 'warn');
  take('grace_mark', o[5]); S.gm.bought[k] = 1; const now = Date.now(); S.gm.on[k] = Math.min(now + GRACE_MKT.maxMin * 60e3, Math.max(now, S.gm.on[k] || 0) + o[4] * 60e3);
  perkCache = {}; refreshSpeed(); msg(`${o[1]}: ${o[3]} for ${dur(S.gm.on[k] - now)}.`, 'gain'); }
function gmHtml() { const st = gmStock(), now = Date.now(), next = (S.gm.per + 1) * GRACE_MKT.every - now, act = Object.entries(S.gm.on).filter(([k, t]) => t > now && GM[k]);
  return `<p class="info">The rooftop runners trade short buffs for marks of grace. The stock changes every half hour, and each offer can be bought once per stock. Buying a buff you already have adds to its time, up to ${GRACE_MKT.maxMin / 60} hours.</p>
    <div class="row"><span>Marks of grace: <b>${fmt(have('grace_mark'))}</b> · new stock in <b>${dur(next)}</b></span></div>
    <div class="acts">${st.map(([k, n, , what, min, cost]) => { const sold = S.gm.bought[k], ok = !sold && have('grace_mark') >= cost;
      return tile(`data-gm="${k}"`, itemSvg('grace_mark'), n, `<span>${esc(what)} for ${min} minutes</span><span class="${sold ? 'dim' : ok ? 'good' : 'fail'}">${sold ? 'Sold out' : `${cost} marks of grace`}</span>`, '', null, !!sold); }).join('')}</div>
    ${act.length ? `<h4 class="grp">Active</h4><div class="acts">${act.map(([k, t]) => tile('', itemSvg('grace_mark'), GM[k][1], `<span>${esc(GM[k][3])}</span><span class="good">${dur(t - now)} left</span>`, 'caught', null, true)).join('')}</div>` : ''}`; }
/* ---- Devices panel (Tinkering): charges left and an on/off switch for each ---- */
function devHtml() { const off = S.opt.devOff || {}, own = DEVICE_IDS.filter(id => have(id) > 0);
  return `<p class="info">Devices work while they're in your bank and switched on, using one charge per action in their skill. Switch one off to save its charges. Build more under Build devices.</p>
    ${own.length ? own.map(id => `<div class="row"><span>${itemSvg(id)} ${esc(ITEMS[id].name)} <small class="dim">${esc(SKILLS[ITEMS[id].dev.skill].name)} · ${fmt(have(id))} charges</small></span><button class="tog" role="switch" data-do="devtog" data-id="${id}" aria-checked="${!off[id]}" aria-label="${esc(ITEMS[id].name)} on"></button></div>`).join('') : '<p class="more">You have no devices yet.</p>'}`; }
function errandHtml() {
  const J = S.cour.job, now = Date.now(), rank = Math.min(ATH.errand.repMax, Math.floor(S.cour.rep / 100)), list = errands();
  return `<p class="info">Carry parcels between regions you know. A delivery takes real time (quicker with Athletics) while you carry on as usual, and pays on arrival. One at a time; the board changes every 30 minutes. Standing ${rank}/${ATH.errand.repMax}: +${Math.round(rank * ATH.errand.repPay * 100)}% pay (${fmt(S.cour.rep % 100)}/100 to the next).</p>
    ${J ? `<div class="acts">${tile('', itemSvg('coins'), `Parcel for ${MAPR[J.to].name}`, `<span>${fmt(J.pay)} gold on arrival</span><span class="dim">arrives in ${dur(J.r - now)}</span>`, '', Math.min(1, (now - J.at) / Math.max(1, J.r - J.at)), true)}</div>` : ''}
    ${list.length ? `<div class="acts">${list.map(j => { const taken = S.cour.done[j.key];
      return tile(`data-errand="${j.key}"`, itemSvg('coins'), `${MAPR[j.from].name} to ${MAPR[j.to].name}`, `<span>${fmt(j.pay)} gold · ${dur(j.ms)}</span><span class="${taken ? 'dim' : J ? 'lock' : 'good'}">${taken ? 'Taken' : J ? 'Finish your delivery first' : 'Tap to take it'}</span>`, '', null, !!taken || !!J); }).join('')}</div>` : '<p class="dim">Visit a second region to open the courier board.</p>'}`;
}
/* ---------- Tinkering blueprints (see BP in content.js) ---------- */
const bpCount = () => Object.values(S.bp.done).reduce((n, v) => n + v, 0) + S.bp.have.length + (S.bp.res ? 1 : 0);
const bpPool = () => ATTUNE.map(a => a[0]).map(k => { const held = [...S.bp.have, S.bp.res ? S.bp.res.id : ''].filter(x => x.split(':')[0] === k).length, next = (S.bp.done[k] || 0) + held + 1; return next <= 3 ? `${k}:${next}` : null; }).filter(Boolean);
const bpName = id => { const [k, mk] = id.split(':'); return `${ATTUNE.find(a => a[0] === k)[1]} blueprint ${BP.names[mk - 1]}`; };
function bpAssemble() {
  if (!S.built.bp_table) return msg('You need a drafting table first (Workstations).', 'warn');
  const pool = bpPool(), need = BP.need(bpCount()); if (!pool.length) return msg('You have every blueprint there is.', 'sys');
  if (have('blueprint_piece') < need) return msg(`You need ${need} blueprint fragments and have ${have('blueprint_piece')}.`, 'warn');
  take('blueprint_piece', need); const id = pool[Math.floor(Math.random() * pool.length)]; S.bp.have.push(id);
  msg(`The fragments fit together: the ${bpName(id)}! Research it to unlock ${id.endsWith(':1') ? 'the attunement' : 'its higher ranks'}.`, 'rare'); gainXp('invention', 20 + 10 * lvl(S.skills.invention)); jver++;
}
function bpResearch(id) {
  if (!S.built.bp_bench) return msg('You need a research bench first (Workstations).', 'warn');
  if (S.bp.res) return msg(`You are already researching the ${bpName(S.bp.res.id)}.`, 'warn');
  const i = S.bp.have.indexOf(id); if (i < 0) return; const [k, mk] = id.split(':'); if ((S.bp.done[k] || 0) !== mk - 1) return msg(`Research the ${bpName(k + ':' + (mk - 1))} first.`, 'warn');
  S.bp.have.splice(i, 1); S.bp.res = { id, at: Date.now(), r: Date.now() + BP.hours[mk - 1] * 3600e3 }; msg(`You begin researching the ${bpName(id)}: ${dur(BP.hours[mk - 1] * 3600e3)}.`, 'sys');
}
function processBp(now) { const R = S.bp.res; if (!R || R.r > now) return; const [k, mk] = R.id.split(':'); S.bp.res = null; S.bp.done[k] = Math.max(S.bp.done[k] || 0, +mk);
  gainXp('invention', XPH(tierOfLv(lvl(S.skills.invention))) * .1 * BP.hours[mk - 1]); msg(`Research complete: the ${bpName(R.id)}. You can now ${+mk === 1 ? 'build' : 'upgrade to'} ${ATTUNE.find(a => a[0] === k)[1]} attunements ${RANKS[(mk - 1) * 4]} to ${RANKS[mk * 4 - 1]}.`, 'lvl'); jver++; dirty = true; }
/* ---- auto machines (Tinkering): set a gathering job, load power cells, collect the hopper ---- */
const machOf = id => S.mach[id] || (S.mach[id] = { a: null, mk: 0, battery: 0, hopper: 0, gearing: 0, pow: 0, t: Date.now(), acc: 0, store: {} });
const machSk = id => MACHINES.find(m => m[0] === id)[2];
const machHeld = m => Object.values(m.store).reduce((n, q) => n + q, 0);
const machCap = m => MACH.hopper[m.hopper];
const machSec = (id, m) => { const ac = m.a && findA(machSk(id), m.a); return ac ? MACH.sec(Math.max(0, TIERS.findIndex(t => t >= ac.lv))) / MACH.gearing[m.gearing] : 0; };
const machActs = id => { const sk = machSk(id), m = machOf(id), L = lvl(S.skills[sk]);
  return SKILLS[sk].actions.filter(a => !a.in && !a.once && !a.star && !a.guild && !/^g_/.test(a.id) && a.out && Object.keys(a.out).length && !a.needItem && a.lv <= Math.min(L, MACH.mkLv[m.mk])); };
function processMach(now) {
  for (const [id] of MACHINES) { if (!S.built[id] || !S.mach[id]) continue; const m = S.mach[id], dt = Math.max(0, now - m.t); m.t = now;
    const sec = machSec(id, m); if (!sec || m.pow <= 0) continue;
    const room = machCap(m) - machHeld(m); if (room <= 0) continue;
    const ac = findA(machSk(id), m.a), per = Object.values(ac.out).reduce((n, q) => n + (Array.isArray(q) ? (q[0] + q[1]) / 2 : q), 0) || 1;
    const run = Math.min(dt, m.pow, room / per * sec * 1000 + 1); m.pow -= run; m.acc += run / 1000 / sec;
    const n = Math.floor(m.acc); if (!n) continue; m.acc -= n;
    for (const [oid, q] of Object.entries(ac.out)) { let got = 0; for (let k = 0; k < Math.min(n, 5000); k++) got += rollQ(q); got = Math.min(got, machCap(m) - machHeld(m)); if (got > 0) m.store[oid] = (m.store[oid] || 0) + got; }
    if (m.pow <= 0) msg(`Your ${MACHINES.find(x => x[0] === id)[1].toLowerCase()} has run out of power.`, 'warn');
    dirty = true; }
}
function machLoad(id) { const m = machOf(id), cap = MACH.battery[m.battery] * 3600e3, n = Math.min(have('power_cell'), Math.floor((cap - m.pow) / 3600e3));
  if (n <= 0) return msg(have('power_cell') ? 'The battery is full.' : 'You have no power cells. Make them in Tinkering (Machine parts).', 'warn');
  take('power_cell', n); m.pow += n * 3600e3; m.t = Date.now(); msg(`You load ${n} power cell${n > 1 ? 's' : ''}.`, 'sys'); }
function machCollect(id) { const m = machOf(id), e = Object.entries(m.store); if (!e.length) return msg('The hopper is empty.', 'warn');
  for (const [k, q] of e) give(k, q); m.store = {}; msg(`You empty the hopper: ${e.map(([k, q]) => `${fmt(q)} × ${ITEMS[k].name.toLowerCase()}`).join(', ')}.`, 'gain'); }
function machUp(id, k) { const m = machOf(id), L = lvl(S.skills.invention);
  if (k === 'mk') { const nx = m.mk + 1, cost = MACH.mkCost[nx]; if (!cost) return; if (L < MACH.mkNeed[nx]) return msg(`Needs Tinkering ${MACH.mkNeed[nx]}.`, 'warn');
    for (const [c, q] of Object.entries(cost)) if (have(c) < q) return msg(`You need ${q} × ${ITEMS[c].name.toLowerCase()}.`, 'warn');
    for (const [c, q] of Object.entries(cost)) take(c, q); m.mk = nx; return msg(`Upgraded to Mk ${['I', 'II', 'III'][nx]}: it can now work nodes up to level ${MACH.mkLv[nx]}.`, 'gain'); }
  const n = m[k]; if (n >= 4) return; if (L < MACH.upNeed(n)) return msg(`Needs Tinkering ${MACH.upNeed(n)}.`, 'warn');
  const cost = MACH.upCost(k, n); for (const [c, q] of Object.entries(cost)) if (have(c) < q) return msg(`You need ${q} × ${ITEMS[c].name.toLowerCase()}.`, 'warn');
  for (const [c, q] of Object.entries(cost)) take(c, q); m[k] = n + 1; msg('Upgrade fitted.', 'gain'); }
function machMenu(id, x, y) { const m = machOf(id), sk = machSk(id), cost = o => Object.entries(o).map(([c, q]) => `${q} ${ITEMS[c].name.toLowerCase()}`).join(', '), L = lvl(S.skills.invention);
  const opts = [];
  if (machHeld(m)) opts.push(['Collect', `${fmt(machHeld(m))} items in the hopper`, () => { machCollect(id); save(); render(); }]);
  opts.push(['Load power', `${fmt(have('power_cell'))} power cells (1 hour each)`, () => { machLoad(id); save(); render(); }]);
  for (const ac of machActs(id).reverse()) opts.push(['Set job', `${ac.name}${m.a === ac.id ? ' (current)' : ''}`, () => { processMach(Date.now()); m.a = ac.id; m.acc = 0; msg(`Job set: ${ac.name.toLowerCase()}.`, 'sys'); save(); render(); }]);
  if (MACH.mkCost[m.mk + 1]) opts.push(['Upgrade', `to Mk ${['I', 'II', 'III'][m.mk + 1]}, nodes up to ${MACH.mkLv[m.mk + 1]} (Tinkering ${MACH.mkNeed[m.mk + 1]}: ${cost(MACH.mkCost[m.mk + 1])})`, () => { machUp(id, 'mk'); save(); render(); }]);
  for (const [k, nm, arr, unit] of [['battery', 'Battery', MACH.battery, 'h'], ['hopper', 'Hopper', MACH.hopper, ' items'], ['gearing', 'Gearing', MACH.gearing.map(g => Math.round(g * 100)), '% speed']])
    if (m[k] < 4) opts.push(['Upgrade', `${nm} to ${fmt(arr[m[k] + 1])}${unit} (Tinkering ${MACH.upNeed(m[k])}: ${cost(MACH.upCost(k, m[k]))})`, () => { machUp(id, k); save(); render(); }]);
  menu(x, y, opts); }
/* ---- treasure trails ---- */
const DIG_SPOTS = ['beneath the old well', 'by the crooked signpost', 'under the lone oak', 'behind the mill', 'at the foot of the standing stone', 'beside the broken cart', 'under the third fence post', 'where the path forks'];
function clueStep(t) {
  const L = s => lvl(S.skills[s]), seen = MAP_REGIONS.filter(r => r.id === 'farms' || S.seen[r.id]), pick = rnd, r = Math.random();
  if (r < .4) {   // gather or make something you can already do, from this tier or the one below
    const pool = SKILL_ORDER.filter(k => SKILLS[k] && !SKILLS[k].combat && !['farming', 'agility', 'sailing', 'dungeoneering', 'thieving', 'invention'].includes(k)).flatMap(k => SKILLS[k].actions.filter(a => !a.once && !a.heist && !a.guild && !/^g_/.test(a.id) && !a.star && a.out && Object.keys(a.out).length && a.lv <= L(k) && CLUE.tierOf(tierOfLv(a.lv)) <= t && CLUE.tierOf(tierOfLv(a.lv)) >= t - 1).map(a => [k, a]));
    if (pool.length) { const [k, a] = pick(pool); return { k: 'act', s: k, a: a.id, need: Math.max(5, Math.round(CLUE.actN(t) * (a.ticks > 6 ? .5 : 1) * (a.in ? .5 : 1))) }; } }
  if (r < .65) {
    const pool = MONSTERS.filter(m => !m.bounty && m.lv <= combatLv() + 8 && CLUE.tierOf(m.tier || 0) <= t && CLUE.tierOf(m.tier || 0) >= t - 1 && (!m.region || S.seen[m.region] || m.region === 'farms'));
    if (pool.length) return { k: 'kill', m: pick(pool).id, need: CLUE.killN(t) }; }
  if (r < .8 && t > 0) {
    const pool = [...WOODS.map((w, i) => [logId(i), i]), ...FISH.map((f, i) => [f[0], i])].filter(([id, i]) => CLUE.tierOf(i) <= t && CLUE.tierOf(i) >= t - 1 && ITEMS[id]);
    if (pool.length) { const [id] = pick(pool); return { k: 'bring', id, need: 5 + 5 * t }; } }
  const g = pick(seen);
  return r < .9 ? { k: 'go', r: g.id } : { k: 'dig', r: g.id, spot: pick(DIG_SPOTS) };
}
function clueStart(t) { const [a, b] = CLUE.steps[t], n = a + Math.floor(Math.random() * (b - a + 1)); S.clue[t] = { steps: Array.from({ length: n }, () => clueStep(t)), i: 0, n: 0 };
  msg(`You find a clue scroll (${CLUE.tiers[t].toLowerCase()})! Follow it in Journal › Treasure trails.`, 'rare'); sfx('rare'); jver++; dirty = true; }
function clueRoll(i, ch) { const t = CLUE.tierOf(i); if (S.clue[t] || Math.random() >= ch * (1 + buff('rare') + perk('rare'))) return; clueStart(t); }
const clueCur = t => { const c = S.clue[t]; return c && c.steps[c.i]; };
function clueAdv(t) { const c = S.clue[t]; c.i++; c.n = 0; jver++; dirty = true;
  if (c.i < c.steps.length) { msg(`Treasure trail (${CLUE.tiers[t].toLowerCase()}): step ${c.i} of ${c.steps.length} done. ${clueText(c.steps[c.i])}`, 'sys'); return; }
  delete S.clue[t]; give('casket_' + t, 1); S.st.clues = S.st.clues || {}; S.st.clues[t] = (S.st.clues[t] || 0) + 1; sfx('quest');
  msg(`Treasure trail complete! A ${ITEMS['casket_' + t].name.toLowerCase()} is in your bank.`, 'lvl'); }
function clueAct(s, ac) {
  for (const t in S.clue) { const st = clueCur(t); if (st && st.k === 'act' && st.s === s && st.a === ac.id && ++S.clue[t].n >= st.need) clueAdv(t); }
  if (!ac.once && ac.out && Object.keys(ac.out).length && !WORKER.skip.has(s)) clueRoll(tierOfLv(ac.lv), CLUE.skillCh * Math.max(1, ac.ticks / 4));
}
function clueKill(m) {
  for (const t in S.clue) { const st = clueCur(t); if (st && st.k === 'kill' && st.m === m.id && ++S.clue[t].n >= st.need) clueAdv(t); }
  clueRoll(Math.max(0, Math.min(11, m.tier || 0)), CLUE.killCh);
}
function clueTick() { for (const t in S.clue) { const st = clueCur(t); if (st && st.k === 'go' && S.loc === st.r && !S.trav) clueAdv(t); } }
function clueText(st) {
  if (!st) return '';
  if (st.k === 'act') { const a = findA(st.s, st.a); return `${SKILLS[st.s].name}: ${a ? a.name.toLowerCase() : st.a} ${st.need} times.`; }
  if (st.k === 'kill') return `Defeat ${st.need} × ${MON[st.m].name.toLowerCase()}.`;
  if (st.k === 'go') return `Travel to ${MAPR[st.r].name}.`;
  if (st.k === 'dig') return `Dig ${st.spot} in ${MAPR[st.r].name}.`;
  if (st.k === 'bring') return `Bring ${st.need} × ${ITEMS[st.id].name.toLowerCase()}.`;
  return '';
}
function clueDo(t, what) { const c = S.clue[t], st = clueCur(t); if (!c) return;
  if (what === 'drop') { delete S.clue[t]; msg(`You throw away the ${CLUE.tiers[t].toLowerCase()} clue scroll.`, 'sys'); jver++; return; }
  if (what === 'go' && st && (st.k === 'go' || st.k === 'dig')) { if (S.loc !== st.r) travel(st.r); return; }
  if (what === 'dig' && st && st.k === 'dig') { if (S.loc !== st.r || S.trav) return msg(`You need to be in ${MAPR[st.r].name} to dig there.`, 'warn'); msg(`You dig ${st.spot}… and find the next clue!`, 'gain'); clueAdv(t); return; }
  if (what === 'bring' && st && st.k === 'bring') { if (have(st.id) < st.need) return msg(`You need ${st.need} × ${ITEMS[st.id].name.toLowerCase()}.`, 'warn'); take(st.id, st.need); clueAdv(t); }
}
function openCasket(id) { const t = ITEMS[id].casket; if (!have(id)) return; take(id, 1); const got = {}, add = (k, q) => { if (q > 0) { got[k] = (got[k] || 0) + q; give(k, q); } };
  const [c0, c1] = CLUE.coins(t), hi = [2, 5, 8, 10, 11][t], lo = [0, 2, 4, 6, 8][t];
  for (let r = 0; r < CLUE.rolls[t]; r++) {
    if (Math.random() < CLUE.uniq[t] * (1 + perk('rare'))) { const own = TRAIL_UNIQ.filter(u => u[5] === t), u = rnd(own); add(u[0], 1); msg(`A treasure trail unique: ${ITEMS[u[0]].name}!`, 'rare'); sfx('rare'); continue; }
    const i = lo + Math.floor(Math.random() * (hi - lo + 1)), kind = Math.floor(Math.random() * 6);
    if (kind === 0) add('coins', Math.round(c0 + Math.random() * (c1 - c0)));
    else if (kind === 1) add(logId(i), 10 + Math.floor(Math.random() * 20 * (t + 1)));
    else if (kind === 2) add(oreId(ORES.filter(o => o[2] <= i && o[0] !== 'coal').pop()[0]), 8 + Math.floor(Math.random() * 15 * (t + 1)));
    else if (kind === 3) add(HERBS[i][0] + '_seed', 2 + Math.floor(Math.random() * 3 * (t + 1)));
    else if (kind === 4) add(RUNES[i][0] + '_rune', 30 + Math.floor(Math.random() * 60 * (t + 1)));
    else add('rough_' + GEMS[Math.min(3, Math.floor(i / 3))][0], 1 + Math.floor(Math.random() * (t + 1)));
  }
  if (t === 3 && Math.random() < CLUE.masterFromElite && !S.clue[4]) clueStart(4);
  msg(`You open the casket: ${Object.entries(got).map(([k, q]) => `${fmt(q)} × ${k === 'coins' ? 'gold' : ITEMS[k].name.toLowerCase()}`).join(', ')}.`, 'gain'); jver++; dirty = true; }
function trailsHtml() {
  const done = S.st.clues || {};
  return `<p class="info">Clue scrolls turn up now and then while you skill and fight: harder tiers from harder actions and monsters. Each starts a trail of steps; finish it for a reward casket (open it from your bank). You can follow one trail of each tier at a time.</p>
    <div class="acts">${CLUE.tiers.map((n, t) => { const c = S.clue[t], st = c && clueCur(t);
      if (!c) return tile('', itemSvg('clue_' + t), `${n} trail`, `<span class="dim">No clue yet</span><span>Finished: ${fmt(done[t] || 0)}</span>`, '', null, true);
      const prog = st && (st.k === 'act' || st.k === 'kill') ? ` <b>${c.n}/${st.need}</b>` : st && st.k === 'bring' ? ` <b>${fmt(have(st.id))}/${st.need}</b>` : '';
      const btn = (k, label) => `<span class="btn mini" data-clue="${t}" data-cdo="${k}" role="button" tabindex="0">${label}</span>`;
      const btns = [st.k === 'dig' && S.loc === st.r ? btn('dig', 'Dig') : '', (st.k === 'go' || st.k === 'dig') && S.loc !== st.r ? btn('go', 'Travel there') : '', st.k === 'bring' ? btn('bring', 'Hand in') : '', btn('drop', 'Throw away')].join(' ');
      return `<div class="act patch trap caught" style="cursor:default"><span class="pi">${itemSvg('clue_' + t)}</span><h3 class="sh">${n} trail</h3><span class="meta"><span>Step ${c.i + 1} of ${c.steps.length}</span><span>${esc(clueText(st))}${prog}</span><span class="btns" style="margin:4px 0 0">${btns}</span></span></div>`; }).join('')}</div>`;
}
function machHtml() {
  const now = Date.now();
  return `<p class="info">Auto machines gather on their own, even while you're away. Each one needs power cells (one per hour, made under Machine parts) and stops when its hopper is full. They give no xp. Build them under Machine shop, then tap one here to set its job, load power, collect or upgrade.</p>
    <div class="acts">${MACHINES.map(([id, n, sk, lv]) => { if (!S.built[id]) return tile('', svg(SKICON[sk]), n, `<span class="lock">Build it at Tinkering ${lv} (Machine shop)</span>`, '', null, true);
      const m = machOf(id), ac = m.a && findA(sk, m.a), sec = machSec(id, m), pid = ac && Object.keys(ac.out)[0], held = machHeld(m), cap = machCap(m);
      const lines = `<span>Mk ${['I', 'II', 'III'][m.mk]} · ${ac ? esc(ac.name) : '<span class="fail">no job set</span>'}</span>`
        + `<span class="${m.pow > 0 ? '' : 'fail'}">Power ${m.pow > 0 ? dur(m.pow) : 'empty'} of ${MACH.battery[m.battery]}h${sec ? ` · about ${fmt(Math.round(3600 / sec))} an hour` : ''}</span>`
        + `<span class="${held >= cap ? 'fail' : held ? 'good' : 'dim'}">Hopper ${fmt(held)} / ${fmt(cap)}${held >= cap ? ' · full' : ''}</span>`;
      return tile(`data-mach="${id}"`, pid ? itemSvg(pid) : svg(SKICON[sk]), n, lines, held ? 'caught' : '', cap ? held / cap : null); }).join('')}</div>`;
}
function bpHtml() {
  const n = have('blueprint_piece'), need = BP.need(bpCount()), R = S.bp.res, now = Date.now(), pool = bpPool();
  return `<p class="info">Blueprint fragments turn up now and then while you train any skill, and on rare kills (bosses most of all). Piece enough together at a drafting table and you get a random blueprint. Research it at a research bench, which takes real time, to unlock that attunement. Mk I opens ranks I to IV, Mk II ranks V to VIII, Mk III ranks IX to XII.</p>
    <div class="row"><span>Fragments: <b>${fmt(n)}</b> · the next blueprint takes <b>${need}</b>${S.built.bp_table ? '' : ' <span class="fail">· build a drafting table first (Workstations)</span>'}</span><button class="btn" data-do="bpmake" ${n >= need && S.built.bp_table && pool.length ? '' : 'aria-disabled="true"'}>${pool.length ? 'Piece together a blueprint' : 'Every blueprint found'}</button></div>
    ${R ? `<h4 class="grp">Researching</h4><div class="acts">${tile('', itemSvg('blueprint_piece'), bpName(R.id), `<span class="dim">done in ${dur(R.r - now)}</span>`, '', Math.min(1, (now - R.at) / Math.max(1, R.r - R.at)), true)}</div>` : ''}
    ${S.bp.have.length ? `<h4 class="grp">Ready to research ${S.built.bp_bench ? '' : '<small class="fail">build a research bench first</small>'}</h4><div class="acts">${S.bp.have.map(id => { const [k, mk] = id.split(':'), ok = (S.bp.done[k] || 0) === mk - 1;
      return tile(`data-bpres="${id}"`, itemSvg('blueprint_piece'), bpName(id), `<span>Takes ${dur(BP.hours[mk - 1] * 3600e3)}</span><span class="${ok && !R && S.built.bp_bench ? 'good' : 'dim'}">${!ok ? `Needs ${BP.names[mk - 2]} first` : R ? 'Busy researching another' : 'Tap to research'}</span>`); }).join('')}</div>` : ''}
    <h4 class="grp">Attunements</h4>
    <div class="acts">${ATTUNE.map(([k, nm, , , what]) => { const mk = S.bp.done[k] || 0;
      return tile('', itemSvg(`att_${k}_${Math.max(0, mk * 4 - 1)}`), nm, `<span>${esc(what)}</span><span class="${mk ? 'good' : 'lock'}">${mk ? `${BP.names[mk - 1]} researched: ranks I to ${RANKS[mk * 4 - 1]}` : 'No blueprint yet'}</span>`, mk >= 3 ? 'caught' : '', null, true); }).join('')}</div>`;
}
function batchHtml(B) {
  const n = bSlots(B), now = Date.now(), nxt = B.C.slots[n], P = SKILLS[B.skill].name, kiln = B.key === 'kiln';
  if (!n) return `<p class="info">The ${B.noun} opens at ${P} ${B.C.slots[0]}. It works in real time while you do other things.</p>`;
  return `<p class="info">Load the ${B.noun} with up to ${B.C.cap} ${B.load}${kiln ? ' of charcoal, glass, bricks or pots' : ''}. It works in real time, even while you train something else or are away, and gives ${Math.round((B.C.yield - 1) * 100)}% more than doing it by hand, for half the xp.${kiln && bonfireLit() ? ` Bonfire: ${S.stoke > 0 ? `burning hot for ${dur(S.stoke * TICK)} (logs last half as long again)` : 'lit, not stoked'}.` : ''}</p>
    <div class="row"><span>Keep going <small class="dim">when a ${B.noun} is done, collect it and reload it with the same thing</small></span><button class="tog" role="switch" data-do="batchauto" data-b="${kiln ? 'kiln' : 'furnace'}" aria-checked="${!!S[B.auto]}" aria-label="Keep going"></button></div>
    <div class="acts">${B.C.slots.map((lv, i) => { const v = S[B.key][i], locked = i >= n, ac = v && findA(B.skill, v.a), pid = ac && Object.keys(ac.out)[0];
      const f = v ? Math.min(1, (now - v.at) / Math.max(1, v.r - v.at)) : 0, done = v && v.r <= now;
      const line = locked ? `<span class="lock">Unlocks at ${P} ${lv}</span>` : !v ? '<span>Empty. Tap to load.</span>' : done ? `<span class="good">Ready: ${esc(ITEMS[pid].name.toLowerCase())}. Tap to collect.</span>` : `<span>${v.n} × ${esc(ac.name.toLowerCase())}</span><span class="dim">ready in ${dur(v.r - now)}</span>`;
      return tile(`data-batch="${kiln ? 'kiln' : 'furnace'}" data-i="${i}"`, pid ? itemSvg(pid) : svg(SKICON[B.skill]), `${B.Noun} ${i + 1}`, line, done ? 'caught' : '', v && !done ? f : null, locked); }).join('')}</div>
    ${nxt ? `<p class="more">Another ${B.noun} at ${P} ${nxt}.</p>` : ''}`;
}
function fenceHtml() {
  const day = Math.floor(Date.now() / 864e5); if (S.fence.day !== day) S.fence = { day, used: 0 };
  const lim = THIEF.daily(lvl(S.skills.thieving)), left = Math.max(0, lim - S.fence.used), own = STOLEN.filter(id => (S.bank[id] || 0) > 0);
  return `<p class="info">The fence pays ${Math.round((THIEF.fence - 1) * 100)}% over value for the kind of goods that fall off stalls and out of pockets, no questions asked. She only has so much gold a day: <b>${fmt(left)}</b> of ${fmt(lim)} left today (it grows with your ${SKILLS.thieving.name} level).</p>
    ${own.length ? `<div class="acts">${own.map(id => { const p = Math.round(ITEMS[id].value * THIEF.fence), q = Math.min(S.bank[id], Math.floor(left / p));
      return tile(`data-fence="${id}"`, itemSvg(id), ITEMS[id].name, `<span>${fmt(S.bank[id])} held · she pays ${fmt(p)} each</span><span class="${q ? 'good' : 'lock'}">${q ? `Tap to sell ${fmt(q)} for ${fmt(q * p)} gold` : 'She is out of gold for today'}</span>`, '', null, !q); }).join('')}</div>` : '<p class="dim">You have nothing she wants. Steal from stalls and pockets first.</p>'}`;
}
function starHtml() {
  const st = S.star, on = starOn(), now = Date.now(), dust = have('stardust');
  const status = on ? `A star has fallen in <b>${esc(MAPR[st.loc].name)}</b>: about ${fmt(st.left)} breaks left in it, and it fades in ${dur(st.until - now)}. ${here(st.loc) ? 'You are there: tap it to mine.' : 'Tap it to travel there and start mining.'}` : `No star has fallen right now. The next one should land in about ${dur(Math.max(60000, st.next - now))}, somewhere you have visited.`;
  return `<p class="info">${status} Stars give stardust and good xp for your level. Workers can't mine them.</p>
    ${on ? `<div class="acts">${card('mining', findA('mining', 'fallen_star'))}</div>` : ''}
    <h4 class="grp">Stardust <small class="dim">you have ${fmt(dust)}</small></h4>
    <div class="acts">${Object.entries(STAR.shop).map(([k, x]) => { const r = S.starshop[k] || 0, c = x.cost(r), max = r >= x.max;
      return tile(`data-starbuy="${k}"`, itemSvg('stardust'), x.name, `<span>${x.desc}</span><span class="${max ? 'good' : dust >= c ? '' : 'lock'}">${max ? `Rank ${r}/${x.max}: complete` : `Rank ${r}/${x.max} · next: ${fmt(c)} stardust`}</span>`, max ? 'caught' : ''); }).join('')}
      ${tile('data-starbuy="geode"', itemSvg('large_geode'), 'Large geode', `<span>Crack it open for a gem</span><span class="${dust >= STAR.geode ? '' : 'lock'}">${STAR.geode} stardust</span>`)}</div>`;
}
const hotLeft = () => { const m = HOT.mins * 60000; return m - Date.now() % m; };
function hotPanel() {
  const lu = '';
  return `<div class="wcp"><p style="margin:0">The fish are biting at the <b>${esc(hotSpot().toLowerCase())}</b>: +${Math.round(HOT.bonus * 100)}% speed there while you play. It moves in ${dur(hotLeft())}.${lu ? ` Lure: ${esc(ITEMS[lu].name.toLowerCase())} (${fmt(have(lu))} left).` : ''}</p></div>`;
}
function logTrophy(i) {      // a trophy fish: straight into the collection log, never the bank
  const k = FISH[i][0], id = 'trophy_' + k, first = !S.trophy[k]; S.trophy[k] = (S.trophy[k] || 0) + 1; S.clog[id] = (S.clog[id] || 0) + 1;
  msg(`A monster of a ${FISH[i][1].toLowerCase()}: a trophy fish!${first ? ` New collection log entry${S.built[TROPHY.wall] ? `, and +${Math.round(TROPHY.xp * 100)}% Fishing xp from your trophy wall` : ''}.` : ` (${fmt(S.trophy[k])} caught)`}`, 'rare'); if (first) refreshSpeed(); jver++;
}
function aquaHtml() {
  const B = SKILLS.construction.name;
  return `<h4 class="grp">Aquarium</h4>${S.built.aquarium ? `<div class="acts">${S.aqua.map((k, i) => { const fi = FISH.findIndex(f => f[0] === k);
      return tile(`data-tank="${i}"`, fi >= 0 ? itemSvg('raw_' + k) : svg(SKICON.fishing), `Tank ${i + 1}`, fi >= 0 ? `<span>${esc(FISH[fi][1])}</span><span class="good">${AQUA.fx(fi)[1]}</span>` : `<span>Empty. Tap to stock it (${AQUA.cost} of one raw fish).</span>`, fi >= 0 ? 'caught' : ''); }).join('')}</div>` : `<p class="more">Build an aquarium (${B} 40) to keep fish that give small bonuses.</p>`}`;
}
function collectorsHtml() {
  const L = lvl(S.skills.archaeology);
  const out = COLLECTIONS.map((c, r) => { const areas = AREAS.filter(a => a.region === r), a0 = findA('archaeology', areas[0].id); if (a0.lv > L + 12) return '';
    const done = areas.filter(a => S.coll[a.id]).length;
    return `<h4 class="grp">${esc(c.name)} <small class="${done === areas.length ? 'good' : 'dim'}">${done}/${areas.length} · ${esc(c.desc)}</small></h4>` + areas.map(a => { const given = S.coll[a.id], h = have('art_' + a.id), d = have('dmg_' + a.id);
      const state = given ? '<span class="good">In the collection</span>' : h ? '<span>Restored: ready to hand over</span>' : d ? `<span class="dim">${d} damaged: restore one first</span>` : '<span class="dim">Not found yet</span>';
      const btns = !given && h ? `<button class="btn mini" data-donate="${a.id}">Give to the collectors</button>` : given && h ? `<span class="dim">${h} spare</span><button class="btn mini" data-artsell="${a.id}">Sell (${fmt(ITEMS['art_' + a.id].value)})</button><button class="btn mini" data-artsalv="${a.id}">Destroy</button>` : given && d ? `<span class="dim">${d} damaged</span>` : '';
      return `<div class="row" style="flex-wrap:wrap;gap:6px"><span><span data-item="art_${a.id}" style="display:inline-block;width:22px;height:22px;vertical-align:middle">${itemSvg('art_' + a.id)}</span> ${esc(a.art)}</span><span style="display:inline-flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:flex-end">${state}${btns}</span></div>`; }).join(''); }).join('');
  return `<p class="info">Artefacts come out of the ground damaged. Restore one (it takes relic shards and materials from other skills), then give it to the collectors. A full region gives its permanent bonus. Spares can be sold or destroyed for ${SKILLS.invention.name} components.</p>${out}`;
}
function divPanel() {
  const m = DIVMODE[S.div.mode] ? S.div.mode : 'both';
  return `<div class="wcp"><div class="row wcrow"><span class="lab">Siphon motes for</span><span class="styles" role="group" aria-label="Siphon for">${Object.entries(DIVMODE).map(([k, x]) => `<button data-divmode="${k}" aria-pressed="${m === k}">${x.name}<small>${x.small}</small></button>`).join('')}</span></div></div>`;
}
function consHtml() {
  const L = lvl(S.skills.divination), now = Date.now(), C = S.chart, n = Object.keys(S.cons).length;
  return `<p class="info">Chart a constellation for a small permanent bonus. Charting costs starlight and takes real time, one at a time; it carries on while you do other things or are away. ${n}/${CONS.length} charted.</p>
    <div class="acts">${CONS.map(([name, , desc], i) => { const done = S.cons[i], cur = C && C.i === i, id = 'starlight_' + i, need = CHART.light(i);
      const line = done ? '<span class="good">Charted</span>' : cur ? `<span>Charting…</span><span class="dim">done in ${dur(C.r - now)}</span>` : L < TIERS[i] ? `<span class="lock">Requires level ${TIERS[i]}</span>` : `<span class="${have(id) >= need ? '' : 'lock'}">${fmt(need)} ${esc(ITEMS[id].name.toLowerCase())}</span><span class="dim">takes ${CHART.hours(i)}h${C ? ' · busy charting another' : ''}</span>`;
      return tile(`data-chart="${i}"`, itemSvg(id), name, `<span>${desc}</span>${line}`, done ? 'caught' : '', cur ? Math.min(1, (now - C.at) / Math.max(1, C.r - C.at)) : null, !!done || L < TIERS[i]); }).join('')}</div>`;
}
/* ---------- Athletics obstacle courses (see AGI in content.js) ---------- */
const agiShortcuts = ac => AGI.shortcuts.filter(d => lvl(S.skills.agility) >= ac.lv + d).length;
const agiObs = ac => ac.obs.slice(0, Math.max(2, ac.obs.length - agiShortcuts(ac)));
/* ---------- Athletics extras (see ATH in content.js) ---------- */
const mastLv = id => 0;   // course mastery was removed in 0.27
const windMax = () => ATH.wind.max + Math.floor(regiLv('endurance') / 5);
function lapDone(ac) { S.agm[ac.id] = (S.agm[ac.id] || 0) + 1; }   // laps per course (stats only since 0.27)
function useWind() { if (S.wind.t > 0) return msg('You are already sprinting.', 'warn'); if (S.wind.n < 1) return msg('No second wind yet. Run laps to build a charge.', 'warn'); S.wind.n--; S.wind.t = ATH.wind.ticks; refreshSpeed(); msg(`Second wind! +${Math.round(ATH.wind.speed * 100)}% speed in every non-combat skill for ${dur(ATH.wind.ticks * TICK)}.`, 'rare'); }
const mapDist = (a, b) => Math.hypot(MAPR[a].x - MAPR[b].x, MAPR[a].y - MAPR[b].y);
const athWage = () => 800 * val(tierOfLv(lvl(S.skills.agility)));      // what gathering earns an hour at your Athletics level
function expedStart(to, k) {
  const R = ATH.exped.runs[k]; if (!R || !MAPR[to] || !S.seen[to]) return; if (S.exped) return msg('Your runner is already out.', 'warn');
  S.exped = { to, k, at: Date.now(), r: Date.now() + R.h * 3600e3 }; msg(`Your runner sets out for ${MAPR[to].name}: back in ${R.h}h.`, 'sys'); dirty = true;
}
function expedDone() {
  const E = S.exped, R = MAPR[E.to], h = ATH.exped.runs[E.k].h, got = {}; S.exped = null;
  for (let i = 0; i < ATH.exped.rolls * h; i++) for (const [id, ch, q] of R.loot) if (Math.random() < ch * 4) { const n = rollQ(q); if (giveRaw(id, n) > 0) got[id] = (got[id] || 0) + n; }
  gainXp('agility', XPH(tierOfLv(lvl(S.skills.agility))) * ATH.exped.xp * h); S.st.expeds = (S.st.expeds || 0) + 1;
  const fresh = MAP_REGIONS.filter(x => !S.seen[x.id]).sort((a, b) => mapDist(E.to, a.id) - mapDist(E.to, b.id))[0];
  let found = ''; if (fresh && Math.random() < ATH.exped.find * h) { S.seen[fresh.id] = 1; found = ` They also found the way to ${fresh.name}.`; }
  msg(`Your runner is back from ${R.name} with ${Object.entries(got).map(([id, n]) => `${fmt(n)} ${ITEMS[id].name.toLowerCase()}`).join(', ') || 'nothing this time'}.${found}`, 'rare'); jver++; dirty = true;
}
const errSlot = () => Math.floor(Date.now() / ATH.errand.every);
function errands() {      // today's board: the same for a while, drawn from regions you know
  const seen = MAP_REGIONS.filter(r => S.seen[r.id]).map(r => r.id), sl = errSlot(), out = [];
  if (seen.length < 2) return out;
  for (let i = 0; i < ATH.errand.n; i++) { const a = seen[Math.floor(hash('ef' + sl + i) * seen.length)]; let b = seen[Math.floor(hash('et' + sl + i) * seen.length)]; if (a === b) b = seen[(seen.indexOf(a) + 1) % seen.length];
    const ms = Math.max(10, mapDist(a, b)) * TRAVEL.perUnit / TRAVEL.speed(lvl(S.skills.agility), maxStam()) * TICK * 120, rank = Math.min(ATH.errand.repMax, Math.floor(S.cour.rep / 100));
    out.push({ key: sl + ':' + i, from: a, to: b, ms, pay: Math.max(5, Math.round(athWage() * ATH.errand.wage * ms / 3600e3 * (1 + rank * ATH.errand.repPay))) }); }
  return out;
}
function errandTake(key) { const j = errands().find(x => x.key === key); if (!j || S.cour.done[key]) return; if (S.cour.job) return msg('You already have a delivery on the road.', 'warn');
  S.cour.done = Object.fromEntries(Object.keys(S.cour.done).filter(k => k.startsWith(errSlot() + ':')).map(k => [k, 1])); S.cour.done[key] = 1;
  S.cour.job = { from: j.from, to: j.to, at: Date.now(), r: Date.now() + j.ms, pay: j.pay }; msg(`You take a parcel from ${MAPR[j.from].name} to ${MAPR[j.to].name}: ${dur(j.ms)}, ${fmt(j.pay)} gold on delivery.`, 'sys'); dirty = true; }
function processAth(now) {
  if (S.exped && S.exped.r <= now) expedDone();
  const J = S.cour.job; if (J && J.r <= now) { S.cour.job = null; giveRaw('coins', J.pay); S.cour.rep += ATH.errand.rep; S.st.errands = (S.st.errands || 0) + 1; gainXp('agility', XPH(tierOfLv(lvl(S.skills.agility))) * ATH.errand.xp * (J.r - J.at) / 3600e3); msg(`Parcel delivered to ${MAPR[J.to].name}: ${fmt(J.pay)} gold.`, 'gain'); dirty = true; }
}
function agiTick(a) {
  const ac = findA('agility', a.a), L = lvl(S.skills.agility), M = S.mine;
  if (L < ac.lv) return stop('You can no longer do that.');
  if (a.pace == null) { a.pace = 1; a.ob = 0; }
  dirty = true;
  if (a.p < 0) { a.p++; return; }                 // picking yourself up after a stumble
  if (M.rest > 0) { if (--M.rest === 0) { M.stam = maxStam(); msg('You catch your breath and get back to the course.', 'sys'); } return; }
  const obs = agiObs(ac), per = ac.ticks * (1 - AGI.cut * agiShortcuts(ac)) / obs.length;
  if (a.ob >= obs.length) a.ob = 0;
  a.p += SP; if (a.p < per) return;
  a.p -= per;
  const EL = S.agElite[ac.id] && mastLv(ac.id) >= ATH.mast.at.length ? ATH.mast.elite : null;
  const fc = Math.min(.9, failChance(ac, L) * (1 - Math.min(.9, perk('safe', 'agility'))) * (1 - mastLv(ac.id) * ATH.mast.safe) * (EL ? EL.fail : 1));
  if (Math.random() < 1 - Math.pow(1 - fc, 1 / obs.length)) {
    S.st.slips = (S.st.slips || 0) + 1; msg(`You stumble on the ${obs[a.ob]}.${a.pace > 1 ? ` Your pace drops back from ×${a.pace.toFixed(2)}.` : ''}`, 'fail'); a.pace = 1; a.p = -ac.stun; return;
  }
  if (--M.stam <= 0) { M.stam = 0; M.rest = restTicks(); msg('You run out of stamina and stop to catch your breath.', 'sys'); }
  if (++a.ob < obs.length) return;
  // lap done
  a.ob = 0;
  if (ac.rare) for (const [id, ch, q = 1, note] of ac.rare) if (Math.random() < ch * (EL ? EL.rare : 1) * (1 + buff('rare') + perk('rare') + famFx('rare'))) { give(id, q); msg(note || `You also find ${q > 1 ? fmt(q) + ' ' : ''}${ITEMS[id].name.toLowerCase()}!`, 'rare'); }
  lapDone(ac);
  gainXp('agility', ac.xp * a.pace * (EL ? EL.xp : 1)); msg(`${ac.msg}${a.pace > 1 ? ` Pace ×${a.pace.toFixed(2)}.` : ''}`, 'gain'); sfx('skill', 'agility');
  a.pace = Math.min(AGI.paceMax, Math.round((a.pace + AGI.paceStep) * 100) / 100);
  S.st.made = (S.st.made || 0) + 1; S.st.laps = (S.st.laps || 0) + 1; petRoll('agility', ac.ticks); queueDone();
}
function agiPanel(a, ac) {
  const obs = agiObs(ac), sc = agiShortcuts(ac), M = S.mine, pace = a.pace || 1, per = ac.ticks * (1 - AGI.cut * agiShortcuts(ac)) / obs.length, nx = AGI.shortcuts[sc];
  return `<div class="hp"><span>Stamina</span><span class="bar st"><i style="width:${M.stam / maxStam() * 100}%"></i></span><b>${Math.floor(M.stam)}/${maxStam()}</b></div>
    <div class="hp" title="Each clean lap adds ${AGI.paceStep} to your lap xp multiplier, up to ×${AGI.paceMax}. A stumble resets it."><span>Pace</span><span class="bar heat"><i style="width:${(pace - 1) / (AGI.paceMax - 1) * 100}%"></i></span><b>×${pace.toFixed(2)}</b></div>
    <div class="obs">${obs.map((o, i) => `<span class="chip ${i < (a.ob || 0) ? 'done' : i === (a.ob || 0) ? 'cur' : ''}">${i < (a.ob || 0) ? '✓ ' : ''}${esc(o)}${i === (a.ob || 0) && a.p >= 0 && !M.rest ? `<i style="width:${Math.min(1, a.p / per) * 100}%"></i>` : ''}</span>`).join('<b>›</b>')}</div>
    <p class="info">${a.p < 0 ? 'Picking yourself up…' : M.rest ? `Catching your breath… ${dur(M.rest * TICK)}` : `Lap xp ${fmt(Math.round(ac.xp * pace * 10) / 10)}`} · ${Math.round(failChance(ac, lvl(S.skills.agility)) * 100)}% chance to stumble in a lap · shortcuts ${sc}/${AGI.shortcuts.length}${nx != null && ac.lv + nx <= MAXLV ? ` (next at ${SKILLS.agility.name} ${ac.lv + nx})` : ''}</p>`;
}
/* ---------- Thievery heists (see HEIST in content.js) ---------- */
const bestPick = () => Object.keys(ITEMS).filter(id => ITEMS[id].pick != null && have(id) > 0).sort((x, y) => ITEMS[y].pick - ITEMS[x].pick)[0] || null;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
function heistOdds(ac) {
  const H = ac.heist, L = lvl(S.skills.thieving), ath = lvl(S.skills.agility), str = lvl(S.skills.strength), pk = bestPick();
  const pick = pk ? clamp(HEIST.pick.base + (ITEMS[pk].pick - H.lock) * HEIST.pick.perTier + (L - ac.lv) * HEIST.pick.perLv + str * HEIST.pick.perStr, .05, .95)
    : clamp(HEIST.force.base + str * HEIST.force.perStr - H.lock * HEIST.force.perLock, .02, .5);
  const cut = Math.min(HEIST.alert.maxCut, ath * HEIST.alert.perAth + Math.max(0, L - ac.lv) * HEIST.alert.perLv);
  return { pk, pick, snap: pk ? HEIST.pick.snap * Math.max(.2, 1 - (ITEMS[pk].pick - H.lock) * .15) : 0, spot: al => al / 100 * H.guard * HEIST.alert.spot * (1 - cut),
    esc: al => clamp(HEIST.esc.base + ath * HEIST.esc.perAth + (L - ac.lv) * HEIST.esc.perLv - al * HEIST.esc.perAlert * H.guard, .1, .98) };
}
function heistReset(a, ac, stun) { Object.assign(a, { ph: 'sneak', p: stun ? -stun : 0, rooms: rollQ(ac.heist.rooms), room: 0, alert: 0, sack: {}, spent: 0, cont: null, tries: 0 }); }
const sackAdd = (a, id, q) => { a.sack[id] = (a.sack[id] || 0) + q; };
const sackValue = a => Object.entries(a.sack || {}).reduce((n, [id, q]) => n + (id === 'coins' ? 1 : ITEMS[id].value || 0) * q, 0);
function heistCaught(a, ac, how) {
  const v = sackValue(a); S.st.caught = (S.st.caught || 0) + 1;
  msg(`${how} ${v ? `You drop your sack (${fmt(v)} gold of loot) and run.` : 'You run for it empty-handed.'}`, 'fail');
  heistReset(a, ac, HEIST.stun); dirty = true;
}
function heistTick(a) {
  const ac = findA('thieving', a.a), H = ac.heist, L = lvl(S.skills.thieving);
  if (L < ac.lv) return stop('You can no longer do that.');
  if (!a.ph) heistReset(a, ac);
  if (a.p < 0) { a.p++; dirty = true; return; }   // lying low after being caught
  const O = heistOdds(ac), T = HEIST.t, xp = (ticks, m) => gainXp('thieving', xpOf(H.tier, ticks, m));
  a.spent++; dirty = true;
  if (a.ph !== 'sneak' && Math.random() < O.spot(a.alert)) return heistCaught(a, ac, 'A guard spots you!');
  a.p += SP; if (a.p < T[a.ph]) return;
  a.p = 0;
  const next = () => { a.cont = null; a.tries = 0; if (++a.room >= a.rooms) { a.ph = 'escape'; msg('Every room searched. Time to get out.', 'sys'); } else a.ph = 'search'; };
  if (a.ph === 'sneak') { a.ph = 'search'; msg(`You slip into the ${ac.name.replace(/^Burgle the /, '')}: ${a.rooms} rooms to search.`, 'sys'); return; }
  if (a.ph === 'search') {
    a.alert = Math.min(100, a.alert + HEIST.alert.search * (.5 + H.guard)); xp(T.search, HEIST.xp.search);
    const r = Math.random();
    if (r < HEIST.container) { a.cont = H.boxes[Math.floor(Math.random() * H.boxes.length)]; a.ph = 'pick'; msg(`Room ${a.room + 1}: a locked ${a.cont}.`, 'sys'); }
    else if (r < HEIST.container + HEIST.loose) { const g = Math.round(rollQ(H.coins) / 3); sackAdd(a, 'coins', g); msg(`Room ${a.room + 1}: ${fmt(g)} gold left lying about.`, 'gain'); next(); }
    else { msg(`Room ${a.room + 1}: nothing worth taking.`, 'sys'); next(); }
    return;
  }
  if (a.ph === 'pick') {
    if (Math.random() < O.pick) { xp(T.pick, HEIST.xp.pick); if (!O.pk) gainXp('strength', xpOf(H.tier, T.pick, .5)); a.ph = 'loot'; msg(O.pk ? `The ${a.cont}'s lock clicks open.` : `You wrench the ${a.cont} open.`, 'gain'); return; }
    a.tries++; a.alert = Math.min(100, a.alert + (O.pk ? HEIST.pick.noise : HEIST.force.noise) * (.5 + H.guard));
    if (O.pk && Math.random() < O.snap) { take(O.pk, 1); msg(`Your ${ITEMS[O.pk].name.toLowerCase()} snaps in the lock${have(O.pk) ? '' : ". That was your last one"}.`, 'fail'); }
    if (a.tries >= HEIST.tries) { msg(`The ${a.cont} won't give. You move on.`, 'sys'); next(); }
    return;
  }
  if (a.ph === 'loot') {
    a.alert = Math.min(100, a.alert + HEIST.alert.loot * (.5 + H.guard)); xp(T.loot, HEIST.xp.loot);
    if (Math.random() < HEIST.full) {
      const g = rollQ(H.coins); sackAdd(a, 'coins', g); let found = `${fmt(g)} gold`;
      const n = 1 + (Math.random() < .35 * (1 + buff('rare') + perk('rare')) ? 1 : 0);
      for (let i = 0; i < n; i++) { const [id, , q] = rollLoot(H.loot), k = rollQ(q); sackAdd(a, id, k); found += `, ${k > 1 ? fmt(k) + ' × ' : ''}${ITEMS[id].name.toLowerCase()}`; }
      msg(`Inside the ${a.cont}: ${found}.`, 'gain');
    } else msg(`The ${a.cont} is empty.`, 'sys');
    next(); return;
  }
  // escape
  if (Math.random() >= O.esc(a.alert)) return heistCaught(a, ac, 'You are caught on the way out!');
  const v = sackValue(a); let lost = 0;
  for (const [id, q] of Object.entries(a.sack)) { const got = id === 'coins' ? (giveRaw('coins', q), q) : give(id, q); if (got < q) lost++; }
  const bonus = xpOf(H.tier, a.spent, HEIST.xp.escape); gainXp('thieving', bonus); gainXp('agility', bonus * .15);
  S.st.heists = (S.st.heists || 0) + 1; S.st.made = (S.st.made || 0) + 1; petRoll('thieving', a.spent);
  msg(`You get away clean with ${fmt(v)} gold of loot and ${fmt(Math.round(bonus))} bonus xp.${lost ? " Some of it didn't fit in your bank." : ''}`, 'rare'); sfx('coin');
  heistReset(a, ac); queueDone();
}
function heistPanel(a, ac) {
  const H = ac.heist, O = heistOdds(ac), T = HEIST.t, ph = a.ph || 'sneak';
  const label = a.p < 0 ? 'Lying low after getting caught…' : { sneak: 'Sneaking in', search: `Searching room ${a.room + 1} of ${a.rooms}`, pick: `${O.pk ? 'Picking' : 'Forcing'} the ${a.cont} (try ${a.tries + 1}/${HEIST.tries})`, loot: `Emptying the ${a.cont}`, escape: 'Making your escape' }[ph];
  const sack = Object.entries(a.sack || {});
  return `<p class="info" style="margin:0 0 2px"><b>${label}</b></p><div class="hp"><span>Progress</span><span class="bar st"><i style="width:${a.p < 0 ? 0 : Math.min(1, a.p / T[ph]) * 100}%"></i></span><b>${a.rooms ? `${Math.min(a.room + (ph === 'escape' ? 0 : 1), a.rooms)}/${a.rooms}` : ''}</b></div>
    <div class="hp"><span>Alert</span><span class="bar heat"><i style="width:${a.alert || 0}%"></i></span><b>${Math.round(a.alert || 0)}%</b></div>
    <p class="info">${O.pk ? `<span data-item="${O.pk}">${esc(ITEMS[O.pk].name)} ×${fmt(have(O.pk))}</span>: ${Math.round(O.pick * 100)}% a try, ${Math.round(O.snap * 100)}% to snap on a miss` : `<span class="fail">No lockpicks</span>: forcing locks with Strength, ${Math.round(O.pick * 100)}% a try and loud`} · escape ${Math.round(O.esc(a.alert || 0) * 100)}% · spotted ${(O.spot(a.alert || 0) * 100 / .6).toFixed(1)}%/s</p>
    <div class="req">${sack.length ? sack.map(([id, q]) => `<span class="chip" data-item="${id}">${itemSvg(id)}${fmt(q)}</span>`).join('') : '<span class="dim">Your sack is empty.</span>'}${sack.length ? `<span class="dim" style="align-self:center">sack: ${fmt(sackValue(a))} gold</span>` : ''}</div>
    <div class="btns">${ph !== 'escape' && ph !== 'sneak' && a.p >= 0 ? '<button class="btn mini" data-do="heistbail">Escape now with what you have</button>' : ''}<small class="dim" style="align-self:center">Stopping the heist abandons the sack.</small></div>`;
}
/* ---------- dungeon runs and the loot box ---------- */
const boxAdd = (id, q) => { if (q > 0 && ITEMS[id]) S.dbox.items[id] = (S.dbox.items[id] || 0) + q; };
const boxValue = () => Object.entries(S.dbox.items).reduce((t, [id, q]) => t + (id === 'coins' ? q : ITEMS[id].value * q), 0);
function boxRolls(list, mult = 1) { for (const [id, ch, q = 1, note] of list || []) if (Math.random() < Math.min(.95, ch * mult * (1 + buff('rare') + perk('rare')))) { const n = rollQ(q); boxAdd(id, n); if (note) msg(note, 'rare'); } }
function boxDrops(m) {   // a dungeon monster's drops go to the box instead of the bank
  S.kills[m.id] = (S.kills[m.id] || 0) + 1; clueKill(m);
  boxAdd('coins', rollQ(m.coins)); for (const [id, q] of m.always) boxAdd(id, q); boxRolls(m.drops); regionLoot(boxAdd);
}
function lootBox(auto) {
  const ids = Object.keys(S.dbox.items); if (!ids.length) return auto || msg('The loot box is empty.', 'warn');
  if (inFight() && S.act.s === 'dungeoneering') return msg("You can't open the box in the middle of a fight.", 'warn');
  let got = 0, left = 0;
  for (const id of ids) { const n = give(id, S.dbox.items[id]); got += n > 0 ? 1 : 0; S.dbox.items[id] -= Math.max(0, n); if (S.dbox.items[id] <= 0) delete S.dbox.items[id]; else left++; }
  const st = S.dbox.streak; if (!left) S.dbox.streak = 0;
  msg(left ? `You take what fits in your bank. ${left} stack${left > 1 ? 's' : ''} stay in the box until you make room.` : `You empty the loot box into your bank${st > 1 ? ` after ${st} clears in a row` : ''}.`, 'gain');
  dirty = true; jver++;
}
function growBox() {   // leaving the box and clearing again: each stack may grow
  if (!Object.keys(S.dbox.items).length) return;
  if (S.dbox.streak >= DUNGEON.grow.maxStreak) return;
  let grew = 0;
  for (const id in S.dbox.items) if (Math.random() < DUNGEON.grow.chance) { S.dbox.items[id] = Math.ceil(S.dbox.items[id] * DUNGEON.grow.mult); grew++; }
  if (grew) msg(`The loot box hums: ${grew} stack${grew > 1 ? 's' : ''} grew by ${Math.round((DUNGEON.grow.mult - 1) * 100)}%.`, 'rare');
}
function boxKo() {
  if (!Object.keys(S.dbox.items).length) return;
  for (const id in S.dbox.items) { S.dbox.items[id] = Math.floor(S.dbox.items[id] * (1 - DUNGEON.koLoss)); if (S.dbox.items[id] <= 0) delete S.dbox.items[id]; }
  S.dbox.streak = 0; msg(`You lose ${DUNGEON.koLoss * 100}% of the loot box as you escape, and its streak resets.`, 'warn');
}
const paceOf = () => DELVE.pace[S.dv.pace] || DELVE.pace.steady;
const runLoot = R => (R.deep ? DELVE.deep.loot : 1) * paceOf().loot, runXp = R => R.deep ? DELVE.deep.xp : 1;   // searches and vaults; every room's Delving xp
const clampN = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const trapDodge = i => { const T = DELVE.trap; return 1 - clampN((1 - clampN(T.base + (Lv('agility') - TIERS[i]) * T.perLv, T.min, T.max)) * paceOf().mishap, .03, .95); };
function vaultOdds(i) {   // [chance, lockpick id or null]
  const V = DELVE.vault, pk = bestPick();
  return [pk ? clampN(V.base + (Lv('thieving') - TIERS[i]) * V.perLv + (ITEMS[pk].pick - i) * V.perTier, V.min, V.max) : clampN((V.base + (Lv('strength') - TIERS[i]) * V.perLv) * V.force, V.min / 2, V.max * V.force), pk];
}
function caveTicks(i) { const C = DELVE.cavein, tool = S.belt.mining; return Math.round(C.ticks * clampN(1 - (Lv('mining') - TIERS[i]) * C.perLv, C.min, 1) * (tool && ITEMS[tool] && toolTier(tool) >= i ? C.pick : 1)); }
const blessPct = () => DELVE.shrine.base + Lv('prayer') * DELVE.shrine.perLv;
function newRun(i) {
  const deep = !!(S.dv.deep[i] && canDeep(i));
  const n = DUNGEON.rooms[0] + Math.floor(Math.random() * (DUNGEON.rooms[1] - DUNGEON.rooms[0] + 1)) + Math.floor(i / 6) + (deep ? DELVE.deep.rooms : 0);
  const W = Object.entries(DELVE.weights), tot = W.reduce((t, w) => t + w[1], 0);
  const roll = () => { let r = Math.random() * tot; for (const [k, w] of W) if ((r -= w) < 0) return k; return 'search'; };
  const rooms = [];
  while (rooms.length < n) { const k = roll(); if ((k === 'shrine' || k === 'camp') && rooms.includes(k)) continue; rooms.push(k); }
  if (!rooms.includes('fight')) rooms[Math.floor(Math.random() * n)] = 'fight';
  if (!rooms.includes('search')) { const free = rooms.map((k, j) => j).filter(j => rooms[j] !== 'fight' || rooms.filter(k => k === 'fight').length > 1); rooms[free[Math.floor(Math.random() * free.length)]] = 'search'; }
  const c = rooms.indexOf('camp'); if (c >= 0) { rooms.splice(c, 1); rooms.push('camp'); }   // you make camp just before the boss
  return { rooms, r: 0, deep: deep ? 1 : 0, bless: null };
}
const roomFoes = i => { const pool = MONSTERS.filter(m => !m.bounty && m.max > 0 && m.tier >= Math.max(0, i - 1) && m.tier <= i); return pool.length ? pool : MONSTERS.filter(m => !m.bounty && m.max > 0 && m.tier <= i); };
function bossFoe(b) { const f = newFoe(b); if (b.trait && b.trait.k === 'ward') { f.ward = wardOf(b); if (f.ward > 0) msg(`A crystal shell surrounds ${b.name}: it will soak up ${fmt(f.ward)} damage.`, 'warn'); else msg(`Your pick finds the flaw in ${b.name}'s crystal shell and it falls away.`, 'gain'); } return f; }
// the rooms that settle themselves: returns true when the room is done
function delveRoom(a, ac, i, R, kind) {
  const D = DELVE, of = `${R.r + 1} of ${R.rooms.length}`, lm = runLoot(R), roomXp = () => gainXp('dungeoneering', ac.xp * DUNGEON.roomXp * runXp(R));
  if (kind === 'trap') {
    if (Math.random() < trapDodge(i)) { gainXp('agility', Math.round(ac.xp * D.trap.xp)); msg(`Room ${of}: a trapped corridor. You spot the trigger and slip past.`, 'gain'); }
    else { const d = Math.ceil(maxHp() * (D.trap.dmg[0] + Math.random() * (D.trap.dmg[1] - D.trap.dmg[0]))), took = Math.min(d, Math.max(0, S.cb.hp - 1)); S.cb.hp -= took; a.p = -D.trap.stun;
      msg(`Room ${of}: a trapped corridor. You spring it and take ${took} damage.`, 'fail'); }
  } else if (kind === 'vault') {
    const [ch, pk] = vaultOdds(i);
    if (Math.random() < ch) { for (const [id, q] of Object.entries(ac.out)) boxAdd(id, Math.round(rollQ(q) * D.vault.loot * lm)); boxRolls(ac.rare, 1.5 * lm); gainXp('thieving', Math.round(ac.xp * D.vault.xp));
      msg(`Room ${of}: a locked vault. You ${pk ? 'pick the lock' : 'force the door'} and empty it into the loot box.`, 'gain'); }
    else { const snap = pk && Math.random() < Math.min(.9, D.vault.snap * paceOf().mishap); if (snap) take(pk, 1);
      msg(`Room ${of}: a locked vault. ${pk ? `The lock beats you${snap ? ` and your ${ITEMS[pk].name.toLowerCase()} snaps` : ''}.` : 'Without a lockpick you cannot force it.'} You move on.`, 'fail'); }
  } else if (kind === 'cavein') {
    const t = caveTicks(i), ore = (ac.rare.find(r => ITEMS[r[0]] && /_ore$/.test(r[0])) || [])[0];
    a.p = -t; if (ore) boxAdd(ore, D.cavein.ore + i); gainXp('mining', Math.round(ac.xp * D.cavein.xp));
    msg(`Room ${of}: a cave-in blocks the way. You dig through in ${dur(t * TICK)}${ore ? ` and pull ${D.cavein.ore + i} ${ITEMS[ore].name.toLowerCase()} from the rubble` : ''}.`, 'sys');
  } else if (kind === 'shrine') {
    const ks = Object.keys(D.bless), k = ks[Math.floor(Math.random() * ks.length)], B = D.bless[k], v = blessPct();
    R.bless = { k, v }; S.pray.pp = Math.min(maxPP(), S.pray.pp + Math.ceil(maxPP() * D.shrine.pp)); gainXp('prayer', Math.round(ac.xp * .2));
    msg(`Room ${of}: a forgotten shrine. You kneel and receive the blessing of ${B.name}: ${B.text(Math.round(v * B.mult * 100))} for the rest of this run.`, 'rare');
  } else if (kind === 'camp') {
    const h = Math.min(maxHp() - S.cb.hp, Math.ceil(maxHp() * D.camp.heal)); S.cb.hp += Math.max(0, h); S.cb.dots = {}; S.mine.stam = maxStam(); S.mine.rest = 0;
    msg(`Room ${of}: a sheltered spot. You make camp, bind your wounds (+${Math.max(0, h)} health) and catch your breath before the boss.`, 'gain');
  } else return false;
  roomXp(); R.r++; return true;
}
function delveTick(a) {
  const ac = findA('dungeoneering', a.a), i = ruinIdx(a.a);
  if (!a.run) { a.run = newRun(i); msg(`You enter the ${ac.name.toLowerCase()}${a.run.deep ? ' and head for its depths' : ''}: ${a.run.rooms.length} rooms lie between you and ${BOSSES[i].name}.`, 'sys'); dirty = true; }
  const R = a.run, deep = !!R.deep, DP = DELVE.deep;
  if (!a.ph) {   // walking to or searching the next room
    if (!bonfireLit()) return stop(`Your bonfire has gone out. Light a new one with ${SKILLS.firemaking.name} to keep delving.`);
    a.p += SP; if (a.p < DUNGEON.roomTicks * paceOf().time) return;
    a.p = 0; dirty = true;
    if (R.r >= R.rooms.length) {   // all rooms done: the boss
      const o = offence(); if (!o.ok) return stop(o.why);
      const b = bossAt(i, deep); Object.assign(a, { ph: 'boss', pt: 1, foes: [bossFoe(b)], tgt: 0, ft: 0 });
      msg(`You reach the heart of the ${ac.name.toLowerCase()}. ${b.name} awaits!`, 'lvl'); return;
    }
    const kind = R.rooms[R.r];
    if (kind === 'search') {
      if (Math.random() < Math.min(.9, failChance(ac, lvl(S.skills.dungeoneering)) * paceOf().mishap)) { msg(ac.failMsg.replace('have to retreat', 'lose some time finding your way'), 'fail'); a.p = -ac.stun; return; }
      for (const [id, q] of Object.entries(ac.out)) boxAdd(id, Math.round(rollQ(q) * DUNGEON.searchCoins * runLoot(R)));
      boxRolls(ac.rare, runLoot(R));
      gainXp('dungeoneering', ac.xp * DUNGEON.roomXp * runXp(R)); R.r++;
      msg(`You search room ${R.r} of ${R.rooms.length} and put what you find in the loot box.`, 'gain'); return;
    }
    if (delveRoom(a, ac, i, R, kind)) return;
    if (paceOf().skip && Math.random() < paceOf().skip) { R.r++; gainXp('dungeoneering', ac.xp * DUNGEON.roomXp * runXp(R)); msg(`Room ${R.r} of ${R.rooms.length}: you dash past the monsters before they can close in.`, 'sys'); return; }
    const o = offence(); if (!o.ok) return stop(o.why);
    const pool = roomFoes(i), foes = Array.from({ length: 1 + (Math.random() < (deep ? DP.pack : .35) ? 1 : 0) }, () => newFoe(pool[Math.floor(Math.random() * pool.length)]));
    Object.assign(a, { ph: 'room', pt: 1, foes, tgt: 0, ft: 0 });
    msg(`Room ${R.r + 1} of ${R.rooms.length}: ${foes.map(f => 'a ' + MON[f.id].name.toLowerCase()).join(' and ')} block${foes.length > 1 ? '' : 's'} the way!`, 'fail'); return;
  }
  if (a.ph === 'room') {
    const r = fightTick(a, (f, def) => boxDrops(def));
    if (r === 'down') { msg(`You're knocked out in the ${ac.name.toLowerCase()} and drag yourself out.`, 'warn'); boxKo(); Object.assign(a, { ph: null, p: 0, foes: null, run: null }); return stop(); }
    if (r === 'stop' || S.act !== a) return;
    if (!liveFoes(a).length) { R.r++; gainXp('dungeoneering', ac.xp * DUNGEON.roomXp * runXp(R)); Object.assign(a, { ph: null, foes: null, p: 0 }); msg(`Room cleared (${R.r} of ${R.rooms.length}).`, 'sys'); dirty = true; }
    return;
  }
  const b = bossAt(i, deep);
  if (!a.foes) { a.foes = [bossFoe(b)]; a.tgt = 0; }
  let won = false;
  const r = fightTick(a, (f) => { if (!f.minion) won = true; });
  if (won) {
    a.foes = null;
    if (Object.keys(S.dbox.items).length && S.dbox.streak > 0) growBox();   // the box was left from an earlier clear
    bpRoll(BP.boss);
    const buried = godKill(b, true), lm = deep ? DP.loot : 1;
    for (const [id, q] of b.always) if (!(buried && BONE_IDS.has(id))) boxAdd(id, q);
    for (const [id, q] of Object.entries(ac.out)) boxAdd(id, Math.round(rollQ(q) * lm));
    boxRolls(ac.rare, lm);
    if (b.unique && Math.random() < Math.min(.5, DELVE.uniq * (deep ? DP.uniq : 1) * (1 + buff('rare') + perk('rare')))) { boxAdd(b.unique, 1); msg(`${b.name} drops something no one else carries: ${ITEMS[b.unique].name}! It's in the loot box.`, 'rare'); }
    gainXp('dungeoneering', ac.xp * (deep ? DP.xp : 1));
    S.delve[i] = depthOf(i) + 1; S.dbox.streak++;
    if (S.delve[i] === DP.clears) msg(`You know the ${ac.name.toLowerCase()} well enough to go deeper: turn on "Go deeper" for more rooms, a tougher ${b.name} and better loot.`, 'lvl');
    if (Math.random() < PET.bossRate * (1 + perk('rare'))) gainPet('pet_boss' + i);
    slayBoss(i);
    msg(`${b.name} falls! The ${ac.name.toLowerCase()} is clear (${S.delve[i]} clear${S.delve[i] > 1 ? 's' : ''}). Loot box: ${fmt(boxValue())} gp of loot, streak ${S.dbox.streak}.`, 'rare');
    Object.assign(a, { ph: null, p: 0, run: null }); dirty = true; jver++;
    if (S.dbox.auto === 'loot') lootBox(true);
    if (a.handoff) { a.handoff = 0; slayGo(); }
  } else if (r === 'down') {
    msg(`${b.name} overwhelms you. You flee the ${ac.name.toLowerCase()}.`, 'warn'); boxKo();
    Object.assign(a, { ph: null, p: 0, foes: null, run: null }); stop();
  } else if (S.act === a && a.ft >= DELVE.stall) {   // a fight you can't win shouldn't eat your whole food store while you're away
    Object.assign(a, { ph: null, p: 0, foes: null, run: null });
    stop(`After ${dur(DELVE.stall * TICK)} you still can't wear ${b.name} down, so you withdraw with your loot box intact. Check its weaknesses and trait, and bring gear that answers them.`);
  }
}

let lastTick = Date.now();
let lastFarmPaint = 0;
function loop() {
  const now = Date.now(), n = Math.floor((now - lastTick) / TICK);
  if (n <= 0) return;
  processFarm(now); processSea(now); processVats(now); processKiln(now); processAth(now); processBp(now); processMach(now); processMarket(now); if (n < 100) processStar(now);
  if ((S.view === 'workers' || S.view === 'market' || S.view === 'farming' || S.view === 'sailing' || S.view === 'dungeoneering' || S.view === 'prayer' || S.view === 'smithing' || S.view === 'thieving' || S.view === 'agility' || S.view === 'invention' || isGather(S.view) || Object.keys(S.inc).length || Object.keys(S.gm.on).length || S.pray.on.length || S.bonfire || S.fams.length || Object.keys(S.buffs).length) && now - lastFarmPaint > 1000) { lastFarmPaint = now; dirty = true; }
  if (n > 100) { const r = catchUp(n * TICK); lastTick = now; if (r) awayModal(r, 'While the tab slept'); }
  else { for (let i = 0; i < n; i++) step(); lastTick += n * TICK; }
  if (dirty) render();
}

/* ============ RENDER ============ */
const fmt = n => (+n).toLocaleString('en-US', { maximumFractionDigits: 1 });
const shortN = q => q < 1e3 ? String(q) : q < 1e6 ? +(q / 1e3).toFixed(q < 1e4 ? 1 : 0) + 'K' : q < 1e9 ? +(q / 1e6).toFixed(q < 1e7 ? 1 : 0) + 'M' : +(q / 1e9).toFixed(1) + 'B';
const stackTxt = q => q < 1e5 ? [q, '#ffff00'] : q < 1e7 ? [Math.floor(q / 1e3) + 'K', '#ffffff'] : [Math.floor(q / 1e6) + 'M', '#00ff80'];
const itemSvg = id => svg(ITEMS[id].art || SHAPE[ITEMS[id].shape](ITEMS[id].color));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const qtxt = (v, m = 1) => Array.isArray(v) ? `${v[0] * m}–${v[1] * m}` : v * m;
const stageEl = document.getElementById('stage'), paneEl = document.getElementById('pane');
let shownTab = null, shownView = null;

// Upgrades: each item shows one card, its next upgrade (the highest one you hold the item for; +1 if you hold none)
function upgShow(a) { const base = a.id.replace(/_p\d$/, ''), inOf = u => u === 1 ? base : `${base}_p${u - 1}`; let cur = 1; for (let u = SMITH.upgrades; u >= 1; u--) if (have(inOf(u)) > 0) { cur = u; break; } return a.upg === cur; }
// attunements: show rank I, plus the next upgrade of every rank you hold
const attShow = a => a.att.i === 0 || have(`att_${a.att.key}_${a.att.i - 1}`) > 0;
function card(s, ac) {
  const L = lvl(S.skills[s]), built = ac.once && S.built[ac.id], needB = ac.needBuilt && !builtOk(ac.needBuilt), locked = L < ac.lv || built || needB, on = S.act && S.act.s === s && S.act.a === ac.id;
  const sp = speedOf(s), sec = (gatherAct(s, ac) && toolPower(s) ? Math.max(GATHER_TOOL.minTicks * ((dTx(s, ac) || {}).speed ? 1 / dTx(s, ac).speed : 1), rockDur(ac) / (toolPower(s) * (1 + Math.max(0, L - ac.lv) * .005) * ((dTx(s, ac) || {}).speed || 1))) : s === 'smithing' ? ac.ticks / strikeVal() : ac.obs ? ac.ticks * (1 - AGI.cut * agiShortcuts(ac)) : ac.ticks) * TICK / 1000 / sp, mult = multOf(ac, Math.max(L, ac.lv));
  const prodId = ac.icon || Object.keys(ac.out)[0], pic = prodId ? itemSvg(prodId) : svg(SKICON[s]);
  const famItem = prodId && ITEMS[prodId] && ITEMS[prodId].fam ? prodId : null;   // pouches show the familiar they call, beside the pouch
  // recipes read "x + y = z": what goes in (with how many you have / need), then what comes out
  const hasIn = !ac.rat && ac.in && Object.keys(ac.in).length > 0, OP = t => `<i class="op" aria-hidden="true">${t}</i>`;
  const outs = Object.entries(ac.out).filter(([id, q]) => hasIn || q !== 1 || mult > 1).map(([id, q]) => `<span class="chip out" data-item="${id}" title="Makes ${esc(ITEMS[id].name)}">${itemSvg(id)}×${qtxt(q, mult)}</span>`).join(hasIn ? OP('+') : '');
  const ins = ac.rat ? `<span class="chip ${rationPts() < ac.rat ? 'no' : ''}" title="What your rations are worth / needed per haul">${itemSvg('rations')}${fmt(rationPts())}/${ac.rat}</span>` : hasIn ? Object.entries(ac.in).map(([id, q]) => `<span class="chip ${have(id) < q ? 'no' : ''}" data-item="${id}" title="${esc(ITEMS[id].name)}: you have ${fmt(have(id))}, needs ${q}">${itemSvg(id)}${have(id) >= 1e5 ? shortN(have(id)) : fmt(have(id))}/${q}</span>`).join(OP('+')) : '';
  const fc = failChance(ac, Math.max(L, ac.lv));
  if (s === 'sailing' && SHIP_IDS && SHIP_IDS.includes(ac.id) && !built && ownedShips().length >= SEA.fleet(L)) return `<button class="act" disabled><span class="pi">${itemSvg(ac.icon)}</span><h3 class="sh">${esc(ac.name)}</h3><span class="meta"><span class="lock">Fleet full (${SEA.fleet(L)} at your level; 2 at 45, 3 at 81)</span></span></button>`;
  let extra = ac.desc ? `<span class="wk" style="color:var(--ink)">${esc(ac.desc)}</span>` : '';
  if (ac.req) { const miss = Object.entries(ac.req).filter(([k, l]) => Rq(k) < l); extra += `<span class="wk ${miss.length ? 'rs' : ''}" style="${miss.length ? '' : 'color:var(--ink)'}">${miss.length ? `Needs ${miss.length > 3 ? `99 in all skills (${miss.length} to go)` : miss.map(([k, l]) => `${SKILLS[k].name} ${l}`).join(', ')}` : 'Mastery reached'}</span>`; }
  if (ac.needItem) extra += `<span class="wk ${hasKit(ac.needItem) ? '' : 'rs'}" style="${hasKit(ac.needItem) ? 'color:var(--ink)' : ''}">Needs ${an(ITEMS[ac.needItem].name.toLowerCase())}${hasKit(ac.needItem) ? '' : ` (make one with ${SKILL_ORDER.map(k => SKILLS[k]).find(x => x.actions.some(y => y.out && y.out[ac.needItem])).name})`}</span>`;
  if (s === 'sailing' && ac.tier != null && S.sea.dest === ac.id) extra += '<span class="wk good">Chosen destination</span>';
  if (s === 'sailing' && ac.tier != null && !locked) { const lg = SEA_LEGENDS.find(l => ac.tier >= l.tier && ac.tier <= l.tier + 1);
    if (lg) { const wcl = winChance(seaPower() + shipStat(activeShip()).hp * .3, SEA.enemyPower(lg.tier) * SEA.legendPower), own = S.clog[lg.drop];
      extra += `<span class="wk trait"><b>Legend:</b> ${esc(lg.name)} haunts these waters${S.sea.legends[lg.id] ? ` (beaten ${S.sea.legends[lg.id]}×)` : ''}. <i class="${wcl >= SEA.legendFlee ? 'good' : 'fail'}">${wcl >= SEA.legendFlee ? `You would win about ${Math.round(wcl * 100)}% of the time` : 'Your crew would steer clear'}.</i> ${itemSvg(lg.drop)} ${esc(ITEMS[lg.drop].name)}${own ? ' <i class="good">found</i>' : ''}</span>`; } }
  if (s === 'sailing' && ac.tier != null && !locked) {
    const E = SEA.enemyPower(ac.tier) * 1.05, wc = winChance(seaPower(), E);
    extra += `<span class="wk" style="color:var(--ink)">Encounter ${Math.round(encounterChance(ac.tier) * 100)}% · win ${Math.round(wc * 100)}%${wc < .5 ? ` · flee ${Math.round(Math.min(1, fleeChance()) * 100)}%` : ''}</span>`;
  }
  if (ac.forage && !locked) {   // what you can find here, with the odds at your level
    const F = ac.forage, w = list => list.map(([id, wt, q, b]) => [id, wt * (b ? 1 + L / FORAGE.better : 1), q]), pc = v => v >= 9.95 ? Math.round(v) + '%' : v >= .95 ? v.toFixed(1).replace(/\.0$/, '') + '%' : v.toFixed(2).replace(/0$/, '') + '%';
    const fw = w(F.finds), ft = fw.reduce((n, x) => n + x[1], 0), ew = w(F.extras), et = ew.reduce((n, x) => n + x[1], 0), keep = 1 - FORAGE.encounter, xc = Math.min(1, FORAGE.extra * (1 + L / 50) * (1 + buff('rare') + perk('rare')));
    const chip = ([id, wt, q], share) => `<span class="chip" data-item="${id}" title="${esc(ITEMS[id].name)}${Array.isArray(q) ? ` (${q[0]}–${q[1]} at a time)` : ''}">${itemSvg(id)}${pc(share * 100)}</span>`;
    extra = `<span class="wk" style="color:var(--ink)">Each search: ${Math.round(FORAGE.encounter * 100)}% chance of a fight (${F.foes.map(f => MON[f].name.toLowerCase()).join(', ')}), otherwise one find:</span>
      <span class="req loot">${fw.sort((a, b) => b[1] - a[1]).map(x => chip(x, keep * x[1] / ft)).join('')}</span>
      <span class="wk" style="color:var(--ink)">Rare extras (${pc(keep * xc * 100)} of searches turn one up as well):</span>
      <span class="req loot">${ew.sort((a, b) => b[1] - a[1]).map(x => chip(x, keep * xc * x[1] / et)).join('')}</span>`;
  }
  if (s === 'hunter' && !locked && !ac.in && !ac.star) { const n = Math.max(1, trapSlots()), nx = TRAPS.slots[n]; extra += `<span class="wk good">${n} trap${n > 1 ? 's' : ''}: ${n} catch${n > 1 ? 'es' : ''} a round${nx ? ` · trap ${n + 1} at level ${nx}` : ''}</span>`; }
  if (s === 'woodcutting' && !locked && ac.by) extra += '<span class="wk dim">Also drops sticks, kindling, leaves, resin and the odd honeycomb or nest</span>';
  if (s === 'fishing' && !locked && ac.spot && ac.spot === hotSpot()) extra += `<span class="wk good">Hot spot: +${Math.round(HOT.bonus * 100)}% speed</span>`;
  if (ac.pouch && !locked && pouchN() > 1) extra += `<span class="wk good">Mould: binds ${pouchN()} at a time</span>`;
  if (ac.att && !locked) { const need = BP.mk(ac.att.i), ok = (S.bp.done[ac.att.key] || 0) >= need; extra += `<span class="wk ${ok ? '' : 'rs'}">${ok ? `Blueprint ${BP.names[need - 1]} researched` : `Needs blueprint ${BP.names[need - 1]}`}</span>`; }
  if (s === 'agility' && !locked && ac.obs && (mastLv(ac.id) || S.agElite[ac.id])) extra += `<span class="wk good">Mastery ${mastLv(ac.id)}${S.agElite[ac.id] && mastLv(ac.id) >= ATH.mast.at.length ? ' · elite' : ''}</span>`;
  if (s === 'thieving' && !ac.heist && !locked) { extra += `<span class="wk good">Loot +${Math.round((THIEF.loot - 1) * 100)}%</span>`; }
  if (s === 'summoning' && !locked && ITEMS[Object.keys(ac.out)[0]] && ITEMS[Object.keys(ac.out)[0]].fam && bondLv(Object.keys(ac.out)[0])) extra += `<span class="wk good">Bond ${bondLv(Object.keys(ac.out)[0])}: stays ${(bondLv(Object.keys(ac.out)[0]) * BOND.time * 100).toFixed(1)}% longer</span>`;
  if (s === 'smithing' && !locked && Object.keys(ac.out).length === 1 && mwNext(Object.keys(ac.out)[0])) extra += `<span class="wk">Masterwork ${(Math.min(SMITH2.mw.max, SMITH2.mw.base + SMITH2.mw.perLv * Math.max(0, L - ac.lv)) * 100).toFixed(0)}%</span>`;
  if (ac.star && starOn()) extra += `<span class="wk">${here(S.star.loc) ? '' : `In ${esc(MAPR[S.star.loc].name)} · `}${fmt(S.star.left)} breaks left</span>`;
  { const D = dep(s, ac); if (D && !locked) { const t = dTech(s, ac), st = S[D.key]; if (t !== D.def || st.grove.id === ac.id) { const o = dOut(s, ac); extra += `<span class="wk" style="color:${t === D.def ? 'var(--ink)' : '#9fe39f'}">${D.tech[t].name}${t === D.def || !D.tech[t].out ? '' : `: makes ${Object.entries(o).map(([id, q]) => `${q} ${ITEMS[id].name.toLowerCase()}`).join(', ')}`}${st.grove.id === ac.id ? ` · ${D.text.streak.toLowerCase()} ${Math.round(dStreak(s, ac) * 100)}%` : ''}</span>`; } } }
  if (ac.perfect && !locked) extra += `<span class="wk">${itemSvg(ac.perfect)} ${Math.round(perfectChance(ac, L) * 100)}% perfect · heals ${ITEMS[ac.perfect].heal}</span>`;
  if (ac.obs) { const sc = agiShortcuts(ac), nx = AGI.shortcuts[sc]; extra += `<span class="wk">${agiObs(ac).length} obstacles${sc ? ` · ${sc} shortcut${sc > 1 ? 's' : ''}` : ''}${nx != null && ac.lv + nx <= MAXLV && !locked ? ` · shortcut at ${ac.lv + nx}` : ''}</span>`; }
  if (ac.roomPerk) extra += `<span class="wk">Fully furnished: ${esc(roomPerkText(ac.roomPerk, 1))}</span>`;
  { const fr = s === 'construction' && furnRoom(ac), ra = fr && findA('construction', fr);
    if (ra) extra += `<span class="wk" style="color:#9fe39f">${ra.roomPerk ? esc(roomPerkText(ra.roomPerk, 1 / roomFurn(fr).length)) : '+1 worker working at a time'}</span>`; }
  if (gatherAct(s, ac)) { const weak = !locked && toolTooWeak(s, ac); extra += `<span class="wk" style="color:${weak ? '#ff9a7a' : 'var(--ink)'}">${GATHER[s].node} durability ${rockDur(ac)}${on && S.act.hp != null ? ` · ${Math.ceil(S.act.hp)} left` : ''} · ${weak ? `needs ${esc((TOOLS.filter(id => ITEMS[id].tool.skill === s && toolTier(id) >= needTier(ac)).sort((a, b) => ITEMS[a].tool.lv - ITEMS[b].tool.lv).map(id => ITEMS[id].name.toLowerCase())[0] || 'a better tool'))}+` : `your hits ~${Math.round(toolPower(s) * SP)}`}</span>`; }
  if (s === 'archaeology' && ac.artefact) {
    const ar = AREAS.find(x => x.id === ac.artefact), got = S.coll[ar.id];
    const w = archWeights(ar), tot = w.reduce((n, x) => n + x[1], 0);
    extra += `<span class="wk">Excavation ${Math.floor(archPct(ar) * 100)}% <span class="bar kbar"><i style="width:${archPct(ar) * 100}%"></i></span> · ${fmt(archNeed(ar))} digs for an artefact</span><span class="wk">${w.map(([id, v]) => { const x = AREAS.find(q => q.id === id); return `<span style="color:${S.coll[id] ? '#9fe39f' : 'var(--ink)'}">${esc(x.art)} ${Math.round(v / tot * 100)}%${S.coll[id] ? ' ✔' : ''}</span>`; }).join(' · ')}</span><span class="wk dim">Also finds ${esc(ITEMS['arch_mat_' + ar.region].name.toLowerCase())}</span>`;
  }
  if (s === 'dungeoneering') extra += bonfireLit() ? '<span class="wk good">Bonfire lit</span>' : '<span class="wk rs">Needs a lit bonfire</span>';
  if (s === 'dungeoneering') {
    const i = ruinIdx(ac.id), dp = !!(S.dv.deep[i] && canDeep(i)), b = bossAt(i, dp), a = on && S.act, own = b.unique && (have(b.unique) > 0 || Object.values(S.equip).some(e => e.id === b.unique) || S.clog[b.unique]);
    extra = `<span class="bossline"><span class="pi mini">${monSvg(b)}</span><span><b>${esc(b.name)}</b> · ${b.hp} hp · max hit ${b.max}<br><span class="dim">${dp ? '<i class="good">Deep run</i> · ' : ''}${DUNGEON.rooms[0] + Math.floor(i / 6) + (dp ? DELVE.deep.rooms : 0)}–${DUNGEON.rooms[1] + Math.floor(i / 6) + (dp ? DELVE.deep.rooms : 0)} rooms before the boss · cleared ${b.depth}×${a && a.run ? ` · now in room ${Math.min(a.run.r + 1, a.run.rooms.length)} of ${a.run.rooms.length}` : ''}</span></span></span>` +
      `<span class="bosstr">${monTraits(b, dmgType(offence()))}${b.abil.length ? `<span class="wk rs">Abilities: ${b.abil.map(x => esc(x.name)).join(', ')}</span>` : ''}${locked ? '' : traitHtml(b)}${b.unique ? `<span class="wk">${itemSvg(b.unique)} <b>Unique:</b> ${esc(ITEMS[b.unique].name)} · ${own ? '<i class="good">found</i>' : `about 1 in ${Math.round(1 / (DELVE.uniq * (dp ? DELVE.deep.uniq : 1)))} clears`}</span>` : ''}</span>`;
  }
  return `<button class="act ${on ? 'on' : ''} ${famItem ? 'famc' : ''}" data-act="${esc(ac.id)}" ${locked ? 'disabled' : ''} aria-pressed="${on}">
    ${famItem ? `<span class="pi duo"><span class="pt fam" title="${esc(ITEMS[famItem].fam.name)}">${famSvg(ITEMS[famItem].fam.name, ITEMS[famItem].color)}</span><span class="pt" title="${esc(ITEMS[famItem].name)}">${pic}</span></span>` : `<span class="pi">${pic}</span>`}<h3 class="sh">${esc(ac.name)}</h3>
    <span class="meta">${s === 'dungeoneering' && !locked ? `<span>Explore</span><span>${fmt(ac.xp)} xp a boss, ${fmt(Math.round(ac.xp * DUNGEON.roomXp))} a room</span>` : ''}${built ? '<span class="good">Built</span>' : needB && L >= ac.lv ? `<span class="lock">Needs: ${esc(findA(s, ac.needBuilt).name)}</span>` : locked ? `<span class="lock">Requires level ${ac.lv}</span>` : `${ac.heist ? `<span>Heist</span><span class="dim">about ${fmt(Math.round(XPH(ac.heist.tier) / 1000))}k xp/h</span>` : s === 'dungeoneering' ? '' : `<span>${sec.toFixed(1)}s</span><span>${fmt(ac.xp * ((dTx(s, ac) || {}).xp || 1))} xp</span>${ac.once ? '<span class="dim">one-off</span>' : ac.altar || ac.bonfire ? `<i class="br"></i><span class="dim">timed: adds ${minsText(Math.min(ac.altar ? ALTAR.max : BONFIRE_MAX, ac.altar || ac.bonfire))}</span>` : `<span>${fmt(Math.round(3600 / sec * ac.xp * ((dTx(s, ac) || {}).xp || 1) * (1 - fc)))} xp/h</span>`}`}${ac.strikes || fc > 0 ? '<i class="br"></i>' : ''}${ac.strikes ? `<span>${ac.strikes} strikes</span>` : ''}${fc > 0 ? `<span class="fail">${Math.round(fc * 100)}% ${gatherAct(s, ac) ? 'miss' : 'fail'}</span>` : ''}`}</span>
    ${ins || outs ? `<div class="req">${ins}${hasIn && outs ? `<span class="eq">${OP('=')}${outs}</span>` : outs}</div>` : ''}${extra}${on && !(S.act.ph === 'boss') ? '<span class="prog"><i id="pbar"></i></span>' : ''}</button>`;
}
// Turns a run of <h4 class="grp"> sections into tabs showing one section at a time. Anything before the first heading stays visible.
function tabbed(key, html, pref) {
  const parts = html.split(/(?=<h4 class="grp")/);
  const head = /^\s*<h4 class="grp"/.test(parts[0]) ? '' : parts.shift();
  if (parts.length < 2) return html;
  const name = s => s.replace(/^<h4[^>]*>/, '').replace(/<small[\s\S]*/, '').replace(/<\/h4>[\s\S]*/, '').replace(/<[^>]+>/g, '').trim();
  const titles = parts.map(name);
  if (!titles.includes(uiG[key])) uiG[key] = titles.includes(pref) ? pref : titles[0];
  const i = titles.indexOf(uiG[key]);
  return head + `<div class="styles gtabs" role="tablist" style="grid-column:1/-1">${titles.map(t => `<button role="tab" data-gk="${key}" data-grp="${esc(t)}" aria-pressed="${t === uiG[key]}" class="${specTab(t) ? 'spec' : ''}">${esc(t)}</button>`).join('')}</div>` + parts[i].replace(/^<h4([^>]*)>([\s\S]*?)<\/h4>/, (m, a, inner) => /<small/.test(inner) ? `<h4${a}>${inner.replace(/^[\s\S]*?(?=<small)/, '')}</h4>` : '');
}
// Skills with several groups of actions show one group at a time, picked from a row of tabs, so the screen fits without scrolling.
const uiG = {};
const SPEC_TABS = new Set(['Worker', 'Trap line', 'Vats']);   // plus every SPECH panel (Expert kit, Fence, Kiln...)
const specTab = g => SPEC_TABS.has(g) || !!SPECH[g];
let uiAQ = '';
const uiWG = {};
function actionsHtml(k) {
  if (uiAQ && k === S.view && uiG[k] !== 'Worker') {   // searching: every match in the skill, whatever group it's in
    const hits = SKILLS[k].actions.filter(a => a.name.toLowerCase().includes(uiAQ) || Object.keys(a.out || {}).some(id => ITEMS[id].name.toLowerCase().includes(uiAQ)));
    return `<p class="more">${hits.length} match${hits.length === 1 ? '' : 'es'} for “${esc(uiAQ)}”${hits.length > 60 ? ' (showing the first 60)' : ''}.</p><div class="acts">${hits.slice(0, 60).map(a => card(k, a)).join('')}</div>`;
  }
  const sk = SKILLS[k], L = lvl(S.skills[k]), grs = [...new Set(sk.actions.map(a => a.group || ''))], isGuild = g => sk.actions.some(a => (a.group || '') === g && a.guild), kitG = grs.filter(g => g === 'Expert kit');
  const all = [...grs.filter(g => !isGuild(g) && !kitG.includes(g)), ...grs.filter(isGuild)];
  if (k === 'fishing' && S.built.aquarium) all.push('Aquarium');
  if (k === 'herblore') all.push('Vats');
  for (const g of [].concat(SPECT[k] || [])) all.push(g);
  all.push(...kitG);
  if (wSkill(k)) all.push('Worker');
  let groups = all, tabs = '';
  if (all.length > 1) {
    const cur = S.act && S.act.s === k && findA(k, S.act.a);
    if (!all.includes(uiG[k])) uiG[k] = cur ? (cur.group || '') : all[0];
    const open = g => sk.actions.some(a => (a.group || '') === g && L >= a.lv && !(a.guild && L < GUILD.lv));
    const spec = specTab, rdy = new Set(timers().filter(x => x.ready && x.view === k).map(x => x.grp));
    const dot = g => (cur && (cur.group || '') === g) || (g === 'Worker' && S.wk[k] && S.wk[k].on) || rdy.has(g);
    const btn = g => `<button role="tab" data-gk="${k}" data-grp="${esc(g)}" aria-pressed="${uiG[k] === g}" class="${spec(g) ? 'spec' : open(g) ? '' : 'shut'}">${esc(g || 'Actions')}${dot(g) ? ` <i class="${rdy.has(g) ? 'rdy' : 'good'}">●</i>` : ''}</button>`;
    const C = TABCAT[k];
    if (C) {      // two rows: categories, then the tabs inside the chosen one
      const cats = [...new Set(all.map(C))], mine = C(uiG[k]), inCat = c => all.filter(g => C(g) === c), sub = inCat(mine);
      tabs = `<div class="styles gtabs" role="tablist" aria-label="${esc(sk.name)} sections">${cats.map(c => { const gs = inCat(c); return gs.length === 1 ? btn(gs[0]) : `<button role="tab" data-gk="${k}" data-gcat="${esc(c)}" aria-pressed="${mine === c}" class="${gs.some(open) ? '' : 'shut'}">${esc(c)} <small>${gs.length}</small>${gs.some(dot) ? ` <i class="${gs.some(g => rdy.has(g)) ? 'rdy' : 'good'}">●</i>` : ''}</button>`; }).join('')}</div>${sub.length > 1 ? `<div class="styles gtabs sub" role="tablist" aria-label="${esc(mine)}">${sub.map(btn).join('')}</div>` : ''}`;
    } else tabs = `<div class="styles gtabs" role="tablist" aria-label="${esc(sk.name)} groups">${all.map(btn).join('')}</div>`;
    groups = [uiG[k]];
  }
  return tabs + groups.map(g => {
    if (g === 'Worker') return workerHtml(k);
    if (g === 'Vats') return vatHtml();
    if (SPECH[g]) return SPECH[g](k);
    const list = sk.actions.filter(a => (a.group || '') === g && (!a.upg || upgShow(a)) && (!a.att || attShow(a))), shown = [], later = [];
    if (list[0].guild && L < GUILD.lv) return `<h4 class="grp">${esc(g)}</h4><p class="more">Guild members only: opens at level ${GUILD.lv} ${sk.name}. Same resources with ${GUILD.rare}× rare-find chances and +${Math.round((GUILD.xp - 1) * 100)}% xp. Hired workers can't work here.</p>`;
    const roomA = k === 'construction' && list.find(a => a.roomPerk || a.id === 'bunkhouse');
    for (const a of list) { if (roomA && S.built[a.id]) continue; if (L >= a.lv || !shown.some(x => x.lv > L)) shown.push(a); else later.push(a.lv); }   // built rooms and furnishings are hidden
    if (roomA && S.built[roomA.id]) {
      const all = list.filter(a => furnRoom(a) === roomA.id), done = all.filter(a => S.built[a.id]), per = roomA.roomPerk ? roomPerkText(roomA.roomPerk, 1 / all.length) : '+1 worker working at a time';
      const now = roomA.roomPerk ? (done.length ? roomPerkText(roomA.roomPerk, done.length / all.length) : 'nothing yet') : `${wCap()} worker${wCap() === 1 ? '' : 's'} at a time`;
      return `<div class="roomsum"><div><b>${esc(g)}</b> <span class="dim">built · ${done.length}/${all.length} furnishings</span><br><span class="good">Bonus now: ${esc(now)}</span><br><small class="dim">Each furnishing adds: ${esc(per)}. ${ROOM_TIERS.map((tn, t) => `${tn}: ${all.filter(a => a.id.endsWith('_' + t) && S.built[a.id]).length}/${all.filter(a => a.id.endsWith('_' + t)).length}`).join(' · ')}</small></div>
        <button class="btn mini" data-rmroom="${roomA.id}">Remove room</button></div>` +
        (shown.length ? `<div class="acts">${shown.map(a => card(k, a)).join('')}</div>` : '<p class="more">Fully furnished. Remove the room if you want to build it again.</p>') +
        (later.length ? `<p class="more">${later.length} more unlock at level${later.length > 1 ? 's' : ''} ${[...new Set(later)].join(', ')}.</p>` : '');
    }
    if (!shown.length && !later.length) return '<p class="more">Nothing left to build here.</p>';
    const col = k === 'archaeology' && COLLECTIONS.find(c => c.name === g);
    const sub = list[0].guild ? ` <small class="dim">Guild: ${GUILD.rare}× rare finds, +${Math.round((GUILD.xp - 1) * 100)}% xp, no workers</small>` : col ? ` <small class="dim">${col.areas.filter(id => S.coll[id]).length}/${col.areas.length} artefacts · ${collDone(col) ? 'Complete: ' : 'Completing grants '}${esc(col.desc)}</small>` : '';
    return (g && (!tabs || sub) ? `<h4 class="grp">${tabs ? '' : esc(g)}${sub}</h4>` : '') + `<div class="acts">${shown.map(a => card(k, a)).join('')}</div>` +
      (later.length ? `<p class="more">${later.length} more unlock at level${later.length > 1 ? 's' : ''} ${[...new Set(later)].join(', ')}.</p>` : '');
  }).join('');
}
const perkText = k => perkList(k).filter(x => !/^Total:|^Worker/.test(x)).join(' · ');
function perkList(k) {
  const parts = [], sk = SKILLS[k];
  const tk = sk.tool || sk.patchTool;
  if (tk) { const t = bestTool(k); parts.push(t ? (GATHER[k] ? `${ITEMS[t].name}: power ${toolPower(k)}` : `${ITEMS[t].name}: +${Math.round(ITEMS[t].tool.bonus * 100)}% ${sk.tool ? 'speed' : 'yield'}`) : `No ${tk} you can use. Make one with ${sk.toolMaker}`); }
  if (k === 'agility') parts.push(`Every skill works ${(agiBonus() * 100).toFixed(1)}% faster`);
  else if (k === 'prayer') parts.push(`+${(devBonus() * 100).toFixed(1)}% combat accuracy and defence`);
  else if (agiBonus() > 0 && !sk.passive && !sk.combat) parts.push(`${SKILLS.agility.name} +${(agiBonus() * 100).toFixed(1)}%`);
  const rb = regionBonus(k), best = MAP_REGIONS.find(r => r.skills[k]);
  if (rb) parts.push(`${MAPR[S.loc].name}: +${Math.round(rb * 100)}% speed and xp`);
  else if (best) parts.push(`Trains ${Math.round(best.skills[k] * 100)}% faster in ${best.name}`);
  const ps = perk('speed', k) + perk('speedAll'), px = perk('xp', k) + perk('xpAll');
  if (ps) parts.push(`Bonuses +${Math.round(ps * 100)}% speed`);
  if (px) parts.push(`+${Math.round(px * 100)}% xp`);
  const pv = perk('save', k), pe = perk('extra', k), pf = perk('safe', k);
  if (pv) parts.push(`${Math.round(pv * 100)}% chance to keep materials`);
  if (pe) parts.push(`${Math.round(pe * 100)}% chance of a second batch`);
  if (pf) parts.push(`${Math.round(pf * 100)}% fewer failures`);
  if (!SKILLS[k].combat && !SKILLS[k].passive && k !== 'prayer') {
    const bs = buff('speed') + famSpeed(k) + gearStats().spd / 100, bx = buff('xp') + gearStats().xpb / 100 + (S.equip.cape && ITEMS[S.equip.cape.id].capeSkill === k ? SKILLCAPE.xp : 0) + famXp(k);
    if (bs) parts.push(`Prayers, incense, familiar and gear: +${Math.round(bs * 100)}% speed`);
    if (bx) parts.push(`Prayers, potions, cape and familiar: +${Math.round(bx * 100)}% xp`);
    const tot = speedOf(k); if (tot > 1.005) parts.push(`Total: ×${tot.toFixed(2)} speed`);
  }
  if (S.wk[k]) parts.push(`Worker ${wName(k)}: ${S.wk[k].on ? 'working' : 'paused'}`);
  return parts;
}
// what this skill's level does for you right now
function skillLvInfo(k) {
  const L = lvl(S.skills[k]), o = [], pct = x => (x * 100).toFixed(1) + '%';
  const best = (slot, sk) => { const ids = Object.keys(ITEMS).filter(id => ITEMS[id].slot === slot && ITEMS[id].req && ITEMS[id].req[sk] && Object.keys(ITEMS[id].req).length === 1 && !ITEMS[id].upgrade); const lv = Math.max(0, ...ids.map(id => ITEMS[id].req[sk]).filter(v => v <= L)); return lv; };
  if (k === 'attack') { o.push(`Melee accuracy rating ${fmt((L + 8) * 64)} before gear`); const b = best('weapon', 'attack'); if (b) o.push(`Wield melee weapons up to level ${b}`); }
  else if (k === 'strength') { const st = S.cb.style; o.push(`Melee max hit ${Math.floor(.5 + (L + (st === 'aggressive' ? 3 : st === 'balanced' ? 1 : 0) + 8) * (gearStats().str + 64) / 640)} with your gear`); }
  else if (k === 'defence') { o.push(`Defence rating ${fmt(defRoll())} against melee with your gear`); const b = best('body', 'defence'); if (b) o.push(`Wear armour up to level ${b}`); }
  else if (k === 'vitality') o.push(`${maxHp()} life points`);
  else if (k === 'ranged') { o.push(`Ranged max hit ${Math.floor(.5 + (L + 8) * (gearStats().rstr + 64) / 640)} with your gear`); const b = best('weapon', 'ranged'); if (b) o.push(`Use bows up to level ${b}`); }
  else if (k === 'magic') { const sp = SPELLS.filter(s => s.lv <= L).pop(); if (sp) o.push(`Best spell: ${esc(sp.name)} (max hit ${Math.floor(sp.max * (1 + gearStats().mdmg / 100))})`); }
  else if (k === 'prayer') { o.push(`${maxPP()} prayer points · up to ${prayCap()} prayers at once`); o.push(`+${pct(devBonus())} combat accuracy and defence (devotion)`); o.push(`${PRAYERS.filter(p => p.lv <= L).length} of ${PRAYERS.length} prayers unlocked`); }
  else if (k === 'agility') { o.push(`Every skill works ${pct(agiBonus())} faster`); o.push(`${maxStam()} stamina for fights`); o.push(`Travel ${TRAVEL.speed(L, maxStam()).toFixed(2)}× as fast as at level 1`); }
  else if (k === 'farming') { o.push(`${PATCHES.filter(P => P.lv <= L).length} of ${PATCHES.length} plots open`); o.push(`${CROPS.filter(cr => cr.lv <= L).length} of ${CROPS.length} crops you can grow`); }
  else if (k === 'slayer') { o.push(`${SLAYER_MASTERS.filter(M => !masterLock(M)).length} of ${SLAYER_MASTERS.length} slayer masters will give you tasks`); }
  if (GATHER[k]) o.push(`Each level above a ${GATHER[k].node.toLowerCase()}'s level adds 0.5% to your hits on it`);
  const failing = SKILLS[k].actions.filter(a => a.fail && L >= a.lv && failChance(a, L) > (a.failMin || 0));
  if (failing.length) o.push(`${failing.length} method${failing.length > 1 ? 's' : ''} can still fail: each level makes that rarer`);
  if (L >= MAXLV) o.push('Maximum level: you can wear its skill cape');
  return o;
}
function monTraits(mm, t) {
  const mu = matchup(mm, t), names = l => l.map(x => DMG_NAMES[x]).join(', ');
  return `<span class="traits"><span class="tag atk-${mm.atk || 'melee'}" title="Attacks with ${mm.atk || 'melee'}: your ${mm.atk || 'melee'} defence counts against it">${{ melee: '⚔ Melee', ranged: '➶ Ranged', magic: '✦ Magic' }[mm.atk || 'melee']}</span>${mm.attrs.map(k => `<span class="tag">${ATTRS[k].name}</span>`).join('')}${mm.dots.map(d => `<span class="tag" style="border-color:${DOTS[d].color}">Inflicts ${DOTS[d].name.toLowerCase()}</span>`).join('')}${mu ? `<span class="tag ${mu}">${mu === 'weak' ? 'Weak to your ' : 'Resists your '}${DMG_NAMES[t].toLowerCase()}</span>` : ''}</span>` +
    `${mm.weak.length ? `<span class="wk"><b>Weak:</b> ${names(mm.weak)}</span>` : ''}${mm.resist.length ? `<span class="wk rs"><b>Resists:</b> ${names(mm.resist)}</span>` : ''}`;
}
let uiBook = false, uiPots = false;
const minsText = ticks => { const m = Math.round(ticks * TICK / 60000); return m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`; };
let uiFood = false;
function foodBagHtml() {
  const own = FOODS.filter(id => have(id) > 0 || S.foodcfg[id]), F = S.foodOpt, CL = ['Never', 'Always', 'Bosses and tasks'];
  const line = `<div class="ph"><b>Food bag</b><span class="dim">${own.filter(id => have(id) > 0).slice(0, 8).map(id => `<span title="${esc(ITEMS[id].name)} (heals ${ITEMS[id].heal})">${itemSvg(id)}${fmt(have(id))}</span>`).join(' ') || `no food (cook fish with ${SKILLS.cooking.name} or grow vegetables)`}${own.filter(id => have(id) > 0).length > 8 ? ' …' : ''}</span><button class="btn mini" data-do="foodbag" aria-expanded="${uiFood}">${uiFood ? 'Close' : 'Open'}</button>
    <span class="pgrp"><span class="dim">Eat at</span><button class="btn mini ${F.at ? 'on' : ''}" data-foodopt="at" title="Eat when your health drops to this. Automatic: at half health, or sooner if the enemy could hit harder than that.">${F.at ? F.at + '% health' : 'Automatic'}</button></span>
    <span class="pgrp"><span class="dim">First</span><button class="btn mini" data-foodopt="order" title="Which food to eat first">${F.order === 'small' ? 'Smallest heal' : 'Biggest heal'}</button></span></div>`;
  if (!uiFood) return `<div class="potbag">${line}</div>`;
  const rows = own.map(id => { const it = ITEMS[id], c = foodCfg(id);
    return `<div class="potrow"><span data-item="${id}">${itemSvg(id)}</span><span class="pn"><span>${esc(it.name)} <span class="dim">×${fmt(have(id))}</span></span><small>Heals ${it.heal}${it.perfect ? ' · perfect' : ''}</small></span>
      <span class="pset"><button class="btn mini ${c.c ? 'on' : ''}" data-foodset="c" data-food="${id}" title="When it is eaten in a fight. Bosses and tasks: only against Delving bosses, your slayer task and slayer creatures.">Fights: ${CL[c.c]}</button><button class="btn mini ${c.keep ? 'on' : ''}" data-foodset="keep" data-food="${id}" title="Never eat the last few">Keep ${c.keep}</button><button class="btn mini" data-foodeat="${id}" ${have(id) > 0 && S.cb.hp < maxHp() ? '' : 'aria-disabled="true"'}>Eat</button></span></div>`; }).join('');
  return `<div class="potbag">${line}${rows || '<p class="dim" style="margin:0">Nothing to set up yet. Food you own appears here.</p>'}
    <p class="dim" style="margin:0">Tap a setting to change it. If you're about to be knocked out you still eat whatever you're allowed to, and with nothing left you retreat.</p></div>`;
}
const dSel = s => { const D = DEP[s]; return findA(s, S[D.key].sel) || SKILLS[s].actions.filter(x => dep(s, x) && lvl(S.skills[s]) >= x.lv && !x.guild).pop(); };
function depthPanel(s) {
  const D = DEP[s], ac = dSel(s); if (!ac || !dep(s, ac)) return '';
  const st = S[D.key], T = D.text, t = dTech(s, ac), gb = dStreak(s, ac), g = dGrade(s, ac), A = st.anc, Aac = A && findA(s, A.id);
  return `<div class="wcp">
    ${Aac ? `<button class="btn ancient" data-do="dbig" data-s="${s}">${esc(T.big(Aac)[0].toUpperCase() + T.big(Aac).slice(1))}! ${T.btn} <small>${Math.round((D.big.tap - 1) * 100)}% bigger haul · ${secs(A.t)}</small></button>` : ''}
    <div class="row wcrow"><span class="lab">Technique for</span><button class="btn mini" data-do="dsel" data-s="${s}" title="Choose which ${T.node} to set">${esc(ac.name)} ▾</button>
      <span class="styles" role="group" aria-label="Technique">${Object.entries(D.tech).map(([k2, x]) => { const ok = dTechOk(D, ac, k2); return `<button data-dtech="${k2}" data-s="${s}" aria-pressed="${t === k2}" ${ok ? '' : 'aria-disabled="true"'} title="${esc(x.desc)}">${x.name}<small>${ok ? x.small : x.onlyWhy}</small></button>`; }).join('')}</span></div>
    <p class="dim" style="margin:0">${esc(D.tech[t].desc)} Your worker uses the same technique on this ${T.node}.</p>
    <div class="hp"><span>${T.streak}</span><span class="bar"><i style="width:${gb * 100}%"></i></span><b>${st.grove.id === ac.id ? `${fmt(st.grove.n)} ${T.unit}` : 'none'}</b></div>
    <p class="dim" style="margin:0">Stay on one ${T.node} to build it: +${Math.round(gb * 100)}% to ${T.rares2} (full at ${fmt(D.streak)} ${T.unit} in a row; switching ${T.nodes} starts again). ${t === D.def ? `Each one: ${(D.second * g * 100).toFixed(1)}% ${T.second}; ${T.rares} ×${g.toFixed(2)}.` : `Only ${D.tech[D.def].name.toLowerCase()} can give ${T.secondShort}.`} Every one can also drop ${T.byp}.</p></div>`;
}
function potBagHtml() {
  const a = S.act, own = POTS.filter(id => have(id) > 0 || S.potcfg[id] || S.buffs[id.split('_')[1]]);
  const line = `<div class="ph"><b>Potion bag</b><span class="dim">${own.filter(id => have(id) > 0).map(id => `<span title="${esc(ITEMS[id].name)}">${itemSvg(id)}${fmt(have(id))}</span>`).join(' ') || 'no potions (brew them with ' + SKILLS.herblore.name + ')'}</span><button class="btn mini" data-do="potbag" aria-expanded="${uiPots}">${uiPots ? 'Close' : 'Open'}</button>
    <span class="pgrp"><span class="dim">Drink for me in fights</span><button class="tog mini" role="switch" data-do="potc" aria-checked="${!!S.opt.autoPotC}" aria-label="Auto-drink potions in fights"></button></span><span class="pgrp"><span class="dim">while skilling</span><button class="tog mini" role="switch" data-do="pots" aria-checked="${!!S.opt.autoPotS}" aria-label="Auto-drink potions while skilling"></button></span></div>`;
  if (!uiPots) return `<div class="potbag">${line}</div>`;
  const CL = ['Never', 'Always', 'Bosses and tasks'];
  const rows = own.map(id => { const it = ITEMS[id], fx = it.fx, c = potCfg(id), k = potKinds(id), left = S.buffs[id.split('_')[1]];
    return `<div class="potrow"><span data-item="${id}">${itemSvg(id)}</span><span class="pn"><span>${esc(it.name)} <span class="dim">×${fmt(have(id))}</span>${left ? ` <span class="good">active ${dur(left * TICK)}</span>` : ''}</span><small>${esc(fx.desc)}</small></span>
      <span class="pset">${k.c ? `<button class="btn mini ${c.c ? 'on' : ''}" data-potset="c" data-pot="${id}" title="${fx.kind === 'cure' ? 'When it is drunk if something is eating at you' : 'When it is drunk in a fight'}. Bosses and tasks: only against Delving bosses, your slayer task and slayer creatures.">${fx.kind === 'cure' ? 'Cure' : 'Fights'}: ${CL[c.c]}</button>` : ''}${k.s ? `<button class="btn mini ${c.s ? 'on' : ''}" data-potset="s" data-pot="${id}" title="Whether it is drunk while you train a skill">Skilling: ${c.s ? 'Always' : 'Never'}</button>` : ''}<button class="btn mini ${c.keep ? 'on' : ''}" data-potset="keep" data-pot="${id}" title="Never drink the last few: they are saved for when you drink one yourself">Keep ${c.keep}</button><button class="btn mini" data-potdrink="${id}" ${have(id) > 0 ? '' : 'aria-disabled="true"'}>Drink</button></span></div>`; }).join('');
  return `<div class="potbag">${line}${rows || '<p class="dim" style="margin:0">Nothing to set up yet. Potions you own appear here.</p>'}
    <p class="dim" style="margin:0">Tap a setting to change it. Combat potions are only drunk when they would help in the fight you are in, and never while one of the same kind is still working.</p></div>`;
}
const secs = t => (t * TICK / 1000).toFixed(1) + 's';
const clock = t => { const s = Math.floor(t * TICK / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function abilInfo(id) {
  const x = ABIL[id];
  return `<div><b>${esc(x.name)}</b><span class="dim">${x.type === 'passive' ? 'Passive' : `Active · ${x.stam} stamina · ${secs(x.cd)} cooldown`} · ${SKILLS[x.skill].name} ${x.lv}${x.style ? ` · needs a ${x.style} weapon` : ''}</span></div><div>${esc(x.desc)}</div>${x.fx && x.fx.elem && styleOf() === 'magic' && SPELL[S.cb.spell] ? `<div class="rs">With ${esc(SPELL[S.cb.spell].name)}: ${elemText(SPELL[S.cb.spell])}.</div>` : ''}${x.type === 'passive' ? '<div class="dim">Works automatically while it is on your action bar.</div>' : `<div class="dim">${S.opt.autoAb !== false && !S.autoOff[id] ? 'Auto-fire uses it for you. You can still tap it yourself.' : 'Tap it during a fight to use it.'}</div>`}`;
}
// the shared fight panel: you, your enemies, and your action bar
const uiCb = { pray: false, style: false };
function fightPanel(a, extra = '') {
  const P = S.pray, M = S.mine, pb = (cls, label, cur, max) => `<div class="hp ${cls}"><span>${label}</span><span class="bar"><i style="width:${Math.max(0, cur) / Math.max(1, max) * 100}%"></i></span><b>${Math.max(0, Math.floor(cur))}/${max}</b></div>`;
  const chips = [];
  if (S.cb.dots) { const dc = dotChips(S.cb.dots); if (dc) chips.push(dc); }
  if (S.cb.stun > 0) chips.push(`<span class="tag resist">Stunned ${secs(S.cb.stun)}</span>`);
  if (M.rest > 0 && inFight()) chips.push(`<span class="tag resist">Catching breath ${secs(M.rest)}</span>`);
  for (const t of S.cb.tb) chips.push(`<span class="tag weak">${esc(ABIL[t.id] ? ABIL[t.id].name : WSPECIALS.riposte.name)} ${secs(t.left)}</span>`);
  for (const id of P.on) chips.push(`<span class="tag">${esc(PRAYER[id].name)}</span>`);
  const ws = (weapon() && weapon().speed) || 4, timer = a && a.ft ? `<span class="ftime">${a.s === 'dungeoneering' && a.ph === 'boss' ? 'Boss fight' : 'Fight'} ${clock(a.ft)}</span>` : '';
  let h = `<div class="duel ${a && a.foes ? 'on' : ''}"><div class="cbox">${partyHtml()}${timer}${pb('', 'You', S.cb.hp, maxHp())}${(() => { const [ft, fc] = prayFlow(); return `<div class="hp pp"><span>Prayer</span><span class="bar"><i style="width:${Math.max(0, P.pp) / Math.max(1, maxPP()) * 100}%"></i></span><b>${pts1(P.pp)}/${maxPP()}</b><small class="${fc} pflow">${ft}</small></div>`; })()}${pb('st', 'Stamina', M.stam, maxStam())}${a && a.foes && inFight() ? `<div class="hp atk"><span>You attack in</span><span class="bar"><i style="width:${(1 - Math.max(0, a.pt || 0) / ws) * 100}%"></i></span><b>${secs(Math.max(0, a.pt || 0))}</b></div>` : ''}${chips.length ? `<span class="traits">${chips.join('')}</span>` : ''}</div>`;
  if (a && a.foes) {
    const live = a.foes.map((f, i) => [f, i]).filter(([f]) => f.hp > 0);
    h += `<div class="foes">${live.map(([f, i]) => { const d = foeDef(a, f), st = [];
      if (f.dots) { const dc = dotChips(f.dots); if (dc) st.push(dc); }
      if (f.weak > 0) st.push(`<span class="tag weak">Weakened ${secs(f.weak)}</span>`); if (f.expo > 0) st.push(`<span class="tag weak">Exposed ${secs(f.expo)}</span>`);
      if (f.stun > 0) st.push(`<span class="tag weak">Stunned ${secs(f.stun)}</span>`); if (f.shield > 0) st.push(`<span class="tag resist">Shielded ${secs(f.shield)}</span>`); if (f.enr) st.push(`<span class="tag resist">Enraged: hits ${Math.round(ENEMY_ABIL.enrage * 100)}% harder</span>`);
      if (f.ward > 0) st.push(`<span class="tag resist">Crystal shell ${fmt(f.ward)}</span>`);
      if (f.sup) st.push('<span class="tag resist">Superior</span>'); if (f.hd) st.push('<span class="tag resist">Hard contract</span>');
      if (!f.minion && masteryRank(f.id)) st.push(`<span class="tag weak" title="Mastery rank ${masteryRank(f.id)}">${SLAY.mastery.names[masteryRank(f.id)]}: +${Math.round(masteryBonus(f.id) * 100)}%</span>`);
      if (d.trait && !f.minion) st.push(`<span class="tag" title="${esc(d.trait.desc)}">${esc(d.trait.name)}${d.trait.k === 'frenzy' && frenzyMult(f, d.trait) > 1 ? ` +${Math.round((frenzyMult(f, d.trait) - 1) * 100)}%` : ''}</span>`);
      const sp = (d.abil || []).filter(x => x.k !== 'enrage'), cdl = sp.length ? Math.min(...sp.map(x => Math.max(0, f.cd[x.name] || 0))) : 0, enr = (d.abil || []).some(x => x.k === 'enrage');
      const bars = `${d.max > 0 ? `<span class="fl">Attacks in ${f.stun > 0 ? '(stunned)' : secs(Math.max(0, f.mt))}</span><span class="bar atk"><i style="width:${(1 - Math.max(0, f.mt) / d.speed) * 100}%"></i></span>` : ''}${sp.length ? `<span class="fl">${cdl > 0 ? `Special in ${secs(cdl)}` : 'Special ready'} <i>(${esc(sp.map(x => x.name).join(', '))})</i></span><span class="bar sp"><i style="width:${(1 - cdl / ENEMY_ABIL.cd) * 100}%"></i></span>` : ''}`;
      return `<button class="foe ${i === a.tgt ? 'tgt' : ''}" data-tgt="${i}" data-mon="${f.minion || a.s === 'combat' ? d.id : ''}" aria-pressed="${i === a.tgt}"><span class="pi mini">${monSvg(d)}</span><span class="fb"><span class="fn">${esc(d.name)}${f.minion ? ' <i>(summoned)</i>' : ''}${i === a.tgt ? ' <i>· target</i>' : ''}</span><span class="bar hpb"><i style="width:${f.hp / d.hp * 100}%"></i>${enr && !f.enr ? '<b class="mark" style="left:30%" title="Enrages below 30% health"></b>' : ''}</span><span class="dim">${f.hp}/${d.hp} hp</span>${bars}${st.length ? `<span class="traits">${st.join('')}</span>` : ''}</span></button>`; }).join('') || (a.r > 0 ? '<p class="info">More enemies are on their way…</p>' : '')}</div>`;
  }
  h += '</div>';
  if (a && a.foes && cbFeed.length) h += `<div class="feed" aria-live="off">${cbFeed.slice(-4).map(x => `<span class="${x.cls}">${esc(x.t)}${x.n > 1 ? ` ×${x.n}` : ''}</span>`).join('')}</div>`;
  let emptyShown = false; const opt = uiCb.tab === 'opt';
  h += `<div class="cbtabs" role="tablist"><button role="tab" data-do="cbtab" data-k="battle" aria-selected="${!opt}" class="${opt ? '' : 'on'}">Battle</button><button role="tab" data-do="cbtab" data-k="opt" aria-selected="${opt}" class="${opt ? 'on' : ''}">Options <small>abilities · prayers · food · potions</small></button></div>`;
  if (!opt) h += setBarHtml();
  if (!opt) { const st = styleOf(), R = STYLE_RES[st], tg = a && a.foes ? target(a) : null, v = resNow(st, tg);
    if (R) h += `<div class="sres" title="${st === 'melee' ? 'Builds when you land hits and when you are hit. +1% melee damage per 10. Decimate spends it.' : st === 'ranged' ? 'Marks sit on an enemy: +3% ranged damage each. Deadshot spends them.' : 'Builds with each spell that lands. +2% magic damage each. Unleash spends it.'}"><span class="sl">${R.name}</span>${R.max > 5 ? `<span class="bar"><i style="width:${v / R.max * 100}%;background:${R.color}"></i></span>` : `<span class="pipsr">${Array.from({ length: R.max }, (_, i) => `<i class="${i < v ? 'on' : ''}" style="--c:${R.color}"></i>`).join('')}</span>`}<b>${Math.floor(v)}/${R.max}</b><span class="dim sb">+${Math.round(v * R.dmg * 100)}% damage${st === 'ranged' ? ' on target' : ''}</span>
      <span class="pgrp"><span class="dim">Auto-fire abilities</span><button class="tog mini" role="switch" data-do="autoab" aria-checked="${S.opt.autoAb !== false}" title="Uses the abilities on your bar for you, taking turns from left to right, one every ${secs(AUTO_AB.gap)}. Heals, guards and finishers jump the queue when they are ready. Works offline. Tapping an ability yourself has no wait." aria-label="Auto-fire abilities"></button></span></div>`; }
  if (!opt) h += `<div class="abar" role="toolbar" aria-label="Action bar">${Array.from({ length: ABILITY_BAR }, (_, i) => {
    const id = S.bar[i], x = id && ABIL[id];
    if (!x) { if (emptyShown) return ''; emptyShown = true; const n = ABILITY_BAR - S.bar.filter(y => ABIL[y]).length; return `<button class="ab empty" data-do="book" aria-label="${n} empty slots: add abilities">+ Add<small>${n} empty slot${n > 1 ? 's' : ''}</small></button>`; }
    const cd = S.cd[id] || 0, off = x.type === 'passive' || !inFight() || cd > 0 || S.mine.stam < x.stam || !abilStyleOk(x) || !abilOpen(x);
    return x.type === 'passive' ? `<span class="ab pas ${abilStyleOk(x) && abilOpen(x) ? '' : 'off'}" data-ab="${id}">${esc(x.name)}<small>passive</small></span>`
      : `<button class="ab" data-abil="${id}" data-ab="${id}" ${off ? 'aria-disabled="true"' : ''}>${esc(x.name)}<small>${cd > 0 ? secs(cd) : `${x.stam} stamina`}</small>${cd > 0 ? `<i style="height:${cd / x.cd * 100}%"></i>` : ''}${S.opt.autoAb !== false ? `<em class="au ${S.autoOff[id] ? 'off' : ''}">${S.autoOff[id] ? 'manual' : 'auto'}</em>` : ''}</button>`;
  }).join('')}${(() => { const x = wSpec(); if (!x) return ''; const cd = S.cd.spec || 0, off = !inFight() || cd > 0 || S.mine.stam < x.stam;
    return `<button class="ab spec" data-do="spec" title="${esc(x.desc)}" ${off ? 'aria-disabled="true"' : ''}>★ ${esc(x.name)}<small>${cd > 0 ? secs(cd) : `${x.stam} stamina`}</small>${cd > 0 ? `<i style="height:${cd / x.cd * 100}%"></i>` : ''}</button>`; })()}</div>`;
  if (opt) { const x = wSpec(); if (x) h += `<div class="sres"><span class="sl">★ ${esc(x.name)}</span><span class="dim">${esc(x.desc)}</span><span class="pgrp"><span class="dim">Use the ★ special for me</span><button class="tog mini" role="switch" data-do="autospec" aria-checked="${S.opt.autoSpec !== false}" title="Uses your weapon's special whenever your stamina is above 70%" aria-label="Use the special for me"></button></span></div>`; }
  if (opt) { const L = lvl(S.skills.prayer), PST = { str: 'melee', att: 'melee', melee: 'melee', rng: 'ranged', mag: 'magic' }, st0 = styleOf(),   // only prayers for the weapon style in hand (plus any that are still switched on)
      list = PRAYERS.filter(p => p.combat && L >= p.lv && !PRAYERS.some(q => q.fam === p.fam && q.lv > p.lv && L >= q.lv) && (!PST[p.fam] || PST[p.fam] === st0 || P.on.includes(p.id))), qOn = P.quick.some(id => P.on.includes(id));
    if (list.length) h += `<div class="cpray"><div class="cph"><b class="cpt">Prayers</b> <span class="dim">${pts1(P.pp)}/${maxPP()} pts · ${P.on.length}/${prayCap()} on${P.on.length ? ` · draining ${rate1(prayDrain())}/min` : ''}</span><i class="tickdot ${gTick % 2 ? 'a' : ''}" title="Game tick (0.6s)"></i>
      <button class="btn mini ${qOn ? 'on' : ''}" data-do="qpray" aria-pressed="${qOn}">Quick prayers</button><button class="btn mini" data-do="qpsave" ${P.on.length ? '' : 'aria-disabled="true"'}>Save as quick</button></div>
      <div class="cpl">${list.map(p => `<button class="cp ${P.on.includes(p.id) ? 'on' : ''}" data-cpray="${p.id}" aria-pressed="${P.on.includes(p.id)}" title="${esc(p.desc)}">${esc(p.name)} <small class="prate">${rate1(prayRate(p.id))}</small></button>`).join('')}</div>
      <small class="dim helptip">Tip: a prayer you switch on costs nothing for its first tick, so switch it on just before an attack lands and off right after.</small></div>`; }
  if (opt) {
    h += extra;
    h += `<div class="barord"><b>Abilities</b> <span class="dim">Tap one below to add it to your bar or take it off.</span><br><b>Bar order</b> <span class="dim">Auto-fire takes turns down this list, one ability every ${secs(AUTO_AB.gap)}. Set any of them to manual to keep it for yourself.</span>${S.bar.filter(id => ABIL[id]).map((id, i, L) => { const x = ABIL[id];
      return `<div class="bo"><span class="bn">${i + 1}. ${esc(x.name)}</span>${x.type === 'active' ? `<button class="btn mini ${S.autoOff[id] ? '' : 'on'}" data-do="abauto" data-id="${id}" aria-pressed="${!S.autoOff[id]}">${S.autoOff[id] ? 'Manual only' : 'Auto'}</button>` : '<span class="dim">passive</span>'}<button class="btn mini" data-do="abmove" data-id="${id}" data-d="-1" ${i ? '' : 'aria-disabled="true"'} aria-label="Move ${esc(x.name)} earlier">▲</button><button class="btn mini" data-do="abmove" data-id="${id}" data-d="1" ${i < L.length - 1 ? '' : 'aria-disabled="true"'} aria-label="Move ${esc(x.name)} later">▼</button></div>`; }).join('')}</div>`;
    h += `<div class="book">${['attack', 'strength', 'defence', 'vitality', 'ranged', 'magic', 'prayer'].filter(k => ORDER.includes(k)).map(k => `<h4 class="grp" style="margin:4px 0 0;font-size:18px">${SKILLS[k].name}</h4><div class="prayers">${ABILITIES.filter(x => x.skill === k).map(x => {
      const on = S.bar.includes(x.id), open = abilOpen(x);
      return `<button class="pr ${on ? 'on' : ''}" ${open ? `data-${on ? 'brm' : 'badd'}="${x.id}"` : 'disabled'} data-ab="${x.id}"><b>${esc(x.name)}</b><small>${open ? `${x.type === 'passive' ? 'Passive' : 'Active'} · ${on ? 'on bar (tap to remove)' : 'tap to add'}` : `Level ${x.lv}`}</small></button>`; }).join('')}</div>`).join('')}<p class="dim">Up to ${ABILITY_BAR} abilities. Passive ones only work while on the bar.</p></div>`;
  }
  return h;
}
// skill banner: the scene at its full height, with mirrored copies either side so wide screens never crop it
const heroArt = inner => `<div class="hart">${svg(inner, '0 0 400 130').repeat(7)}</div>`;
// phones: a slim bar with both health bars appears once the battle card has scrolled off the top
function cbMiniSync() { const mini = document.getElementById('cbmini'); if (!mini) return; const duel = stageEl.querySelector('.duel'); mini.classList.toggle('show', !!mini.dataset.on && !!duel && duel.getBoundingClientRect().bottom < 40); }
addEventListener('scroll', cbMiniSync, { passive: true });
function renderCombat() {
  const a = S.act && S.act.s === 'combat' ? S.act : null, m = a ? MON[a.a] : null, key = 'combat:' + (m ? m.id : '');
  stageEl.classList.toggle('on', !!a);
  if (shownView !== key) {
    const was = shownView, note = '<p class="note">Every monster always drops its bones (marked with a gold border). You eat your best food by yourself at half health and retreat when it runs out. Getting knocked out costs nothing. Arrows have a 20% chance to be saved.</p>';
    // in a fight the battle comes first; out of one, the monsters do and your setup sits below them
    stageEl.innerHTML = `<div class="hero">${heroArt(SCENES.arena(m))}<div class="skh" id="skh"></div></div><div id="cbmini" class="cbmini"></div>` + (a ? `<div id="fight" class="fight"></div><h4 class="grp">Monsters</h4><div id="acts" class="acts"></div>${note}` : `<p class="cbstat" id="cbstat0">Pick a monster below to start a fight. Green tags are safe; red ones will hurt.</p><h4 class="grp">Monsters</h4><div id="acts" class="acts"></div><h4 class="grp">Your setup</h4><div id="fight" class="fight"></div>${note}`);
    shownView = key; if (a && was !== key) { cbFeed = []; stageEl.scrollTop = 0; if (innerWidth < 900 && String(was).startsWith('combat')) scrollTo({ top: 0 }); }
  }
  const o = offence(), g = gearStats(), names = { melee: 'Melee', ranged: SKILLS.ranged.name, magic: SKILLS.magic.name };
  document.getElementById('skh').innerHTML = `<span class="ico">${svg(SKICON.combat)}</span><div class="txt"><h2>Combat</h2>
    <div class="lv">Combat level <b>${combatLv()}</b> <button class="btn mini" data-do="tgt" data-k="attack">XP targets</button> <button class="btn mini" data-do="unlocks" data-k="attack">Unlocks</button> ${a ? '<button class="btn mini jump" data-do="jumpmon">Monsters ↓</button>' : ''}</div>
    <small>${names[o.st]} · ${DMG_NAMES[dmgType(o)]} damage · max hit ${o.max} · armour ${g.def}</small></div>`;
  { const mini = document.getElementById('cbmini'), f = a && a.foes && a.foes[a.tgt] && a.foes[a.tgt].hp > 0 ? a.foes[a.tgt] : a && a.foes ? a.foes.find(x => x.hp > 0) : null, d = f && foeDef(a, f);
    mini.innerHTML = f ? `<span>You <b>${Math.max(0, Math.floor(S.cb.hp))}/${maxHp()}</b></span><span class="bar"><i style="width:${Math.max(0, S.cb.hp) / maxHp() * 100}%"></i></span><span class="bar foe"><i style="width:${f.hp / d.hp * 100}%"></i></span><span><b>${f.hp}/${d.hp}</b> ${esc(d.name)}</span>` : ''; mini.dataset.on = f ? '1' : ''; cbMiniSync(); }
  const bar = (label, cur, max) => `<div class="hp"><span>${esc(label)}</span><span class="bar"><i style="width:${Math.max(0, cur) / max * 100}%"></i></span><b>${Math.max(0, cur)}/${max}</b></div>`;
  let ctl = '';
  if (o.st === 'melee') ctl = `<div class="styles" role="group" aria-label="Attack style">${[['accurate', 'Precise', SKILLS.attack.name], ['aggressive', 'Forceful', SKILLS.strength.name], ['defensive', 'Guarded', SKILLS.defence.name], ['balanced', 'Balanced', 'All three']].map(([k, n, x]) => `<button data-style="${k}" aria-pressed="${S.cb.style === k}">${n}<small>${x} xp</small></button>`).join('')}</div>`;
  else if (o.st === 'ranged') { const am = arrows(), coats = Object.keys(COATS).filter(id => have(id) > 0 || S.cb.coat === id), qv = quiverWorn() ? [S.equip.ammo.id] : null, qOwn = !qv && QUIVERS.some(q => S.bank[q[0]] > 0);
    ctl = `<div class="styles" role="group" aria-label="Ranged stance">${Object.entries(RSTANCES).map(([k, x]) => `<button data-rstyle="${k}" aria-pressed="${S.cb.rstyle === k}">${x.name}<small>${x.desc}</small></button>`).join('')}</div>
      <p class="info">${am ? `${itemSvg(am.id)} ${esc(ITEMS[am.id].name)} ×${fmt(am.q)}` : (qv ? 'Your quiver is empty. Equip arrows from your bank to load it.' : 'No arrows equipped. Fletch some, then wear them from your bank.')}${qv && am ? ` in your quiver (holds ${fmt(ITEMS[qv[0]].cap)})` : ''} · ${Math.round(ammoSave() * 100)}% of arrows saved${qv ? ` (${esc(ITEMS[qv[0]].name.toLowerCase())})` : qOwn ? ' (wear your quiver to save more)' : ` (a quiver from ${SKILLS.fletching.name} saves more)`}</p>
      <div class="styles" role="group" aria-label="Arrow coating"><button data-coat="" aria-pressed="${!S.cb.coat}">No coating<small>plain arrows</small></button>${coats.map(id => `<button data-coat="${id}" aria-pressed="${S.cb.coat === id}" title="${esc(COATS[id].desc)}">${esc(ITEMS[id].name)}<small>×${fmt(have(id))} · ${esc(COATS[id].desc.replace(/ a hit .*$/, ''))} ${COATS[id].dot ? DOTS[COATS[id].dot].name.toLowerCase() : 'stagger'}</small></button>`).join('')}${coats.length ? '' : `<span class="dim" style="align-self:center">Coatings (fire pitch, barbed tips and more) are made in ${SKILLS.fletching.name}.</span>`}</div>`; }
  else ctl = `<div class="styles" role="group" aria-label="Spell">${SPELLS.filter(sp => sp.lv <= Lv('magic')).map(sp => `<button data-spell="${sp.id}" aria-pressed="${S.cb.spell === sp.id}">${esc(sp.name)}<small>max ${Math.floor(sp.max * (1 + g.mdmg / 100))} · ${Object.entries(sp.runes).map(([r, q]) => runeFree(r) ? `<span class="good">${ITEMS[r].name.split(' ')[0].toLowerCase()} free</span>` : q + ' ' + ITEMS[r].name.split(' ')[0].toLowerCase()).join(' + ')}</small>${sp.aoe ? '<small class="good">hits every enemy</small>' : sp.leech ? `<small class="good">heals ${Math.round(sp.leech * 100)}% of the damage</small>` : ''}<small class="elx">abilities: ${esc(elemText(sp))}</small></button>`).join('')}</div>${pouchBest() ? `<p class="info">${rpLine()}${pouchWorn() ? ` · saves ${Math.round(pouchWorn()[7] * 100)}% of runes` : ' · wear it to cast from it'}</p>` : ''}`;
  const f = bestFood(), bt = S.bty && (tkBoss(S.bty) || MON[S.bty.m]);
  const bounty = `<div class="bin"><span class="pi">${svg(SKICON.slayer)}</span><div><b>Slayer task</b> <span class="dim">${bt ? `${esc(bt.name)}: ${S.bty.left} of ${S.bty.n} left · ${esc(MASTER[S.bty.master].name)}` : 'No task. Visit a slayer master for one.'} · ${fmt(S.slay.tokens)} tokens</span>${bt ? `<span class="bar"><i style="width:${(1 - S.bty.left / S.bty.n) * 100}%"></i></span>` : ''}</div><button class="btn" data-view="slayer">Slayer masters</button></div>`;
  const potLine = potBagHtml() + foodBagHtml();
  const pdot = Object.entries(S.cb.dots || {}).map(([t, x]) => `<p class="info" style="color:${DOTS[t].color}">You are ${DOTS[t].verb}${x.st > 1 ? ` (${DOTS[t].name} ${x.st})` : ''}: about ${Math.round(dotPer(x))} damage, ${x.left} more times.</p>`).join('');
  const styleNow = o.st === 'melee' ? ({ accurate: 'Precise', aggressive: 'Forceful', defensive: 'Guarded', balanced: 'Balanced' })[S.cb.style] || 'Precise' : o.st === 'magic' ? (SPELLS.find(sp => sp.id === S.cb.spell) || SPELLS[0]).name : o.st === 'ranged' ? (RSTANCES[S.cb.rstyle] || {}).name || 'Ranged' : names[o.st];
  const styleBox = uiCb.style ? `<div class="cpray"><button class="fold in" data-do="cbfold" data-k="style"><b>${o.st === 'magic' ? 'Spell' : 'Fighting style'}</b><i>▴</i></button>${ctl}</div>` : `<button class="fold" data-do="cbfold" data-k="style"><b>${o.st === 'magic' ? 'Spell' : 'Fighting style'}</b> <span class="dim">${esc(styleNow)}${o.st === 'melee' ? ' · decides which skill gets the xp' : ''}</span><i>▾</i></button>`;
  let stat = '';
  if (m && a.foes) { const f0 = a.foes[a.tgt] && a.foes[a.tgt].hp > 0 ? a.foes[a.tgt] : a.foes.find(x => x.hp > 0), d0 = f0 && foeDef(a, f0);
    if (d0) { const hc = hitChance(o.A * (1 + devBonus()), monDef(d0)), ws = (weapon() && weapon().speed) || 4, left = a.foes.filter(x => x.hp > 0).length, ttk = f0.hp / Math.max(.1, o.max / 2 * hc) * ws * TICK / 1000;
      stat = `<p class="cbstat">Fighting <b>${esc(d0.name)}</b>${left > 1 ? ` (${left} left in this pack)` : ''} · you hit ${Math.round(hc * 100)}% of the time for up to ${o.max} · about ${ttk < 90 ? Math.max(1, Math.round(ttk)) + 's' : Math.round(ttk / 60) + ' min'} to win · kills: ${fmt(S.kills[m.id] || 0)}</p>`; } }
  const foodLine = `<p class="info">${f ? `Next to eat: ${itemSvg(f)} ${esc(ITEMS[f].name)} (heals ${ITEMS[f].heal}) ×${fmt(have(f))} · at ${S.foodOpt.at ? S.foodOpt.at + '% health' : 'half health'}` : `No food. Cook fish with ${SKILLS.cooking.name} or grow vegetables before tougher fights.`}</p>`;
  { const opt = uiCb.tab === 'opt'; document.getElementById('fight').innerHTML = stat + fightPanel(a, potLine + foodLine) + (opt ? '' : (m ? `<div class="btns"><button class="btn" data-do="flee" title="Leave the fight. If it fails you stay in it.">Retreat <small>${Math.round(Math.min(1, PACK.runBase + Lv('agility') * PACK.runPerAgility) * 100)}% chance to get away</small></button></div>` : '') + styleBox + pdot + bounty); }
  const pA = o.A;
  const cl = combatLv(), monCard = mm => {
    const on = m && m.id === mm.id, hit = Math.round(hitChance(pA * (1 + devBonus()), monDef(mm)) * 100), danger = mm.lv > cl + 12, locked = mm.bounty && (Lv('slayer') < mm.bounty || !onTask(mm.id)), wanted = S.bty && S.bty.m === mm.id;
    return `<button class="act ${on ? 'on' : ''}" data-mon="${mm.id}" aria-pressed="${!!on}" ${locked ? 'disabled' : ''}><span class="pi">${monSvg(mm)}</span><h3 class="sh">${esc(mm.name)}</h3>
      <span class="meta">${mm.region && !here(mm.region) ? `<span class="dim">📍 ${esc(MAPR[mm.region].name)}</span>` : ''}${locked && mm.region && !here(mm.region) ? '<i class="br"></i>' : ''}${locked ? `<span class="lock">${Lv('slayer') < mm.bounty ? `Requires ${SKILLS.slayer.name} ${mm.bounty}` : 'Slayer task only'}</span>` : ''}${(mm.region && !here(mm.region)) || locked ? '<i class="br"></i>' : ''}${locked ? '' : `<span class="tag ${!mm.max || mm.lv <= cl - 5 ? 'weak' : mm.lv <= cl + 3 ? '' : 'resist'}">${!mm.max ? 'Harmless' : mm.lv <= cl - 5 ? 'Easy' : mm.lv <= cl + 3 ? 'Even fight' : mm.lv <= cl + 12 ? 'Hard' : 'Deadly'}</span>`}<span>Level ${mm.lv}</span><span>${mm.hp} hp</span><i class="br"></i><span>${mm.max ? `Max hit ${mm.max}` : '<span class="good">Doesn\'t fight back</span>'}</span><span class="${danger ? 'fail' : ''}">${hit}% to hit</span>${wanted ? '<span class="good">Bounty target</span>' : ''}</span>
      ${monTraits(mm, dmgType(o))}<div class="req loot">${mm.always.map(([id, q]) => `<span class="chip sure" data-item="${id}">${itemSvg(id)}${q > 1 ? '×' + q : ''}</span>`).join('')}${mm.coins[1] ? `<span class="chip">${itemSvg('coins')}${mm.coins[0]}–${mm.coins[1]}</span>` : ''}${mm.drops.map(([id]) => `<span class="chip" data-item="${id}">${itemSvg(id)}</span>`).join('')}</div></button>`;
  };
  const regular = MONSTERS.filter(x => !x.bounty), shown = regular.filter(x => x.lv <= cl + 20 || (m && m.id === x.id)), hidden = regular.length - shown.length;
  const bands = MAP_REGIONS.map(r => [r.name, shown.filter(x => x.region === r.id), r]).filter(([, l]) => l.length);
  const curBand = m && m.bounty ? 'Slayer creatures' : MAPR[S.trav ? S.trav.to : S.loc].name;
  document.getElementById('acts').innerHTML = tabbed('combat:sec', bands.map(([t, l, r]) => `<h4 class="grp" style="grid-column:1/-1;margin:0">${t}<small class="dim">${here(r.id) ? 'You are here.' : `Tap a monster to travel there and fight (${dur(travelTicks(S.loc, r.id) * TICK)}).`} Kills here can also drop ${r.loot.map(([id]) => ITEMS[id].name.toLowerCase()).join(', ')}.</small></h4>` + l.map(monCard).join('')).join('') + (hidden ? `<p class="more" style="grid-column:1/-1">${hidden} tougher monsters appear as your combat level rises.</p>` : '') +
    `<h4 class="grp" style="grid-column:1/-1;margin:8px 0 0">Slayer creatures <small class="dim">Only while a slayer master has assigned them. Each drops a unique trophy.</small></h4>` + MONSTERS.filter(x => x.bounty).map(monCard).join(''), curBand);
}
function renderFarm() {
  const L = lvl(S.skills.farming), now = Date.now();
  if (shownView !== 'farming') {
    stageEl.innerHTML = `<div class="hero">${heroArt(SCENES.farm())}<div class="skh" id="skh"></div></div><div id="fctl" class="fight"></div><div id="acts"></div><p class="note">Crops grow in real time while you train other skills, even offline. You need a trowel to plant; better trowels raise the harvest. Grown crops wait 2 to 12 hours (four times their growing time; longer with better compost) for you to pick them, then rot. Rotten and diseased crops have to be cleared, into the compost bin. Hire the Cultivation worker (Worker tab) to plant and harvest for you. Compost raises the harvest and cuts disease; rich compost and starloam do more (hover a bucket to see).</p>`;
    shownView = 'farming';
  }
  stageEl.classList.toggle('on', Object.values(S.farm.p).some(s => s.st === 'grow') || !!(S.act && S.act.s === 'farming'));
  document.getElementById('skh').innerHTML = skillHead('farming');
  const b = S.farm.bin;
  const fa = S.act && S.act.s === 'farming' && S.act.ph === 'fight' ? S.act : null;
  document.getElementById('fctl').innerHTML = (fa ? fightPanel(fa) + `<button class="btn" data-do="flee">Run (${Math.round(Math.min(1, PACK.runBase + Lv('agility') * PACK.runPerAgility) * 100)}%)</button>` : '') + `
    ${S.act && S.act.s === 'farming' && (findA('farming', S.act.a) || {}).stam ? `<div class="hp st"><span>Stamina</span><span class="bar st"><i style="width:${S.mine.stam / maxStam() * 100}%"></i></span><b>${Math.floor(S.mine.stam)}/${maxStam()}</b></div>${S.mine.rest ? `<p class="info">Catching your breath… ${dur(S.mine.rest * TICK)}</p>` : ''}` : ''}
    <div class="row"><span>Use compost when planting <small class="dim">(${COMPOST_IDS.filter(id => have(id)).map(id => `${fmt(have(id))} ${cpOf(id).name.toLowerCase()}`).join(', ') || 'none owned'}; best is used first)</small></span><button class="tog" role="switch" data-do="fcomp" aria-checked="${S.farm.useC}" aria-label="Use compost"></button></div>
    ${(() => { const k = b.k || 'compost', K = cpOf(k), ready = binReady(now), nx = Object.keys(COMPOST).find(x => COMPOST[x].from === k), add = nx && Object.entries(COMPOST[nx].add)[0];
      return `<div class="bin"><span class="pi" data-item="${k}">${itemSvg(k)}</span><div><b>Compost bin: ${K.name.toLowerCase()}</b> <span class="dim">${ready ? `<span class="good">ready: ${b.n} bucket${b.n === 1 ? '' : 's'} worth</span> · you have ${fmt(have('bucket'))} empty bucket${have('bucket') === 1 ? '' : 's'}` : b.r ? `rotting · ready in ${dur(b.r - now)}` : `${b.n}/${FARM.binCap} · weeds, dead crops and vegetables go here`}</span>
      <span class="bar"><i style="width:${ready ? 100 : b.r ? 100 - Math.max(0, b.r - now) / (FARM.binRot * 600) : b.n / FARM.binCap * 100}%"></i></span>
      <small class="dim">${K.name}: +${Math.round((K.yield - 1) * 100)}% harvest · ${Math.round((1 - K.disease) * 100)}% less disease${K.grow ? ` · grows ${Math.round(K.grow * 100)}% faster` : ''}${K.keep > 1 ? ` · crops keep ${K.keep}× as long` : ''}</small></div>
      <span class="btns" style="margin:0">${ready ? `<button class="btn" data-do="binempty">Empty into buckets</button>` : b.r ? '' : `<button class="btn mini" data-do="binweeds">Add weeds <small>${fmt(have('weeds'))}</small></button>${have('leaves') ? `<button class="btn mini" data-do="binleaves">Add leaves <small>${fmt(have('leaves'))}</small></button>` : ''}<button class="btn mini" data-do="binveg">Add vegetables</button>${add ? `<button class="btn mini" data-do="binrich" title="Makes ${esc(COMPOST[nx].name.toLowerCase())}">+ ${add[1]} ${add[0] === 'starlight' ? 'starlight' : esc(ITEMS[add[0]].name.toLowerCase())} → ${esc(COMPOST[nx].name.toLowerCase())}</button>` : ''}`}</span></div>`; })()}`;
  document.getElementById('acts').innerHTML = tabbed('farming:sec', `<h4 class="grp">Weeding <small class="dim">Pull weeds for a little xp. It uses stamina; the weeds make compost.</small></h4><div class="acts">${SKILLS.farming.actions.filter(ac => !ac.forage).map(ac => card('farming', ac)).join('')}</div>` + `<h4 class="grp">Foraging <small class="dim">Search the wilds for produce, seeds and flowers. Higher Cultivation finds better things. You may have to fight: bring food and a weapon.</small></h4><div class="acts">${SKILLS.farming.actions.filter(ac => ac.forage).map(ac => card('farming', ac)).join('')}</div>` + Object.keys(PATCH_TYPES).map(type => {
    const list = PATCHES.filter(P => P.type === type);
    const fx = flowerFx();
    return `<h4 class="grp">${PATCH_TYPES[type].name}s <small class="dim">${PATCH_TYPES[type].blurb}${type !== 'flower' && fx.protect ? ` <span class="good">Flowers in bloom: −${Math.round(fx.protect * 100)}% disease, +${Math.round(fx.boost * 100)}% harvest.</span>` : ''}${type === 'allotment' || type === 'herb' ? ` Now and then a harvest is prize-winning: ${PRIZE.mult}× the crop.` : ''}</small></h4><div class="acts">${list.map(P => {
      const s = S.farm.p[P.id], cr = s && CROP[s.c], locked = L < P.lv;
      let art, title = patchName(P), line;
      if (locked) { art = patchArt(type, null); line = `<span class="lock">Unlocks at ${SKILLS.farming.name} ${P.lv}</span>`; }
      else if (!s) { art = patchArt(type, null); line = '<span>Empty. Tap to plant.</span>'; }
      else if (s.st === 'grow') {
        const f = Math.min(1, (now - s.t) / (s.r - s.t));
        art = patchArt(type, f, ITEMS[cr.prod].color);
        line = `<span>${esc(cr.name)} · ready in ${dur(s.r - now)}</span><span class="fail">${Math.round(diseaseChance(cr, s.cp) * 100)}% disease risk</span>${s.cp ? '<span class="good">Composted</span>' : ''}${cr.protect ? `<span class="good">Protecting: −${Math.round(cr.protect * 100)}% disease, +${Math.round(cr.boost * 100)}% harvest</span>` : ''}`;
      } else if (s.st === 'ready') { art = patchArt(type, 1, ITEMS[cr.prod].color); line = `<span class="good">${esc(cr.name)} ready. Tap to harvest.</span><span class="${s.d - now < 600e3 ? 'fail' : 'dim'}">Rots in ${dur(s.d - now)}</span>${cr.protect ? `<span class="good">In bloom: still protecting your plots</span>` : ''}`; }
      else { art = patchArt(type, 1, '#6a5030', true); line = `<span class="fail">${s.why === 'rot' ? 'Rotten' : 'Diseased'} ${esc(cr.name.toLowerCase())}. Tap to clear it into the compost bin.</span>`; }
      const f = s && s.st === 'grow' ? Math.min(1, (now - s.t) / (s.r - s.t)) : 0;
      return `<button class="act patch" data-patch="${P.id}" ${locked ? 'disabled' : ''}><span class="pi pa">${svg(art, '0 0 64 40')}</span><h3 class="sh">${title}</h3><span class="meta">${line}</span>${s && s.st === 'grow' ? `<span class="prog"><i style="width:${(f * 100).toFixed(1)}%"></i></span>` : ''}</button>`;
    }).join('')}</div>`;
  }).join('') + `<h4 class="grp">Expert kit</h4>${kitHtml('farming').replace(/<h4 class="grp"/g, '<h4 class="grp kitgrp"')}` + `<h4 class="grp">Worker</h4>${workerHtml('farming')}`);
}
function crewCard(c, hireIdx, crewIdx) {
  const bar = (n, v) => `<span class="hp"><span>${n}</span><span class="bar"><i style="width:${v / 25 * 100}%"></i></span><b>${v}</b></span>`;
  return `<div class="crew"><b class="cn">${esc(c.name)}</b>${c.v ? ` <span class="dim">level ${c.lv} · ${c.v} voyages</span>` : ''}
    ${bar('Fighting', c.fight)}${bar('Seamanship', c.sail)}${bar('Scouting', c.scout)}
    <span class="traits">${c.traits.map(t => `<span class="tag ${CREW_TRAITS[t].good ? 'weak' : 'resist'}" title="${esc(CREW_TRAITS[t].desc)}">${esc(CREW_TRAITS[t].name)}: ${esc(CREW_TRAITS[t].desc)}</span>`).join('')}</span>
    <span class="dim">${c.pay.type === 'wage' ? `Wage: ${fmt(c.pay.amt)} gold an hour` : `Pay: ${Math.round(c.pay.amt * 100)}% share of gold and sea chests`}</span>
    ${hireIdx != null ? `<button class="btn" data-hire="${hireIdx}">Hire</button>` : `${isCaptain(c) ? `<span class="good">Captains your ${shipName(c.ship)} (Fleet).</span>` : aboard().includes(c) ? '' : '<span class="dim">Stays ashore: no room on this ship. They could captain a spare ship (Fleet).</span>'}<button class="btn" data-dismiss="${crewIdx}">Dismiss</button>`}</div>`;
}
function renderPrayer() {
  if (shownView !== 'prayer') {
    stageEl.innerHTML = `<div class="hero">${heroArt(SCENES.shrine())}<div class="skh" id="skh"></div></div><div id="pray" class="fight"></div><div id="acts"></div><p class="note">Active prayers drain points and earn Prayer xp while you fight or skill (they pause when you're idle). Points refill slowly when no prayers are on, at the shrine, or by burying bones. Pledge to a god: its sworn enemies' bones are offered automatically for xp and admiration.</p>`;
    shownView = 'prayer';
  }
  const L = lvl(S.skills.prayer), P = S.pray, cap = prayCap();
  stageEl.classList.toggle('on', P.on.length > 0);
  document.getElementById('skh').innerHTML = skillHead('prayer');
  document.getElementById('pray').innerHTML = tabbed('prayer:sec', `
    ${(() => { const [ft, fc] = prayFlow(); return `<div class="hp"><span>Prayer points</span><span class="bar pp"><i style="width:${P.pp / maxPP() * 100}%"></i></span><b>${pts1(P.pp)}/${maxPP()}</b></div><p class="info ${fc}" style="margin:0">${P.on.length ? `Active: ${P.on.map(id => `${esc(PRAYER[id].name)} ${rate1(prayRate(id))}`).join(' + ')} = ` : ''}${ft}</p>`; })()}
    <p class="info">${altarLit() ? `<span class="good">Herbs smoulder on the altar: offerings give ${ALTAR.mult}× xp for ${dur(S.altar.left * TICK)}.</span>` : 'Burn herbs on the altar (below) to make offerings give 1.5× xp.'}</p>
    <h4 class="grp" style="margin:4px 0 0">Idle prayers <small class="dim">switch on by themselves while you fight (combat prayers) or skill (skilling prayers), and off when you stop</small></h4>
    <div class="abar">${Array.from({ length: PRAYER_BAR }, (_, i) => { const id = P.bar[i]; return id ? `<span class="ab pas ${P.on.includes(id) ? 'live' : ''}" title="${esc(PRAYER[id].desc)}">${esc(PRAYER[id].name)}<small>${PRAYER[id].combat ? 'combat' : 'skilling'} · ${rate1(prayRate(id))}/min</small></span>` : '<span class="ab empty">+</span>'; }).join('')}<button class="btn mini" data-do="pbar" aria-pressed="${uiPB}">${uiPB ? 'Done' : 'Edit idle prayers'}</button></div>
    ${P.bar.length ? (() => { const cb = P.bar.filter(id => PRAYER[id].combat), sb = P.bar.filter(id => !PRAYER[id].combat), full = maxPP(), part = (ids, w) => ids.length ? `${w}: ${rate1(prayDrain(ids))}/min, about ${dur(full / prayDrain(ids) * 60000)} on full points` : '';
      return `<p class="dim" style="margin:0">Idle bar drain · ${[part(cb, 'fighting'), part(sb, 'skilling')].filter(Boolean).join(' · ')}</p>`; })() : ''}
    ${uiPB ? '<p class="info">Tap prayers below to add them to (or remove them from) your idle bar.</p>' : ''}
    <h4 class="grp" style="margin:4px 0 0">Prayers <small class="dim">${P.on.length}/${cap} active · one per family (e.g. one defence prayer) · drain in points a minute${gearStats().pdr ? `, slowed ${Math.round((1 - 1 / (1 + gearStats().pdr / 100)) * 100)}% by your gear` : ''}</small></h4>
    <div class="prayers">${PRAYERS.map(p => `<button class="pr ${(uiPB ? P.bar : P.on).includes(p.id) ? 'on' : ''}" data-prayer="${p.id}" ${L < p.lv ? 'disabled' : ''} aria-pressed="${P.on.includes(p.id)}"><b>${esc(p.name)} <span class="prate">${rate1(prayRate(p.id))}/min</span></b><small>${L < p.lv ? `Level ${p.lv}` : esc(p.desc)}${P.bar.includes(p.id) ? ' · idle bar' : ''}</small></button>`).join('')}</div>
    <h4 class="grp" style="margin:4px 0 0">Gods <small class="dim">${P.god ? `Pledged to ${esc(GOD[P.god].short)}` : 'Not pledged'}</small></h4>
    <div class="crews">${GODS.map(g => {
      const ad = P.adm[g.id] || 0, nextT = GOD_THRESHOLDS.find(t => ad < t), sworn = P.god === g.id;
      return `<div class="crew" style="border-color:${sworn ? g.color : ''}"><b class="cn" style="color:${g.color}">${esc(g.name)}</b>
        <span class="dim">Sworn enemies: ${FACTIONS[g.enemy]}</span>
        <span class="hp"><span>Admiration</span><span class="bar"><i style="width:${Math.min(100, ad / GOD_THRESHOLDS[3] * 100)}%;background:${g.color}"></i></span><b>${fmt(ad)}</b></span>
        <span class="traits">${g.boons.map((b, i) => `<span class="tag ${ad >= GOD_THRESHOLDS[i] ? 'weak' : ''}">${fmt(GOD_THRESHOLDS[i])}: ${esc(boonText(b))}</span>`).join('')}<span class="tag ${ad >= GOD_BLESS.at ? 'weak' : ''}">${fmt(GOD_BLESS.at)}: lasting blessing, ${GOD_BLESS[g.id][1]}</span></span>
        ${sworn ? '<span class="good">Your god</span>' : `<button class="btn" data-god="${g.id}">Pledge</button>`}</div>`;
    }).join('')}</div>`);
  document.getElementById('acts').innerHTML = actionsHtml('prayer');
}
function renderSail() {
  const now = Date.now();
  if (shownView !== 'sailing') {
    stageEl.innerHTML = `<div class="hero">${heroArt(SCENES.sea())}<div class="skh" id="skh"></div></div><div id="sea" class="fight"></div><div id="acts"></div><p class="note">Voyages can be attacked. If the odds look bad your crew tries to flee; a lost fight costs hull. A hull at 0 doesn't sink the ship: you limp home with your cargo and repair it with planks. Repair kits from Building are used at sea when the hull drops below half. Islands and spare ships keep working while you're offline.</p>`;
    shownView = 'sailing';
  }
  stageEl.classList.toggle('on', !!(S.act && S.act.s === 'sailing'));
  document.getElementById('skh').innerHTML = skillHead('sailing');
  const sh = activeShip(), a = S.act && S.act.s === 'sailing' && S.act.ph ? S.act : null, here = !a;
  const dest = findA('sailing', S.sea.dest) || findA('sailing', 'voyage0'), st = shipStat(a ? a.ship : sh);
  const owned = S.sea.isl.map((isl, i) => `<div class="isle"><b>${esc(isl.name)}</b> <span class="dim">tier ${isl.t + 1} ${ISLAND_KINDS[isl.k].kind.toLowerCase()}</span><span class="req">${islandRates(isl).map(([id, r]) => `<span class="chip">${itemSvg(id)}${fmt(Math.round(r * 10) / 10)}/h</span>`).join('')}</span>${(() => { const c = outpostCost(isl); return `<span class="dim">${SEA.outpost.names[isl.lv || 0]}${isl.lv ? ` · +${Math.round(SEA.outpost.mult * isl.lv * 100)}%` : ''}</span>${c ? `<button class="btn mini" data-outpost="${i}" ${costOk(c) ? '' : 'aria-disabled="true"'}>Build ${SEA.outpost.names[(isl.lv || 0) + 1].toLowerCase()} <small>+${Math.round(SEA.outpost.mult * 100)}%</small></button><span class="req">${costChips(c)}</span>` : '<span class="dim">fully built</span>'}`; })()}<button class="btn mini" data-release="${i}" title="Giving up an island also gives up what you built there">Release</button></div>`).join('');
  const found = S.sea.found.map((isl, i) => `<div class="isle"><b>${esc(isl.name)}</b> <span class="dim">tier ${isl.t + 1} ${ISLAND_KINDS[isl.k].kind.toLowerCase()}</span><span class="req">${islandRates(isl).map(([id, r]) => `<span class="chip">${itemSvg(id)}${fmt(Math.round(r * 10) / 10)}/h</span>`).join('')}</span><button class="btn mini" data-claim="${i}">Claim</button></div>`).join('');
  const shipInfo = id => { const x = shipStat(id); return `hold ${x.hold} hauls · hull ${x.hp} · speed ${Math.round(x.speed * 100)}% · ${x.crew} crew${x.crew > 1 ? 's' : ''}`; };
  const bar = (label, cur, max, cls = '') => `<div class="hp ${cls}"><span>${label}</span><span class="bar ${cls}"><i style="width:${Math.max(0, Math.min(1, cur / max)) * 100}%"></i></span><b>${typeof cur === 'number' && max > 1 ? `${Math.floor(cur)}/${max}` : ''}</b></div>`;
  let voy;
  if (a) {
    const ac = findA('sailing', a.a), phase = { out: `Seafaring to ${ac.place}`, sea: `At ${ac.place}`, home: 'Seafaring home' }[a.ph], prog = a.ph === 'sea' ? a.p / ac.ticks : a.p / SEA.travel;
    voy = `<div class="crew"><b class="cn">${phase}</b> <span class="dim">aboard your ${shipName(a.ship)} · day ${a.legs} · orders: ${(SEA.orders[a.order] || SEA.orders.haul).name.toLowerCase()}</span>
      ${bar(a.ph === 'sea' ? 'Next haul' : 'Journey', prog, 1, 'st')}${bar('Hull', a.hull, st.hp)}${bar('Hold', a.hauls, st.hold, 'heat')}
      ${Object.keys(a.hold).length ? `<div class="req">${Object.entries(a.hold).map(([id, q]) => `<span class="chip" data-item="${id}">${itemSvg(id)}${fmt(q)}</span>`).join('')}</div>` : '<p class="dim">The hold is empty.</p>'}
      <p class="dim">Rations worth ${fmt(rationPts())} (${rationsPerHaul(ac)} per haul) <span class="req" style="display:inline-flex;gap:4px;vertical-align:middle">${rationChips()}</span> · Repair kits: ${fmt(kitCount())}${kitCount() ? ` (used when the hull drops below ${Math.round(SEA.kitAt * 100)}%)` : ` (build them with ${SKILLS.construction.name})`}. You head home by yourself when the hold is full, the hull drops below ${Math.round(SEA.homeAt * 100)}% or the rations run out.</p>
      <div class="btns">${a.ph !== 'home' ? '<button class="btn" data-do="sailhome">Return home</button>' : '<span class="dim">On the way home…</span>'}${a.halt ? '<span class="dim">Stopping: the ship stays in port once it docks.</span>' : '<button class="btn" data-do="sailstop">Stop sailing</button>'}</div>
      <p class="dim">Return home unloads and, with "set sail again" on, heads straight back out. Stop sailing brings the ship home and keeps it there.</p></div>`;
  } else {
    const ok = sh && builtOk(dest.needBuilt) && lvl(S.skills.sailing) >= dest.lv, OR = SEA.orders[S.sea.order] || SEA.orders.haul;
    voy = `<div class="crew"><b class="cn">In port</b> <span class="dim">Destination: ${esc(dest.name.replace('Voyage: ', ''))} (tap a voyage below to change)</span>
      <div class="wdep"><span class="lab">Orders</span><span class="styles" role="group" aria-label="Orders">${Object.entries(SEA.orders).map(([k2, o]) => `<button data-seaorder="${k2}" aria-pressed="${S.sea.order === k2}" title="${esc(o.desc)}">${o.name}<small>${{ sail: 'seamanship', scout: 'scouting', fight: 'fighting' }[o.stat]} ${crewBest(o.stat)}</small></button>`).join('')}</span></div>
      <p class="dim" style="margin:0">${esc(OR.desc)}</p>
      <div class="btns"><button class="btn" data-do="setsail" ${ok && !S.sea.dmg[sh] && rationPts() >= rationsPerHaul(dest) ? '' : 'aria-disabled="true"'}>Set sail</button></div>
      <p class="dim">${!sh ? 'Build a ship in the shipyard first.' : !ok ? `That voyage needs a ${shipName(dest.needBuilt)} or better and Seafaring ${dest.lv}.` : `Rations worth ${fmt(rationPts())} (${rationsPerHaul(dest)} per haul) <span class="req" style="display:inline-flex;gap:4px;vertical-align:middle">${rationChips()}</span> · Repair kits: ${fmt(kitCount())}.`}</p>
      <div class="row"><span>Set sail again after docking (keep sailing while idle)</span><button class="tog" role="switch" data-do="sailauto" aria-checked="${!!S.sea.auto}" aria-label="Keep sailing"></button></div></div>`;
  }
  document.getElementById('sea').innerHTML = tabbed('sailing:sec', `
    <div class="bin"><span class="pi">${svg(SKICON.sailing)}</span><div><b>${sh ? `Your ${esc(shipName(sh))}` : 'No ship'}</b> <span class="dim">${sh ? `${shipInfo(sh)} · fleet power ${Math.round(seaPower())}` : 'Build one in the shipyard below.'}</span></div></div>
    ${ownedShipsAll().length > 1 ? `<div class="styles" role="group" aria-label="Choose ship">${ownedShipsAll().map(id => `<button data-ship="${id}" aria-pressed="${id === sh}" ${a || (S.sea.runs[id] && S.sea.runs[id].on && id !== sh) ? 'disabled' : ''}>${esc(findA('sailing', id).name.slice(8))}<small>${shipInfo(id)}</small></button>`).join('')}</div>` : ''}
    <p class="dim">Bigger ships hold more, survive worse storms and carry more crews, but they're slower. The ship chosen here is the one you sail; the others can be sent out from the Fleet tab.</p>
    ${ownedShipsAll().filter(id => S.sea.dmg[id]).map(id => { const [pid, n] = repairCost(id); return `<div class="isle" style="border-color:#a03a2a"><b>${esc(capShip(id))}: holed</b> <span class="dim">It can't sail until the hull is restored (a little ${SKILLS.construction.name} xp).</span><span class="req"><span class="chip ${have(pid) >= n ? '' : 'no'}" data-item="${pid}">${itemSvg(pid)}${fmt(have(pid))}/${n}</span></span><button class="btn mini" data-repair="${id}" ${have(pid) >= n ? '' : 'aria-disabled="true"'}>Repair</button></div>`; }).join('')}
    ${voy}
    <h4 class="grp" style="margin:4px 0 0">Your crews <small class="dim">${S.sea.crews.length}/${crewCap()} hired · your ${shipName(sh)} carries ${shipStat(sh).crew}</small></h4>
    ${S.sea.crews.length ? `<div class="crews">${S.sea.crews.map((c, i) => crewCard(c, null, i)).join('')}</div>` : '<p class="info">No crew. You can sail alone, but you fight and flee poorly.</p>'}
    <h4 class="grp" style="margin:4px 0 0">Tavern <small class="dim">${a ? 'Come back to port to hire.' : `New crews in ${dur(S.sea.offAt - now)}`}</small></h4>
    <div class="crews">${S.sea.offers.map((o, i) => crewCard(o, i)).join('') || '<p class="dim">No one is looking for work right now.</p>'}</div>
    <h4 class="grp" style="margin:4px 0 0">Islands <small class="dim">${S.sea.isl.length}/${SEA.maxIslands} claimed</small></h4>
    ${owned || '<p class="dim">You own no islands. Discover them on voyages.</p>'}
    ${found ? `<h4 class="grp sub" style="margin:4px 0 0;font-size:18px">Discovered</h4>${found}` : ''}
    <h4 class="grp" style="margin:4px 0 0">Fittings <small class="dim">upgrades for each ship you own</small></h4>
    ${ownedShipsAll().length ? ownedShipsAll().map(id => `<div class="crew"><b class="cn">${esc(capShip(id))}</b> <span class="dim">${shipInfo(id)} · battle power ${SEA.hull[id] + SEA.fit.ballista.power(SHIP_IDS.indexOf(id)) * fitOf(id, 'ballista')}</span>
      <div class="wshop">${Object.keys(SEA.fit).map(k2 => { const t = fitOf(id, k2), c = fitCost(id, k2); return `<div class="wrow"><span><b>${SEA.fit[k2].name}</b> <small class="dim">${t}/${SEA.fitMax}</small></span><span class="dim">${t ? fitText(id, k2, t) : 'none'}${c ? ` → ${fitText(id, k2, t + 1)} <span class="req" style="display:inline-flex;gap:4px;flex-wrap:wrap;vertical-align:middle">${costChips(c)}</span>` : ''}</span>${c ? `<button class="btn mini" data-fit="${k2}" data-fs="${id}" ${costOk(c) ? '' : 'aria-disabled="true"'}>Fit</button>` : '<span class="dim">Max</span>'}</div>`; }).join('')}</div></div>`).join('') : '<p class="dim">Build a ship in the shipyard first.</p>'}
    <h4 class="grp" style="margin:4px 0 0">Fleet <small class="dim">${fleetShips().filter(id => S.sea.runs[id] && S.sea.runs[id].on).length}/${fleetShips().length} spare ships out</small></h4>
    <p class="info">Spare ships sail by themselves, in real time, even while you train something else or are away. Each needs a captain (one of your crews) and rations for a full hold. They take safe routes: no storms, battles or xp, and they bring home ${Math.round(SEA.fleetRate * 100)}% of a hold. You can own 2 ships at Seafaring 45 and 3 at 81.</p>
    ${fleetShips().length ? fleetShips().map(id => { const r = runOf(id), ac = findA('sailing', r.dest), c = captainOf(id), why = r.on ? '' : fleetWhy(id), ms = c ? fleetTripMs(id, c, ac) : 0, left = r.on ? Math.max(0, r.at + ms - now) : 0;
      return `<div class="crew"><b class="cn">${esc(capShip(id))}</b> <span class="dim">${shipInfo(id)}</span>
        <span>${r.on ? `<span class="good">At sea</span> · back from ${esc(ac.place)} in ${dur(left)}` : 'In port'} <span class="dim">· ${fmt(r.trips)} trip${r.trips === 1 ? '' : 's'} made${c ? ` · a trip takes ${dur(ms)} and ${fmt(fleetRations(id, c, ac))} rations` : ''}</span></span>
        ${r.last ? `<span class="req">Last trip: ${Object.entries(r.last).map(([id2, q]) => `<span class="chip" data-item="${id2}">${itemSvg(id2)}${fmt(q)}</span>`).join('')}</span>` : ''}
        <div class="btns"><button class="btn mini" data-fleet="dest" data-fs="${id}" ${r.on ? 'aria-disabled="true"' : ''}>Destination: ${esc(ac.place)}</button><button class="btn mini" data-fleet="cap" data-fs="${id}" ${r.on ? 'aria-disabled="true"' : ''}>Captain: ${c ? esc(c.name) : 'none'}</button><button class="btn mini" data-fleet="go" data-fs="${id}" ${r.on || !why ? '' : 'aria-disabled="true"'}>${r.on ? 'Recall' : 'Send out'}</button></div>
        ${why ? `<span class="dim" style="color:#ff9a7a">${esc(why)}</span>` : r.on ? '<span class="dim">Recalling abandons the trip under way.</span>' : ''}</div>`; }).join('') : `<p class="dim">${ownedShipsAll().length ? 'You have one ship, and you sail it yourself. Build another in the shipyard to send it out from here.' : 'Build a ship in the shipyard first.'}</p>`}`);
  document.getElementById('acts').innerHTML = actionsHtml('sailing');
}
/* ---------- xp targets (RS3 style): a target level or xp amount per skill, with a bar and time to go ---------- */
const tgtXp = k => { const T = S.tgt[k]; return !T ? 0 : T.t === 'lv' ? XP[T.v] : T.v; };
const tgtName = k => { const T = S.tgt[k]; return !T ? '' : T.t === 'lv' ? `level ${T.v}` : `${fmt(T.v)} xp`; };
function tgtLine(k) {      // the target bar under a skill's level, or a button to set one
  const T = S.tgt[k], x = S.skills[k];
  if (!T) return `<button class="btn mini tgtb" data-do="tgt" data-k="${k}">Set a target</button>`;
  const goal = tgtXp(k), left = Math.max(0, goal - x), start = T.from != null && T.from < goal ? T.from : 0, pct = Math.min(100, (x - start) / Math.max(1, goal - start) * 100);
  return `<div class="tgtl"><span>Target ${tgtName(k)}: <b>${fmt(Math.ceil(left))}</b> xp to go</span><span class="bar tgtbar"><i style="width:${pct.toFixed(1)}%"></i></span><button class="btn mini" data-do="tgt" data-k="${k}">Change</button></div>`;
}
function setTarget(k, t, v) {
  if (!t) { delete S.tgt[k]; return msg(`${SKILLS[k].name} target cleared.`, 'sys'); }
  const goal = t === 'lv' ? XP[Math.min(MAXLV, v)] : Math.min(XPCAP, v);
  if (!(goal > S.skills[k])) return msg(`Pick a target above what you already have in ${SKILLS[k].name}.`, 'warn');
  S.st.tgts = (S.st.tgts || 0) + 1;
  S.tgt[k] = { t, v: t === 'lv' ? Math.min(MAXLV, v) : Math.min(XPCAP, Math.floor(v)), from: Math.floor(S.skills[k]) };
  msg(`${SKILLS[k].name} target set: ${tgtName(k)} (${fmt(Math.ceil(goal - S.skills[k]))} xp to go).`, 'sys');
}
function targetModal(k0) {
  const d = document.createElement('div'); d.className = 'modal';
  const draw = () => { d.innerHTML = `<div class="panel tkt tgtm" role="dialog" aria-modal="true" aria-label="XP targets"><h2>XP targets</h2><p class="dim" style="margin:0">Set a level or an xp amount for any skill. Its bar fills as you go and you get a message when you reach it.</p>
    <div class="tgtlist">${ORDER.map(k => { const x = S.skills[k], L = lvl(x), T = S.tgt[k];
      return `<div class="tgtrow ${k === k0 ? 'sel' : ''}" id="tr_${k}"><span class="tn">${svg(SKICON[k])}<b>${SKILLS[k].name}</b><small>Level ${L} · ${fmt(Math.floor(x))} xp${L < MAXLV ? ` · ${fmt(Math.ceil(XP[L + 1] - x))} to ${L + 1}` : ''}</small></span>
        <select data-tsel="${k}" aria-label="${SKILLS[k].name} target"><option value="">No target</option>${Array.from({ length: MAXLV - L }, (_, i) => L + 1 + i).map(n => `<option value="lv:${n}" ${T && T.t === 'lv' && T.v === n ? 'selected' : ''}>Level ${n}</option>`).join('')}${[1e6, 5e6, 13034431, 50e6, 100e6, 200e6].filter(v => v > x).map(v => `<option value="xp:${v}" ${T && T.t === 'xp' && T.v === v ? 'selected' : ''}>${fmt(v)} xp${v === 13034431 ? ' (level 99)' : ''}</option>`).join('')}${T && T.t === 'xp' && ![1e6, 5e6, 13034431, 50e6, 100e6, 200e6].includes(T.v) ? `<option value="xp:${T.v}" selected>${fmt(T.v)} xp</option>` : ''}</select>
        <input type="number" inputmode="numeric" min="1" placeholder="or xp" data-txp="${k}" aria-label="${SKILLS[k].name} target in xp"></div>`; }).join('')}</div>
    <div class="btns"><button class="btn" data-tx="1">Done</button></div></div>`; };
  draw(); fx.appendChild(d);
  const row = d.querySelector('#tr_' + k0), L0 = d.querySelector('.tgtlist'); if (row && L0) L0.scrollTop = row.offsetTop - L0.offsetTop - 60;
  d.onclick = e => { e.stopPropagation(); if (e.target === d || e.target.closest('[data-tx]')) { d.remove(); render(); renderSide(true); } };
  d.onchange = e => { const sel = e.target.closest('[data-tsel]'), inp = e.target.closest('[data-txp]');
    if (sel) { const [t, v] = sel.value.split(':'); setTarget(sel.dataset.tsel, t || null, +v); }
    if (inp && +inp.value > 0) setTarget(inp.dataset.txp, 'xp', +inp.value);
    save(); setTimeout(() => { if (!d.isConnected) return; const L0 = d.querySelector('.tgtlist'), sc = L0 ? L0.scrollTop : 0; draw(); const L1 = d.querySelector('.tgtlist'); if (L1) L1.scrollTop = sc; }, 0); };   // redraw after the change (and its blur) is done
}
function skillHead(k) {
  const sk = SKILLS[k], x = S.skills[k], L = lvl(x);
  const nx = L < MAXLV ? XP[L + 1] : XP[MAXLV], pv = XP[L], pct = L >= MAXLV ? 100 : (x - pv) / (nx - pv) * 100, perk = perkText(k);
  return `<span class="ico">${svg(SKICON[k])}</span><div class="txt"><h2>${sk.name}</h2>
    <div class="lv">Level <b>${L}</b><span>${fmt(Math.floor(x))} xp</span></div>
    <div class="xpbar"><i style="width:${pct.toFixed(2)}%"></i></div>
    <small>${L >= MAXLV ? 'Maximum level reached' : fmt(Math.ceil(nx - x)) + ' xp to level ' + (L + 1)} · ${fmt(Math.floor(x))} total xp${perk ? `<span class="perk">${esc(perk)}</span>` : ''}</small><div class="skbtns">${tgtLine(k)}<button class="btn mini ulb" data-do="unlocks" data-k="${k}" title="Everything ${esc(SKILLS[k].name)} unlocks, level by level">Unlocks</button></div></div>`;
}
const uiM = { cat: 'ores', q: '', tab: 'ex', n: 20 }; let uiJ = 'quests', shownM = '', shownJ = '';
const uiCL = { tab: '', page: '' };
const icon = id => ITEMS[id].pet ? monSvg(ITEMS[id].pet) : itemSvg(id);
function viewShell(key, title, sub, svgIcon) {
  stageEl.classList.toggle('on', false);
  if (shownView !== key) {
    stageEl.innerHTML = `<div class="vhead"><span class="ico">${svgIcon}</span><div><h2>${title}</h2><small id="vsub"></small></div></div><div id="vtop"></div><div id="vbody"></div>`;
    shownView = key; shownM = shownJ = '';
    return true;
  }
  return false;
}
function mSpark(id, slot) {
  const N = MARKET.chart, pts = []; for (let k = N - 1; k >= 0; k--) pts.push(mMult(id, slot - k));
  const up = pts[N - 1] >= pts[N - 7], sp = MARKET.hi - MARKET.lo;
  return `<svg class="spark" viewBox="0 0 ${N - 1} 20" preserveAspectRatio="none" aria-hidden="true"><polyline fill="none" stroke="${up ? '#7ad67a' : '#e0705a'}" stroke-width="1.6" vector-effect="non-scaling-stroke" points="${pts.map((m, i) => `${i},${(19 - (m - MARKET.lo) / sp * 18).toFixed(1)}`).join(' ')}"/></svg>`;
}
const mChg = (id, slot) => { const a = mPrice(id, slot), b = mPrice(id, slot - 6); return (a - b) / b * 100; };
const chgHtml = c => `<span class="${c > .5 ? 'good' : c < -.5 ? 'fail' : 'dim'}">${c > .5 ? '▲' : c < -.5 ? '▼' : '•'} ${Math.abs(c).toFixed(1)}%</span>`;
function renderMarket() {
  const fresh = viewShell('market', 'Market', '', itemSvg('coins'));
  const slot = mSlot(), left = MARKET.period - (Date.now() % MARKET.period), nw = mNews(slot), T = Math.round(MARKET.tax * 100);
  document.getElementById('vsub').textContent = `Prices move in ${dur(left)} · you have ${fmt(have('coins'))} gold`;
  if (fresh) {
    document.getElementById('vtop').innerHTML = `<div id="mnews"></div>
      <div class="styles" role="tablist" aria-label="Market">${[['ex', 'Exchange'], ['watch', 'Watchlist'], ['hold', 'Holdings'], ['orders', 'Orders']].map(([k, n]) => `<button role="tab" data-mtab="${k}" aria-pressed="${uiM.tab === k}">${n}<small id="mt_${k}"></small></button>`).join('')}</div>
      <div id="mfilter"><div class="styles" role="group" aria-label="Category">${MARKET_CATS.map(([id, n]) => `<button data-mcat="${id}" aria-pressed="${uiM.cat === id}">${n}</button>`).join('')}</div>
      <input class="search" id="mq" type="search" placeholder="Search the market" aria-label="Search the market" value="${esc(uiM.q)}"></div>`;
    document.getElementById('mq').addEventListener('input', ev => { uiM.q = ev.target.value.trim().toLowerCase(); uiM.n = 20; mver++; render(); });
  }
  const key = [slot, mver, uiM.cat, uiM.q, uiM.tab].join('|'); if (key === shownM) return; shownM = key;
  document.getElementById('mnews').innerHTML = `<p class="info" style="margin:0 0 6px"><b>Market news:</b> ${nw ? `${nw.dir > 0 ? 'a shortage has pushed' : 'a glut has dragged'} <b>${esc(nw.name.toLowerCase())}</b> ${nw.dir > 0 ? 'up' : 'down'} for another ${dur(nw.left)}.` : 'a quiet day on the exchange.'} <span class="dim">Prices move every 10 minutes between 1× and ${MARKET.hi}× an item's value. Buying and selling both pay ${T}% tax. Tap Buy or Sell to open a ticket; nothing happens until you confirm.</span></p>`;
  document.querySelectorAll('[data-mcat]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mcat === uiM.cat));
  document.querySelectorAll('[data-mtab]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mtab === uiM.tab));
  document.getElementById('mfilter').style.display = uiM.tab === 'ex' ? '' : 'none';
  const filled = S.mk.orders.filter(o => o.fp).length;
  document.getElementById('mt_orders').textContent = S.mk.orders.length ? `${S.mk.orders.length}/${MARKET.slots}${filled ? ` · ${filled} filled` : ''}` : 'none open';
  document.getElementById('mt_watch').textContent = `${S.mk.watch.length} starred`;
  document.getElementById('mt_hold').textContent = `${Object.keys(S.mk.pos).length} items`; document.getElementById('mt_ex').textContent = 'buy and sell';
  const row = (id, sub, right) => { const p = mPrice(id, slot);
    return `<div class="mrow"><span class="pi" data-item="${id}">${itemSvg(id)}</span><div class="mn"><b>${esc(ITEMS[id].name)}</b><small class="dim">${sub}</small></div>
      <div class="mpx"><b>${fmt(p)}</b><small>${chgHtml(mChg(id, slot))} <span class="dim">1h</span></small></div>${mSpark(id, slot)}
      <div class="mb"><button class="btn mini mstar" data-mwatch="${id}" aria-pressed="${S.mk.watch.includes(id)}" aria-label="${S.mk.watch.includes(id) ? 'Remove from' : 'Add to'} watchlist">${S.mk.watch.includes(id) ? '★' : '☆'}</button>${right}</div></div>`; };
  const tradeBtns = id => `<button class="btn mini" data-mbuy="${id}">Buy</button><button class="btn mini" data-msell="${id}" ${S.bank[id] ? '' : 'disabled'}>Sell</button>`;
  let html = '';
  if (uiM.tab === 'ex') {
    const allIds = MARKET_IDS.filter(id => uiM.q ? ITEMS[id].name.toLowerCase().includes(uiM.q) : mCat(id) === uiM.cat).sort((a, b) => ITEMS[a].value - ITEMS[b].value), ids = allIds.slice(0, uiM.n || 20);
    html = ids.length ? `<div class="mrows">${ids.map(id => { const m = mMult(id, slot);
      return row(id, `${Math.round(m * 100)}% of value · bank pays ${fmt(ITEMS[id].value)} · you have ${fmt(have(id))}`, tradeBtns(id)); }).join('')}</div>${allIds.length > ids.length ? `<div class="btns" style="justify-content:center;margin-top:8px"><button class="btn" data-do="mmore">Show ${Math.min(20, allIds.length - ids.length)} more <small class="dim">(${ids.length} of ${allIds.length})</small></button></div>` : ''}` : '<p class="dim">Nothing matches.</p>';
  } else if (uiM.tab === 'watch') {
    const ids = S.mk.watch.filter(id => MARKET_SET.has(id));
    html = `<p class="info" style="margin:0 0 6px">Items you have starred, wherever they sit on the exchange. Tap the star on any row to add or remove it.</p>` + (ids.length ? `<div class="mrows">${ids.map(id => row(id, `${Math.round(mMult(id, slot) * 100)}% of value · bank pays ${fmt(ITEMS[id].value)} · you have ${fmt(have(id))}`, tradeBtns(id))).join('')}</div>` : '<p class="dim">Nothing starred yet.</p>');
  } else if (uiM.tab === 'hold') {
    const ids = Object.keys(S.mk.pos); let worth = 0, basis = 0;
    const rows = ids.map(id => { const P = S.mk.pos[id], q = Math.min(P.q, have(id)), avg = P.cost / P.q, p = mPrice(id, slot), net = p * q - mTax(p * q), pl = net - avg * q; worth += net; basis += avg * q;
      return row(id, `${fmt(q)} held · paid ${fmt(Math.round(avg * 10) / 10)} each · <span class="${pl >= 0 ? 'good' : 'fail'}">${pl >= 0 ? 'up' : 'down'} ${fmt(Math.abs(Math.round(pl)))} gold (${basis ? (pl / (avg * q || 1) * 100).toFixed(1) : 0}%) if sold now</span>`, tradeBtns(id)); }).join('');
    html = `<p class="info" style="margin:0 0 6px">What you have bought on the exchange and still hold. Sold so far: <b class="${S.mk.pl >= 0 ? 'good' : 'fail'}">${S.mk.pl >= 0 ? '+' : '−'}${fmt(Math.abs(S.mk.pl))} gold</b> profit after tax. Tax paid in all: ${fmt(S.mk.tax)} gold.${ids.length ? ` Holdings are worth ${fmt(worth)} gold after tax (you paid ${fmt(Math.round(basis))}).` : ''}</p>${ids.length ? `<div class="mrows">${rows}</div>` : '<p class="dim">You hold nothing bought on the exchange. Buy something while it is cheap and sell it when the price climbs.</p>'}`;
  } else {
    html = `<p class="info" style="margin:0 0 6px">Limit orders wait for your price and fill by themselves, even while you are away. Gold or items are set aside when you place one. ${S.mk.orders.length}/${MARKET.slots} slots in use. Place one from any Buy or Sell ticket.</p>` + (S.mk.orders.length ? `<div class="mrows">${S.mk.orders.map((o, i) =>
      row(o.id, `${o.side === 'buy' ? 'Buy' : 'Sell'} ${fmt(o.q)} at ${o.side === 'buy' ? '≤' : '≥'} ${fmt(o.px)} · ${o.fp ? `<span class="good">filled at ${fmt(o.fp)}</span>` : 'waiting'}`, o.fp ? `<button class="btn mini" data-mcollect="${i}">Collect</button>` : `<button class="btn mini" data-mcancel="${i}">Cancel</button>`)).join('')}</div>` : '<p class="dim">No orders open.</p>');
  }
  document.getElementById('vbody').innerHTML = html;
}
// The trade ticket: nothing is bought or sold until Confirm, and the result is shown in the ticket.
function tradeModal(id, side0) {
  if (!MARKET_SET.has(id)) return;
  const st = { side: side0, type: 'now', q: 1, px: mPrice(id), res: null }, it = ITEMS[id], d = document.createElement('div'); d.className = 'modal';
  const maxQ = () => st.side === 'buy' ? Math.max(0, Math.min(mLimLeft(id), Math.floor(have('coins') / ((st.type === 'now' ? mPrice(id) : Math.max(1, st.px)) * (1 + MARKET.tax))), stackCap(id) - (S.bank[id] || 0))) : (S.bank[id] || 0);
  const sum = () => { const px = st.type === 'now' ? mPrice(id) : Math.max(0, Math.floor(st.px) || 0), q = Math.max(0, Math.floor(st.q) || 0), sub = px * q, tax = sub ? mTax(sub) : 0;
    return `<div class="row"><span>${fmt(q)} × ${fmt(px)} gold</span><b>${fmt(sub)}</b></div><div class="row"><span>Tax (${Math.round(MARKET.tax * 100)}%)</span><b>${st.side === 'buy' ? '+' : '−'}${fmt(tax)}</b></div>
      <div class="row"><span>${st.side === 'buy' ? (st.type === 'now' ? 'You pay' : 'Set aside now') : (st.type === 'now' ? 'You receive' : 'You receive when it fills')}</span><b class="${st.side === 'buy' ? '' : 'good'}">${fmt(st.side === 'buy' ? sub + tax : sub - tax)} gold</b></div>
      ${st.type === 'limit' ? `<p class="dim" style="margin:4px 0 0">${st.side === 'buy' ? `Fills when the price drops to ${fmt(px)} or lower (now ${fmt(mPrice(id))}). If it fills cheaper you get the difference back.` : `Fills when the price reaches ${fmt(px)} or higher (now ${fmt(mPrice(id))}). The items are set aside until then.`}</p>` : ''}`; };
  const draw = () => {
    if (st.res) { d.innerHTML = `<div class="panel tkt" role="dialog" aria-modal="true" aria-label="Trade result"><h2>${st.res.ok ? 'Done' : 'Not done'}</h2><p class="${st.res.ok ? 'good' : 'fail'}" style="font-size:17px">${esc(st.res.text)}</p><p class="dim">You have ${fmt(have('coins'))} gold and ${fmt(have(id))} ${esc(it.name.toLowerCase())}.</p><div class="btns"><button class="btn" data-tk="again">Trade again</button><button class="btn" data-tk="close">Close</button></div></div>`; d.querySelector('[data-tk=close]').focus(); return; }
    const P = S.mk.pos[id];
    d.innerHTML = `<div class="panel tkt" role="dialog" aria-modal="true" aria-label="Trade ${esc(it.name)}"><h2><span class="pi">${itemSvg(id)}</span> ${esc(it.name)}</h2>
      <p style="margin:0">Price now <b>${fmt(mPrice(id))}</b> ${chgHtml(mChg(id, mSlot()))} <span class="dim">in the last hour · bank pays ${fmt(it.value)}</span></p>
      <p class="dim" style="margin:0">You have ${fmt(have(id))}${P ? ` (bought ${fmt(P.q)} at ${fmt(Math.round(P.cost / P.q * 10) / 10)} each)` : ''} and ${fmt(have('coins'))} gold. Buy limit left: ${fmt(Math.max(0, mLimLeft(id)))} of ${fmt(mLimit(id))}${mLimReset(id) ? `, resets in ${dur(mLimReset(id))}` : ' every 4 hours'}.</p>
      <div class="styles" role="group" aria-label="Buy or sell"><button data-tk="buy" aria-pressed="${st.side === 'buy'}">Buy</button><button data-tk="sell" aria-pressed="${st.side === 'sell'}">Sell</button></div>
      <div class="styles" role="group" aria-label="Order type"><button data-tk="now" aria-pressed="${st.type === 'now'}">At the price now</button><button data-tk="limit" aria-pressed="${st.type === 'limit'}">Limit order<small>wait for my price</small></button></div>
      <label class="row"><span>How many</span><input id="tkq" type="number" min="1" inputmode="numeric" value="${st.q}"></label>
      <div class="btns">${[1, 10, 100, 1000].map(n => `<button class="btn mini" data-tkq="${n}">${fmt(n)}</button>`).join('')}<button class="btn mini" data-tkq="max">Max</button></div>
      ${st.type === 'limit' ? `<label class="row"><span>My price each</span><input id="tkp" type="number" min="1" inputmode="numeric" value="${st.px}"></label>` : ''}
      <div id="tksum">${sum()}</div>
      <div class="btns"><button class="btn" data-tk="go">${st.type === 'limit' ? 'Place order' : st.side === 'buy' ? 'Confirm: buy' : 'Confirm: sell'}</button><button class="btn" data-tk="close">Cancel</button></div></div>`;
    const qi = d.querySelector('#tkq'), pi = d.querySelector('#tkp');
    qi.oninput = () => { st.q = +qi.value; d.querySelector('#tksum').innerHTML = sum(); };
    if (pi) pi.oninput = () => { st.px = +pi.value; d.querySelector('#tksum').innerHTML = sum(); };
  };
  d.onclick = e => { e.stopPropagation(); const b = e.target.closest('[data-tk],[data-tkq]'); if (e.target === d) { d.remove(); return; } if (!b) return;
    if (b.dataset.tkq) { st.q = b.dataset.tkq === 'max' ? Math.max(1, maxQ()) : +b.dataset.tkq; draw(); return; }
    const k = b.dataset.tk;
    if (k === 'close') { d.remove(); return; }
    if (k === 'again') { st.res = null; st.px = mPrice(id); draw(); return; }
    if (k === 'buy' || k === 'sell') { st.side = k; draw(); return; }
    if (k === 'now' || k === 'limit') { st.type = k; draw(); return; }
    if (k === 'go') { st.res = st.type === 'limit' ? mOrder(st.side, id, st.q, st.px) : st.side === 'buy' ? mBuy(id, st.q) : mSell(id, st.q); save(); render(); draw(); } };
  fx.appendChild(d); draw();
}
let shownS = '';
function renderSlayer() {
  if (shownView !== 'slayer') {
    stageEl.innerHTML = `<div class="hero">${heroArt(SCENES.arena(null))}<div class="skh" id="skh"></div></div><div id="slay" class="fight"></div>`;
    shownView = 'slayer'; shownS = '';
  }
  stageEl.classList.toggle('on', !!S.bty);
  document.getElementById('skh').innerHTML = skillHead('slayer');
  const key = [jver, S.slay.tokens, S.bty && S.bty.left, S.slay.streak, Lv('slayer'), combatLv(), Object.keys(S.slay.perks).length, S.slay.blocks.length, Object.keys(S.qdone).length, S.slay.hard, S.slay.auto, S.slay.prefs.join(), S.slay.sup, bonfireLit()].join('|');
  if (key === shownS) return; shownS = key;
  const t = S.bty, tb = tkBoss(t), tm = t && (tb || MON[t.m]);
  const task = (t ? `<div class="crew"><b class="cn">${tb ? 'Boss contract' : 'Task'}: ${esc(tm.name)}</b> <span class="dim">from ${esc(MASTER[t.master].name)} · ${t.left} of ${t.n} left${t.hard ? ' · <span class="fail">hard contract</span>' : ''}${tb ? ` · in the ${esc(SKILLS.dungeoneering.actions[t.boss].name.toLowerCase())} (${SKILLS.dungeoneering.name}); pays ${SLAY.boss.pay}× tokens` : ` · mastery: ${SLAY.mastery.names[masteryRank(t.m)]}`}</span>
      <span class="bar"><i style="width:${(1 - t.left / t.n) * 100}%"></i></span>
      <div class="btns">${tb ? `<button class="btn" data-sdelve="${t.boss}">Delve now</button>${bonfireLit() ? '' : `<span class="dim">Needs a lit bonfire (${SKILLS.firemaking.name}).</span>`}` : `<button class="btn" data-sfight="${tm.id}">Fight now</button>`}</div></div>`
    : '<p class="info">No task. Pick a master below.</p>')
    + `<div class="crew"><div class="row"><span>Hard contracts <small class="dim">new creature tasks are ${Math.round((SLAY.hard.hp - 1) * 100)}% tougher and hit ${Math.round((SLAY.hard.hit - 1) * 100)}% harder, for ${Math.round((SLAY.hard.pay - 1) * 100)}% more tokens and Slayer xp</small></span><button class="tog" role="switch" data-do="slayhard" aria-checked="${!!S.slay.hard}" aria-label="Hard contracts"></button></div>
      <div class="row"><span>Standing orders <small class="dim">${slayPerk('orders') ? 'when a task ends, take the next from the same master and go straight to it' : 'buy this in the token shop to take your next task automatically'}</small></span><button class="tog" role="switch" data-do="slayauto" aria-checked="${!!(slayPerk('orders') && S.slay.auto)}" ${slayPerk('orders') ? '' : 'aria-disabled="true"'} aria-label="Standing orders"></button></div>
      <span class="dim">Preferred (assigned twice as often): ${S.slay.prefs.length ? S.slay.prefs.map(id => `<button class="chip" data-unprefer="${id}" title="Tap to remove">${esc(MON[id].name)} ×</button>`).join(' ') : 'none yet. Buy "Prefer this creature" while on a task you like.'}</span>
      <span class="dim">Superiors slain: ${fmt(S.slay.sup)}${slayPerk('superior') ? '' : ' (unlock them in the token shop)'}.</span></div>`;
  const masters = SLAYER_MASTERS.map(M => { const lock = masterLock(M);
    return `<div class="crew"><b class="cn">${esc(M.name)}</b> <span class="dim">at ${esc(M.where)} · tasks of ${M.size[0]}–${M.size[1]} · ${M.tokens} tokens each</span>
      <span class="dim">${lock ? `<span class="fail">Needs ${esc(lock)}</span>` : `Assigns: ${M.pool.filter(id => assignable(M, id)).map(id => esc(MON[id].name)).join(', ')}`}</span>
      ${lock ? '' : `<span class="dim">Boss contracts: ${(() => { const BR = SLAY.boss.ruins[M.id], ok = BOSSES.filter((b2, i) => i >= BR[0] && i <= BR[1] && (S.delve[i] || 0) > 0 && lvl(S.skills.dungeoneering) >= SKILLS.dungeoneering.actions[i].lv); return ok.length ? ok.map(b2 => esc(b2.name)).join(', ') : `none yet (clear the ${esc(SKILLS.dungeoneering.actions[BR[0]].name.toLowerCase())} or a later ruin first)`; })()}</span>`}
      ${lock ? '' : `<button class="btn" data-task="${M.id}" ${t ? 'aria-disabled="true"' : ''}>Get a task</button>`}</div>`; }).join('');
  const shop = SLAYER_SHOP.map(x => { const own = (x.kind === 'perk' || x.kind === 'unlock') && slayPerk(x.id);
    return `<button class="pr ${own ? 'on' : ''}" data-sbuy="${x.id}" ${own ? 'disabled' : ''}><b>${esc(x.name)}</b><small>${own ? 'Owned' : `${x.cost} tokens`} · ${esc(x.desc)}</small></button>`; }).join('');
  const bookIds = [...new Set(SLAYER_MASTERS.flatMap(M => M.pool))];
  const book = bookIds.map(id => { const m = MON[id], items = [...new Set([...m.drops.map(d => d[0]), ...m.always.map(a => a[0])])], got = S.slay.drops[id] || {}, done = items.every(i => got[i]);
    const mk = S.slay.mk[id] || 0, rk = masteryRank(id), nxt = SLAY.mastery.at[rk];
    return `<div class="crew ${done ? 'quest done' : ''}"><b class="cn">${esc(m.name)}</b> <span class="dim">${fmt(S.kills[id] || 0)} slain · drops ${items.filter(i => got[i]).length}/${items.length}${done ? ' · <span class="good">complete</span>' : ''}${m.bounty ? ` · slayer ${m.bounty}` : ''}</span>
      <span class="dim">Mastery: <b style="font-weight:400;color:${rk ? 'var(--gold)' : 'inherit'}">${SLAY.mastery.names[rk]}</b>${rk ? ` (+${Math.round(rk * SLAY.mastery.per * 100)}%${nxt ? '' : `, +${Math.round(SLAY.mastery.unique * 100)}% rare drops`})` : ''} · ${fmt(mk)}${nxt ? `/${fmt(nxt)}` : ''} on task</span>
      <div class="grid clog">${items.map(i => `<span class="slot ${got[i] ? '' : 'missing'}" data-item="${i}">${itemSvg(i)}${got[i] ? `<span class="q">${shortN(got[i])}</span>` : ''}</span>`).join('')}</div></div>`; }).join('');
  document.getElementById('slay').innerHTML = tabbed('slayer:sec', `
    <div class="bin"><span class="pi">${svg(SKICON.slayer)}</span><div><b>${fmt(S.slay.tokens)} slayer tokens</b> <span class="dim">Task streak ${S.slay.streak} · ${fmt(S.slay.tasks)} tasks done · every 10th task pays ×${SLAYER_STREAK.every10}, every 50th ×${SLAYER_STREAK.every50}</span></div></div>
    ${task}
    <h4 class="grp" style="margin:4px 0 0">Slayer masters</h4><div class="crews">${masters}</div>
    <h4 class="grp" style="margin:4px 0 0">Token shop</h4><div class="prayers">${shop}</div>
    <p class="dim">Blocked: ${S.slay.blocks.map(id => esc(MON[id].name)).join(', ') || 'none'}.</p>
    <h4 class="grp" style="margin:4px 0 0">Slayer book <small class="dim">collect every drop from a creature to complete its page; kills on task build mastery (+${Math.round(SLAY.mastery.per * 100)}% accuracy and damage a rank)</small></h4><div class="crews">${book}</div>`);
}

function chalHtml(rid) {
  return `<div class="crews">${CHALLENGES[rid].map((T, t) => { const done = S.chal[rid + ':' + t], open = t === 0 || S.chal[rid + ':' + (t - 1)];
    return `<div class="crew ${done ? 'quest done' : ''}"><b class="cn">${CHAL_TIERS[t]}</b> <span class="dim">${done ? '<span class="good">Complete</span>' : open ? `${T.tasks.filter(x => { try { return x.test(); } catch (e) { return false; } }).length}/${T.tasks.length} tasks` : `Finish ${CHAL_TIERS[t - 1]} first`}</span>
      <div class="chl">${T.tasks.map(x => { let ok = false, pr = [0, 1]; try { ok = x.test(); pr = x.prog(); } catch (e) {} return `<div class="${ok ? 'good' : 'dim'}">${ok ? '✓' : '○'} ${esc(x.text)}${!ok && pr[1] > 1 ? ` <i>(${fmt(pr[0])}/${fmt(pr[1])})</i>` : ''}</div>`; }).join('')}</div>
      <div class="dim">Reward: ${T.reward.gold ? fmt(T.reward.gold) + ' gold, ' : ''}${Object.entries(T.reward.items || {}).map(([i, q]) => `${q} × ${esc(ITEMS[i].name.toLowerCase())}, `).join('')}${esc(T.reward.text)} (permanent)</div></div>`; }).join('')}</div>`;
}
let shownMap = '', uiMapSel = null;
const MAP_EDGES = [['farms', 'greywood'], ['farms', 'saltmarsh'], ['greywood', 'saltmarsh'], ['greywood', 'ironpeak'], ['saltmarsh', 'ironpeak'], ['greywood', 'trollmarch'],
  ['ironpeak', 'trollmarch'], ['ironpeak', 'ashen'], ['trollmarch', 'ashen'], ['trollmarch', 'frostmere'], ['ashen', 'frostmere'], ['ashen', 'starfall'], ['frostmere', 'starfall']];
function renderMap() {
  const fresh = viewShell('map', 'World map', '', svg(SKICON.archaeology));
  const T = S.trav, sel = MAPR[uiMapSel] ? uiMapSel : (T ? T.to : S.loc);
  document.getElementById('vsub').textContent = T ? `Travelling to ${MAPR[T.to].name}: ${dur(T.left * TICK)} left` : `You are in ${MAPR[S.loc].name}`;
  // where the player marker sits: at home, or part-way along the road
  const A = MAPR[T ? T.from : S.loc], B = MAPR[T ? T.to : S.loc], f = T ? 1 - T.left / T.total : 0, px = A.x + (B.x - A.x) * f, py = A.y + (B.y - A.y) * f;
  const key = [jver, sel, T ? T.to + Math.round(f * 40) : S.loc, lvl(S.skills.agility), Lv('magic'), S.opt.autoTele, (S.equip.weapon || {}).id, RUNES.map(r => have(r[0] + '_rune')).join()].join('|');
  if (!fresh && key === shownMap) return; shownMap = key;
  const lvRange = r => `${TIERS[r.tiers[0]]}${r.tiers.length > 1 ? '–' + TIERS[r.tiers[r.tiers.length - 1]] : ''}`;
  document.getElementById('vtop').innerHTML = `<div class="wmap"><svg viewBox="0 0 100 80" role="img" aria-label="World map">
    <defs><radialGradient id="sea" cx=".5" cy=".5" r=".75"><stop offset="0" stop-color="#2b4a5a"/><stop offset="1" stop-color="#16262e"/></radialGradient></defs>
    <rect width="100" height="80" fill="url(#sea)"/>
    <path d="M4 70 C2 52 8 34 14 24 C20 12 38 6 56 8 C70 4 88 2 97 6 C99 26 98 50 96 70 C90 78 60 78 40 77 C24 78 8 78 4 70Z" fill="#6a5a3a" stroke="#2a2018" stroke-width=".6"/>
    <path d="M8 66 C8 50 14 36 22 28 C32 18 48 12 62 13 C74 12 86 10 93 12 C95 30 94 50 92 66 C82 73 58 73 40 72 C26 73 12 73 8 66Z" fill="#8a7a4e" opacity=".55"/>
    ${MAP_EDGES.map(([a, b]) => `<line x1="${MAPR[a].x}" y1="${MAPR[a].y}" x2="${MAPR[b].x}" y2="${MAPR[b].y}" stroke="#3a2c1c" stroke-width=".7" stroke-dasharray="1.6 1.2"/>`).join('')}
    ${T ? `<line x1="${A.x}" y1="${A.y}" x2="${B.x}" y2="${B.y}" stroke="#ffd23f" stroke-width=".9" stroke-dasharray="1.6 1.2"/>` : ''}
    ${MAP_REGIONS.map(r => `<g class="wreg ${r.id === sel ? 'sel' : ''} ${here(r.id) ? 'here' : ''}" data-region="${r.id}" tabindex="0" role="button" aria-label="${esc(r.name)}, level ${lvRange(r)}">
      <circle cx="${r.x}" cy="${r.y}" r="6.5" fill="${r.color}" fill-opacity=".28" stroke="${r.color}" stroke-width="${r.id === sel ? 1 : .5}"/>
      <circle cx="${r.x}" cy="${r.y}" r="2.2" fill="${r.color}" stroke="#000" stroke-width=".4"/>
      <text x="${r.x}" y="${r.y + (r.y > 70 ? -9.6 : 11)}" text-anchor="middle">${esc(r.name)}</text>
      <text class="lv" x="${r.x}" y="${r.y + (r.y > 70 ? -6.3 : 14.2)}" text-anchor="middle">Lv ${lvRange(r)}${S.seen[r.id] ? '' : ' · unvisited'}</text></g>`).join('')}
    <g transform="translate(${px} ${py})"><circle r="1.8" fill="#fff" stroke="#000" stroke-width=".5"/><path d="M0 -1.2 L0 -6 L4 -4.6 L0 -3.4" fill="#e03a2a" stroke="#000" stroke-width=".3"/></g>
  </svg></div>`;
  const r = MAPR[sel], mons = MONSTERS.filter(m => m.region === r.id && !m.bounty), slay = MONSTERS.filter(m => m.region === r.id && m.bounty), dung = SKILLS.dungeoneering.actions.filter(a => a.region === r.id), qs = QUESTS.filter(q => QUEST_REGION[q.id] === r.id);
  const go = here(r.id) ? '<span class="good">You are here</span>' : T && T.to === r.id ? `<span class="dim">On the way: ${dur(T.left * TICK)} left</span>` : `<button class="btn" data-travel="${r.id}">Travel here (${dur(travelTicks(T ? T.to : S.loc, r.id) * TICK)})</button>`;
  const tc = teleCost(r.id), tw = teleWhy(r.id), tele = here(r.id) ? '' : `<button class="btn" data-tele="${r.id}" ${tw ? `aria-disabled="true" title="${esc(tw)}"` : ''}>Teleport <small>${Lv('magic') < teleLv(r.id) ? `${SKILLS.magic.name} ${teleLv(r.id)}` : Object.entries(tc).map(([x, q]) => runeFree(x) ? `${ITEMS[x].name.split(' ')[0].toLowerCase()} free` : `${q} ${ITEMS[x].name.split(' ')[0].toLowerCase()}`).join(' + ')}</small></button>`;
  document.getElementById('vbody').innerHTML = `<div class="wdet" style="border-color:${r.color}"><h3 class="sh">${esc(r.name)} <small class="dim">Level ${lvRange(r)}</small></h3><p class="info">${esc(r.desc)}</p>
    <div class="btns">${go}${tele}</div>
    <div class="row tele"><span class="dim">Auto-teleport: teleport instead of walking whenever you have the runes (also for fights, tasks and jobs elsewhere)</span><button class="tog mini" role="switch" data-do="autotele" aria-checked="${!!S.opt.autoTele}" aria-label="Auto-teleport"></button></div>
    <h4 class="sth">Monsters</h4><div class="req">${mons.map(m => `<button class="chip" data-mon="${m.id}" title="${esc(m.name)}, level ${m.lv}">${monSvg(m)}${esc(m.name)}</button>`).join('')}</div>
    ${slay.length ? `<h4 class="sth">Slayer creatures</h4><div class="req">${slay.map(m => `<span class="chip" title="Slayer task only">${monSvg(m)}${esc(m.name)}</span>`).join('')}</div>` : ''}
    <h4 class="sth">Dungeons</h4><div class="req">${dung.map(a => `<button class="chip" data-act="${a.id}" data-skill-act="dungeoneering">${esc(a.name)} <i class="dim">${SKILLS.dungeoneering.name} ${a.lv}</i></button>`).join('') || '<span class="dim">None</span>'}</div>
    <h4 class="sth">Quests</h4><div class="req">${qs.map(q => `<span class="chip">${esc(q.name)} <i class="dim">${esc(qStatus(q))}</i></span>`).join('') || '<span class="dim">None start here</span>'}</div>
    <h4 class="sth">Skilling here <small class="dim">train faster and earn more xp while you're in ${esc(r.name)}</small></h4><div class="req">${Object.entries(r.skills).map(([k, v]) => `<button class="chip" data-skill="${k}">${svg(SKICON[k])}${esc(SKILLS[k].name)} +${Math.round(v * 100)}%</button>`).join('')}</div>
    <h4 class="sth">Challenges</h4>${chalHtml(r.id)}
    <h4 class="sth">Regional loot <small class="dim">every kill here can also drop</small></h4><div class="req">${r.loot.map(([id, ch]) => `<span class="chip" data-item="${id}" title="${(ch * 100).toFixed(1)}%">${itemSvg(id)}${esc(ITEMS[id].name)}</span>`).join('')}</div>
    <p class="dim">Travel is faster with a higher ${SKILLS.agility.name} level and more stamina. Starting a fight, dungeon or quest somewhere else takes you there first.</p></div>`;
}

let shownP = '';
function renderPrestige() {
  const fresh = viewShell('prestige', 'The Rekindling', '', '<svg viewBox="0 0 32 32"><path d="M16 2c3 5 9 8 9 15a9 9 0 0 1-18 0c0-4 2-6 4-8 0 3 1 5 3 6-1-5 0-9 2-13z" fill="#ffb84a" stroke="#000" stroke-width="1.5"/><path d="M16 14c2 3 4 4 4 7a4 4 0 0 1-8 0c0-2 2-4 4-7z" fill="#fff1b0"/></svg>');
  const tl = total(), ok = prestOk(), gain = prestGain(tl), base = prestBase(), sh = shardsHeld(), known = rekindleKnown();
  const ex = [1250, 1500, 2000, 2500, 2970].map(t => `${fmt(t)}: ${PRESTIGE.renownAt(t)}`).join(' · ');
  document.getElementById('vsub').textContent = `${fmt(S.renown)} Runemarks · ${S.prestN ? `${keeperRank()} · rekindled ${S.prestN} time${S.prestN === 1 ? '' : 's'}` : 'not yet rekindled'}${S.prestBest ? ` · best total ${fmt(S.prestBest)}` : ''}`;
  const key = [jver, S.renown, tl, sh, known].join('|'); if (!fresh && key === shownP) return; shownP = key;
  const status = !known ? 'You have not learned the Rite of Rekindling. The Hooded Stranger teaches it in chapter 13 of the main story, Ash on the Wind.'
    : ok ? `Rekindle now for <b class="good">${fmt(gain)} Runemarks</b>${sh ? ` (including +${Math.round(PRESTIGE.perShard * sh * 100)}% for ${sh} shard${sh === 1 ? '' : 's'} recovered)` : ''}.`
    : tl <= base ? (S.prestBest ? `Your best Rekindling was at total level ${fmt(base)}. Get past it to earn more Runemarks (${fmt(base - tl + 1)} levels to go).` : `The rite needs a total level above ${fmt(PRESTIGE.total)} (${fmt(base - tl + 1)} to go).`)
    : 'A few more levels: the next Runemark comes at a slightly higher total.';
  document.getElementById('vtop').innerHTML = `<p class="info">Every age, the Hollow pushes through and a Runekeeper must rekindle the stone: pour everything they have learned into the shards, let it flare, and let the shards scatter again. It drives the Hollow back for another age, and the world starts over: skills, bank, gear, quests, house, workers and the rest. You keep your Runemarks, your Keepers' Vault bonuses, achievements, collection log, pets and options, plus a quarter of the threads in your thread pouch. A backup is saved first.</p>
    <p class="info">Runemarks come from total level past ${fmt(PRESTIGE.total)} and grow faster the higher you go (lifetime marks by total level: ${ex}). Each Rekindling pays what your total is worth minus what your best one already paid, and every shard recovered this age adds ${Math.round(PRESTIGE.perShard * 100)}% (shards now: ${sh}/12). Each Rekindling also raises your keeper rank, which you can show as a title.</p>
    <div class="crew"><b class="cn">Total level ${fmt(tl)}</b> <span class="dim">${status}</span>
    <div class="btns"><button class="btn" data-prestige="1" ${ok ? '' : 'aria-disabled="true"'}>Rekindle the stone</button></div></div>`;
  const nb = shopBought(), shop = RENOWN_SHOP.map(x => { const h = S.rshop[x.id] || 0, maxed = h >= x.max, cost = renownCost(x, h, nb);
    return `<button class="pr ${h ? 'on' : ''}" data-rbuy="${x.id}" ${maxed || S.renown < cost ? 'aria-disabled="true"' : ''}><b>${esc(x.name)} ${h}/${x.max}</b><small>${h ? `Now: ${esc(x.desc(h))}. ` : ''}${maxed ? 'Maxed' : `Next: ${esc(x.desc(h + 1))} · ${cost} Runemarks`}</small></button>`; }).join('');
  document.getElementById('vbody').innerHTML = `<h4 class="grp" style="margin:4px 0 0">The Keepers' Vault <small class="dim">bonuses that last through every Rekindling · every rank you buy makes the next one cost 1 more</small></h4><div class="prayers">${shop}</div>`;
}

/* ---- Keeper's Ledger (Steam DLC): session xp/gold tracker and history graphs. History is recorded for everyone, so
   it is already there on the day the DLC is bought. ---- */
const SESSION = { t: Date.now(), xp: { ...S.skills }, coins: have('coins') };   // set before offline catch-up, so away gains aren't counted
let ledgerOwnedC = null;
function ledgerOwned() {
  if (ledgerOwnedC == null) { try { ledgerOwnedC = !!(DESK && DESK.dlc && DESK.dlc('tracker')) || (navigator.webdriver && localStorage.getItem('rs-dlc') === 'tracker'); } catch (e) { ledgerOwnedC = false; } }
  return ledgerOwnedC; }
const totXp = () => SKILL_ORDER.reduce((n, k) => n + (S.skills[k] || 0), 0);
function ledgerTick() {
  const now = Date.now(), L = S.led, h = L.h[L.h.length - 1], day = Math.floor(now / 864e5), d = L.d[L.d.length - 1];
  if (!h || now - h[0] >= 3600e3) { L.h.push([now, Math.round(totXp()), have('coins'), total()]); if (L.h.length > 720) L.h.shift(); }
  if (!d || d[0] !== day) { L.d.push([day, Object.fromEntries(SKILL_ORDER.map(k => [k, Math.round(S.skills[k] || 0)]))]); if (L.d.length > 120) L.d.shift(); }
}
let uiLed = { range: 24, sk: 'woodcutting' };
function lineChart(pts, w = 640, h = 180, col = '#ffd24a', fmtY = fmt) {
  if (pts.length < 2) return '<p class="more">Not enough history yet: the ledger records once an hour.</p>';
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys) || 1, pad = 34;
  const X = x => pad + (x - x0) / Math.max(1, x1 - x0) * (w - pad - 6), Y = y => h - 18 - (y - y0) / Math.max(1, y1 - y0) * (h - 30);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" style="width:100%;max-width:${w}px;height:auto" role="img" aria-label="chart"><line x1="${pad}" y1="${h - 18}" x2="${w - 6}" y2="${h - 18}" stroke="#6b5a3a"/><line x1="${pad}" y1="8" x2="${pad}" y2="${h - 18}" stroke="#6b5a3a"/>
    <text x="${pad - 4}" y="${Y(y1) + 4}" fill="#c8b890" font-size="11" text-anchor="end">${shortN(Math.round(y1))}</text><text x="${pad - 4}" y="${Y(y0)}" fill="#c8b890" font-size="11" text-anchor="end">${shortN(Math.round(y0))}</text>
    <path d="${path}" fill="none" stroke="${col}" stroke-width="2.2"/></svg>`;
}
function renderLedger() {
  const fresh = viewShell('ledger', "Keeper's Ledger", '', svg(SHAPE.sign('#c8a060')));
  document.getElementById('vsub').textContent = ledgerOwned() ? 'Your xp and gold, this session and over time' : 'Downloadable content';
  if (!fresh && S.view === 'ledger' && Date.now() - (renderLedger.t || 0) < 2000 && !dirty) return; renderLedger.t = Date.now();
  document.getElementById('vtop').innerHTML = '';
  if (!ledgerOwned()) {
    document.getElementById('vbody').innerHTML = `<p class="info">The Keeper's Ledger is an optional add-on${DESK ? ' on Steam' : ' for the Steam version'}. It adds:</p><ul class="cl"><li>A session tracker: xp gained and xp per hour in every skill, gold per hour, and time to your next level.</li><li>History graphs of your total xp, total level and gold, by day, week and month.</li><li>Daily xp for any skill, for the last four months.</li></ul><p class="dim">Your history is already being recorded, so it is all there the day you add the Ledger.</p>`; return; }
  ledgerTick();
  const hrs = Math.max(1 / 60, (Date.now() - SESSION.t) / 3600e3), gained = SKILL_ORDER.map(k => [k, (S.skills[k] || 0) - (SESSION.xp[k] || 0)]).filter(([, g]) => g > 0.5).sort((a, b) => b[1] - a[1]);
  const goldH = (have('coins') - SESSION.coins) / hrs, now = Date.now(), H = S.led.h.filter(p => now - p[0] <= uiLed.range * 3600e3);
  const rows = gained.map(([k, g]) => { const L = lvl(S.skills[k]), rate = g / hrs, left = L >= MAXLV ? 0 : XP[L + 1] - S.skills[k];
    return `<tr><td>${svg(SKICON[k])} ${esc(SKILLS[k].name)}</td><td>${fmt(Math.round(g))}</td><td>${fmt(Math.round(rate))}</td><td>${L >= MAXLV ? '—' : rate > 0 ? dur(left / rate * 3600e3) : '—'}</td></tr>`; }).join('');
  const D = S.led.d, sk = uiLed.sk, daily = D.map((d, i) => [d[0] * 864e5, ((D[i + 1] ? D[i + 1][1][sk] : S.skills[sk]) || 0) - (d[1][sk] || 0)]);
  document.getElementById('vbody').innerHTML = `
    <h4 class="grp">This session <small class="dim">${dur(Date.now() - SESSION.t)} · ${fmt(Math.round(goldH))} gold an hour</small></h4>
    ${rows ? `<table class="ledger"><thead><tr><th>Skill</th><th>xp gained</th><th>xp an hour</th><th>Next level in</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="more">Train something and it shows up here.</p>'}
    <div class="row" style="margin-top:10px"><h4 class="grp" style="margin:0">History</h4><span class="btns" style="margin:0">${[[24, 'Day'], [168, 'Week'], [720, 'Month']].map(([r, n]) => `<button class="btn mini" data-ledr="${r}" aria-pressed="${uiLed.range === r}">${n}</button>`).join('')}</span></div>
    <h4 class="sth">Total xp</h4>${lineChart(H.map(p => [p[0], p[1]]))}
    <h4 class="sth">Total level</h4>${lineChart(H.map(p => [p[0], p[3]]), 640, 140, '#7ac83a')}
    <h4 class="sth">Gold</h4>${lineChart(H.map(p => [p[0], p[2]]), 640, 140, '#e8b923')}
    <div class="row"><h4 class="sth" style="margin:0">Daily xp</h4><select data-ledsk aria-label="Skill">${SKILL_ORDER.map(k => `<option value="${k}" ${k === sk ? 'selected' : ''}>${esc(SKILLS[k].name)}</option>`).join('')}</select></div>
    ${lineChart(daily, 640, 140, '#5a9ad8')}`;
}
let shownW = '';
function renderWorkers() {
  const fresh = viewShell('workers', 'Workers', '', svg(SKICON.construction));
  const all = ORDER.filter(wSkill), hired = all.filter(s => S.wk[s]);
  document.getElementById('vsub').textContent = `${hired.length}/${all.length} hired · ${wOn()}/${wCap()} working`;
  const key = [jver, hired.map(s => [s, S.wk[s].a, S.wk[s].on, Object.keys(S.wk[s].en).length].join()).join(';'), wCap(), have('coins') >= WORKER.hire, Math.floor(Date.now() / 2000)].join('|');
  if (!fresh && key === shownW) return; shownW = key;
  document.getElementById('vtop').innerHTML = `<p class="info">Every skill here has its own worker. Hire them for ${fmt(WORKER.hire)} gold, then open their skill's <b>Worker</b> tab to switch jobs on, give them tools and buy upgrades. Workers are slower than you, earn no xp, never find rare drops and take no wages.</p>
    <p class="${wCap() ? 'dim' : 'info'}" style="${wCap() ? '' : 'color:#ff9a7a'}">${wCap() ? `Your Bunkhouse has room for ${wCap()} working at once (up to ${wCapMax()} when fully furnished).` : 'Workers need somewhere to live: build the Bunkhouse in Building (level 1) before any of them can work.'} <button class="btn mini" data-wk="openb" data-ws="construction">Bunkhouse</button></p>`;
  document.getElementById('vbody').innerHTML = `<div class="crews">${all.map(s => {
    const w = S.wk[s];
    if (!w) return `<div class="crew off"><b class="cn">${esc(wName(s))}</b> <span class="dim">${SKILLS[s].name} · not hired</span><div class="btns"><button class="btn mini" data-wk="hire" data-ws="${s}" ${have('coins') >= WORKER.hire ? '' : 'aria-disabled="true"'}>Hire · ${fmt(WORKER.hire)} gold</button><button class="btn mini" data-wk="open" data-ws="${s}">Open</button></div></div>`;
    return `<div class="crew"><b class="cn">${esc(wName(s))}</b> <span class="dim">${SKILLS[s].name} · ${wStatus(s, w)} · made ${fmt(w.made)}</span>
      <div class="btns"><button class="btn mini" data-wk="go" data-ws="${s}">${w.on ? 'Pause' : 'Start work'}</button><button class="btn mini" data-wk="open" data-ws="${s}">Open</button></div></div>`;
  }).join('')}</div>`;
}
// Collection log (see CLOG_TABS in content.js): category tabs, a page list, and the open page with counts and drop rates
const clogGot = p => p.items.filter(([id]) => S.clog[id]).length;
const clogAll = () => { let g = 0, n = 0; for (const t of CLOG_TABS) for (const p of t.pages) { g += clogGot(p); n += p.items.length; } return [g, n]; };
const clogRank = () => { const [g, n] = clogAll(); let r = 0; CLOG_RANKS.forEach((x, i) => { if (g >= Math.ceil(x[0] * n)) r = i + 1; }); return r; };
const clogTitles = () => [...KEEPER_RANKS.slice(1, Math.min(S.prestN, KEEPER_RANKS.length - 1) + 1).map(r => 'the ' + r), ...CLOG_RANKS.slice(0, clogRank()).map(x => 'the ' + x[1]), ...CLOG_TABS.filter(t => t.pages.every(p => clogGot(p) === p.items.length)).map(t => CLOG_TITLE[t.id] || 'the ' + t.name)];
const xpMile = k => XP_MILES.filter(([m]) => S.skills[k] >= m).length;
let lastClogRank = -1;
function clogSrc(p) {      // what you have done toward this page: kills, clears, catches...
  const x = p.src, sum = ids => ids.reduce((n, id) => n + (S.kills[id] || 0), 0);
  if (x.kills) return `${fmt(sum(x.kills))} kill${sum(x.kills) === 1 ? '' : 's'}`;
  if (x.delve != null) return `${fmt(S.delve[x.delve] || 0)} clear${S.delve[x.delve] === 1 ? '' : 's'}`;
  if (x.legends) return `${Object.keys(S.sea.legends || {}).length}/${SEA_LEGENDS.length} legends beaten`;
  if (x.trophy) return `${fmt(Object.values(S.trophy).reduce((n, v) => n + v, 0))} trophies caught`;
  if (x.region != null) return `${AREAS.filter(a => a.region === x.region && S.coll[a.id]).length}/4 given to the collectors`;
  if (x.skill) return `${SKILLS[x.skill].name} level ${lvl(S.skills[x.skill])}`;
  return '';
}
function clogHtml() {
  const fav = CLOG_PAGE[S.opt.clogFav];
  if (!CLOG_PAGE[uiCL.page]) { const P = fav || CLOG_TABS[0].pages[0]; uiCL.page = P.id; uiCL.tab = P.tab; }
  const T = CLOG_TABS.find(t => t.id === uiCL.tab) || CLOG_TABS[0], P = CLOG_PAGE[uiCL.page].tab === T.id ? CLOG_PAGE[uiCL.page] : T.pages[0];
  const tGot = t => t.pages.reduce((n, p) => n + clogGot(p), 0), tAll = t => t.pages.reduce((n, p) => n + p.items.length, 0), done = p => clogGot(p) === p.items.length;
  const got = clogGot(P), isFav = S.opt.clogFav === P.id;
  const [ag, an] = clogAll(), rk = clogRank(), nx = CLOG_RANKS[rk];
  const rankLine = `<div class="clrank"><span><b>${rk ? esc(CLOG_RANKS[rk - 1][1]) : 'Unranked'}</b> · ${ag}/${an} logged${nx ? ` · next rank, ${esc(nx[1])}, at ${Math.ceil(nx[0] * an)} (${esc(nx[3])})` : ' · every slot filled'}</span><span class="bar tgtbar"><i style="width:${(ag / Math.max(1, an) * 100).toFixed(1)}%"></i></span></div>`;
  return rankLine + `<div class="clogv"><div class="styles cltabs" role="tablist" aria-label="Collection log category">${CLOG_TABS.map(t => `<button role="tab" data-cltab="${t.id}" aria-pressed="${t.id === T.id}">${esc(t.name)}<small>${tGot(t)}/${tAll(t)}</small></button>`).join('')}</div>
    <div class="clbody"><nav class="clpages" aria-label="${esc(T.name)} pages">${T.pages.map(p => `<button data-clpage="${p.id}" aria-pressed="${p.id === P.id}" class="${done(p) ? 'done' : ''}">${S.opt.clogFav === p.id ? '★ ' : ''}${esc(p.name)}<small>${clogGot(p)}/${p.items.length}</small></button>`).join('')}</nav>
    <section class="clpage"><div class="clh"><h3>${esc(P.name)}</h3><span class="${got === P.items.length ? 'good' : 'dim'}">${got}/${P.items.length} found${got === P.items.length ? ' ✔ complete' : ''}</span><span class="dim">${esc(clogSrc(P))}</span>
      <button class="btn mini ${isFav ? 'on' : ''}" data-do="clfav" data-id="${P.id}" aria-pressed="${isFav}">${isFav ? '★ Favourite' : '☆ Make favourite'}</button></div>
      <div class="clgrid">${P.items.map(([id, r]) => { const n = S.clog[id] || 0; return `<div class="clslot ${n ? '' : 'missing'}" data-item="${id}" aria-label="${esc(ITEMS[id].name)}: ${n ? fmt(n) + ' found' : 'not found yet'}, ${esc(r)}"><span class="ci">${icon(id)}${n ? `<span class="q">${stackTxt(n)[0]}</span>` : ''}</span><b>${n || ITEMS[id].pet ? esc(ITEMS[id].pet && !n ? '???' : ITEMS[id].name) : esc(ITEMS[id].name)}</b><small>${esc(r)}</small></div>`; }).join('')}</div>
      <p class="dim" style="margin:6px 0 0">The log counts each item once, wherever it came from. ${CLOG_TABS.reduce((n, t) => n + t.pages.filter(done).length, 0)} of ${CLOG_TABS.reduce((n, t) => n + t.pages.length, 0)} pages complete.</p></section></div></div>`;
}
// Records: lifetime numbers from S.st and elsewhere
function recordsHtml() {
  const st = S.st, sum = o => Object.values(o || {}).reduce((n, v) => n + (+v || 0), 0), totXp = sum(S.skills);
  const rows = [['General', [['Total level', total()], ['Total xp', fmt(Math.floor(totXp))], ['Combat level', combatLv()], ['Quest points', qp()], ['Achievement points', achPts()], ['Rekindlings', S.prestN || 0], ['Keeper rank', keeperRank() || 'none'], ['Gold in the bank', fmt(S.bank.coins || 0)], ['Actions finished', fmt(st.made || 0)], ['Tasks queued', fmt(st.queued || 0)]]],
    ['Combat', [['Monsters killed', fmt(sum(S.kills))], ['Ruins cleared', fmt(sum(S.delve))], ['Slayer tasks', fmt(st.slayTasks || 0)], ['Superior creatures', fmt((S.slay || {}).sup || 0)], ['Full finishers', fmt(st.fullfin || 0)], ['Sea legends beaten', Object.keys(S.sea.legends || {}).length]]],
    ['Skilling', [['Threads found', fmt(sum((S.xk || {}).fd))], ['Excavations completed', fmt(st.digs || 0)], ['Artefacts given away', fmt(st.donated || 0)], ['Trophy fish', fmt(sum(S.trophy))], ['Trails run down', fmt(st.trails || 0)], ['Perfect dishes', fmt(st.perfect || 0)], ['Flawless gems', fmt(st.flawless || 0)], ['Masterwork strikes', fmt(st.master || 0)], ['Prize harvests', fmt(st.prize || 0)], ['Vats finished', fmt(st.vats || 0)], ['Fallen stars mined', fmt(st.stars || 0)], ['Laps run', fmt(st.laps || 0)], ['Heists', fmt(st.heists || 0)]]],
    ['Travel and trade', [['Expeditions', fmt(st.expeds || 0)], ['Errands', fmt(st.errands || 0)], ['Teleports', fmt(st.teles || 0)], ['Voyages', fmt(st.voyages || 0)], ['Market trades', fmt(st.mkTrades || 0)], ['Market profit', fmt(Math.round(st.mkEarned || 0))]]],
    ['Collections', [['Collection log', clogAll().join('/')], ['Pets', `${Object.keys(S.pets).length}/${PETS.length}`], ['Achievements', `${Object.keys(S.ach).length}/${ACHIEVEMENTS.length}`], ['Challenges', `${Object.keys(S.chal).length}/${MAP_REGIONS.length * 3}`]]]];
  rows.push(['Collection log ranks', CLOG_RANKS.map(x => [x[1], `${clogRank() >= CLOG_RANKS.indexOf(x) + 1 ? '<span class="good">✓</span>' : '<span class="dim">○</span>'} ${esc(x[3])}`])]);
  const miles = `<div class="crew xpm"><b class="cn">XP milestones <small class="dim">1M, 5M, 13M (level 99), 50M, 100M and 200M xp in every skill</small></b><div class="xml">${ORDER.map(k => `<div class="xmr"><span class="xmn">${svg(SKICON[k])}${esc(SKILLS[k].name)}</span><span class="xmp">${XP_MILES.map(([m, nm]) => `<span class="${S.skills[k] >= m ? 'on' : ''}" title="${nm} xp">${nm}</span>`).join('')}</span></div>`).join('')}</div></div>`;
  return `${miles}<div class="recs">${rows.map(([g, list]) => `<div class="crew"><b class="cn">${g}</b><dl>${list.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl></div>`).join('')}</div>`;
}
function renderJournal() {
  const fresh = viewShell('journal', 'Journal', '', svg(SKICON.archaeology));
  const pts = achPts(), nAch = Object.keys(S.ach).length, logged = achHelp().logged(), np = Object.keys(S.pets).length;
  document.getElementById('vsub').textContent = `${pts} achievement points · ${clogAll().join('/')} logged · ${np}/${PETS.length} pets`;
  const key = [jver, uiJ, uiCL.tab, uiCL.page, S.opt.clogFav].join('|'); if (!fresh && key === shownJ) return; shownJ = key;
  document.getElementById('vtop').innerHTML = `<div class="styles" role="group" aria-label="Journal section">${[['quests', `Quests ${Object.keys(S.qdone).length}/${QUESTS.length}`], ['ach', `Achievements ${nAch}/${ACHIEVEMENTS.length}`], ['log', `Collection log ${clogAll().join('/')}`], ['pets', `Pets ${np}/${PETS.length}`], ['trails', `Treasure trails ${Object.keys(S.clue).length ? '(' + Object.keys(S.clue).length + ')' : ''}`], ['rec', 'Records'], ['chal', `Challenges ${Object.keys(S.chal).length}/${MAP_REGIONS.length * 3}`]].map(([id, n]) => `<button data-jtab="${id}" aria-pressed="${uiJ === id}">${n}</button>`).join('')}</div>`;
  let h = '';
  if (uiJ === 'quests') {
    const qcard = q => {
      const s = qStatus(q), Q = S.quests[q.id];
      let body = '';
      if (s === 'active') { const st = q.steps[Q.s], [c, n] = stepProg(st, Q.b);
        body = `<p class="dim">${esc(qStory(q))}</p>${st.say ? `<p class="qsay">${esc(st.who || q.giver)}: “${esc(st.say)}”</p>` : ''}<p>Step ${Q.s + 1}/${q.steps.length}: ${esc(st.text)}${st.t === 'talk' ? '' : ` <span class="${c >= n ? 'good' : 'dim'}">(${st.t === 'items' ? Object.entries(st.items).map(([i, k]) => `${fmt(Math.min(have(i), k))}/${fmt(k)} ${esc(ITEMS[i].name.toLowerCase())}`).join(', ') : `${fmt(c)}/${fmt(n)}`})</span>`}</p>${st.t === 'items' ? `<button class="btn" data-qgo="${q.id}" ${c >= n ? '' : 'aria-disabled="true"'}>Hand in</button>` : st.t === 'talk' ? `<button class="btn" data-qgo="${q.id}">${c >= n ? `Talk to ${esc(st.who || q.giver)}` : `Travel to ${esc(MAPR[st.r].name)}`}</button>` : ''}`; }
      else if (s === 'ready') body = `<p class="dim">${esc(qStory(q))}</p>${reqHtml(q)}<button class="btn" data-qstart="${q.id}">Start quest</button>`;
      else if (s === 'locked') body = `<p class="dim">${esc(qStory(q))}</p>${reqHtml(q)}`;
      const r = q.reward, rw = [...Object.entries(r.xp || {}).map(([k, x]) => `${fmt(x)} ${SKILLS[k].name} xp`), r.gold ? `${fmt(r.gold)} gold` : '', ...Object.entries(r.items || {}).map(([i, k]) => `${k > 1 ? fmt(k) + ' × ' : ''}${ITEMS[i].name}`), r.perkText || '', r.unlock ? `Unlocks ${SKILLS[r.unlock].name}` : ''].filter(Boolean).join(' · ');
      return `<div class="crew quest ${s}"><b class="cn">${esc(q.name)}</b> <span class="dim">${esc(q.giver)}${QUEST_REGION[q.id] ? ` · ${esc(MAPR[QUEST_REGION[q.id]].name)}` : ''} · ${r.qp} QP${r.shard ? ` · Shard of ${esc(r.shard)}` : ''} · ${s === 'done' ? '<span class="good">Complete</span>' : s === 'active' ? 'In progress' : s === 'ready' ? 'Available' : 'Locked'}</span>${body}<p class="dim" style="margin:2px 0 0">Reward: ${esc(rw)}</p></div>`;
    };
    const reqHtml = q => { const L = qReqs(q), R = q.req || {}; if (!L.length && !R.cb) return '';
      return `<div class="qreq"><span class="dim">Requirements:</span>${L.length ? L.map(x => `<span class="${x.ok ? 'good' : 'fail'}">${x.ok ? '✓' : '✗'} ${esc(x.text)}${!x.ok && x.have != null ? ` <small>(you have ${fmt(x.have)})</small>` : ''}</span>`).join('') : '<span class="good">✓ None</span>'}${R.cb ? `<span class="dim">Recommended: combat level ${R.cb}${combatLv() >= R.cb ? '' : ` (yours: ${combatLv()})`}</span>` : ''}</div>`; };
    const ch = QUESTS.filter(q => q.chapter).sort((x, y) => x.chapter - y.chapter), chDone = ch.filter(q => S.qdone[q.id]).length, cur = ch.find(q => !S.qdone[q.id]);
    h = `<p class="info">Quest points: <b>${qp()}</b> · Shards recovered: <b>${shardsHeld()}/12</b>. A quest can start once you meet its requirements (shown in green or red). Fights, clears and trips finish by themselves; tap Talk or Hand in for the rest.</p>` + tabbed('journal:q',
      `<h4 class="grp">Main story<small class="dim">${chDone}/${ch.length} chapters${cur ? ` · next: ${esc(cur.name)}` : ' · complete'}</small></h4><p class="dim" style="grid-column:1/-1;margin:0">The Shattered Runestone: twelve shards of a fallen star, from Millbrook's humming stone to the Hollow King. Each chapter needs the one before it and the skills its region is known for.</p><div class="crews">${ch.map(qcard).join('')}</div>` +
      MAP_REGIONS.map(R => { const list = QUESTS.filter(q => QUEST_REGION[q.id] === R.id && !q.chapter); return list.length ? `<h4 class="grp">${esc(R.name)}<small class="dim">${list.filter(q => S.qdone[q.id]).length}/${list.length}</small></h4><div class="crews">${list.map(qcard).join('')}</div>` : ''; }).join(''), 'Main story');
  } else if (uiJ === 'ach') {
    h = `<div class="crew"><b class="cn">Point rewards</b>${ACH_REWARDS.map(([p, , d]) => `<div class="${pts >= p ? 'good' : 'dim'}">${pts >= p ? '✓' : '○'} ${p} points: ${esc(d)}</div>`).join('')}</div>`;
    const groups = [...new Set(ACHIEVEMENTS.map(a => a.group))];
    h += groups.map(g => { const list = ACHIEVEMENTS.filter(a => a.group === g); return `<h4 class="grp">${g} <small class="dim">${list.filter(a => S.ach[a.id]).length}/${list.length}</small></h4><div class="achs">${list.map(a => a.hidden && !S.ach[a.id] ? `<div class="ach"><b>Secret achievement</b><small>Keep playing to discover it.</small><i>${a.pts} pts</i></div>` : `<div class="ach ${S.ach[a.id] ? 'done' : ''}"><b>${esc(a.name)}</b><small>${esc(a.desc)}</small><i>${a.pts} pts</i></div>`).join('')}</div>`; }).join('');
  } else if (uiJ === 'chal') {
    h = `<p class="info">Each region has Easy, Medium and Hard challenges. Finish every task in a tier to unlock the next; the reward pays out by itself and its perk lasts forever.</p>` + tabbed('journal:chal', MAP_REGIONS.map(r => `<h4 class="grp">${esc(r.name)}<small class="dim">${CHALLENGES[r.id].filter((T, t) => S.chal[r.id + ':' + t]).length}/3 tiers</small></h4>${chalHtml(r.id)}`).join(''), MAPR[S.loc].name);
  } else if (uiJ === 'log') {
    h = clogHtml();
  } else if (uiJ === 'trails') {
    h = trailsHtml();
  } else if (uiJ === 'rec') {
    h = recordsHtml();
  } else {
    h = `<p class="info">Skill pets have a tiny chance to join you whenever you finish an action (slower actions roll better odds). Boss pets can follow you home after a delve clear. Every pet you own gives its bonus permanently.</p><div class="pets">${PETS.map(p => `<div class="pet ${S.pets[p.id] ? 'got' : ''}"><span class="pa">${monSvg(p)}</span><b>${S.pets[p.id] ? esc(p.name) : '???'}</b><small>${p.skill ? SKILLS[p.skill].name : 'Boss: ' + esc(BOSSES[p.boss].name)}</small><small class="${S.pets[p.id] ? 'good' : 'dim'}">${esc(p.desc)}</small></div>`).join('')}</div>`;
  }
  document.getElementById('vbody').innerHTML = h;
}
let uiUp = false, uiQ = false;
function upgradesHtml(k) {
  const list = UPGRADES[k]; if (!list) return '';
  const L = lvl(S.skills[k]);
  const body = list.map(u => {
    const t = upTier(u.id), cur = upCur(u.id), nx = u.tiers[t];
    const eff = x => u.kind === 'box' ? `holds ${fmt(x.cap)} items` : u.kind === 'furnace' ? `cools ${Math.round((1 - x.drain) * 100)}% slower · reheats in ${secs(x.reheat)} · stores ${fmt(x.cap)}` : u.kind === 'stamina' ? `+${x.stam} stamina · rest ${secs(x.rest)}` : `+${x.hours} offline hours`;
    let h = `<div class="crew"><b class="cn">${esc(u.name)}: ${cur ? esc(cur.name) : esc(u.base || 'not built')}</b> <span class="dim">tier ${t}/${u.tiers.length}${cur ? ' · ' + eff(cur) : ''}</span><p class="dim" style="margin:2px 0">${esc(u.desc)}</p>`;
    if (u.kind === 'box' && cur || u.kind === 'furnace') {
      const b = S.box[k] || {}, used = boxUsed(k), ids = Object.keys(b), capN = boxCap(k);
      h += `<div class="hp"><span>Stored</span><span class="bar st"><i style="width:${Math.min(100, used / capN * 100)}%"></i></span><b>${fmt(used)}/${fmt(capN)}</b></div>
        ${ids.length ? `<div class="req">${ids.map(id => `<button class="chip" data-boxitem="${id}" data-boxsk="${k}" data-item="${id}" aria-label="${esc(ITEMS[id].name)}, ${b[id]}: take out">${itemSvg(id)}${fmt(b[id])}</button>`).join('')}</div><small class="dim">Tap an item to take it out or sell it.</small>
        <div class="btns">${u.kind === 'furnace' ? '<button class="btn" data-do="fdep">Store ores, bars & charcoal</button>' : ''}<button class="btn" data-boxbank="${k}">Move all to bank</button><button class="btn" data-boxsell="${k}">Sell all (${fmt(ids.reduce((n, id) => n + (ITEMS[id].value || 0) * b[id], 0))} gp)</button></div>` : (u.kind === 'furnace' ? '<p class="dim">Empty. Smelted bars land here; store ores and charcoal too.</p><div class="btns"><button class="btn" data-do="fdep">Store ores, bars & charcoal</button></div>' : '<p class="dim">Empty. Items you gather land here first.</p>')}
        <div class="wdep"><span class="lab">Your own ${u.kind === 'furnace' ? 'bars' : 'haul'} goes to</span><span class="styles" role="group" aria-label="Your own haul goes to"><button data-pdep="${k}" data-v="box" aria-pressed="${S.pdep[k] !== 'bank'}">${u.kind === 'furnace' ? 'Furnace' : 'Storage box'}</button><button data-pdep="${k}" data-v="bank" aria-pressed="${S.pdep[k] === 'bank'}">Bank</button></span></div>
        ${u.kind === 'furnace' ? '' : `<div class="row"><span>When the box is full, sell what doesn't fit instead of banking it</span><button class="tog" role="switch" data-boxauto="${k}" aria-checked="${!!S.boxSell[k]}" aria-label="Auto-sell when full"></button></div>`}`;
    }
    if (nx) {
      const okLv = L >= nx.lv, okMat = Object.entries(nx.mats).every(([m, q]) => have(m) >= q);
      h += `<div class="req" style="margin-top:4px"><span class="chip ${okLv ? '' : 'no'}">${svg(SKICON[k])}${SKILLS[k].name} ${nx.lv}</span>${Object.entries(nx.mats).map(([m, q]) => `<span class="chip ${have(m) < q ? 'no' : ''}" data-item="${m}">${itemSvg(m)}${fmt(q)}</span>`).join('')}</div>
        <button class="btn" data-upg="${u.id}" ${okLv && okMat ? '' : 'aria-disabled="true"'}>${t ? 'Upgrade to' : 'Build'} ${esc(nx.name.toLowerCase())}: ${eff(nx)}</button>`;
    } else h += '<p class="good">Fully upgraded.</p>';
    return h + '</div>';
  }).join('');
  const sum = list.map(u => upCur(u.id) ? upCur(u.id).name : (u.base || 'no ' + u.name.toLowerCase())).join(', ');
  return `<div class="fight upg ${uiUp ? '' : 'shut'}"><button class="btn" data-do="upgui" aria-expanded="${uiUp}">${list.some(u => u.kind === 'box' || u.kind === 'furnace') ? (uiUp ? 'Close upgrades and storage' : 'Upgrades and storage') : (uiUp ? 'Close upgrades' : 'Upgrades')} <small class="dim">(${esc(sum)}${(list.some(u => u.kind === 'box') && boxCap(k) || k === 'smithing') ? ` · ${fmt(boxUsed(k))}/${fmt(boxCap(k))} stored` : ''})</small></button>${uiUp ? `<div class="crews">${body}</div>` : ''}</div>`;
}
function renderStage() {
  if (S.view === 'combat') return renderCombat();
  if (S.view === 'farming') return renderFarm();
  if (S.view === 'sailing') return renderSail();
  if (S.view === 'prayer') return renderPrayer();
  if (S.view === 'market') return renderMarket();
  if (S.view === 'journal') return renderJournal();
  if (S.view === 'workers') return renderWorkers();
  if (S.view === 'ledger') return renderLedger();
  if (S.view === 'slayer') return renderSlayer();
  if (S.view === 'prestige') return renderPrestige();
  if (S.view === 'map') return renderMap();
  const k = S.view, sk = SKILLS[k], x = S.skills[k], L = lvl(x);
  const nx = L < MAXLV ? XP[L + 1] : XP[MAXLV], pv = XP[L], pct = L >= MAXLV ? 100 : (x - pv) / (nx - pv) * 100;
  stageEl.classList.toggle('on', !!(S.act && S.act.s === k));
  if (shownView !== k) {
    stageEl.innerHTML = `<div class="hero">${heroArt(SCENES[sk.scene]())}<div class="skh" id="skh"></div></div><div id="atools" class="atools"><input id="aq" type="search" placeholder="Search ${esc(sk.name)}" aria-label="Search ${esc(sk.name)}"><button class="btn mini" data-do="chains"><span class="lg">Production </span>chains</button><button class="btn mini" data-do="help" aria-pressed="${S.opt.help !== false}" title="Show or hide the explanations on every screen">? <span class="lg">Help</span></button></div><div id="acts"></div><p class="note">${k === 'dungeoneering' ? 'You need a lit bonfire (Pyrecraft) to delve. Each run you explore, then fight the boss with your current gear, style and food. Every clear makes that ruin one depth deeper: a stronger boss, but bigger loot and xp. Runs repeat until the bonfire dies or you get knocked out.' : "Tap an action to start; tap it again to stop. Progress continues while you're away (up to 12 hours)."}</p>`;
    shownView = k; uiAQ = '';
  }
  document.getElementById('skh').innerHTML = skillHead(k);
  let mu = document.getElementById('mineui');
  if (isGather(k)) {
    if (!mu) { mu = document.createElement('div'); mu.id = 'mineui'; mu.className = 'fight'; document.getElementById('acts').before(mu); }
    const a = S.act && S.act.s === k && gatherAct(k, findA(k, S.act.a)) ? S.act : null, M = S.mine;
    mu.classList.add('gath');
    mu.innerHTML = `<div class="hp" title="Tap the ${GATHER[k].icon} when it appears: +${STREAK.step} xp multiplier each time, up to ×${starMax()}. Each one you miss takes off ${STREAK.miss}${starMin() > 1 ? `, never below ×${starMin()}` : ''}."><span>Star bonus</span><span class="bar heat"><i style="width:${(starNow() - 1) / (starMax() - 1) * 100}%"></i></span><b>×${starNow().toFixed(2)} <small class="dim">of ×${starMax()}</small></b></div>
      <p class="dim gi" style="margin:0">Tap the ${GATHER[k].icon} when it appears: +${STREAK.step} xp multiplier each time, up to ×${starMax()}. Each one you miss takes off ${STREAK.miss}${starMin() > 1 ? `, never below ×${starMin()}` : ''}.</p>${DEP[k] ? depthPanel(k) : ''}${k === 'divination' ? divPanel() : ''}${k === 'fishing' ? hotPanel() : ''}`;
    const hero = stageEl.querySelector('.hero'); let rb = document.getElementById('rocker');
    if (a && a.rk) { if (!rb) { rb = document.createElement('button'); rb.id = 'rocker'; rb.className = 'rocker'; rb.dataset.do = 'rocker'; rb.setAttribute('aria-label', GATHER[k].opp); rb.title = GATHER[k].opp; rb.textContent = GATHER[k].icon; hero.appendChild(rb); } }
    else if (rb) rb.remove();
  } else if (k === 'dungeoneering') {
    if (!mu) { mu = document.createElement('div'); mu.id = 'mineui'; mu.className = 'fight'; document.getElementById('acts').before(mu); }
    const a = S.act && S.act.s === 'dungeoneering' ? S.act : null;
    const fighting = a && (a.ph === 'boss' || a.ph === 'room'), bx = Object.entries(S.dbox.items).sort((x, y) => (ITEMS[y[0]].value * y[1]) - (ITEMS[x[0]].value * x[1]));
    const R = a && a.run, deepable = SKILLS.dungeoneering.actions.map((x, j) => j).filter(canDeep), DP = DELVE.deep;
    const plan = `<div class="dvset"><div class="row"><span class="lab">Pace</span><span class="styles" role="group" aria-label="Pace">${Object.entries(DELVE.pace).map(([k2, v]) => `<button data-dvpace="${k2}" aria-pressed="${S.dv.pace === k2}" title="${esc(v.desc)}">${v.name}</button>`).join('')}</span><span class="dim">${esc(paceOf().desc)}.</span></div>
      <div class="row"><span class="lab">Go deeper</span>${deepable.length ? `<span class="styles" role="group" aria-label="Go deeper">${deepable.map(j => `<button data-dvdeep="${j}" aria-pressed="${!!S.dv.deep[j]}">${esc(SKILLS.dungeoneering.actions[j].name)}<small>${S.dv.deep[j] ? 'Deep runs on' : 'Normal runs'}</small></button>`).join('')}</span>` : `<span class="dim">Clear a ruin ${DP.clears} times to unlock deeper runs there.</span>`}</div>
      ${deepable.length ? `<p class="dim" style="margin:0">Deep runs: ${DP.rooms} more rooms, bigger packs, and the boss has ${Math.round((DP.hp - 1) * 100)}% more health and hits ${Math.round((DP.hit - 1) * 100)}% harder. In return: ${Math.round((DP.loot - 1) * 100)}% more loot and Delving xp, and ${DP.uniq} times the odds of the boss's unique. Applies from your next run.</p>` : ''}
      ${R ? `<div class="dvmap" aria-label="This run">${R.rooms.map((k2, j) => `<span class="chip ${j < R.r ? 'done' : j === R.r && a.ph !== 'boss' ? 'now' : ''}">${j + 1}. ${DELVE.names[k2]}</span>`).join('')}<span class="chip boss ${a.ph === 'boss' ? 'now' : ''}">${esc(BOSSES[ruinIdx(a.a)].name)}</span>${R.bless ? `<span class="tag weak">Blessing of ${DELVE.bless[R.bless.k].name}: ${DELVE.bless[R.bless.k].text(Math.round(R.bless.v * DELVE.bless[R.bless.k].mult * 100))}</span>` : ''}</div>` : ''}</div>`;
    mu.innerHTML = plan + `<div class="dbox"><h4 class="sth" style="margin:0">Dungeon loot box <small class="dim">${fmt(boxValue())} gp · streak ${S.dbox.streak}${S.dbox.streak >= DUNGEON.grow.maxStreak ? ' (max growth)' : ''}</small></h4>
      <div class="dbi">${bx.length ? bx.slice(0, 14).map(([id, q]) => `<span class="chip" title="${esc(ITEMS[id].name)}">${itemSvg(id)}${fmt(q)}</span>`).join('') + (bx.length > 14 ? `<span class="dim">+${bx.length - 14} more</span>` : '') : '<span class="dim">Empty. Everything you find in a dungeon goes here first.</span>'}</div>
      <div class="btns"><button class="btn" data-do="lootbox" ${bx.length && !fighting ? '' : 'aria-disabled="true"'}>Loot the box</button>
      <span class="styles" role="group" aria-label="After a clear"><button data-dbox="loot" aria-pressed="${S.dbox.auto === 'loot'}">After a clear: loot it</button><button data-dbox="press" aria-pressed="${S.dbox.auto === 'press'}">Press on</button></span></div>
      <p class="dim" style="margin:2px 0 0">Press on to leave the box and clear again: each clear gives every stack a ${DUNGEON.grow.chance * 100}% chance to grow ${Math.round((DUNGEON.grow.mult - 1) * 100)}% (up to ${DUNGEON.grow.maxStreak} clears in a row). Get knocked out and you lose ${DUNGEON.koLoss * 100}% of the box.</p></div>`
      + fightPanel(fighting ? a : null) + (fighting ? `<button class="btn" data-do="flee">Run (${Math.round(Math.min(1, PACK.runBase + Lv('agility') * PACK.runPerAgility) * 100)}%)</button>` : '');
  } else if (k === 'magic') {
    if (!mu) { mu = document.createElement('div'); mu.id = 'mineui'; mu.className = 'fight'; document.getElementById('acts').before(mu); }
    const ids = Object.keys(S.bank).filter(id => id !== 'coins' && ITEMS[id].value > 0).sort((a, b) => ITEMS[b].value - ITEMS[a].value);
    const sel = S.alch && ITEMS[S.alch] ? S.alch : '';
    if (!mu.dataset.k || mu.dataset.k !== ids.join() + sel) {
      mu.dataset.k = ids.join() + sel;
      mu.innerHTML = `<p class="info">Skilling spells use runes and train Magic (some also train the skill they help). Combat spells are chosen on the Combat screen.</p>
        <div class="hsel"><label class="dim" for="alchsel">Alchemy target</label><select id="alchsel" data-alch="1"><option value="">Choose an item…</option>${ids.map(id => `<option value="${id}" ${id === sel ? 'selected' : ''}>${esc(ITEMS[id].name)} ×${fmt(S.bank[id])} (low ${fmt(Math.floor(ITEMS[id].value * .5))} · high ${fmt(Math.floor(ITEMS[id].value * .8))} gp)</option>`).join('')}</select></div>`;
    }
  } else if (k === 'agility' && S.act && S.act.s === 'agility' && (findA('agility', S.act.a) || {}).obs) {
    if (!mu) { mu = document.createElement('div'); mu.id = 'mineui'; mu.className = 'fight'; document.getElementById('acts').before(mu); }
    mu.classList.remove('gath'); mu.innerHTML = agiPanel(S.act, findA('agility', S.act.a));
  } else if (k === 'thieving' && S.act && S.act.s === 'thieving' && (findA('thieving', S.act.a) || {}).heist) {
    if (!mu) { mu = document.createElement('div'); mu.id = 'mineui'; mu.className = 'fight'; document.getElementById('acts').before(mu); }
    mu.classList.remove('gath'); mu.innerHTML = heistPanel(S.act, findA('thieving', S.act.a));
  } else if (k === 'smithing') {
    if (!mu) { mu = document.createElement('div'); mu.id = 'mineui'; mu.className = 'fight'; document.getElementById('acts').before(mu); }
    const H = S.heat, f = H.v / SMITH.heatMax, a = S.act && S.act.s === 'smithing' ? S.act : null, ac = a && findA('smithing', a.a), v = strikeVal();
    mu.innerHTML = `<div class="hp"><span>Forge heat</span><span class="bar heat"><i style="width:${f * 100}%"></i></span><b>${Math.round(H.v)}%</b></div>
      ${ac ? `<div class="hp"><span>Strikes</span><span class="bar st"><i style="width:${Math.min(1, a.p / ac.strikes) * 100}%"></i></span><b>${Math.floor(Math.max(0, a.p))}/${ac.strikes}</b></div>` : ''}
      <p class="info">${H.re ? 'Reheating the metal…' : `<span class="${v >= 2 ? 'good' : v < 1 ? 'fail' : ''}">${heatBand()[2]}: each hit counts ${v} strike${v === 1 ? '' : 's'}</span>${ac ? ` · about ${Math.max(0, Math.ceil((ac.strikes - a.p) / v))} more hit${Math.ceil((ac.strikes - a.p) / v) === 1 ? '' : 's'} at this heat` : ''}`} · ${charcoalHave() ? `<span class="good">${fmt(charcoalHave())} charcoal</span> (one per reheat)` : '<span class="fail">No charcoal: the forge is cold. Make some with Pyrecraft.</span>'}</p>
      <div class="styles" role="group" aria-label="Reheat point"><span class="dim" style="align-self:center">Reheat below</span>${SMITH.reheatAt.map(p => { const tk = (100 - p) / (SMITH.drain * furnaceDrain()), strikes = SMITH.bands.reduce((n, [lo, val], i) => { const hi = i ? SMITH.bands[i - 1][0] : 100, span = Math.max(0, hi - Math.max(lo, p)); return n + span / (SMITH.drain * furnaceDrain()) * val; }, 0), cyc = tk + furnaceReheat();
        return `<button data-reheat="${p}" aria-pressed="${(H.at || 35) === p}" title="About ${(strikes / cyc).toFixed(2)} strikes a tick and ${Math.round(6000 / cyc)} charcoal an hour">${p}%<small>${p === 70 ? 'stay white-hot' : p === 35 ? 'balanced' : 'thrifty'} · ${(strikes / cyc).toFixed(2)}/tick · ${Math.round(6000 / cyc)} charcoal/h</small></button>`; }).join('')}${a && !H.re && f < 1 ? '<button data-do="reheat">Reheat now</button>' : ''}</div>`;
  } else if (mu) mu.remove();
  document.getElementById('acts').classList.toggle('compact', !!S.opt.compact);
  document.getElementById('acts').innerHTML = (skillLock(k) ? `<p class="info" style="color:var(--red)">Locked: ${esc(skillLock(k))} to learn ${sk.name}.${sk.quest ? ' Quests are in your Journal.' : ''}</p>` : '') + upgradesHtml(k) + actionsHtml(k);
}
const total = () => ORDER.reduce((n, k) => n + lvl(S.skills[k]), 0);
function renderHeader() {
  document.getElementById('tot').textContent = `${S.mode ? MODES[S.mode].badge + ' ' : ''}${S.opt.title && clogTitles().includes(S.opt.title) ? S.opt.title[0].toUpperCase() + S.opt.title.slice(1) + ' · ' : ''}Total level ${total()} · Combat ${combatLv()}`;
  { const g = document.getElementById('gold'), n = S.bank.coins || 0; if (g && g.dataset.n !== String(n)) { g.dataset.n = n; g.title = `${fmt(n)} gold`; g.innerHTML = `${itemSvg('coins')}<b>${n >= 1e7 ? shortN(n) : fmt(n)}</b>`; } }
  { const T = timers(), r = T.filter(x => x.ready).length; document.body.classList.toggle('nohelp', S.opt.help === false); var tmrChip = T.length ? `<button class="buff tmr ${r ? 'rdy' : ''}" data-do="timers" title="Everything that runs on a timer">Timers ${r ? `<b>${r} ready</b>` : `<b>${T.length}</b> running`}</button>` : ''; }
  document.getElementById('buffs').innerHTML = tmrChip + (S.pray.on.length ? `<span class="buff" title="${esc(S.pray.on.map(id => PRAYER[id].name).join(', '))}">${svg(SKICON.prayer)}Prayer <b>${pts1(S.pray.pp)}/${maxPP()}</b> <small>${S.act ? `−${rate1(prayDrain())}/min` : 'paused'}</small></span>` : '') + (S.bonfire ? `<span class="buff" title="Lights delves and fires the smithing forge">${itemSvg(logId(S.bonfire.t))}Bonfire <b>${dur(S.bonfire.left * TICK)}</b></span>` : '') + Object.entries(S.gm.on).filter(([k, t]) => GM[k] && t > Date.now()).map(([k, t]) => `<span class="buff" title="${esc(GM[k][3])}">${itemSvg('grace_mark')}${esc(GM[k][1])} <b>${dur(t - Date.now())}</b></span>`).join('') + Object.entries(S.inc).map(([id, t]) => `<span class="buff" title="${esc(ITEMS[id].incense.desc)}">${itemSvg(id)}${esc(ITEMS[id].name)} <b>${dur(t * TICK)}</b></span>`).join('') + S.fams.map(x => `<span class="buff" title="${esc(ITEMS[x.id].fam.desc)}">${itemSvg(x.id)}${esc(ITEMS[x.id].fam.name)} <b>${dur(x.left * TICK)}</b></span>`).join('') + Object.entries(S.buffs).map(([i, t]) => `<span class="buff" title="${esc(ITEMS['potion_' + i].fx.desc)}">${itemSvg('potion_' + i)}${esc(ITEMS['potion_' + i].name)} <b>${dur(t * TICK)}</b></span>`).join('');
  const a = S.act, ac = a && findA(a.s, a.a);
  document.getElementById('doing').textContent = S.trav ? `Travelling to ${MAPR[S.trav.to].name} (${dur(S.trav.left * TICK)})` : a && a.s === 'combat' ? `Fighting: ${MON[a.a].name}` : a && a.s === 'dungeoneering' && a.ph === 'boss' ? `Boss fight: ${BOSSES[ruinIdx(a.a)].name}` : ac ? `${SKILLS[a.s].verb}: ${ac.name}` : 'Idle';
}
const bankHead = () => `Bank <span class="${usedSlots() >= bankSlots() ? 'fail' : 'dim'}" style="font-size:16px">${usedSlots()}/${bankSlots()} slots</span>`;
const bankBuy = () => `+${BANK.step} slots: ${fmt(BANK.cost(S.bankX))} gold`;
/* ---------- bank tabs: All, plus up to BTAB_MAX tabs of your own. An item stays linked to its tab even while you have none. ---------- */
var BTAB_MAX = 12;
const tabOf = id => S.btabs.findIndex(T => T.ids.includes(id));
const bankCat = id => id === 'coins' ? null : ITEMS[id].tags[0];
// Auto-organize: every item without a tab goes to its category's tab (made if needed), and every tab is put in order.
// Tabs you made yourself and the items you put in them are left where they are.
function bankOrganize() {
  let moved = 0;
  for (const id of Object.keys(S.bank)) {
    const cat = bankCat(id); if (!cat || tabOf(id) >= 0) continue;
    let T = S.btabs.find(t => t.n === cat);
    if (!T) { if (S.btabs.length >= BTAB_MAX) continue; T = { n: cat, ids: [] }; S.btabs.push(T); }
    T.ids.push(id); moved++;
  }
  const key = id => [ITEMS[id].tags[1], String(1e9 + (ITEMS[id].value || 0)), ITEMS[id].name].join('|');
  for (const T of S.btabs) T.ids.sort((x, y) => (BANK_CATS.indexOf(ITEMS[x].tags[0]) - BANK_CATS.indexOf(ITEMS[y].tags[0])) || (key(x) < key(y) ? -1 : 1));
  S.btabs.sort((x, y) => { const i = BANK_CATS.indexOf(x.n), j = BANK_CATS.indexOf(y.n); return (i < 0) - (j < 0) || i - j; });   // category tabs in a fixed order, your own tabs after
  const order = ['coins', ...S.btabs.flatMap(t => t.ids), ...Object.keys(S.bank)], nb = {};
  for (const id of order) if (S.bank[id] != null && nb[id] == null) nb[id] = S.bank[id];
  S.bank = nb; S.btab = 0;
  msg(`Bank organized: ${moved} item${moved === 1 ? '' : 's'} filed, ${S.btabs.length} tabs sorted.`, 'sys');
}
function moveToTab(id, ti) {   // ti: tab index, -1 = no tab, 'new' = a new tab
  if (ti === 'new' && S.btabs.length >= BTAB_MAX) return msg(`You can have up to ${BTAB_MAX} bank tabs.`, 'warn');
  for (const T of S.btabs) T.ids = T.ids.filter(x => x !== id);
  if (ti === 'new') { S.btabs.push({ n: bankCat(id) || `Tab ${S.btabs.length + 1}`, ids: [id] }); S.btab = S.btabs.length; }
  else if (ti >= 0 && S.btabs[ti]) S.btabs[ti].ids.push(id);
}
function bankTabsBar() {
  const n = T => T.ids.filter(id => S.bank[id]).length, icon = T => { const id = T.ids.find(x => S.bank[x]) || T.ids[0]; return id ? itemSvg(id) : ''; };
  const T = S.btabs[S.btab - 1];
  return `<div class="btabs" role="tablist" aria-label="Bank tabs"><button role="tab" data-btab="0" aria-pressed="${!S.btab}">All</button>${S.btabs.map((T, i) => `<button role="tab" data-btab="${i + 1}" aria-pressed="${S.btab === i + 1}" title="${esc(T.n)}"><span class="bti">${icon(T)}</span><span class="btn-n">${esc(T.n)}</span><small>${n(T)}</small></button>`).join('')}${S.btabs.length < BTAB_MAX ? '<button data-do="btnew" title="New tab" aria-label="New tab">+</button>' : ''}</div>
    ${T ? `<div class="btman"><input id="btname" maxlength="16" value="${esc(T.n)}" aria-label="Tab name"><button class="btn mini" data-do="btleft" aria-label="Move tab left">◀</button><button class="btn mini" data-do="btright" aria-label="Move tab right">▶</button><button class="btn mini" data-do="btdel">Delete tab</button></div>`
      : `<div class="btman"><small class="dim">Tap an item and choose <b>Move to tab</b>, or</small><button class="btn mini" data-do="btorg" title="Files every loose item into a tab by type and sorts each tab">Auto-organize</button></div>`}`;
}
function bankGrid() {
  const q = (document.getElementById('bq')?.value || '').trim().toLowerCase();
  const T = S.btabs[S.btab - 1];
  let ids; const seps = {};
  if (q) ids = Object.keys(S.bank).filter(id => id !== 'coins' && ITEMS[id].name.toLowerCase().includes(q));   // gold isn't kept in the bank: it shows at the top of the screen
  else if (T) ids = T.ids.filter(id => id !== 'coins' && S.bank[id]);
  else {   // All: each tab's items in order, then everything without a tab
    ids = [];
    S.btabs.forEach(t => { const got = t.ids.filter(id => id !== 'coins' && S.bank[id]); if (got.length) { seps[got[0]] = t.n; ids.push(...got); } });
    const loose = Object.keys(S.bank).filter(id => id !== 'coins' && tabOf(id) < 0); if (loose.length && ids.length) seps[loose[0]] = 'No tab'; ids.push(...loose);
  }
  if (!ids.length) return `<p class="empty">${q ? 'Nothing matches.' : T ? 'This tab is empty. Tap an item in All and choose Move to tab.' : 'Your bank is empty.'}</p>`;
  return `<div class="grid">${ids.map(id => { const [t, c] = stackTxt(S.bank[id]); const capped = S.bank[id] >= stackCap(id); return `${seps[id] ? `<div class="gsep">${esc(seps[id])}</div>` : ''}<button class="slot ${capped ? 'capped' : ''}" data-bank="${id}" aria-label="${esc(ITEMS[id].name)}, ${S.bank[id]}${capped ? ', stack full' : ''}">${itemSvg(id)}<span class="q" style="color:${capped ? '#ff6060' : c}">${t}</span></button>`; }).join('')}</div>`;
}
const BELT = [['woodcutting', 'axe'], ['mining', 'pick'], ['fishing', 'rod'], ['hunter', 'trap kit'], ['farming', 'trowel'], ['archaeology', 'mattock'], ['divination', 'lens']];
function renderSide(force) {
  const t = S.tab;
  document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.view ? S.view === b.dataset.view : b.dataset.tab === t)); mnavSync();
  if (!force && shownTab === t && t === 'options') return;
  if (!force && shownTab === t && t === 'bank') { document.getElementById('bgrid').innerHTML = bankGrid(); document.getElementById('bval').textContent = bankValue(); document.getElementById('bslots').innerHTML = bankHead(); document.querySelector('[data-do=buyslots]').textContent = bankBuy(); return; }
  shownTab = t;
  let h = '';
  if (t === 'skills') {
    h = `<div class="skg">${ORDER.map(k => `<button class="sk ${k === S.view || (S.view === 'combat' && SKILLS[k].combat) ? 'sel' : ''} ${S.act && (S.act.s === k || (S.act.s === 'combat' && SKILLS[k].combat)) ? 'act-now' : ''}" data-skill="${k}" aria-label="${SKILLS[k].name} level ${lvl(S.skills[k])}${S.tgt[k] ? `, target ${tgtName(k)}` : ''}">${svg(SKICON[k])}<span>${lvl(S.skills[k])}<small>${SKILLS[k].name}</small></span>${xpMile(k) ? `<b class="mile m${xpMile(k)}" title="${XP_MILES[xpMile(k) - 1][1]} xp milestone">${XP_MILES[xpMile(k) - 1][1]}</b>` : ''}${S.tgt[k] ? `<i class="tgtmini" style="width:${Math.min(100, (S.skills[k] - (S.tgt[k].from || 0)) / Math.max(1, tgtXp(k) - (S.tgt[k].from || 0)) * 100).toFixed(1)}%"></i>` : ''}</button>`).join('')}
      <div class="sk total"><span>Total level: ${total()}</span></div></div>
      <div class="btns navb"><button class="btn" data-view="journal" aria-pressed="${S.view === 'journal'}">Journal <small>${achPts()} pts</small></button><button class="btn" data-view="workers" aria-pressed="${S.view === 'workers'}">Workers <small>${wOn()}/${wCap()}</small></button><button class="btn" data-view="map" aria-pressed="${S.view === 'map'}">Map</button><button class="btn" data-view="ledger" aria-pressed="${S.view === 'ledger'}">Ledger${ledgerOwned() ? '' : ' <small>DLC</small>'}</button><button class="btn" data-view="prestige" aria-pressed="${S.view === 'prestige'}">Rekindle <small>${S.prestN ? '✦' + S.prestN : fmt(S.renown)}</small></button></div>
      <div class="qbox"><div class="ph"><h3>Queue <small class="dim">${S.queue.length}/${QMAX}</small></h3><button class="btn mini" data-do="qmode" aria-pressed="${uiQ}">${uiQ ? 'Done adding' : 'Add tasks'}</button></div>
      ${uiQ ? '<p class="dim">Tap any action to queue it.</p>' : ''}
      ${S.act && S.act.qn ? `<p class="info">Now: ${esc((findA(S.act.s, S.act.a) || {}).name || '')} · ${fmt(S.act.qn)} left</p>` : ''}
      ${S.queue.map((q, i) => `<div class="row qi"><span>${i + 1}. ${esc(findA(q.s, q.a).name)} <small class="dim">${SKILLS[q.s].name} · ${q.n ? '× ' + fmt(q.n) : 'until out'}</small></span><button class="btn mini" data-qrm="${i}" aria-label="Remove">✕</button></div>`).join('') || (uiQ ? '' : '<p class="dim">Queue tasks to run one after another, even while you\'re away.</p>')}
      ${S.queue.length ? `<div class="btns">${S.qHold ? '<button class="btn mini" data-do="qresume">Resume queue</button>' : ''}<button class="btn mini" data-do="qclear">Clear</button></div>` : ''}</div>`;
  } else if (t === 'bank') {
    h = `<div class="bank"><div class="ph"><h3 id="bslots">${bankHead()}</h3><button class="btn" data-do="buyslots">${bankBuy()}</button></div><input class="search" id="bq" type="search" placeholder="Search the bank" aria-label="Search the bank">${bankTabsBar()}<div id="bgrid">${bankGrid()}</div><p class="empty" id="bval">${bankValue()}</p></div>`;
  } else if (t === 'gear') {
    const gs = gearStats();
    h = `<div class="ph"><h3>Worn equipment</h3></div><div class="gear">${GEAR.map(g => !g ? '<div class="gs x"></div>' : `<button class="gs" data-slot="${g}" aria-label="${g}${S.equip[g] ? ': ' + esc(ITEMS[S.equip[g].id].name) : ' slot, empty'}">${S.equip[g] ? itemSvg(S.equip[g].id) + (ATTUNE_SLOTS(ITEMS[S.equip[g].id]) ? `<span class="pips">${Array.from({ length: ATTUNE_SLOTS(ITEMS[S.equip[g].id]) }, (_, i) => `<i class="${(S.att[S.equip[g].id] || [])[i] ? 'on' : ''}"></i>`).join('')}</span>` : '') + (S.equip[g].q > 1 ? `<span class="q" style="color:${stackTxt(S.equip[g].q)[1]}">${stackTxt(S.equip[g].q)[0]}</span>` : g === 'ammo' && quiverWorn() && S.qv ? `<span class="q" style="color:${stackTxt(S.qv.q)[1]}">${stackTxt(S.qv.q)[0]}</span>` : '') : g}</button>`).join('')}</div>${quiverWorn() ? `<p class="info">${esc(quiverWorn().name)}: ${S.qv ? `${itemSvg(S.qv.id)} ${esc(ITEMS[S.qv.id].name)} ×${fmt(S.qv.q)} of ${fmt(quiverWorn().cap)}` : 'empty. Equip arrows from your bank to load it.'}</p>` : pouchBest() ? `<p class="info">${rpLine()}. Tap a rune in your bank to put it in.</p>` : ''}
      ${[['Accuracy', ['acc', 'racc', 'macc'], 1], ['Damage', ['str', 'rstr', 'mdmg'], 1], ['Defence', ['def', 'rdef', 'mdef'], 1], ['Other', ['hp', 'crit', 'pdr', 'dr', 'leech', 'venom', 'spd', 'xpb'], 0]].map(([h, ks, all]) => { const rows = ks.filter(k => (all || gs[k]) && (ORDER.includes('necromancy') || (k !== 'nacc' && k !== 'ndmg'))); return rows.length ? `<h4 class="sth">${h}</h4><div class="stats st2">${rows.map(k => `<span title="${STATN[k]}">${all ? { acc: 'Melee', racc: 'Ranged', macc: 'Magic', nacc: 'Necromancy', str: 'Melee', rstr: 'Ranged', mdmg: 'Magic %', ndmg: 'Necromancy', def: 'Melee', rdef: 'Ranged', mdef: 'Magic' }[k] : STATN[k]}</span><b>${gs[k]}</b>`).join('')}</div>` : ''; }).join('')}
      ${setTabHtml()}
      <div class="ph" style="margin-top:10px"><h3>Toolbelt</h3></div>
      <div class="belt">${BELT.map(([sk, n]) => `<button class="gs" data-belt="${sk}" aria-label="${n}">${S.belt[sk] ? itemSvg(S.belt[sk]) : n}</button>`).join('')}${KIT.map(id => `<button class="gs ${S.tkit[id] ? '' : 'emp'}" data-kit="${id}" aria-label="${esc(ITEMS[id].name)}${S.tkit[id] ? '' : ' (empty)'}">${itemSvg(id)}</button>`).join('')}</div><p class="empty">Tap gear in your bank to wear it. Dots show attunement slots: build attunements in Tinkering, then tap one and choose Attune to. Gathering tools only work from your toolbelt: tap a tool in your bank and choose Put on toolbelt. Fishing gear gets its own spots too: tools on the belt take no bank space.</p>
      <div class="ph" style="margin-top:10px"><h3>Component pouch</h3></div>
      <div class="grid comp">${COMPONENTS.map(([id]) => `<span class="slot ${S.comp[id] ? '' : 'missing'}" data-item="${id}" aria-label="${esc(ITEMS[id].name)}, ${fmt(S.comp[id] || 0)}">${itemSvg(id)}<span class="q">${shortN(S.comp[id] || 0)}</span></span>`).join('')}</div>
      <p class="empty">Tinkering components live here, not in your bank. No limit.</p>${threadPouchHtml()}`;
  } else {
    h = `<div class="opt">
      <div class="row"><span>Auto-drink combat potions in fights</span><button class="tog" role="switch" data-do="potc" aria-checked="${!!S.opt.autoPotC}" aria-label="Auto-drink combat potions"></button></div>
      <div class="row"><span>Show explanations on every screen</span><button class="tog" role="switch" data-do="help" aria-checked="${S.opt.help !== false}" aria-label="Show explanations"></button></div>
      <div class="row"><span>Keep incense burning (relight from the bank)</span><button class="tog" role="switch" data-do="autoinc" aria-checked="${!!S.opt.autoInc}" aria-label="Keep incense burning"></button></div>
      <div class="row"><span>Re-summon familiars when they fade</span><button class="tog" role="switch" data-do="autofam" aria-checked="${!!S.opt.autoFam}" aria-label="Auto re-summon"></button></div>
      <div class="row"><span>Auto-drink skilling potions</span><button class="tog" role="switch" data-do="pots" aria-checked="${!!S.opt.autoPotS}" aria-label="Auto-drink skilling potions"></button></div>
      <div class="row"><span>Sound</span><button class="tog" role="switch" data-do="sound" aria-checked="${S.opt.sound !== 0}" aria-label="Sound"></button></div>
      <div class="row"><span>Title <small class="dim">earned from collection log ranks and finished categories</small></span><select data-title aria-label="Title"><option value="">None</option>${clogTitles().map(t => `<option ${S.opt.title === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
      <div class="row"><span>Interface size <b id="uisv">${Math.round((S.opt.ui || 1) * 100)}%</b></span><input type="range" min="80" max="140" step="5" value="${Math.round((S.opt.ui || 1) * 100)}" data-uis aria-label="Interface size"></div>
      <div class="row"><span>Music volume</span><input type="range" min="0" max="100" value="${Math.round((S.opt.music ?? .5) * 100)}" data-vol="music" aria-label="Music volume"></div>
      <div class="row"><span>Effects volume</span><input type="range" min="0" max="100" value="${Math.round((S.opt.sfx ?? .6) * 100)}" data-vol="sfx" aria-label="Effects volume"></div>
      <div class="row"><span>Preview sounds</span><span class="btns" style="margin:0"><select id="sndpick" aria-label="Sound to preview">${[['level', 'Level up'], ['level99', 'Level 99'], ['quest', 'Quest complete'], ['rare', 'Rare drop'], ...Object.keys(SKILL_SND).filter(k => SKILLS[k]).map(k => ['skill:' + k, SKILLS[k].name]), ...Object.keys(CREATURE_SND).map(k => ['voice:' + k, 'Creature: ' + k]), ...Object.keys(ATTACK_SND).map(k => ['atk:' + k, 'Attack: ' + k]), ['strike', 'Smithing strike'], ['eat', 'Eat'], ['drink', 'Drink'], ['equip', 'Equip'], ['coin', 'Coins']].map(([v, n]) => `<option value="${v}">${esc(n)}</option>`).join('')}</select><button class="btn mini" data-do="sndplay">Play</button></span></div>
      <div class="row"><span>Compact cards <small class="dim">less detail on every action card</small></span><button class="tog" role="switch" data-do="compact" aria-checked="${!!S.opt.compact}" aria-label="Compact cards"></button></div>
      <div class="row"><span>Game mode: <b>${S.mode ? esc(MODES[S.mode].name) : 'Standard'}</b>${S.mode ? ` <small class="dim">${esc(MODES[S.mode].short)}</small>` : ''}</span>${S.mode ? `<button class="btn mini" data-do="modeleave">${modeArmed ? 'Tap again: it can\'t be undone' : 'Leave this mode'}</button>` : ''}</div>
      <div class="ph" style="margin-top:6px"><h3>Keyboard keys</h3></div>
      ${KEY_ACTS.filter(x => x[0] !== 'rekindle' || rekindleKnown()).map(([id, n]) => `<div class="row"><span>${esc(n)}</span><button class="btn mini" data-do="rebind" data-k="${id}" aria-label="Change the ${esc(n)} key">${rebinding === id ? 'Press a key…' : keyName(keyOf(id))}</button></div>`).join('')}
      <div class="row"><span><small class="dim">Tap a key, then press the new one. Esc cancels.</small></span><button class="btn mini" data-do="keyreset">Reset keys</button></div>
      <div class="row"><span>Mute when the game is in the background</span><button class="tog" role="switch" data-do="mutebg" aria-checked="${!!S.opt.muteBg}" aria-label="Mute in background"></button></div>
      ${DESK ? `<div class="ph" style="margin-top:6px"><h3>Desktop</h3></div>
      <div class="row"><span>Fullscreen <small class="dim">F11 or Alt+Enter</small></span><button class="tog" role="switch" data-do="dfull" aria-checked="${deskFull}" aria-label="Fullscreen"></button></div>
      <div class="row"><span>Always start in fullscreen</span><button class="tog" role="switch" data-do="dstartfull" aria-checked="${!!DESK.setting('startFull')}" aria-label="Start in fullscreen"></button></div>
      <div class="row"><span>Steam${DESK.steam ? ' <small class="good">connected</small>' : ' <small class="dim">not running: achievements wait until it is</small>'}</span><span class="btns" style="margin:0"><button class="btn mini" data-do="dfolder" data-k="saves">Save folder</button><button class="btn mini" data-do="dfolder" data-k="logs">Log folder</button></span></div>
      <div class="row"><span>Save file backups <small class="dim">one an hour, last 24, kept on this computer</small></span><button class="btn mini" data-do="dbackups">Restore a backup</button></div>` : ''}
      <div class="row"><span>Version ${esc(GAME_VERSION)}</span><span class="btns" style="margin:0"><button class="btn mini" data-do="changelog">What's new</button><button class="btn mini" data-do="controls">Controls</button><button class="btn mini" data-do="credits">Credits</button></span></div>
      <div class="row"><span>New-player guide</span><button class="btn mini" data-do="guidere">${S.guide.on ? 'Restart' : 'Start'} guide</button></div>
      <div class="btns"><button class="btn" data-do="save">Save now</button><button class="btn" data-do="export">Export save</button><button class="btn" data-do="import">Import save</button></div>
      <textarea id="savebox" placeholder="Export puts your save code here. Paste a code here and tap Import." aria-label="Save code"></textarea>
      <div class="btns"><button class="btn" data-do="copy">Copy code</button><button class="btn" data-do="reset" style="color:var(--red)">Reset game</button>${DESK ? '<button class="btn" data-do="dquit">Save and quit</button>' : ''}</div>
      <small id="saveinfo">${DESK ? 'Saves automatically every 10 seconds, to this computer and to Steam Cloud.' : 'Saves automatically every 10 seconds, in this browser only.'}</small>
      <div class="ph"><h3>Backups</h3><span class="btns" style="margin:0"><button class="btn mini" data-do="bakdl">Download save file</button><label class="btn mini" style="cursor:pointer">Load save file<input type="file" id="savefile" accept=".txt,text/plain" hidden></label></span></div>
      <small>A backup is kept every 10 minutes (last 6). Restore one if something goes wrong.</small>
      ${backups().map((b, i) => `<div class="row"><span>${new Date(b.t).toLocaleString()} <small>· total level ${b.tl || '?'}</small></span><button class="btn mini" data-bakload="${i}">Restore</button></div>`).join('') || '<small>No backups yet.</small>'}</div>`;
  }
  paneEl.innerHTML = h;
}
const bankValue = () => 'Bank value: ' + fmt(Object.entries(S.bank).reduce((n, [id, q]) => n + (id === 'coins' ? q : (ITEMS[id].value || 0) * q), 0)) + ' gold. Tap an item to use, sell or destroy it.';
let shownG = '';
function guideTick() {   // runs with achievements: completes steps and pays rewards
  clueTick(); ledgerTick();
  const G = S.guide;
  if (!G.on && !S.tips.cur) { const t = TIPS.find(x => !S.tips.seen[x.id] && (() => { try { return x.test(); } catch (e) { return false; } })()); if (t) { S.tips.cur = t.id; shownG = null; dirty = true; } }
  if (!G.on) return;
  while (G.i < GUIDE.length) {
    let ok = false; try { ok = GUIDE[G.i].test(); } catch (e) {} if (!ok) break;
    for (const [id, q] of Object.entries(GUIDE[G.i].reward)) giveRaw(id, q);
    msg(`Guide: ${GUIDE[G.i].title} ✓ (+${Object.entries(GUIDE[G.i].reward).map(([id, q]) => `${fmt(q)} ${id === 'coins' ? 'gold' : ITEMS[id].name.toLowerCase()}`).join(', ')})`, 'gain');
    G.i++; jver++; dirty = true;
  }
  if (G.i >= GUIDE.length) { G.on = 0; msg('Guide complete. Enjoy Runestone!', 'lvl'); }
}
function tipShow() { const t = TIPS.find(x => x.id === S.tips.cur); if (!t) return; S.tab = 'skills'; S.view = t.view; if (t.grp) uiG[t.view] = t.grp; shownView = null; stageEl.scrollTop = 0; render(); renderSide(true); tipDone(); }
function tipDone() { if (S.tips.cur) S.tips.seen[S.tips.cur] = 1; S.tips.cur = null; shownG = null; save(); renderGuide(); }
function renderGuide() {
  const el = document.getElementById('guide'), G = S.guide; if (!el) return;
  const st = G.on && GUIDE[G.i], tip = !st && S.tips.cur && TIPS.find(x => x.id === S.tips.cur), key = st ? G.i + '|' + S.view : tip ? 'tip|' + tip.id : '';
  if (key === shownG) return; shownG = key;
  el.hidden = !st && !tip; if (!st && !tip) return;
  if (tip) { el.innerHTML = `<div class="ph"><h3>New <b>${esc(tip.title)}</b></h3><span><button class="btn mini" data-do="tipshow">Show me</button> <button class="btn mini" data-do="tipok">Got it</button></span></div><p>${esc(tip.text)}</p>`; return; }
  el.innerHTML = `<div class="ph"><h3>Guide <small class="dim">${G.i + 1}/${GUIDE.length}</small> <b>${esc(st.title)}</b></h3><span><button class="btn mini" data-do="guideshow">Show me</button> <button class="btn mini" data-do="guideskip" title="Hide the guide (restart it from Options)">Skip</button></span></div>
    <p>${esc(st.text)}</p>`;
}
function guideShow() {
  const st = GUIDE[S.guide.i]; if (!st) return;
  if (st.view === 'journal' && st.sel.includes('jtab')) S.guide.sawChal = 1;
  if (st.view && S.view !== st.view) { S.view = st.view; if (st.view === 'journal' && st.sel.includes('qstart')) uiJ = 'quests'; }
  if (st.tab) { S.tab = st.tab; renderSide(true); } else if (S.tab !== 'skills' && !st.view) S.tab = 'skills';
  stageEl.scrollTop = 0; render();
  setTimeout(() => { const t = document.querySelector(st.sel); if (t) { t.scrollIntoView({ block: 'center', behavior: 'smooth' }); t.classList.add('hint'); setTimeout(() => t.classList.remove('hint'), 4000); } }, 60);
}
// Back button: sub-pages (Market, Journal, Workers, Map, Prestige, Slayer) and any page opened from one get a Back button.
const SUBPAGES = new Set(['market', 'journal', 'workers', 'map', 'prestige', 'slayer', 'ledger']);
let navCur = null, navHist = [], navBack = false;
function navTrack() {
  if (S.view !== navCur) { if (navCur && !navBack && navHist[navHist.length - 1] !== navCur) { navHist.push(navCur); if (navHist.length > 12) navHist.shift(); } navBack = false; navCur = S.view; }
  const prev = navHist[navHist.length - 1], show = !!prev && (SUBPAGES.has(S.view) || SUBPAGES.has(prev)), host = stageEl.firstElementChild;
  let b = document.getElementById('navback');
  if (!show || !host) { if (b) b.remove(); return; }
  const label = `← ${SKILLS[prev] ? SKILLS[prev].name : prev === 'prestige' ? 'Rekindling' : prev[0].toUpperCase() + prev.slice(1)}`;
  if (!b || b.parentElement !== host) { if (b) b.remove(); b = document.createElement('button'); b.id = 'navback'; b.className = 'btn mini navback'; b.dataset.do = 'navback'; host.style.position = 'relative'; host.appendChild(b); }
  if (b.textContent !== label) { b.textContent = label; b.setAttribute('aria-label', `Back to ${label.slice(2)}`); }
}
function render() { dirty = false; renderHeader(); renderStage(); navTrack(); renderSide(); renderGuide(); }

// smooth action progress between ticks
function frame() {
  const b = document.getElementById('pbar');
  const fr = Math.min(1, Math.max(0, (Date.now() - lastTick) / TICK)), a = S.act, ac = b && a && findA(a.s, a.a);
  let f = null;
  if (ac && gatherAct(a.s, ac)) { const dur = rockDur(ac); if (a.hp != null) f = (dur - a.hp + fr * Math.min(a.hp, a.ld || 0)) / dur; else f = 0; }   // glide toward the next swing
  else if (ac && ac.ticks && !(a.p < 0)) {   // tick-based: count whole ticks in this cycle, so the bar fills exactly as the action lands
    const inc = Math.max(1e-6, SP * (a.s === 'smithing' ? strikeVal() : 1)), need = ac.pouch ? ac.ticks * (1 + MOULD.time * (pouchN() - 1)) : ac.ticks;
    const p0 = Math.min(a.p0 || 0, a.p), total = Math.max(1, Math.ceil((need - p0) / inc - 1e-9)), el = Math.round((a.p - p0) / inc);
    f = (el + fr) / total; }
  else if (ac) f = 0;
  if (f != null) { const w = (Math.max(0, Math.min(1, f)) * 100).toFixed(1) + '%'; if (b.style.width !== w) b.style.width = w; }
  requestAnimationFrame(frame);
}

/* ============ TOOLTIPS (hover, or long-press on touch) ============ */
const an = w => (/^[aeiou]/i.test(w) ? 'an ' : 'a ') + w;
const pct = c => c >= .1 ? `${Math.round(c * 100)}%` : `1 in ${fmt(Math.round(1 / c))}`;
const iq = (id, q) => `${itemSvg(id)}${esc(ITEMS[id].name)}${Array.isArray(q) ? ` ×${q[0]}–${q[1]}` : q > 1 ? ` ×${fmt(q)}` : ''}`;
function actInfo(s, ac) {
  const L = lvl(S.skills[s]), sp = speedOf(s), sec = (ac.strikes ? ac.ticks / strikeVal() : ac.ticks) * TICK / 1000 / sp, fc = failChance(ac, Math.max(L, ac.lv)), rows = [];
  rows.push(`<b>${esc(ac.name)}</b><span class="dim">${SKILLS[s].name} level ${ac.lv}${L < ac.lv ? ' (locked)' : ''}${SKILLS[s].tool ? ` · needs ${an(SKILLS[s].tool)} on your toolbelt` : ''}</span>`);
  if (ac.desc) rows.push(esc(ac.desc));
  const gsec = gatherAct(s, ac) && toolPower(s) ? rockDur(ac) / toolPower(s) * TICK / 1000 / sp : sec;
  rows.push(ac.heist ? 'A heist: search every room, open what you can, then escape with your sack for bonus xp. Better lockpicks, Athletics and Strength all help.' : ac.once ? `Takes ${gsec.toFixed(1)}s · ${fmt(ac.xp)} xp · built once` : ac.altar || ac.bonfire ? `Takes ${gsec.toFixed(1)}s · ${fmt(ac.xp)} xp · timed: each one adds ${minsText(Math.min(ac.altar ? ALTAR.max : BONFIRE_MAX, ac.altar || ac.bonfire))}, up to ${minsText(ac.altar ? ALTAR.max : BONFIRE_MAX)} in all` : `${gsec.toFixed(1)}s each · ${fmt(ac.xp)} xp · about ${fmt(Math.round(3600 / gsec * ac.xp * (1 - fc)))} xp/h`);
  if (ac.strikes) rows.push(`<span class="tl">Needs ${ac.strikes} hammer strikes. White-hot metal counts 2 a hit, hot 1, warm 0.75, cold 0.5. Reheating burns one charcoal.</span>`);
  if (gatherAct(s, ac)) { const nt = needTier(ac), ok = TOOLS.filter(id => ITEMS[id].tool.skill === s && toolTier(id) >= nt).sort((a, b) => ITEMS[a].tool.lv - ITEMS[b].tool.lv)[0];
    rows.push(`${GATHER[s].node} durability ${rockDur(ac)}; your ${SKILLS[s].tool} hits for about ${Math.round(toolPower(s) * sp)} a swing. Needs ${ok ? an(ITEMS[ok].name.toLowerCase()) : 'a tool'} or better. Watch for the ${GATHER[s].opp.toLowerCase()} for a triple hit.`); }
  if (ac.rat) rows.push(`<span class="tl">Uses rations worth ${ac.rat} a haul</span><span class="ti ${rationPts() < ac.rat ? 'no' : ''}">yours are worth ${fmt(rationPts())}</span>`);
  if (ac.in) rows.push(`<span class="tl">Uses</span>${Object.entries(ac.in).map(([id, q]) => `<span class="ti ${have(id) < q ? 'no' : ''}">${iq(id, q)} <i>(${fmt(have(id))})</i></span>`).join('')}`);
  const outs = Object.entries(ac.out || {}); if (outs.length) rows.push(`<span class="tl">Makes</span>${outs.map(([id, q]) => `<span class="ti">${iq(id, q)}</span>${itemEffects(id).map(x => `<span class="ieff">${x}</span>`).join('')}${ITEMS[id].slot && !itemEffects(id).length ? `<span class="ieff dim">${esc(statText(ITEMS[id].stats)) || 'No combat stats'}${Object.keys(ITEMS[id].req || {}).length ? ` · needs ${Object.entries(ITEMS[id].req).map(([k, v]) => `${SKILLS[k].name} ${v}`).join(', ')}` : ''}</span>` : ''}`).join('')}${ac.scale ? `<span class="dim">More per stone every ${ac.scale} levels</span>` : ''}`);
  if (ac.loot) { const tot = ac.loot.reduce((n, x) => n + x[1], 0); rows.push(`<span class="tl">Gives one of</span>${ac.loot.map(([id, w]) => `<span class="ti">${iq(id, 1)} <i>${Math.round(w / tot * 100)}%</i></span>`).join('')}`); }
  if (ac.rare && ac.rare.length) rows.push(`<span class="tl">Chance of</span>${ac.rare.map(([id, ch, q = 1]) => `<span class="ti">${iq(id, q)} <i>${pct(ch)}</i></span>`).join('')}`);
  if (ac.artefact) { const ar = AREAS.find(x => x.id === ac.artefact); rows.push(`Excavation ${Math.floor(archPct(ar) * 100)}%: a damaged artefact every ${fmt(archNeed(ar))} digs (${ar.finds.map(id => esc(AREAS.find(q => q.id === id).art)).join(' or ')}). A kind you found lately is half as likely.`); }
  if (fc > 0) rows.push(`<span class="fail">${Math.round(fc * 100)}% ${gatherAct(s, ac) ? 'chance to miss a swing' : 'chance to fail'}${ac.failOut ? ` (makes ${esc(ITEMS[Object.keys(ac.failOut)[0]].name.toLowerCase())})` : ''}${ac.stun ? `, then a ${(ac.stun * .6).toFixed(0)}s pause` : ''}${ac.failKeep ? '; nothing is used up' : ''}</span>`);
  if (ac.boost) rows.push(`<span class="good">Bonus: ${iq(ac.boost, 1)} ${ac.boostXp ? 'doubles the xp' : 'gives one extra'} (${fmt(have(ac.boost))} owned)</span>`);
  if (ac.once) rows.push(S.built[ac.id] ? '<span class="good">Built</span>' : 'One-time build.');
  if (ac.needBuilt) rows.push(`Needs: ${esc(findA(s, ac.needBuilt).name)}`);
  return rows.map(r => `<div>${r}</div>`).join('');
}
// which recipes use / make / are boosted by each item
const USED_IN = {}, MADE_BY = {}, BOOSTS = {}, NEEDED_BY = {};
for (const k of ORDER) for (const ac of SKILLS[k].actions) {
  for (const id in ac.in || {}) (USED_IN[id] = USED_IN[id] || []).push([k, ac]);
  for (const id in ac.out || {}) (MADE_BY[id] = MADE_BY[id] || []).push([k, ac]);
  if (ac.boost) (BOOSTS[ac.boost] = BOOSTS[ac.boost] || []).push([k, ac]);
  if (ac.needItem && !ac.guild) { const L = NEEDED_BY[ac.needItem] = NEEDED_BY[ac.needItem] || []; let e = L.find(x => x[0] === k && (x[1][0].spot || x[1][0].group) === (ac.spot || ac.group)); if (!e) L.push(e = [k, []]); e[1].push(ac); }
}
const recipeList = (l, n = 4) => l.slice(0, n).map(([k, ac]) => `${esc(ac.name)} <i>(${SKILLS[k].name} ${ac.lv})</i>`).join(', ') + (l.length > n ? `, and ${l.length - n} more` : '');
const statText = st => Object.entries(st || {}).filter(([, v]) => v).map(([k, v]) => `+${v} ${STATN[k] || k}`).join(', ');
// Tools: a clear "Tool" header and their stats. Belt tools (one per skill) and kit that only has to be in the bank.
function toolStats(id) {
  const it = ITEMS[id], s = it.tool.skill, sk = SKILLS[s], g = GATHER[s], on = S.belt[s] === id, rows = [];
  rows.push(`<span class="tl">Tool · ${esc(sk.name)} · toolbelt</span>`);
  const st = [];
  if (g) {
    const t = toolTier(id), pw = GATHER_TOOL.power(t), base = GATHER_TOOL.power(0);
    const work = sk.actions.filter(ac => gatherAct(s, ac) && !ac.guild && needTier(ac) <= t).sort((a, b) => b.lv - a.lv)[0];
    const next = sk.actions.filter(ac => gatherAct(s, ac) && !ac.guild && needTier(ac) > t).sort((a, b) => a.lv - b.lv)[0];
    const first = TOOLS.filter(x => ITEMS[x].tool.skill === s).sort((a, b) => ITEMS[a].tool.lv - ITEMS[b].tool.lv)[0];
    st.push(['Power', `${pw} per swing`], ['Speed', `×${(pw / base).toFixed(2)} vs. ${esc(ITEMS[first].name.toLowerCase())}`]);
    if (work) st.push(['Best it can work', `${esc(work.name)} (level ${work.lv})`]);
    if (next) st.push(['Too weak for', `${esc(next.name)} and up (level ${next.lv})`]);
  } else st.push(['Bonus', `+${Math.round(it.tool.bonus * 100)}% ${s === 'farming' ? 'harvest' : 'yield'}`]);
  st.push(['Needs', `<span class="${lvl(S.skills[s]) >= it.tool.lv ? '' : 'fail'}">${esc(sk.name)} ${it.tool.lv}</span>`], ['Status', on ? '<span class="good">On your toolbelt</span>' : 'In your bank: tap it to hang it on your toolbelt']);
  rows.push(`<div class="stats st1">${st.map(([k, v]) => `<span>${k}</span><b>${v}</b>`).join('')}</div>`);
  return rows;
}
// what an item does when used (shown in item tooltips and under "Makes" in recipe tooltips)
function itemEffects(id) {
  if (COMPOST[id]) { const K = COMPOST[id]; return [`<span class="good">Mixed in when you plant: +${Math.round((K.yield - 1) * 100)}% harvest, ${Math.round((1 - K.disease) * 100)}% less disease risk${K.grow ? `, grows ${Math.round(K.grow * 100)}% faster` : ''}${K.keep > 1 ? `, grown crops keep ${K.keep}× as long before rotting` : ''}. You get the bucket back.</span>`, K.add ? `Made in the compost bin: add ${Object.entries(K.add).map(([k, q]) => `${q} ${k === 'starlight' ? 'starlight' : ITEMS[k].name.toLowerCase()}`).join(', ')} to a bin of ${COMPOST[K.from].name.toLowerCase()} before it closes.` : 'Made in the compost bin from weeds, dead crops and vegetables.']; }
  const it = ITEMS[id], fx = [];
  if (it.fx) fx.push(`<span class="good">Drink: ${esc(it.fx.desc)}${it.fx.kind === 'cure' ? '' : ` (auto-drunk in ${it.fx.kind === 'skill' ? 'skilling' : it.fx.kind === 'both' ? 'fights and skilling' : 'fights'} if enabled)`}</span>`);
  if (it.incense) fx.push(`<span class="good">Light it (tap it in your bank): ${esc(it.incense.desc)} for 10 minutes. More sticks add time, up to an hour.</span>`);
  if (it.heal) fx.push(`<span class="good">Food: heals ${it.heal} hp (eaten automatically in fights)</span>`);
  { const rt = RATIONS.find(r => r[0] === id); if (rt) fx.push(`<span class="good">Voyage rations: counts as ${rt[2]} ${rt[2] > 1 ? "ship's rations" : 'on a voyage'} (${SKILLS.sailing.name}). The plainest rations are eaten first.</span>`); }
  if (it.hull) fx.push(`<span class="good">Mends ${it.hull} hull at sea, used automatically when your ship is below ${Math.round(SEA.kitAt * 100)}% (${SKILLS.sailing.name}).</span>`);
  if (it.fam) fx.push(`<span class="good">Summon: ${esc(it.fam.name)} for 30 minutes. ${esc(it.fam.desc)}. Needs ${SKILLS.summoning.name} ${it.fam.lv}.</span>`);
  if (BONE_IDS.has(id)) { const t = BONES.findIndex(b => b[0] === id); fx.push(`<span class="good">Bury: restores ${2 + t} prayer points. Offered automatically when you kill your god's enemies.</span>`); }
  if (id === 'lifeward') fx.push('<span class="good">Saves you from one knock-out, fully healing you.</span>');
  if (it.tool) fx.push(...toolStats(id));
  if (it.loot) { const tot = it.loot.reduce((n, x) => n + x[1], 0); fx.push(`<span class="tl">Open for one of${it.key ? ` (needs a ${esc(ITEMS[it.key].name.toLowerCase())})` : ''}</span>${it.loot.map(([lid, w, q]) => `<span class="ti">${iq(lid, q)} <i>${Math.round(w / tot * 1000) / 10}%</i></span>`).join('')}`); }
  if (BOOSTS[id]) fx.push(`<span class="good">Bonus item: used up for ${BOOSTS[id][0][1].boostXp ? 'double xp' : 'one extra product'} when you do ${recipeList(BOOSTS[id], 3)}</span>`);
  if (it.attune) fx.push(`<span class="good">Attunement: ${esc(statText(it.attune.stats))}. Fit it into worn gear with a free slot.</span>`);
  const pt = PORTENT.list.find(([pid]) => pid === id); if (pt) fx.push(`<span class="good">Kept in your bank: in a fight, when your health drops below ${PORTENT.at * 100}%, it breaks and heals ${pt[1] * 100}% of your health.</span>`);
  const spots = NEEDED_BY[id];   // fishing gear and other kit that opens up actions just by being in your bank
  if (spots) fx.push(`<span class="tl">Tool · ${esc(SKILLS[spots[0][0]].name)} gear · toolbelt</span>`, `<span class="good">${S.tkit[id] ? 'On your toolbelt' : 'Add it to your toolbelt (or keep it in your bank)'}: lets you ${spots.map(([k, acs]) => `${k === 'fishing' ? 'fish' : 'train ' + esc(SKILLS[k].name)} at ${esc(acs[0].spot || acs[0].group || 'its spot')}: ${acs.slice().sort((x, y) => x.lv - y.lv).map(ac => `${esc(ac.name.replace(/^\w+ /, ''))} (level ${ac.lv})`).join(', ')}`).join('; ')}. Your ${SKILLS.fishing.tool || 'tool'}'s power still sets how fast you catch.</span>`);
  if (CHARM_INFO[id]) fx.push(`<span class="good">${esc(CHARM_INFO[id][2])} Used in ${SKILLS.summoning.name} pouches.</span>`);
  return fx;
}
function itemInfo(id) {
  const it = ITEMS[id]; if (!it) return '';
  const rows = [`<b>${esc(it.name)}</b><span class="dim">${it.value ? `Sells for ${fmt(it.value)} gp` : 'Cannot be sold'}${id === 'coins' ? '' : ` · stack limit ${fmt(stackCap(id))}`}${have(id) ? ` · you have ${fmt(have(id))}` : ''}</span>`];
  if (it.ex && !it.fx && !it.incense && !it.fam && !it.attune && !it.tool) rows.push(esc(it.ex));
  if (MARKET_SET.has(id)) rows.push(`<span class="dim">Market price ${fmt(mPrice(id))} (${Math.round(MARKET.tax * 100)}% tax each way)</span>`);
  if (CLOG_IDS.has(id)) rows.push(`<span class="dim">Collection log: ${S.clog[id] ? `found ${fmt(S.clog[id])}` : 'not found yet'}</span>`);
  rows.push(...itemEffects(id));
  if (it.salv) rows.push(`<span class="dim">Destroy for ${esc(ITEMS[it.salv].name.toLowerCase())} (Tinkering)</span>`);
  // gear
  if (it.slot) {
    const reqs = Object.entries(it.req || {});
    const wcl = WCLASS[it.wclass], sp = wcl && WSPECIALS[wcl.spec];
    rows.push(`<span class="tl">${wcl ? wcl.name : it.slot === 'shield' ? 'Off-hand' : it.slot[0].toUpperCase() + it.slot.slice(1)}${it.twoHand ? ' · two-handed' : it.slot === 'weapon' ? ' · one-handed' : ''}${it.style ? ` · ${it.style}` : ''}</span>${esc(statText(it.stats)) || 'No combat stats'}`);
    if (it.slot === 'weapon') {
      const spd = it.speed || 4, tag = spd <= 3 ? 'Fast' : spd === 4 ? 'Average' : spd === 5 ? 'Slow' : 'Very slow';
      const st = [['Speed', `${tag} · every ${(spd * .6).toFixed(1)}s`], ['Damage type', esc(DMG_NAMES[it.dtype || (it.style === 'ranged' ? 'pierce' : it.style === 'magic' ? 'wind' : 'slash')] || '—') + (it.style === 'magic' ? ' (your spell\'s element)' : '')]];
      if (wcl && wcl.reach) st.push(['Reach', `${wcl.reach} free ${it.style === 'magic' ? 'cast' : it.style === 'ranged' ? 'shot' : 'hit'}${wcl.reach > 1 ? 's' : ''} as a fight starts`]);
      if (wcl && wcl.crit) st.push(['Critical', `+${wcl.crit}% chance`]);
      if (wcl && wcl.dmg) st.push(['Power', `+${Math.round(wcl.dmg * 100)}% damage`]);
      if (wcl && wcl.bleed) st.push(['Bleed', `${Math.round(wcl.bleed * 100)}% chance per hit`]);
      if (wcl && wcl.pen) st.push(['Armour', `ignores ${Math.round(wcl.pen * 100)}% of defence`]);
      if (wcl && wcl.stunCh) st.push(['Stun', `${Math.round(wcl.stunCh * 100)}% chance per hit`]);
      if (wcl && wcl.off) st.push(['Dual wield', 'can go in your off-hand (adds half its accuracy and strength)']);
      if (sp) st.push(['Special', `<b>${esc(sp.name)}</b> (${sp.stam} stamina, ${(sp.cd * .6).toFixed(0)}s cooldown): ${esc(sp.desc)}`]);
      rows.push(`<div class="stats st1">${st.map(([k, v]) => `<span>${k}</span><span>${v}</span>`).join('')}</div>${wcl ? `<span class="dim">${esc(wcl.desc)}</span>` : ''}`);
    }
    if (reqs.length) rows.push(reqs.map(([k, v]) => `<span class="${Lv(k) >= v ? '' : 'fail'}">Needs ${SKILLS[k].name} ${v}</span>`).join(' · '));
    const sl = ATTUNE_SLOTS(it); if (sl) rows.push(`Attunement slots: ${(S.att[id] || []).length}/${sl}${(S.att[id] || []).length ? ` (${S.att[id].map(a => esc(ITEMS[a].name)).join(', ')})` : ''}`);
  }
  if (USED_IN[id]) rows.push(`<span class="tl">Used in</span>${recipeList(USED_IN[id])}`);
  if (MADE_BY[id]) rows.push(`<span class="tl">Made by</span>${recipeList(MADE_BY[id], 3)}`);
  return rows.map(r => `<div>${r}</div>`).join('');
}
function monInfo(m) {
  const g = GOD[S.pray.god], rows = [`<b>${esc(m.name)}</b><span class="dim">Level ${m.lv} · ${m.hp} hp · max hit ${m.max} · attacks every ${(m.speed * .6).toFixed(1)}s</span>`];
  if (m.attrs.length) rows.push(`${m.attrs.map(k => ATTRS[k].name).join(', ')}. ${m.weak.length ? `Weak to ${m.weak.map(x => DMG_NAMES[x]).join(', ')}. ` : ''}${m.resist.length ? `Resists ${m.resist.map(x => DMG_NAMES[x]).join(', ')}.` : ''}`);
  if (m.dots.length) rows.push(`<span class="fail">Can inflict ${m.dots.map(d => DOTS[d].name.toLowerCase()).join(', ')}</span>`);
  rows.push(`<span class="tl">Always</span>${m.always.map(([id, q]) => `<span class="ti">${iq(id, q)}</span>`).join('')}<span class="ti">${iq('coins', m.coins)}</span>`);
  rows.push(`<span class="tl">Chance of</span>${m.drops.map(([id, ch, q = 1]) => `<span class="ti">${iq(id, q)} <i>${pct(ch)}</i></span>`).join('')}`);
  rows.push(`Faction: ${FACTIONS[m.faction]}${g && g.enemy === m.faction ? ` · <span class="good">${esc(g.short)}'s enemy: bones are offered for you</span>` : ''}`);
  if (m.bounty) rows.push(`Needs ${SKILLS.slayer.name} ${m.bounty}`);
  return rows.map(r => `<div>${r}</div>`).join('');
}
function skillInfo(k) {
  const sk = SKILLS[k], x = S.skills[k], L = lvl(x), acts = sk.actions, open = acts.filter(a => a.lv <= L).length, next = acts.filter(a => a.lv > L).map(a => a.lv).sort((a, b) => a - b)[0];
  const rows = [`<b>${sk.name}</b><span class="dim">Level ${L} · ${fmt(Math.floor(x))} total xp${L < MAXLV ? ` · ${fmt(Math.ceil(XP[L + 1] - x))} to level ${L + 1}` : ''}</span>`];
  if (S.tgt[k]) rows.push(`<span class="good">Target ${tgtName(k)}: ${fmt(Math.ceil(Math.max(0, tgtXp(k) - x)))} xp to go</span>`);
  if (SKILL_DESC[k]) rows.push(esc(SKILL_DESC[k]));
  if (acts.length) rows.push(`<span class="dim">${open} of ${acts.length} training methods unlocked${next ? ` · next at level ${next}${(() => { const n = acts.find(a => a.lv === next); return n ? ` (${esc(n.name)})` : ''; })()}` : ''}</span>`);
  else if (sk.combat) rows.push('<span class="dim">Trained by fighting on the Combat screen.</span>');
  const mine = skillLvInfo(k); if (mine.length) rows.push(`<b class="tl">Your level gives</b>${mine.map(x => `<span class="ieff">${x}</span>`).join('')}`);
  const bon = perkList(k).filter(x => !mine.some(m => m.includes(x))); if (bon.length) rows.push(`<b class="tl">Bonuses now</b>${bon.map(x => `<span class="ieff good">${esc(x)}</span>`).join('')}`);
  return rows.map(r => `<div>${r}</div>`).join('');
}
const tipEl = document.createElement('div'); tipEl.className = 'tip'; tipEl.setAttribute('role', 'tooltip'); tipEl.hidden = true; document.body.appendChild(tipEl);
function tipFor(el) {
  const it = el.closest('[data-item]'), bk = el.closest('[data-bank]'), iv = el.closest('[data-inv]'), sl = el.closest('[data-slot]'), bt = el.closest('[data-belt]');
  if (it) return itemInfo(it.dataset.item);
  const abx = el.closest('[data-ab]'); if (abx && ABIL[abx.dataset.ab]) return abilInfo(abx.dataset.ab);
  { const thx = el.closest('[data-thr]'); if (thx && KITS[thx.dataset.thr]) return threadInfo(thx.dataset.thr); }
  if (bk) return itemInfo(bk.dataset.bank);
  if (sl) { const x = S.equip[sl.dataset.slot]; return x ? itemInfo(x.id) : ''; }
  if (bt) { const x = S.belt[bt.dataset.belt]; return x ? itemInfo(x) : ''; }
  const kt = el.dataset && el.dataset.kit; if (kt) return itemInfo(kt);
  const a = el.closest('[data-act]'), m = el.closest('[data-mon]'), k = el.closest('[data-skill]');
  if (a) { const s = S.view === 'combat' ? null : S.view, ac = s && findA(s, a.dataset.act); return ac ? actInfo(s, ac) : ''; }
  if (m) return MON[m.dataset.mon] ? monInfo(MON[m.dataset.mon]) : '';
  if (k) return skillInfo(k.dataset.skill);
  return '';
}
function showTip(el, x, y) {
  const h = tipFor(el); if (!h) return hideTip();
  tipEl.innerHTML = h; tipEl.hidden = false;
  const r = tipEl.getBoundingClientRect();
  tipEl.style.left = Math.max(6, Math.min(x + 14, innerWidth - r.width - 6)) + 'px';
  tipEl.style.top = Math.max(6, y + 18 + r.height > innerHeight ? y - r.height - 12 : y + 18) + 'px';
}
function hideTip() { tipEl.hidden = true; }
let tipTarget = null, pressTimer = 0, pressShown = false, lastTouch = 0;
document.addEventListener('mousemove', ev => {
  // phones send a fake mouse move after every tap (Safari can't flag it): only real mice show hover tooltips
  if ((ev.sourceCapabilities && ev.sourceCapabilities.firesTouchEvents) || Date.now() - lastTouch < 1000) return;
  const el = ev.target.closest && ev.target.closest('[data-ab],[data-thr],[data-item],[data-bank],[data-inv],[data-slot],[data-belt],[data-kit],[data-act],[data-mon],[data-skill]');
  if (!el) { if (tipTarget) { tipTarget = null; hideTip(); } return; }
  tipTarget = el; showTip(el, ev.clientX, ev.clientY);
});
document.addEventListener('touchstart', ev => {
  lastTouch = Date.now();
  const el = ev.target.closest && ev.target.closest('[data-ab],[data-thr],[data-item],[data-bank],[data-inv],[data-slot],[data-belt],[data-kit],[data-act],[data-mon],[data-skill]'); if (!el) return;
  const t = ev.touches[0]; clearTimeout(pressTimer);
  pressTimer = setTimeout(() => { pressShown = true; showTip(el, t.clientX, t.clientY - 60); setTimeout(hideTip, 4000); }, 450);
}, { passive: true });
document.addEventListener('touchend', () => { clearTimeout(pressTimer); lastTouch = Date.now(); }, { passive: true });
document.addEventListener('touchmove', () => clearTimeout(pressTimer), { passive: true });
document.addEventListener('click', ev => { if (pressShown) { pressShown = false; ev.stopPropagation(); ev.preventDefault(); } }, true);
document.addEventListener('scroll', hideTip, true);

/* ============ EFFECTS & DIALOGS ============ */
const fx = document.getElementById('fx');
function xpDrop(sk, amt) {
  if (S.view !== sk && !(S.view === 'combat' && SKILLS[sk].combat)) return;
  const hero = stageEl.querySelector('.hero'); if (!hero) return;
  const d = document.createElement('div'); d.className = 'drop'; d.innerHTML = svg(SKICON[sk]) + '<span></span>';
  d.lastChild.textContent = '+' + fmt(amt); hero.appendChild(d); setTimeout(() => d.remove(), 1500);
}
function splat(n, who, kind = '') {
  if (who === 'mon' && n > 0) sfx(kind.includes('crit') ? 'crit' : 'hit'); else if (who === 'you' && n > 0 && kind !== 'heal') sfx('hurt');
  const dt = kind.startsWith('dot-') ? kind.slice(4) : null;
  feedAdd(dt && DOTS[dt] ? (who === 'mon' ? `${DOTS[dt].name}: the enemy takes ${n}` : `${DOTS[dt].name}: you take ${n}`) : who === 'mon' ? (n > 0 ? `You hit for ${n}${kind.includes('crit') ? ', a critical hit' : ''}` : 'You miss') : kind === 'heal' ? `You heal ${n}` : n > 0 ? `You are hit for ${n}` : 'The enemy misses', who === 'mon' ? (n > 0 ? 'gain' : 'dim') : kind === 'heal' ? 'good' : n > 0 ? 'fail' : 'dim');
  if (quiet || (S.view !== 'combat' && S.view !== 'dungeoneering')) return;
  // the number pops over whoever was hit: your portrait or the targeted enemy's
  const tgt = stageEl.querySelector(who === 'mon' ? '.duel .foe.tgt .pi, .duel .foe .pi' : '.duel .cbox .pface, .duel .cbox'), hero = stageEl.querySelector('.hero'); if (!tgt && !hero) return;
  const d = document.createElement('div'); d.className = `splat ${who} ${n ? 'hit' : 'miss'} ${kind}`; d.textContent = n;
  if (dt && DOTS[dt]) d.style.background = DOTS[dt].color;
  if (tgt) { const r = tgt.getBoundingClientRect(), sr = stageEl.getBoundingClientRect(); d.style.left = (r.left - sr.left + stageEl.scrollLeft + Math.min(r.width, 60) * (.3 + Math.random() * .5)) + 'px'; d.style.top = (r.top - sr.top + stageEl.scrollTop + 4 + Math.random() * 10) + 'px'; d.style.zIndex = 8; stageEl.appendChild(d); }
  else { d.style.left = (who === 'mon' ? 48 + Math.random() * 8 : 10 + Math.random() * 6) + '%'; hero.appendChild(d); }
  setTimeout(() => d.remove(), 900);
}
// everything a skill unlocks between levels b (exclusive) and a (inclusive), as short labels
function unlocksAt(sk, b, a) {
  const inR = lv => lv > b && lv <= a, out = [];
  for (const x of SKILLS[sk].actions.concat(SKILLS[sk].extraUnlocks || [])) if (inR(x.lv) && !x.guild) out.push(x.name);
  if (SKILLS[sk].actions.some(x => x.guild) && inR(GUILD.lv)) out.push(`the ${SKILLS[sk].actions.find(x => x.guild).group}`);
  if (sk === 'prayer') { for (const p of PRAYERS) if (inR(p.lv)) out.push(`prayer: ${p.name}`); if (inR(63)) out.push('a fourth active prayer'); }
  if (sk === 'magic') for (const s of SPELLS) if (inR(s.lv)) out.push(`spell: ${s.name}`);
  for (const x of ABILITIES) if (x.skill === sk && inR(x.lv)) out.push(`ability: ${x.name}`);
  if (sk === 'slayer') for (const m of MONSTERS) if (m.bounty && inR(m.bounty)) out.push(`slayer creature: ${m.name}`);
  if (sk === 'summoning') FAM_SLOTS.forEach((lv, i) => { if (i && inR(lv)) out.push(`${i + 1} familiars out at once`); });
  if (sk === 'summoning') for (const id in ITEMS) if (ITEMS[id].fam && inR(ITEMS[id].fam.lv) && !out.some(o => o.includes(ITEMS[id].fam.name))) out.push(`familiar: ${ITEMS[id].fam.name}`);
  const gear = Object.keys(ITEMS).filter(id => ITEMS[id].req && inR(ITEMS[id].req[sk] || 0) && !ITEMS[id].upgrade && !ITEMS[id].tool);
  if (gear.length) out.push(gear.length <= 3 ? `gear: ${gear.map(id => ITEMS[id].name).join(', ')}` : `${gear.length} new pieces of gear (${ITEMS[gear[0]].name} and more)`);
  for (const id of TOOLS) if (ITEMS[id].tool.skill === sk && inR(ITEMS[id].tool.lv)) out.push(`tool: ${ITEMS[id].name}`);
  if (sk === 'agility') out.push(`all skills ${(agiBonus() * 100).toFixed(1)}% faster`);
  if (a >= MAXLV && b < MAXLV) out.push(`the ${SKILLS[sk].name} skill cape`);
  return [...new Set(out)];
}
function levelBanner(sk, L, un = []) {
  const d = document.createElement('div'); d.className = 'lvup';
  d.innerHTML = `<h2>Congratulations!</h2><p>${esc(`You've reached ${SKILLS[sk].name} level ${L}.`)}</p>${un.length ? `<div class="lvun"><b>Unlocked</b>${un.slice(0, 6).map(x => `<span>${esc(x[0].toUpperCase() + x.slice(1))}</span>`).join('')}${un.length > 6 ? `<span>and ${un.length - 6} more (see the chat log)</span>` : ''}</div>` : ''}`;
  if (un.length) d.style.animationDuration = '5.5s';
  fx.appendChild(d); setTimeout(() => d.remove(), un.length ? 5600 : 3300);
}
function closeMenu() { document.querySelector('.menu')?.remove(); }
function menu(x, y, opts) {
  closeMenu(); hideTip(); tipTarget = null;
  const m = document.createElement('div'); m.className = 'menu'; m.setAttribute('role', 'menu');
  m.innerHTML = '<header>Choose Option</header>' + opts.map((o, i) => `<button role="menuitem" data-mi="${i}">${esc(o[0])}${o[1] ? ' <em>' + esc(o[1]) + '</em>' : ''}</button>`).join('') + '<button role="menuitem" data-mi="c">Cancel</button>';
  fx.appendChild(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(4, Math.min(x - r.width / 2, innerWidth - r.width - 4)) + 'px';
  m.style.top = Math.max(4, Math.min(y - 12, innerHeight - r.height - 4)) + 'px';
  m.onclick = e => { const b = e.target.closest('[data-mi]'); if (!b) return; e.stopPropagation(); closeMenu(); if (b.dataset.mi !== 'c') { opts[+b.dataset.mi][2](); save(); render(); } };
  m.querySelector('button').focus();
}
function awayModal(r, title = 'Welcome back') {
  if (!r || (!r.xp.length && !r.items.length)) return;
  if (r.ms < 60000) return;   // back within a minute: nothing worth a window (the log still shows it)
  const mins = Math.round(r.ms / 60000), dur = mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;
  const d = document.createElement('div'); d.className = 'modal';
  d.innerHTML = `<div class="panel" role="dialog" aria-modal="true" aria-label="${title}"><h2>${title}</h2><p>You were away for ${dur}. Here's what you got done:</p><ul>
    ${r.xp.map(([k, x, up]) => `<li>${svg(SKICON[k])}<span><b>+${fmt(Math.floor(x))}</b> ${SKILLS[k].name} xp${up ? ` · <b>+${up}</b> level${up > 1 ? 's' : ''}` : ''}</span></li>`).join('')}
    ${r.items.map(([id, q]) => `<li>${itemSvg(id)}<span><b>${q > 0 ? '+' : ''}${fmt(q)}</b> ${esc(ITEMS[id].name)}</span></li>`).join('')}</ul>
    ${r.lost && r.lost.length ? `<p style="color:var(--red)">No room in your bank for: ${r.lost.map(([id, q]) => `${fmt(q)} × ${esc(ITEMS[id].name)}`).join(', ')}.</p>` : ''}${r.stopped ? `<p style="color:var(--red)">${esc(r.stopped)}</p>` : ''}<button class="btn" data-do="closemodal">Continue</button></div>`;
  fx.appendChild(d); d.querySelector('button').focus();
}

/* ============ INPUT ============ */
const enc = o => btoa(unescape(encodeURIComponent(JSON.stringify(o))));
const dec = s => JSON.parse(decodeURIComponent(escape(atob(s.trim()))));
// Save codes v2: the save as JSON, deflate-compressed, in URL-safe base64, prefixed "RS2." (about a tenth of the old length).
// Old codes (plain base64 JSON) still import. Falls back to the old format where the browser can't compress.
const b64u = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), ch => ch.charCodeAt(0)); };
async function packSave(o) {
  if (typeof CompressionStream === 'undefined') return enc(o);
  const st = new Blob([JSON.stringify(o)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return 'RS2.' + b64u(new Uint8Array(await new Response(st).arrayBuffer()));
}
async function unpackSave(code) {
  const s = String(code).replace(/\s+/g, '');
  if (!s.startsWith('RS2.')) return dec(s);
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot read compressed save codes.');
  const st = new Blob([unb64u(s.slice(4))]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return JSON.parse(await new Response(st).text());
}
let resetArmed = 0;
function mnavSync() { const open = document.body.classList.contains('sheet'); document.querySelectorAll('[data-sheet]').forEach(b => b.setAttribute('aria-pressed', open && b.dataset.sheet === S.tab)); document.querySelectorAll('.mnav [data-view]').forEach(b => b.setAttribute('aria-pressed', !open && S.view === b.dataset.view)); }
function reboot(m) { lastTick = Date.now(); shownView = shownTab = null; refreshSpeed(); save(); render(); renderSide(true); msg(m, 'sys'); }
let btArmed = 0;
document.addEventListener('change', e => {
  if (e.target.id === 'btname' && S.btabs[S.btab - 1]) { S.btabs[S.btab - 1].n = e.target.value.trim().slice(0, 16) || 'Tab'; save(); setTimeout(() => renderSide(true), 0); return; }
  if (e.target.id === 'savefile' && e.target.files[0]) { const f = e.target.files[0], info = document.getElementById('saveinfo'); f.text().then(unpackSave).then(o => { S = merge(o); reboot('Save file loaded.'); }).catch(() => { if (info) info.textContent = "That file isn't a Runestone save."; }); return; }
  if (e.target.id === 'alchsel') { S.alch = e.target.value || null; save(); render(); return; }
});
// abilities and targets act on press: the fight panel redraws every tick, which would swallow a slow click
document.addEventListener('pointerdown', e => {
  if (e.button > 0) return;
  const ab = e.target.closest('[data-abil]'); if (ab) { e.preventDefault(); useAbility(ab.dataset.abil); return; }
  const tg = e.target.closest('[data-tgt]'); if (tg && inFight()) { e.preventDefault(); S.act.tgt = +tg.dataset.tgt; render(); }
});
document.addEventListener('keydown', e => {
  if (!inFight() || e.target.closest('input,textarea') || !/^[1-7]$/.test(e.key)) return;
  const id = S.bar[+e.key - 1]; if (id && ABIL[id].type === 'active') useAbility(id);
});
document.addEventListener('click', e => {
  const t = e.target;
  if (!t.closest('.menu')) closeMenu();
  const tab = t.closest('[data-tab]');
  if (tab) { S.tab = tab.dataset.tab; renderSide(true); save(); return; }
  const rg = t.closest('[data-region]'); if (rg) { uiMapSel = rg.dataset.region; render(); return; }
  const tv = t.closest('[data-travel]'); if (tv) { travel(tv.dataset.travel); save(); render(); return; }
  const tlp = t.closest('[data-tele]'); if (tlp) { if (tlp.getAttribute('aria-disabled') === 'true') msg(teleWhy(tlp.dataset.tele), 'warn'); else teleport(tlp.dataset.tele); save(); render(); return; }
  const dvp = t.closest('[data-dvpace]'); if (dvp) { if (DELVE.pace[dvp.dataset.dvpace]) S.dv.pace = dvp.dataset.dvpace; save(); render(); return; }
  const dvd = t.closest('[data-dvdeep]'); if (dvd) { const j = +dvd.dataset.dvdeep; if (canDeep(j)) { if (S.dv.deep[j]) delete S.dv.deep[j]; else S.dv.deep[j] = 1; } save(); render(); return; }
  const dbx = t.closest('[data-dbox]'); if (dbx) { S.dbox.auto = dbx.dataset.dbox; save(); render(); return; }
  const gcb = t.closest('[data-gcat]'); if (gcb) { const k = gcb.dataset.gk, C = TABCAT[k], L = lvl(S.skills[k]), gs = [...new Set(SKILLS[k].actions.map(a => a.group || ''))].filter(g => C(g) === gcb.dataset.gcat), cur = S.act && S.act.s === k && findA(k, S.act.a);
    uiG[k] = (cur && gs.includes(cur.group || '') ? cur.group : gs.filter(g => SKILLS[k].actions.some(a => (a.group || '') === g && L >= a.lv)).pop()) || gs[0]; shownView = null; render(); return; }
  const grpB = t.closest('[data-grp]'); if (grpB) { uiG[grpB.dataset.gk || S.view] = grpB.dataset.grp; shownView = null; render(); stageEl.scrollTop = 0; return; }
  const sk = t.closest('[data-skill]');
  if (sk) { stageEl.scrollTop = 0; S.view = sk.dataset.skill === 'slayer' ? 'slayer' : SKILLS[sk.dataset.skill].combat && !SKILLS[sk.dataset.skill].actions.length ? 'combat' : sk.dataset.skill; render(); save(); if (innerWidth < 900) { document.body.classList.remove('sheet'); mnavSync(); scrollTo({ top: 0 }); } return; }
  const act = t.closest('[data-act]');
  if (act) {
    if (uiQ) { const s = S.view, id = act.dataset.act, ac = findA(s, id); if (!ac) return;
      if (S.queue.length >= QMAX) { msg(`Your queue is full (${QMAX} tasks).`, 'warn'); return; }
      menu(e.clientX, e.clientY, [10, 100, 1000, 0].map(n => [n ? `Queue × ${fmt(n)}` : 'Queue until out', ac.name, () => { S.queue.push({ s, a: id, n }); S.st.queued = (S.st.queued || 0) + 1; if (!S.act) S.qHold = 0; msg(`Added to queue: ${ac.name}${n ? ` × ${fmt(n)}` : ''}.`, 'sys'); renderSide(true); }]));
      return; }
    if (S.view === 'sailing' && /^voyage/.test(act.dataset.act)) { if (atSea()) msg('Your ship is at sea. Choose a new destination once you are back in port.', 'warn'); else { S.sea.dest = act.dataset.act; msg(`Destination set: ${findA('sailing', act.dataset.act).place}. Tap Set sail when you're ready.`, 'sys'); } save(); render(); return; }
    const sv = act.dataset.skillAct || S.view, on = S.act && S.act.s === sv && S.act.a === act.dataset.act;
    if (on) { stop(); if (S.queue.length) S.qHold = 1; msg(`You stop what you were doing.${S.queue.length ? ' Your queue is paused.' : ''}`, 'sys'); render(); renderSide(true); } else start(sv, act.dataset.act); save(); return; }
  const pr = t.closest('[data-prayer]'); if (pr) { togglePrayer(pr.dataset.prayer); save(); render(); return; }
  const frn = t.closest('[data-famrenew]'); if (frn) { renewFamiliar(frn.dataset.famrenew); save(); render(); return; }
  const fdm = t.closest('[data-famdismiss]'); if (fdm) { dismissFamiliar(fdm.dataset.famdismiss); save(); render(); return; }
  const rmr = t.closest('[data-rmroom]'); if (rmr) { if (rmr.dataset.armed && Date.now() - rmr.dataset.armed < 4000) { removeRoom(rmr.dataset.rmroom); save(); render(); } else { rmr.dataset.armed = Date.now(); rmr.textContent = 'Tap again: destroys its furnishings'; } return; }
  const cpr = t.closest('[data-cpray]'); if (cpr) { flickPrayer(cpr.dataset.cpray); dirty = true; render(); return; }
  const gd = t.closest('[data-god]'); if (gd) { S.pray.god = gd.dataset.god; msg(`You pledge yourself to ${GOD[S.pray.god].name}.`, 'lvl'); save(); render(); return; }
  const shp = t.closest('[data-ship]'); if (shp) { S.sea.ship = shp.dataset.ship; processFleet(Date.now()); refreshSpeed(); save(); render(); return; }
  const rpb = t.closest('[data-repair]'); if (rpb) { if (atSea() && S.act.ship === rpb.dataset.repair) msg('That ship is still on its way home.', 'warn'); else repairShip(rpb.dataset.repair); save(); render(); return; }
  const pst = t.closest('[data-potset]');
  if (pst) { const id = pst.dataset.pot, k = pst.dataset.potset; if (ITEMS[id] && ITEMS[id].fx) { const c = potCfg(id);
      if (k === 'c') c.c = c.c === 1 ? 2 : c.c === 2 ? 0 : 1; else if (k === 's') c.s = c.s ? 0 : 1; else if (k === 'keep') c.keep = POT_KEEP[(POT_KEEP.indexOf(c.keep) + 1) % POT_KEEP.length];
      S.potcfg[id] = c; } save(); render(); return; }
  const fst = t.closest('[data-foodset]');
  if (fst) { const id = fst.dataset.food, k = fst.dataset.foodset; if (ITEMS[id] && ITEMS[id].heal) { const c = foodCfg(id);
      if (k === 'c') c.c = c.c === 1 ? 2 : c.c === 2 ? 0 : 1; else if (k === 'keep') c.keep = POT_KEEP[(POT_KEEP.indexOf(c.keep) + 1) % POT_KEEP.length];
      S.foodcfg[id] = c; } save(); render(); return; }
  const fop = t.closest('[data-foodopt]');
  if (fop) { const F = S.foodOpt; if (fop.dataset.foodopt === 'at') F.at = FOOD_AT[(FOOD_AT.indexOf(F.at) + 1) % FOOD_AT.length]; else F.order = F.order === 'small' ? 'big' : 'small'; save(); render(); return; }
  const fet = t.closest('[data-foodeat]');
  if (fet) { const id = fet.dataset.foodeat; if (have(id) > 0 && S.cb.hp < maxHp()) { take(id, 1); S.cb.hp = Math.min(maxHp(), S.cb.hp + ITEMS[id].heal); sfx('eat'); msg(`You eat the ${ITEMS[id].name.toLowerCase()}.`, 'sys'); } save(); render(); return; }
  const pdk = t.closest('[data-potdrink]'); if (pdk) { if (pdk.getAttribute('aria-disabled') !== 'true') drink(pdk.dataset.potdrink); save(); render(); return; }
  const sor = t.closest('[data-seaorder]'); if (sor) { if (SEA.orders[sor.dataset.seaorder]) S.sea.order = sor.dataset.seaorder; save(); render(); return; }
  const fitb = t.closest('[data-fit]'); if (fitb) { buyFit(fitb.dataset.fs, fitb.dataset.fit); save(); render(); return; }
  const opb = t.closest('[data-outpost]'); if (opb) { buildOutpost(+opb.dataset.outpost); save(); render(); return; }
  const flb = t.closest('[data-fleet]');
  if (flb) {
    const id = flb.dataset.fs, op = flb.dataset.fleet; if (!S.built[id] || id === activeShip()) return;
    const r = runOf(id), L = lvl(S.skills.sailing);
    if (op === 'go') { if (r.on) { r.on = 0; msg(`You recall your ${shipName(id)}. It comes home empty.`, 'sys'); } else { const why = fleetSend(id); if (why) msg(why, 'warn'); else msg(`Your ${shipName(id)} sets out for ${findA('sailing', r.dest).place} under ${captainOf(id).name}.`, 'sys'); } save(); render(); return; }
    if (r.on) return msg('Recall the ship before changing its orders.', 'warn');
    if (op === 'dest') menu(e.clientX, e.clientY, SKILLS.sailing.actions.filter(x => x.tier != null && L >= x.lv && SHIP_IDS.indexOf(id) >= SHIP_IDS.indexOf(x.needBuilt)).map(x => ['Sail to', `${x.place} (level ${x.lv})`, () => { r.dest = x.id; save(); render(); }]));
    if (op === 'cap') { const free = S.sea.crews.filter(c => !c.ship || c.ship === id);
      menu(e.clientX, e.clientY, free.map(c => [c.ship === id ? 'Keep' : 'Make captain', `${c.name} (seamanship ${c.sail}${c.pay.type === 'share' ? `, ${Math.round(c.pay.amt * 100)}% share` : ''})`, () => { for (const x of S.sea.crews) if (x.ship === id) delete x.ship; c.ship = id; refreshSpeed(); save(); render(); }]).concat(captainOf(id) ? [['Remove', 'the captain', () => { for (const x of S.sea.crews) if (x.ship === id) delete x.ship; refreshSpeed(); save(); render(); }]] : free.length ? [] : [['No crews', 'free: hire one at the tavern', () => {}]])); }
    return;
  }
  const blt = t.closest('[data-belt]');
  const kt = t.closest('[data-kit]'); if (kt) { const id = kt.dataset.kit, n = ITEMS[id].name; if (!S.tkit[id]) return msg(have(id) ? `Tap the ${n.toLowerCase()} in your bank and choose Add to toolbelt.` : `You don't have a ${n.toLowerCase()} yet.`, 'sys'); menu(e.clientX, e.clientY, [['Take off', n, () => unbeltKit(id)], ['Examine', n, () => examine(id)]]); return; }
  if (blt) { const id = S.belt[blt.dataset.belt]; if (!id) return msg(`No ${SKILLS[blt.dataset.belt].tool || 'tool'} on your belt. Tap one in your bank to hang it here.`, 'sys'); menu(e.clientX, e.clientY, [['Remove', ITEMS[id].name, () => unbelt(blt.dataset.belt)], ['Examine', ITEMS[id].name, () => examine(id)]]); return; }
  const dsm = t.closest('[data-dismiss]'); if (dsm) { if (atSea()) msg('You can only change crews in port.', 'warn'); else dismissCrew(+dsm.dataset.dismiss); save(); render(); return; }
  const hire = t.closest('[data-hire]'); if (hire) { hireCrew(+hire.dataset.hire); save(); render(); return; }
  const rel = t.closest('[data-release]'); if (rel) { const r = S.sea.isl.splice(+rel.dataset.release, 1)[0]; if (r) msg(`You give up your claim on ${r.name}.`, 'sys'); save(); render(); return; }
  const clm = t.closest('[data-claim]');
  if (clm) {
    const fi = +clm.dataset.claim;
    if (S.sea.isl.length < SEA.maxIslands) { claimIsland(fi); save(); render(); return; }
    menu(e.clientX, e.clientY, S.sea.isl.map((isl, i) => ['Release', `${isl.name} (${ISLAND_KINDS[isl.k].kind.toLowerCase()}, tier ${isl.t + 1})`, () => claimIsland(fi, i)]));
    msg(`You already own ${SEA.maxIslands} islands. Pick one to release for ${S.sea.found[fi].name}.`, 'sys'); return;
  }
  const klb = t.closest('[data-batch]');
  if (klb) { const B = BATCH[klb.dataset.batch], i = +klb.dataset.i, v = B && S[B.key][i]; if (!B) return;
    if (v && v.r <= Date.now()) { bCollect(B, i); save(); render(); return; }
    if (v) { const ac = findA(B.skill, v.a); menu(e.clientX, e.clientY, [[`Empty the ${B.noun}`, `get the materials back (${v.n} × ${ac.name.toLowerCase()})`, () => { for (const [id, q] of Object.entries(ac.in)) give(id, q * v.n); S[B.key][i] = null; msg(`You rake out the ${B.noun}.`, 'sys'); save(); render(); }]]); return; }
    const opts = bActs(B).filter(ac => bMax(B, ac) > 0).reverse().map(ac => [B.verb, `${bMax(B, ac)} × ${ac.name} (${dur(bMs(B, ac, bMax(B, ac)))})`, () => { bFill(B, i, ac.id); msg(`You load ${B.noun} ${i + 1}.`, 'sys'); save(); render(); }]);
    if (!opts.length) msg(`You have nothing to load. The ${B.noun} takes ${B.takes}.`, 'warn'); else menu(e.clientX, e.clientY, opts);
    return; }
  const ldr = t.closest('[data-ledr]'); if (ldr) { uiLed.range = +ldr.dataset.ledr; renderLedger.t = 0; render(); return; }
  const clb = t.closest('[data-clue]'); if (clb) { clueDo(+clb.dataset.clue, clb.dataset.cdo); save(); render(); return; }
  const gmb = t.closest('[data-gm]'); if (gmb) { gmBuy(gmb.dataset.gm); save(); render(); return; }
  const mcb = t.closest('[data-mach]'); if (mcb) { processMach(Date.now()); machMenu(mcb.dataset.mach, e.clientX, e.clientY); return; }
  const bpr = t.closest('[data-bpres]'); if (bpr) { bpResearch(bpr.dataset.bpres); save(); render(); return; }
  const rgb = t.closest('[data-regi]'); if (rgb) { if (S.regi.laps[rgb.dataset.regi] != null) S.regi.cur = rgb.dataset.regi; save(); render(); return; }
  const elb = t.closest('[data-elite]'); if (elb) { const id = elb.dataset.elite; if (mastLv(id) >= ATH.mast.at.length) { if (S.agElite[id]) delete S.agElite[id]; else S.agElite[id] = 1; } save(); render(); return; }
  const exb = t.closest('[data-exped]'); if (exb) { const to = exb.dataset.exped; menu(e.clientX, e.clientY, Object.entries(ATH.exped.runs).map(([k, R]) => ['Send', `${R.name} (${R.h}h)`, () => { expedStart(to, k); save(); render(); }])); return; }
  const erb = t.closest('[data-errand]'); if (erb) { errandTake(erb.dataset.errand); save(); render(); return; }
  const fnb = t.closest('[data-fence]');
  if (fnb) { const id = fnb.dataset.fence, day = Math.floor(Date.now() / 864e5); if (S.fence.day !== day) S.fence = { day, used: 0 };
    const p = Math.round(ITEMS[id].value * THIEF.fence), q = STOLEN.includes(id) ? Math.min(S.bank[id] || 0, Math.floor((THIEF.daily(lvl(S.skills.thieving)) - S.fence.used) / p)) : 0;
    if (q > 0) { take(id, q); giveRaw('coins', q * p); S.fence.used += q * p; sfx('coin'); msg(`The fence takes ${fmt(q)} × ${ITEMS[id].name} for ${fmt(q * p)} gold.`, 'gain'); } else msg('The fence has no more gold for you today.', 'warn');
    save(); render(); return; }
  const sbb = t.closest('[data-starbuy]');
  if (sbb) { const k = sbb.dataset.starbuy;
    if (k === 'geode') { if (have('stardust') < STAR.geode) msg(`A large geode costs ${STAR.geode} stardust.`, 'warn'); else { take('stardust', STAR.geode); give('large_geode', 1); msg('You trade stardust for a large geode.', 'gain'); } }
    else { const x = STAR.shop[k], r = S.starshop[k] || 0; if (!x || r >= x.max) return; const c = x.cost(r);
      if (have('stardust') < c) msg(`${x.name} rank ${r + 1} costs ${fmt(c)} stardust.`, 'warn'); else { take('stardust', c); S.starshop[k] = r + 1; refreshSpeed(); msg(`${x.name} is now rank ${r + 1}: ${x.desc.replace(' a rank', '')}.`, 'rare'); } }
    save(); render(); return; }
  const tkb = t.closest('[data-tank]');
  if (tkb && S.built.aquarium) { const i = +tkb.dataset.tank, opts = FISH.filter(f => have('raw_' + f[0]) >= AQUA.cost && !S.aqua.includes(f[0])).reverse().map(f => { const fi = FISH.indexOf(f); return ['Stock', `${f[1]} (${AQUA.fx(fi)[1]})`, () => { take('raw_' + f[0], AQUA.cost); S.aqua[i] = f[0]; refreshSpeed(); msg(`You stock tank ${i + 1} with ${f[1].toLowerCase()}.`, 'gain'); save(); render(); }]; });
    if (S.aqua[i]) opts.push(['Empty the tank', 'the fish are released', () => { S.aqua[i] = null; refreshSpeed(); save(); render(); }]);
    if (!opts.length) msg(`You need ${AQUA.cost} of one kind of raw fish to stock a tank.`, 'warn'); else menu(e.clientX, e.clientY, opts);
    return; }
  const dnb = t.closest('[data-donate]'); if (dnb) { donate(dnb.dataset.donate); save(); render(); return; }
  const asb = t.closest('[data-artsell]'); if (asb) { if (S.coll[asb.dataset.artsell]) sell('art_' + asb.dataset.artsell, 1); save(); render(); return; }
  const avb = t.closest('[data-artsalv]'); if (avb) { if (S.coll[avb.dataset.artsalv]) salvage('art_' + avb.dataset.artsalv, 1); save(); render(); return; }
  const dmb = t.closest('[data-divmode]'); if (dmb) { if (DIVMODE[dmb.dataset.divmode]) S.div.mode = dmb.dataset.divmode; save(); render(); return; }
  const cnb = t.closest('[data-chart]');
  if (cnb) { const i = +cnb.dataset.chart, id = 'starlight_' + i, need = CHART.light(i);
    if (!CONS[i] || S.cons[i]) return;
    if (S.chart) msg(S.chart.i === i ? `You are already charting ${CONS[i][0]}.` : `You are busy charting ${CONS[S.chart.i][0]}. One at a time.`, 'warn');
    else if (lvl(S.skills.divination) < TIERS[i]) msg(`You need ${SKILLS.divination.name} ${TIERS[i]} to chart ${CONS[i][0]}.`, 'warn');
    else if (have(id) < need) msg(`Charting ${CONS[i][0]} takes ${fmt(need)} ${ITEMS[id].name.toLowerCase()}.`, 'warn');
    else { take(id, need); S.chart = { i, at: Date.now(), r: Date.now() + CHART.hours(i) * 3600e3 }; msg(`You begin charting ${CONS[i][0]}. It will take ${CHART.hours(i)}h.`, 'gain'); }
    save(); render(); return; }
  const vtb = t.closest('[data-vat]');
  if (vtb) { const i = +vtb.dataset.vat, v = S.vat[i];
    if (v && v.r <= Date.now()) { vatCollect(i); save(); render(); return; }
    if (v) { const ac = findA('herblore', v.a); menu(e.clientX, e.clientY, [['Empty the vat', `get the ingredients back (${v.n} × ${ITEMS[Object.keys(ac.out)[0]].name.toLowerCase()})`, () => { for (const [id, q] of Object.entries(ac.in)) give(id, q * v.n); S.vat[i] = null; msg('You empty the vat.', 'sys'); save(); render(); }]]); return; }
    const opts = vatActs().filter(ac => vatMax(ac) > 0).reverse().map(ac => ['Brew', `${vatMax(ac)} × ${ac.name} (${dur(vatMs(ac, vatMax(ac)))})`, () => { vatFill(i, ac.id); msg(`You fill vat ${i + 1}.`, 'sys'); save(); render(); }]);
    if (!opts.length) msg('You have no potion ingredients. Make infusions and gather the secondary ingredient first.', 'warn'); else menu(e.clientX, e.clientY, opts);
    return; }
  const tst = t.closest('[data-trapstyle]'); if (tst) { S.trap.style = tst.dataset.trapstyle; save(); render(); return; }
  const tb2 = t.closest('[data-trapbait2]'); if (tb2) { if (TRAPS.baits[tb2.dataset.trapbait2]) S.trap.bait2 = tb2.dataset.trapbait2; save(); render(); return; }
  const tbt = t.closest('[data-trapbait]'); if (tbt) { S.trap.bait = tbt.dataset.trapbait; save(); render(); return; }
  const trp = t.closest('[data-trap]'); if (trp) { const slot = +trp.dataset.trap, x = S.trap.t[slot], go = f => () => { f(); save(); render(); };
    if (x && x.st !== 'set') { checkTrap(slot); save(); render(); return; }
    const L = lvl(S.skills.hunter), opts = trapBeasts().filter(a => L >= a.lv).reverse().map(a => [x && x.b === a.id ? 'Reset for' : 'Set for', `${a.name.replace(/^\S+ /, '')}${trapWhy(a) ? ' (needs a better trap kit)' : ''}`, go(() => { delete S.trap.t[slot]; setTrap(slot, a.id); })]);
    if (x) opts.push(['Pull up', 'this trap', go(() => { delete S.trap.t[slot]; msg('You pull the trap up.', 'sys'); })]);
    menu(e.clientX, e.clientY, opts); return; }
  const pat = t.closest('[data-patch]');
  if (pat) {
    const pid = pat.dataset.patch, P = PATCH[pid], s = S.farm.p[pid];
    if (!s) {
      const L = lvl(S.skills.farming), opts = CROPS.filter(c => c.type === P.type && c.lv <= L).sort((a, b) => (have(b.seed) >= b.seeds) - (have(a.seed) >= a.seeds) || b.lv - a.lv)
        .map(c => ['Plant', `${c.name} (${fmt(have(c.seed))}/${c.seeds} seeds)`, () => plant(pid, c.id)]);
      const locked = CROPS.filter(c => c.type === P.type && c.lv > L && have(c.seed)).sort((a, b) => a.lv - b.lv).slice(0, 3)
        .map(c => ['Locked', `${c.name}: needs ${SKILLS.farming.name} ${c.lv}`, () => msg(`You need ${SKILLS.farming.name} level ${c.lv} to grow ${c.name.toLowerCase()}.`, 'warn')]);
      opts.push(...locked);
      if (!opts.length) return msg('You have nothing you can plant there yet.', 'warn');
      menu(e.clientX, e.clientY, opts.slice(0, 8)); return;
    }
    if (s.st === 'ready') harvest(pid);
    else if (s.st === 'dead') clearDead(pid, Date.now());
    else { menu(e.clientX, e.clientY, [['Dig up', CROP[s.c].name, () => { delete S.farm.p[pid]; msg(`You dig up the ${CROP[s.c].name.toLowerCase()}.`, 'sys'); }]]); return; }
    save(); render(); return;
  }
  if (t.closest('[data-abil],[data-tgt]')) return;
  const ba = t.closest('[data-badd]'); if (ba) { if (S.bar.length >= ABILITY_BAR) msg(`Your action bar is full (${ABILITY_BAR}). Remove one first.`, 'warn'); else S.bar.push(ba.dataset.badd); refreshSpeed(); save(); render(); return; }
  const br = t.closest('[data-brm]'); if (br) { S.bar = S.bar.filter(x => x !== br.dataset.brm); refreshSpeed(); save(); render(); return; }
  const mon = t.closest('[data-mon]');
  if (mon) { const on = S.act && S.act.s === 'combat' && S.act.a === mon.dataset.mon; if (on) { stop(); msg('You retreat from the fight.', 'sys'); render(); } else startFight(mon.dataset.mon); save(); return; }
  const wgb = t.closest('[data-wg]'); if (wgb) { uiWG[wgb.dataset.ws] = uiWG[wgb.dataset.ws] === wgb.dataset.wg ? null : wgb.dataset.wg; render(); return; }
  const chb = t.closest('[data-chain]'); if (chb) { chainModal(chb.dataset.chain); return; }
  const wkb = t.closest('[data-wk]'); if (wkb) { if (wkb.getAttribute('aria-disabled') === 'true' && wkb.dataset.wk !== 'a') return; wkDo(wkb.dataset.ws, wkb.dataset.wk, wkb.dataset.wa); save(); render(); if (/^open/.test(wkb.dataset.wk)) renderSide(true); return; }
  const pb = t.closest('[data-prestige]'); if (pb) { if (!prestOk()) { prestige(); render(); return; } const r = pb.getBoundingClientRect(); menu(r.left + r.width / 2, r.top, [[`Rekindle: reset everything for ${prestGain()} Runemarks`, '', () => prestige()]]); return; }
  const rb = t.closest('[data-rbuy]'); if (rb) { buyRenown(rb.dataset.rbuy); save(); render(); renderSide(true); return; }
  const sdv = t.closest('[data-sdelve]'); if (sdv) { const ac = SKILLS.dungeoneering.actions[+sdv.dataset.sdelve]; if (ac) { start('dungeoneering', ac.id); if ((S.act && S.act.s === 'dungeoneering') || S.trav) S.view = 'dungeoneering'; } save(); render(); renderSide(true); return; }
  const unp = t.closest('[data-unprefer]'); if (unp) { S.slay.prefs = S.slay.prefs.filter(x => x !== unp.dataset.unprefer); jver++; save(); render(); return; }
  const gt = t.closest('[data-task]'); if (gt) { getTask(gt.dataset.task); save(); render(); return; }
  const sb = t.closest('[data-sbuy]'); if (sb) { slayShop(sb.dataset.sbuy); save(); render(); return; }
  const sf = t.closest('[data-sfight]'); if (sf) { startFight(sf.dataset.sfight); if ((S.act && S.act.s === 'combat') || (S.trav && S.trav.then && S.trav.then.fight)) S.view = 'combat'; save(); render(); renderSide(true); return; }
  const qs = t.closest('[data-qstart]'); if (qs) { questStart(qs.dataset.qstart); save(); render(); return; }
  const qa = t.closest('[data-qgo]'); if (qa) { questAdvance(qa.dataset.qgo); save(); render(); return; }
  const qr = t.closest('[data-qrm]'); if (qr) { S.queue.splice(+qr.dataset.qrm, 1); save(); renderSide(true); return; }
  const bkl = t.closest('[data-bakload]'); if (bkl) { const b = backups()[+bkl.dataset.bakload]; if (b) { S = merge(dec(b.d)); reboot('Backup restored.'); } return; }
  const sh = t.closest('[data-sheet]'); if (sh) { const x = sh.dataset.sheet, open = document.body.classList.contains('sheet'); if (open && S.tab === x) document.body.classList.remove('sheet'); else { S.tab = x; renderSide(true); document.body.classList.add('sheet'); } mnavSync(); return; }
  const vw = t.closest('[data-view]'); if (vw) { stageEl.scrollTop = 0; S.view = vw.dataset.view; render(); renderSide(true); save(); if (innerWidth < 900) { document.body.classList.remove('sheet'); mnavSync(); scrollTo({ top: 0 }); } return; }
  const mwb = t.closest('[data-mwatch]'); if (mwb) { const id = mwb.dataset.mwatch, i = S.mk.watch.indexOf(id); if (i >= 0) S.mk.watch.splice(i, 1); else if (MARKET_SET.has(id) && S.mk.watch.length < 40) S.mk.watch.push(id); mver++; save(); render(); return; }
  const mb = t.closest('[data-mbuy]'); if (mb) { tradeModal(mb.dataset.mbuy, 'buy'); return; }
  const ms = t.closest('[data-msell]'); if (ms) { tradeModal(ms.dataset.msell, 'sell'); return; }
  const mtb2 = t.closest('[data-mtab]'); if (mtb2) { uiM.tab = mtb2.dataset.mtab; mver++; render(); return; }
  const mcl = t.closest('[data-mcollect]'); if (mcl) { mCollect(+mcl.dataset.mcollect); save(); render(); return; }
  const mcn = t.closest('[data-mcancel]'); if (mcn) { mCancel(+mcn.dataset.mcancel); save(); render(); return; }
  const mc = t.closest('[data-mcat]'); if (mc) { uiM.cat = mc.dataset.mcat; uiM.n = 20; mver++; render(); return; }
  const clt = t.closest('[data-cltab]'); if (clt) { uiCL.tab = clt.dataset.cltab; const T = CLOG_TABS.find(x => x.id === uiCL.tab); uiCL.page = T.pages[0].id; render(); return; }
  const clp = t.closest('[data-clpage]'); if (clp) { uiCL.page = clp.dataset.clpage; uiCL.tab = CLOG_PAGE[uiCL.page].tab; render(); return; }
  const jt = t.closest('[data-jtab]'); if (jt) { uiJ = jt.dataset.jtab; if (uiJ === 'chal') S.guide.sawChal = 1; if (uiJ === 'log') S.guide.sawLog = 1; jver++; render(); return; }
  const ug = t.closest('[data-upg]'); if (ug) { buyUpgrade(ug.dataset.upg); save(); render(); return; }
  const bi = t.closest('[data-boxitem]'); if (bi) { const id = bi.dataset.boxitem, sk = bi.dataset.boxsk, n = ITEMS[id].name, q = (S.box[sk] || {})[id] || 0, go = f => () => { f(); save(); render(); renderSide(true); };
    hideTip(); menu(e.clientX, e.clientY, [['Take-All', `${n} (${fmt(q)})`, go(() => boxTake(sk, id, q))], ...[1, 10, 100, 1000].filter(x => x < q).map(x => [`Take-${fmt(x)}`, n, go(() => boxTake(sk, id, x))]), ...(ITEMS[id].value ? [['Sell-All', `${n} (${fmt(q * ITEMS[id].value)} gp)`, go(() => boxSellItem(sk, id))]] : []), ['Examine', n, () => examine(id)]]); return; }
  const bb = t.closest('[data-boxbank]'); if (bb) { boxToBank(bb.dataset.boxbank); save(); render(); return; }
  const pd = t.closest('[data-pdep]'); if (pd) { const k = pd.dataset.pdep; if (pd.dataset.v === 'bank') S.pdep[k] = 'bank'; else delete S.pdep[k]; msg(`Your ${SKILLS[k].name} haul now goes to your ${pd.dataset.v === 'bank' ? 'bank' : k === 'smithing' ? 'furnace' : 'storage box'}.`, 'sys'); save(); render(); return; }
  const ba2 = t.closest('[data-boxauto]'); if (ba2) { const k = ba2.dataset.boxauto; if (S.boxSell[k]) delete S.boxSell[k]; else S.boxSell[k] = 1; save(); render(); return; }
  const bs = t.closest('[data-boxsell]'); if (bs) { boxSell(bs.dataset.boxsell); save(); render(); return; }
  const rh = t.closest('[data-reheat]'); if (rh) { S.heat.at = +rh.dataset.reheat; save(); render(); return; }
  const sty = t.closest('[data-style]'); if (sty) { S.cb.style = sty.dataset.style; render(); save(); return; }
  const dtc = t.closest('[data-dtech]'); if (dtc) { const sk = dtc.dataset.s, D = DEP[sk], ac = D && dSel(sk), k = dtc.dataset.dtech; if (ac && dTechOk(D, ac, k)) { S[D.key].tech[ac.id] = k; for (const g of SKILLS[sk].actions) if (g.guild && g[D.idx] === ac[D.idx] && g.id === 'g_' + ac.id.replace(/^g_/, '')) S[D.key].tech[g.id] = k; } save(); render(); return; }
  const rsty = t.closest('[data-rstyle]'); if (rsty) { if (RSTANCES[rsty.dataset.rstyle]) S.cb.rstyle = rsty.dataset.rstyle; render(); save(); return; }
  const cot = t.closest('[data-coat]'); if (cot) { S.cb.coat = COATS[cot.dataset.coat] ? cot.dataset.coat : ''; render(); save(); return; }
  const spl = t.closest('[data-spell]'); if (spl) { S.cb.spell = spl.dataset.spell; render(); save(); return; }
  const slot = t.closest('[data-slot]');
  if (slot) {
    const x = S.equip[slot.dataset.slot]; if (!x) return; const n = ITEMS[x.id].name, at = S.att[x.id] || [];
    const opts = [['Remove', n, () => { unequip(slot.dataset.slot); msg(`You put the ${n.toLowerCase()} in your bank.`, 'sys'); }], ['Examine', n, () => { examine(x.id); if (at.length) msg(`Attunements: ${at.map(a => ITEMS[a].name).join(', ')}.`, 'sys'); else if (ATTUNE_SLOTS(ITEMS[x.id])) msg(`${ATTUNE_SLOTS(ITEMS[x.id])} empty attunement slot(s).`, 'sys'); }]];
    if (ITEMS[x.id].pouch != null) { for (const k in S.rp) opts.push(['Take out', `${ITEMS[k].name} (${fmt(S.rp[k])})`, () => rpEmpty(k)]); if (Object.keys(S.rp).length > 1) opts.push(['Empty pouch', 'everything back to your bank', () => rpEmpty()]); }
    if (ITEMS[x.id].quiver && S.qv) opts.push(['Empty quiver', `${ITEMS[S.qv.id].name} (${fmt(S.qv.q)})`, () => quiverEmpty()]);
    if (at.length) opts.push(['Strip attunements', `${n} (destroys ${at.length})`, () => { delete S.att[x.id]; msg(`You strip the attunements from the ${n.toLowerCase()}. They crumble away.`, 'sys'); refreshSpeed(); }]);
    menu(e.clientX, e.clientY, opts); return;
  }
  const bk = t.closest('[data-bank]');
  if (bk) {
    const id = bk.dataset.bank, it = ITEMS[id], n = it.name, q = S.bank[id] || 0;
    const opts = [];
    if (it.slot) opts.push([it.slot === 'weapon' ? 'Wield' : 'Wear', n, () => equipItem(id)]);
    if (canOffhand(it)) opts.push(['Wield in off-hand', n, () => equipOff(id)]);
    if (it.loot) opts.push(['Open', n, () => openItem(id, 1)], ['Open-All', `${n} (${fmt(q)})`, () => openItem(id, S.bank[id] || 0)]);
    if (it.casket != null) opts.push(['Open', n, () => { openCasket(id); save(); render(); renderSide(true); }]);
    if (it.fx) opts.push(['Drink', n, () => drink(id)]);
    if (it.incense) opts.push(['Light', n, () => lightIncense(id, 1)], ['Light-6', `${n} (1 hour)`, () => lightIncense(id, 6)]);
    if (it.fam) opts.push(S.fams.some(x => x.id === id) ? ['Sacrifice to renew', n, () => renewFamiliar(id)] : ['Summon', n, () => summon(id)]);
    if (it.tool) opts.push(['Put on toolbelt', n, () => beltTool(id)]);
    if (KIT.includes(id) && !S.tkit[id]) opts.push(['Add to toolbelt', n, () => beltKit(id)]);
    if (BONE_IDS.has(id)) opts.push(['Bury', n, () => bury(id, 1)], ['Bury-All', n, () => bury(id, S.bank[id] || 0)]);
    if (salvageable(id)) opts.push(['Destroy-1', n, () => salvage(id, 1)], ['Destroy-All', `${n} (${fmt(q)})`, () => salvage(id, S.bank[id] || 0)]);
    if (it.attune) for (const sl in S.equip) if (attFree(S.equip[sl].id) > 0) opts.push(['Attune to', ITEMS[S.equip[sl].id].name, () => attune(id, S.equip[sl].id)]);
    if (it.value) opts.push(['Sell-1', `${n} (${fmt(it.value)} gp)`, () => sell(id, 1)], ['Sell-All', `${n} (${fmt(it.value * q)} gp)`, () => sell(id, S.bank[id] || 0)]);
    if (it.shape === 'rune' && pouchBest()) opts.push(['Put in rune pouch', `${n} (${fmt(q)})`, () => rpPut(id, S.bank[id] || 0)]);
    if (it.pouch != null && Object.keys(S.rp).length) opts.push(['Empty pouch', 'runes go back to your bank', () => rpEmpty()]);
    for (const sk of boxesFor(id)) opts.push(['Store-All', `${n} (${fmt(q)}) in ${boxName(sk)} · ${fmt(boxFree(sk))} free`, () => boxPut(sk, id, S.bank[id] || 0)]);
    if (id !== 'coins' && !it.kit) opts.push(['Discard-All', `${n} (${fmt(q)}, frees a slot)`, () => { bankRemove(id, S.bank[id] || 0); msg(`You throw away your ${n.toLowerCase()}.`, 'sys'); }]);
    opts.push(['Move to tab', n, () => setTimeout(() => { const cur = tabOf(id); menu(e.clientX, e.clientY, [...S.btabs.map((T, i) => i === cur ? null : [T.n, '', () => { moveToTab(id, i); save(); renderSide(true); }]).filter(Boolean),
      ...(cur >= 0 ? [['No tab', '', () => { moveToTab(id, -1); save(); renderSide(true); }]] : []), ...(S.btabs.length < BTAB_MAX ? [['New tab', '', () => { moveToTab(id, 'new'); save(); renderSide(true); }]] : [])]); }, 0)]);
    if (MADE_BY[id]) opts.push(['Production chain', n, () => chainModal(id)]);
    opts.push(['Examine', n, () => examine(id)]);
    menu(e.clientX, e.clientY, opts);
    return;
  }
  const bt = t.closest('[data-btab]'); if (bt) { S.btab = Math.min(S.btabs.length, +bt.dataset.btab); save(); renderSide(true); return; }
  const d = t.closest('[data-do]'); if (!d) return;
  const box = document.getElementById('savebox'), info = document.getElementById('saveinfo');
  switch (d.dataset.do) {
    case 'buyslots': buySlots(); save(); renderSide(true); break;
    case 'btnew': if (S.btabs.length < BTAB_MAX) { S.btabs.push({ n: `Tab ${S.btabs.length + 1}`, ids: [] }); S.btab = S.btabs.length; } save(); renderSide(true); break;
    case 'btdel': if (S.btab) { S.btabs.splice(S.btab - 1, 1); S.btab = 0; } save(); renderSide(true); break;
    case 'btleft': case 'btright': { const i = S.btab - 1, j = i + (d.dataset.do === 'btleft' ? -1 : 1); if (i >= 0 && S.btabs[j]) { [S.btabs[i], S.btabs[j]] = [S.btabs[j], S.btabs[i]]; S.btab = j + 1; } save(); renderSide(true); break; }
    case 'autoinc': S.opt.autoInc = !S.opt.autoInc; d.setAttribute('aria-checked', S.opt.autoInc); save(); break;
    case 'autofam': S.opt.autoFam = !S.opt.autoFam; d.setAttribute('aria-checked', S.opt.autoFam); save(); break;
    case 'reheat': if (S.act && S.act.s === 'smithing') reheat(true); save(); render(); break;
    case 'qmode': uiQ = !uiQ; renderSide(true); render(); break;
    case 'qresume': S.qHold = 0; if (!S.act) nextQueue(); save(); renderSide(true); render(); break;
    case 'qclear': S.queue = []; S.qHold = 0; save(); renderSide(true); break;
    case 'bakdl': { save(); packSave(S).then(code => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([code], { type: 'text/plain' })); a.download = `runestone-save-${new Date().toISOString().slice(0, 10)}.txt`; document.body.appendChild(a); a.click(); a.remove(); }); break; }
    case 'fdep': furnaceDeposit(); save(); render(); break;
    case 'pbar': uiPB = !uiPB; render(); break;
    case 'upgui': uiUp = !uiUp; render(); break;
    case 'potc': S.opt.autoPotC = !S.opt.autoPotC; d.setAttribute('aria-checked', S.opt.autoPotC); save(); render(); break;
    case 'pots': S.opt.autoPotS = !S.opt.autoPotS; d.setAttribute('aria-checked', S.opt.autoPotS); save(); render(); break;
    case 'save': save(); info.textContent = 'Saved at ' + new Date().toLocaleTimeString(); break;
    case 'export': save(); packSave(S).then(code => { box.value = code; box.select(); info.textContent = `Save code ready (${fmt(code.length)} characters). Copy it somewhere safe.`; }); break;
    case 'copy': (box.value ? Promise.resolve(box.value) : packSave(S)).then(code => { box.value = code; box.select(); return navigator.clipboard?.writeText(code); }).then(() => info.textContent = 'Copied to clipboard.', () => info.textContent = 'Copy blocked. The code is selected, so copy it manually.'); break;
    case 'import': unpackSave(box.value).then(o => { S = merge(o); reboot('Save imported.'); }).catch(() => { info.textContent = "That code didn't work. Check you copied all of it."; }); break;
    case 'reset':
      if (Date.now() - resetArmed < 4000) { S = fresh(); resetArmed = 0; reboot('A fresh start. Welcome, adventurer.'); setTimeout(modeModal, 300); }
      else { resetArmed = Date.now(); d.textContent = 'Tap again to wipe'; setTimeout(() => { if (d.isConnected) d.textContent = 'Reset game'; }, 4000); }
      break;
    case 'fcomp': S.farm.useC = !S.farm.useC; save(); render(); break;
    case 'binveg': binFillVeg(); save(); render(); break;
    case 'binweeds': binFillWeeds(); save(); render(); break;
    case 'binleaves': binFillWeeds('leaves'); save(); render(); break;
    case 'binrich': binEnrich(); save(); render(); break;
    case 'binempty': emptyBin(false); save(); render(); break;
    case 'bounty': S.view = 'slayer'; render(); renderSide(true); break;
    case 'setsail': { const d = findA('sailing', S.sea.dest), fs = activeShip(); if (fs && S.sea.dmg[fs]) msg(`Your ${shipName(fs)} is holed. Repair it with ${repairText(fs)} first.`, 'warn'); else if (d) start('sailing', d.id); save(); render(); break; }
    case 'sound': S.opt.sound = S.opt.sound === 0 ? 1 : 0; audioApply(); save(); renderSide(true); break;
    case 'changelog': changelogModal(); break;
    case 'controls': infoModal('Controls', CONTROLS_HTML.replace('%KEYS%', `<li>${KEY_ACTS.filter(x => x[0] !== 'rekindle' || rekindleKnown()).map(([id, n]) => `<b>${esc(keyName(keyOf(id)))}</b> ${esc(n)}`).join(', ')} <small class="dim">(change them in Options)</small></li>`)); break;
    case 'credits': infoModal('Credits', CREDITS_HTML); break;
    case 'mutebg': S.opt.muteBg = !S.opt.muteBg; audioApply(); save(); renderSide(true); break;
    case 'dfull': deskFull = DESK.fullscreen(!deskFull); renderSide(true); break;
    case 'dstartfull': DESK.setting('startFull', !DESK.setting('startFull')); renderSide(true); break;
    case 'dfolder': DESK.openFolder(d.dataset.k); break;
    case 'dbackups': deskBackupModal(); break;
    case 'dquit': deskSave(); DESK.quit(); break;
    case 'guideshow': guideShow(); break;
    case 'tipshow': tipShow(); break;
    case 'modeleave': if (Date.now() - modeArmed < 4000) { const was = MODES[S.mode].name; S.mode = S.mode === 'ember' ? 'lone' : ''; modeArmed = 0; msg(`You leave ${was} mode${S.mode ? ' and carry on as a Lone Keeper' : ''}.`, 'sys'); save(); } else { modeArmed = Date.now(); setTimeout(() => { modeArmed = 0; renderSide(true); }, 4000); } renderSide(true); render(); break;
    case 'pickmode': { const m = d.dataset.m; S.mode = MODES[m] ? m : ''; delete S.opt.pickMode; save(); document.querySelectorAll('.modal').forEach(x => x.remove()); msg(S.mode ? `You begin as a ${MODES[S.mode].name}. ${MODES[S.mode].short}` : 'You begin a standard game.', 'sys'); render(); renderSide(true); break; }
    case 'rebind': rebinding = d.dataset.k; renderSide(true); break;
    case 'keyreset': S.opt.keys = {}; msg('Keys reset to the defaults.', 'sys'); save(); renderSide(true); break;
    case 'tipok': tipDone(); break;
    case 'guideskip': S.guide.on = 0; msg('Guide hidden. You can restart it from Options.', 'sys'); save(); render(); break;
    case 'guidere': S.guide = { i: 0, on: 1 }; msg('Guide restarted.', 'sys'); save(); render(); break;
    case 'lootbox': lootBox(); save(); render(); break;
    case 'sailhome': if (atSea() && S.act.ph !== 'home') headHome(S.act, 'You give the order to head home.'); save(); render(); break;
    case 'sailstop': if (atSea()) { S.act.halt = 1; if (S.act.ph !== 'home') headHome(S.act, 'You give the order to stop sailing.'); else msg('Once you dock, the ship stays in port.', 'sys'); } save(); render(); break;
    case 'sailauto': S.sea.auto = S.sea.auto ? 0 : 1; save(); render(); break;
    case 'slayhard': S.slay.hard = S.slay.hard ? 0 : 1; msg(S.slay.hard ? 'Hard contracts on: your next creature task will be tougher and pay more.' : 'Hard contracts off.', 'sys'); save(); render(); break;
    case 'slayauto': if (!slayPerk('orders')) msg('Buy Standing orders in the token shop first.', 'warn'); else { S.slay.auto = S.slay.auto ? 0 : 1; msg(S.slay.auto ? 'Standing orders on.' : 'Standing orders off: you will stop after each task.', 'sys'); } save(); render(); break;
    case 'rocker': hitRocker(); save(); break;
    case 'dbig': if (DEP[d.dataset.s]) bigFind(d.dataset.s, true); save(); render(); break;
    case 'dsel': { const sk = d.dataset.s, D = DEP[sk]; if (!D) break; const L = lvl(S.skills[sk]); menu(e.clientX, e.clientY, SKILLS[sk].actions.filter(x => dep(sk, x) && !x.guild && L >= x.lv).map(x => ['Set', `${x.name} (${D.tech[dTech(sk, x)].name.toLowerCase()})`, () => { S[D.key].sel = x.id; save(); render(); }])); break; }
    case 'flee': runAway(); render(); save(); break;
    case 'spec': useSpecial(false); save(); break;
    case 'trapall': { let n = 0; for (const k of Object.keys(S.trap.t)) if (S.trap.t[k].st !== 'set') { checkTrap(+k); n++; } if (!n) msg('None of your traps need checking yet.', 'sys'); save(); render(); break; }
    case 'heistbail': if (S.act && S.act.s === 'thieving' && S.act.ph && S.act.ph !== 'escape') { S.act.ph = 'escape'; S.act.p = 0; msg('You cut the job short and head for the way out.', 'sys'); } save(); render(); break;
    case 'navback': { const v = navHist.pop(); if (v) { navBack = true; S.view = v; stageEl.scrollTop = 0; save(); render(); renderSide(true); } break; }
    case 'btorg': bankOrganize(); save(); renderSide(true); break;
    case 'compact': S.opt.compact = !S.opt.compact; save(); renderSide(true); shownView = null; render(); break;
    case 'unlocks': unlocksModal(d.dataset.k || S.view); break;
    case 'chains': { const a = S.act && S.act.s === S.view && findA(S.act.s, S.act.a); chainModal(a ? Object.keys(a.out || {})[0] : null); break; }
    case 'sndplay': { audioInit(); const v = (document.getElementById('sndpick') || {}).value || 'level', [nm, arg] = v.split(':'); for (const k in sndLast) delete sndLast[k];
      if (nm === 'level99') sfx('level', MAXLV); else if (nm === 'voice') sfx('voice', { kind: arg, id: arg, tier: 3 }); else sfx(nm, nm === 'level' ? 2 : arg); break; }
    case 'qpray': quickPrayers(); dirty = true; render(); break;
    case 'qpsave': if (S.pray.on.length) { S.pray.quick = [...S.pray.on]; msg(`Quick prayers set: ${S.pray.quick.map(id => PRAYER[id].name).join(', ')}.`, 'sys'); } save(); render(); break;
    case 'autoab': S.opt.autoAb = S.opt.autoAb === false; save(); render(); break;
    case 'abauto': { const id = d.dataset.id; if (S.autoOff[id]) delete S.autoOff[id]; else S.autoOff[id] = 1; save(); render(); break; }
    case 'abmove': { const el = d, i = S.bar.indexOf(el.dataset.id), j = i + +el.dataset.d; if (i >= 0 && j >= 0 && j < S.bar.length) { [S.bar[i], S.bar[j]] = [S.bar[j], S.bar[i]]; save(); render(); } break; }
    case 'autospec': S.opt.autoSpec = S.opt.autoSpec === false; save(); render(); break;
    case 'book': uiCb.tab = 'opt'; render(); break;
    case 'potbag': uiPots = !uiPots; render(); break;
    case 'foodbag': uiFood = !uiFood; render(); break;
    case 'help': S.opt.help = S.opt.help === false; document.body.classList.toggle('nohelp', S.opt.help === false); shownView = null; shownTab = ''; save(); render(); renderSide(true); break;
    case 'timers': timersModal(); break;
    case 'settab': uiSet = d.dataset.k; renderSide(true); break;
    case 'setsave': setSave(d.dataset.k); save(); renderSide(true); render(); break;
    case 'setwear': setEquip(d.dataset.k); save(); renderSide(true); render(); break;
    case 'clfav': S.opt.clogFav = S.opt.clogFav === d.dataset.id ? '' : d.dataset.id; save(); render(); break;
    case 'tgt': targetModal(d.dataset.k); break;
    case 'kitwear': kitWear(d.dataset.k); save(); render(); renderSide(true); break;
    case 'kitmake': kitMake(d.dataset.k, d.dataset.p); save(); render(); renderSide(true); break;
    case 'cbtab': uiCb.tab = d.dataset.k; if (d.dataset.k === 'opt' && S.guide) S.guide.sawCbOpt = 1; render(); break;
    case 'cbfold': uiCb[d.dataset.k] = !uiCb[d.dataset.k]; render(); break;
    case 'jumpmon': { const el = document.getElementById('acts'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); break; }
    case 'mmore': uiM.n = (uiM.n || 20) + 20; mver++; render(); break;
    case 'bpmake': bpAssemble(); save(); render(); break;
    case 'wind': useWind(); save(); render(); break;
    case 'batchauto': { const B = BATCH[d.dataset.b]; if (B) S[B.auto] = S[B.auto] ? 0 : 1; save(); render(); break; }
    case 'devtog': { const o = S.opt.devOff = S.opt.devOff || {}, id = d.dataset.id; if (o[id]) delete o[id]; else o[id] = 1; perkCache = {}; refreshSpeed(); save(); render(); break; }
    case 'vatauto': S.vatAuto = S.vatAuto ? 0 : 1; save(); render(); break;
    case 'autotele': S.opt.autoTele = !S.opt.autoTele; msg(S.opt.autoTele ? 'Auto-teleport on: you teleport instead of walking whenever you have the runes.' : 'Auto-teleport off.', 'sys'); jver++; save(); render(); break;
    case 'closemodal': d.closest('.modal').remove(); break;
  }
});
document.addEventListener('input', e => { if (e.target.id === 'aq') { uiAQ = e.target.value.trim().toLowerCase(); render(); } });
document.addEventListener('contextmenu', e => { const a = e.target.closest && e.target.closest('[data-act]'); const ac = a && SKILLS[S.view] && findA(S.view, a.dataset.act); const id = ac && Object.keys(ac.out || {})[0]; if (id) { e.preventDefault(); chainModal(id); } });
document.addEventListener('input', e => { if (e.target.id === 'bq') document.getElementById('bgrid').innerHTML = bankGrid(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeMenu(); document.querySelector('.modal')?.remove(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); else loop(); });
addEventListener('pagehide', save);

/* ============ BOOT ============ */
refreshSpeed();
render();
if (DESK) { for (const id in S.ach) DESK.achieve(id); document.body.classList.add('desktop'); }
if (wiped) msg('Welcome to Runestone 1.0! Every save from the beta has been wiped, so everyone starts the full release together. Thank you for testing.', 'lvl');
if (isNew) { msg('Welcome to Runestone. Pick a skill, then tap an action to begin.', 'sys'); msg('Everything keeps ticking while you are away.', 'sys'); }
else {
  backup();
  msg('Welcome back to Runestone.', 'sys');
  const r = catchUp(Date.now() - S.t);
  lastTick = Date.now();
  if (r) { render(); awayModal(r); }
}
setInterval(loop, 100);
setInterval(save, 10000);
setInterval(backup, 600000);
requestAnimationFrame(frame);
/* ---------- sound and music (generated with Web Audio: no audio files) ---------- */
function audioInit() {
  if (AC || S.opt.sound === 0) return;
  try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
  master = AC.createGain(); master.connect(AC.destination);
  musicBus = AC.createGain(); musicBus.connect(master); sfxBus = AC.createGain(); sfxBus.connect(master);
  audioApply(); startMusic();
}
function audioApply() {
  if (!AC) return audioInit();
  const on = S.opt.sound !== 0 && !(S.opt.muteBg && (document.hidden || !document.hasFocus())); master.gain.value = on ? 1 : 0;
  musicBus.gain.value = .16 * (S.opt.music ?? .5); sfxBus.gain.value = .5 * (S.opt.sfx ?? .6);
  if (on && AC.state === 'suspended') AC.resume();
}
function tone(f, t0, d, type = 'triangle', g = .3, bus = sfxBus, slide = 0) {
  const o = AC.createOscillator(), v = AC.createGain(); o.type = type; o.frequency.setValueAtTime(f, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f * slide), t0 + d);
  v.gain.setValueAtTime(0, t0); v.gain.linearRampToValueAtTime(g, t0 + .01); v.gain.exponentialRampToValueAtTime(.0001, t0 + d);
  o.connect(v); v.connect(bus); o.start(t0); o.stop(t0 + d + .05);
}
/* Sound effects: every skill, creature and event has its own synthesized sound.
   Building blocks: tone() (an oscillator with an optional pitch slide), nz() (filtered noise, optionally sweeping) and metal()
   (inharmonic partials for clangs and clinks). sfx(name, arg) picks the sound and throttles repeats so idle loops never get noisy. */
const sndLast = {};
function sfx(name, arg) {
  if (!AC || S.opt.sound === 0 || quiet || document.hidden) return;
  const t = AC.currentTime, key = name + (typeof arg === 'string' ? arg : ''), gap = { hit: .12, hurt: .12, crit: .12, swing: .35, strike: .3, skill: .2, voice: .9, atk: .2, level: 1, warn: .5 }[name] || .08;
  if (sndLast[key] != null && t - sndLast[key] < gap) return; sndLast[key] = t;
  if (name === 'level') {
    const big = arg >= MAXLV, notes = big ? [523, 659, 784, 1047, 1319, 1568] : [523, 659, 784, 1047];
    notes.forEach((f, i) => tone(f, t + i * .09, big ? .8 : .45, 'triangle', .26));
    [523, 659, 784].forEach(f => tone(f, t + notes.length * .09, big ? 1.6 : .9, 'sine', .12));
    if (big) metal(t + .7, 1046, 1.5, .08);
  }
  else if (name === 'skill' || name === 'swing') { const f = SKILL_SND[arg]; if (f) f(t, name === 'swing' ? .35 : 1); }
  else if (name === 'voice' || name === 'die') {   // arg: the creature's definition
    const k = CREATURE_SND[arg.kind] ? arg.kind : 'humanoid', p = (.82 + (sndHash(arg.id) % 37) / 100) * (1 - Math.min(.4, (arg.tier || 0) * .03));
    CREATURE_SND[k](t, name === 'die' ? p * .8 : p, name === 'die' ? 1.3 : .8);
    if (name === 'die') nz(t + .15, .25, .12, 'lowpass', 400);
  }
  else if (name === 'strike') { metal(t, rr(880, 980) * (.85 + .3 * Math.min(1, S.heat.v / SMITH.heatMax)), .16, .07); nz(t, .03, .12, 'bandpass', 2800, 1.2); }
  else if (name === 'atk') (ATTACK_SND[arg] || ATTACK_SND.melee)(t);
  else if (name === 'rare') [1319, 1568, 2093, 2637].forEach((f, i) => tone(f, t + i * .06, .35, 'sine', .18));
  else if (name === 'quest') [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * .12, .6, 'triangle', .2));
  else if (name === 'warn') tone(220, t, .25, 'square', .08, sfxBus, .7);
  else if (name === 'fail') { tone(200, t, .2, 'square', .06, sfxBus, .6); nz(t, .15, .08, 'lowpass', 500); }
  else if (name === 'hit') tone(140, t, .09, 'square', .07, sfxBus, .5);
  else if (name === 'crit') { tone(180, t, .14, 'sawtooth', .1, sfxBus, .4); tone(900, t, .08, 'triangle', .08); }
  else if (name === 'hurt') tone(90, t, .12, 'sawtooth', .07, sfxBus, .6);
  else if (name === 'eat') [0, .1, .2].forEach(d => nz(t + d, .06, .2, 'bandpass', rr(1200, 2000), 2));
  else if (name === 'drink') [0, .15, .3].forEach(d => tone(rr(250, 350), t + d, .12, 'sine', .12, sfxBus, 1.6));
  else if (name === 'coin') [0, .06].forEach(d => metal(t + d, rr(2600, 3000), .2, .06));
  else if (name === 'equip') { nz(t, .12, .15, 'bandpass', 1800, 1.5); metal(t + .05, 900, .2, .04); }
}
// music: slow chords and a wandering pentatonic melody, in a loop that keeps changing
const MUSIC = { beat: .6, chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]], scale: [57, 60, 62, 64, 67, 69, 72, 74, 76] };
const mtof = n => 440 * Math.pow(2, (n - 69) / 12);
function startMusic() {
  if (musicTimer) return; let beat = 0, next = AC.currentTime + .1, note = 4;
  musicTimer = setInterval(() => {
    if (!AC || S.opt.sound === 0 || (S.opt.music ?? .5) === 0) return;
    while (next < AC.currentTime + .4) {
      const ch = MUSIC.chords[Math.floor(beat / 8) % MUSIC.chords.length];
      if (beat % 8 === 0) ch.forEach(n => { tone(mtof(n - 12), next, MUSIC.beat * 8, 'sine', .12, musicBus); tone(mtof(n) * 1.003, next, MUSIC.beat * 7, 'triangle', .05, musicBus); });
      if (beat % 2 === 0 && Math.random() < .7) { note = Math.max(0, Math.min(MUSIC.scale.length - 1, note + [-2, -1, 0, 1, 1, 2][Math.floor(Math.random() * 6)])); tone(mtof(MUSIC.scale[note]), next, MUSIC.beat * 1.8, 'triangle', .1, musicBus); }
      next += MUSIC.beat; beat++;
    }
  }, 150);
}
document.addEventListener('pointerdown', audioInit, { once: false, passive: true });
document.addEventListener('keydown', audioInit, { passive: true });
document.addEventListener('change', e => { const l = e.target.closest && e.target.closest('[data-ledsk]'); if (l) { uiLed.sk = l.value; renderLedger.t = 0; render(); } });
document.addEventListener('change', e => { const t = e.target.closest && e.target.closest('[data-title]'); if (!t) return; S.opt.title = t.value; save(); renderHeader(); renderSide(true); });
const uiScale = () => document.documentElement.style.setProperty('--z', String(S.opt.ui || 1)); uiScale();
document.addEventListener('change', e => { const u = e.target.closest && e.target.closest('[data-uis]'); if (!u) return; S.opt.ui = Math.min(1.4, Math.max(.8, +u.value / 100)); uiScale(); save(); });
document.addEventListener('input', e => { const u = e.target.closest && e.target.closest('[data-uis]'); if (u) { const b = document.getElementById('uisv'); if (b) b.textContent = u.value + '%'; return; } const v = e.target.closest && e.target.closest('[data-vol]'); if (!v) return; S.opt[v.dataset.vol] = +v.value / 100; audioApply(); save(); });
/* ---------- production chains: every step and raw material behind an item ---------- */
// the simplest way to get an item: the lowest-level action that makes it (gathering first), else where it grows or drops
function chainMaker(id) {
  const m = (MADE_BY[id] || []).filter(([k, a]) => !a.guild && !a.once && !a.forage && !(a.in && a.in[id]) && Object.keys(a.out).length);
  return m.sort((x, y) => (x[1].in ? 1 : 0) - (y[1].in ? 1 : 0) || x[1].lv - y[1].lv)[0] || null;
}
function chainSource(id) {
  const cr = CROPS.find(c => c.prod === id); if (cr) return `grown in ${SKILLS.farming.name} (${esc(cr.name)}, level ${cr.lv})`;
  const mons = MONSTERS.filter(m => [...(m.always || []), ...(m.drops || [])].some(d => d[0] === id)).slice(0, 3);
  if (mons.length) return `dropped by ${mons.map(m => esc(m.name.toLowerCase())).join(', ')}`;
  const any = Object.keys(SKILLS).find(k => SKILLS[k].actions.some(a => (a.rare || []).some(r => r[0] === id) || (a.loot || []).some(r => r[0] === id)));
  return any ? `a find while training ${SKILLS[any].name}` : MARKET_IDS.includes(id) ? 'bought at the Market' : 'found while adventuring';
}
function chainTree(id, qty, depth, seen, T) {
  const it = ITEMS[id], mk = depth < 7 && !seen.has(id) ? chainMaker(id) : null, own = have(id);
  const head = `<span class="pi mini">${itemSvg(id)}</span><b>${fmt(Math.ceil(qty * 100) / 100)} × ${esc(it.name)}</b> <small class="${own >= qty ? 'good' : 'dim'}">have ${fmt(own)}</small>`;
  if (!mk) { T.raw[id] = (T.raw[id] || 0) + qty; return `<li>${head} <small class="dim">· ${chainSource(id)}</small></li>`; }
  const [k, a] = mk, per = Object.entries(a.out).find(([o]) => o === id)[1], each = Array.isArray(per) ? (per[0] + per[1]) / 2 : per, runs = qty / each;
  const L = lvl(S.skills[k]), secs1 = (gatherAct(k, a) ? rockDur(a) / Math.max(1, toolPower(k) || GATHER_TOOL.power(0)) : a.ticks) * TICK / 1000 / Math.max(1, speedOf(k));
  T.time += secs1 * runs; T.skills[k] = Math.max(T.skills[k] || 0, a.lv);
  const kids = a.in ? Object.entries(a.in).filter(([i]) => i !== 'coins').map(([i, q]) => chainTree(i, q * runs, depth + 1, new Set([...seen, id]), T)).join('') : '';
  if (a.in && a.in.coins) T.coins += a.in.coins * runs;
  if (!a.in) T.raw[id] = (T.raw[id] || 0) + qty;
  return `<li>${head} <small class="dim">· <span class="${L >= a.lv ? '' : 'fail'}">${SKILLS[k].name} ${a.lv}</span>: ${esc(a.name)} · ${secs1.toFixed(1)}s each${wSkill(k) ? ` · ${S.wk[k] ? `worker ${esc(wName(k))} can do this` : 'worker available'}` : ''}</small>${kids ? `<ul>${kids}</ul>` : ''}</li>`;
}
let chainQ = '';
function chainModal(id) {
  document.querySelectorAll('.modal.chain').forEach(x => x.remove());
  const d = document.createElement('div'); d.className = 'modal chain';
  const body = () => {
    const q = chainQ.trim().toLowerCase(), hits = q ? Object.keys(ITEMS).filter(x => MADE_BY[x] && chainMaker(x) && ITEMS[x].name.toLowerCase().includes(q)).slice(0, 12) : [];
    let h = `<h2>Production chain</h2><input id="chq" type="search" placeholder="Search for an item to make" value="${esc(chainQ)}" aria-label="Search items">
      ${hits.length ? `<div class="wspots" style="margin:6px 0">${hits.map(x => `<button class="btn mini" data-chain="${x}"><span class="pi mini">${itemSvg(x)}</span> ${esc(ITEMS[x].name)}</button>`).join('')}</div>` : q ? '<p class="dim">Nothing you can make matches that.</p>' : ''}`;
    if (id && ITEMS[id]) {
      const T = { raw: {}, time: 0, skills: {}, coins: 0 }, tree = chainTree(id, 1, 0, new Set(), T);
      const mk = chainMaker(id), perH = T.time ? 3600 / T.time : 0;
      h += `<ul class="ctree">${tree}</ul>
        <h3 class="sh">To make one, from scratch</h3>
        <p><b>Raw materials:</b> ${Object.entries(T.raw).map(([r, n]) => `${fmt(Math.ceil(n * 100) / 100)} × ${esc(ITEMS[r].name.toLowerCase())}`).join(', ') || 'none'}${T.coins ? ` · ${fmt(Math.ceil(T.coins))} gold` : ''}</p>
        <p><b>Skills:</b> ${Object.entries(T.skills).map(([k, lv]) => `<span class="${lvl(S.skills[k]) >= lv ? 'good' : 'fail'}">${SKILLS[k].name} ${lv}</span>`).join(', ')}</p>
        <p><b>Time:</b> about ${T.time >= 90 ? dur(T.time * 1000) : T.time.toFixed(1) + 's'} of work at your current speed${perH ? `, so roughly ${fmt(Math.floor(perH))} an hour doing every step yourself` : ''}.</p>
        <p class="dim">For an offline setup: put a worker on each earlier step (switch the job on in that skill's Worker tab), and do the last step yourself or queue it. Workers stop when an ingredient runs out, so stock up on the raw materials first.${mk && wSkill(mk[0]) ? '' : ''}</p>`;
    } else h += '<p class="dim">Search for something you want to make, or open this from an item in your bank (Production chain) or by right-clicking a recipe.</p>';
    return h + '<div class="btns"><button class="btn" data-close="1">Close</button></div>';
  };
  d.innerHTML = `<div class="panel wide" role="dialog" aria-modal="true" aria-label="Production chain">${body()}</div>`;
  d.addEventListener('input', e => { if (e.target.id === 'chq') { chainQ = e.target.value; const p = d.querySelector('.panel'), pos = e.target.selectionStart; p.innerHTML = body(); const i = p.querySelector('#chq'); i.focus(); i.setSelectionRange(pos, pos); } });
  d.addEventListener('click', e => { const b = e.target.closest('[data-chain]'); if (b) { e.stopPropagation(); id = b.dataset.chain; chainQ = ''; d.querySelector('.panel').innerHTML = body(); return; } if (e.target === d || e.target.closest('[data-close]')) d.remove(); });
  fx.appendChild(d);
}
function changelogModal() {
  const d = document.createElement('div'); d.className = 'modal';
  d.innerHTML = `<div class="panel" role="dialog" aria-modal="true" aria-label="What's new"><h2>What's new</h2>${CHANGELOG.map(([v, list]) => `<h3 class="sh">${esc(v)}</h3><ul class="cl">${list.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`).join('')}<div class="btns"><button class="btn">Close</button></div></div>`;
  d.onclick = e => { if (e.target === d || e.target.closest('button')) d.remove(); };
  fx.appendChild(d); d.querySelector('button').focus();
}
if (S.opt.pickMode && (!navigator.webdriver || localStorage.getItem('rs-mode-modal'))) setTimeout(modeModal, 300);   // automated tests skip the picker unless they ask for it
if (S.opt.seenVer !== GAME_VERSION) { if (!isNew && S.opt.seenVer) setTimeout(changelogModal, 800); S.opt.seenVer = GAME_VERSION; }

/* ======================= SKILL UNLOCKS (a skill guide, like RuneScape 3's) =======================
   Everything a skill's level unlocks: its own actions, tools, gear you can wear, spells, prayers, abilities and quest steps. */
let uiUL = { k: '', cat: 'All' };
function unlocksOf(k) {
  const rows = [], seen = new Set(), add = r => { const key = r.cat + '|' + r.name + '|' + r.lv; if (!seen.has(key)) { seen.add(key); rows.push(r); } };
  for (const ac of SKILLS[k].actions || []) {
    if (/^g_/.test(ac.id)) continue;   // guild copies of the same action
    const up = ac.group === 'Upgrades' && /^(\S+) .+ \+(\d+)$/.exec(ac.name);   // 330 item upgrades read better as one row per metal and step
    if (up) { const key = `${up[1]} +${up[2]}`, r = rows.find(x => x.upk === key);
      if (r) { r.n++; r.lv = Math.min(r.lv, ac.lv || 1); r.note = `${r.n} items`; } else rows.push({ upk: key, n: 1, lv: ac.lv || 1, cat: 'Upgrades', name: `${up[1]} gear to +${up[2]}`, icon: itemSvg(Object.keys(ac.out || {})[0] || ac.icon), note: '1 item', act: ac.id, grp: ac.group });
      continue; }
    const ic = [ac.icon, ...Object.keys(ac.out || {})].find(id => id && ITEMS[id]);
    add({ lv: ac.lv || 1, cat: ac.group || 'Actions', name: ac.name, icon: ic ? itemSvg(ic) : svg(SKICON[k]), note: ac.xp ? `${fmt(ac.xp)} xp` : '', act: ac.id, grp: ac.group || '' });
  }
  for (const id in ITEMS) {
    const it = ITEMS[id];
    if (it.tool && it.tool.skill === k) add({ lv: it.tool.lv || 1, cat: 'Tools', name: it.name, icon: itemSvg(id), note: (it.ex || '').replace(/ ?Needs [^.]+\./, '').trim() });
    else if (it.req && it.req[k]) { const also = Object.entries(it.req).filter(([s]) => s !== k && SKILLS[s]).map(([s, l]) => `${SKILLS[s].name} ${l}`);
      add({ lv: it.req[k], cat: it.slot ? 'Gear' : 'Items', name: it.name, icon: itemSvg(id), note: [it.slot ? 'Wear or wield' : 'Use', also.length ? 'also needs ' + also.join(', ') : ''].filter(Boolean).join(' · ') }); }
  }
  if (k === 'magic') for (const sp of SPELLS) add({ lv: sp.lv, cat: 'Combat spells', name: sp.name, icon: itemSvg(ITEMS[(sp.el || 'wind') + '_rune'] ? (sp.el || 'wind') + '_rune' : 'wind_rune'), note: `max hit ${sp.max}${sp.aoe ? ' · hits every enemy' : sp.leech ? ` · heals ${Math.round(sp.leech * 100)}% of the damage` : ''}` });
  if (k === 'prayer') for (const pr of PRAYERS) add({ lv: pr.lv, cat: 'Prayers', name: pr.name, icon: svg(SKICON.prayer), note: pr.desc || '' });
  for (const ab of ABILITIES) if (ab.skill === k) add({ lv: ab.lv || 1, cat: 'Abilities', name: ab.name, icon: svg(SKICON[k]), note: ab.desc || '' });
  for (const q of QUESTS) for (const st of q.steps || []) if (st.t === 'lv' && st.skill === k) add({ lv: st.lv, cat: 'Quests', name: q.name, icon: svg(SHAPE.key('#e0b040')), note: q.chapter ? `Main story, chapter ${q.chapter}` : 'Quest step' });
  return rows.sort((a, b) => a.lv - b.lv || a.name.localeCompare(b.name));
}
function unlocksModal(k) {
  if (!SKILLS[k]) k = 'attack';
  if (uiUL.k !== k) uiUL = { k, cat: 'All' };
  document.querySelector('.modal.ulm')?.remove();
  const rows = unlocksOf(k), L = lvl(S.skills[k]), cats = ['All', ...new Set(rows.map(r => r.cat))];
  if (!cats.includes(uiUL.cat)) uiUL.cat = 'All';
  const list = uiUL.cat === 'All' ? rows : rows.filter(r => r.cat === uiUL.cat), next = rows.find(r => r.lv > L);
  const got = rows.filter(r => r.lv <= L).length;
  let html = '', marked = false;
  for (const r of list) {
    if (!marked && r.lv > L) { marked = true; html += `<div class="ulnow" id="ulnow">Your level: ${L}${next ? ` · next unlock at level ${next.lv}` : ''}</div>`; }
    html += `<div class="ulr ${r.lv <= L ? 'got' : ''} ${r.act ? 'go' : ''}" ${r.act ? `data-ulact="${esc(r.act)}" data-ulgrp="${esc(r.grp)}" tabindex="0" role="button"` : ''}><b class="ullv">${r.lv}</b><span class="pi mini">${r.icon}</span><span class="ult"><b>${esc(r.name)}</b><small>${uiUL.cat === 'All' ? `${esc(r.cat)}${r.note ? ' · ' : ''}` : ''}${esc(r.note)}</small></span>${r.lv <= L ? '<span class="ulok" aria-label="Unlocked">✓</span>' : ''}</div>`;
  }
  if (!marked) html += `<div class="ulnow" id="ulnow">Your level: ${L}${list.length ? ' · everything here is unlocked' : ''}</div>`;
  const d = document.createElement('div'); d.className = 'modal ulm';
  d.innerHTML = `<div class="panel ulp" role="dialog" aria-modal="true" aria-label="${esc(SKILLS[k].name)} unlocks">
    <div class="ulh"><span class="pi">${svg(SKICON[k])}</span><div><h2>${esc(SKILLS[k].name)} unlocks</h2><small class="dim">Level ${L} · ${got}/${rows.length} unlocked${next ? ` · next: ${esc(next.name)} at ${next.lv}` : ''}</small></div>
      <select data-ulsk aria-label="Skill">${ORDER.map(s => `<option value="${s}" ${s === k ? 'selected' : ''}>${esc(SKILLS[s].name)}</option>`).join('')}</select><button class="btn mini" data-close>Close</button></div>
    <div class="styles ultabs" role="tablist">${cats.map(c => `<button role="tab" data-ulcat="${esc(c)}" aria-pressed="${c === uiUL.cat}">${esc(c)} <small>${c === 'All' ? rows.length : rows.filter(r => r.cat === c).length}</small></button>`).join('')}</div>
    <div class="ullist">${html || '<p class="dim">Nothing here yet.</p>'}</div></div>`;
  d.onclick = e => {
    const c = e.target.closest('[data-ulcat]'); if (c) { uiUL.cat = c.dataset.ulcat; unlocksModal(k); return; }
    const a = e.target.closest('[data-ulact]');
    if (a) { d.remove(); S.tab = 'skills'; S.view = k; if (a.dataset.ulgrp) uiG[k] = a.dataset.ulgrp; shownView = null; render(); renderSide(true);
      setTimeout(() => { let el = document.querySelector(`[data-act="${CSS.escape(a.dataset.ulact)}"]`);
        if (!el && a.dataset.ulgrp) { const g = [...document.querySelectorAll('[data-grp]')].find(b => b.dataset.grp === a.dataset.ulgrp); if (g) { g.click(); el = document.querySelector(`[data-act="${CSS.escape(a.dataset.ulact)}"]`); } }
        if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.add('hint'); setTimeout(() => el.classList.remove('hint'), 3000); } }, 60); return; }
    if (e.target === d || e.target.closest('[data-close]')) d.remove();
  };
  d.onchange = e => { if (e.target.matches('[data-ulsk]')) { uiUL = { k: e.target.value, cat: 'All' }; unlocksModal(e.target.value); } };
  d.onkeydown = e => { if (e.key === 'Enter' && e.target.matches('[data-ulact]')) e.target.click(); };
  fx.appendChild(d);
  const now = d.querySelector('#ulnow'), box = d.querySelector('.ullist'); if (now && box) box.scrollTop = Math.max(0, now.offsetTop - box.offsetTop - box.clientHeight * .35);
  d.querySelector('[data-close]').focus({ preventScroll: true });
}

/* ======================= DESKTOP (STEAM) BUILD ======================= */
let deskFull = false;
function deskSave() { S.t = Date.now(); const j = JSON.stringify(S); try { localStorage.setItem(KEY, j); } catch (e) {} if (DESK) try { return DESK.saveNow ? DESK.saveNow(j) : (DESK.writeSave(j), true); } catch (e) {} return false; }
if (DESK) {
  try { deskFull = !!DESK.fullscreen(); } catch (e) {}
  if (DESK.onFullscreen) DESK.onFullscreen(v => { deskFull = v; if (S.tab === 'options') renderSide(true); });
  if (DESK.onClose) DESK.onClose(deskSave);   // the app asks the game to save before it closes
}
function deskBackupModal() {
  const list = (DESK && DESK.backups && DESK.backups()) || [];
  const d = document.createElement('div'); d.className = 'modal';
  d.innerHTML = `<div class="panel" role="dialog" aria-modal="true" aria-label="Restore a backup"><h2>Restore a backup</h2>
    <p class="dim">Your save file is copied here once an hour. Restoring replaces your current progress with the backup; your current save is backed up first.</p>
    ${list.length ? list.map(b => `<div class="row"><span>${new Date(b.t).toLocaleString()} <small class="dim">${fmt(Math.round(b.size / 1024))} KB</small></span><button class="btn mini" data-dbak="${esc(b.name)}">Restore</button></div>`).join('') : '<p class="dim">No backups yet. The first one is made an hour after you start playing.</p>'}
    <div class="btns"><button class="btn" data-do="dfolder" data-k="backups">Open backup folder</button><button class="btn" data-close>Close</button></div></div>`;
  d.onclick = e => {
    const b = e.target.closest('[data-dbak]');
    if (b) { const j = DESK.readBackup(b.dataset.dbak); let o = null; try { o = j && JSON.parse(j); } catch (err) {}
      if (!o) { msg("That backup couldn't be read.", 'warn'); return; }
      deskSave(); S = merge(o); S.t = Date.now(); d.remove(); reboot('Backup restored.'); deskSave(); return; }
    if (e.target === d || e.target.closest('[data-close]')) d.remove();
  };
  fx.appendChild(d); (d.querySelector('[data-dbak]') || d.querySelector('[data-close]')).focus();
}
/* ---- game modes: chosen once at the start of a new game ---- */
let modeArmed = 0;
function emberOut() { if (S.mode !== 'ember') return; S.mode = 'lone'; S.st.emberOut = (S.st.emberOut || 0) + 1; msg('Your last ember goes out. You carry on as a Lone Keeper.', 'fail'); sfx('fail'); jver++; dirty = true; }
function modeModal() {
  const d = document.createElement('div'); d.className = 'modal';
  d.innerHTML = `<div class="panel" role="dialog" aria-modal="true" aria-label="Choose how to play"><h2>Choose how to play</h2><p>You can't switch into a harder mode later, so pick now.</p>
    <div class="acts">${[['', 'Standard', 'The full game: buy and sell at the Market as you like.']].concat(Object.entries(MODES).map(([k, m]) => [k, `${m.badge} ${m.name}`, m.long])).map(([k, n, t]) =>
      `<button class="act" data-do="pickmode" data-m="${k}" style="text-align:left"><h3 class="sh">${esc(n)}</h3><span class="meta"><span>${esc(t)}</span></span></button>`).join('')}</div></div>`;
  fx.appendChild(d); const b = d.querySelector('[data-do=pickmode]'); if (b) b.focus();
}
function infoModal(title, html) {
  const d = document.createElement('div'); d.className = 'modal';
  d.innerHTML = `<div class="panel" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h2>${esc(title)}</h2>${html}<div class="btns"><button class="btn" data-close>Close</button></div></div>`;
  d.onclick = e => { if (e.target === d || e.target.closest('[data-close]')) d.remove(); };
  fx.appendChild(d); d.querySelector('[data-close]').focus();
}
const CONTROLS_HTML = `<h3 class="sh">Mouse and touch</h3><p>Tap an action to start it; tap it again to stop. Hover (or long-press) anything for details.</p>
  <h3 class="sh">Keyboard</h3><ul class="cl">%KEYS%<li><b>1–7</b> fire abilities in a fight</li><li><b>Esc</b> closes a window; <b>Backspace</b> goes back</li><li><b>F11</b> or <b>Alt+Enter</b> fullscreen (desktop)</li></ul>
  <h3 class="sh">Controller and Steam Deck</h3><ul class="cl"><li><b>D-pad</b> or <b>left stick</b> moves between buttons</li><li><b>A</b> presses, <b>B</b> closes or goes back</li><li><b>LB / RB</b> switch the side tabs (Skills, Bank, Gear, Options)</li><li><b>Right stick</b> scrolls</li><li><b>Start</b> opens Options, <b>Back/View</b> opens the Journal</li><li>The touchscreen and trackpads work as a mouse too.</li></ul>`;
const CREDITS_HTML = `<p><b>Runestone Idle</b> · version ${esc(GAME_VERSION)}</p>
  <p>Game design and direction: <b>OxiiGiin-Dev</b>.<br>Made with the help of Claude by Anthropic.</p>
  <p>All art is drawn in code and all music and sound effects are synthesised by the game itself.</p>
  <h3 class="sh">Fonts</h3><ul class="cl"><li>Atkinson Hyperlegible by the Braille Institute of America, SIL Open Font License 1.1</li><li>IM Fell English SC by Igino Marini, SIL Open Font License 1.1</li></ul>
  <h3 class="sh">Software</h3><ul class="cl"><li>Electron (MIT License), including Chromium and Node.js</li><li>steamworks.js (MIT License) and the Steamworks SDK by Valve</li></ul>
  <p class="dim">Full license texts ship with the game in THIRD_PARTY_NOTICES.txt. Runestone Idle is an independent game and is not affiliated with or endorsed by any other game or company.</p>`;

// Keyboard shortcuts (not while typing)
// rebindable in Options › Keyboard keys: [id, label, kind, target, default key]
const KEY_ACTS = [['skills', 'Skills', 'tab', 'skills', 's'], ['bank', 'Bank', 'tab', 'bank', 'b'], ['gear', 'Gear', 'tab', 'gear', 'g'], ['options', 'Options', 'tab', 'options', 'o'],
  ['journal', 'Journal', 'view', 'journal', 'j'], ['map', 'Map', 'view', 'map', 'm'], ['market', 'Market', 'view', 'market', 'k'], ['workers', 'Workers', 'view', 'workers', 'w'], ['rekindle', 'Rekindle', 'view', 'prestige', 'r']];
const keyOf = id => ((S.opt.keys || {})[id] ?? KEY_ACTS.find(k => k[0] === id)[4]);
const keyName = k => !k ? '—' : k === ' ' ? 'Space' : k.length === 1 ? k.toUpperCase() : k[0].toUpperCase() + k.slice(1);
let rebinding = null;
document.addEventListener('keydown', e => {   // capture the next key while rebinding
  if (!rebinding) return; e.preventDefault(); e.stopImmediatePropagation();
  const id = rebinding; rebinding = null; const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (k === 'Escape') { renderSide(true); return; }
  if (/^[1-7]$/.test(k) || ['Backspace', 'Tab', 'Enter', 'Shift', 'Control', 'Alt', 'Meta', 'F11'].includes(k)) { msg(`${keyName(k)} is used for something else. Pick another key.`, 'warn'); renderSide(true); return; }
  const keys = S.opt.keys = S.opt.keys || {}, other = KEY_ACTS.find(x => x[0] !== id && keyOf(x[0]) === k);
  if (other) keys[other[0]] = keyOf(id);   // swap with whatever had it
  keys[id] = k; msg(`${KEY_ACTS.find(x => x[0] === id)[1]} is now ${keyName(k)}${other ? `; ${other[1]} moved to ${keyName(keys[other[0]])}` : ''}.`, 'sys'); save(); renderSide(true);
}, true);
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || (e.target.closest && e.target.closest('input,textarea,select'))) return;
  if (e.key === 'Backspace' && !document.querySelector('.modal')) { const b = document.getElementById('navback'); if (b) { e.preventDefault(); b.click(); } return; }
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key, ka = KEY_ACTS.find(x => keyOf(x[0]) === key); if (!ka || document.querySelector('.modal')) return; const k = [ka[2], ka[3]];
  if (k[0] === 'view' && k[1] === 'prestige' && !rekindleKnown()) return;
  if (k[0] === 'tab') { S.tab = k[1]; renderSide(true); } else { S.tab = 'skills'; S.view = k[1]; shownView = null; stageEl.scrollTop = 0; render(); renderSide(true); }
});

// Controller / Steam Deck: D-pad or left stick moves focus, A presses, B closes or goes back,
// LB/RB switch side tabs, right stick scrolls, Start opens Options, Back opens the Journal.
const PAD = { held: {}, next: {}, raf: 0 };
function padTargets() {
  const top = [...document.querySelectorAll('.modal')].pop(), root = top || document;
  return [...root.querySelectorAll('button,[tabindex="0"],input,select,a[href],summary')].filter(el => {
    if (el.disabled || el.closest('[hidden]')) return false;
    const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2 && r.bottom > -2000 && r.top < innerHeight + 2000;
  });
}
function padMove(dx, dy) {
  const list = padTargets(); if (!list.length) return;
  const cur = document.activeElement && list.includes(document.activeElement) ? document.activeElement : null;
  if (!cur) { const vis = list.find(el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; }) || list[0]; padFocus(vis); return; }
  const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2; let best = null, bs = 1e9;
  for (const el of list) { if (el === cur) continue;
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, along = (x - ax) * dx + (y - ay) * dy, across = Math.abs((x - ax) * dy + (y - ay) * dx);
    if (along <= 4) continue; const sc = along + across * 2.5; if (sc < bs) { bs = sc; best = el; } }
  if (best) padFocus(best);
}
function padFocus(el) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
function padAdjust(dir) {   // left/right on a slider or a list changes its value
  const el = document.activeElement; if (!el) return false;
  if (el.type === 'range') { el.value = +el.value + dir * (+el.step || 1) * 5; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true; }
  if (el.tagName === 'SELECT') { el.selectedIndex = Math.max(0, Math.min(el.options.length - 1, el.selectedIndex + dir)); el.dispatchEvent(new Event('change', { bubbles: true })); return true; }
  return false;
}
function padBack() {
  const m = [...document.querySelectorAll('.modal')].pop(); if (m) { m.remove(); return; }
  if (document.querySelector('.menu')) { closeMenu(); return; }
  const b = document.getElementById('navback'); if (b) b.click();
}
function padTab(dir) { const T = ['skills', 'bank', 'gear', 'options']; S.tab = T[(T.indexOf(S.tab) + dir + T.length) % T.length]; renderSide(true); }
// Steam Deck: open Steam's floating keyboard over a text box chosen with the controller
function deckKeyboard(el) { if (!DESK || !DESK.keyboard || !DESK.steam) return; const r = el.getBoundingClientRect(), d = devicePixelRatio || 1; try { DESK.keyboard({ x: r.left * d, y: r.top * d, w: r.width * d, h: r.height * d }); } catch (e) {} }
document.addEventListener('focusin', e => { if (document.body.classList.contains('pad') && e.target.matches && e.target.matches('input[type=text],input[type=search],input:not([type]),textarea')) deckKeyboard(e.target); });
function padPoll() {
  PAD.raf = 0; const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : []; if (!pads.length) return;
  const g = pads[0], now = performance.now(), ax = g.axes || [], btn = i => !!(g.buttons[i] && g.buttons[i].pressed);
  const press = (k, on, fn, rep) => { if (!on) { PAD.held[k] = 0; return; } if (!PAD.held[k]) { PAD.held[k] = 1; PAD.next[k] = now + 350; fn(); document.body.classList.add('pad'); } else if (rep && now >= PAD.next[k]) { PAD.next[k] = now + 110; fn(); } };
  press('up', btn(12) || ax[1] < -.6, () => padMove(0, -1), 1); press('down', btn(13) || ax[1] > .6, () => padMove(0, 1), 1);
  press('left', btn(14) || ax[0] < -.6, () => padAdjust(-1) || padMove(-1, 0), 1); press('right', btn(15) || ax[0] > .6, () => padAdjust(1) || padMove(1, 0), 1);
  press('a', btn(0), () => { const el = document.activeElement; if (el && el.matches && el.matches('input[type=text],input[type=search],input:not([type]),textarea')) { el.focus(); deckKeyboard(el); } else if (el && el !== document.body) el.click(); else padMove(0, 1); });
  press('b', btn(1), padBack); press('lb', btn(4), () => padTab(-1)); press('rb', btn(5), () => padTab(1));
  press('start', btn(9), () => { S.tab = 'options'; renderSide(true); }); press('back', btn(8), () => { S.tab = 'skills'; S.view = 'journal'; shownView = null; render(); renderSide(true); });
  if (Math.abs(ax[3] || 0) > .2) { const sc = window.matchMedia('(min-width:900px)').matches ? stageEl : document.scrollingElement; sc.scrollBy(0, ax[3] * 18); }
  PAD.raf = requestAnimationFrame(padPoll);
}
addEventListener('gamepadconnected', () => { if (!PAD.raf) PAD.raf = requestAnimationFrame(padPoll); });
addEventListener('mousemove', () => document.body.classList.remove('pad'), { passive: true });

// Steam rich presence: what the player is doing, shown to their friends
let presKey = '';
function presence() {
  if (!DESK || !DESK.presence || !DESK.steam) return;
  const a = S.act, place = MAPR[S.loc] ? MAPR[S.loc].name : '';
  let p = { kind: 'Idle', place, text: `Idling in ${place}` };
  if (a && a.s === 'combat' && MON[a.a]) p = { kind: 'Combat', foe: MON[a.a].name, place, text: `Fighting ${MON[a.a].name}` };
  else if (a && a.s === 'dungeoneering') p = { kind: 'Delve', skill: SKILLS.dungeoneering.name, level: lvl(S.skills.dungeoneering), place, text: `Delving (level ${lvl(S.skills.dungeoneering)})` };
  else if (a && SKILLS[a.s]) p = { kind: 'Skill', skill: SKILLS[a.s].name, level: lvl(S.skills[a.s]), place, text: `Training ${SKILLS[a.s].name} (level ${lvl(S.skills[a.s])})` };
  const k = JSON.stringify(p); if (k === presKey) return; presKey = k; try { DESK.presence(p); } catch (e) {}
}
if (DESK) { presence(); setInterval(presence, 10000); }
addEventListener('focus', () => { if (AC) audioApply(); }); addEventListener('blur', () => { if (AC) audioApply(); });
document.addEventListener('visibilitychange', () => { if (AC) audioApply(); });

window.RSD = { get S() { return S; }, start, have, processMach, machHtml, gmStock, gmBuy, perk, render, step, save, speedOf, buff, drink, lightIncense, summon, fight: startFight, mBuy, ledgerTick, emberOut, clueStart, openCasket, clueAct, bumpVer: () => { jver++; mver++; }, gainXp, qp, qStatus, qReqs, prestOk, prestGain, prestige, shardsHeld, keeperRank, rekindleKnown, qStory, clogTitles, bossAt, offence, foeDef, buff, give, stackCap, bankSlots, usedSlots, strikeVal, ITEMS, card };
}
