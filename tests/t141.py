import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    for owned in [False, True]:
        ctx=b.new_context(viewport={'width':1280,'height':800}); pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.goto(U); pg.wait_for_timeout(300); order=json.loads(pg.evaluate("JSON.stringify(SKILL_ORDER)")); pg.close()
        now=int(time.time()*1000); H=[[now-(48-i)*3600e3, 1000000+i*20000, 5000+i*300, 500+i] for i in range(48)]
        D=[[int(now/864e5)-(10-i), {k:100000+i*5000 for k in order}] for i in range(10)]
        st={'skills':{k:150000 for k in order},'bank':{'coins':20000},'led':{'h':H,'d':D},'t':now}
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script(("localStorage.setItem('rs-dlc','tracker');" if owned else "")+"if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto(U); pg.wait_for_timeout(700)
        pg.evaluate("RSD.start('woodcutting','pine_logs')"); pg.wait_for_timeout(5000)
        pg.click('[data-view=ledger]'); pg.wait_for_timeout(400)
        print('owned',owned, pg.inner_text('#vbody')[:260].replace('\n',' | '))
        if owned:
            pg.click('[data-ledr="168"]'); pg.select_option('[data-ledsk]','mining'); pg.wait_for_timeout(300)
            print('svgs', pg.evaluate("document.querySelectorAll('#vbody svg[role=img]').length"))
        pg.screenshot(path=f'/tmp/ledger_{owned}.png', full_page=False)
        ctx.close()
    print('errors',errs[:3])
