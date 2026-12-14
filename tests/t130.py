import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); errs=[]
st={'t':now,'skills':{'woodcutting':120000,'mining':8858,'attack':40000},'bank':{'coins':12450,'pine_logs':340,'copper_ore':55},'guide':{'i':0,'on':0},'view':'woodcutting','tab':'skills'}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for vp,nm in (({'width':1280,'height':720},'d'),({'width':390,'height':800},'m')):
        pg=b.new_page(viewport=vp,device_scale_factor=1.5 if nm=='d' else 2); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(1200); pg.evaluate("document.querySelector('.modal')?.remove()")
        print(nm,'font loaded:',pg.evaluate("document.fonts.check('16px Atkinson Hyperlegible')"),pg.evaluate("[...document.fonts].filter(f=>f.family.includes('Atkinson')).map(f=>f.status)"))
        pg.screenshot(path=f'/tmp/dv/tiny5_{nm}.png')
        if nm=='d':
            pg.evaluate("document.querySelector('[data-tab=bank]').click()"); pg.wait_for_timeout(400); pg.screenshot(path='/tmp/dv/tiny5_bank.png')
print('errors',errs[:3])
