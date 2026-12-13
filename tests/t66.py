import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    pg=b.new_page(viewport={'width':390,'height':844}, is_mobile=True, has_touch=True)
    bank={'coins':5000,'iron_dagger':1,'iron_ore':40,'pine_logs':30,'silverfry':20,'turnip_seed':9,'wind_rune':50,'bones':5}
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps({'t':now,'tab':'bank','view':'woodcutting','guide':{'i':0,'on':0},'bank':bank})))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(600); pg.evaluate("document.querySelector('.modal')?.remove()")
    pg.screenshot(path='/tmp/m1.png')
    print(pg.evaluate("[...document.querySelectorAll('[data-tab]')].map(b=>b.dataset.tab+':'+(b.offsetParent?1:0)).join(' ')"))
