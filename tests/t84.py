import json,time,re
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
XPT=json.loads(re.search(r"XPT=(\[[^\]]*\])",open('/tmp/cbal.py').read()).group(1))
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S;"+js+"})()")
E=[]
PICKS=['bronze','iron','steel','cobalt','verdite','duskiron','azurite','embersteel','lunarite','celestium']
cases=[('cottage',5,5,1,0),('cottage',5,5,1,None),('townhouse',15,15,10,1),('guildhall',27,27,20,2),('bank',40,40,40,3),('bank',55,55,55,4),('manor',54,54,50,4),('castle',68,68,60,6),('cathedral',82,82,80,8),('royal',95,95,90,9),('royal',99,99,99,None)]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for hid,L,ath,st,pk in cases:
        pg=b.new_page(viewport={'width':1366,'height':900}); pg.on('pageerror',lambda x:E.append(str(x)[:300]))
        bank={'coins':0}
        if pk is not None: bank[PICKS[pk]+'_lockpick']=2000
        sv={'t':now-3600e3,'guide':{'i':0,'on':0},'tab':'skills','view':'thieving','skills':{'thieving':XPT[L-1],'agility':XPT[ath-1],'strength':XPT[st-1]},'bank':bank,'bankX':50,'act':{'s':'thieving','a':'heist_'+hid}}
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(sv)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(900)
        r=run(pg,"return [Math.round(S.skills.thieving-%d), S.st.heists||0, S.st.caught||0, S.bank.coins||0, %s, Math.round(12000*1.22**(SKILLS.thieving.actions.find(a=>a.id==='heist_%s').heist.tier))]"%(XPT[L-1], ('2000-(S.bank.%s_lockpick||0)'%PICKS[pk]) if pk is not None else '0', hid))
        print(f"{hid:<10} L{L} ath{ath} str{st} pick {PICKS[pk] if pk is not None else 'none':<10} xp/h {r[0]:>7} (tier norm {r[5]})  heists {r[1]} caught {r[2]}  coins/h {r[3]}  picks used {r[4]}")
        if hid=='bank' and L==40:
            pg.evaluate("document.querySelector('.modal')?.remove()"); pg.wait_for_timeout(2500); print(pg.inner_text('#mineui').replace('\n',' | ')[:400]); pg.screenshot(path='/tmp/heist.png', clip={'x':0,'y':120,'width':980,'height':420})
        pg.close()
    print(E)
