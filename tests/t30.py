import json,time,sys
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
out=sys.argv[1] if len(sys.argv)>1 else '/tmp/ph'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':390,'height':844}, device_scale_factor=1, is_mobile=True, has_touch=True)
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    s={'skills':{'mining':300000},'act':{'s':'mining','a':'copper_ore','p':0},'view':'mining','tab':'skills','t':now}
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(s)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(600)
    pg.screenshot(path=out+'1.png')
    pg.screenshot(path=out+'full.png', full_page=True); pg.click('[data-sheet=skills]'); pg.wait_for_timeout(400); pg.screenshot(path=out+'2.png'); pg.click('[data-skill=fishing]'); pg.wait_for_timeout(400); pg.screenshot(path=out+'3.png')
    print(pg.evaluate("document.body.scrollHeight"), pg.evaluate("document.documentElement.scrollWidth"))
    print('errors',errs)
