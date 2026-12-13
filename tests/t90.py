import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
errs=[]
def crew(k,ship=None,pay=None):
    c={'name':f'The Test {k}','fight':12,'sail':12,'scout':12,'traits':[],'lv':1,'v':0,'pay':pay or {'type':'share','amt':.15}}
    if ship: c['ship']=ship
    return c
def base(hours=0,**kw):
    L=99; sk={k:XPT[L-1] for k in ['sailing','attack','strength','defence','vitality']}
    st={'skills':sk,'bank':{'rations':50000,'coins':5000000,'embersteel_bar':500,'plank_9':500,'linen':2000,'iron_bar':500,'plank_3':500,'plank_5':200,'gold_bar':200},'built':{'galleon':1,'sloop':1,'brig':1},'view':'sailing','tab':'skills','t':now-int(hours*3600000),'guide':{'i':0,'on':0},
        'sea':{'crews':[crew(0),crew(1),crew(2,'sloop'),crew(3,'brig')],'offers':[],'offAt':now+9e9,'isl':[{'name':'Testcay','k':5,'t':5,'at':now-int(hours*3600000),'acc':{}}],'found':[],'dest':'voyage4','auto':1,'order':'haul','ship':'galleon',
               'runs':{'sloop':{'dest':'voyage4','on':1,'at':now-int(hours*3600000),'trips':0},'brig':{'dest':'voyage8','on':1,'at':now-int(hours*3600000),'trips':0}}}}
    st.update(kw); return st
Q="(()=>{const S=RSD.S;return JSON.stringify({coins:S.bank.coins,rations:S.bank.rations,chests:S.bank.sea_chest||0,runs:S.sea.runs,crewv:S.sea.crews.map(c=>[c.ship||'',c.v]),sxp:S.skills.sailing})})()"
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    def page(st,vp={'width':1280,'height':900},mob=False):
        ctx=b.new_context(viewport=vp,is_mobile=mob,has_touch=mob); pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(700); m=pg.query_selector('.modal'); txt=m.inner_text()[:500].replace('\n',' | ') if m else ''; pg.evaluate("document.querySelector('.modal')?.remove()"); return pg,txt
    # 1. fleet over 6h away (no island to keep gold clean)
    st=base(6); st['sea']['isl']=[]
    pg,txt=page(st); r=json.loads(pg.evaluate(Q)); print('fleet 6h: gold/h',round((r['coins']-5000000)/6),'rations/h',round((50000-r['rations'])/6),'chests',r['chests'],'runs',{k:[v['on'],v['trips']] for k,v in r['runs'].items()},'crew v',r['crewv'],'sxp gain',r['sxp']-XPT[98]); print('  report:',txt[:300]); pg.close()
    # 2. fleet runs out of rations
    st=base(6); st['bank']['rations']=40
    pg,txt=page(st); r=json.loads(pg.evaluate(Q)); print('low rations:',{k:[v['on'],v['trips']] for k,v in r['runs'].items()},'rations',r['rations']); print('  report:',txt[-260:]); pg.close()
    # 3. UI: fittings, outposts, orders, fleet controls
    st=base(0); st['sea']['runs']={}
    pg,txt=page(st)
    print('tabs', pg.eval_on_selector_all('#sea .gtabs button','els=>els.map(e=>e.textContent)'))
    pg.click('[data-seaorder=raid]'); pg.wait_for_timeout(100); print('order', pg.evaluate("RSD.S.sea.order"))
    pg.screenshot(path='/tmp/dv/sea_port.png')
    pg.click('#sea [data-grp="Fittings"]'); pg.wait_for_timeout(150)
    before=pg.evaluate("JSON.stringify([RSD.S.bank.coins,RSD.S.bank.embersteel_bar,RSD.S.bank.plank_9,RSD.S.bank.linen])")
    for k in ('plate','sails','hold','ballista'): pg.click(f'[data-fit={k}][data-fs=galleon]'); pg.wait_for_timeout(80)
    pg.click('[data-fit=plate][data-fs=galleon]'); pg.wait_for_timeout(80)
    print('fit', pg.evaluate("JSON.stringify(RSD.S.sea.fit)"), before, '->', pg.evaluate("JSON.stringify([RSD.S.bank.coins,RSD.S.bank.embersteel_bar,RSD.S.bank.plank_9,RSD.S.bank.linen])"))
    pg.screenshot(path='/tmp/dv/sea_fit.png')
    pg.click('#sea [data-grp="Islands"]'); pg.wait_for_timeout(150); print('isl', pg.inner_text('.isle')[:200].replace('\n',' | '))
    pg.click('[data-outpost="0"]'); pg.wait_for_timeout(100); print('outpost', pg.evaluate("JSON.stringify(RSD.S.sea.isl.map(i=>i.lv))"), pg.inner_text('.isle')[:160].replace('\n',' | '))
    pg.click('#sea [data-grp="Fleet"]'); pg.wait_for_timeout(150)
    pg.click('[data-fleet=dest][data-fs=sloop]'); pg.wait_for_timeout(150); print('dest menu', pg.eval_on_selector_all('.menu button','els=>els.map(e=>e.textContent)')[:8]); pg.click('.menu button:nth-of-type(3)'); pg.wait_for_timeout(100)
    pg.click('[data-fleet=cap][data-fs=sloop]'); pg.wait_for_timeout(150); print('cap menu', pg.eval_on_selector_all('.menu button','els=>els.map(e=>e.textContent)')); pg.click('.menu [data-mi=c]')
    pg.click('[data-fleet=go][data-fs=sloop]'); pg.wait_for_timeout(150); print('sent', pg.evaluate("JSON.stringify(RSD.S.sea.runs.sloop)"), 'rations', pg.evaluate("RSD.S.bank.rations"))
    pg.screenshot(path='/tmp/dv/sea_fleet.png')
    pg.click('#sea [data-grp="Your crews"]'); pg.wait_for_timeout(150); print('crews', [x[:60] for x in pg.eval_on_selector_all('.crews .crew','els=>els.map(e=>e.innerText.replace(/\\n/g," | ").slice(-110))')])
    pg.reload(); pg.wait_for_timeout(600); print('after reload', pg.evaluate("JSON.stringify([RSD.S.sea.order,RSD.S.sea.fit,RSD.S.sea.runs.sloop.on,RSD.S.sea.isl[0].lv,RSD.S.sea.crews.map(c=>c.ship||'')])"))
    pg.click('#acts [data-grp="Voyages"]'); pg.wait_for_timeout(200); card=pg.query_selector('[data-act=voyage9]'); card.scroll_into_view_if_needed(); print('legend card', card.inner_text()[-230:].replace('\n',' | ')); pg.screenshot(path='/tmp/dv/sea_cards.png'); pg.close()
    # 4. mobile
    st=base(0); pg,txt=page(st,{'width':390,'height':844},True)
    pg.evaluate("document.querySelector('#sea [data-grp=\"Fleet\"]').click()"); pg.wait_for_timeout(200); pg.evaluate("document.querySelector('#sea .gtabs').scrollIntoView()"); pg.screenshot(path='/tmp/dv/sea_fleet_m.png')
    pg.evaluate("document.querySelector('#sea [data-grp=\"Fittings\"]').click()"); pg.wait_for_timeout(200); pg.evaluate("document.querySelector('#sea .gtabs').scrollIntoView()"); pg.screenshot(path='/tmp/dv/sea_fit_m.png'); pg.close()
print('errors',errs)
