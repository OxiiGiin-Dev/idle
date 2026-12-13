import json,time,re
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
XPT=json.loads(re.search(r"XPT=(\[[^\]]*\])",open('/tmp/cbal.py').read()).group(1))
L=70
cases=[('shortbow','ranged',{'weapon':'bow_6','ammo':'duskiron_arrow'}),('longbow','ranged',{'weapon':'longbow_6','ammo':'duskiron_arrow'}),
       ('staff','magic',{'weapon':'staff_6'}),('wand+orb','magic',{'weapon':'wand_6','shield':'orb_6'}),('wand','magic',{'weapon':'wand_6'})]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx=b.new_context()
    spell=None
    for mon in ['troll','ogre','grave_knight']:
        row=[]
        for name,sty,w in cases:
            eq={s:{'id':i,'q':(5000 if s=='ammo' else 1)} for s,i in w.items()}
            sk={k:XPT[L-1] for k in ['ranged','magic','defence','vitality']}
            pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
            st={'skills':sk,'equip':eq,'bank':{'bladefin':500,'cosmic_rune':0},'cb':{'hp':L},'view':'combat','tab':'skills','t':now-600000,'act':{'s':'combat','a':mon},'guide':{'i':0,'on':0}}
            if sty=='magic':
                pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(300)
                sp=pg.evaluate("(()=>{const s=SPELLS.filter(x=>x.lv<=70).pop(); return [s.id, s.runes]})()")
                st['cb']['spell']=sp[0]; st['bank'].update({k:v*5000 for k,v in sp[1].items()})
            pg.add_init_script("if(!sessionStorage.y){sessionStorage.y=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
            pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(600)
            r=pg.evaluate("(()=>{const S=RSD.S; return [S.kills[%s]||0, 500-(S.bank.bladefin||0), S.cb.spell]})()"%json.dumps(mon))
            row.append(f"{name}:{r[0]}k/{r[1]}f")
            if errs: print(errs[:1])
            pg.close()
        print(f"{mon:<13}", '  '.join(row))
