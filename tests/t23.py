import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    pg=b.new_page(viewport={'width':1280,'height':1000}); pg.on('pageerror',lambda e:errs.append(str(e)))
    s={'skills':{'cooking':300000},'bank':{'potion_0':3,'starfin':5,'sea_chest':1,'incense_3':2,'copper_spirit':1,'iron_sword':1,'pouch_3':2,'brittle_bones':4,'att_keen_2':1},'view':'cooking','tab':'bank','t':now}
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(s)))
    pg.goto(U); pg.wait_for_timeout(400)
    for id in ['potion_0','starfin','sea_chest','incense_3','copper_spirit','iron_sword','pouch_3','brittle_bones','att_keen_2']:
        pg.hover(f'[data-bank="{id}"]'); pg.wait_for_timeout(120); print('--',pg.inner_text('.tip').replace('\n',' | ')[:330])
    pg.screenshot(path='/tmp/it1.png')
    pg.hover('[data-act=silverfry] [data-item]'); pg.wait_for_timeout(120); print('chip:',pg.inner_text('.tip').replace('\n',' | ')[:200])
    print('errors',errs)
