import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
errs=[]
SK=['smithing','hunter','thieving','summoning','prayer','firemaking','agility']
def seed(L=60,hours=0,**kw):
    st={'skills':{k:XPT[L-1] for k in SK},'bank':{'coins':1000},'belt':{'hunter':'elm_trap'},'view':'smithing','tab':'skills','t':now-int(hours*3600000),'guide':{'i':0,'on':0},'star':{'loc':'','i':0,'left':0,'until':0,'next':now+9e6}}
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
    # smithing
    pg=page(seed(bank={'coins':1000,'steel_sword':1,'steel_sword_p1':1,'iron_sword':1,'steel_bar':50,'iron_ore':500,'coal':500}))
    tab(pg,'Upgrades'); pg.fill('input[type=search]',''); cards=[e.inner_text().split('\n')[0] for e in pg.query_selector_all('[data-act]')]
    print('upgrade cards', len(cards), [c for c in cards if 'sword' in c.lower() and ('Steel' in c or 'Iron' in c)][:6])
    tab(pg,'Blast furnace'); pg.click('[data-batch=furnace][data-i="0"]'); pg.wait_for_timeout(150); print('furnace menu', pg.eval_on_selector_all('.menu button','e=>e.map(x=>x.textContent)')[:4]); pg.click('.menu [data-mi="0"]'); pg.wait_for_timeout(150); print('furn', J(pg,"RSD.S.furn.map(v=>v&&[v.a,v.n])")); pg.screenshot(path='/tmp/dv/furn.png'); pg.close()
    pg=page(seed(hours=1,bank={'coins':1000,'steel_bar':5000},act={'s':'smithing','a':'steel_sword','p':0})); print('1h steel swords [base,+1,master,xp]', J(pg,"[RSD.S.bank.steel_sword||0,RSD.S.bank.steel_sword_p1||0,RSD.S.st.master||0,Math.round(RSD.S.skills.smithing-%d)]"%XPT[59]), J(pg,"Object.keys(RSD.S.box.smithing||{}).length")); pg.close()
    pg=page(seed(hours=3,furn=[{'a':'iron_bar','n':40,'at':now-3*3600000,'r':now-3*3600000+50*60000}],bank={'coins':1000,'iron_ore':1000})); print('furnace offline 3h [bars,ore,runs]', J(pg,"[RSD.S.bank.iron_bar,RSD.S.bank.iron_ore,RSD.S.st.furnaces]")); pg.close()
    # trapping
    pg=page(seed(hours=2,view='hunter',act={'s':'hunter','a':'fox','p':0})); print('fox 2h', J(pg,"[RSD.S.bank,RSD.S.hunt,RSD.S.st.trails,Math.round(RSD.S.skills.hunter-%d)]"%XPT[59])[:300])
    print('groups', pg.eval_on_selector_all('[data-grp]','e=>e.map(x=>x.textContent.trim())')); tab(pg,'Trap line'); print('trapline has 2nd bait', pg.query_selector('[data-trapbait2]') is not None); pg.click('[data-trapbait2=honey]'); print(J(pg,"RSD.S.trap.bait2")); pg.screenshot(path='/tmp/dv/trap.png'); pg.close()
    # thieving
    acts=None
    pg=page(seed(view='thieving')); acts=pg.evaluate("SKILLS.thieving.actions.filter(a=>a.group==='Pickpocketing'&&a.lv<=60).map(a=>a.id)"); pg.close()
    pg=page(seed(hours=2,view='thieving',act={'s':'thieving','a':acts[-1],'p':0})); print('pickpocket 2h', acts[-1], J(pg,"[RSD.S.bank.coins,RSD.S.wanted,Math.round(RSD.S.skills.thieving-%d)]"%XPT[59])); print('card', pg.inner_text(f'[data-act={acts[-1]}]').replace('\n',' | ')[:200]); pg.close()
    pg=page(seed(view='thieving',bank={'coins':1000,'fox_fur':300,'spices':50})); tab(pg,'Fence'); print('fence:', pg.inner_text('#acts').replace('\n',' | ')[-330:]); pg.click('[data-fence=spices]'); pg.wait_for_timeout(100); pg.click('[data-fence=fox_fur]'); pg.wait_for_timeout(100); print('sold', J(pg,"[RSD.S.bank.coins,RSD.S.bank.spices||0,RSD.S.bank.fox_fur,RSD.S.fence]")); pg.close()
    # invocation
    pg=page(seed(view='summoning',bank={'coins':1000,'pouch_3':10,'scroll_pouch_3':3},fams=[{'id':'pouch_3','left':2000,'full':3000,'fg':0,'pt':0,'ht':0,'st':0}],bond={'pouch_3':6000*3-5})); pg.wait_for_timeout(4500)
    print('fam', J(pg,"[RSD.S.fams[0].emp>0,RSD.S.bank.scroll_pouch_3,RSD.S.bond.pouch_3>18000]"), pg.inner_text('#log').split('\n')[-1][:120]); tab(pg,'Scrolls'); print('scroll card', pg.inner_text('[data-act=scroll_pouch_3]').replace('\n',' | ')[:100]); pg.close()
    # prayer
    pg=page(seed(view='prayer',bank={'coins':1000,'bones':50},bonfire={'t':0,'left':5000,'full':5000},pray={'on':[],'bar':[],'quick':[],'fl':{},'pp':10,'god':'solenne','adm':{'solenne':5990},'d':{}}))
    ok=pg.query_selector('[data-grp="Pyre"]'); print('pyre tab', ok is not None)
    if ok: tab(pg,'Pyre')
    pg.click('[data-act=cremate_bones]'); pg.wait_for_timeout(16000); print('cremate', J(pg,"[RSD.S.bank.bones,RSD.S.bank.ashes,RSD.S.pray.adm]"), [l[:110] for l in pg.inner_text('#log').split('\n') if 'blessing' in l]); pg.close()
    for v,t in (('smithing','Blast furnace'),('thieving','Fence'),('hunter','Trap line')):
        pg=page(seed(view=v,bank={'coins':5,'fox_fur':3}),{'width':390,'height':844},True); tab(pg,t); print(v,'mobile overflow', pg.evaluate("[...document.querySelectorAll('#acts *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).length")); pg.close()
print('errors',errs)
