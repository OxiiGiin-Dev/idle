import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    pg=b.new_page(viewport={'width':1280,'height':1000}); pg.on('pageerror',lambda e:errs.append(str(e)))
    st={'skills':{'smithing':300000},'box':{'smithing':{'copper_ore':200,'tin_ore':200,'pine_logs':3,'charcoal':1}},'view':'smithing','tab':'bank','t':now}
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(400)
    print(pg.inner_text('#mineui').replace('\n',' | ')[:200])
    pg.click('[data-act=bronze_bar]', force=True)
    for i in range(3):
        pg.wait_for_timeout(4000)
        print(pg.evaluate("JSON.stringify([RSD.S.heat, RSD.S.box.smithing])"), pg.inner_text('#mineui').split('\n')[3][:140] if len(pg.inner_text('#mineui').split('\n'))>3 else '')
    print(errs)
