# 0.31.1: skill unlocks page, compact toggle in Options
import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for W,H,nm in ((1280,720,'d'),(390,800,'m')):
        pg=b.new_page(viewport={'width':W,'height':H}); pg.on('pageerror',lambda e:errs.append(str(e)))
        st={'t':now,'skills':{'woodcutting':120000,'magic':300000,'prayer':200000,'defence':400000},'guide':{'i':0,'on':0},'view':'woodcutting','tab':'skills'}
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(1000); pg.evaluate("document.querySelector('.modal')?.remove()")
        print(nm,'toolbar:',pg.evaluate("[...document.querySelectorAll('#atools button')].map(b=>b.innerText.replace(/\\n/g,' ')).join(' | ')"))
        pg.click('[data-do=unlocks]'); pg.wait_for_timeout(400)
        print('  tabs:',pg.evaluate("[...document.querySelectorAll('[data-ulcat]')].map(b=>b.innerText.replace(/\\s+/g,' ')).join(' | ')"))
        print('  header:',pg.evaluate("document.querySelector('.ulh small').innerText"))
        pg.screenshot(path=f'/tmp/dv/ul_{nm}_wc.png')
        if nm=='d':
            for sk in ('magic','defence','prayer','smithing','attack'):
                pg.select_option('[data-ulsk]',sk); pg.wait_for_timeout(300)
                print('  ',sk,pg.evaluate("[...document.querySelectorAll('[data-ulcat]')].map(b=>b.innerText.replace(/\\s+/g,' ')).join(' | ')")[:200])
                if sk=='magic': pg.screenshot(path='/tmp/dv/ul_d_magic.png')
            pg.select_option('[data-ulsk]','woodcutting'); pg.wait_for_timeout(300)
            pg.click('[data-ulact=alder_logs]'); pg.wait_for_timeout(800)
            print('  jump: modal closed',pg.evaluate("!document.querySelector('.ulm')"),'hinted',pg.evaluate("!!document.querySelector('.act.hint')"))
            pg.click('[data-tab=options]'); pg.wait_for_timeout(300); pg.click('[data-do=compact]'); pg.wait_for_timeout(400)
            print('  compact on:',pg.evaluate("RSD.S.opt.compact"),pg.evaluate("document.getElementById('acts').classList.contains('compact')"))
        pg.close()
print('errors',errs[:3])
