import json,time,re
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
XPT=json.loads(re.search(r"XPT=(\[[^\]]*\])",open('/tmp/cbal.py').read()).group(1))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required'])
    pg=b.new_page(viewport={'width':1366,'height':900}); E=[]; pg.on('pageerror',lambda x:E.append(str(x)+' @ '+(x.stack or '')[:300]))
    # count audio nodes started, to prove sounds actually play
    pg.add_init_script("""(()=>{const O=window.AudioContext; window.__n={osc:0,src:0}; window.AudioContext=function(){const ac=new O(); const co=ac.createOscillator.bind(ac), cb=ac.createBufferSource.bind(ac); ac.createOscillator=()=>{__n.osc++; return co()}; ac.createBufferSource=()=>{__n.src++; return cb()}; return ac;};})()""")
    sk={k:XPT[59] for k in ['attack','strength','defence','vitality','woodcutting','smithing']}
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps({'t':now,'tab':'skills','view':'woodcutting','guide':{'i':0,'on':0},'skills':sk,'cb':{'hp':60},'bank':{'bladefin':50,'copper_ore':20,'tin_ore':20},'opt':{'sound':1,'music':0,'sfx':.6}})))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(600); pg.evaluate("document.querySelector('.modal')?.remove()")
    pg.mouse.click(5,5)
    def cnt(): return pg.evaluate("JSON.stringify(__n)")
    pg.click('[data-act=pine_logs]'); pg.wait_for_timeout(4000); print('woodcutting', cnt())
    pg.click('[data-skill=smithing]'); pg.wait_for_timeout(200); pg.click('[data-act=bronze_bar]', force=True); pg.wait_for_timeout(4000); print('smithing', cnt())
    pg.click('[data-skill=attack]'); pg.wait_for_timeout(200)
    mb=pg.query_selector('[data-mon="cow"]'); 
    if mb: mb.click()
    pg.wait_for_timeout(5000); print('combat', cnt(), pg.evaluate("RSD.S.kills.cow||0"))
    print(E)
