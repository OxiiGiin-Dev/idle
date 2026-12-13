import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
errs=[]
def seed(L=30,hours=0,**kw):
    eq={s:{'id':f'steel_{n}','q':1} for s,n in [('head','full_helm'),('body','platebody'),('legs','platelegs'),('weapon','sword'),('shield','kiteshield')]}
    sk={k:XPT[L-1] for k in ['attack','strength','defence','vitality','slayer','farming','fletching','herblore','cooking','smithing','summoning','agility','construction','crafting']}
    st={'skills':sk,'equip':eq,'bank':{'brookfin':5000,'coins':50000,'wooden_shaft':1780,'feather':787,'pine_logs':88,'potion_0':20,'potion_1':20,'potion_2':6,'potion_3':9,'bitterwort_seed':10,'compost':5,'fam_wolf':3},'cb':{'hp':L},'view':'farming','tab':'skills','t':now-int(hours*3600000),'guide':{'i':0,'on':0},
        'opt':{'autoPotC':True,'autoPotS':True}}
    for k,v in kw.items():
        if isinstance(v,dict) and isinstance(st.get(k),dict): st[k]={**st[k],**v}
        else: st[k]=v
    return st,sk
CLIP="""()=>{const out=[];for(const el of document.querySelectorAll('#stage .act, #stage .act *, .potrow *, .abar *, .party *')){const cs=getComputedStyle(el);if(el.children.length===0||el.tagName==='H3'){if(el.scrollWidth>el.clientWidth+1&&cs.display!=='inline'&&el.clientWidth>0&&cs.textOverflow!=='ellipsis')out.push((el.className||el.tagName)+': '+el.textContent.trim().slice(0,40)+' '+el.scrollWidth+'>'+el.clientWidth);}
 const a=el.closest('.act');if(a&&el!==a){const r=el.getBoundingClientRect(),ar=a.getBoundingClientRect();if(r.width>0&&(r.right>ar.right+1||r.left<ar.left-1))out.push('OUTSIDE '+(el.className||el.tagName)+': '+el.textContent.trim().slice(0,40));}}return [...new Set(out)].slice(0,12)}"""
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    def page(st,vp={'width':1300,'height':900},mob=False):
        ctx=b.new_context(viewport=vp,is_mobile=mob,has_touch=mob); pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(700); pg.evaluate("document.querySelector('.modal')?.remove()"); return pg
    # 1 forage loot + 4 stop overlap
    st,sk=seed(act={'s':'farming','a':'forage_woods','p':0})
    pg=page(st); pg.click('[data-grp="Foraging"]'); pg.wait_for_timeout(200)
    c=pg.query_selector('[data-act=forage_woods]'); txt=c.inner_text().replace('\n',' | ')
    nums=pg.eval_on_selector_all('[data-act=forage_woods] .req.loot','els=>els.map(e=>[...e.querySelectorAll(".chip")].map(c=>parseFloat(c.textContent)))')
    print('1 forage', txt[:260]); print('  finds sum', round(sum(nums[0]),1), 'n', len(nums[0]), '| extras', nums[1])
    print('  h3 pad when on', pg.eval_on_selector('[data-act=forage_woods] h3','e=>getComputedStyle(e).paddingRight'), 'clipped', pg.evaluate(CLIP))
    pg.screenshot(path='/tmp/dv/forage.png'); pg.close()
    # 3 herb bed overflow (growing crops) at the user's width, and narrower
    for w in (1300,1000,390):
        st,sk=seed(farm={'p':{'herb1':{'c':'bitterwort','t':now-60000,'r':now+369000,'st':'grow','cp':'compost'},'herb2':{'c':'bitterwort','t':now-60000,'r':now+3669000,'st':'grow','cp':'compost'}}})
        pg=page(st,{'width':w,'height':900},w<500)
        pg.evaluate("document.querySelector('[data-grp=\"Herb beds\"]').click()"); pg.wait_for_timeout(200)
        print('3 herb beds', w, pg.eval_on_selector_all('.act.patch','els=>els.slice(0,2).map(e=>e.innerText.replace(/\\n/g," | ").slice(0,70))'), 'clipped', pg.evaluate(CLIP))
        if w==1300: pg.screenshot(path='/tmp/dv/herb.png')
        pg.close()
    # 2 recipes
    st,sk=seed(view='fletching',act={'s':'fletching','a':'wooden_shaft','p':0})
    pg=page(st); pg.wait_for_timeout(200)
    print('2 recipe', pg.eval_on_selector_all('#acts .act','els=>els.slice(0,3).map(e=>[...e.querySelectorAll(".req > *")].map(x=>x.className.includes("op")?x.textContent:"["+x.textContent+"]").join(" "))'), 'clipped', pg.evaluate(CLIP))
    pg.screenshot(path='/tmp/dv/fletch.png'); pg.close()
    for v in ('smithing','cooking','herblore','construction','crafting','sailing','dungeoneering','thieving','agility','hunter','mining'):
        st,sk=seed(view=v); pg=page(st); r=pg.evaluate(CLIP)
        if r: print('  clipped in',v,r)
        pg.close()
    # 5+6 combat: familiar art, buttons, potion bag
    st,sk=seed(view='combat',fams=[{'id':'fam_wolf','left':2000,'full':3000}],bar=['cleave','heavy_blow','brace','second_wind'])
    pg=page(st); pg.wait_for_timeout(200)
    print('6 abar heights', pg.eval_on_selector_all('.abar > *','els=>els.map(e=>e.className.split(" ")[0]+":"+Math.round(e.getBoundingClientRect().width)+"x"+Math.round(e.getBoundingClientRect().height))'))
    print('  party gaps', pg.eval_on_selector_all('.pfam .btns > *','els=>els.map(e=>Math.round(e.getBoundingClientRect().left)+"-"+Math.round(e.getBoundingClientRect().right))'))
    pg.evaluate("document.querySelector('[data-do=cbtab][data-k=opt]')&&document.querySelector('[data-do=cbtab][data-k=opt]').click()"); pg.wait_for_timeout(250)
    print('  bag closed', pg.inner_text('.potbag')[:160].replace('\n',' | '))
    pg.click('[data-do=potbag]'); pg.wait_for_timeout(150)
    print('  bag rows', [x.replace('\n',' | ')[:120] for x in pg.eval_on_selector_all('.potrow','els=>els.map(e=>e.innerText)')])
    pg.click('[data-potset=c][data-pot=potion_1]'); pg.wait_for_timeout(100); pg.click('[data-potset=keep][data-pot=potion_2]'); pg.wait_for_timeout(100); pg.click('[data-potset=keep][data-pot=potion_2]'); pg.wait_for_timeout(100)
    print('  cfg', pg.evaluate("JSON.stringify(RSD.S.potcfg)"), 'clipped', pg.evaluate(CLIP))
    pg.evaluate("document.querySelector('#fight').scrollIntoView({block:'start'})"); pg.wait_for_timeout(150); pg.screenshot(path='/tmp/dv/combat.png')
    pg.click('[data-potdrink=potion_3]'); pg.wait_for_timeout(100); print('  drank', pg.evaluate("JSON.stringify([RSD.S.bank.potion_3, Object.keys(RSD.S.buffs)])"))
    j=pg.evaluate("localStorage.getItem('runestone-idle-v1')"); i=j.find('potcfg'); print('  stored', j[i:i+90])
    pg.reload(); pg.wait_for_timeout(900); j=pg.evaluate("localStorage.getItem('runestone-idle-v1')"); i=j.find('potcfg'); print('  stored after', j[i:i+90], pg.evaluate('sessionStorage.x')); print('  reload cfg', pg.evaluate("JSON.stringify(RSD.S.potcfg)")); pg.close()
    st,sk=seed(view='combat',fams=[{'id':'fam_wolf','left':2000,'full':3000}],bar=['cleave','heavy_blow','brace','second_wind'])
    pg=page(st,{'width':390,'height':844},True); pg.evaluate("document.querySelector('[data-do=cbtab][data-k=opt]')&&document.querySelector('[data-do=cbtab][data-k=opt]').click()"); pg.wait_for_timeout(250); pg.evaluate("document.querySelector('[data-do=potbag]').click()"); pg.wait_for_timeout(200); print('  mobile clipped', pg.evaluate(CLIP)); pg.evaluate("document.querySelector('.potbag').scrollIntoView({block:'start'})"); pg.screenshot(path='/tmp/dv/combat_m.png'); pg.close()
    # potion rules over 1h of fighting rats / skilling
    def run(cfg,act,bty=None,opt=None):
        kw={'potcfg':cfg,'act':act}
        if bty: kw['bty']=bty
        st,sk=seed(hours=1,**kw)
        if opt: st['opt']=opt
        pg=page(st); r=pg.evaluate("JSON.stringify([20-(RSD.S.bank.potion_1||0), 6-(RSD.S.bank.potion_2||0)])"); pg.close(); return r
    F={'s':'combat','a':'rat','pt':1,'r':0}
    print('7 fight default (acc used, def used):', run({},F))
    print('  acc never:', run({'potion_1':{'c':0,'s':1,'keep':0}},F))
    print('  acc bosses/tasks only, plain rats:', run({'potion_1':{'c':2,'s':1,'keep':0}},F))
    print('  acc bosses/tasks only, rats on task:', run({'potion_1':{'c':2,'s':1,'keep':0}},F,{'m':'rat','left':500,'n':500,'master':'wren'}))
    print('  def keep 5 (have 6):', run({'potion_2':{'c':1,'s':1,'keep':5}},F))
    print('  master switch off:', run({},F,None,{'autoPotC':False,'autoPotS':True}))
print('errors',errs)
