import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S;"+js+"})()")
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':1366,'height':900}); E=[]; pg.on('pageerror',lambda x:E.append(str(x)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps({'t':now-600e3,'tab':'skills','view':'smithing','guide':{'i':0,'on':0},'skills':{'smithing':101333},'bank':{'coins':1000,'iron_ore':40,'gold_ore':100},
       'act':{'s':'smithing','a':'gold_bar','p':0}})))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(1200)
    print(pg.inner_text('.modal')[:300].replace('\n',' | ') if pg.query_selector('.modal') else '')
    print('gold', run(pg,"return JSON.stringify([S.bank.gold_ore||0, (S.bank.gold_bar||0)+((S.box.smithing||{}).gold_bar||0)])"))
    print(run(pg,"return JSON.stringify(['iron_bar','steel_bar','azurite_bar','celestium_bar','silver_bar'].map(id=>{const a=SKILLS.smithing.actions.find(x=>x.id===id); return [id,a.in,a.fail||0]}))"))
    print(E)
