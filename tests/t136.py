import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
XP=13034431
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':1000})
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e))); pg.goto(U); pg.wait_for_timeout(300)
    order=json.loads(pg.evaluate("JSON.stringify(SKILL_ORDER)")); pg.close()
    st={'skills':{s:XP for s in order},'bank':{'grace_mark':200,'plank_1':20,'dev_ore_scanner':10},'st':{'burnt':5000},'t':int(time.time()*1000)}
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto(U); pg.wait_for_timeout(500)
    stock=pg.evaluate("RSD.gmStock().map(o=>o[0])"); print('stock',stock)
    pg.evaluate("S.view='agility'; render()"); pg.wait_for_timeout(200)
    pg.click('button:has-text("Grace market")'); pg.wait_for_timeout(200)
    pg.click(f'[data-gm={stock[0]}]'); pg.wait_for_timeout(200)
    print('marks', pg.evaluate("RSD.have('grace_mark')"), 'on', pg.evaluate("JSON.stringify(RSD.S.gm)"))
    print('buffbar', pg.inner_text('#buffs')[:200])
    pg.screenshot(path='/tmp/gm.png')
    pg.evaluate("RSD.start('agility','sc_stones')"); pg.wait_for_timeout(11000)
    print('shortcut', pg.evaluate("[!!RSD.S.built.sc_stones, RSD.perk('speed','fishing')]"))
    print('dev on', pg.evaluate("RSD.perk('extra','mining')"))
    pg.evaluate("S.view='invention'; render()"); pg.wait_for_timeout(200)
    pg.click('button:has-text("Devices") >> nth=-1'); pg.wait_for_timeout(200)
    pg.click('[data-do=devtog][data-id=dev_ore_scanner]'); pg.wait_for_timeout(200)
    print('dev off', pg.evaluate("RSD.perk('extra','mining')"))
    pg.wait_for_timeout(13000)
    print('ach', pg.evaluate("Object.keys(RSD.S.ach).filter(k=>k.startsWith('sec'))"))
    print('errors',errs)
