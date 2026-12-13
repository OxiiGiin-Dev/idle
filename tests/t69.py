import json,time,re
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
XPT=json.loads(re.search(r"XPT=(\[[^\]]*\])",open('/tmp/cbal.py').read()).group(1))
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S;"+js+"})()")
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':1366,'height':900}); E=[]; pg.on('pageerror',lambda x:E.append(str(x)))
    sk={k:XPT[59] for k in ['attack','strength','defence','vitality']}
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps({'t':now,'tab':'bank','view':'combat','guide':{'i':0,'on':0},'skills':sk,'cb':{'hp':60},'bank':{'bladefin':50,'potion_0':3},'act':{'s':'combat','a':'troll'},'opt':{'autoPotC':False}})))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(600); pg.evaluate("document.querySelector('.modal')?.remove()")
    print('cure item', run(pg,"return JSON.stringify(RSD.ITEMS.potion_0.fx)"))
    pg.evaluate("()=>{const S=RSD.S; S.cb.dots={poison:{st:3,base:6,left:6,next:3,n:2},bleed:{st:1,base:4,left:5,next:2,n:0}}}")
    pg.wait_for_timeout(1500)
    print('chips', pg.evaluate("[...document.querySelectorAll('.cbox .tag')].map(t=>t.textContent+' | '+t.title).join(' ;; ')"))
    pg.screenshot(path='/tmp/dots.png')
    pg.click('[data-bank="potion_0"]'); pg.wait_for_timeout(200)
    opts=pg.evaluate("[...document.querySelectorAll('.menu [data-mi]')].map(x=>x.textContent)"); print(opts[:3])
    pg.click('.menu [data-mi="%d"]' % [i for i,o in enumerate(opts) if o.startswith('Drink')][0]); pg.wait_for_timeout(300)
    print('after cure', run(pg,"return JSON.stringify(S.cb.dots)"))
    print(E)
