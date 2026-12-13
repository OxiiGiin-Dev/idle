import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':390,'height':844})
    st={'skills':{'farming':2000},'bank':{'sweetleaf_seed':5,'potato_seed':9,'compost':3},'view':'farming','tab':'skills','farm':{'p':{},'bin':{'n':4,'r':0},'auto':True,'useC':True},'t':int(time.time()*1000)}
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto(U); pg.wait_for_timeout(300)
    pg.click('[data-patch=herb1]'); pg.click('.menu [data-mi="0"]')
    pg.click('[data-patch=allot1]'); pg.click('.menu [data-mi="0"]'); pg.wait_for_timeout(1500)
    el=pg.query_selector('[data-patch=allot1]'); el.scroll_into_view_if_needed(); pg.screenshot(path='/tmp/f3.png')
    print(pg.inner_text('[data-patch=herb1]').replace('\n',' | ')); print(pg.inner_text('#log')[-200:]); print(errs)
