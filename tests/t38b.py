import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); X=13034431
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    pg=b.new_page(); pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    st={'skills':{'sailing':X},'built':{'raft':1},'view':'sailing','tab':'skills','t':now}
    pg.add_init_script("localStorage.setItem('runestone-idle-v1',%s)"%json.dumps(json.dumps(st)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500)
    print(errs, pg.inner_text('#stage')[:300] if pg.query_selector('#stage') else pg.inner_text('body')[:300])
