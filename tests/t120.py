# full-window layout at several desktop sizes: no clipping or sideways overflow, panels reach the window edges
import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); errs=[]
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
st={'skills':{k:XPT[40] for k in ('woodcutting','attack','strength','defence','fishing','mining')},'mig22':1,'view':'woodcutting','tab':'skills','t':now,'guide':{'i':0,'on':0},'act':{'s':'woodcutting','a':'pine_logs'}}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for w,h in ((1280,800),(1920,1000),(2560,1340),(3440,1400),(390,844)):
        pg=b.new_page(viewport={'width':w,'height':h}); pg.on('pageerror',lambda e:errs.append(str(e)[:150]))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(1200); pg.evaluate("document.querySelectorAll('.modal').forEach(e=>e.remove())")
        r=pg.evaluate("""(()=>{const q=s=>{const e=document.querySelector(s);if(!e)return null;const r=e.getBoundingClientRect();return [Math.round(r.left),Math.round(r.right),Math.round(r.width)]};
          const over=[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.right>innerWidth+1}).length;
          const cols=getComputedStyle(document.querySelector('#acts')||document.body).gridTemplateColumns.split(' ').length;
          return {stage:q('.stage'),side:q('.side'),chat:q('.chat'),over,cols,font:getComputedStyle(document.body).fontFamily.slice(0,40),fs:getComputedStyle(document.body).fontSize,sx:document.documentElement.scrollWidth>innerWidth}})()""")
        print(w,'x',h,r); pg.screenshot(path=f'/tmp/dv/fs_{w}.png'); pg.close()
print('errors',errs)
