import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); X=13034431
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S,R=RSD;"+js+"})()")
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':1100})
    def go(s):
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(s)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500); return pg
    st={'skills':{'crafting':X,'mining':X,'defence':X},'bank':{'rabbit_fur':20,'linen':200,'gold_bar':10,'coins':300000},'view':'crafting','tab':'bank','t':now}
    pg=go(st)
    pg.click('[data-act=cape_t0]', force=True); pg.wait_for_timeout(3500); pg.click('[data-act=cape_t0]', force=True)
    print('cape', run(pg,"return S.bank.cape_t0"))
    pg.click('[data-act=skillcape_fishing]', force=True); pg.wait_for_timeout(300); print(pg.inner_text('#log')[-120:].replace('\n',' | '))
    pg.click('[data-act=skillcape_mining]', force=True); pg.wait_for_timeout(7000)
    print('skillcape', run(pg,"return [S.bank.skillcape_mining, S.bank.coins]"))
    pg.click('[data-bank=skillcape_mining]'); pg.wait_for_timeout(200); pg.click('.menu button >> nth=0'); pg.wait_for_timeout(200)
    x0=run(pg,"return S.skills.mining"); 
    print('equip', run(pg,"return S.equip.cape"))
    print(pg.inner_text('[data-act=mastery_cape]').replace('\n',' '))
    pg.close()
    print('errors',errs)
