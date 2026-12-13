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
        pg.goto(U); pg.wait_for_timeout(400); return pg
    sk={k:5000000 for k in ['attack','strength','defence','vitality','summoning','invention','construction','sailing','woodcutting']}
    # familiar combat offline + built rooms
    s={'skills':sk,'bank':{'pouch_11':3,'starfin':300,'lifeward':2},'built':{'trophy_hall':1,'menagerie':1},'equip':{'weapon':{'id':'verdite_sword','q':1}},'act':{'s':'combat','a':'troll','mh':80,'pt':1,'mt':4,'r':0},'fam':{'id':'pouch_11','left':3000},'view':'combat','tab':'gear','cb':{'hp':80,'style':'balanced'},'t':now-60*60000}
    pg=go(s); print('famfight:',pg.inner_text('.modal').replace('\n',' ')[:300]); pg.click('[data-do=closemodal]'); print('buffs:',pg.inner_text('#buffs').replace('\n',' ')); pg.screenshot(path='/tmp/n1.png'); pg.close()
    # voyage without ship -> should stop; then with ship
    s={'skills':sk,'bank':{'rations':50},'act':{'s':'sailing','a':'voyage0','p':0},'view':'sailing','tab':'bank','t':now-30*60000}
    pg=go(s); print('noship:', pg.inner_text('#log')[-150:].replace('\n',' ')); pg.close()
    s['built']={'raft':1}
    pg=go(s); print('ship:',pg.inner_text('.modal').replace('\n',' ')[:250]); pg.click('[data-do=closemodal]')
    pg.screenshot(path='/tmp/n2.png'); pg.close()
    # salvage + gizmo equip + room card
    s={'skills':sk,'bank':{'iron_sword':5,'bronze_axe':1,'gizmo_3':1,'woodcutting':0},'view':'construction','tab':'bank','t':now}
    s['bank'].pop('woodcutting')
    pg=go(s)
    pg.click('[data-bank=iron_sword]'); print(pg.inner_text('.menu').replace('\n',' | ')); pg.click('.menu button:has-text("Salvage-All")'); pg.wait_for_timeout(200)
    pg.click('[data-bank=gizmo_3]'); pg.click('.menu button:has-text("Wear")'); pg.wait_for_timeout(200)
    pg.click('[data-tab=gear]'); pg.wait_for_timeout(200); print('gear:',pg.inner_text('#pane').replace('\n',' ')[:260])
    print(pg.inner_text('#log')[-250:].replace('\n',' '))
    pg.screenshot(path='/tmp/n3.png',full_page=True)
    print('errors',errs)
