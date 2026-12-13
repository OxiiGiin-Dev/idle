import json,time,sys
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
errs=[]
def seed(L=60,hours=0,**kw):
    sk={k:XPT[L-1] for k in ['attack','strength','defence','vitality','ranged','magic','prayer','cooking','herblore','fletching','farming','agility','firemaking']}
    st={'skills':sk,'bank':{'coins':50000},'cb':{'hp':L},'view':'cooking','tab':'skills','t':now-int(hours*3600000),'guide':{'i':0,'on':0}}
    for k,v in kw.items():
        if isinstance(v,dict) and isinstance(st.get(k),dict): st[k]={**st[k],**v}
        else: st[k]=v
    return st
def num(pg,js): return json.loads(pg.evaluate("JSON.stringify((()=>{const S=RSD.S;"+js+"})())"))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    def page(st,vp={'width':1300,'height':900},mob=False):
        ctx=b.new_context(viewport=vp,is_mobile=mob,has_touch=mob); pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(800); m=pg.query_selector('.modal'); txt=m.inner_text().replace('\n',' | ') if m else ''; pg.evaluate("document.querySelector('.modal')?.remove()"); return pg,txt
    # COOKING: 1h of silverfry at level 60
    pg,txt=page(seed(hours=1,bank={'raw_silverfry':5000},act={'s':'cooking','a':'silverfry','p':0}))
    r=num(pg,"return [5000-(S.bank.raw_silverfry||0), S.bank.silverfry||0, S.bank.perfect_silverfry||0, S.bank.burnt_fish||0, S.st.perfect||0]"); print('COOK 1h L60 silverfry: used',r[0],'normal',r[1],'perfect',r[2],'burnt',r[3],'rate',round(r[2]/max(1,r[1]+r[2])*100,1),'%')
    pg.close()
    pg,txt=page(seed(bank={'raw_brookfin':10})); pg.wait_for_timeout(200); print('  card', pg.inner_text('[data-act=brookfin]').replace('\n',' | ')[:200]); pg.close()
    # APOTHECARY vats: 3 vats, keep brewing, 4h away
    pots=num(pg:=page(seed())[0],"return SKILLS.herblore.actions.filter(a=>a.group==='Potions').slice(0,3).map(a=>[a.id,a.in])") if False else None
    st=seed(L=80,hours=4,view='herblore',bank={'infusion_2':200,'iron_ore':200,'infusion_3':40,'feather':40},vat=[{'a':'potion_2','n':20,'at':now-4*3600000,'r':now-4*3600000+1},None,None],vatAuto=1)
    pg,txt=page(st); r=num(pg,"return [S.bank.potion_2||0, 200-(S.bank.infusion_2||0), S.vat, Math.round(S.skills.herblore-%d)]"%XPT[79]); print('VATS 4h:',r); print('  report', txt[-200:])
    pg.evaluate("[...document.querySelectorAll('.gtabs button')].find(b=>b.textContent.startsWith('Vats')).click()"); pg.wait_for_timeout(200)
    print('  vat tab', pg.inner_text('#acts')[:400].replace('\n',' | '))
    pg.click('[data-vat="1"]'); pg.wait_for_timeout(150); print('  fill menu', pg.eval_on_selector_all('.menu button','e=>e.map(x=>x.textContent)')[:4]); pg.click('.menu button[data-mi="0"]'); pg.wait_for_timeout(150)
    print('  vat1', num(pg,"return S.vat[1]"), 'inf3 left', num(pg,"return S.bank.infusion_3||0")); pg.screenshot(path='/tmp/dv/vats.png'); pg.close()
    # FLETCHING & RANGED: 1h vs goblins with shortbow, quiver_3, rapid + fire pitch
    def rng(stance,quiver,coat,label):
        bank={'bronze_arrow':0,'brookfin':3000}
        if quiver: bank[quiver]=1
        if coat: bank[coat]=3000
        st=seed(hours=1,view='combat',bank=bank,equip={'weapon':{'id':'bow_5','q':1},'ammo':{'id':'cobalt_arrow','q':20000}},cb={'hp':60,'rstyle':stance,'coat':coat or ''},act={'s':'combat','a':'brute','pt':1,'r':0})
        pg,txt=page(st); r=num(pg,"return [S.kills.brute||0, 20000-(S.equip.ammo?S.equip.ammo.q:0), %s, Math.round(S.skills.ranged-%d), Math.round(S.skills.defence-%d)]"%(("3000-(S.bank['%s']||0)"%coat) if coat else '0',XPT[59],XPT[59])); print(f'RANGED {label:<26} kills {r[0]:>4} arrows {r[1]:>5} ({r[1]/max(1,r[0]):.2f}/kill) coats {r[2]:>5} rxp {r[3]} dxp {r[4]}'); pg.close()
    rng('accurate',None,None,'accurate')
    rng('rapid',None,None,'rapid')
    rng('longrange',None,None,'longrange')
    rng('rapid','quiver_3',None,'rapid + bottomless quiver')
    rng('rapid','quiver_3','fire_pitch','rapid + quiver + fire pitch')
    pg,txt=page(seed(view='combat',bank={'quiver_1':1,'fire_pitch':50,'barbed_tips':20},equip={'weapon':{'id':'bow_5','q':1},'ammo':{'id':'cobalt_arrow','q':500}}))
    print('  ranged ctl', pg.inner_text('#fight').split('Potion bag')[1][-0:][:0] if False else '', [x.replace('\n',' ')[:70] for x in pg.eval_on_selector_all('[data-rstyle],[data-coat]','e=>e.map(x=>x.innerText)')]); pg.click('[data-coat=fire_pitch]'); pg.wait_for_timeout(100); print('  coat set', num(pg,"return S.cb.coat")); pg.evaluate("document.querySelector('[data-rstyle]').scrollIntoView({block:'center'})"); pg.screenshot(path='/tmp/dv/ranged.png'); pg.close()
    pg,txt=page(seed(view='fletching')); pg.evaluate("[...document.querySelectorAll('.gtabs button')].find(b=>b.textContent.startsWith('Quivers')).click()"); pg.wait_for_timeout(150); print('FLETCH quivers', [x.replace('\n',' | ')[:90] for x in pg.eval_on_selector_all('#acts .act','e=>e.map(x=>x.innerText)')]); pg.close()
    # MAGIC: staff frees runes; teleport
    st=seed(view='combat',bank={'wind_rune':0,'tide_rune':100},equip={'weapon':{'id':'staff_0','q':1}},cb={'hp':60,'spell':'tide'},act={'s':'combat','a':'goblin','pt':1,'r':0}); st['t']=now-600000
    pg,txt=page(st); print('MAGIC 10m tide lance, wind staff, no wind runes: kills', num(pg,"return [S.kills.goblin||0, 100-(S.bank.tide_rune||0), S.bank.wind_rune||0, !!S.act]")); pg.close()
    st=seed(view='map',bank={'wind_rune':50,'stone_rune':10},loc='farms'); 
    pg,txt=page(st); pg.evaluate("[...document.querySelectorAll('[data-region]')].find(g=>g.dataset.region==='ironpeak').dispatchEvent(new MouseEvent('click',{bubbles:true}))"); pg.wait_for_timeout(200)
    print('  map', pg.inner_text('.wdet .btns').replace('\n',' | '), '|', pg.inner_text('.wdet .row.tele')[:60])
    pg.click('[data-tele=ironpeak]'); pg.wait_for_timeout(200); print('  teleported', num(pg,"return [S.loc, S.bank.wind_rune, S.bank.stone_rune, !!S.trav]"), pg.inner_text('#log').split('\n')[-1]); pg.screenshot(path='/tmp/dv/tele.png')
    pg.click('[data-do=autotele]'); pg.wait_for_timeout(100); pg.evaluate("RSD.S.bank.wind_rune=50"); print('  auto on', num(pg,"return S.opt.autoTele")); pg.close()
    st=seed(bank={'wind_rune':50,'tide_rune':10,'brookfin':100},loc='ironpeak',opt={'autoTele':True},view='combat',equip={'weapon':{'id':'steel_sword','q':1}})
    pg,txt=page(st); pg.evaluate("document.querySelector('[data-mon=goblin]')?.click()"); pg.wait_for_timeout(300); print('  auto-teleport to fight goblins', num(pg,"return [S.loc, S.act&&S.act.a, !!S.trav, S.bank.wind_rune]")); pg.close()
    # CULTIVATION: flowers + disease
    st=seed(view='farming',bank={'daisy_seed':4,'bluebell_seed':4,'leek_seed':10,'bitterwort_seed':5},farm={'p':{}})
    pg,txt=page(st); pg.evaluate("[...document.querySelectorAll('.gtabs button')].find(b=>b.textContent.startsWith('Flower')).click()"); pg.wait_for_timeout(150)
    print('CULT flower tab', pg.inner_text('#acts')[:300].replace('\n',' | '))
    d0=num(pg,"return Math.round(RSD.S && 0 || 0)")
    pg.click('[data-patch=flower1]'); pg.wait_for_timeout(150); print('  plant menu', pg.eval_on_selector_all('.menu button','e=>e.map(x=>x.textContent)')[:4]); pg.click('.menu button[data-mi="0"]'); pg.wait_for_timeout(150)
    pg.evaluate("[...document.querySelectorAll('.gtabs button')].find(b=>b.textContent.startsWith('Herb')).click()"); pg.wait_for_timeout(150); pg.click('[data-patch=herb1]'); pg.wait_for_timeout(150); pg.click('.menu button[data-mi="0"]'); pg.wait_for_timeout(150)
    print('  herb bed', pg.inner_text('[data-patch=herb1]').replace('\n',' | '), '| header', pg.inner_text('#acts h4.grp, #acts .grp')[:200] if pg.query_selector('#acts .grp') else '')
    pg.screenshot(path='/tmp/dv/flowers.png'); pg.close()
    # disease rate with vs without flowers, prize rate: simulate many harvests via direct calls
    pg,txt=page(seed(L=60))
    r=num(pg,"""
      const cr=Object.values(RSD.S.farm.p).length;
      const crops=(SKILLS.farming && 0) || 0;
      return 0""")
    pg.close()
print('errors',errs)
