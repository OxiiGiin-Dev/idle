import sys; sys.path.insert(0,"/tmp"); import tabclick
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
    # old save mining tin action + queue/hire referencing tin
    pg=go({'skills':{'mining':300000},'act':{'s':'mining','a':'tin_ore','p':0},'queue':[{'s':'mining','a':'tin_ore','n':10}],'hire':[{'n':'A','tier':'apprentice','s':'mining','a':'tin_ore','on':1}],'bank':{'coins':1000},'view':'mining','tab':'skills','t':now-600000})
    print('oldsave', run(pg,"return JSON.stringify([S.act, S.queue, JSON.stringify(S.wk.mining)])"))
    pg.close()
    # star streak
    pg=go({'skills':{'mining':300000},'view':'mining','tab':'skills','t':now})
    pg.click('[data-act=copper_ore]', force=True)
    hits=0
    for i in range(150):
        pg.wait_for_timeout(200)
        if pg.query_selector('#rocker'): pg.click('#rocker', force=True); hits+=1
        if hits>=3: break
    print('streak after', hits, run(pg,"return S.streak"))
    pg.screenshot(path='/tmp/s1.png')
    pg.close()
    # fishing spots + guild
    pg=go({'skills':{'fishing':X,'cooking':X,'fletching':X,'construction':X,'crafting':X},'view':'fishing','tab':'skills','bank':{'harpoon':1},'belt':{'fishing':'worldroot_rod'},'t':now})
    pg.click('[data-act=brookfin]', force=True); pg.wait_for_timeout(300); print('nolure', pg.inner_text('#log')[-120:].replace('\n',' | '))
    pg.click('[data-act=g_bluefin]', force=True); pg.wait_for_timeout(4000); print('guild', run(pg,"return [S.act&&S.act.a, S.bank.raw_bluefin||0, (S.box.fishing||{}).raw_bluefin||0]"))
    pg.screenshot(path='/tmp/fs1.png', full_page=True)
    # workers can't pick guild
    print('hireOk guild?', pg.evaluate("SIM? 0:0") if False else '')
    pg.click('[data-skill=cooking]'); pg.wait_for_timeout(300); print('cook groups', pg.inner_text('#acts').count('stew'))
    pg.close()
    print('errors',errs)
