import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); X=13034431
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    pg=b.new_page(viewport={'width':1280,'height':1000}); pg.on('pageerror',lambda e:errs.append(str(e)))
    st={'skills':{'attack':X,'smithing':300000},'box':{'smithing':{'bronze_bar':50,'pine_logs':20}},'view':'smithing','tab':'bank','t':now}
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(400)
    pg.click('[data-act=bronze_sword]', force=True); pg.wait_for_timeout(5000); pg.click('[data-act=bronze_sword]', force=True); pg.wait_for_timeout(300)
    pg.click('[data-act=bronze_sword_p1]', force=True); pg.wait_for_timeout(6000); pg.click('[data-act=bronze_sword_p1]', force=True)
    print(pg.evaluate("JSON.stringify([RSD.S.bank, RSD.S.box])"))
    el=pg.query_selector('[data-bank="bronze_sword_p1"]')
    print('in bank grid', bool(el))
    if el:
        el.click(); pg.wait_for_timeout(200); pg.query_selector_all('.menu button')[0].click(); pg.wait_for_timeout(200)
    print(pg.evaluate("JSON.stringify(RSD.S.equip)"), pg.inner_text('#log')[-250:].replace('\n',' | '))
    print(errs)
