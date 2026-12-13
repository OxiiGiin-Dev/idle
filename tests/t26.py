import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S,R=RSD;"+js+"})()")
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':1100})
    def go(s):
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(s)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(400); return pg
    pg=go({'skills':{'smithing':13034431},'inv':[{'id':'iron_bar','q':3}]+[None]*27,'bank':{'iron_bar':2,'coins':50000},'tab':'bank','view':'smithing','t':now})
    print('migrate', run(pg,"return [S.bank.iron_bar, S.inv, S.bankX, R.bankSlots(), R.usedSlots()]"))
    print('head', pg.inner_text('#bslots'), '|', pg.inner_text('[data-do=buyslots]'))
    pg.click('[data-do=buyslots]'); pg.wait_for_timeout(200); print('bought', pg.inner_text('#bslots'), run(pg,"return S.bank.coins"), pg.inner_text('[data-do=buyslots]'))
    print('caps', run(pg,"return ['coins','oak_logs','air_rune','bronze_sword','bronze_arrow','bronze_axe','iron_bar'].map(i=>[i,R.ITEMS[i]?R.stackCap(i):'?'])"))
    # stack cap
    print('cap', run(pg,"S.bank.iron_bar=49990; const k=R.give('iron_bar',50); return [k,S.bank.iron_bar]"))
    # full bank
    print('full', run(pg,"const ks=Object.keys(R.ITEMS).filter(i=>!S.bank[i]&&i!=='coins'); let n=0; while(R.usedSlots()<R.bankSlots()) R.give(ks[n++],1); const x=ks[n+5]; const k=R.give(x,5); return [R.usedSlots(), R.bankSlots(), x, k, S.bank[x]||0, R.give(ks[0],2)]"))
    pg.wait_for_timeout(300); print(pg.inner_text('#log')[-250:].replace('\n',' | '))
    pg.close()
    # smithing strikes with full bank -> stop; with room -> works
    st={'skills':{'smithing':13034431},'bank':{'iron_ore':400,'coins':10},'bonfire':{'t':3,'left':99999,'full':99999},'view':'smithing','tab':'bank','t':now}
    pg=go(st)
    pg.click('[data-act=iron_bar]'); 
    for i in range(6):
        pg.wait_for_timeout(1500)
        print(run(pg,"return [Math.round(S.heat.v), S.heat.re, S.act&&S.act.p.toFixed(2), S.bank.iron_bar||0, R.strikeVal().toFixed(2)]"), pg.inner_text('#mineui').replace('\n',' | ')[:230])
    pg.click('[data-reheat="0"]'); pg.wait_for_timeout(200)
    pg.screenshot(path='/tmp/sm1.png')
    pg.close()
    # offline smithing 1h and offline gather into full bank
    st['act']={'s':'smithing','a':'iron_bar','p':0}; st['t']=now-3600e3
    pg=go(st); print('offline:',pg.inner_text('.modal').replace('\n',' ')[:300]); pg.close()
    print('errors',errs)
