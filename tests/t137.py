import json,time,sys
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
XP=13034431
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':1000})
    pg=ctx.new_page(); pg.goto(U); pg.wait_for_timeout(300)
    meta=json.loads(pg.evaluate("JSON.stringify({o:SKILL_ORDER,items:Object.keys(ITEMS)})")); pg.close()
    st={'skills':{s:XP for s in meta['o']},'bank':{i:2000 for i in meta['items'] if not i.startswith('dev_')},'t':int(time.time()*1000)}
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto(U); pg.wait_for_timeout(600)
    pg.evaluate("""window.__samp=[];(function f(){const b=document.getElementById('pbar');window.__samp.push([performance.now(),b?parseFloat(b.style.width)||0:-1,(RSD.S.st.made||0)]);requestAnimationFrame(f)})()""")
    tests=['woodcutting:pine_logs','mining:iron_ore','fishing:silverfry','hunter:rabbit','thieving:villager','thieving:stall_bakery','agility:c0','agility:roof0','firemaking:'+'',
           'cooking:silverfry','smithing:bronze_bar','smithing:bronze_dagger','fletching:shafts','crafting:fur_gloves','herblore:fill','runecrafting:','construction:plank_0','prayer:offer_bones','divination:commune1','summoning:pouch_0','magic:ember_kiss','invention:mp_cog_0','archaeology:']
    acts=json.loads(pg.evaluate("JSON.stringify(Object.fromEntries(SKILL_ORDER.map(s=>[s,(SKILLS[s].actions||[]).filter(a=>!a.once&&!a.heist&&!a.guild).slice(0,1).map(a=>a.id)])))"))
    for t in tests:
        s,a=t.split(':')
        if not a: a=(acts.get(s) or [''])[0]
        if not a: continue
        pg.evaluate(f"S.view='{s}';render();window.__samp=[];RSD.start('{s}','{a}')"); pg.wait_for_timeout(7000)
        sm=pg.evaluate("window.__samp")
        ws=[x[1] for x in sm]; made=sm[-1][2]-sm[0][2] if sm else 0
        back=sum(1 for i in range(1,len(ws)) if ws[i]<ws[i-1]-5); small_back=sum(1 for i in range(1,len(ws)) if ws[i-1]-5<=ws[i]<ws[i-1]-0.5)
        # stall: longest time at same width while not full
        stall=0;run=0
        for i in range(1,len(sm)):
            if abs(ws[i]-ws[i-1])<0.01 and 0<ws[i]<99: run+=sm[i][0]-sm[i-1][0]; stall=max(stall,run)
            else: run=0
        full=sum(1 for w in ws if w>=99.9)/max(1,len(ws))
        print(f"{t:28s} {a:18s} made={made:3d} resets={back:3d} jitter={small_back:3d} maxstall={stall/1000:.2f}s full%={full*100:.0f} bar={'Y' if ws and ws[0]>=0 else 'N'}")
    print('errors',errs[:3])
