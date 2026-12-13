from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)+' '+str(e.stack)[:400]))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(300)
    pg.click('[data-skill=attack]'); pg.wait_for_timeout(300); print(errs)
