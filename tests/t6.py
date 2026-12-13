import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':900})
    st={'skills':{'woodcutting':13034431,'herblore':13034431},'inv':[None]*28,'bank':{'coins':10},'act':{'s':'woodcutting','a':'yew_logs','p':0},'view':'woodcutting','tab':'bank','t':int(time.time()*1000)-3*3600e3}
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto(U); pg.wait_for_timeout(400)
    print(pg.inner_text('.modal').replace('\n',' '))
    pg.click('[data-do=closemodal]')
    pg.click('[data-bank=bird_nest]'); pg.wait_for_timeout(150)
    pg.screenshot(path='/tmp/n1.png')
    pg.click('.menu [data-mi="1"]'); pg.wait_for_timeout(200)
    print(pg.inner_text('#log')[-500:])
    pg.click('[data-tab=skills]'); pg.click('[data-skill=herblore]'); pg.wait_for_timeout(200)
    pg.screenshot(path='/tmp/n2.png')
    print('errors',errs)
