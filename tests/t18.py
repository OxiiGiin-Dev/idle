from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':1280,'height':1100}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(300)
    pg.click('[data-tab=gear]'); pg.click('[data-skill=prayer]') if pg.query_selector('[data-skill=prayer]') else None
    pg.click('[data-tab=skills]'); pg.click('[data-skill=prayer]'); pg.click('[data-prayer=steady]'); pg.click('[data-tab=gear]'); pg.wait_for_timeout(300)
    pg.screenshot(path='/tmp/g3.png'); print(errs)
