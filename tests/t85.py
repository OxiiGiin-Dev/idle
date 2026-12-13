import json,time,re
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
XPT=json.loads(re.search(r"XPT=(\[[^\]]*\])",open('/tmp/cbal.py').read()).group(1))
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S;"+js+"})()")
E=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for aid,L in [('c0',1),('c0',9),('c0',17),('c2',18),('c2',27),('c5',45),('c5',61),('c11',99),('roof2',40)]:
        pg=b.new_page(viewport={'width':1366,'height':900}); pg.on('pageerror',lambda x:E.append(str(x)[:300]))
        sv={'t':now-3600e3,'guide':{'i':0,'on':0},'tab':'skills','view':'agility','skills':{'agility':XPT[L-1]},'act':{'s':'agility','a':aid}}
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(sv)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(900)
        r=run(pg,"const a=SKILLS.agility.actions.find(x=>x.id==='%s'); return [Math.round(S.skills.agility-%d), S.st.laps||0, Math.round(3600/(a.ticks*.6)*a.xp*(1-Math.max(a.failMin, a.fail-(%d-a.lv)*a.failDrop))), a.name, S.bank.grace_mark||0]"%(aid,XPT[L-1],L))
        print(f"{r[3]:<20} L{L:<3} xp/h {r[0]:>7}  (old system about {r[2]})  laps {r[1]} marks {r[4]}")
        if aid=='c5' and L==45: pg.evaluate("document.querySelector('.modal')?.remove()"); pg.wait_for_timeout(1500); print(pg.inner_text('#mineui').replace('\n',' | ')[:330]); pg.screenshot(path='/tmp/agi.png', clip={'x':0,'y':120,'width':980,'height':380})
        pg.close()
    print(E)
