import json,time,re
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
XPT=json.loads(re.search(r"XPT=(\[[^\]]*\])",open('/tmp/cbal.py').read()).group(1))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for w in [1330,390]:
        pg=b.new_page(viewport={'width':w,'height':800})
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps({'t':now,'guide':{'i':0,'on':0},'tab':'skills','view':'woodcutting','skills':{'woodcutting':XPT[98]},'up':{'box_woodcutting':6},'box':{'woodcutting':{'pine_logs':123456}}})))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500); pg.evaluate("document.querySelector('.modal')?.remove()")
        if pg.query_selector('[data-do=upgui]'): pg.click('[data-do=upgui]'); pg.wait_for_timeout(300)
        print(w, pg.evaluate("""(()=>{const out=[]; for (const h of document.querySelectorAll('.hp')) { const b=h.querySelector('b'); if(!b) continue; const r=b.getBoundingClientRect(), pr=h.parentElement.getBoundingClientRect(); out.push(b.textContent+' right='+Math.round(r.right)+' parentRight='+Math.round(pr.right)+(r.right>pr.right+1||b.scrollWidth>b.clientWidth+1?' OVERFLOW':'')) } return out.join(' ; ')})()"""))
        pg.close()
