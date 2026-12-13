import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':1366,'height':900}); E=[]; pg.on('pageerror',lambda x:E.append(str(x))); pg.on('console',lambda m:E.append(m.text) if m.type=='error' else None)
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps({'t':now,'tab':'skills','view':'workers','guide':{'i':0,'on':0},'skills':{'cooking':5000},'bank':{'coins':1000},'wk':{'cooking':{'a':'','on':0},'woodcutting':{'a':'pine_logs','on':0}}})))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(800); pg.evaluate("document.querySelector('.modal')?.remove()")
    print(pg.evaluate("document.getElementById('vbody') && document.getElementById('vbody').innerHTML.slice(0,300)"))
    print(pg.evaluate("(()=>{try{return RSD.S.view}catch(e){return String(e)}})()"))
    print(E)
