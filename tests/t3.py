import json
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx=b.new_context(viewport={'width':1280,'height':900})
    pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(U); pg.wait_for_timeout(300)
    meta=pg.evaluate("JSON.stringify({o:SKILL_ORDER,a:Object.fromEntries(SKILL_ORDER.map(k=>[k,SKILLS[k].actions.map(a=>a.id)])),items:Object.keys(ITEMS)})")
    meta=json.loads(meta); pg.close()
    for k in meta['o']:
        acts=meta['a'][k]
        if not acts: continue
        for a in [acts[0], acts[len(acts)//2], acts[-1]]:
            st={'v':2,'skills':{s:13100000 if s==k else 0 for s in meta['o']},'bankX':100,'bank':{i:50 if (i.endswith(('_p1','_p2','_p3')) or 'crown' in i or 'lens' in i or 'rod' in i) else 5000 for i in meta['items']},'act':{'s':k,'a':a,'p':0},'bonfire':{'t':11,'left':99999},'view':k,'tab':'skills','opt':{'autoBank':True},'t':0}
            import time; st['t']=int(time.time()*1000)-600000
            pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
            pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
            pg.goto(U); pg.wait_for_timeout(250)
            m=pg.inner_text('.modal').replace('\n',' ')[:160] if pg.query_selector('.modal') else 'NO MODAL'
            print(k,a,'|',m)
            if a==acts[-1] and k in('smithing','thieving','crafting') and pg.query_selector('.modal'): pg.click('[data-do=closemodal]'); pg.screenshot(path=f'/tmp/s_{k}.png')
            pg.close()
    print('errors',errs)
