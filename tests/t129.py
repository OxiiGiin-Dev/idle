# 0.30.1: thievery heat removed, flat +15% loot
import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':1280,'height':800}); pg.on('pageerror',lambda e:errs.append(str(e)))
    st={'t':now-2*3600000,'skills':{'thieving':200000},'wanted':{'farms':100},'guide':{'i':0,'on':0},'view':'thieving','tab':'skills'}
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(1200); pg.evaluate("document.querySelector('.modal')?.remove()")
    print('old heat field dropped:', pg.evaluate("RSD.S.wanted===undefined"))
    print('tags:', pg.evaluate("[...document.querySelectorAll('#acts .wk')].map(e=>e.innerText).filter(t=>/Loot|Heat/.test(t)).slice(0,3)"))
    a=pg.evaluate("[...document.querySelectorAll('#acts [data-act]:not([disabled])')].map(e=>e.dataset.act)[0]")
    pg.evaluate(f"RSD.start('thieving','{a}')"); pg.wait_for_timeout(6000)
    print('stealing',a,'coins',pg.evaluate("RSD.S.bank.coins"),'still on',pg.evaluate("RSD.S.act&&RSD.S.act.a"))
print('errors',errs[:3])
