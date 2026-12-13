import json,time,sys
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); X=13034431
lv=int(sys.argv[1]) if len(sys.argv)>1 else X
sk={k:lv for k in ['attack','strength','defence','vitality','ranged','magic','prayer','slayer','necromancy','woodcutting','mining','fishing','hunter','farming','thieving','agility','dungeoneering','divination','archaeology','sailing','firemaking','cooking','smithing','fletching','crafting','herblore','runecrafting','construction','summoning','invention']}
views=['woodcutting','mining','fishing','smithing','crafting','cooking','fletching','herblore','runecrafting','construction','thieving','agility','hunter','divination','archaeology','firemaking','magic','summoning','invention','combat','farming','sailing','prayer','dungeoneering','slayer','market','journal','workers','prestige']
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    for w,h in [(1920,1080),(1366,768)]:
        ctx=b.new_context(viewport={'width':w,'height':h}); res=[]
        for v in views:
            pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
            pg.add_init_script("localStorage.setItem('runestone-idle-v1',%s)"%json.dumps(json.dumps({'skills':sk,'view':v,'tab':'skills','t':now,'bank':{'coins':1000}})))
            pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(350); pg.evaluate("document.querySelector('.modal')?.remove()")
            r=pg.evaluate("(()=>{const s=document.getElementById('stage'),d=document.getElementById('side');return [s.scrollHeight-s.clientHeight,d.scrollHeight-d.clientHeight,document.documentElement.scrollHeight-innerHeight]})()")
            res.append((v,r)); 
            if v in sys.argv[2:]: pg.screenshot(path=f'/tmp/fit_{w}_{v}.png')
            pg.close()
        print(w,h,'side overflow',res[0][1][1],'page overflow',max(x[1][2] for x in res))
        print('  fits:', [v for v,r in res if r[0]<=2])
        print('  overflow px:', [(v,r[0]) for v,r in res if r[0]>2])
        ctx.close()
    print('errors',errs[:3])
