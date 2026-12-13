import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]; pg=b.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    newer={'skills':{'woodcutting':500000},'t':now,'tab':'skills','view':'woodcutting'}
    older={'skills':{'woodcutting':100},'t':now-86400000,'tab':'skills','view':'woodcutting'}
    pg.add_init_script("""localStorage.setItem('runestone-idle-v1',%s); window.__ach=[]; window.__saves=0;
      window.desktop={loadSave:()=>%s, writeSave:j=>{window.__saves++; window.__last=j}, achieve:id=>window.__ach.push(id), version:'0.9.0-beta'};"""%(json.dumps(json.dumps(older)), json.dumps(json.dumps(newer))))
    pg.goto('file:///home/claude/idle/index.html'); pg.wait_for_timeout(800)
    print('loaded newer', pg.evaluate("[Math.round(RSD.S.skills.woodcutting), window.__ach.length, document.body.classList.contains('desktop')]"))
    pg.click('[data-view=journal]'); pg.wait_for_timeout(300)
    print('saved', pg.evaluate("[window.__saves, JSON.parse(window.__last).skills.woodcutting]"))
    print('errors', errs)
