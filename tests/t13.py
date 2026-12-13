import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
now=int(time.time()*1000)
pots={'potion_%d'%i:20 for i in range(12)}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':1000})
    def go(s):
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(s)))
        pg.goto(U); pg.wait_for_timeout(400); return pg
    sk={k:1000000 for k in ['attack','strength','defence','vitality','prayer']}
    # offline fight vs venomous lurker with potions
    s={'skills':sk,'bank':dict(pots,starfin=200),'equip':{'weapon':{'id':'cobalt_sword','q':1}},'act':{'s':'combat','a':'lurker','mh':55,'pt':1,'mt':4,'r':0},'view':'combat','tab':'skills','cb':{'hp':70,'style':'balanced'},'t':now-30*60000}
    pg=go(s); print('fight:',pg.inner_text('.modal').replace('\n',' ')[:400]); pg.click('[data-do=closemodal]')
    print('buffs:',pg.inner_text('#buffs')); pg.screenshot(path='/tmp/p1.png'); pg.close()
    # skilling with auto skill potions
    s={'skills':{'woodcutting':100000},'bank':dict(pots),'act':{'s':'woodcutting','a':'pine_logs','p':0},'opt':{'autoBank':True,'autoPotC':True,'autoPotS':True},'view':'woodcutting','tab':'bank','t':now-20*60000}
    pg=go(s); print('skill:',pg.inner_text('.modal').replace('\n',' ')[:400]); pg.click('[data-do=closemodal]')
    pg.click('[data-bank=potion_1]'); pg.wait_for_timeout(100); print(pg.inner_text('.menu').replace('\n',' | ')); pg.click('.menu [data-mi="0"]'); pg.wait_for_timeout(1200)
    print('buffs2:',pg.inner_text('#buffs')); print(pg.inner_text('#log')[-200:])
    print('errors',errs)
