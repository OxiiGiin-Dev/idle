import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
XP=13034431
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1600,'height':900})
    pg=ctx.new_page(); pg.goto(U); pg.wait_for_timeout(300)
    meta=json.loads(pg.evaluate("JSON.stringify({o:SKILL_ORDER,items:Object.keys(ITEMS)})")); pg.close()
    st={'skills':{s:XP for s in meta['o']},'bank':{i:5000 for i in meta['items'] if not i.startswith('dev_')},'t':int(time.time()*1000)-12*3600e3,'act':{'s':'woodcutting','a':'pine_logs','p':0}}
    print('items',len(meta['items']),'save kB',len(json.dumps(st))//1024)
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    t0=time.time(); pg.goto(U); pg.wait_for_load_state('load'); print('load+12h offline catch-up s', round(time.time()-t0,2))
    pg.wait_for_timeout(1500)
    if pg.query_selector('.modal [data-do=closemodal]'): pg.click('.modal [data-do=closemodal]')
    print('saved kB', pg.evaluate("Math.round(localStorage.getItem('runestone-idle-v1').length/1024)"))
    # render cost by view
    views=['woodcutting','smithing','construction','crafting','invention','combat','farming','journal','market','workers','sailing','archaeology']
    for v in views:
        ms=pg.evaluate(f"""(()=>{{ RSD.S.view='{v}'; const t=performance.now(); for(let i=0;i<10;i++){{ RSD.bumpVer(); RSD.render(); }} return (performance.now()-t)/10; }})()""")
        print(f'render {v:12s} {ms:6.1f} ms')
    # tick cost
    print('step ms', pg.evaluate("(()=>{RSD.S.view='woodcutting';RSD.render();const t=performance.now();for(let i=0;i<500;i++)RSD.step();return ((performance.now()-t)/500).toFixed(3)})()"))
    # frame budget over 5s
    pg.evaluate("window.__f=[];(function f(t){window.__f.push(t);if(window.__f.length<400)requestAnimationFrame(f)})(performance.now())"); pg.wait_for_timeout(7000)
    fr=pg.evaluate("window.__f.slice(1).map((t,i)=>t-window.__f[i])"); fr.sort()
    print('frames', len(fr), 'p50 %.1f p95 %.1f max %.1f ms'%(fr[len(fr)//2], fr[int(len(fr)*.95)], fr[-1]))
    print('heap MB', pg.evaluate("performance.memory?Math.round(performance.memory.usedJSHeapSize/1e6):-1"), 'DOM nodes', pg.evaluate("document.getElementsByTagName('*').length"))
    print('save ms', pg.evaluate("(()=>{const t=performance.now();for(let i=0;i<20;i++)RSD.save();return ((performance.now()-t)/20).toFixed(1)})()"))
    print('errors',errs[:3])
