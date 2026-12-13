import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
XPT=json.loads(open('/tmp/xpt.json').read()) if False else None
import re
src=open('/tmp/cbal.py').read(); XPT=json.loads(re.search(r"XPT=(\[[^\]]*\])",src).group(1))
L=70; me='duskiron'; t=6
cases=[('sword',{'weapon':f'{me}_sword','shield':f'{me}_kiteshield'}),('dagger',{'weapon':f'{me}_dagger','shield':f'{me}_kiteshield'}),('scimitar',{'weapon':f'{me}_scimitar','shield':f'{me}_kiteshield'}),
 ('mace',{'weapon':f'{me}_mace','shield':f'{me}_kiteshield'}),('spear',{'weapon':f'{me}_spear'}),('warhammer',{'weapon':f'{me}_warhammer'}),
 ('dual sword',{'weapon':f'{me}_sword','shield':f'{me}_sword'}),('dual scim',{'weapon':f'{me}_scimitar','shield':f'{me}_scimitar'})]
mons=['troll','grave_knight','ogre','wraith']
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx=b.new_context()
    for spec in [True]:
      print('auto-special', spec)
      for mon in mons:
        row=[]
        for name,w in cases:
            eq={s:{'id':f'{me}_{n}','q':1} for s,n in [('head','full_helm'),('body','platebody'),('legs','platelegs')]}
            for s,i in w.items(): eq[s]={'id':i,'q':1}
            sk={k:XPT[L-1] for k in ['attack','strength','defence','vitality']}
            st={'skills':sk,'equip':eq,'bank':{'bladefin':500},'cb':{'hp':L},'view':'combat','tab':'skills','t':now-600000,'act':{'s':'combat','a':mon},'opt':{'autoSpec':spec},'guide':{'i':0,'on':0}}
            pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
            pg.add_init_script("localStorage.setItem('runestone-idle-v1',%s); window.RSD_ = 1"%json.dumps(json.dumps(st)))
            pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500)
            r=pg.evaluate("(()=>{const S=RSD.S; return [S.kills[%s]||0, 500-(S.bank.bladefin||0)]})()"%json.dumps(mon))
            row.append(f"{name}:{r[0]}k/{r[1]}f")
            if errs: print(errs[:1])
            pg.close()
        print(f"{mon:<13}", '  '.join(row))
