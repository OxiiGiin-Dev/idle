import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':1000})
    def go(s=None):
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        if s: pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(s)))
        pg.goto(U); pg.wait_for_timeout(400); return pg
    pg=go(); pg.click('[data-skill=mining]'); pg.click('[data-act=copper_ore]')
    clicked=False
    for i in range(160):
        pg.wait_for_timeout(500)
        if not clicked and pg.query_selector('#rocker'): pg.click('#rocker', force=True); clicked=True; pg.screenshot(path='/tmp/m0.png')
    pg.screenshot(path='/tmp/m1.png')
    print('rocker clicked:',clicked); print(pg.inner_text('#log')[-500:].replace('\n',' | ')); pg.close()
    X=13034431
    s={'skills':{'mining':X,'agility':X,'smithing':X},'belt':{'mining':'celestium_pick'},'act':{'s':'mining','a':'gemrock3','p':0},'view':'mining','tab':'skills','t':now-3600e3}
    pg=go(s); print('gems:',pg.inner_text('.modal').replace('\n',' ')[:300]); pg.close()
    s={'skills':{'mining':300000},'belt':{'mining':'iron_pick'},'act':{'s':'mining','a':'iron_ore','p':0},'view':'mining','tab':'skills','t':now-3*3600e3}
    pg=go(s); print('iron 3h:',pg.inner_text('.modal').replace('\n',' ')[:300]); pg.close()
    s={'skills':{'smithing':300000},'bank':{'iron_ore':10,'iron_spirit':3},'act':{'s':'smithing','a':'iron_bar','p':0},'view':'smithing','tab':'skills','t':now-60000}
    pg=go(s); print('spirit:',pg.inner_text('.modal').replace('\n',' ')[:300] if pg.query_selector('.modal') else 'no modal'); pg.close()
    print('errors',errs)
