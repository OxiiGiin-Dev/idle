import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required'])
    pg=b.new_page(viewport={'width':1366,'height':900}); E=[]; pg.on('pageerror',lambda x:E.append(str(x)))
    pg.add_init_script("""(()=>{const O=window.AudioContext; window.__n=0; window.AudioContext=function(){const ac=new O(); const co=ac.createOscillator.bind(ac); ac.createOscillator=()=>{__n++; return co()}; return ac;};})()""")
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps({'t':now,'tab':'options','view':'woodcutting','guide':{'i':0,'on':0},'opt':{'sound':1,'music':0}})))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(600); pg.evaluate("document.querySelector('.modal')?.remove()")
    opts=pg.evaluate("[...document.querySelectorAll('#sndpick option')].map(o=>o.value)"); print(len(opts), opts[:8])
    bad=[]
    for v in opts:
        n0=pg.evaluate("__n"); pg.select_option('#sndpick', v); pg.click('[data-do=sndplay]'); pg.wait_for_timeout(60)
        if pg.evaluate("__n")==n0 and not v.startswith(('voice','skill:agility','skill:sailing','skill:cooking','skill:archaeology','eat','skill:fishing')): bad.append(v)
    print('silent?', bad); print(E)
