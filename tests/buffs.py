import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
XPT=json.loads(__import__('re').search(r"XPT=(\[[^\]]*\])",open('/tmp/cbal.py').read()).group(1))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':1000})
    pg=ctx.new_page(); pg.goto(U); pg.wait_for_timeout(300)
    meta=json.loads(pg.evaluate("JSON.stringify({o:SKILL_ORDER,items:Object.keys(ITEMS)})")); pg.close()
    bank={i:50 for i in meta['items'] if i.startswith(('potion_','incense_','pouch_','grace_mark'))}; bank['grace_mark']=500
    st={'skills':{s:XPT[59] for s in meta['o']},'bank':bank,'t':int(time.time()*1000)}
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto(U); pg.wait_for_timeout(600)
    M="""(()=>{const S=RSD.S, x0=S.skills.woodcutting; RSD.gainXp('woodcutting',1000); const xg=S.skills.woodcutting-x0; S.skills.woodcutting=x0;
      return {spd:+RSD.speedOf('woodcutting').toFixed(3), xp:xg, rare:+RSD.buff('rare').toFixed(3), acc:+RSD.buff('acc').toFixed(3), def:+RSD.buff('def').toFixed(3), dr:+RSD.buff('dr').toFixed(3)}})()"""
    base=pg.evaluate(M); print('base',base)
    def step(label, js):
        before=pg.evaluate(M); r=pg.evaluate(js); after=pg.evaluate(M)
        d={k:round(after[k]-before[k],3) for k in after if after[k]!=before[k]}
        print(f'{label:28s} {d}  {r if r else ""}')
    for i in [1,2,3,5,6,7,11]: step(f'potion_{i}', f"RSD.drink('potion_{i}')")
    for i in range(0,12,1): step(f'incense_{i}', f"RSD.lightIncense('incense_{i}')")
    for k in ['second_wind','keen_eye','scholar','grip']: step(f'grace {k}', f"(()=>{{RSD.S.gm.bought={{}};const o=RSD.S.gm; o.on['{k}']=Date.now()+60e3; return ''}})()")
    step('pouch_10 (Gilded fox)', "RSD.summon('pouch_10')")
    step('pouch_8 (Grove dryad, wc)', "RSD.summon('pouch_8')")
    print('total vs base', pg.evaluate(M))
    # expiry: run ticks
    pg.evaluate("RSD.S.gm.on.grip=Date.now()-1; for(let i=0;i<7000;i++) RSD.step()")
    print('after 7000 ticks', pg.evaluate(M), 'buffs', pg.evaluate("JSON.stringify([RSD.S.buffs, RSD.S.inc, RSD.S.gm.on, RSD.S.fams.map(f=>f.id)])"))
    print('errors',errs[:3])
