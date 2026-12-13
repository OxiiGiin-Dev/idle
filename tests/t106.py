import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    def page(st,vp={'width':1300,'height':900},mob=False,init=''):
        ctx=b.new_context(viewport=vp,is_mobile=mob,has_touch=mob); pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script(init+";if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(900); pg.evaluate("document.querySelector('.modal')?.remove()"); return pg
    st={'skills':{'woodcutting':XPT[98]*3,'mining':XPT[70],'fishing':XPT[20]},'bank':{'coins':5},'view':'scores','tab':'skills','t':now,'guide':{'i':0,'on':0}}
    pg=page(st); print('sub:', pg.inner_text('#vsub')); print(pg.inner_text('#vbody').replace('\n',' | ')[:420]); print('medals:', pg.inner_text('#hsmed'))
    pg.fill('#hsn','Oxi<>!'); pg.wait_for_timeout(200); print('name', pg.evaluate("RSD.S.opt.name"))
    pg.select_option('#hsb','woodcutting'); pg.wait_for_timeout(200); print('wc:', pg.inner_text('.hsrow').replace('\n',' | '), pg.evaluate("document.querySelector('.hsrow').className"), [pg.evaluate("document.querySelectorAll('.hsrow')[%d].className"%i) for i in (1,2,3)])
    pg.screenshot(path='/tmp/dv/hs.png')
    pg.select_option('#hsb','fishing'); pg.wait_for_timeout(200); print('fishing tail:', pg.inner_text('#vbody').replace('\n',' | ')[-260:]); print('nav:', pg.inner_text('[data-view=scores]').replace('\n',' ')); pg.close()
    pg=page(st,init="window.desktop={writeSave(){},name:'SteamGuy',version:'1'}"); pg.wait_for_timeout(3000); print('steam name:', pg.inner_text('.hsname')[:60]); pg.close()
    api="window.HISCORE_API={top:(b,n)=>Promise.resolve([{name:'Real One',score:b==='total'?900:5e6,xp:5e6},{name:'Real Two',score:b==='total'?10:10,xp:10}]),submit:(n,s)=>{window.__sub=[n,Object.keys(s).length]}}"
    pg=page(st,init=api); pg.wait_for_timeout(1500); print('remote:', pg.inner_text('#vbody').replace('\n',' | ')[:200], pg.evaluate("window.__sub"), pg.inner_text('#hsinfo')[:60]); pg.close()
    pg=page(st,{'width':390,'height':844},True); print('mobile overflow', pg.evaluate("[...document.querySelectorAll('#vbody *, #vtop *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).length")); pg.screenshot(path='/tmp/dv/hs_m.png'); pg.close()
print('errors',errs)
