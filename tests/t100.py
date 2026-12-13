import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
errs=[]
def seed(mins=0,**kw):
    sk={k:XPT[79] for k in ['attack','strength','defence','vitality','prayer']}
    st={'skills':sk,'equip':{'weapon':{'id':'steel_sword','q':1}},'bank':{'coins':1000,'brookfin':500},'cb':{'hp':80},'view':'combat','tab':'skills','t':now-int(mins*60000),'guide':{'i':0,'on':0}}
    for k,v in kw.items():
        if isinstance(v,dict) and isinstance(st.get(k),dict): st[k]={**st[k],**v}
        else: st[k]=v
    return st
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    def page(st,vp={'width':1300,'height':900},mob=False):
        ctx=b.new_context(viewport=vp,is_mobile=mob,has_touch=mob); pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(800); pg.evaluate("document.querySelector('.modal')?.remove()"); return pg
    PR=lambda on,pp: {'on':on,'bar':[],'quick':[],'fl':{},'pp':pp,'god':None,'adm':{},'d':{}}
    # 10 minutes fighting with Piety + Steel Skin on 90 points: expected drain (7.8 + 4.0) * 10 = 118 -> runs dry
    for on,mins,pp in ((['piety'],10,90),(['thick_skin'],10,90),([],10,40)):
        pg=page(seed(mins,pray=PR(on,pp),act={'s':'combat','a':'goblin','pt':1,'r':0} if on else {'s':'combat','a':'goblin','pt':1,'r':0}))
        print(on or 'no prayers', mins,'min from',pp,'->', pg.evaluate("JSON.stringify([RSD.S.pray.pp, RSD.S.pray.on])"))
        pg.close()
    pg=page(seed(pray=PR(['piety','eagle_eye'],61.37),act={'s':'combat','a':'goblin','pt':1,'r':0}))
    pg.wait_for_timeout(6000)
    print('live bar', [x for x in pg.inner_text('.cbox').split('\n') if 'Prayer' in x or '/min' in x][:3], '| header', pg.inner_text('#buffs').replace('\n',' '))
    pg.click('[data-do=cbfold][data-k=pray]'); pg.wait_for_timeout(200)
    print('cp', pg.eval_on_selector_all('.cp','e=>e.map(x=>x.textContent)')[:6], '| cph', pg.inner_text('.cph').replace('\n',' '))
    pg.screenshot(path='/tmp/dv/pray_combat.png'); pg.close()
    pg=page(seed(view='prayer',pray=dict(PR(['piety'],50.25),bar=['piety','steel_skin','favour'])))
    print('prayer screen', pg.inner_text('#pray')[:420].replace('\n',' | ')); pg.screenshot(path='/tmp/dv/pray_screen.png'); pg.close()
    pg=page(seed(view='prayer',pray=PR([],50)),{'width':390,'height':844},True); print('mobile overflow', pg.evaluate("[...document.querySelectorAll('#pray *, .cbox *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).length")); pg.close()
    pg=page(seed(view='combat',pray=PR(['piety'],50),act={'s':'combat','a':'goblin','pt':1,'r':0}),{'width':390,'height':844},True); pg.wait_for_timeout(1500); print('mobile combat overflow', pg.evaluate("[...document.querySelectorAll('.cbox *, .cpray *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).map(e=>e.className)")); pg.evaluate("document.querySelector('.cbox').scrollIntoView()"); pg.screenshot(path='/tmp/dv/pray_m.png'); pg.close()
print('errors',errs)
