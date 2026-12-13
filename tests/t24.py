import sys; sys.path.insert(0,"/tmp"); import tabclick
import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':1100})
    def go(s=None):
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)+' @@ '+(e.stack or '')[:600])); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
        if s: pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(s)))
        pg.goto(U); pg.wait_for_timeout(400); return pg
    X=13034431; sk={k:400000 for k in ['attack','strength','defence','vitality','ranged','magic','prayer','agility']}
    s={'skills':sk,'bank':{'starfin':200,'potion_0':5},'equip':{'weapon':{'id':'cobalt_sword','q':1}},'bar':['cleave','heavy_blow','brace','rend','precision','berserk','second_wind'],'view':'combat','tab':'skills','cb':{'hp':60,'style':'balanced'},'pray':{'on':['might'],'pp':70},'t':now}
    pg=go(s)
    print('E',errs); pg.click('[data-mon=goblin]'); pg.wait_for_timeout(1500)
    for i in range(10):
        for ab in ['cleave','heavy_blow','rend','berserk']:
            el=pg.query_selector(f'[data-abil={ab}]:not([aria-disabled])')
            if el: el.dispatch_event('pointerdown'); pg.wait_for_timeout(100)
        pg.wait_for_timeout(1200)
    pg.screenshot(path='/tmp/cb1.png', full_page=True)
    print(pg.inner_text('#fight').replace('\n',' | ')[:900])
    print(pg.inner_text('#log')[-500:].replace('\n',' | '))
    pg.click('[data-do=cbtab][data-k=opt]'); pg.wait_for_timeout(200); pg.screenshot(path='/tmp/cb2.png', full_page=True)
    pg.click('[data-do=cbtab][data-k=battle]'); pg.wait_for_timeout(200); pg.click('[data-do=flee]', force=True); pg.wait_for_timeout(300); print('run:',pg.inner_text('#log')[-120:].replace('\n',' | '))
    pg.close()
    # offline pack fights + boss offline
    s={'skills':{k:X for k in sk},'bank':{'starfin':500},'equip':{'weapon':{'id':'celestium_sword','q':1},'body':{'id':'celestium_platebody','q':1}},'bar':['precision','brute','thorns','stalwart','regrowth'],'act':{'s':'combat','a':'troll','pt':1,'r':0},'view':'combat','tab':'skills','cb':{'hp':99,'style':'balanced'},'t':now-3600e3}
    pg=go(s); print('offline:',pg.inner_text('.modal').replace('\n',' ')[:300]); pg.close()
    s['act']={'s':'dungeoneering','a':'delve11','p':0}; s['skills']['dungeoneering']=X; s['bonfire']={'t':11,'left':99999,'full':99999}; s['view']='dungeoneering'
    pg=go(s); print('boss:',pg.inner_text('.modal').replace('\n',' ')[:300]); pg.click('[data-do=closemodal]'); pg.wait_for_timeout(200)
    s2=pg.inner_text('#log')[-300:].replace('\n',' | '); print(s2)
    pg.close()
    s['act']={'s':'dungeoneering','a':'delve0','p':29,'ph':'boss'}; s['t']=now
    pg=go(s); pg.wait_for_timeout(8000); pg.screenshot(path='/tmp/cb3.png',full_page=True); print('delve live:',pg.inner_text('#mineui').replace('\n',' | ')[:400])
    print('errors',errs)
