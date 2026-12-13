import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for name,vp,mob,compact in (('desk',{'width':1300,'height':900},False,False),('compact',{'width':1300,'height':900},False,True),('mob',{'width':390,'height':844},True,False)):
        st={'t':now,'view':'summoning','tab':'skills','guide':{'i':0,'on':0},'skills':{'summoning':XPT[59]},'bank':{'gold_charm':5,'brittle_bones':10,'starlight_0':50},'opt':{'compact':compact}}
        ctx=b.new_context(viewport=vp,is_mobile=mob,has_touch=mob); pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("localStorage.setItem('runestone-idle-v1',%s)"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(700); pg.evaluate("document.querySelector('.modal')?.remove()")
        tabs=pg.eval_on_selector_all('#acts .gtabs button','els=>els.map(e=>e.textContent)')
        tot=0; bad=[]
        for t in tabs or [None]:
            if t: pg.evaluate("t=>[...document.querySelectorAll('#acts .gtabs button')].find(b=>b.textContent===t).click()", t); pg.wait_for_timeout(150)
            r=pg.evaluate("""()=>{const cards=[...document.querySelectorAll('#acts .act')];const duo=cards.filter(c=>c.querySelector('.pi.duo'));const bad=[];for(const c of cards){const cr=c.getBoundingClientRect();for(const el of c.querySelectorAll('*')){const r=el.getBoundingClientRect();if(r.width>0&&(r.right>cr.right+1||r.left<cr.left-1))bad.push(c.querySelector('h3').textContent+':'+(el.className||el.tagName));}
              const d=c.querySelector('.pi.duo');if(d){const h=c.querySelector('h3').getBoundingClientRect(),dr=d.getBoundingClientRect();if(h.left<dr.right-1&&h.top<dr.bottom-1&&h.bottom>dr.top+1)bad.push('overlap '+c.querySelector('h3').textContent);if(d.querySelectorAll('svg').length!==2)bad.push('svgs '+d.querySelectorAll('svg').length);}}
              return [cards.length,duo.length,[...new Set(bad)].slice(0,6)]}""")
            tot+=r[1]; bad+=r[2]
            if t==(tabs[0] if tabs else None): pg.screenshot(path=f'/tmp/dv/invoc_{name}.png')
        print(name,'tabs',tabs,'familiar cards',tot,'problems',bad)
        ctx.close()
print('errors',errs)
