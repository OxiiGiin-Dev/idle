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
    st={'skills':{'attack':400000,'strength':400000,'defence':400000,'vitality':400000,'slayer':60000},'bank':{'starfin':300},'equip':{'weapon':{'id':'steel_sword','q':1}},'bty':{'m':'goblin','left':5,'n':10},'view':'combat','tab':'skills','t':now}
    pg=go(st)
    print('oldtask', run(pg,"return JSON.stringify(S.bty)"))
    pg.click('[data-skill=slayer]'); pg.wait_for_timeout(300)
    print(pg.inner_text('#slay')[:600].replace('\n',' | '))
    pg.click('[data-sfight=goblin]'); pg.wait_for_timeout(30000)
    print('after', run(pg,"return JSON.stringify([S.bty, S.slay.tokens, S.slay.streak, S.slay.drops.goblin, S.view])"))
    pg.click('[data-view=slayer]'); pg.wait_for_timeout(300)
    pg.click('[data-task=wren]'); pg.wait_for_timeout(200)
    print('new task', run(pg,"return JSON.stringify(S.bty)"))
    # slayer-only gate
    pg.click('[data-view=slayer]', force=True) if pg.query_selector('[data-view=slayer]') else None
    print(pg.inner_text('#log')[-300:].replace('\n',' | '))
    pg.screenshot(path='/tmp/sl1.png', full_page=True)
    pg.close()
    # gating slayer-only & shop
    st2={'skills':{'attack':X,'strength':X,'defence':X,'vitality':X,'slayer':X},'bank':{'starfin':300},'slay':{'tokens':1000},'view':'combat','tab':'skills','t':now}
    pg=go(st2)
    print('crawler locked', pg.query_selector('[data-mon=cave_crawler]').get_attribute('disabled'))
    pg.click('[data-view=slayer]'); pg.wait_for_timeout(200)
    for sid in ['focus','slayer_helm','unlock_gargoyle']: pg.click(f'[data-sbuy={sid}]'); pg.wait_for_timeout(100)
    print('shop', run(pg,"return JSON.stringify([S.slay.tokens, S.slay.perks, S.bank.slayer_helm])"))
    pg.close()
    # worms: offline fishing bait
    st3={'skills':{'fishing':X},'bank':{'bait_worms':100},'belt':{'fishing':'worldroot_rod'},'act':{'s':'fishing','a':'reedperch','p':0},'view':'fishing','tab':'skills','t':now-600000}
    pg=go(st3); print('worms', pg.inner_text('.modal').replace('\n',' ')[:200]); pg.close()
    print('errors',errs)
