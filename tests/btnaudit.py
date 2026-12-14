# every button on every skill page (outside action cards): label, role, look
import json,time,collections
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':1280,'height':720})
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(600)
    order=json.loads(pg.evaluate("JSON.stringify(SKILL_ORDER.filter(k=>SKILLS[k]))")); pg.close()
    st={'t':now,'skills':{k:1300000 for k in order},'bank':{'coins':9e9},'guide':{'i':0,'on':0},'tab':'skills','view':'woodcutting','built':{'aquarium':1,'bunkhouse':1}}
    pg=b.new_page(viewport={'width':1280,'height':720}); pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(900); pg.evaluate("document.querySelectorAll('.modal').forEach(e=>e.remove())")
    looks=collections.defaultdict(set); per={}
    JS="""()=>[...document.querySelectorAll('.stage button, .stage [role=button], .stage label.btn')].filter(b=>!b.closest('.act')&&b.getBoundingClientRect().width).map(b=>{const c=getComputedStyle(b);
      return {t:b.innerText.replace(/\\s+/g,' ').trim().slice(0,34), cls:b.className, k:b.dataset.grp!=null?'tab':b.dataset.gcat!=null?'cat':b.dataset.do?'do:'+b.dataset.do:Object.keys(b.dataset)[0]||'-',
       look:[c.borderTopStyle,c.borderTopColor,c.color,c.backgroundImage.slice(0,40)||c.backgroundColor,c.fontSize,Math.round(b.getBoundingClientRect().height)+'h',c.paddingTop+'/'+c.paddingLeft].join(' ')}})"""
    for k in order+['combat']:
        pg.evaluate("document.querySelector('[data-tab=skills]')?.click()"); kk='attack' if k=='combat' else k
        pg.evaluate(f"document.querySelector('[data-skill={kk}]')?.click()"); pg.wait_for_timeout(300)
        seen=[]; tabs=pg.evaluate("[...document.querySelectorAll('[data-grp],[data-gcat]')].map(b=>b.innerText.replace(/\\s+/g,' ').trim())")
        rows=pg.evaluate(JS)
        for i in range(len(tabs)):
            pg.evaluate(f"document.querySelectorAll('[data-grp],[data-gcat]')[{i}]?.click()"); pg.wait_for_timeout(150); rows+=pg.evaluate(JS)
        per[k]=(tabs,rows)
        for r in rows: looks[(r['k'] if r['k'] in ('tab','cat') else r['k'])+'|'+(r['cls'] or '')].add(r['look'])
    for k,(tabs,rows) in per.items():
        print(f"{k:14} TABS: {' | '.join(tabs)}")
    print('\n--- distinct looks per button kind ---')
    for key,v in sorted(looks.items()):
        if len(v)>1 or True: print(key, len(v)); [print('     ',x) for x in sorted(v)[:4]]
    lab=collections.defaultdict(set)
    for k,(tabs,rows) in per.items():
        for r in rows:
            if r['k'] not in ('tab','cat'): lab[r['k']+' '+r['t'][:22]].add(k)
    print('\n--- other buttons ---'); [print(f"{n:40} {len(s)} skills") for n,s in sorted(lab.items())]
