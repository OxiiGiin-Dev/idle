import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    pg=b.new_page(viewport={'width':1280,'height':1000}); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("localStorage.setItem('runestone-idle-v1',%s)"%json.dumps(json.dumps({'skills':{'divination':120000},'bank':{'bronze_sword':5},'view':'invention','tab':'bank','t':now})))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(400)
    print(pg.inner_text('#acts')[:200].replace('\n',' '))
    pg.click('[data-act=att_keen_0]', force=True); pg.wait_for_timeout(200); print(pg.inner_text('#log')[-150:].replace('\n',' | '))
    print('errors', errs)
