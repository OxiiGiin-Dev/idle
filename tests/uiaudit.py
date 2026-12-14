import json,time,collections,sys
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
STUB="""window.desktop={loadSave:()=>null,writeSave:()=>{},saveNow:()=>true,backups:()=>[{name:'a.json',t:Date.now(),size:40000}],readBackup:()=>null,achieve:()=>{},presence:()=>{},steam:true,version:'0.34.1',name:'Tester',
 fullscreen:v=>false,onFullscreen:()=>{},setting:(k,v)=>null,openFolder:()=>{},onClose:()=>{},quit:()=>{},log:()=>{}};"""
SIZES=[(1280,800)]
CHECK="""()=>{const out={small:[],tiny:[],over:[],clip:[]};const seen=new Set();
 for(const e of document.querySelectorAll('body *')){const r=e.getBoundingClientRect(); if(!r.width||!r.height) continue; const c=getComputedStyle(e); if(c.visibility==='hidden'||c.display==='none') continue;
  const own=[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()); const fs=parseFloat(c.fontSize);
  if(own&&fs<12){const k=(e.className||e.tagName)+':'+fs; if(!seen.has(k)){seen.add(k);out.tiny.push(k+' "'+e.textContent.trim().slice(0,30)+'"')}}
  if((e.tagName==='BUTTON'||e.getAttribute('role')==='button'||e.dataset.do)&&(r.height<22||r.width<22)&&e.offsetParent){out.small.push((e.dataset.do||e.className||e.textContent.trim()).toString().slice(0,30)+' '+Math.round(r.width)+'x'+Math.round(r.height))}
  if(own&&(c.overflow==='hidden'||c.textOverflow==='ellipsis'||c.overflowX==='hidden')&&e.scrollWidth>e.clientWidth+2) out.clip.push((e.className||e.tagName)+' "'+e.textContent.trim().slice(0,30)+'"');
 }
 out.over = document.documentElement.scrollWidth>innerWidth+1 ? ['page wider than window '+document.documentElement.scrollWidth] : [];
 for(const k in out) out[k]=[...new Set(out[k])].slice(0,12); return out}"""
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    pg=b.new_page(); pg.goto(U); pg.wait_for_timeout(300)
    order=json.loads(pg.evaluate("JSON.stringify(SKILL_ORDER)")); items=json.loads(pg.evaluate("JSON.stringify(Object.keys(ITEMS))")); pg.close()
    st={'t':int(time.time()*1000),'skills':{k:3000000 for k in order},'bank':{i:100 for i in items[:600]},'guide':{'i':0,'on':0}}
    agg=collections.defaultdict(lambda: collections.defaultdict(set))
    for W,H in SIZES:
        pg=b.new_page(viewport={'width':W,'height':H}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script(STUB+"if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto(U); pg.wait_for_timeout(900); pg.evaluate("document.querySelectorAll('.modal').forEach(e=>e.remove())")
        views=order+['journal','market','workers','map','prestige']
        for v in views:
            pg.evaluate(f"RSD.S.view='{v}';RSD.bumpVer();RSD.render()"); pg.wait_for_timeout(60)
            r=pg.evaluate(CHECK)
            for k,l in r.items():
                for x in l: agg[(W,H)][k].add(f'{v}: {x}')
        for tab in ['skills','bank','market','gear','opt']:
            el=pg.query_selector(f'[data-tab={tab}]')
            if el: el.click(); pg.wait_for_timeout(150); r=pg.evaluate(CHECK); [agg[(W,H)][k].add(f'side {tab}: {x}') for k,l in r.items() for x in l]
            if W==1280 or W==1920: pg.screenshot(path=f'/tmp/ui_{W}_{tab}.png')
        pg.evaluate("RSD.S.view='smithing';RSD.render()"); pg.wait_for_timeout(100); pg.screenshot(path=f'/tmp/ui_{W}_smith.png')
        print((W,H),'errors',errs[:2])
        pg.close()
    for sz,d in agg.items():
        print('==',sz)
        for k,s in d.items(): print(' ',k,len(s)); [print('    ',x) for x in sorted(set(y.split(': ',1)[1] for y in s))[:40]]
