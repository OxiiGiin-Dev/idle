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
    # invention locked
    pg=go({'skills':{'invention':0,'divination':300000,'crafting':300000,'smithing':300000},'bank':{'bronze_sword':5,'metal_frag':50},'view':'invention','tab':'gear','t':now})
    print('inv', pg.inner_text('#acts')[:140].replace('\n',' '), '| comp', run(pg,"return JSON.stringify([S.comp, S.bank.metal_frag||0])"))
    print('pouch', pg.inner_text('#pane')[-180:].replace('\n',' '))
    pg.close()
    pg=go({'skills':{'divination':X,'crafting':X,'smithing':X},'bank':{'celestium_sword':3},'view':'invention','tab':'bank','t':now})
    xp0=run(pg,"return S.skills.invention"); pg.evaluate("RSD")
    pg.click('[data-bank=celestium_sword]'); pg.wait_for_timeout(200)
    print(pg.inner_text('.menu').replace('\n',' | ')[:300])
    btn=[i for i,t in enumerate(pg.query_selector_all('.menu button')) if 'Destroy-1' in t.inner_text()]
    pg.query_selector_all('.menu button')[btn[0]].click(); pg.wait_for_timeout(200)
    print('salvage xp', run(pg,"return S.skills.invention")-xp0, run(pg,"return JSON.stringify(S.comp)"))
    pg.close()
    # foraging offline 2h with combat
    st={'skills':{'farming':400000,'attack':400000,'strength':400000,'defence':400000,'vitality':400000},'bank':{'starfin':300},'equip':{'weapon':{'id':'steel_sword','q':1}},'act':{'s':'farming','a':'forage_woods','p':0},'view':'farming','tab':'skills','t':now-2*3600e3}
    pg=go(st); print('forage offline', pg.inner_text('.modal').replace('\n',' ')[:600]); pg.close()
    st['t']=now; st['act']=None
    pg=go(st); pg.click('[data-act=forage_woods]'); 
    for i in range(40):
        pg.wait_for_timeout(500)
        if run(pg,"return S.act && S.act.ph==='fight'"): break
    pg.wait_for_timeout(1500); pg.screenshot(path='/tmp/fo1.png')
    print('live', run(pg,"return JSON.stringify([S.act&&S.act.ph, S.kills])"))
    pg.close()
    print('errors',errs)
