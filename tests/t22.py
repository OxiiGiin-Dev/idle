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
    # 1 depletion: 2 raw fish
    s={'skills':{'cooking':0},'bank':{'raw_silverfry':2},'view':'cooking','tab':'skills','t':now}
    pg=go(s); pg.click('[data-act=silverfry]'); pg.wait_for_timeout(6500)
    print('deplete:',pg.inner_text('#log')[-250:].replace('\n',' | ')); print('doing:',pg.inner_text('#doing')); pg.close()
    # 2 tool too weak: bronze pick on iron? tier gap: iron tier1 ok; try verdite (tier6) with bronze
    s={'skills':{'mining':600000},'belt':{'mining':'bronze_pick'},'view':'mining','tab':'skills','t':now}
    pg=go(s); pg.click('[data-act=verdite_ore]'); pg.wait_for_timeout(200); print('weak:',pg.inner_text('#log')[-200:].replace('\n',' | '))
    pg.hover('[data-act=gold_ore]'); pg.wait_for_timeout(150); print('tip:',pg.inner_text('.tip').replace('\n',' | ')[:350])
    pg.close()
    # 3 xp per break, offline: iron pick vs celestium pick on iron rock
    for pick in ['iron_pick','cobalt_pick']:
        s={'skills':{'mining':400000,'agility':0},'belt':{'mining':pick},'act':{'s':'mining','a':'iron_ore','p':0},'view':'mining','tab':'skills','t':now-3600e3}
        pg=go(s); print(pick,':',pg.inner_text('.modal').replace('\n',' ')[:150]); pg.close()
    # 4 bonfire relight rules + incense
    s={'skills':{'firemaking':600000,'dungeoneering':0},'bank':{'pine_logs':100,'ashes':10,'sweetleaf':10,'incense_0':3},'view':'firemaking','tab':'bank','t':now}
    pg=go(s); pg.click('[data-act=pine_bonfire]'); pg.wait_for_timeout(4200); pg.click('[data-act=pine_bonfire]'); pg.wait_for_timeout(300)
    print('bonfire:',pg.inner_text('#log')[-300:].replace('\n',' | '))
    pg.click('[data-bank=incense_0]'); pg.click('.menu button:has-text("Light")'); pg.wait_for_timeout(200)
    print('buffs:',pg.inner_text('#buffs').replace('\n',' '))
    pg.click('[data-tab=skills]'); pg.click('[data-skill=dungeoneering]'); pg.click('[data-act=delve0]'); pg.wait_for_timeout(300); print('delve:',pg.inner_text('#doing'))
    print('errors',errs)
