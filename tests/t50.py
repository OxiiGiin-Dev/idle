import sys; sys.path.insert(0,"/tmp"); import tabclick
import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); X=13034431
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]; pg=b.new_page(viewport={'width':1366,'height':768}); pg.on('pageerror',lambda e:errs.append(str(e)))
    st={'skills':{'sailing':X},'bank':{'rations':500},'built':{'raft':1},'sea':{'crews':[],'offers':[],'offAt':now+3600e3,'isl':[],'found':[],'auto':1},'view':'sailing','tab':'skills','t':now}
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500)
    pg.click('[data-act=voyage0]', force=True); pg.wait_for_timeout(300); pg.click('[data-do=setsail]'); pg.wait_for_timeout(1500)
    print('sailing', pg.evaluate("JSON.stringify([RSD.S.act&&RSD.S.act.ph])"), [b.inner_text() for b in pg.query_selector_all('#sea .btns .btn')])
    pg.click('[data-do=sailstop]'); pg.wait_for_timeout(300)
    print('after stop', pg.evaluate("JSON.stringify([RSD.S.act.ph,RSD.S.act.halt])"), pg.inner_text('#sea .btns'))
    pg.reload(); pg.wait_for_timeout(500); print('persist halt', pg.evaluate("RSD.S.act && RSD.S.act.halt"))
    pg.evaluate("(()=>{const a=RSD.S.act; a.p=1e9})()"); pg.wait_for_timeout(2500)
    print('docked', pg.evaluate("JSON.stringify(RSD.S.act)"), pg.inner_text('#log')[-120:].replace('\n',' | '))
    print('errors',errs)
