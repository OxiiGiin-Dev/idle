import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
errs=[]
def seed(hours=0,**kw):
    sk={k:XPT[29] for k in ['attack','strength','defence','vitality','slayer']}
    st={'skills':sk,'equip':{'weapon':{'id':'steel_sword','q':1}},'bank':{'coins':1000,'silverfry':200,'brookfin':200,'perfect_brookfin':20},'cb':{'hp':30},'view':'combat','tab':'skills','t':now-int(hours*3600000),'guide':{'i':0,'on':0}}
    for k,v in kw.items():
        if isinstance(v,dict) and isinstance(st.get(k),dict): st[k]={**st[k],**v}
        else: st[k]=v
    return st
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    def page(st,vp={'width':1300,'height':900},mob=False):
        ctx=b.new_context(viewport=vp,is_mobile=mob,has_touch=mob); pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(800); m=pg.query_selector('.modal'); t=m.inner_text().replace('\n',' | ') if m else ''; pg.evaluate("document.querySelector('.modal')?.remove()"); return pg,t
    F={'s':'combat','a':'boar','pt':1,'r':0}
    def run(label,**kw):
        pg,t=page(seed(hours=.5,act=F,**kw)); r=pg.evaluate("JSON.stringify([200-(RSD.S.bank.silverfry||0),200-(RSD.S.bank.brookfin||0),20-(RSD.S.bank.perfect_brookfin||0),RSD.S.kills.boar||0,!!RSD.S.act])"); print(f'{label:<34}', 'eaten silverfry,brookfin,perfect / kills / fighting', r); pg.close()
    run('default (biggest first)')
    run('smallest first', foodOpt={'at':0,'order':'small'})
    run('perfect never, brookfin keep 50', foodcfg={'perfect_brookfin':{'c':0,'keep':0},'brookfin':{'c':1,'keep':50}})
    run('eat at 75%', foodOpt={'at':75,'order':'big'})
    run('all never -> retreat', foodcfg={k:{'c':0,'keep':0} for k in ('silverfry','brookfin','perfect_brookfin')})
    run('bosses/tasks only, plain brute', foodcfg={k:{'c':2,'keep':0} for k in ('silverfry','brookfin','perfect_brookfin')})
    pg,t=page(seed(cb={'hp':10}))
    pg.evaluate("document.querySelector('[data-do=cbtab][data-k=opt]')&&document.querySelector('[data-do=cbtab][data-k=opt]').click()"); pg.wait_for_timeout(250)
    print('bag closed:', pg.inner_text('.potbag:nth-of-type(2)')[:200].replace('\n',' | ') if pg.query_selector('.potbag:nth-of-type(2)') else [x.replace('\n',' | ')[:160] for x in pg.eval_on_selector_all('.potbag','e=>e.map(x=>x.innerText)')])
    pg.click('[data-do=foodbag]'); pg.wait_for_timeout(150)
    print('rows', [x.replace('\n',' | ')[:110] for x in pg.eval_on_selector_all('.potrow','e=>e.map(x=>x.innerText)')])
    pg.click('[data-foodset=c][data-food=perfect_brookfin]'); pg.click('[data-foodset=keep][data-food=brookfin]'); pg.click('[data-foodopt=at]'); pg.click('[data-foodopt=order]'); pg.wait_for_timeout(100)
    pg.evaluate('RSD.S.cb.hp=5'); pg.evaluate('document.querySelector("[data-do=foodbag]").click()'); pg.evaluate('document.querySelector("[data-do=foodbag]").click()'); pg.wait_for_timeout(100); pg.click('[data-foodeat=silverfry]'); pg.wait_for_timeout(100)
    print('after', pg.evaluate("JSON.stringify([RSD.S.foodcfg,RSD.S.foodOpt,RSD.S.cb.hp,RSD.S.bank.silverfry])"), '| next', [x for x in pg.inner_text('#fight').split('\n') if 'Next to eat' in x])
    pg.evaluate("[...document.querySelectorAll('.potbag')][1].scrollIntoView({block:'start'})"); pg.screenshot(path='/tmp/dv/foodbag.png')
    pg.reload(); pg.wait_for_timeout(600); print('reload', pg.evaluate("JSON.stringify([RSD.S.foodcfg,RSD.S.foodOpt])")); pg.close()
    pg,t=page(seed(),{'width':390,'height':844},True); pg.evaluate("document.querySelector('[data-do=cbtab][data-k=opt]')&&document.querySelector('[data-do=cbtab][data-k=opt]').click()"); pg.wait_for_timeout(250); pg.evaluate("document.querySelector('[data-do=foodbag]').click()"); pg.wait_for_timeout(200)
    print('mobile overflow', pg.evaluate("[...document.querySelectorAll('.potbag *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).length")); pg.evaluate("[...document.querySelectorAll('.potbag')][1].scrollIntoView({block:'start'})"); pg.screenshot(path='/tmp/dv/foodbag_m.png'); pg.close()
print('errors',errs)
