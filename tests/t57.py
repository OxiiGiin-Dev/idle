import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S;"+js+"})()")
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':1366,'height':900}); e=[]; pg.on('pageerror',lambda x:e.append(str(x)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps({'t':now,'tab':'bank','view':'fishing','guide':{'i':0,'on':0},'skills':{'fishing':101333},'bank':{'coins':100,'fishing_net':1,'harpoon':1,'bronze_axe':1}})))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500); pg.evaluate("document.querySelector('.modal')?.remove()")
    slots0=run(pg,"return Object.keys(S.bank).length")
    pg.click('[data-bank="fishing_net"]'); pg.wait_for_timeout(200)
    opts=pg.evaluate("[...document.querySelectorAll('.menu [data-mi]')].map(x=>x.textContent)"); print(opts)
    pg.click(f'.menu [data-mi="{[i for i,o in enumerate(opts) if o.startswith("Add to toolbelt")][0]}"]'); pg.wait_for_timeout(200)
    print('kit', run(pg,"return JSON.stringify([S.kit, S.bank.fishing_net||0])"), 'bank stacks', slots0, '->', run(pg,"return Object.keys(S.bank).length"))
    pg.click('[data-tab=gear]'); pg.wait_for_timeout(200)
    pg.hover('[data-kit="fishing_net"]'); pg.wait_for_timeout(300); print('tip', pg.inner_text('.tip').replace('\n',' | ')[:220])
    pg.wait_for_timeout(300); pg.screenshot(path='/tmp/belt.png')
    # can still fish Shallows with net on the belt
    pg.click('[data-grp="Shallows (net)"]') if pg.query_selector('[data-grp="Shallows (net)"]') else None
    pg.click('[data-act=silverfry]', force=True); pg.wait_for_timeout(3500)
    print('fishing', run(pg,"return JSON.stringify([S.act && S.act.a, S.bank.raw_silverfry||0])"))
    pg.reload(); pg.wait_for_timeout(500); print('persist', run(pg,"return JSON.stringify(S.kit)"))
    pg.click('[data-tab=gear]'); pg.click('[data-kit="fishing_net"]'); pg.wait_for_timeout(200); pg.click('.menu [data-mi="0"]'); pg.wait_for_timeout(200)
    print('taken off', run(pg,"return JSON.stringify([S.kit, S.bank.fishing_net])")); print(e)
