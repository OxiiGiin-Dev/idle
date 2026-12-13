import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); X=13034431
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    pg=b.new_page(viewport={'width':1280,'height':1000}); pg.on('pageerror',lambda e:errs.append(str(e)))
    st={'skills':{'attack':X,'defence':X},'bank':{'bronze_sword_p1':1,'iron_platebody_p2':1},'view':'combat','tab':'bank','t':now}
    pg.add_init_script("localStorage.setItem('runestone-idle-v1',%s)"%json.dumps(json.dumps(st)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(400)
    print(pg.evaluate("JSON.stringify(RSD.S.bank)"))
    for id in ['bronze_sword_p1','iron_platebody_p2']:
        el=pg.query_selector(f'[data-bank="{id}"]')
        if not el: print('missing',id); continue
        el.click(); pg.wait_for_timeout(200); print(pg.inner_text('.menu').replace('\n',' | ')[:200])
        pg.query_selector_all('.menu button')[0].click(); pg.wait_for_timeout(200)
    print(pg.evaluate("JSON.stringify(RSD.S.equip)"), pg.inner_text('#log')[-200:].replace('\n',' | '))
    print(errs)
