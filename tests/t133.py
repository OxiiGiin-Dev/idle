import json,time,sys
sys.argv.append('quick'); exec(open('/tmp/t110.py').read().split("with sync_playwright()")[0])
from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':1280,'height':800}); pg.on('pageerror',lambda e:errs.append(str(e)))
    st={'t':now,'guide':{'i':0,'on':0},'skills':{'fletching':XPT[50]},'bank':{'blackthorn_logs':10,'cedar_logs':5},'view':'fletching','tab':'skills'}
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(1000); pg.evaluate("document.querySelectorAll('.modal').forEach(e=>e.remove())")
    pg.evaluate("RSD.start('fletching','shafts_5')"); pg.wait_for_timeout(4500)
    print('shafts',pg.evaluate("RSD.S.bank.arrow_shaft||0"),'logs left',pg.evaluate("RSD.S.bank.blackthorn_logs||0"))
    print('locked 54:',pg.evaluate("document.querySelector('[data-act=shafts_6]')?.className"))
    pg.screenshot(path='/tmp/dv/shafts.png')
print('errors',errs[:3])
