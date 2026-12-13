import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
errs=[]
def seed(L=50,hours=0,**kw):
    st={'skills':{'woodcutting':XPT[L-1],'agility':XPT[0]},'bank':{'coins':1000},'belt':{'woodcutting':'steel_axe'},'view':'woodcutting','tab':'skills','t':now-int(hours*3600000),'guide':{'i':0,'on':0}}
    for k,v in kw.items():
        if isinstance(v,dict) and isinstance(st.get(k),dict): st[k]={**st[k],**v}
        else: st[k]=v
    return st
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    def page(st,vp={'width':1300,'height':900},mob=False):
        ctx=b.new_context(viewport=vp,is_mobile=mob,has_touch=mob); pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(900); m=pg.query_selector('.modal'); t=m.inner_text().replace('\n',' | ') if m else ''; pg.evaluate("document.querySelector('.modal')?.remove()"); return pg,t
    Q="(()=>{const S=RSD.S;const h=id=>{let n=S.bank[id]||0;for(const b in S.box)n+=S.box[b][id]||0;return n};return JSON.stringify({logs:h('elm_logs'),resin:h('resin'),sticks:h('sticks'),kind:h('kindling'),leaves:h('leaves'),honey:h('honeycomb'),heart:h('elm_heartwood'),nest:h('bird_nest'),xp:Math.round(S.skills.woodcutting-%d),grove:S.wc.grove,anc:S.st.ancient||0})})()"%XPT[49]
    for tech in ('fell','tap','coppice'):
        pg,t=page(seed(hours=2,wc={'tech':{'elm_logs':tech},'grove':{'id':'','n':0},'anc':None,'sel':''},act={'s':'woodcutting','a':'elm_logs','p':0}))
        print(f'{tech:<8} 2h L50 steel axe', pg.evaluate(Q)); pg.close()
    # worker coppicing
    pg,t=page(seed(hours=2,built={'bunkhouse':1},wc={'tech':{'elm_logs':'coppice'}},bank={'coins':1000,'iron_axe':1},wk={'woodcutting':{'a':'elm_logs','en':{'elm_logs':1},'on':1,'sp':3,'ha':0,'re':3,'tool':'steel_axe','since':now-7200000,'dep':'bank'}}))
    print('worker coppice 2h', pg.evaluate(Q)); pg.close()
    # UI
    pg,t=page(seed(wc={'tech':{},'grove':{'id':'elm_logs','n':300},'anc':{'id':'elm_logs','t':20},'sel':'elm_logs'}))
    print('panel', pg.inner_text('.wcp').replace('\n',' | ')[:500])
    pg.click('[data-wctech=tap]'); pg.wait_for_timeout(100); print('tech', pg.evaluate("JSON.stringify(RSD.S.wc.tech)"))
    print('card', pg.inner_text('[data-act=elm_logs]').replace('\n',' | ')[:200])
    pg.screenshot(path='/tmp/dv/wc.png')
    pg.click('[data-do=ancient]'); pg.wait_for_timeout(150); print('ancient', pg.evaluate("JSON.stringify([RSD.S.wc.anc, RSD.S.bank.resin, RSD.S.bank.elm_heartwood, RSD.S.st.ancient])"), pg.inner_text('#log').split('\n')[-1])
    pg.click('[data-do=wcsel]'); pg.wait_for_timeout(150); print('sel menu', pg.eval_on_selector_all('.menu button','e=>e.map(x=>x.textContent)')[:4]); pg.click('.menu [data-mi="0"]'); pg.wait_for_timeout(100); print('sel', pg.evaluate("RSD.S.wc.sel"))
    pg.reload(); pg.wait_for_timeout(500); print('reload', pg.evaluate("JSON.stringify(RSD.S.wc)")); pg.close()
    pg,t=page(seed(view='fletching',bank={'sticks':10})); print('fletch', pg.inner_text('[data-act=stick_shafts]').replace('\n',' | ')[:120]); pg.close()
    pg,t=page(seed(),{'width':390,'height':844},True); print('mobile overflow', pg.evaluate("[...document.querySelectorAll('.wcp *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).length")); pg.evaluate("document.querySelector('.wcp').scrollIntoView()"); pg.screenshot(path='/tmp/dv/wc_m.png'); pg.close()
print('errors',errs)
