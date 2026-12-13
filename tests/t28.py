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
    # old save with variant gear
    st={'skills':{'mining':X,'smithing':X,'agility':X},'bank':{'coins':150000,'iron_full_helm~sturdy~warlord':2,'iron_ore':500,'rough_garnet':3},'equip':{'head':{'id':'iron_full_helm~sturdy~','q':1}},'kills':{'goblin':150},'view':'journal','tab':'skills','t':now}
    pg=go(st)
    print('mig', run(pg,"return [S.bank['iron_full_helm'], S.equip.head, Object.keys(S.ach).length]"))
    pg.wait_for_timeout(13000)
    print('ach', run(pg,"return [Object.keys(S.ach).length]"), pg.inner_text('#vsub'))
    print(pg.inner_text('#log')[-400:].replace('\n',' | '))
    pg.screenshot(path='/tmp/j1.png', full_page=False)
    pg.click('[data-jtab=log]'); pg.wait_for_timeout(300); pg.screenshot(path='/tmp/j2.png')
    pg.click('[data-jtab=pets]'); pg.wait_for_timeout(300); pg.screenshot(path='/tmp/j3.png')
    pg.click('[data-view=market]'); pg.wait_for_timeout(300)
    print(pg.inner_text('#vsub'), '|', pg.inner_text('.mrow').replace('\n',' ')[:200])
    pg.click('[data-mbuy=iron_ore][data-q="10"]'); pg.wait_for_timeout(200)
    pg.click('[data-msell=iron_ore][data-q="all"]'); pg.wait_for_timeout(200)
    print(run(pg,"return [S.bank.iron_ore||0, S.bank.coins, S.st]"))
    pg.fill('#mq','rune'); pg.wait_for_timeout(300); print('search', len(pg.query_selector_all('.mrow')))
    pg.screenshot(path='/tmp/m1.png')
    # pet + agility upgrades + hourglass
    print('pet', run(pg,"R.give('pet_mining',1); return [Object.keys(S.pets), S.clog.pet_mining]"))
    pg.close()
    st2={'skills':{'agility':X,'divination':X},'bank':{'coins':5000000,'shrimp':500,'linen':500,'starlight_2':999,'glass':500},'view':'agility','tab':'skills','t':now}
    pg=go(st2); pg.click('[data-do=upgui]'); pg.wait_for_timeout(200); print(pg.inner_text('.upg').replace('\n',' | ')[:300]); pg.close()
    print('errors',errs)
