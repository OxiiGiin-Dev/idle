import sys; sys.path.insert(0,"/tmp"); import tabclick
import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]; ctx=b.new_context(viewport={'width':1366,'height':768})
    def go(s):
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("localStorage.setItem('runestone-idle-v1',%s)"%json.dumps(json.dumps(s)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500); return pg
    for mon in ['chicken','cow','sheep']:
        pg=go({'view':'combat','tab':'skills','t':now-600000,'act':{'s':'combat','a':mon}})   # 10 min offline fighting as a new player
        pg.wait_for_timeout(300)
        print(mon, pg.evaluate("JSON.stringify([RSD.S.kills, Object.fromEntries(Object.entries(RSD.S.bank).filter(([k])=>/feather|chicken|beef|cowhide|wool|bones/.test(k)))])"))
        pg.close()
    pg=go({'view':'cooking','tab':'skills','t':now,'bank':{'raw_chicken':5,'raw_beef':5,'wool':10,'cowhide':10}})
    pg.click('[data-act=roast_chicken]'); pg.wait_for_timeout(3000)
    pg.click('[data-skill=crafting]'); pg.click('[data-act=ball_of_wool]'); pg.wait_for_timeout(3000)
    pg.click('[data-act=leather_gloves]'); pg.wait_for_timeout(3000)
    print('made', pg.evaluate("JSON.stringify(Object.fromEntries(Object.entries(RSD.S.bank).filter(([k])=>/chicken|wool|leather|cowhide/.test(k))))"))
    pg.click('[data-skill=attack]'); pg.wait_for_timeout(300); pg.screenshot(path='/tmp/an2.png')
    print('errors',errs)
