import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
errs=[]
def seed(L=30,metal='steel',fish='brookfin',hours=0,**kw):
    eq={s:{'id':f'{metal}_{n}','q':1} for s,n in [('head','full_helm'),('body','platebody'),('legs','platelegs'),('weapon','sword'),('shield','kiteshield')]}
    sk={k:XPT[L-1] for k in ['attack','strength','defence','vitality','slayer','dungeoneering','agility','mining','thieving','prayer']}
    st={'skills':sk,'equip':eq,'bank':{fish:20000},'cb':{'hp':L},'view':'slayer','tab':'skills','t':now-int(hours*3600000),'guide':{'i':0,'on':0},'bonfire':{'t':0,'left':36000,'full':36000},
        'delve':{str(i):3 for i in range(12)},'dbox':{'auto':'loot','streak':0,'items':{}},
        'slay':{'tokens':1000,'streak':0,'tasks':0,'perks':{},'blocks':[],'drops':{},'prefs':[],'mk':{},'hard':0,'auto':1}}
    for k,v in kw.items():
        if isinstance(v,dict) and isinstance(st.get(k),dict): st[k]={**st[k],**v}
        else: st[k]=v
    return st,sk
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    def page(st,vp={'width':1280,'height':900},mob=False):
        ctx=b.new_context(viewport=vp,is_mobile=mob,has_touch=mob); pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(800); m=pg.query_selector('.modal'); txt=m.inner_text().replace('\n',' | ') if m else ''; pg.evaluate("document.querySelector('.modal')?.remove()"); return pg,txt
    # 1. boss contract in progress with standing orders, 3h away (x3)
    for k in range(3):
        st,sk=seed(hours=3, slay={'perks':{'orders':1}}, bty={'boss':1,'m':None,'left':2,'n':2,'master':'wren'}, act={'s':'dungeoneering','a':'delve1','p':0})
        pg,txt=page(st); r=pg.evaluate("(()=>{const S=RSD.S;return JSON.stringify({tasks:S.slay.tasks,tokens:S.slay.tokens-1000,bty:S.bty,doing:S.act?S.act.s+':'+S.act.a:(S.trav?'travelling':'idle'),delve1:S.delve[1]})})()")
        print('1 boss contract', r); 
        if 'idle' in r: print('   report:', txt[-300:])
        pg.close()
    # 2. UI: buy perks, toggles, prefer, task from master
    st,sk=seed(bty={'m':'goblin','left':10,'n':10,'master':'wren','hard':0}, slay={'mk':{'goblin':160,'rat':2600}})
    pg,txt=page(st)
    print('2 panel', pg.inner_text('#slay')[:520].replace('\n',' | '))
    pg.click('[data-do=slayauto]', force=True); pg.wait_for_timeout(100); print('  auto before perk', pg.evaluate("RSD.S.slay.auto"))
    pg.click('#slay [data-grp="Token shop"]'); pg.wait_for_timeout(150)
    for x in ('orders','superior','prefer'): pg.click(f'[data-sbuy={x}]'); pg.wait_for_timeout(100)
    pg.click('[data-sbuy=prefer]', force=True); pg.wait_for_timeout(100)
    print('  bought', pg.evaluate("JSON.stringify([RSD.S.slay.perks,RSD.S.slay.prefs,RSD.S.slay.tokens])"))
    pg.screenshot(path='/tmp/dv/slay_shop.png')
    pg.click('#slay [data-grp="Slayer masters"]'); pg.wait_for_timeout(150); pg.evaluate("window.scrollTo(0,0)")
    pg.click('[data-do=slayhard]'); pg.wait_for_timeout(100); pg.click('[data-do=slayauto]'); pg.wait_for_timeout(100); pg.click('[data-do=slayauto]'); pg.wait_for_timeout(100)
    print('  toggles', pg.evaluate("JSON.stringify([RSD.S.slay.hard,RSD.S.slay.auto])"), '| masters:', pg.inner_text('.crews .crew')[:260].replace('\n',' | '))
    pg.screenshot(path='/tmp/dv/slay_main.png')
    pg.click('[data-unprefer=goblin]'); pg.wait_for_timeout(100); print('  unprefer', pg.evaluate("JSON.stringify(RSD.S.slay.prefs)"))
    pg.click('#slay [data-grp="Slayer book"]'); pg.wait_for_timeout(150); print('  book', [x.replace('\n',' | ')[:150] for x in pg.eval_on_selector_all('.crews .crew','els=>els.slice(0,3).map(e=>e.innerText)')])
    pg.screenshot(path='/tmp/dv/slay_book.png')
    pg.reload(); pg.wait_for_timeout(600); print('  reload', pg.evaluate("JSON.stringify([RSD.S.slay.hard,RSD.S.slay.auto,RSD.S.slay.mk,RSD.S.bty])")); pg.close()
    # 3. boss contract card + skip/block rules + Delve now
    st,sk=seed(bty={'boss':0,'m':None,'left':2,'n':3,'master':'wren'})
    pg,txt=page(st); print('3 boss task', pg.inner_text('#slay .crew')[:200].replace('\n',' | '))
    pg.click('#slay [data-grp="Token shop"]'); pg.wait_for_timeout(150); pg.click('[data-sbuy=block]'); pg.wait_for_timeout(100); print('  block refused, tokens', pg.evaluate("RSD.S.slay.tokens"), pg.inner_text('#log').split('\n')[-1])
    pg.click('#slay [data-grp="Slayer masters"]'); pg.wait_for_timeout(150); pg.click('[data-sdelve="0"]'); pg.wait_for_timeout(300); print('  delve now', pg.evaluate("JSON.stringify([RSD.S.view, RSD.S.act&&RSD.S.act.a, RSD.S.trav&&RSD.S.trav.to])")); pg.close()
    # 4. combat screen with boss contract (no crash), mobile
    st,sk=seed(bty={'boss':0,'m':None,'left':2,'n':3,'master':'wren'}, view='combat')
    pg,txt=page(st,{'width':390,'height':844},True); print('4 combat bin', pg.inner_text('.bin')[:120].replace('\n',' | ')); pg.close()
    # 5. superior fight live: seed a superior foe
    st,sk=seed(L=12,metal='bronze',fish='silverfry', slay={'perks':{'superior':1},'mk':{'goblin':1000}}, bty={'m':'goblin','left':10,'n':10,'master':'wren','hard':1}, view='combat',
               act={'s':'combat','a':'goblin','pt':1,'r':0,'foes':[{'id':'goblin','hp':47,'mt':3,'cd':{},'minion':False,'sup':1,'hd':1}],'tgt':0})
    pg,txt=page(st); print('5 foe', pg.inner_text('.foes')[:200].replace('\n',' | ')); pg.screenshot(path='/tmp/dv/slay_sup.png')
    pg.wait_for_timeout(25000); print('  after', pg.evaluate("JSON.stringify([RSD.S.slay.sup, RSD.S.slay.tokens-1000, RSD.S.bty&&RSD.S.bty.left, RSD.S.slay.mk.goblin])"), [l for l in pg.inner_text('#log').split('\n') if 'uperior' in l][-1:]); pg.close()
print('errors',errs)
