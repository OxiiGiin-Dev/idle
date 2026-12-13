import json,time,re
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
XPT=json.loads(re.search(r"XPT=(\[[^\]]*\])",open('/tmp/cbal.py').read()).group(1))
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S;"+js+"})()")
E=[]
def go(b,sv):
    pg=b.new_page(viewport={'width':1366,'height':900}); pg.on('pageerror',lambda x:E.append(str(x)[:300]))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(sv)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(900); return pg
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    L=45
    pg=go(b,{'t':now,'guide':{'i':0,'on':0},'tab':'skills','view':'hunter','skills':{'hunter':XPT[L-1]},'bank':{'bait_worms':20,'turnip':5,'honeycomb':3},'belt':{'hunter':'elm_trap'}})
    pg.evaluate("document.querySelector('.modal')?.remove()")
    print('belt', run(pg,"return S.belt.hunter"))
    pg.click('[data-grp="Trap line"]'); pg.wait_for_timeout(300)
    print(pg.inner_text('#acts')[:500].replace('\n',' | '))
    pg.click('[data-trapbait=worms]'); pg.click('[data-trap="0"]'); pg.wait_for_timeout(200)
    o=pg.evaluate("[...document.querySelectorAll('.menu [data-mi]')].map(x=>x.textContent)"); print(o)
    pg.click('.menu [data-mi="0"]'); pg.wait_for_timeout(300)
    pg.click('[data-trapstyle=deadfall]'); pg.click('[data-trap="1"]'); pg.wait_for_timeout(200); pg.click('.menu [data-mi="1"]'); pg.wait_for_timeout(300)
    print('set', run(pg,"return JSON.stringify([S.trap, S.bank.bait_worms])"))
    run(pg,"for (const k in S.trap.t){S.trap.t[k].at-=3600e3; S.trap.t[k].r=Date.now()-1000;} return 1"); pg.wait_for_timeout(1500)
    print('sprung', run(pg,"return JSON.stringify(Object.values(S.trap.t).map(x=>[x.b,x.st,x.n]))")); pg.screenshot(path='/tmp/traps.png', clip={'x':0,'y':120,'width':980,'height':460})
    xp0=run(pg,"return S.skills.hunter"); pg.click('[data-do=trapall]'); pg.wait_for_timeout(400)
    print('checked: xp +', run(pg,"return Math.round(S.skills.hunter-%s)"%xp0), run(pg,"return JSON.stringify([Object.values(S.trap.t).map(x=>[x.b,x.st]), S.box.hunter||{}, Object.keys(S.bank)])")[:300])
    pg.close()
    # passive hour with nobody checking, then with worker
    for wk in [False, True]:
        sv={'t':now-6*3600e3,'guide':{'i':0,'on':0},'tab':'skills','view':'hunter','skills':{'hunter':XPT[L-1]},'belt':{'hunter':'elm_trap'},'built':{'bunkhouse':1},'bankX':30,
            'trap':{'style':'cage','bait':'none','t':{str(i):{'b':'deer','at':now-6*3600e3,'r':now-6*3600e3+60e3,'st':'set','style':'cage','bait':'none'} for i in range(3)}}}
        if wk: sv['wk']={'hunter':{'en':{'rabbit':1},'on':1,'tool':'pine_trap','since':now-6*3600e3}}
        pg=go(b,sv); print('6h away, worker' if wk else '6h away, no worker', run(pg,"return JSON.stringify([Object.values(S.trap.t).map(x=>[x.st,x.n]), S.bank.deer_hide||0, (S.box.hunter||{}).deer_hide||0, Math.round(S.skills.hunter-%d), S.wk.hunter&&S.wk.hunter.made])"%XPT[L-1])); pg.close()
    print(E)
