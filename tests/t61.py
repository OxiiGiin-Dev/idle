import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S;"+js+"})()")
def go(b,sv,vp={'width':1366,'height':900}):
    pg=b.new_page(viewport=vp); pg.on('pageerror',lambda x:E.append(str(x)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(sv)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(600); pg.evaluate("document.querySelector('.modal')?.remove()"); return pg
E=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    # 1. decay: ready crop past its window rots; no auto harvest
    pg=go(b,{'t':now,'tab':'skills','view':'farming','guide':{'i':0,'on':0},'built':{'bunkhouse':1,'bunkhouse_0_0':1},'skills':{'farming':101333},'bank':{'coins':100000,'turnip_seed':50,'flax_seed':50,'bronze_trowel':1},
       'farm':{'p':{'allot1':{'c':'turnip','t':now-3*3600e3,'r':now-2*3600e3,'st':'grow'},'fibre1':{'c':'flax','t':now-600e3,'r':now-60e3,'st':'grow'}},'auto':True}})
    print('plots', run(pg,"return JSON.stringify(S.farm.p)"))
    print('farm text', pg.inner_text('#acts')[:200].replace('\n',' | '))
    # tabs: no Picking
    print('tabs', pg.evaluate("[...document.querySelectorAll('[data-gk]')].map(b=>b.dataset.grp).join(',')"))
    # worker
    pg.click('[data-grp="Worker"]'); pg.wait_for_timeout(200); pg.click('[data-wk=hire]'); pg.wait_for_timeout(200)
    pg.click('[data-wk=tool]'); pg.wait_for_timeout(200)
    pg.dispatch_event('[data-wk=a][data-wa=turnip]','click'); pg.dispatch_event('[data-wk=a][data-wa=flax]','click'); pg.wait_for_timeout(200)
    pg.click('[data-wk=go]'); pg.wait_for_timeout(800)
    print('worker on', run(pg,"return JSON.stringify([S.wk.farming, S.farm.p, S.bank.flax, S.bank.compost, S.farm.bin])"))
    print(pg.inner_text('#acts')[:900].replace('\n',' | '))
    pg.screenshot(path='/tmp/farmw.png')
    # 2. offline: 3 hours, worker replants flax repeatedly
    st=pg.evaluate("()=>{const x=JSON.parse(JSON.stringify(RSD.S)); x.t=Date.now()-3*3600e3; x.wk.farming.since-=3*3600e3; for(const k in x.farm.p){x.farm.p[k].t-=3*3600e3; x.farm.p[k].r-=3*3600e3;} return JSON.stringify(x);}")
    pg.close()
    pg=b.new_page(viewport={'width':1366,'height':900}); pg.on('pageerror',lambda x:E.append(str(x)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(st))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(1500)
    print('modal', pg.inner_text('.modal')[:300].replace('\n',' | ') if pg.query_selector('.modal') else '')
    print('after offline', run(pg,"return JSON.stringify([S.wk.farming.made, S.farm.p, S.bank.flax, S.bank.turnip, S.bank.flax_seed, S.skills.farming])"))
    # 3. generic toggles: smithing worker two jobs rotate
    pg2=go(b,{'t':now,'tab':'skills','view':'smithing','guide':{'i':0,'on':0},'built':{'bunkhouse':1,'bunkhouse_0_0':1},'skills':{'smithing':101333},'bank':{'coins':100000,'copper_ore':50,'tin_ore':50,'bronze_bar':50},
       'wk':{'smithing':{'a':'bronze_bar','on':1,'sp':10,'re':0}}})
    print('migrated en', run(pg2,"return JSON.stringify(S.wk.smithing.en)"))
    pg2.click('[data-grp="Worker"]'); pg2.wait_for_timeout(200)
    pg2.click('[data-wg="Tools"]'); pg2.wait_for_timeout(200); pg2.dispatch_event('[data-wk=a][data-wa=bronze_axe]','click'); pg2.wait_for_timeout(9000)
    print('rotate', run(pg2,"return JSON.stringify([S.wk.smithing, S.bank.bronze_axe, S.bank.bronze_bar, (S.box.smithing||{}).bronze_bar])"))
    pg2.dispatch_event('[data-wk=none]','click'); pg2.wait_for_timeout(200); print('none', run(pg2,"return JSON.stringify([S.wk.smithing.on, S.wk.smithing.en])"))
    pg2.screenshot(path='/tmp/smithw.png')
    print(E)
