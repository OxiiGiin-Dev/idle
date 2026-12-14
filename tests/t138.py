import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':800})
    pg=ctx.new_page(); pg.goto(U); pg.wait_for_timeout(300)
    order=json.loads(pg.evaluate("JSON.stringify(SKILL_ORDER)")); pg.close()
    sk={s:1154 for s in order}; sk['invention']=200000
    st={'skills':sk,'bank':{'grace_mark':5},'guide':{'i':99,'on':0},'t':int(time.time()*1000)}
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto(U); pg.wait_for_timeout(13500)
    print('tip', pg.evaluate("RSD.S.tips.cur"), pg.inner_text('#guide')[:160].replace('\n',' | '))
    pg.click('[data-do=tipshow]'); pg.wait_for_timeout(300)
    print('after show', pg.evaluate("[RSD.S.view, RSD.S.tips.cur, Object.keys(RSD.S.tips.seen)]"), pg.evaluate("document.querySelector('[data-grp].on, [data-grp][aria-selected=true]')?.innerText"))
    pg.wait_for_timeout(13000); print('next tip', pg.evaluate("RSD.S.tips.cur"))
    # rebinding
    pg.click('[data-tab=options]'); pg.wait_for_timeout(200)
    pg.click('[data-do=rebind][data-k=bank]'); pg.keyboard.press('x'); pg.wait_for_timeout(200)
    print('bank key', pg.evaluate("RSD.S.opt.keys"))
    pg.click('#stage'); pg.keyboard.press('x'); pg.wait_for_timeout(200); print('tab after x', pg.evaluate("RSD.S.tab"))
    pg.click('[data-tab=options]'); pg.click('[data-do=rebind][data-k=gear]'); pg.keyboard.press('x'); pg.wait_for_timeout(200)
    print('swap', pg.evaluate("RSD.S.opt.keys"))
    pg.evaluate("document.body.classList.add('pad')"); pg.wait_for_timeout(100)
    print('pad hints visible', pg.evaluate("getComputedStyle(document.getElementById('padhints')).display"))
    pg.screenshot(path='/tmp/pad.png')
    pg.click('[data-do=controls]'); pg.wait_for_timeout(200); print('controls', pg.inner_text('.modal')[:300].replace('\n',' | '))
    print('errors',errs[:3])
