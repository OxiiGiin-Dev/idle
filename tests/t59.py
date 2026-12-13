import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S;"+js+"})()")
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); e=[]
    pg=b.new_page(viewport={'width':390,'height':844}, is_mobile=True, has_touch=True); pg.on('pageerror',lambda x:e.append(str(x)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps({'t':now,'tab':'skills','view':'mining','guide':{'i':0,'on':0},'built':{'bunkhouse':1,'bunkhouse_0_0':1},'skills':{'mining':101333},'bank':{'coins':30000,'bronze_pick':1},
      'wk':{'mining':{'a':'copper_ore','on':1,'sp':2,'ha':1,'re':2,'tool':'bronze_pick'}}})))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(600); pg.evaluate("document.querySelector('.modal')?.remove()")
    pg.tap('[data-act=copper_ore]', force=True); pg.wait_for_timeout(20000)
    print('player gathering', run(pg,"return JSON.stringify([S.act&&S.act.a, S.bank.copper_ore, S.skills.mining, S.mine.rest, S.wk.mining.made])"))
    print('mineui', pg.inner_text('#mineui')[:200].replace('\n',' | '))
    pg.tap('[data-grp="Worker"]'); pg.wait_for_timeout(300)
    pg.screenshot(path='/tmp/wk_m.png', full_page=False)
    print(e)
