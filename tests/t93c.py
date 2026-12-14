import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':1300,'height':900}); pg.on('pageerror',lambda e:print('ERR',e))
    st={'t':now,'view':'combat','bank':{'potion_1':5,'potion_2':6,'coins':777},'guide':{'i':0,'on':0}}
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(600); pg.evaluate("document.querySelector('.modal')?.remove()")
    pg.click('[data-do=cbtab][data-k=opt]'); pg.wait_for_timeout(200); pg.click('[data-do=potbag]'); pg.wait_for_timeout(150); pg.click('[data-potset=c][data-pot=potion_1]'); pg.wait_for_timeout(150)
    print('mem', pg.evaluate("JSON.stringify(RSD.S.potcfg)")); j=pg.evaluate("localStorage.getItem('runestone-idle-v1')"); i=j.find('potcfg'); print('stored', j[i-2:i+70] if i>=0 else 'NO potcfg in save', len(j))
    pg.reload(); pg.wait_for_timeout(600); print('after', pg.evaluate("JSON.stringify(RSD.S.potcfg)"))
