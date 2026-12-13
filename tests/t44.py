import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); X=13034431
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    pg=b.new_page(viewport={'width':1280,'height':1000}); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(300)
    ids=pg.evaluate("Object.keys(RSD.ITEMS).filter(i=>/^bronze_.*_p2$/.test(i))")
    pg.close()
    st={'skills':{'attack':300000,'defence':300000,'strength':300000},'bank':{i:1 for i in ids},'view':'combat','tab':'bank','t':now}
    pg=b.new_page(viewport={'width':1280,'height':1000}); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("localStorage.setItem('runestone-idle-v1',%s)"%json.dumps(json.dumps(st)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(400)
    for i in ids:
        el=pg.query_selector(f'[data-bank="{i}"]')
        pg.hover(f'[data-bank="{i}"]'); pg.wait_for_timeout(150)
        tip=pg.inner_text('.tip').replace('\n',' | ')[:160]
        el.click(); pg.wait_for_timeout(150); m=pg.inner_text('.menu').split('\n')[1:3]; pg.keyboard.press('Escape'); pg.mouse.click(5,5); pg.wait_for_timeout(100)
        print(i, pg.evaluate(f"JSON.stringify([RSD.ITEMS['{i}'].slot, RSD.ITEMS['{i}'].req])"), m, '||', tip)
    print(errs)
