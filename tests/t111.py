# bank -> storage box: Store-All option, full / partial / no-box cases
import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    st={'skills':{},'bank':{'coins':5,'copper_ore':1500,'pine_log':40,'bronze_bar':10,'bones':5},'up':{'box_mining':1,'furnace':1},'tab':'bank','view':'woodcutting','t':now,'guide':{'i':0,'on':0}}
    pg=b.new_page(viewport={'width':1300,'height':900}); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(1200); pg.evaluate("document.querySelector('.modal')?.remove()")
    ore=pg.evaluate("Object.keys(RSD.S.bank).find(k=>/_ore$/.test(k))||Object.keys(RSD.ITEMS).find(k=>/_ore$/.test(k))"); print('bank',pg.evaluate("JSON.stringify(RSD.S.bank)"),'up',pg.evaluate("JSON.stringify(RSD.S.up)"))
    def opts(id):
        pg.click(f'[data-bank={id}]'); pg.wait_for_timeout(200); o=pg.eval_on_selector_all('.menu button','e=>e.map(x=>x.innerText)'); return [x for x in o if x.startswith('Store')]
    def pick(text): pg.click(f'.menu button:has-text("{text}")'); pg.wait_for_timeout(250)
    last=lambda: pg.inner_text('#log').strip().split('\n')[-1]
    o=opts(ore); print('ore options:',o); pick('storage box'); print(' ->',last()); print('   box',pg.evaluate("JSON.stringify(RSD.S.box)"),'bank ore',pg.evaluate(f"RSD.S.bank['{ore}']||0"))
    o=opts(ore); pick('storage box'); print(' full ->',last())
    o=opts(ore); print('furnace option:',[x for x in o if 'furnace' in x]); pick('furnace'); print(' ->',last())
    pg.click('[data-bank=bones]'); pg.wait_for_timeout(200); print('bones:',[x for x in pg.eval_on_selector_all('.menu button','e=>e.map(x=>x.innerText)') if x.startswith('Store')])
print('errors',errs)
