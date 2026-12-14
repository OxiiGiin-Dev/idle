import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':1280,'height':720})
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(600)
    order=json.loads(pg.evaluate("JSON.stringify(SKILL_ORDER.filter(k=>SKILLS[k]))")); pg.close()
    st={'t':now,'skills':{k:1300000 for k in order},'guide':{'i':0,'on':0},'tab':'skills','view':'woodcutting'}
    pg=b.new_page(viewport={'width':1280,'height':720}); pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(900)
    for k in order:
        pg.evaluate(f"document.querySelector('[data-skill={k}]')?.click()"); pg.wait_for_timeout(250)
        print(f"{k:13}", pg.evaluate("RSD.S.view"), '| toolbar:', pg.evaluate("document.getElementById('atools')?[...document.querySelectorAll('#atools input,#atools button')].map(b=>b.tagName==='INPUT'?'search':b.innerText.replace(/\\s+/g,' ')).join(', '):'NONE'"), '| head:', pg.evaluate("[...document.querySelectorAll('#skh button, .skh button')].map(b=>b.innerText.replace(/\\s+/g,' ')).join(', ')"), '| upgui:', pg.evaluate("[...document.querySelectorAll('[data-do=upgui]')].map(b=>b.innerText.replace(/\\s+/g,' ').slice(0,40)).join(', ')"))
