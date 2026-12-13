import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':1000})
    def go(s=None):
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        if s: pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(s)))
        pg.goto(U); pg.wait_for_timeout(400); return pg
    X=13034431
    # cold forge
    s={'skills':{'smithing':300000},'bank':{'iron_ore':100},'view':'smithing','tab':'skills','t':now}
    pg=go(s); pg.click('[data-act=iron_bar]'); pg.wait_for_timeout(200); print('cold:',pg.inner_text('#log')[-160:].replace('\n',' | ')); pg.close()
    # lit forge offline 1h smelting + upgrades
    s={'skills':{'smithing':X},'bank':{'iron_ore':5000,'coal':5000,'steel_bar':400,'steel_sword':50},'bonfire':{'t':6,'left':6000},'act':{'s':'smithing','a':'steel_bar','p':0},'view':'smithing','tab':'skills','t':now-3600e3}
    pg=go(s); print('lit 1h:',pg.inner_text('.modal').replace('\n',' ')[:260]); pg.click('[data-do=closemodal]')
    pg.click('[data-act=steel_sword_p1]'); pg.wait_for_timeout(6000); print(pg.inner_text('#mineui').replace('\n',' ')); print(pg.inner_text('#log')[-200:].replace('\n',' | '))
    pg.screenshot(path='/tmp/sm1.png'); pg.close()
    # construction: room + furnishing -> perk
    s={'skills':{'construction':X,'cooking':300000},'bank':{'plank_0':500,'plank_3':500,'plank_6':500,'linen':500,'bronze_bar':50},'built':{'hearth':1,'hearth_0_0':1,'hearth_1_0':1},'act':{'s':'construction','a':'hearth_2_0','p':0},'view':'construction','tab':'skills','t':now-120000}
    pg=go(s); print('room:',pg.inner_text('.modal').replace('\n',' ')[:200] if pg.query_selector('.modal') else 'nomodal'); 
    pg.click('[data-do=closemodal]') if pg.query_selector('.modal') else None
    print(pg.inner_text('#acts')[:400].replace('\n',' '))
    pg.click('[data-skill=cooking]'); pg.wait_for_timeout(200); print('cook perk:',pg.inner_text('#skh').replace('\n',' '))
    pg.click('[data-tab=bank]'); pg.wait_for_timeout(100); pg.click('[data-bank=coins]') if pg.query_selector('[data-bank=coins]') else None
    print('errors',errs)
