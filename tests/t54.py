import sys; sys.path.insert(0,"/tmp"); import tabclick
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
    sk={k:X for k in ['attack','strength','defence','vitality','agility']}
    pg=go({'skills':sk,'view':'map','tab':'skills','t':now,'cb':{'hp':99}})
    pg.screenshot(path='/tmp/map1.png')
    pg.click('[data-region=greywood]'); pg.wait_for_timeout(200); pg.click('[data-travel=greywood]'); pg.wait_for_timeout(300)
    print('trav', run(pg,"return JSON.stringify(S.trav)"), pg.inner_text('#doing'))
    pg.wait_for_timeout(2000); pg.screenshot(path='/tmp/map2.png')
    pg.wait_for_timeout(9000); print('arrived', run(pg,"return JSON.stringify([S.loc,S.trav,S.seen])"))
    # click a monster elsewhere -> travel then fight
    pg.click('[data-skill=attack]'); pg.wait_for_timeout(300); print('tabs',[x.inner_text() for x in pg.query_selector_all('[data-grp]')])
    pg.click('[data-mon=chicken]'); pg.wait_for_timeout(300); print('then', run(pg,"return JSON.stringify(S.trav)"))
    pg.wait_for_timeout(12000); print('fighting', run(pg,"return JSON.stringify([S.loc, S.act && S.act.a])"))
    # reload mid travel persists
    pg.click('[data-view=map]'); pg.click('[data-region=starfall]'); pg.click('[data-travel=starfall]'); pg.wait_for_timeout(500)
    pg.reload(); pg.wait_for_timeout(600); print('persist', run(pg,"return JSON.stringify(S.trav)"))
    print('errors', errs)
