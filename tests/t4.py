from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx=b.new_context(viewport={'width':390,'height':844})
    pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(U); pg.wait_for_timeout(300)
    pg.click('[data-skill=thieving]'); pg.click('[data-act=villager]'); pg.wait_for_timeout(4000)
    pg.screenshot(path='/tmp/p1.png',full_page=True)
    pg.click('[data-skill=crafting]'); pg.wait_for_timeout(200); pg.screenshot(path='/tmp/p2.png')
    print(errs)
