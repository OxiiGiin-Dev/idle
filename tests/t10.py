import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
now=int(time.time()*1000)
def st(ruin,mins,depth=0,xp=13034431):
    sk={k:xp for k in ['attack','strength','defence','vitality','ranged','magic','prayer','dungeoneering']}
    return {'skills':sk,'bank':{'pine_torch':200,'worldroot_torch':200,'elm_torch':200,'starfin':400},'equip':{'weapon':{'id':'celestium_sword','q':1},'body':{'id':'celestium_platebody','q':1},'legs':{'id':'celestium_platelegs','q':1},'head':{'id':'celestium_full_helm','q':1},'shield':{'id':'celestium_kiteshield','q':1}},
      'act':{'s':'dungeoneering','a':'delve%d'%ruin,'p':0},'delve':{str(ruin):depth},'bonfire':{'t':11,'left':999999,'full':999999},'cb':{'hp':99,'style':'balanced'},'view':'dungeoneering','tab':'skills','t':now-mins*60000}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':1000})
    for name,s in [('ruin0 2h',st(0,120)),('ruin11 2h',st(11,120)),('ruin3 depth40 1h',st(3,60,40))]:
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(s)))
        pg.goto(U); pg.wait_for_timeout(400)
        print('==',name,'|',pg.inner_text('.modal').replace('\n',' ')[:330] if pg.query_selector('.modal') else 'NO MODAL')
        d=pg.evaluate("JSON.parse(localStorage.getItem('runestone-idle-v1')||'{}').delve")
        print('   depth after:',d)
        pg.close()
    # live: start ruin 0 fresh-ish, watch boss fight
    s=st(0,0); s['act']=None
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(s)))
    pg.goto(U); pg.wait_for_timeout(300)
    pg.click('[data-act=delve0]'); pg.wait_for_timeout(19500)
    pg.screenshot(path='/tmp/d1.png')
    pg.wait_for_timeout(6000)
    print(pg.inner_text('#log')[-500:])
    print('errors',errs)
