import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':1000})
    pg=ctx.new_page(); pg.goto(U); pg.wait_for_timeout(300)
    meta=json.loads(pg.evaluate("JSON.stringify({o:SKILL_ORDER})")); pg.close()
    sk={s:1154 for s in meta['o']}; sk['vitality']=13034431
    st={'skills':sk,'bank':{'potion_10':5,'potion_0':5},'t':int(time.time()*1000)}
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto(U); pg.wait_for_timeout(600)
    pg.evaluate('RSD.S.opt.autoPotC=0')
    for mon in ['shambler','hound']:
        pg.evaluate(f"RSD.S.trav=null; RSD.S.loc=MONSTERS.find(m=>m.id=='{mon}').region||RSD.S.loc"); pg.evaluate(f"RSD.fight('{mon}')"); print(pg.inner_text('#log')[-150:].replace(chr(10),' | '), pg.evaluate('JSON.stringify(RSD.S.act)'))
        r=pg.evaluate("(()=>{let seen={},hpMin=1e9;for(let i=0;i<4000&&RSD.S.act;i++){if(RSD.S.cb.hp<60)RSD.S.cb.hp=99;RSD.step();const d=RSD.S.cb.dots||{};for(const k in d)seen[k]=Math.max(seen[k]||0,d[k].st||1);hpMin=Math.min(hpMin,RSD.S.cb.hp);}return JSON.stringify({seen,hpMin,act:!!RSD.S.act})})()")
        print(mon,'no potion',r)
        pg.evaluate("RSD.S.cb.hp=99;RSD.S.cb.dots={}"); pg.evaluate(f"RSD.drink('potion_10'); RSD.fight('{mon}')")
        r=pg.evaluate("(()=>{let seen={};for(let i=0;i<450&&RSD.S.act;i++){if(RSD.S.cb.hp<60)RSD.S.cb.hp=99;RSD.step();const d=RSD.S.cb.dots||{};for(const k in d)seen[k]=1;}return JSON.stringify(seen)})()")
        print(mon,'with immunity potion',r, pg.evaluate("JSON.stringify([RSD.S.buffs, RSD.S.bank.potion_10])"))
        pg.evaluate("RSD.S.buffs={};RSD.S.cb.hp=99;RSD.S.cb.dots={}")
    print('errors',errs[:3])
