import json,time,sys
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
METALS=['bronze','iron','steel','cobalt','cobalt','verdite','duskiron','azurite','embersteel','lunarite','celestium','celestium']
FISHC=['silverfry','reedperch','brookfin','gillback','rosegill','bluefin','rockclaw','bladefin','flatgill','deepjaw','glideray','starfin']
XPT=[0,83,174,276,388,512,650,801,969,1154,1358,1584,1833,2107,2411,2746,3115,3523,3973,4470,5018,5624,6291,7028,7842,8740,9730,10824,12031,13363,14833,16456,18247,20224,22406,24815,27473,30408,33648,37224,41171,45529,50339,55649,61512,67983,75127,83014,91721,101333,111945,123660,136594,150872,166636,184040,203254,224466,247886,273742,302288,333804,368599,407015,449428,496254,547953,605032,668051,737627,814445,899257,992895,1096278,1210421,1336443,1475581,1629200,1798808,1986068,2192818,2421087,2673114,2951373,3258594,3597792,3972294,4385776,4842295,5346332,5902831,6517253,7195629,7944614,8771558,9684577,10692629,11805606,13034431]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx=b.new_context()
    pg=ctx.new_page(); pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(400)
    mons=pg.evaluate("Object.values(RSD.ITEMS).length && JSON.stringify((()=>{const out=[]; for(const k in window) {} return 0})())")
    mons=json.loads(pg.evaluate("JSON.stringify(RSD_MONS())")) if False else None
    pg.close()
    # monster list from content via node
    import subprocess
    mons=json.loads(subprocess.check_output(['node','-e',"""global.window={};const fs=require('fs');eval(fs.readFileSync('/home/claude/runestone/art.js','utf8')+fs.readFileSync('/home/claude/runestone/content.js','utf8')+`console.log(JSON.stringify(MONSTERS.filter(m=>!m.bounty&&m.max>0).map(m=>({id:m.id,lv:m.lv,tier:m.tier,atk:m.atk,max:m.max,hp:m.hp}))))`)"""]))
    print('monster      lv  atk     kills/10m food/10m  dmg-taken/10m')
    for m in mons:
        L=max(3,min(99,m['lv'])); t=m['tier']; me=METALS[t]
        eq={s:{'id':f'{me}_{n}','q':1} for s,n in [('head','full_helm'),('body','platebody'),('legs','platelegs'),('shield','kiteshield'),('weapon','sword')]}
        sk={k:XPT[L-1] for k in ['attack','strength','defence','vitality']}
        st={'skills':sk,'equip':eq,'bank':{FISHC[t]:500},'cb':{'hp':L},'loc':m.get('region','farms'),'view':'combat','tab':'skills','t':now-600000,'act':{'s':'combat','a':m['id']}}
        pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("localStorage.setItem('runestone-idle-v1',%s)"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500)
        r=pg.evaluate("(()=>{const S=RSD.S; return [S.kills[%s]||0, %d-(S.bank[%s]||0), !!S.act, RSD.ITEMS[%s]?1:0, Object.keys(S.equip).length]})()"%(json.dumps(m['id']),500,json.dumps(FISHC[t]),json.dumps(eq['body']['id'])))
        print(f"{m['id']:<16}{m['lv']:>3}  {m['atk']:<7} {r[0]:>5}     {r[1]:>5}   still fighting:{r[2]} gear-ok:{r[3]} eq:{r[4]} {errs[:1]}")
        pg.close()
