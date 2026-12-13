import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); E=[]; pg=b.new_page(viewport={'width':1330,'height':800}); pg.on('pageerror',lambda x:E.append(str(x)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps({'t':now,'guide':{'i':0,'on':0},'tab':'skills','view':'woodcutting','skills':{'woodcutting':9000},'up':{'box_woodcutting':1},'box':{'woodcutting':{'pine_logs':80,'birch_logs':5}}})))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500); pg.evaluate("document.querySelector('.modal')?.remove()")
    pg.click('[data-do=upgui]'); pg.wait_for_timeout(300); pg.click('[data-boxitem=pine_logs]'); pg.wait_for_timeout(200)
    o=pg.evaluate("[...document.querySelectorAll('.menu [data-mi]')].map(x=>x.textContent)"); print(o)
    pg.click('.menu [data-mi="2"]'); pg.wait_for_timeout(300); print(pg.evaluate("JSON.stringify([RSD.S.box.woodcutting, RSD.S.bank.pine_logs])"))
    pg.click('[data-boxitem=birch_logs]'); pg.wait_for_timeout(200); pg.click('.menu [data-mi="0"]'); pg.wait_for_timeout(300); print(pg.evaluate("JSON.stringify([RSD.S.box.woodcutting, RSD.S.bank.birch_logs])")); print(E)
