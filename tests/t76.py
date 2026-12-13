import json,time,re
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
XPT=json.loads(re.search(r"XPT=(\[[^\]]*\])",open('/tmp/cbal.py').read()).group(1))
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S;"+js+"})()")
E=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for L in [1,60,95]:
        pg=b.new_page(viewport={'width':1366,'height':900}); pg.on('pageerror',lambda x:E.append(str(x)[:200]))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(300)
        ps=pg.evaluate("Object.keys(RSD.ITEMS).filter(i=>RSD.ITEMS[i].fam).sort((a,b)=>RSD.ITEMS[a].fam.lv-RSD.ITEMS[b].fam.lv).slice(0,4)")
        sv={'t':now,'guide':{'i':0,'on':0},'tab':'bank','view':'combat','skills':{'summoning':XPT[L-1]+ (50 if L==1 else 0)},'bank':{k:3 for k in ps},'fam':{'id':ps[0],'left':900}}
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(sv)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500); pg.evaluate("document.querySelector('.modal')?.remove()")
        r=[]
        for k in ps[1:]:
            pg.evaluate("document.querySelector('.menu')?.remove()"); pg.click(f'[data-bank="{k}"]'); pg.wait_for_timeout(150); o=pg.evaluate("[...document.querySelectorAll('.menu [data-mi]')].map(x=>x.textContent)")
            i=[i for i,x in enumerate(o) if x.startswith('Summon')]
            if i: pg.click('.menu [data-mi="%d"]'%i[0]); pg.wait_for_timeout(150)
        print('level',L,'fams',run(pg,"return S.fams.map(x=>x.id).join()"), '|', pg.inner_text('.pslots'), '|', run(pg,"return RSD.S.fams.length")); 
        if L==95: pg.click('[data-famdismiss]'); pg.wait_for_timeout(200); print('dismissed ->', run(pg,"return S.fams.length")); pg.screenshot(path='/tmp/party3.png', clip={'x':0,'y':200,'width':980,'height':260})
        pg.close()
    print(E)
