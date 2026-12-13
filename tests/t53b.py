import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); X=13034431
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S;"+js+"})()")
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]; ctx=b.new_context(viewport={'width':1366,'height':768})
    def go(s):
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(s)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(800); return pg
    sk={k:X for k in ['attack','strength','defence','vitality','dungeoneering','firemaking']}
    for mode in ['press','loot']:
        st={'skills':sk,'bonfire':{'t':0,'left':90000,'full':90000},'view':'dungeoneering','tab':'skills','t':now-40*60000,'dbox':{'auto':mode},
            'equip':{'weapon':{'id':'celestium_sword','q':1}},'act':{'s':'dungeoneering','a':'delve2'}}
        pg=go(st)
        print(mode, run(pg,"return JSON.stringify([S.delve, S.dbox.streak, Object.keys(S.dbox.items).length, RSD.S.bank.coins])"))
        print('  modal', (pg.inner_text('.modal') if pg.query_selector('.modal') else '')[:300].replace('\n',' | '))
        if mode=='press':
            pg.evaluate("document.querySelector('.modal')?.remove()"); pg.click('[data-do=stop]') if pg.query_selector('[data-do=stop]') else None
            run(pg,"S.act=null; return 1"); pg.wait_for_timeout(300)
            pg.click('[data-do=lootbox]'); pg.wait_for_timeout(300)
            print('  looted', run(pg,"return JSON.stringify([S.dbox, S.bank.coins])"))
            pg.screenshot(path='/tmp/dg2.png')
        pg.close()
    print('errors',errs)
