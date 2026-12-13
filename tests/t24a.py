import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    pg=b.new_page(); pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    s={'view':'combat','tab':'skills','t':now}
    pg.add_init_script("localStorage.setItem('runestone-idle-v1',%s)"%json.dumps(json.dumps(s)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500)
    print(errs[:5]); print(pg.inner_text('body')[:300])
