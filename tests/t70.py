import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':1366,'height':900}); E=[]; pg.on('pageerror',lambda x:E.append(str(x)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps({'t':now,'tab':'skills','view':'woodcutting','guide':{'i':0,'on':0}})))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(600); pg.evaluate("document.querySelector('.modal')?.remove()")
    print(pg.evaluate("[...document.querySelectorAll('[data-skill]')].map(b=>b.getAttribute('aria-label')).filter(x=>/Woodcut|Fletch|Invoc|Necro/.test(x)).join(' | ')"))
    print(pg.inner_text('#acts')[:120].replace('\n',' | '))
    for v in ['summoning','fletching']:
        pg.click(f'[data-skill={v}]'); pg.wait_for_timeout(300); print(v, pg.inner_text('#skh')[:60].replace('\n',' '))
    print(E)
