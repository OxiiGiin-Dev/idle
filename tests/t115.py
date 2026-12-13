# gear sets: save three loadouts, swap from the Gear tab and in a fight
import json,time,sys
sys.argv.append('quick'); exec(open('/tmp/t110.py').read().split("with sync_playwright()")[0])
from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx=b.new_context(viewport={'width':1300,'height':950})
    m={'id':'troll','region':'hills'}
    me=seed('melee',60,m,True,BARS['melee'],ago=0); ra=seed('ranged',60,m,True,BARS['ranged'],ago=0); ma=seed('magic',60,m,True,BARS['magic'],ago=0)
    st=dict(me); st['skills']={k:XPT[69] for k in {**me['skills'],**ra['skills'],**ma['skills']}}; st['bank']={**me['bank'],**ma['bank'],'steel_arrow':3000,'quiver_0':1}
    for e in (ra['equip'],ma['equip']):
        for sl,x in e.items():
            if sl!='ammo': st['bank'][x['id']]=1
    st['mig22']=1; del st['act']; st['view']='combat'
    sets={'melee':{'eq':{k:v['id'] for k,v in me['equip'].items()},'bar':BARS['melee']},
          'ranged':{'eq':{**{k:v['id'] for k,v in ra['equip'].items() if k!='ammo'},'ammo':'quiver_0'},'qv':'steel_arrow','bar':BARS['ranged']},
          'magic':{'eq':{k:v['id'] for k,v in ma['equip'].items()},'spell':'flame','bar':BARS['magic']}}
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(900); pg.evaluate("document.querySelector('.modal')?.remove()")
    last=lambda: pg.inner_text('#log').strip().split('\n')[-1]
    eq=lambda: pg.evaluate("JSON.stringify([Object.fromEntries(Object.entries(RSD.S.equip).map(([k,v])=>[k,v.id])),RSD.S.qv,RSD.S.bar.slice(0,2),RSD.S.cb.spell,RSD.offence().st,RSD.offence().ok])")
    print('no sets yet, combat buttons:',pg.eval_on_selector_all('.gsets button','e=>e.map(x=>x.innerText.replace(/\\n/g," ")+(x.getAttribute("aria-disabled")?"(off)":""))'))
    pg.locator('button:has-text("Gear")').nth(1).click(); pg.wait_for_timeout(300)
    pg.click('[data-do=setsave]'); pg.wait_for_timeout(200); print('save melee:',last())
    # build ranged by hand through the bank, save; then magic
    pg.evaluate("localStorage.setItem('x','1')")
    st2=json.loads(pg.evaluate("localStorage.getItem('runestone-idle-v1')")); 
    pg.close()
    st['sets']=sets; st['act']={'s':'combat','a':'troll'}
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(1500); pg.evaluate("document.querySelector('.modal')?.remove()")
    print('start   :',eq())
    for k in ('ranged','magic','melee'):
        pg.evaluate(f"document.querySelector('.gsets [data-k={k}]').click()"); pg.wait_for_timeout(500); print(k.ljust(8),':',last(),'|',eq()[:330])
        if k=='magic': pg.screenshot(path='/tmp/dv/sets_cb.png')
    pg.wait_for_timeout(4000); print('still fighting:',pg.evaluate("!!RSD.S.act"),'bank slots sane:',pg.evaluate("Object.values(RSD.S.bank).every(v=>v>0)"))
    pg.evaluate("delete RSD.S.bank['%s']"%ra['equip']['body']['id']); pg.evaluate("document.querySelector('.gsets [data-k=ranged]').click()"); pg.wait_for_timeout(400); print('missing piece:',last())
    pg.locator('button:has-text("Gear")').nth(1).click(); pg.wait_for_timeout(300); pg.click('[data-do=settab][data-k=magic]'); pg.wait_for_timeout(200); pg.screenshot(path='/tmp/dv/sets_gear.png',clip={'x':900,'y':80,'width':400,'height':860})
    print('gear tab text:',pg.evaluate("[...document.querySelectorAll('p.empty')].map(e=>e.innerText).filter(t=>/items|set saved/.test(t)).join(' | ')")[:260])
print('errors',errs[:4])
