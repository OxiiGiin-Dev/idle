import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':1000})
    sk={k:400000 for k in ['attack','strength','defence','vitality','ranged','magic','prayer','slayer']}
    s={'skills':sk,'bank':{'starfin':300,'flame_rune':999,'wind_rune':999},'equip':{'weapon':{'id':'staff_3','q':1}},'cb':{'hp':70,'spell':'flame'},'view':'combat','tab':'skills','t':now}
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(s)))
    pg.goto(U); pg.wait_for_timeout(300)
    pg.click('[data-mon=shambler]'); pg.wait_for_timeout(15000)
    pg.screenshot(path='/tmp/w1.png')
    print(pg.inner_text('#log')[-500:])
    print('errors',errs)
