import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    st={'t':now,'guide':{'i':0,'on':0},'bank':{'coins':10},'st':{'heists':60,'laps':120,'traps':150,'perfect':120,'vats':120,'prize':2,'teles':1},
        'slay':{'tokens':0,'streak':0,'tasks':0,'perks':{},'blocks':[],'drops':{},'prefs':[],'mk':{'rat':3000},'hard':0,'auto':1,'sup':2},
        'clog':{'prism_heart':1},'sea':{'crews':[],'offers':[],'offAt':0,'isl':[{'name':'X','k':0,'t':0,'at':now,'acc':{},'lv':3}],'found':[],'dest':'voyage0','auto':1,'legends':{'serpent':1},'runs':{'sloop':{'dest':'voyage0','on':0,'at':0,'trips':2}},'fit':{'raft':{'plate':3,'sails':3,'hold':3,'ballista':3}}}}
    pg=b.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("localStorage.setItem('runestone-idle-v1',%s)"%json.dumps(json.dumps(st)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(1500)
    new=['heist1','heist50','laps100','traps100','perfect100','vat1','vat100','prize1','tele1','superior1','nemesis','bossuniq1','bossuniqall','legend1','legendall','fleet1','colony','fittedout']
    got=pg.evaluate("Object.keys(RSD.S.ach||{})")
    print('unlocked', [x for x in new if x in got], '| not (expected bossuniqall, legendall):', [x for x in new if x not in got])
    print('errors',errs)
