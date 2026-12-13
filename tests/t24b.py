import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    pg=b.new_page()
    sk={k:400000 for k in ['attack','strength','defence','vitality','ranged','magic','prayer','agility']}
    s={'skills':sk,'bank':{'starfin':200},'view':'combat','tab':'skills','cb':{'hp':60,'style':'balanced'},'t':now}
    pg.add_init_script("localStorage.setItem('runestone-idle-v1',%s)"%json.dumps(json.dumps(s)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500)
    print(pg.evaluate("document.querySelectorAll('[data-mon]').length"), pg.inner_text('body')[:200].replace('\n',' '))
    print(pg.evaluate("[...document.querySelectorAll('.modal')].map(x=>x.innerText.slice(0,200))"))
