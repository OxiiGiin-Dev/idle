from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':1366,'height':768}); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(900); pg.evaluate("document.querySelector('.modal')?.remove()")
    pg.evaluate("RSD.S.guide={i:6,on:1}"); pg.wait_for_timeout(800)
    pg.evaluate("document.querySelector('[data-do=guideshow]')?.click()"); pg.wait_for_timeout(800)
    print('view',pg.evaluate("RSD.S.view"),'opt tab present',pg.evaluate("!!document.querySelector('[data-do=cbtab][data-k=opt]')"))
    pg.evaluate("document.querySelector('[data-do=cbtab][data-k=opt]').click()"); pg.wait_for_timeout(14000)
    print('guide now at',pg.evaluate("RSD.S.guide.i"),pg.evaluate("GUIDE[RSD.S.guide.i].title"))
    pg.evaluate("RSD.S.guide.i=13"); pg.wait_for_timeout(700); pg.evaluate("document.querySelector('[data-do=guideshow]')?.click()"); pg.wait_for_timeout(800)
    print('gear step: tab',pg.evaluate("RSD.S.tab"),'save button',pg.evaluate("!!document.querySelector('[data-do=setsave]')"))
print('errors',errs[:3])
