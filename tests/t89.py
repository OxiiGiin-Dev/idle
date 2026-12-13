import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
errs=[]
def base(extra):
    st={'t':now-3600000,'tab':'skills','view':'mining','guide':{'i':0,'on':0},'built':{'bunkhouse':1,'bunkhouse_0_0':1,'bunkhouse_0_1':1},'skills':{'mining':XPT[49],'hunter':XPT[49],'smithing':XPT[49]},'bank':{'coins':30000},
        'wk':{'mining':{'a':'copper_ore','en':{'copper_ore':1},'on':1,'sp':2,'ha':3,'re':2,'tool':'bronze_pick','since':now-3600000}}}
    for k,v in extra.items():
        if isinstance(v,dict) and isinstance(st.get(k),dict): st[k]={**st[k],**v}
        else: st[k]=v
    return st
Q="(()=>{const S=RSD.S,w=S.wk.mining;return JSON.stringify({box:(S.box.mining||{}).copper_ore||0,bank:S.bank.copper_ore||0,on:w.on,dep:w.dep,made:w.made,cap:RSD.stackCap('copper_ore')})})()"
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    def page(st,vp={'width':1280,'height':900},mob=False):
        ctx=b.new_context(viewport=vp,is_mobile=mob,has_touch=mob); pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(700); pg.evaluate("document.querySelector('.modal')?.remove()"); return pg
    pg=page(base({})); cap=json.loads(pg.evaluate(Q))['cap']; print('1 no box -> bank', pg.evaluate(Q)); pg.close()
    pg=page(base({'up':{'box_mining':1},'box':{'mining':{'copper_ore':990}}})); print('2 box, nearly full -> fills box then pauses', pg.evaluate(Q)); pg.close()
    pg=page(base({'up':{'box_mining':1},'box':{'mining':{'copper_ore':100}}})); print('3 box with room -> box only', pg.evaluate(Q)); pg.close()
    st=base({'up':{'box_mining':1},'box':{'mining':{'copper_ore':100}},'bank':{'copper_ore':cap-7}}); st['wk']['mining']['dep']='bank'
    pg=page(st); print('4 bank mode near stack limit -> bank to cap then pauses, box untouched', pg.evaluate(Q)); pg.close()
    st=base({'up':{'box_mining':1},'box':{'mining':{'copper_ore':990}},'boxSell':{'mining':1}})
    pg=page(st); r=json.loads(pg.evaluate(Q)); print('5 box full + sell overflow -> keeps going', r, 'coins', pg.evaluate("RSD.S.bank.coins")); pg.close()
    # UI
    st=base({'up':{'box_mining':1},'box':{'mining':{'copper_ore':100}}}); st['t']=now
    pg=page(st); pg.click('[data-grp="Worker"]'); pg.wait_for_timeout(200)
    print('ui', pg.inner_text('.wdep').replace('\n',' | '))
    pg.click('[data-wk=dep][data-wa=bank]'); pg.wait_for_timeout(150); print('ui bank', pg.evaluate("RSD.S.wk.mining.dep"), pg.inner_text('.wdep .dim')[-80:])
    pg.query_selector('.wdep').scroll_into_view_if_needed(); pg.screenshot(path='/tmp/dv/wdep.png')
    pg.click('[data-wk=dep][data-wa=box]'); pg.wait_for_timeout(150); print('ui box', repr(pg.evaluate("RSD.S.wk.mining.dep"))); pg.reload(); pg.wait_for_timeout(500); pg.close()
    st=base({}); st['t']=now; pg=page(st,{'width':390,'height':844},True); pg.evaluate("document.querySelector('[data-grp=\"Worker\"]').click()"); pg.wait_for_timeout(200)
    print('ui nobox', pg.inner_text('.wdep').replace('\n',' | ')); pg.evaluate("document.querySelector('[data-wk=dep][data-wa=box]').click()"); pg.wait_for_timeout(150); print('still', repr(pg.evaluate("RSD.S.wk.mining.dep")))
    pg.evaluate("document.querySelector('.wdep').scrollIntoView({block:'center'})"); pg.screenshot(path='/tmp/dv/wdep_m.png'); pg.close()
    # trap worker: bank mode and full box
    tw={'hunter':{'a':'','en':{},'on':1,'sp':2,'ha':0,'re':3,'tool':'pine_trap','since':now-3600000}}
    def trapst(dep,boxq):
        st=base({'up':{'box_hunter':1},'box':{'hunter':{'rabbit_fur':boxq}},'view':'hunter'}); st['wk']=dict(tw); st['wk']['hunter']=dict(tw['hunter'],dep=dep)
        st['trap']={'style':'cage','bait':'none','t':{}}; return st
    pg=page(trapst('',0)); acts=pg.evaluate("SKILLS.hunter.actions.filter(a=>a.lv<=50).map(a=>[a.id,a.lv,Object.keys(a.out)])"); print(acts[:4]); pg.close()
    aid,out=acts[0][0],acts[0][2][0]
    for dep,boxq in (('',0),('bank',0),('',995)):
        st=trapst(dep,boxq); st['wk']['hunter'].update({'a':aid,'en':{aid:1}}); st['box']['hunter']={out:boxq}
        st['trap']['t']={'0':{'b':aid,'st':'set','at':now-3600000,'r':now-3500000,'n':3,'style':'cage','bait':'none'}}
        pg=page(st); print('trap', repr(dep), boxq, pg.evaluate("(()=>{const S=RSD.S;return JSON.stringify({box:(S.box.hunter||{})['%s']||0,bank:S.bank['%s']||0,on:S.wk.hunter.on,trap:S.trap.t[0]&&S.trap.t[0].st})})()"%(out,out))); pg.close()
print('errors',errs)
