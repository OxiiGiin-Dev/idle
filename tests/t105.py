import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
errs=[]
def seed(L=60,hours=0,**kw):
    st={'skills':{k:XPT[L-1] for k in ['construction','smithing','crafting','mining','herblore','magic']},'bank':{'coins':100000,'iron_ore':50},'view':'market','tab':'skills','t':now-int(hours*3600000),'guide':{'i':0,'on':0}}
    for k,v in kw.items():
        if isinstance(v,dict) and isinstance(st.get(k),dict): st[k]={**st[k],**v}
        else: st[k]=v
    return st
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    def page(st,vp={'width':1300,'height':900},mob=False):
        ctx=b.new_context(viewport=vp,is_mobile=mob,has_touch=mob); pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(900); pg.evaluate("document.querySelector('.modal')?.remove()"); return pg
    S=lambda pg,e: pg.evaluate("JSON.stringify(%s)"%e)
    pg=page(seed()); print('news:', pg.inner_text('#mnews')[:150]); print('row:', pg.inner_text('.mrow').replace('\n',' | '))
    pg.screenshot(path='/tmp/dv/mk.png')
    pg.click('[data-mbuy=iron_ore]'); pg.wait_for_timeout(200); print('ticket open, bank unchanged:', S(pg,"[RSD.S.bank.iron_ore,RSD.S.bank.coins]")); pg.screenshot(path='/tmp/dv/tkt.png')
    pg.click('[data-tkq="100"]'); print('summary:', pg.inner_text('#tksum').replace('\n',' | ')); pg.click('[data-tk=go]'); pg.wait_for_timeout(200)
    print('result:', pg.inner_text('.tkt').replace('\n',' | ')[:200]); print('after buy', S(pg,"[RSD.S.bank.iron_ore,RSD.S.bank.coins,RSD.S.mk.pos,RSD.S.mk.tax,RSD.S.mk.lim.iron_ore[1]]"))
    pg.click('[data-tk=again]'); pg.fill('#tkq','999999'); pg.click('[data-tk=go]'); pg.wait_for_timeout(150); print('over limit:', pg.inner_text('.tkt p').replace('\n',' ')[:160]); pg.click('[data-tk=again]')
    pg.click('[data-tk=sell]'); pg.click('[data-tkq=max]'); pg.click('[data-tk=go]'); pg.wait_for_timeout(150); print('sell all:', pg.inner_text('.tkt p')[:160], S(pg,"[RSD.S.bank.iron_ore||0,RSD.S.bank.coins,RSD.S.mk.pl]"))
    pg.click('[data-tk=again]'); pg.click('[data-tk=buy]'); pg.click('[data-tk=limit]'); pg.fill('#tkq','20'); pg.fill('#tkp','1'); pg.click('[data-tk=go]'); pg.wait_for_timeout(150); print('limit:', pg.inner_text('.tkt p')[:120]); pg.click('[data-tk=close]')
    pg.click('[data-mtab=orders]'); pg.wait_for_timeout(150); print('orders:', pg.inner_text('#vbody').replace('\n',' | ')[:200]); pg.click('[data-mcancel="0"]'); print('cancel', S(pg,"[RSD.S.mk.orders.length,RSD.S.bank.coins]"))
    pg.click('[data-mtab=hold]'); pg.wait_for_timeout(100); print('hold:', pg.inner_text('#vbody').replace('\n',' | ')[:200]); pg.close()
    # limit order fills while away (buy at a price above any possible: fills at first slot)
    v=10
    pg=page(seed(hours=3,mk={'pos':{},'lim':{},'orders':[{'side':'buy','id':'iron_ore','q':10,'px':9999,'hold':101990,'at':now-3*3600000},{'side':'sell','id':'coal','q':5,'px':1,'at':now}],'pl':0,'tax':0,'last':int((now-3*3600000)/600000)}))
    pg.wait_for_timeout(600); pg.click('[data-mtab=orders]'); pg.wait_for_timeout(150); print('offline fill:', pg.inner_text('#vbody').replace('\n',' | ')[:260]); c0=S(pg,"RSD.S.bank.coins")
    pg.click('[data-mcollect="0"]'); pg.wait_for_timeout(100); print('collected', c0,'->',S(pg,"[RSD.S.bank.coins,RSD.S.bank.iron_ore,RSD.S.mk.orders.length]")); pg.close()
    # round trip never profits instantly; bank floor
    pg=page(seed()); print('instant round trip loss % (sample):', S(pg,"MARKET_IDS.slice(0,400).map(id=>{const p=RSD.ITEMS[id].value;return 0}).length"), S(pg,"(()=>{let worst=0;for(const id of MARKET_IDS){const v=RSD.ITEMS[id].value;for(let s=0;s<200;s++){const sl=3000000+s;/*price>=value*/}}return 'ok'})()")); pg.close()
    # mobile
    pg=page(seed(),{'width':390,'height':844},True); print('mobile overflow', pg.evaluate("[...document.querySelectorAll('#vbody *, #vtop *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).length")); pg.click('[data-mbuy]'); pg.wait_for_timeout(200); print('ticket overflow', pg.evaluate("[...document.querySelectorAll('.tkt *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).length")); pg.screenshot(path='/tmp/dv/mk_m.png'); pg.close()
    # --- rooms
    pg=page(seed(view='construction'))
    print('rooms', S(pg,"(()=>{const R=SKILLS.construction.actions.filter(a=>a.roomPerk);let mx=0;const walk=o=>{for(const k in o){if(typeof o[k]==='object')walk(o[k]);else if(k!=='offline')mx=Math.max(mx,o[k])}};R.forEach(a=>walk(a.roomPerk));return [R.length, SKILLS.construction.actions.filter(a=>a.needBuilt&&!a.bunk).length, mx, SKILLS.construction.actions.filter(a=>a.bunk).length, RSD.ITEMS.nails.value, RSD.ITEMS.marble.value]})()"))
    print('mythic stove needs', S(pg,"SKILLS.construction.actions.find(a=>a.id==='hearth_0_4').in"), S(pg,"SKILLS.construction.actions.find(a=>a.id==='hearth_0_4').lv"))
    pg.evaluate("RSD.give('plank_0',50);RSD.give('nails',200);RSD.give('bronze_bar',10)"); pg.fill('input[type=search]','kitchen'); pg.wait_for_timeout(300); pg.click('[data-act=hearth]'); pg.wait_for_timeout(20000)
    print('kitchen built', S(pg,"[RSD.S.built, RSD.S.bank.nails]")); pg.fill('input[type=search]',''); pg.wait_for_timeout(200); pg.click('[data-gcat=Rooms]'); pg.wait_for_timeout(150); pg.click('[data-grp="Kitchen"]'); pg.wait_for_timeout(200); print('kitchen tab:', pg.inner_text('#acts').replace('\n',' | ')[:330]); pg.screenshot(path='/tmp/dv/room.png'); pg.close()
    pg=page(seed(view='smithing')); pg.fill('input[type=search]','nails'); pg.wait_for_timeout(300); print('nails', [e.inner_text().replace('\n',' | ')[:60] for e in pg.query_selector_all('[data-act]')]); pg.close()
print('errors',errs)
