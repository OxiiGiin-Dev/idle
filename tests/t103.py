import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
errs=[]
def seed(L=60,hours=0,**kw):
    st={'skills':{'mining':XPT[L-1],'fishing':XPT[L-1],'construction':XPT[L-1],'agility':XPT[0]},'bank':{'coins':1000,'crab_cage':1,'fishing_net':1,'lure_kit':1},'belt':{'mining':'steel_pick','fishing':'ironbark_rod'},'view':'mining','tab':'skills','t':now-int(hours*3600000),'guide':{'i':0,'on':0}}
    for k,v in kw.items():
        if isinstance(v,dict) and isinstance(st.get(k),dict): st[k]={**st[k],**v}
        else: st[k]=v
    return st
E={'tech':{},'grove':{'id':'','n':0},'anc':None,'sel':''}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    def page(st,vp={'width':1300,'height':900},mob=False):
        ctx=b.new_context(viewport=vp,is_mobile=mob,has_touch=mob); pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(900); m=pg.query_selector('.modal'); t=m.inner_text().replace('\n',' | ') if m else ''; pg.evaluate("document.querySelector('.modal')?.remove()"); return pg,t
    H="const S=RSD.S;const h=id=>{let n=S.bank[id]||0;for(const b in S.box)n+=S.box[b][id]||0;return n};"
    QM="(()=>{"+H+"return JSON.stringify({ore:h('iron_ore'),stone:h('stone_block'),sand:h('sand'),clay:h('clay'),coal:h('coal'),gems:['garnet','peridot','amethyst','starstone'].map(g=>h('rough_'+g)),spirit:h('iron_spirit'),xp:Math.round(S.skills.mining-%d),grove:S.mn.grove.n,big:S.st.big_mining||0})})()"%XPT[59]
    QF="(()=>{"+H+"return JSON.stringify({fish:h('raw_rockclaw'),bait:h('cut_bait'),coral:h('coral'),pearl:h('pearl'),chest:h('sea_chest'),weed:h('seaweed'),drift:h('pine_logs'),roe:h('rockclaw_roe'),xp:Math.round(S.skills.fishing-%d),grove:S.fs.grove.n,big:S.st.big_fishing||0})})()"%XPT[59]
    for tech in ('mine','prospect','quarry'):
        pg,t=page(seed(hours=2,mn={**E,'tech':{'iron_ore':tech}},act={'s':'mining','a':'iron_ore','p':0}))
        print(f'{tech:<9} 2h L60 iron rock', pg.evaluate(QM)); pg.close()
    for tech in ('catch','bait','dive'):
        pg,t=page(seed(hours=2,fs={**E,'tech':{'rockclaw':tech}},act={'s':'fishing','a':'rockclaw','p':0}))
        print(f'{tech:<9} 2h L60 rockclaw', pg.evaluate(QF)); pg.close()
    # dive not allowed on a bait spot: falls back to catch
    pg,t=page(seed(hours=.5,fs={**E,'tech':{'reedperch':'dive'}},act={'s':'fishing','a':'reedperch','p':0}))
    print('dive on riverbank ->', pg.evaluate("JSON.stringify([RSD.S.fs.tech, RSD.S.bank.raw_reedperch||0, RSD.S.bank.coral||0])")); pg.close()
    # cut bait used at a bait spot
    pg,t=page(seed(hours=.5,bank={'coins':1000,'cut_bait':500},act={'s':'fishing','a':'reedperch','p':0}))
    print('bait spot with 500 cut bait ->', pg.evaluate("JSON.stringify([RSD.S.bank.cut_bait, RSD.S.bank.raw_reedperch])")); pg.close()
    # workers
    pg,t=page(seed(hours=2,built={'bunkhouse':1},mn={**E,'tech':{'iron_ore':'quarry'}},wk={'mining':{'a':'iron_ore','en':{'iron_ore':1},'on':1,'sp':3,'ha':0,'re':3,'tool':'steel_pick','since':now-7200000,'dep':'bank'}}))
    print('worker quarry 2h', pg.evaluate(QM)); pg.close()
    # UI mining
    pg,t=page(seed(mn={'tech':{},'grove':{'id':'iron_ore','n':250},'anc':{'id':'iron_ore','t':20},'sel':'iron_ore'}))
    print('mpanel', pg.inner_text('.wcp').replace('\n',' | ')[:600])
    pg.click('[data-dtech=prospect]'); pg.wait_for_timeout(100); print('tech', pg.evaluate("JSON.stringify(RSD.S.mn.tech)"))
    print('card', pg.inner_text('[data-act=iron_ore]').replace('\n',' | ')[:200])
    pg.screenshot(path='/tmp/dv/mn.png')
    pg.click('[data-do=dbig]'); pg.wait_for_timeout(150); print('motherlode', pg.evaluate("JSON.stringify([RSD.S.mn.anc, RSD.S.bank.iron_ore, RSD.S.bank.iron_spirit, RSD.S.st.big_mining, RSD.S.ach.motherlode1?1:0])"), pg.inner_text('#log').split('\n')[-2:])
    pg.click('[data-do=dsel]'); pg.wait_for_timeout(150); print('sel menu', pg.eval_on_selector_all('.menu button','e=>e.map(x=>x.textContent)')[:5]); pg.click('.menu [data-mi="0"]'); pg.wait_for_timeout(100); print('sel', pg.evaluate("RSD.S.mn.sel"))
    pg.reload(); pg.wait_for_timeout(500); print('reload', pg.evaluate("JSON.stringify(RSD.S.mn)")); pg.close()
    # UI fishing
    pg,t=page(seed(view='fishing',fs={'tech':{},'grove':{'id':'rockclaw','n':100},'anc':{'id':'rockclaw','t':20},'sel':'rockclaw'}))
    print('fpanel', pg.inner_text('.wcp').replace('\n',' | ')[:600])
    pg.click('[data-dtech=dive]'); pg.wait_for_timeout(100); print('tech', pg.evaluate("JSON.stringify(RSD.S.fs.tech)"))
    pg.screenshot(path='/tmp/dv/fs.png')
    pg.click('[data-do=dbig]'); pg.wait_for_timeout(150); print('frenzy', pg.evaluate("JSON.stringify([RSD.S.fs.anc, RSD.S.bank.coral, RSD.S.bank.rockclaw_roe, RSD.S.st.big_fishing])"), pg.inner_text('#log').split('\n')[-1])
    pg.click('[data-do=dsel]'); pg.wait_for_timeout(150); pg.click('.menu [data-mi="1"]'); pg.wait_for_timeout(100); print('sel', pg.evaluate("RSD.S.fs.sel"), pg.inner_text('.wcp .wcrow').replace('\n',' | '))
    pg.close()
    pg,t=page(seed(view='construction',bank={'stone_block':50})); pg.fill('input[type=search]','stone'); pg.wait_for_timeout(300); print('build', [e.inner_text().replace('\n',' | ')[:90] for e in pg.query_selector_all('[data-act]')]); pg.close()
    for v in ('mining','fishing'):
        pg,t=page(seed(view=v),{'width':390,'height':844},True); print(v,'mobile overflow', pg.evaluate("[...document.querySelectorAll('.wcp *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).length")); pg.evaluate("document.querySelector('.wcp').scrollIntoView()"); pg.screenshot(path='/tmp/dv/%s_m.png'%v); pg.close()
print('errors',errs)
