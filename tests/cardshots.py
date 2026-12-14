import json,time,sys
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); W,H=map(int,sys.argv[1].split('x')); tag=sys.argv[2]; views=sys.argv[3].split(',')
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':W,'height':H})
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(600)
    order=json.loads(pg.evaluate("JSON.stringify(SKILL_ORDER.filter(k=>SKILLS[k]))"))
    st={'t':now,'skills':{k:(int(sys.argv[4]) if len(sys.argv)>4 else 1300000) for k in order},'bank':{'coins':9e9},'guide':{'i':0,'on':0},'tab':'skills','view':'woodcutting'}
    pg.close(); pg=b.new_page(viewport={'width':W,'height':H}); pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st))); pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(900); pg.evaluate("document.querySelectorAll('.modal').forEach(e=>e.remove())")
    for v in views:
        k,_,g=v.partition('#')
        pg.evaluate(f"document.querySelector('[data-skill={k}]').click()"); pg.wait_for_timeout(300)
        if g: pg.evaluate(f"document.querySelectorAll('[data-grp]')[{g}]?.click()"); pg.wait_for_timeout(200)
        pg.evaluate("document.getElementById('acts').scrollIntoView()"); pg.wait_for_timeout(100)
        pg.screenshot(path=f'/tmp/dv/card_{tag}_{v.replace("#","_")}.png')
