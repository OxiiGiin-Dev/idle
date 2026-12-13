import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for hours,act in ((0,None),(1,None),(0,'player')):
        st={'t':now-int(hours*3600000),'tab':'skills','view':'woodcutting','guide':{'i':0,'on':0},'skills':{'woodcutting':XPT[29],'construction':XPT[9]},
            'built':{'bunkhouse':1},'up':{'box_woodcutting':1},'box':{'woodcutting':{'alder_logs':10}},'bank':{'coins':1000,'steel_axe':1},
            'wk':{'woodcutting':{'a':'alder_logs','en':{'pine_logs':1,'birch_logs':1,'alder_logs':1},'on':1,'sp':5,'ha':2,'re':3,'tool':'steel_axe','since':now-int(hours*3600000),'dep':'bank'}}}
        if act: st['act']={'s':'woodcutting','a':'pine_logs','p':0}
        pg=b.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(800); pg.evaluate("document.querySelector('.modal')?.remove()")
        pg.wait_for_timeout(20000)
        print(hours,act, pg.evaluate("JSON.stringify([RSD.S.box.woodcutting, Object.fromEntries(Object.entries(RSD.S.bank).filter(([k])=>/logs/.test(k))), RSD.S.wk.woodcutting.dep, RSD.S.wk.woodcutting.made, RSD.S.wk.woodcutting.on])"))
        pg.close()
print(errs)
