import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':800}); pg=ctx.new_page(); pg.goto(U); pg.wait_for_timeout(300)
    order=json.loads(pg.evaluate("JSON.stringify(SKILL_ORDER)")); pg.close()
    st={'skills':{k:1500000 for k in order},'bank':{'coins':1000,'bronze_axe':1},'up':{'box_woodcutting':1},'t':int(time.time()*1000)}
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto(U); pg.wait_for_timeout(700)
    print('cap', pg.evaluate("JSON.stringify(RSD.S.up)"))
    pg.evaluate("RSD.start('woodcutting','pine_logs')"); pg.wait_for_timeout(6000)
    print('to box', pg.evaluate("JSON.stringify([RSD.S.box.woodcutting, RSD.S.bank.pine_logs||0])"))
    pg.evaluate("RSD.S.view='woodcutting';RSD.render()"); pg.wait_for_timeout(200)
    btn=pg.query_selector('button:has-text("Upgrades")')
    if btn: pg.evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Upgrades')).click()"); pg.wait_for_timeout(300)
    el=pg.query_selector('[data-pdep=woodcutting][data-v=bank]'); print('toggle found', bool(el))
    if el: pg.evaluate("document.querySelector('[data-pdep=woodcutting][data-v=bank]').click()"); pg.wait_for_timeout(200)
    else: pg.evaluate("RSD.S.pdep.woodcutting='bank'")
    pg.screenshot(path='/tmp/pdep.png')
    b0=pg.evaluate("RSD.S.bank.pine_logs||0"); pg.wait_for_timeout(6000)
    print('to bank', pg.evaluate("JSON.stringify([RSD.S.box.woodcutting, RSD.S.bank.pine_logs||0])"), 'before', b0)
    pg.reload(); pg.wait_for_timeout(600); print('saved', pg.evaluate("JSON.stringify(RSD.S.pdep)"))
    print('errors',errs[:3])
