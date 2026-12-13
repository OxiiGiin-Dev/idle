import sys; sys.path.insert(0,"/tmp"); import tabclick
import json,time
from playwright.sync_api import sync_playwright
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S;"+js+"})()")
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    for w,h in [(1366,768),(390,844)]:
        ctx=b.new_context(viewport={'width':w,'height':h}, has_touch=w<500); pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(600)   # brand new player
        pg.evaluate("document.querySelector('.modal')?.remove()")
        print(w, 'guide', pg.inner_text('#guide').replace('\n',' | ')[:160])
        pg.click('[data-do=guideshow]'); pg.wait_for_timeout(400)
        print('  view', run(pg,"return S.view"), 'hinted', pg.evaluate("!!document.querySelector('.hint')"))
        pg.screenshot(path=f'/tmp/guide_{w}.png')
        run(pg,"S.bank.pine_logs=10; return 1"); pg.wait_for_timeout(12500)
        print('  step', run(pg,"return JSON.stringify(S.guide)"), pg.inner_text('#guide').replace('\n',' | ')[:80])
        pg.click('[data-do=guideskip]'); pg.wait_for_timeout(200); print('  skipped hidden', pg.evaluate("document.getElementById('guide').hidden"))
        ctx.close()
    # old save: guide off
    ctx=b.new_context(); pg=ctx.new_page(); pg.add_init_script("localStorage.setItem('runestone-idle-v1',%s)"%json.dumps(json.dumps({'skills':{'mining':1000},'t':int(time.time()*1000)})))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(400); print('old save guide', run(pg,"return JSON.stringify(S.guide)"), pg.evaluate("document.getElementById('guide').hidden"))
    print('errors', errs)
