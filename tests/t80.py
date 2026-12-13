import json,time,re
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
XPT=json.loads(re.search(r"XPT=(\[[^\]]*\])",open('/tmp/cbal.py').read()).group(1))
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S;"+js+"})()")
E=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for at,ch in [(70,5000),(35,5000),(10,5000),(35,0)]:
        pg=b.new_page(viewport={'width':1366,'height':900}); pg.on('pageerror',lambda x:E.append(str(x)[:200]))
        sv={'t':now-600e3,'guide':{'i':0,'on':0},'tab':'skills','view':'smithing','skills':{'smithing':XPT[20]},'bank':{'copper_ore':9000,'tin_ore':9000,'charcoal':ch},'bankX':50,'heat':{'v':100,'at':at},'act':{'s':'smithing','a':'bronze_bar','p':0},'box':{'smithing':{'pine_logs':40}}}
        if not ch: del sv['bank']['charcoal']
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(sv)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(900)
        m=pg.inner_text('.modal')[:260].replace('\n',' | ') if pg.query_selector('.modal') else ''
        r=run(pg,"return [9000-(S.bank.copper_ore||0), %d-(S.bank.charcoal||0), JSON.stringify(S.box.smithing.pine_logs)]"%ch)
        print(f'reheat<{at} charcoal {ch}: bars/10min {r[0]} (strikes/tick {r[0]*4/1000:.2f}), charcoal used {r[1]}, old logs kept {r[2]}', '|', m[-90:])
        if at==35 and ch: pg.evaluate("document.querySelector('.modal')?.remove()"); pg.wait_for_timeout(800); print(pg.inner_text('#mineui').replace('\n',' | ')[:520]); pg.screenshot(path='/tmp/forge.png', clip={'x':0,'y':150,'width':980,'height':200})
        pg.close()
    print(E)
