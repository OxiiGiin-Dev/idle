import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
errs=[]
def seed(L=60,hours=0,**kw):
    st={'skills':{'agility':XPT[L-1]},'bank':{'coins':1000},'view':'agility','tab':'skills','t':now-int(hours*3600000),'guide':{'i':0,'on':0},'seen':{'farms':1,'greywood':1},'star':{'loc':'','i':0,'left':0,'until':0,'next':now+9e6}}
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
    J=lambda pg,e: pg.evaluate("JSON.stringify(%s)"%e)
    def tab(pg,name):
        if not pg.query_selector(f'[data-grp="{name}"]'):
            for c in pg.eval_on_selector_all('[data-gcat]','e=>e.map(x=>x.dataset.gcat)'):
                pg.click(f'[data-gcat="{c}"]'); pg.wait_for_timeout(120)
                if pg.query_selector(f'[data-grp="{name}"]'): break
        pg.click(f'[data-grp="{name}"]'); pg.wait_for_timeout(250)
    pg=page(seed()); cid=pg.evaluate("SKILLS.agility.actions.filter(a=>!a.guild&&a.lv<=60&&a.group==='Courses').pop().id"); pg.close()
    pg=page(seed(hours=4,act={'s':'agility','a':cid,'p':0})); print('4h laps', cid, J(pg,"[RSD.S.agm,RSD.S.regi,RSD.S.wind,RSD.S.st.laps,Math.round(RSD.S.skills.agility-%d)]"%XPT[59]))
    tab(pg,'Training'); pg.screenshot(path='/tmp/dv/train.png'); pg.click('[data-do=wind]'); pg.click('[data-regi=balance]'); print('wind', J(pg,"[RSD.S.wind,RSD.S.regi.cur]"), pg.inner_text('#log').split('\n')[-1][:90]); pg.close()
    pg=page(seed(agm={cid:6000},act={'s':'agility','a':cid,'p':0})); tab(pg,'Training'); pg.click(f'[data-elite={cid}]'); print('elite', J(pg,"RSD.S.agElite")); pg.close()
    pg=page(seed(hours=2,agm={cid:6000},agElite={cid:1},act={'s':'agility','a':cid,'p':0})); a=J(pg,"[RSD.S.st.laps,Math.round(RSD.S.skills.agility-%d)]"%XPT[59]); pg.close()
    pg=page(seed(hours=2,agm={cid:6000},act={'s':'agility','a':cid,'p':0})); print('2h elite vs mastered [laps,xp]', a, J(pg,"[RSD.S.st.laps,Math.round(RSD.S.skills.agility-%d)]"%XPT[59])); pg.close()
    pg=page(seed()); tab(pg,'Expeditions'); pg.click('[data-exped=greywood]'); pg.wait_for_timeout(150); print('exp menu', pg.eval_on_selector_all('.menu button','e=>e.map(x=>x.textContent)')); pg.click('.menu [data-mi="1"]'); pg.wait_for_timeout(150); print('exped', J(pg,"[RSD.S.exped.to,RSD.S.exped.k]"))
    tab(pg,'Errands'); print('errands:', pg.inner_text('#acts').replace('\n',' | ')[-300:]); k=pg.evaluate("document.querySelector('[data-errand]').dataset.errand"); pg.click(f'[data-errand="{k}"]'); print('job', J(pg,"RSD.S.cour")); pg.screenshot(path='/tmp/dv/err.png')
    tab(pg,'Race'); pg.click('[data-do=race]'); pg.wait_for_timeout(200); print('race', J(pg,"[RSD.S.race,RSD.S.bank.grace_mark]"), pg.inner_text('#log').split('\n')[-1][:150]); pg.screenshot(path='/tmp/dv/race.png'); pg.close()
    pg=page(seed(hours=5,exped={'to':'greywood','k':'long','at':now-5*3600000,'r':now-3600000},cour={'job':{'from':'farms','to':'greywood','at':now-3600000,'r':now-60000,'pay':77},'rep':95,'done':{}})); pg.wait_for_timeout(1200)
    print('returned', J(pg,"[RSD.S.exped,RSD.S.cour,RSD.S.bank,RSD.S.st.expeds,Math.round(RSD.S.skills.agility-%d)]"%XPT[59])[:420]); print([l[:160] for l in pg.inner_text('#log').split('\n') if 'runner' in l or 'Parcel' in l]); pg.close()
    for t in ('Training','Expeditions','Errands','Race'):
        pg=page(seed(),{'width':390,'height':844},True); tab(pg,t); print(t,'mobile overflow', pg.evaluate("[...document.querySelectorAll('#acts *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).length")); pg.close()
print('errors',errs)
