import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S;"+js+"})()")
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':1366,'height':900}); e=[]; pg.on('pageerror',lambda x:e.append(str(x)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps({'t':now,'tab':'skills','view':'smithing','guide':{'i':0,'on':0},
      'skills':{'woodcutting':101333,'smithing':101333,'construction':101333,'farming':5000},'bank':{'coins':100000,'bronze_axe':1,'copper_ore':200,'tin_ore':200,'plank_0':50,'plank_1':50},
      'hire':[{'n':'Old','tier':'apprentice','s':'cooking','a':'x','on':1}]})))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500); pg.evaluate("document.querySelector('.modal')?.remove()")
    print('migrated', run(pg,"return JSON.stringify(S.wk)"), 'cap', run(pg,"return 0"))
    pg.click('[data-grp="Worker"]'); pg.wait_for_timeout(200)
    print(pg.inner_text('#acts')[:400].replace('\n',' | '))
    pg.click('[data-wk=hire]'); pg.wait_for_timeout(200)
    print(pg.inner_text('#acts')[:700].replace('\n',' | '))
    spots=pg.evaluate("[...document.querySelectorAll('[data-wk=a]')].map(b=>b.dataset.wa+(b.getAttribute('aria-disabled')?'(x)':''))"); print(len(spots), spots[:12])
    # woodcutting worker too
    run(pg,"S.wk.woodcutting={a:'pine_logs',en:{pine_logs:1},on:1,p:0,made:0,sp:0,ha:0,re:0,tool:'bronze_axe',kit:{}}; return 1")
    pg.click('[data-wg="Smelting"]'); pg.wait_for_timeout(200); pg.dispatch_event('[data-wk=a][data-wa="bronze_bar"]','click'); pg.wait_for_timeout(200)
    print('cap block', run(pg,"return JSON.stringify([S.wk.smithing.on, S.wk.woodcutting.on])"), pg.inner_text('#log')[-160:].replace('\n',' | ') if pg.query_selector('#log') else '')
    run(pg,"S.built.bunkhouse=1; S.built.bunkhouse_0_0=1; S.built.bunkhouse_1_0=1; return 1")
    pg.dispatch_event('[data-wk=go]','click'); pg.wait_for_timeout(9000)
    print('after', run(pg,"return JSON.stringify([S.wk.smithing, S.bank.copper_ore, S.bank.bronze_bar, (S.box.smithing||{}).bronze_bar, S.skills.smithing])"))
    pg.screenshot(path='/tmp/wk3.png')
    pg.click('[data-view=workers]'); pg.wait_for_timeout(1500); print(e); print('overview', pg.inner_text('#vbody')[:400].replace('\n',' | '), '|', pg.inner_text('#vsub'))
    pg.click('[data-wk=open][data-ws=cooking]'); pg.wait_for_timeout(300); print('opened', run(pg,"return S.view"), pg.inner_text('#acts')[:120].replace('\n',' | '))
    run(pg,"S.view='construction'; RSD.render && RSD.render(); return 1"); pg.click('[data-view=construction]') if pg.query_selector('[data-view=construction]') else None
    pg.click('[data-skill=construction]') if pg.query_selector('[data-skill=construction]') else None; pg.wait_for_timeout(300)
    if pg.query_selector('[data-grp="Bunkhouse"]'): pg.click('[data-grp="Bunkhouse"]'); pg.wait_for_timeout(200); print('bunk', pg.inner_text('#acts')[:500].replace('\n',' | '))
    pg.click('[data-skill=farming]'); pg.wait_for_timeout(300); print('farm tabs', pg.evaluate("[...document.querySelectorAll('[data-gk]')].map(b=>b.dataset.grp).join(',')"))
    print(e)
