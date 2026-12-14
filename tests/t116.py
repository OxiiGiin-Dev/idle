from playwright.sync_api import sync_playwright
import sys
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':1280,'height':1000}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: errs.append('console: '+m.text[:120]) if m.type=='error' else None)
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(600)
    pg.click('[data-act=pine_logs]'); pg.wait_for_timeout(8000)
    print('new game after 8s chopping: xp',pg.evaluate("RSD.S.skills.woodcutting"),'logs',pg.evaluate("RSD.S.bank.pine_logs||0"),'kit field',pg.evaluate("JSON.stringify(RSD.S.kit)"),'xk',pg.evaluate("JSON.stringify(RSD.S.xk||null)"))
    pg.click('[data-tab=gear]'); pg.wait_for_timeout(400); print('gear tab thread slots',pg.evaluate("document.querySelectorAll('[data-thr]').length"))
    print('errors',errs[:3])
