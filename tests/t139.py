import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':800})
    pg=ctx.new_page(); pg.goto(U); pg.wait_for_timeout(300)
    order=json.loads(pg.evaluate("JSON.stringify(SKILL_ORDER)")); pg.close()
    st={'skills':{s:1500000 for s in order},'bank':{'pine_logs':200,'silverfry':100,'oak_logs':100},'seen':{'greywood':1,'saltmarsh':1},'t':int(time.time()*1000)}
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto(U); pg.wait_for_timeout(600)
    # generate many trails to check step variety and validity
    kinds={}; bad=0
    for t in range(5):
        for _ in range(40):
            pg.evaluate(f"delete RSD.S.clue[{t}]; RSD.clueStart({t})")
            c=pg.evaluate(f"JSON.stringify(RSD.S.clue[{t}])"); c=json.loads(c)
            for st in c['steps']: kinds[(t,st['k'])]=kinds.get((t,st['k']),0)+1
    print(sorted(kinds.items()))
    # complete a trail fully by simulating
    pg.evaluate("RSD.S.clue={}; RSD.clueStart(0)")
    for i in range(12):
        c=json.loads(pg.evaluate("JSON.stringify(RSD.S.clue[0]||null)"))
        if not c: break
        st=c['steps'][c['i']]; print('step',c['i'],st)
        if st['k']=='act': pg.evaluate(f"(()=>{{const a=SKILLS['{st['s']}'].actions.find(x=>x.id==='{st['a']}');for(let i=0;i<{st['need']};i++)RSD.clueAct('{st['s']}',a)}})()")
        elif st['k']=='kill': pg.evaluate(f"for(let i=0;i<{st['need']};i++){{RSD.S.clue[0].n++;}} ")  ; 
        if st['k']=='kill': pg.evaluate("RSD.S.clue[0].n=999; RSD.S.clue[0].i++; RSD.S.clue[0].n=0") 
        elif st['k'] in ('go','dig'): pg.evaluate(f"RSD.S.loc='{st['r']}';RSD.S.trav=null")
        if st['k']=='go': pg.wait_for_timeout(13000)
        if st['k']=='dig': pg.evaluate("RSD.S.view='journal';RSD.render()"); pg.click('[data-jtab=trails]'); pg.click('[data-clue="0"][data-cdo=dig]')
        if st['k']=='bring': pg.evaluate("RSD.S.view='journal';RSD.render()"); pg.click('[data-jtab=trails]'); pg.click('[data-clue="0"][data-cdo=bring]')
    print('casket', pg.evaluate("RSD.have('casket_0')"))
    pg.evaluate("RSD.S.bank.casket_3=5; for(let i=0;i<5;i++) RSD.openCasket('casket_3')")
    print([l for l in pg.inner_text('#log').split('\n') if 'casket' in l.lower()][-2:])
    pg.evaluate("RSD.S.view='journal';RSD.render()"); pg.click('[data-jtab=trails]'); pg.evaluate("RSD.clueStart(2)"); pg.evaluate("RSD.bumpVer();RSD.render()"); pg.wait_for_timeout(200)
    pg.screenshot(path='/tmp/trails.png')
    print('errors',errs[:3])
