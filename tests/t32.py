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
    st={'skills':{'mining':300000,'woodcutting':300000,'cooking':300000},'bank':{'coins':20000,'raw_brookfin':500},'view':'workers','tab':'skills','t':now}
    pg=go(st)
    pg.click('[data-hire2=apprentice]'); pg.wait_for_timeout(200)
    pg.select_option('[data-hs="0"]','mining'); pg.wait_for_timeout(200)
    pg.select_option('[data-ha="0"]','iron_ore'); pg.wait_for_timeout(200)
    pg.click('[data-hon="0"]'); pg.wait_for_timeout(300)
    print(pg.inner_text('#vsub'), '|', pg.inner_text('.crew').replace('\n',' | '))
    pg.screenshot(path='/tmp/w1.png')
    pg.wait_for_timeout(6000); print(run(pg,"return JSON.stringify([S.hire, S.bank.iron_ore, S.bank.coins])"))
    pg.close()
    # offline 3h: miner + cook; gold runs out
    st2={'skills':{'mining':300000,'cooking':300000},'bank':{'coins':1500,'raw_brookfin':5000},'hire':[{'n':'Ada','tier':'apprentice','s':'mining','a':'iron_ore','on':1},{'n':'Bram','tier':'apprentice','s':'cooking','a':'brookfin','on':1}],'view':'workers','tab':'skills','t':now-3*3600e3}
    pg=go(st2); print('offline', pg.inner_text('.modal').replace('\n',' ')[:400]); print(run(pg,"return JSON.stringify([S.hire.map(w=>[w.on,w.made,Math.round(w.paid)]), S.bank.coins, S.st.wages])")); pg.close()
    # offline rich: value check over 3h
    st2['bank']['coins']=10**6; pg=go(st2); print(run(pg,"return JSON.stringify([S.hire.map(w=>[w.on,w.made,Math.round(w.paid)]), 1e6-S.bank.coins, S.bank.iron_ore*R.ITEMS.iron_ore.value, (S.bank.brookfin||0)*R.ITEMS.brookfin.value])")); pg.close()
    print('errors',errs)
