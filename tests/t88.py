import json,time,sys
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
def seed(L,i,extra,hours=0,weap='mace',me='embersteel'):
    eq={s:{'id':f'{me}_{n}','q':1} for s,n in [('head','full_helm'),('body','platebody'),('legs','platelegs'),('weapon',weap),('shield','kiteshield')]}
    sk={k:XPT[L-1] for k in ['attack','strength','defence','vitality','dungeoneering','agility','mining','thieving','prayer']}
    st={'skills':sk,'equip':eq,'bank':{'flatgill':5000,'embersteel_lockpick':50,'coins':1000},'cb':{'hp':L},'view':'dungeoneering','tab':'skills','t':now-hours*3600000,'guide':{'i':0,'on':0},
        'bonfire':{'t':i,'left':36000,'full':36000},'dbox':{'auto':'loot','streak':0,'items':{}},'delve':{str(i):12},'act':{'s':'dungeoneering','a':f'delve{i}'}}
    st.update(extra); return st,sk
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    def page(st,vp={'width':1280,'height':900},mobile=False):
        ctx=b.new_context(viewport=vp,is_mobile=mobile,has_touch=mobile); pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(700); pg.evaluate("document.querySelector('.modal')?.remove()"); return pg
    # 1. offline sims: normal vs deep on ruin 8, 4h each
    for deep in (0,1):
        st,sk=seed(80,8,{'dv':{'pace':'steady','deep':{'8':1} if deep else {}}},hours=6)
        pg=page(st)
        r=pg.evaluate("(()=>{const S=RSD.S;const bv=Object.entries(S.bank).reduce((t,[id,q])=>t+(id==='coins'?q:(RSD.ITEMS[id].value||0)*q),0);return {clears:(S.delve[8]||0)-12,dxp:Math.round(S.skills.dungeoneering-%d),agi:Math.round(S.skills.agility-%d),thv:Math.round(S.skills.thieving-%d),min:Math.round(S.skills.mining-%d),pray:Math.round(S.skills.prayer-%d),bank:bv,food:5000-(S.bank.flatgill||0),picks:S.bank.embersteel_lockpick,uniq:S.bank.prism_heart||0,alive:!!S.act,dv:S.dv}})()"%((sk['dungeoneering'],)*5))
        print('deep' if deep else 'normal','6h',r); pg.close()
    # 2. pace comparison 2h
    for pace in ('careful','steady','reckless'):
        st,sk=seed(80,8,{'dv':{'pace':pace,'deep':{}}},hours=6); pg=page(st)
        print(pace, pg.evaluate("(()=>{const S=RSD.S;return [(S.delve[8]||0)-12, 5000-(S.bank.flatgill||0), S.bank.embersteel_lockpick]})()")); pg.close()
    # 3. live: mid-run save with every room kind, UI
    st,sk=seed(80,8,{'dv':{'pace':'reckless','deep':{'8':1}}})
    st['act'].update({'run':{'rooms':['trap','vault','cavein','shrine','search','fight','camp','bogus'],'r':0,'deep':1,'bless':{'k':'might','v':.1}}})
    pg=page(st)
    print('run kept', pg.evaluate("JSON.stringify(RSD.S.act.run)"))
    print('buff dmg', pg.evaluate("RSD.buff('dmg')"), 'boss', pg.evaluate("(()=>{const b=RSD.bossAt(8,1),n=RSD.bossAt(8);return [n.hp,b.hp,n.max,b.max,b.trait.name,b.unique]})()"))
    print('panel', pg.inner_text('.dvset')[:400].replace('\n',' | '))
    pg.click('[data-dvpace=careful]'); pg.wait_for_timeout(100); print('pace', pg.evaluate("RSD.S.dv.pace"))
    pg.click('[data-dvdeep="8"]'); pg.wait_for_timeout(100); print('deep off', pg.evaluate("JSON.stringify(RSD.S.dv.deep)")); pg.click('[data-dvdeep="8"]'); pg.click('[data-dvpace=reckless]')
    pg.screenshot(path='/tmp/dv/panel.png')
    card=pg.query_selector('[data-act=delve8]'); card.scroll_into_view_if_needed(); pg.wait_for_timeout(200); pg.screenshot(path='/tmp/dv/card.png')
    print('card', card.inner_text()[:700].replace('\n',' | '))
    pg.wait_for_timeout(45000)
    print('after 45s', pg.evaluate("(()=>{const S=RSD.S,a=S.act;return JSON.stringify({r:a&&a.run&&a.run.r,ph:a&&a.ph,bless:a&&a.run&&a.run.bless,hp:S.cb.hp})})()"))
    log=pg.inner_text('#log') if pg.query_selector('#log') else ''
    print('log', [l for l in log.split('\n') if 'Room' in l or 'room' in l or 'shrine' in l][:12])
    pg.evaluate("window.scrollTo(0,0)"); pg.screenshot(path='/tmp/dv/run.png'); pg.reload(); pg.wait_for_timeout(600); print('reload ok', pg.evaluate("!!RSD.S.act && RSD.S.dv.pace")); pg.close()
    # 4. boss fight chips: jump straight to the boss (ward) on mobile
    st,sk=seed(60,8,{'dv':{'pace':'steady','deep':{}}}); st['act'].update({'run':{'rooms':['search'],'r':1,'deep':0}})
    pg=page(st,{'width':390,'height':844},True); pg.wait_for_timeout(9000)
    print('boss', pg.evaluate("(()=>{const a=RSD.S.act;return JSON.stringify({ph:a.ph,foe:a.foes&&a.foes[0]})})()"))
    pg.screenshot(path='/tmp/dv/mobile.png', full_page=False); pg.close()
print('errors',errs)
