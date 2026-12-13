import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
errs=[]
def crew(k): return {'name':f'The Test {k}','fight':14,'sail':14,'scout':14,'traits':[],'lv':1,'v':0,'pay':{'type':'share','amt':.1}}
def base(**kw):
    sk={k:XPT[98] for k in ['sailing','attack','strength','defence','vitality','cooking']}; sk['construction']=XPT[49]
    st={'skills':sk,'bank':{'coins':1000},'built':{'galleon':1,'sloop':1},'view':'sailing','tab':'skills','t':now,'guide':{'i':0,'on':0},
        'sea':{'crews':[crew(0),crew(1)],'offers':[],'offAt':now+9e9,'isl':[],'found':[],'dest':'voyage9','auto':0,'order':'haul','ship':'galleon'}}
    for k,v in kw.items():
        if isinstance(v,dict) and isinstance(st.get(k),dict): st[k]={**st[k],**v}
        else: st[k]=v
    return st
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    def page(st,vp={'width':1280,'height':900},mob=False):
        ctx=b.new_context(viewport=vp,is_mobile=mob,has_touch=mob); pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(700); pg.evaluate("document.querySelector('.modal')?.remove()"); return pg
    limp={'s':'sailing','a':'voyage9','p':39,'ph':'home','ship':'galleon','hull':0,'crip':1,'hold':{'coins':5000,'pearl':2},'hauls':2,'legs':3,'order':'haul'}
    # 1. limp home, no auto: cargo kept, ship holed, can't sail, repair with planks
    pg=page(base(act=limp, bank={'coins':1000,'rations':50,'plank_9':25})); pg.wait_for_timeout(2500)
    print('1 docked', pg.evaluate("JSON.stringify([RSD.S.sea.dmg, RSD.S.bank.coins, RSD.S.bank.pearl, !!RSD.S.act, !!RSD.S.built.galleon, RSD.S.sea.crews.length])"))
    print('  holed block:', pg.inner_text('.isle')[:160].replace('\n',' | '), '| set sail disabled:', pg.get_attribute('[data-do=setsail]','aria-disabled'))
    pg.screenshot(path='/tmp/dv/holed.png')
    bx=pg.evaluate("RSD.S.skills.construction"); pg.click('[data-repair=galleon]'); pg.wait_for_timeout(150)
    print('  repaired', pg.evaluate("JSON.stringify([RSD.S.sea.dmg, RSD.S.bank.plank_9, RSD.S.skills.construction-%s])"%bx), 'set sail disabled:', pg.get_attribute('[data-do=setsail]','aria-disabled')); pg.close()
    # 2. auto on, planks in bank: crew repairs and sails again
    pg=page(base(act=limp, bank={'coins':1000,'rations':50,'plank_9':25}, sea={'auto':1})); pg.wait_for_timeout(3000)
    print('2 auto repair', pg.evaluate("JSON.stringify([RSD.S.sea.dmg, RSD.S.bank.plank_9, RSD.S.act&&RSD.S.act.ph, RSD.S.act&&RSD.S.act.hull])")); pg.close()
    # 3. auto on, no planks: stays in port with a warning
    pg=page(base(act=limp, bank={'coins':1000,'rations':50}, sea={'auto':1})); pg.wait_for_timeout(3000)
    print('3 no planks', pg.evaluate("JSON.stringify([RSD.S.sea.dmg, !!RSD.S.act])"), [l for l in pg.inner_text('#log').split('\n') if 'holed' in l][-1:])
    pg.click('[data-do=setsail]', force=True); pg.wait_for_timeout(200); print('  still in port', pg.evaluate("!!RSD.S.act")); pg.close()
    # 4. rations: plainest first, leftovers carried
    atsea={'s':'sailing','a':'voyage9','p':59.9,'ph':'sea','ship':'galleon','hull':220,'hold':{},'hauls':0,'legs':0,'order':'haul'}
    pg=page(base(act=atsea, bank={'coins':1000,'rations':3,'rations_2':2,'rations_4':5})); pg.wait_for_timeout(2500)
    print('4 rations after one day (need 4)', pg.evaluate("JSON.stringify([RSD.S.bank.rations||0, RSD.S.bank.rations_2||0, RSD.S.bank.rations_4||0, RSD.S.sea.crumbs, RSD.S.act&&RSD.S.act.legs])"))
    print('  sea line:', [l for l in pg.inner_text('#sea').split('\n') if 'Rations worth' in l][:1]); pg.close()
    # 5. kits: hull below half gets mended
    atsea2=dict(atsea, hull=30)
    pg=page(base(act=atsea2, bank={'coins':1000,'rations':500,'ship_kit_3':3,'ship_kit_0':5})); 
    for _ in range(40):
        pg.wait_for_timeout(1500)
        r=json.loads(pg.evaluate("JSON.stringify([RSD.S.bank.ship_kit_3||0, RSD.S.bank.ship_kit_0||0, RSD.S.act&&RSD.S.act.hull, RSD.S.act&&RSD.S.act.ph])"))
        if r[0]<3 or r[1]<5 or r[3]!='sea': break
        pg.evaluate("RSD.S.act.p=200")
    print('5 kits', r, [l for l in pg.inner_text('#log').split('\n') if 'mends' in l][-2:]); pg.close()
    # 6. recipes present
    pg=page(base(view='cooking')); pg.click('[data-grp="Provisions"]'); pg.wait_for_timeout(200)
    print('6 provisions', [x.split('\n')[0] for x in pg.eval_on_selector_all('#acts .act','els=>els.map(e=>e.innerText)')]); pg.screenshot(path='/tmp/dv/provisions.png'); pg.close()
    pg=page(base(view='construction')); pg.click('[data-grp="Shipwright"]'); pg.wait_for_timeout(200)
    print('  shipwright', [x.replace('\n',' ')[:60] for x in pg.eval_on_selector_all('#acts .act','els=>els.map(e=>e.innerText)')]); pg.screenshot(path='/tmp/dv/shipwright.png'); pg.close()
print('errors',errs)
