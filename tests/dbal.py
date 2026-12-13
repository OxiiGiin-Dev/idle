import json,time,sys
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
METALS=['bronze','iron','steel','cobalt','cobalt','verdite','duskiron','azurite','embersteel','lunarite','celestium','celestium']
FISHC=['silverfry','reedperch','brookfin','gillback','rosegill','bluefin','rockclaw','bladefin','flatgill','deepjaw','glideray','starfin']
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
TIERS=[1,9,18,27,36,45,54,63,72,81,90,99]
WEAP=sys.argv[1] if len(sys.argv)>1 else 'sword'
EXTRA=json.loads(sys.argv[2]) if len(sys.argv)>2 else {}
ONLY=[int(x) for x in sys.argv[3].split(',')] if len(sys.argv)>3 else range(12)
HOURS=1
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx=b.new_context()
    print(f'weapon {WEAP} extra {EXTRA}'); print('ruin lv  clears/h  dxp/h   box gp   food  alive  hp')
    for i in ONLY:
        L=max(5,min(99,TIERS[i]+4)); me=METALS[i]
        two=WEAP in('warhammer','spear')
        eq={s:{'id':f'{me}_{n}','q':1} for s,n in [('head','full_helm'),('body','platebody'),('legs','platelegs'),('weapon',WEAP)]+([] if two else [('shield','kiteshield')])}
        sk={k:XPT[L-1] for k in ['attack','strength','defence','vitality','dungeoneering','agility','mining','thieving','prayer']}
        st={'skills':sk,'equip':eq,'bank':{FISHC[i]:2000},'cb':{'hp':L},'view':'dungeoneering','tab':'skills','t':now-HOURS*3600000,'bonfire':{'t':i,'left':36000,'full':36000},'dbox':{'auto':'loot','streak':0,'items':{}},'act':{'s':'dungeoneering','a':f'delve{i}'}}
        for k,v in EXTRA.items():
            if isinstance(v,dict) and isinstance(st.get(k),dict): st[k].update(v)
            else: st[k]=v
        pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("localStorage.setItem('runestone-idle-v1',%s)"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(700)
        r=pg.evaluate("(()=>{const S=RSD.S; const bv=Object.entries(S.bank).reduce((t,[id,q])=>t+(id==='coins'?q:(RSD.ITEMS[id].value||0)*q),0); return [S.delve[%d]||0, Math.round(S.skills.dungeoneering-%d), bv, 2000-(S.bank[%s]||0), !!S.act, S.cb.hp, Object.keys(S.equip).length, S.loc]})()"%(i,sk['dungeoneering'],json.dumps(FISHC[i])))
        print(f"{i:>2} {L:>3}  {r[0]:>6}  {r[1]:>8} {r[2]:>9}  {r[3]:>5}  {r[4]}  {r[5]} eq{r[6]} {r[7]} {errs[:1]}")
        pg.close()
