import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
errs=[]
def seed(weapon,**kw):
    sk={k:XPT[59] for k in ['attack','strength','defence','vitality','ranged','magic','prayer','summoning']}
    st={'skills':sk,'equip':{'weapon':{'id':weapon,'q':1}},'bank':{'coins':123456,'brookfin':500,'pine_logs':5,'fam_snail':2,'wind_rune':500},'cb':{'hp':60,'spell':'wind'},'view':'combat','tab':'bank','t':now,'guide':{'i':0,'on':0}}
    st.update(kw); return st
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    def page(st,vp={'width':1300,'height':900},mob=False):
        ctx=b.new_context(viewport=vp,is_mobile=mob,has_touch=mob); pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(800); pg.evaluate("document.querySelector('.modal')?.remove()"); return pg
    for w in ('steel_sword','bow_3','wand_3'):
        pg=page(seed(w)); print(w, pg.evaluate("RSD.offence().st"), pg.eval_on_selector_all('.cpl .cp','els=>els.map(e=>e.textContent)')); pg.close()
    # a ranged prayer left on while holding a sword stays visible so it can be switched off
    st=seed('steel_sword'); st['pray']={'on':['eagle_eye'],'bar':[],'quick':[],'fl':{},'pp':50,'god':None,'adm':{},'d':{}}
    pg=page(st); print('sword + eagle eye on:', pg.eval_on_selector_all('.cpl .cp','els=>els.map(e=>e.textContent+(e.getAttribute("aria-pressed")==="true"?"*":""))'))
    # gold
    print('header gold', repr(pg.inner_text('#gold')), pg.get_attribute('#gold','title'), '| bank head', pg.inner_text('#bslots').replace('\n',' '), '| coin tile in bank', pg.eval_on_selector_all('#bgrid [data-bank=coins]','e=>e.length'), 'tiles', pg.eval_on_selector_all('#bgrid [data-bank]','e=>e.length'), 'slots used', pg.evaluate("RSD.usedSlots()"))
    pg.fill('#bq','gold'); pg.wait_for_timeout(200); print('search gold ->', pg.eval_on_selector_all('#bgrid [data-bank]','e=>e.map(x=>x.dataset.bank)')); pg.fill('#bq','')
    pg.screenshot(path='/tmp/dv/gold.png'); pg.close()
    pg=page(seed('steel_sword'),{'width':390,'height':844},True); print('mobile header', pg.inner_text('.top').replace('\n',' | ')[:120], 'gold box', pg.eval_on_selector('#gold','e=>{const r=e.getBoundingClientRect();return [Math.round(r.left),Math.round(r.right),innerWidth]}')); pg.screenshot(path='/tmp/dv/gold_m.png'); pg.close()
    # snail thorns: 20 minutes against goblins with and without the snail
    for fam in (None,'fam_snail'):
        st=seed('steel_sword',act={'s':'combat','a':'goblin','pt':1,'r':0}); st['t']=now-1200000
        if fam: st['fams']=[{'id':fam,'left':9000,'full':9000}]
        pg=page(st); print('goblin kills in 20m', 'with snail' if fam else 'no familiar', pg.evaluate("RSD.S.kills.goblin||0")); 
        if fam: print('  snail text:', pg.evaluate("RSD.ITEMS.fam_snail.fam.desc"), '| bank slots bonus gone:', pg.evaluate("RSD.bankSlots()"))
        pg.close()
print('errors',errs)
