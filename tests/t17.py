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
        pg.goto(U); pg.wait_for_timeout(500); return pg
    # 1 new game: woodcutting with belt
    pg=go(); pg.click('[data-act=pine_logs]'); pg.wait_for_timeout(3000); print('new:',pg.inner_text('#log')[-120:].replace('\n',' | '))
    pg.click('[data-tab=gear]'); pg.wait_for_timeout(200); print('belt:',pg.inner_text('#pane').replace('\n',' ')[-160:]); pg.close()
    # 2 old save: tools in bank, no belt key
    s={'v':10,'skills':{'woodcutting':50000},'bank':{'iron_axe':1,'bronze_axe':1,'celestium_axe':1,'pine_rod':1},'view':'woodcutting','tab':'gear','t':now,'starter':True,'kit':2}
    pg=go(s); print('migr belt:', pg.inner_text('#pane').replace('\n',' ')[-140:]); pg.close()
    X=13034431
    # 3 prayers while skilling + 4 god vs undead + gear drops offline
    sk={k:X for k in ['attack','strength','defence','vitality','prayer','woodcutting']}
    s={'skills':sk,'bank':{'starfin':500},'belt':{'woodcutting':'bronze_axe'},'pray':{'on':['might','ironskin'],'pp':110,'god':'solenne','adm':{}},'equip':{'weapon':{'id':'celestium_sword','q':1},'body':{'id':'celestium_platebody','q':1}},'act':{'s':'combat','a':'skeleton','mh':32,'pt':1,'mt':4,'r':0},'view':'prayer','tab':'bank','t':now-3*3600e3}
    pg=go(s); print('godfight:',pg.inner_text('.modal').replace('\n',' ')[:700]); pg.click('[data-do=closemodal]')
    print('pray panel:',pg.inner_text('#pray').replace('\n',' ')[:500])
    pg.screenshot(path='/tmp/g1.png',full_page=True)
    # equip any set item from bank if exists
    ids=pg.evaluate("Object.keys(JSON.parse(localStorage.getItem('runestone-idle-v1')||'{}').bank||{}).filter(k=>k.includes('~'))")
    print('variants in save (pre-save):',ids)
    pg.close()
    # 5 fleet: level 50 own raft, try build sloop & brig
    s={'skills':{'sailing':101333},'bank':{'plank_3':40,'linen':200,'iron_bar':20,'plank_6':60,'verdite_bar':30,'rations':50},'built':{'raft':1},'view':'sailing','tab':'skills','t':now}
    pg=go(s); pg.click('[data-act=sloop]'); pg.wait_for_timeout(31000); print('fleet log:',pg.inner_text('#log')[-250:].replace('\n',' | '))
    print('brig card:',pg.inner_text('[data-act=brig]') if pg.query_selector('[data-act=brig]') else 'no brig button (fleet full card)')
    pg.screenshot(path='/tmp/g2.png',full_page=True)
    print('errors',errs)
