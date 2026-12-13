import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':1000})
    # old-format save with old ids
    st={'v':4,'skills':{'woodcutting':5000,'attack':3000},'inv':[{'id':'oak_logs','q':1},{'id':'raw_shrimps','q':1}]+[None]*26,'bank':{'coins':100,'logs':50,'uncut_sapphire':2,'potato_seed':9,'bronze_hatchet':1},'equip':{'body':{'id':'rabbit_body','q':1},'ring':{'id':'sapphire_ring','q':1}},'act':None,'view':'woodcutting','tab':'bank','farm':{'p':{'allot1':{'c':'potato','t':now,'r':now+999999,'cp':False,'st':'grow'}},'bin':{'n':0,'r':0},'auto':True,'useC':True},'t':now}
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto(U); pg.wait_for_timeout(400)
    s=json.loads(pg.evaluate("localStorage.getItem('runestone-idle-v1')")) if False else None
    print('bank:',pg.inner_text('#pane').replace('\n',' ')[:200])
    pg.click('[data-tab=gear]'); print('gear:',pg.inner_text('#pane').replace('\n',' ')[:300])
    pg.click('[data-tab=skills]'); pg.click('[data-skill=woodcutting]'); pg.click('[data-act=birch_logs]'); pg.wait_for_timeout(3000); print(pg.inner_text('#log')[-200:])
    pg.screenshot(path='/tmp/r1.png')
    pg.click('[data-skill=slayer]'); pg.wait_for_timeout(200); pg.click('[data-do=bounty]'); pg.click('[data-style=balanced]'); pg.wait_for_timeout(200)
    pg.screenshot(path='/tmp/r2.png', full_page=True)
    pg.click('[data-skill=farming]'); pg.wait_for_timeout(300); print(pg.inner_text('[data-patch=allot1]').replace('\n',' '))
    print('errors',errs)
