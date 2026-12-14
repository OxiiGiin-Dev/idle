import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    # 1. brand new game -> mode modal
    ctx=b.new_context(viewport={'width':1280,'height':800}); pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("localStorage.setItem('rs-mode-modal','1')")
    pg.goto(U); pg.wait_for_timeout(900)
    print('new game modal', pg.inner_text('.modal')[:120].replace('\n',' | ') if pg.query_selector('.modal') else 'NONE')
    pg.click('[data-do=pickmode][data-m=ember]'); pg.wait_for_timeout(200)
    print('mode', pg.evaluate("[RSD.S.mode, RSD.S.opt.pickMode]"), pg.inner_text('#tot'))
    pg.reload(); pg.wait_for_timeout(900); print('after reload modal?', bool(pg.query_selector('.modal [data-do=pickmode]')), pg.evaluate("RSD.S.mode"))
    pg.evaluate("RSD.S.bank.coins=1e6")
    pg.evaluate("RSD.S.view='market';RSD.render()"); pg.wait_for_timeout(300)
    print('buy', pg.evaluate("JSON.stringify(RSD.mBuy ? RSD.mBuy('pine_logs',5) : 'n/a')"))
    pg.evaluate("RSD.emberOut()"); print('after KO', pg.evaluate("RSD.S.mode"), pg.inner_text('#tot'))
    pg.click('[data-tab=opt], [data-tab=options]'); pg.wait_for_timeout(200)
    pg.click('[data-do=modeleave]'); pg.click('[data-do=modeleave]'); pg.wait_for_timeout(200); print('left', repr(pg.evaluate("RSD.S.mode")))
    ctx.close()
    # 2. existing save without pickMode -> no modal
    ctx=b.new_context(viewport={'width':1280,'height':800}); pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    st={'skills':{},'bank':{'coins':50},'t':int(time.time()*1000),'opt':{'autoPotC':True}}
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto(U); pg.wait_for_timeout(900)
    print('existing save modal?', bool(pg.query_selector('.modal [data-do=pickmode]')), pg.evaluate("[RSD.S.mode, RSD.S.opt.pickMode]"))
    print('errors',errs[:3])
