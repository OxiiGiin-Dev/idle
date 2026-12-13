import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':390,'height':844}, is_mobile=True, has_touch=True)
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    st={'skills':{'defence':300000},'bank':{'bronze_platebody_p2':1},'view':'smithing','tab':'bank','t':now}
    pg.add_init_script("localStorage.setItem('runestone-idle-v1',%s)"%json.dumps(json.dumps(st)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(400)
    pg.tap('[data-sheet=bank]'); pg.wait_for_timeout(400)
    pg.tap('[data-bank=bronze_platebody_p2]'); pg.wait_for_timeout(300)
    pg.screenshot(path='/tmp/mm.png')
    # is the Wear button the topmost element at its centre?
    r=pg.evaluate("(()=>{const b=document.querySelector('.menu button[data-mi=\"0\"]')||document.querySelectorAll('.menu button')[0];const q=b.getBoundingClientRect();const el=document.elementFromPoint(q.x+q.width/2,q.y+q.height/2);return [b.innerText, el===b||b.contains(el)]})()")
    print(r)
    pg.tap('.menu button >> nth=0'); pg.wait_for_timeout(300)
    print(pg.evaluate("JSON.stringify(RSD.S.equip)"), errs)
