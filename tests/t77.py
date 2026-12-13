import json,time,re
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
XPT=json.loads(re.search(r"XPT=(\[[^\]]*\])",open('/tmp/cbal.py').read()).group(1))
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S;"+js+"})()")
E=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':1366,'height':900}); pg.on('pageerror',lambda x:E.append(str(x)[:200]))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps({'t':now,'guide':{'i':0,'on':0},'tab':'skills','view':'construction','skills':{'construction':XPT[60],'cooking':XPT[30]},'bank':{'plank_0':200,'plank_1':50,'plank_3':80,'linen':50},'built':{'hearth':1,'hearth_0_0':1,'hearth_1_0':1,'hearth_2_0':1,'hearth_0_1':1}})))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500); pg.evaluate("document.querySelector('.modal')?.remove()")
    pg.click('[data-grp="Kitchen"]'); pg.wait_for_timeout(300)
    print(pg.inner_text('.roomsum').replace('\n',' | ')); print('cards', pg.evaluate("[...document.querySelectorAll('#acts .act h3')].map(x=>x.textContent).join(', ')"))
    print(pg.inner_text('#acts .act')[:260].replace('\n',' | '))
    print('cooking speed perk', run(pg,"return [RSD.perk?RSD.perk('speed','cooking'):'n/a'].join()"))
    pg.hover('[data-skill=cooking]'); pg.wait_for_timeout(300); print(pg.inner_text('.tip')[-160:].replace('\n',' | '))
    pg.screenshot(path='/tmp/room.png', clip={'x':0,'y':150,'width':980,'height':330})
    pg.click('[data-rmroom]'); pg.wait_for_timeout(200); pg.click('[data-rmroom]'); pg.wait_for_timeout(300)
    print('removed', run(pg,"return JSON.stringify(S.built)"), pg.evaluate("[...document.querySelectorAll('#acts .act h3')].map(x=>x.textContent).join(', ')"))
    pg.click('[data-grp="Bunkhouse"]'); pg.wait_for_timeout(300); print(pg.inner_text('#acts')[:200].replace('\n',' | ')); print(E)
