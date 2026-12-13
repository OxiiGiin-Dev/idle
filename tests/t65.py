import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S;"+js+"})()")
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); E=[]
    for vp,name in [({'width':1366,'height':900},'d'),({'width':390,'height':844},'m')]:
        pg=b.new_page(viewport=vp, is_mobile=name=='m', has_touch=name=='m'); pg.on('pageerror',lambda x:E.append(str(x)))
        bank={'coins':5000,'iron_dagger':1,'iron_ore':40,'pine_logs':30,'raw_silverfry':10,'silverfry':20,'turnip_seed':9,'wind_rune':50,'potion_0':3,'bones':5,'iron_full_helm':1,'bronze_axe':1}
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps({'t':now,'tab':'bank','view':'woodcutting','guide':{'i':0,'on':0},'bank':bank})))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(600); pg.evaluate("document.querySelector('.modal')?.remove()")
        pg.click('[data-sheet=bank]') if name=='m' else None; pg.wait_for_timeout(200); pg.click('[data-do=btauto]'); pg.wait_for_timeout(200)
        print(name,'tabs', run(pg,"return JSON.stringify(S.btabs.map(t=>t.n+':'+t.ids.length))"))
        pg.screenshot(path=f'/tmp/bank_{name}_all.png')
        pg.click('[data-btab="2"]'); pg.wait_for_timeout(200)
        print(name,'tab2 grid', pg.inner_text('#bgrid')[:100].replace('\n',' '))
        # move iron ore to new tab via menu
        pg.click('[data-btab="0"]'); pg.wait_for_timeout(100)
        pg.click('[data-bank="iron_ore"]'); pg.wait_for_timeout(200)
        opts=pg.evaluate("[...document.querySelectorAll('.menu [data-mi]')].map(x=>x.textContent)")
        pg.click(f'.menu [data-mi="{[i for i,o in enumerate(opts) if o.startswith("Move to tab")][0]}"]'); pg.wait_for_timeout(300)
        opts=pg.evaluate("[...document.querySelectorAll('.menu [data-mi]')].map(x=>x.textContent)"); print(name,'submenu',opts)
        pg.click(f'.menu [data-mi="{[i for i,o in enumerate(opts) if o.startswith("Wood")][0]}"]'); pg.wait_for_timeout(300)
        print(name,'after', run(pg,"return JSON.stringify([S.btab, S.btabs.map(t=>t.n+':'+t.ids.join('|'))])"))
        pg.click('[data-btab="5"]'); pg.wait_for_timeout(100); pg.fill('#btname','Smelting'); pg.dispatch_event('#btname','change'); pg.wait_for_timeout(100); pg.click('[data-do=btleft]'); pg.wait_for_timeout(200)
        print(name,'renamed', run(pg,"return JSON.stringify([S.btab, S.btabs.map(t=>t.n)])"))
        pg.screenshot(path=f'/tmp/bank_{name}_tab.png')
        # export size
        if name=='d':
            pg.click('[data-tab=options]'); pg.wait_for_timeout(200)
            old=run(pg,"return btoa(unescape(encodeURIComponent(JSON.stringify(S)))).length")
            pg.click('[data-do=export]'); pg.wait_for_timeout(500)
            code=pg.input_value('#savebox'); print('export old', old, 'new', len(code), code[:20], pg.inner_text('#saveinfo'))
            pg.fill('#savebox', code); pg.click('[data-do=import]'); pg.wait_for_timeout(800)
            print('reimport tabs', run(pg,"return JSON.stringify(S.btabs.map(t=>t.n))"))
            oldcode=run(pg,"return btoa(unescape(encodeURIComponent(JSON.stringify(S))))")
            pg.click('[data-tab=options]'); pg.wait_for_timeout(200)
            pg.fill('#savebox', oldcode); pg.click('[data-do=import]'); pg.wait_for_timeout(800); print('old import ok', run(pg,"return S.bank.coins"))
        pg.close()
    print(E)
