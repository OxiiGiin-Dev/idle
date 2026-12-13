import json,time,sys
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
HOURS=float(sys.argv[1]) if len(sys.argv)>1 else 6
def seed(L,metal,fish,master,first,perks,hard=0,auto=1,weap='sword'):
    eq={s:{'id':f'{metal}_{n}','q':1} for s,n in [('head','full_helm'),('body','platebody'),('legs','platelegs'),('weapon',weap),('shield','kiteshield')]}
    sk={k:XPT[L-1] for k in ['attack','strength','defence','vitality','slayer','dungeoneering','agility','mining','thieving','prayer']}
    st={'skills':sk,'equip':eq,'bank':{fish:20000},'cb':{'hp':L},'view':'slayer','tab':'skills','t':now-int(HOURS*3600000),'guide':{'i':0,'on':0},'bonfire':{'t':0,'left':36000,'full':36000},
        'delve':{str(i):3 for i in range(12)},'dbox':{'auto':'loot','streak':0,'items':{}},
        'slay':{'tokens':0,'streak':0,'tasks':0,'perks':{k:1 for k in perks},'blocks':[],'drops':{},'prefs':[],'mk':{},'hard':hard,'auto':auto},
        'bty':{'m':first,'left':5,'n':5,'master':master,'hard':hard},'act':{'s':'combat','a':first,'pt':1,'r':0}}
    return st,sk
ROWS=[('wren L30 no perks',30,'steel','brookfin','wren','rat',[],0),('wren L30 orders',30,'steel','brookfin','wren','rat',['orders'],0),('wren L30 orders+sup',30,'steel','brookfin','wren','rat',['orders','superior'],0),('wren L30 orders+sup hard',30,'steel','brookfin','wren','rat',['orders','superior'],1),
      ('mira L75 orders+sup',75,'azurite','flatgill','mira','brute',['orders','superior'],0),('mira L75 orders+sup hard',75,'azurite','flatgill','mira','brute',['orders','superior'],1)]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx=b.new_context(); errs=[]
    print(f'{HOURS}h each'); print('setup                      tasks tokens  slayxp/h  sup  food/h  task now            doing')
    for name,L,metal,fish,master,first,perks,hard in ROWS:
        st,sk=seed(L,metal,fish,master,first,perks,hard)
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("localStorage.setItem('runestone-idle-v1',%s)"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(900)
        m=pg.query_selector('.modal'); rep=m.inner_text().replace('\n',' | ')[-200:] if m else ''
        r=pg.evaluate("(()=>{const S=RSD.S;return [S.slay.tasks,S.slay.tokens,Math.round(S.skills.slayer-%d),S.slay.sup,20000-(S.bank[%s]||0),S.bty?JSON.stringify(S.bty):'none',S.act?S.act.s+':'+S.act.a:(S.trav?'travelling':'idle'),Object.keys(S.slay.mk).length,Math.max(0,...Object.values(S.slay.mk)), S.loc]})()"%(sk['slayer'],json.dumps(fish)))
        print(f"{name:<26} {r[0]:>4} {r[1]:>6} {r[2]/HOURS:>9.0f} {r[3]:>4} {r[4]/HOURS:>7.0f}  {r[5][:60]:<60} {r[6]} mk:{r[7]}/{r[8]} @{r[9]}")
        if not r[6].startswith(('combat','dung','trav')): print('    report:',rep)
        pg.close()
    print('errors',errs)
