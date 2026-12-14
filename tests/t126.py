# 0.29: guide steps, interface size slider, map labels
import json,sys
sys.argv.append('quick'); exec(open('/tmp/t110.py').read().split("with sync_playwright()")[0])
from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for vp in ({'width':1366,'height':768},{'width':390,'height':800}):
        ctx=b.new_context(viewport=vp); pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(900); pg.evaluate("document.querySelector('.modal')?.remove()")
        print(vp['width'],'guide steps',pg.evaluate("GUIDE.length"),pg.evaluate("GUIDE.map(g=>g.title).join(' | ')")[:400] if vp['width']>1000 else '')
        for z in (80,100,120,140):
            pg.evaluate(f"(()=>{{RSD.S.opt.ui={z/100}; document.documentElement.style.setProperty('--z','{z/100}')}})()"); pg.wait_for_timeout(250)
            print('  ui',z,'% page overflow px:',pg.evaluate("Math.round(document.documentElement.scrollHeight*(+getComputedStyle(document.documentElement).zoom||1)-innerHeight)"),'h-scroll:',pg.evaluate("document.documentElement.scrollWidth>innerWidth+2"))
            if z==120: pg.screenshot(path=f"/tmp/dv/z120_{vp['width']}.png"); print("   body rect",pg.evaluate("JSON.stringify(document.body.getBoundingClientRect().height)"),pg.evaluate("document.documentElement.scrollHeight"),pg.evaluate("innerHeight"))
        pg.evaluate("RSD.S.opt.ui=1; document.documentElement.style.setProperty('--z','1')")
        pg.evaluate("RSD.S.view='map'; document.querySelector('[data-view=map]')?.click()"); pg.wait_for_timeout(600)
        sz=pg.evaluate("[...document.querySelectorAll('.wreg text')].map(t=>Math.round(t.getBoundingClientRect().height*10)/10)")
        print('  map label heights px: min',min(sz),'max',max(sz)); pg.screenshot(path=f'/tmp/dv/map_{vp["width"]}.png')
        ctx.close()
    # slider persists through reload
    ctx=b.new_context(viewport={'width':1366,'height':768}); pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(900); pg.evaluate("document.querySelector('.modal')?.remove()")
    pg.evaluate("document.querySelector('[data-tab=options]')?.click()"); pg.wait_for_timeout(300)
    pg.evaluate("(()=>{const r=document.querySelector('[data-uis]'); r.value=125; r.dispatchEvent(new Event('input',{bubbles:true})); r.dispatchEvent(new Event('change',{bubbles:true}))})()"); pg.wait_for_timeout(1200)
    pg.reload(); pg.wait_for_timeout(1000); print('after reload --z =',pg.evaluate("document.documentElement.style.getPropertyValue('--z')"),'opt.ui',pg.evaluate("RSD.S.opt.ui"))
    # guide: combat options flag, target stat
    pg.evaluate("RSD.S.view='combat'"); pg.wait_for_timeout(300); pg.evaluate("document.querySelector('[data-do=cbtab][data-k=opt]')?.click()"); pg.wait_for_timeout(200)
    pg.evaluate("RSD.S.view='woodcutting'"); pg.wait_for_timeout(300); pg.evaluate("document.querySelector('[data-do=tgt]')?.click()"); pg.wait_for_timeout(300)
    print('  target modal open:',pg.evaluate("!!document.querySelector('.tgtm')"))
    pg.evaluate("(()=>{const b=document.querySelector('.tgtm [data-tg=set],.tgtm .btn'); return b&&b.outerHTML.slice(0,120)})()")
    print('  sawCbOpt',pg.evaluate("RSD.S.guide.sawCbOpt"))
print('errors',sorted(set(errs))[:5])
