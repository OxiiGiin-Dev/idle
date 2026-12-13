import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); X=13034431
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S;"+js+"})()")
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]; ctx=b.new_context(viewport={'width':1366,'height':768})
    def go(s):
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(s)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500); pg.evaluate("document.querySelector('.modal')?.remove()"); return pg
    sk={k:X for k in ['attack','strength','defence','vitality','dungeoneering','firemaking']}
    st={'skills':sk,'bank':{'pine_logs':200,'shark':0},'bonfire':{'t':0,'left':50000,'full':50000},'view':'dungeoneering','tab':'skills','t':now,
        'equip':{'weapon':{'id':'celestium_sword','q':1}}}
    pg=go(st)
    pg.click('[data-act=delve0]'); pg.wait_for_timeout(400)
    print('run', run(pg,"return JSON.stringify(S.act.run)"))
    pg.evaluate("(()=>{for(let i=0;i<3000;i++){ if(!RSD.S.act) break; RSD.S.act.p+=0; } })()")
    # speed: simulate ticks via offline catch-up: set t back 10 minutes and reload
    pg.wait_for_timeout(30000)
    print('after 30s', run(pg,"return JSON.stringify([S.act&&S.act.ph, S.act&&S.act.run, S.delve, S.dbox.streak, Object.keys(S.dbox.items).length])"))
    print(pg.inner_text('#log')[-500:].replace('\n',' | '))
    pg.screenshot(path='/tmp/dg1.png')
    print('errors',errs)
