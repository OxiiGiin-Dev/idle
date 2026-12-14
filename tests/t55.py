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
    pg=go({'skills':{'attack':X,'strength':X,'defence':X,'vitality':X,'agility':X},'kills':{'chicken':30,'cow':30,'sheep':24},'view':'journal','tab':'skills','t':now,'cb':{'hp':99},'qdone':{f'story{i}':1 for i in range(1,11)}})
    print('tabs', [x.inner_text() for x in pg.query_selector_all('[data-jtab]')])
    print('quest region tabs', [x.inner_text() for x in pg.query_selector_all('[data-grp]')])
    pg.screenshot(path='/tmp/q1.png')
    pg.click('[data-jtab=chal]'); pg.wait_for_timeout(300); pg.screenshot(path='/tmp/q2.png')
    run(pg,"S.kills.sheep=25; return 1"); pg.wait_for_timeout(13000)
    print('chal', run(pg,"return JSON.stringify([S.chal, S.bank.coins])"), pg.inner_text('#log')[-160:].replace('\n',' | '))
    # start a quest in another region: travel then start
    pg.click('[data-jtab=quests]'); pg.wait_for_timeout(300)
    pg.click('[data-qstart=troll_bridge]'); pg.wait_for_timeout(500)
    print('travel', run(pg,"return JSON.stringify(S.trav)"))
    pg.wait_for_timeout(20000); print('quest', run(pg,"return JSON.stringify([S.loc, S.quests.troll_bridge])"))
    pg.wait_for_timeout(3000); print('step after visit', run(pg,"return JSON.stringify(S.quests.troll_bridge)"))
    print('errors', errs)
