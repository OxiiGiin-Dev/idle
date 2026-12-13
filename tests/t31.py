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
    # quests: spark
    st={'skills':{'mining':X,'smithing':X,'prayer':X,'woodcutting':X},'bank':{'copper_ore':20,'tin_ore':20,'bronze_bar':5,'bones':60,'brittle_bones':60},'kills':{},'view':'journal','tab':'skills','t':now}
    pg=go(st)
    pg.click('[data-qstart=spark]'); pg.wait_for_timeout(13000)
    print(run(pg,"return JSON.stringify([S.quests, S.qdone])"))
    pg.click('[data-qgo=spark]'); pg.wait_for_timeout(200); pg.click('[data-qgo=spark]'); pg.wait_for_timeout(200)
    print(run(pg,"return JSON.stringify([S.quests, S.qdone, S.bank.coins])"))
    print(pg.inner_text('#log')[-300:].replace('\n',' | '))
    pg.screenshot(path='/tmp/q1.png')
    # necromancy locked
    pg.click('[data-skill=necromancy]'); pg.wait_for_timeout(300); print('nec:', pg.inner_text('#acts')[:150].replace('\n',' '))
    pg.close()
    # necromancy unlocked + combat with deathguard
    st2={'skills':{'necromancy':X,'vitality':X,'defence':X},'qdone':{'pale_gate':1,'spark':1,'goblins':1,'cellar':1},'bank':{'starfin':100},'equip':{'weapon':{'id':'deathguard_8','q':1}},'bar':['finger_death','soul_sap','necrotic_mastery'],'view':'combat','tab':'skills','t':now}
    pg=go(st2)
    pg.click('[data-mon=troll]'); pg.wait_for_timeout(5000)
    for ab in ['finger_death','soul_sap']:
        el=pg.query_selector(f'[data-abil={ab}]'); 
        if el: el.dispatch_event('pointerdown')
    pg.wait_for_timeout(4000)
    print('necfight', run(pg,"return [S.skills.necromancy, R.offence().max, R.offence().st, S.kills.troll||0]"))
    print(pg.inner_text('#log')[-250:].replace('\n',' | '))
    pg.close()
    # queue: smelt 3 bronze then 5 iron
    st3={'skills':{'smithing':X},'bank':{'copper_ore':50,'tin_ore':50,'iron_ore':50},'bonfire':{'t':3,'left':99999,'full':99999},'queue':[{'s':'smithing','a':'bronze_bar','n':3},{'s':'smithing','a':'iron_bar','n':5}],'view':'smithing','tab':'skills','t':now-600000}
    pg=go(st3); 
    print('queue offline', run(pg,"return JSON.stringify([S.bank.bronze_bar, S.bank.iron_bar, S.queue, S.act && S.act.a])"))
    pg.close()
    # live queue add via UI
    st4={'skills':{'smithing':X},'bank':{'copper_ore':50,'tin_ore':50,'iron_ore':50},'bonfire':{'t':3,'left':99999,'full':99999},'view':'smithing','tab':'skills','t':now}
    pg=go(st4)
    pg.click('[data-do=qmode]'); pg.wait_for_timeout(200)
    pg.click('[data-act=bronze_bar]'); pg.wait_for_timeout(200)
    pg.click('.menu button >> nth=0'); pg.wait_for_timeout(200)
    print('qui', pg.inner_text('.qbox').replace('\n',' | '))
    pg.wait_for_timeout(3000); print(run(pg,"return JSON.stringify([S.act&&S.act.a, S.act&&S.act.qn, S.queue])"))
    # backups
    pg.click('[data-tab=options]'); pg.wait_for_timeout(200); print('bak', pg.inner_text('.opt')[-200:].replace('\n',' | '))
    pg.close()
    print('errors',errs)
