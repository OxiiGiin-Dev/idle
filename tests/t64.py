import json,time,re
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
XPT=json.loads(re.search(r"XPT=(\[[^\]]*\])",open('/tmp/cbal.py').read()).group(1))
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S;"+js+"})()")
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':1366,'height':900}); E=[]; pg.on('pageerror',lambda x:E.append(str(x)))
    sk={k:XPT[59] for k in ['attack','strength','defence','vitality']}
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps({'t':now,'tab':'bank','view':'combat','guide':{'i':0,'on':0},'skills':sk,'cb':{'hp':60},'bank':{'coins':1000,'iron_dagger':2,'iron_mace':1,'iron_spear':1,'bladefin':50},'equip':{'weapon':{'id':'iron_mace','q':1}}})))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(600); pg.evaluate("document.querySelector('.modal')?.remove()")
    pg.hover('[data-bank="iron_dagger"]'); pg.wait_for_timeout(400); print('tip:', pg.inner_text('.tip').replace('\n',' | ')[:700])
    pg.screenshot(path='/tmp/wtip.png')
    pg.click('[data-bank="iron_dagger"]'); pg.wait_for_timeout(200)
    opts=pg.evaluate("[...document.querySelectorAll('.menu [data-mi]')].map(x=>x.textContent)"); print(opts)
    pg.click(f'.menu [data-mi="{[i for i,o in enumerate(opts) if o.startswith("Wield in off-hand")][0]}"]'); pg.wait_for_timeout(200)
    print('equip', run(pg,"return JSON.stringify([S.equip, RSD.gearStats ? 0 : 0])"))
    run(pg,"RSD.startFight ? 0 : 0; return 1")
    pg.evaluate("RSD.S.view='combat'"); pg.click('[data-tab=skills]') if pg.query_selector('[data-tab=skills]') else None
    pg.click('[data-skill=attack]') if pg.query_selector('[data-skill=attack]') else None
    pg.wait_for_timeout(300)
    btn=pg.query_selector('[data-mon="goblin"]') or pg.query_selector('[data-fight]')
    print('fight btn', bool(btn))
    if btn: btn.click(); pg.wait_for_timeout(3000)
    print('abar', pg.inner_text('.abar').replace('\n',' ') if pg.query_selector('.abar') else 'none')
    pg.screenshot(path='/tmp/wfight.png')
    # spear 2h unequips offhand
    pg.evaluate("()=>{}")
    print(E)
