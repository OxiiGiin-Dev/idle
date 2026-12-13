import json,time,re
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
XPT=json.loads(re.search(r"XPT=(\[[^\]]*\])",open('/tmp/cbal.py').read()).group(1))
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S;"+js+"})()")
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True); E=[]; pg.on('pageerror',lambda x:E.append(str(x)))
    sk={k:XPT[59] for k in ['attack','strength','defence','vitality','prayer']}
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps({'t':now,'tab':'skills','view':'combat','guide':{'i':0,'on':0},'skills':sk,'cb':{'hp':60},'pray':{'pp':100},'bank':{'bladefin':50},'act':{'s':'combat','a':'troll'},'equip':{'weapon':{'id':'iron_sword','q':1}}})))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(800); pg.evaluate("document.querySelector('.modal')?.remove()")
    pg.evaluate("document.querySelector('[data-do=cbtab][data-k=opt]')&&document.querySelector('[data-do=cbtab][data-k=opt]').click()"); pg.wait_for_timeout(250)
    print('prayers shown', pg.evaluate("[...document.querySelectorAll('[data-cpray]')].map(b=>b.dataset.cpray).join(',')"))
    # hold chivalry on for 30 ticks: drains
    pp0=run(pg,"return S.pray.pp"); pg.tap('[data-cpray=chivalry]'); pg.wait_for_timeout(18000)
    held=run(pg,"return [S.pray.pp, S.pray.on.join()]"); print('held 30 ticks', pp0, '->', held)
    pg.tap('[data-cpray=chivalry]'); pg.wait_for_timeout(300)
    # flick: on right after a tick, off before the next one ends... simulate: toggle on/off every tick via JS hooked to tick count
    pp1=run(pg,"return S.pray.pp")
    pg.evaluate("""()=>{ let last=-1; window.__fl=setInterval(()=>{ const P=RSD.S.pray; /* flick: switch on, and off ~0.55s later */ 
      document.querySelector('[data-cpray=chivalry]') && document.querySelector('[data-cpray=chivalry]').click(); setTimeout(()=>{ const b=document.querySelector('[data-cpray=chivalry]'); if (RSD.S.pray.on.includes('chivalry') && b) b.click(); }, 560); }, 600); }""")
    pg.wait_for_timeout(18000)
    pg.evaluate("clearInterval(window.__fl)")
    print('flicked 30 ticks', pp1, '->', run(pg,"return S.pray.pp"))
    pg.screenshot(path='/tmp/cpray.png')
    print(E)
