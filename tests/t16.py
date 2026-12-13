import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':1000})
    def go(s):
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(s)))
        pg.goto(U); pg.wait_for_timeout(500); return pg
    X=13034431
    sk={k:X for k in ['attack','strength','defence','vitality','dungeoneering','firemaking','archaeology','invention']}
    # 1 bonfire + delve w/o torch
    s={'skills':sk,'bank':{'pine_logs':10,'starfin':300},'act':{'s':'firemaking','a':'pine_bonfire','p':0},'view':'firemaking','tab':'skills','t':now-60000}
    pg=go(s); pg.click('[data-do=closemodal]') if pg.query_selector('.modal') else None
    print('bonfire:',pg.inner_text('#buffs').replace('\n',' '))
    pg.click('[data-skill=dungeoneering]'); pg.click('[data-act=delve0]'); pg.wait_for_timeout(500); print(pg.inner_text('#log')[-200:].replace('\n',' | '))
    pg.close()
    # 2 antiquity 8h offline region 0
    s={'skills':sk,'bank':{'bronze_mattock':1},'act':{'s':'archaeology','a':'dig_0_0','p':0},'view':'archaeology','tab':'skills','t':now-8*3600e3}
    pg=go(s); print('dig:',pg.inner_text('.modal').replace('\n',' ')[:250]); pg.click('[data-do=closemodal]'); pg.screenshot(path='/tmp/a1.png')
    print(pg.inner_text('#acts')[:300].replace('\n',' '))
    pg.close()
    # 2b complete region 0 already except one -> perk
    s={'skills':sk,'coll':{'dig_0_0':1,'dig_0_1':1,'dig_0_2':1,'dig_0_3':1},'bank':{'bronze_mattock':1},'view':'archaeology','tab':'skills','t':now}
    pg=go(s); print('region:',pg.inner_text('#acts')[:200].replace('\n',' ')); pg.close()
    # 3 chests & 4 tinkering
    s={'skills':sk,'bank':{'sea_chest':3,'iron_platebody':5,'bow_3':2,'potion_2':3,'metal_frag':500,'gem_dust':500,'hide_scrap':500,'att_keen_0':1},'equip':{'body':{'id':'celestium_platebody','q':1},'weapon':{'id':'bow_11','q':1}},'view':'invention','tab':'bank','t':now}
    pg=go(s)
    pg.click('[data-bank=sea_chest]'); pg.click('.menu button:has-text("Open-All")'); pg.wait_for_timeout(100)
    s2=pg.inner_text('#log')[-120:]; print('chest:',s2.replace('\n',' | '))
    pg.click('[data-bank=iron_platebody]'); pg.click('.menu button:has-text("Destroy-All")'); pg.wait_for_timeout(100)
    pg.click('[data-bank=bow_3]'); pg.click('.menu button:has-text("Destroy-All")'); pg.wait_for_timeout(100)
    pg.click('[data-bank=att_keen_0]'); print('attmenu:',pg.inner_text('.menu').replace('\n',' | ')); pg.click('.menu button:has-text("Attune to")'); pg.wait_for_timeout(100)
    pg.click('[data-act=att_warding_3]'); pg.wait_for_timeout(5300)
    print(pg.inner_text('#log')[-500:].replace('\n',' | '))
    pg.click('[data-tab=gear]'); pg.wait_for_timeout(200); print('gear:',pg.inner_text('#pane').replace('\n',' ')[:330])
    pg.screenshot(path='/tmp/a2.png',full_page=True)
    print('errors',errs)
