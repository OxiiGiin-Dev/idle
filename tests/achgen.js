// builds /tmp/ach.html: one 256px tile per achievement
const fs=require('fs');global.window={};
const src=fs.readFileSync('/home/claude/idle/art.js','utf8')+fs.readFileSync('/home/claude/idle/content.js','utf8');
eval(src+`
const itemSvg = id => svg(SHAPE[ITEMS[id].shape](ITEMS[id].color));
const STAR='<svg viewBox="0 0 32 32"><path d="M16 3l3.7 8.4 9.1.9-6.9 6.1 2 9-7.9-4.7-7.9 4.7 2-9-6.9-6.1 9.1-.9z" fill="#ffd23f" stroke="#000" stroke-width="1.5"/></svg>';
const TIER=['#b07a3a','#c9ccd2','#ffd23f','#c77dff'];
const sh=n=>n>=1e6?n/1e6+'M':n>=1e3?n/1e3+'K':''+n;
const MONBY=Object.fromEntries(MONSTERS.map(m=>[m.id,m]));
function look(a){
  const id=a.id; let m;
  if(m=id.match(/^lv(50|99)_(.+)$/)) return [svg(SKICON[m[2]]), m[1]==='99'?2:0, m[1]];
  if(m=id.match(/^total(\\d+)$/)) { const n=+m[1]; return [STAR, n>=2970?3:n>=2000?2:n>=1000?1:0, n>=2970?'MAX':sh(n)]; }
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
  if(m=id.match(/^prest(\\d+)$/)) return [STAR, +m[1]>=10?3:+m[1]>=5?2:1, m[1]];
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
