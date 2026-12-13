import json
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx=b.new_context(viewport={'width':1280,'height':900})
    pg=ctx.new_page(); errs=[]
    pg.goto('file:///home/claude/runestone/index.html'); pg.click('[data-act=tree]'); pg.wait_for_timeout(3000)
    st=json.loads(pg.evaluate("localStorage.getItem('runestone-idle-v1')")); pg.close()
    st['t']-=3600e3*2
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500)
    print(pg.inner_text('.modal'))
    pg.screenshot(path='/tmp/modal.png')
    pg.click('[data-do=closemodal]'); pg.click('[data-tab=bank]'); pg.wait_for_timeout(300)
    pg.click('[data-bank=logs]'); pg.wait_for_timeout(200); pg.screenshot(path='/tmp/d.png')
    pg.click('.menu [data-mi="2"]'); pg.click('[data-tab=skills]'); pg.click('[data-skill=firemaking]'); pg.click('[data-act=logs]'); pg.wait_for_timeout(4000)
    pg.set_viewport_size({'width':390,'height':844}); pg.wait_for_timeout(300); pg.screenshot(path='/tmp/m.png',full_page=True)
    print(pg.inner_text('#log')[-400:]); print('errors',errs)
