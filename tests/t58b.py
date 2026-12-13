import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S;"+js+"})()")
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':1366,'height':900}); e=[]; pg.on('pageerror',lambda x:e.append(str(x)))
    sv={'t':now-3600e3,'tab':'skills','view':'woodcutting','guide':{'i':0,'on':0},'built':{'bunkhouse':1,'bunkhouse_0_0':1},'skills':{'woodcutting':101333},'bank':{'coins':100000,'bronze_axe':1},
      'wk':{'woodcutting':{'a':'pine_logs','on':1,'p':0,'made':0,'sp':10,'ha':5,'re':1,'tool':'iron_axe','kit':{}}}}
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(sv)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(1500)
    print(pg.inner_text('.modal')[:300].replace('\n',' | ') if pg.query_selector('.modal') else 'no modal')
    print(run(pg,"return JSON.stringify([S.wk, S.bank, S.box.woodcutting])"))
    pg.evaluate("document.querySelector('.modal')?.remove()")
    print(run(pg,"return TOOLS ? 1 : 0") if 0 else '')
    print(e)
