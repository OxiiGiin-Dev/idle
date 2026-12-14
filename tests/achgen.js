// builds /tmp/ach.html: one 256px tile per achievement
const fs=require('fs');global.window={};
const src=fs.readFileSync('/home/claude/idle/art.js','utf8')+fs.readFileSync('/home/claude/idle/content.js','utf8');
eval(src+`
const itemSvg = id => svg(ITEMS[id].art || SHAPE[ITEMS[id].shape](ITEMS[id].color));
const STARSVG='<svg viewBox="0 0 32 32"><path d="M16 3l3.7 8.4 9.1.9-6.9 6.1 2 9-7.9-4.7-7.9 4.7 2-9-6.9-6.1 9.1-.9z" fill="#ffd23f" stroke="#000" stroke-width="1.5"/></svg>';
const TIER=['#b07a3a','#c9ccd2','#ffd23f','#c77dff'];
const sh=n=>n>=1e6?n/1e6+'M':n>=1e3?n/1e3+'K':''+n;
const MONBY=Object.fromEntries(MONSTERS.map(m=>[m.id,m]));
function look(a){
  const id=a.id; let m;
  if(m=id.match(/^lv(50|99)_(.+)$/)) return [svg(SKICON[m[2]]), m[1]==='99'?2:0, m[1]];
  if(m=id.match(/^total(\\d+)$/)) { const n=+m[1]; return [STARSVG, n>=2970?3:n>=2000?2:n>=1000?1:0, n>=2970?'MAX':sh(n)]; }
  if(m=id.match(/^kills(\\d+)$/)) return [svg(SKICON.attack), [100,1000,10000].indexOf(+m[1]), sh(+m[1])];
  if(m=id.match(/^bounty_(.+)$/)) return [monSvg(MONBY[m[1]]), 1, ''];
  if(m=id.match(/^delve_(\\d+)$/)) return [monSvg(BOSSES[+m[1]]), +m[1]>=11?3:+m[1]>=6?2:1, ''];
  if(m=id.match(/^depth(\\d+)$/)) return [svg(SKICON.dungeoneering), +m[1]>=20?2:+m[1]>=10?1:0, m[1]];
  if(m=id.match(/^clog(\\d+|_all)$/)) return [svg(SHAPE.chest('#a0703a')) , m[1]==='_all'?3:+m[1]>=100?2:+m[1]>=50?1:0, m[1]==='_all'?'ALL':m[1]];
  if(m=id.match(/^pets(\\d+)$/)) return [monSvg({kind:'critter',color:'#d8a868'}), +m[1]>=34?3:+m[1]>=10?2:+m[1]>=5?1:0, +m[1]>=34?'ALL':m[1]];
  if(m=id.match(/^gold(\\d+)$/)) return [itemSvg('coins'), [1e5,1e6,1e7].indexOf(+m[1]), sh(+m[1])];
  if(id==='trade1') return [svg(SKICON.thieving), 0, ''];
  if(m=id.match(/^mk(\\d+)$/)) return [svg(SKICON.thieving), +m[1]>=1e6?2:1, sh(+m[1])];
  if(id==='up_first') return [svg(SKICON.construction), 0, ''];
  if(id==='up_max') return [svg(SKICON.construction), 2, 'MAX'];
  if(id==='quest1') return [svg(SHAPE.key('#e0b040')), 0, ''];
  if(id==='questall') return [svg(SHAPE.crown('#ffd23f')), 3, ''];
  if(id==='made10k') return [svg(SKICON.crafting), 1, '10K'];
  if(m=id.match(/^slay(\\d+)$/)) return [svg(SKICON.slayer), +m[1]>=200?3:+m[1]>=50?2:+m[1]>=10?1:0, m[1]];
  if(id==='explorer') return [svg(SKICON.agility), 2, ''];
  if(id==='first_worker') return [svg(SKICON.construction), 0, ''];
  if(id==='five_workers') return [svg(SKICON.construction), 1, '5'];
  if(id==='full_bunkhouse') return [svg(SKICON.construction), 2, ''];
  if(id==='dual_wield') return [itemSvg('iron_dagger'), 0, 'x2'];
  if(id==='starloam') return [itemSvg('star_compost'), 1, ''];
  if(id==='bank_tabs') return [itemSvg('bucket'), 0, ''];
  if(id==='chal_easy') return [svg(SKICON.agility), 1, 'EASY'];
  if(id==='chal_all') return [svg(SKICON.agility), 3, 'ALL'];
  if(id==='heist1') return [itemSvg('bronze_lockpick'), 0, ''];
  if(id==='heist50') return [itemSvg('embersteel_lockpick'), 2, '50'];
  if(id==='laps100') return [svg(SKICON.agility), 1, '100'];
  if(id==='traps100') return [svg(SKICON.hunter), 1, '100'];
  if(id==='perfect100') return [itemSvg('perfect_bluefin'), 1, '100'];
  if(id==='vat1') return [itemSvg('potion_3'), 0, ''];
  if(id==='vat100') return [itemSvg('potion_9'), 2, '100'];
  if(id==='prize1') return [itemSvg('squash'), 1, ''];
  if(id==='tele1') return [svg(SKICON.magic), 0, ''];
  if(id==='superior1') return [monSvg(MONBY.brute), 1, ''];
  if(id==='nemesis') return [svg(SKICON.slayer), 3, 'MAX'];
  if(id==='bossuniq1') return [itemSvg('prism_heart'), 1, ''];
  if(id==='clogpage') return [svg(SHAPE.chest('#a0703a')), 1, '1'];
  if(id==='kittool') return [itemSvg('kit_woodcutting_tool'), 2, ''];
  if(id==='kitpair') return [itemSvg('kit_smithing_off'), 2, ''];
  if(id==='kitset') return [itemSvg('kit_mining_body'), 3, ''];
  if(id==='thread100') return [itemSvg('linen'), 1, '100'];
  if(id==='arch10') return [itemSvg('art_dig_3_1'), 1, '10'];
  if(id==='finisher') return [svg(SKICON.strength), 2, ''];
  if(id==='sets3') return [itemSvg('steel_platebody'), 0, '3'];
  if(id==='bossuniqall') return [itemSvg('fallen_star_ring'), 3, 'ALL'];
  if(id==='legend1') return [itemSvg('serpent_buckler'), 2, ''];
  if(id==='legendall') return [itemSvg('admirals_mantle'), 3, 'ALL'];
  if(id==='fleet1') return [svg(SKICON.sailing), 1, ''];
  if(id==='star1') return [itemSvg('stardust'), 2, ''];
  if(id==='trophy1') return [itemSvg('trophy_bluefin'), 2, ''];
  if(id==='collector1') return [itemSvg('art_dig_0_0'), 1, ''];
  if(id==='cons1') return [itemSvg('starlight_5'), 2, ''];
  if(id==='flawless1') return [itemSvg('flawless_garnet'), 1, ''];
  if(id==='master1') return [itemSvg('steel_sword_p1'), 2, ''];
  if(id==='trail1') return [itemSvg('wolf_pelt'), 2, ''];
  if(id==='bond5') return [itemSvg('pouch_3'), 2, ''];
  if(id==='bless1') return [itemSvg('bones'), 2, ''];
  if(id==='race1') return [itemSvg('grace_mark'), 2, ''];
  if(id==='exped1') return [itemSvg('grace_mark'), 1, ''];
  if(id==='elite1') return [itemSvg('graceful_boots'), 2, ''];
  if(id==='bp1') return [itemSvg('blueprint_piece'), 2, ''];
  if(id==='ancient1') return [itemSvg('elm_heartwood')||itemSvg('logs'), 2, ''];
  if(id==='colony') return [itemSvg('pearl'), 2, ''];
  if(id==='fittedout') return [itemSvg('ship_kit_3'), 2, 'MAX'];
  if(m=id.match(/^prest(\\d+)$/)) return [STARSVG, +m[1]>=10?3:+m[1]>=5?2:1, m[1]];
  throw new Error('no icon for '+id);
}
const tiles=ACHIEVEMENTS.map(a=>{const [ic,t,lab]=look(a),c=TIER[Math.max(0,t)];
  return '<div class="t" id="'+a.id+'" style="--c:'+c+'"><div class="ic">'+ic+'</div>'+(lab?'<b>'+lab+'</b>':'')+'</div>';}).join('');
fs.writeFileSync('/tmp/ach.html','<html><head><style>body{margin:0;display:flex;flex-wrap:wrap;gap:8px;background:#000;width:2200px}'+
'.t{position:relative;width:256px;height:256px;box-sizing:border-box;border-radius:40px;border:14px solid var(--c);background:radial-gradient(circle at 50% 38%,#5a4630,#1a130b 75%);box-shadow:inset 0 0 0 4px #000;overflow:hidden}'+
'.ic{position:absolute;inset:26px 26px 40px 26px}.ic svg{width:100%;height:100%}'+
'b{position:absolute;bottom:8px;left:0;right:0;text-align:center;font:900 54px/1 Georgia,serif;color:#fff3cf;-webkit-text-stroke:4px #000;paint-order:stroke fill;text-shadow:0 3px 0 #000}</style></head><body>'+tiles+'</body></html>');
console.log(ACHIEVEMENTS.length,'tiles');
`);
