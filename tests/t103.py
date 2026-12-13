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
    for sk,a,ids in (('mining','iron_ore',['iron_ore','sand','stone_block','iron_spirit']),('mining','stone',['stone_block']),('fishing','rockclaw',['raw_rockclaw','seaweed','coral']),('fishing','baitfish',['cut_bait']),('fishing','coral_dive',['coral','pearl','sea_chest'])):
        pg,t=page(seed(hours=2,act={'s':sk,'a':a,'p':0}))
        print(a, pg.evaluate("(()=>{"+H+"return JSON.stringify(["+",".join("h('%s')"%i for i in ids)+",Math.round(S.skills."+sk+"-%d), S.mn, S.fs])})()"%XPT[59])); pg.close()
    pg,t=page(seed(hours=.5,bank={'coins':1000,'cut_bait':500},act={'s':'fishing','a':'reedperch','p':0}))
    print('bait spot with 500 cut bait ->', pg.evaluate("JSON.stringify([RSD.S.bank.cut_bait, RSD.S.bank.raw_reedperch])")); pg.close()
    pg,t=page(seed(mn={'tech':{'iron_ore':'quarry'},'grove':{'id':'iron_ore','n':250},'anc':{'id':'iron_ore','t':20},'sel':'iron_ore'}))
    print('old save panel?', pg.query_selector('.wcp') is not None, [e.inner_text().replace('\n',' | ')[:70] for e in pg.query_selector_all('[data-act]')][:5]); pg.screenshot(path='/tmp/dv/mn.png'); pg.close()
    pg,t=page(seed(view='fishing')); print('fish panel?', pg.query_selector('.wcp') is not None); pg.click('text=Reef (trap)'); pg.wait_for_timeout(200); print([e.inner_text().replace('\n',' | ')[:80] for e in pg.query_selector_all('[data-act]')]); pg.close()
    pg,t=page(seed(view='woodcutting',skills={'woodcutting':XPT[49]})); print('wc panel?', pg.query_selector('.wcp') is not None); pg.close()
print('errors',errs)
