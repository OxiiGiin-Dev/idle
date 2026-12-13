import json,time,re
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
XPT=json.loads(re.search(r"XPT=(\[[^\]]*\])",open('/tmp/cbal.py').read()).group(1))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':1366,'height':900}); E=[]; pg.on('pageerror',lambda x:E.append(str(x)))
    sk={k:XPT[44] for k in ['attack','strength','defence','vitality','prayer','agility','woodcutting','smithing','farming','thieving','cooking']}
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps({'t':now,'tab':'skills','view':'woodcutting','guide':{'i':0,'on':0},'skills':sk,'loc':'greywood','equip':{'weapon':{'id':'iron_sword','q':1}},'wk':{'woodcutting':{'en':{},'on':0}}})))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(600); pg.evaluate("document.querySelector('.modal')?.remove()")
    for s in ['attack','strength','prayer','agility','woodcutting','smithing','farming','thieving']:
        pg.hover(f'[data-skill={s}]'); pg.wait_for_timeout(350); print(s,'::', pg.inner_text('.tip').replace('\n',' | ')[:600]); print()
        if s=='woodcutting': pg.screenshot(path='/tmp/sktip.png')
    print(E)
