import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); X=13034431
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    pg=b.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    sk={k:X for k in ['attack','strength','defence','vitality','ranged','magic','prayer','agility','dungeoneering']}
    s={'skills':sk,'bank':{'starfin':500},'equip':{'weapon':{'id':'celestium_sword','q':1},'body':{'id':'celestium_platebody','q':1}},'bar':['precision','brute'],'act':{'s':'dungeoneering','a':'delve11','p':0,'ph':'boss'},'bonfire':{'t':11,'left':99999,'full':99999},'view':'dungeoneering','tab':'skills','cb':{'hp':99,'style':'balanced'},'t':now}
    pg.add_init_script("localStorage.setItem('runestone-idle-v1',%s)"%json.dumps(json.dumps(s)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(300)
    for i in range(8):
        pg.wait_for_timeout(1500)
        print(pg.evaluate("(()=>{const S=RSD.S,bossAt=RSD.bossAt,offence=RSD.offence;return JSON.stringify([S.act&&S.act.ph, S.act&&S.act.foes&&S.act.foes.map(f=>[f.id,f.hp]), S.cb.hp, S.mine.stam, S.mine.rest, bossAt(11).hp, bossAt(11).max, offence().max])})()"))
    print(pg.inner_text('#log')[-600:].replace('\n',' | ')); print(errs)
