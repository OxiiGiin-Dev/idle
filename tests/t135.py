import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
XP=13034431
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':1000})
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e))); pg.goto(U); pg.wait_for_timeout(300)
    order=json.loads(pg.evaluate("JSON.stringify(SKILL_ORDER)")); pg.close()
    bank={'metal_frag':500,'gem_dust':500,'rare_essence':100,'arcane_thread':300,'iron_bar':50,'cobalt_bar':20,'glass':20,'coal':100,'plank_3':20,'mp_cog_1':20,'mp_core_1':10,'mp_spring_1':10}
    st={'skills':{s:XP for s in order},'bank':bank,'t':int(time.time()*1000)}
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto(U); pg.wait_for_timeout(500)
    for a,w in [('mp_cog_0',8000),('mp_spring_0',6000),('mp_core_0',4000),('mp_lens_0',5000),('power_cell',5000)]:
        pg.evaluate(f"RSD.start('invention','{a}')"); pg.wait_for_timeout(w)
    print('parts', pg.evaluate("['mp_cog_0','mp_spring_0','mp_core_0','mp_lens_0','power_cell'].map(RSD.have)"))
    pg.evaluate("RSD.start('invention','dev_ore_scanner')"); pg.wait_for_timeout(6000)
    print('scanner', pg.evaluate("[RSD.have('dev_ore_scanner'), perk('extra','mining')]"))
    pg.evaluate("RSD.start('mining','copper_ore')"); pg.wait_for_timeout(8000)
    print('scanner after mining', pg.evaluate("RSD.have('dev_ore_scanner')"))
    pg.evaluate("S.bank.mp_cog_0=(S.bank.mp_cog_0||0)+10;S.bank.mp_spring_0=(S.bank.mp_spring_0||0)+10;S.bank.mp_core_0=(S.bank.mp_core_0||0)+10")
    pg.evaluate("RSD.start('invention','mach_drill')"); pg.wait_for_timeout(20000)
    print('built', pg.evaluate("!!S.built.mach_drill"))
    pg.evaluate("S.view='invention'; render()"); pg.wait_for_timeout(300)
    pg.click('[data-tab="Auto machines"], button:has-text("Auto machines")'); pg.wait_for_timeout(300)
    pg.click('[data-mach=mach_drill]'); pg.wait_for_timeout(300)
    print('menu', pg.inner_text('.menu')[:400].replace('\n',' | '))
    pg.click('.menu button:has-text("Load power")'); pg.wait_for_timeout(200)
    pg.click('[data-mach=mach_drill]'); pg.click('.menu button:has-text("Copper")'); pg.wait_for_timeout(200)
    pg.click('[data-mach=mach_drill]'); pg.click('.menu button:has-text("Gearing")'); pg.wait_for_timeout(200)
    pg.evaluate("S.mach.mach_drill.t -= 3600e3*0.5; RSD.processMach(Date.now()); render()"); pg.wait_for_timeout(500)
    print('mach', pg.evaluate("JSON.stringify(S.mach.mach_drill)"))
    print('tile', pg.inner_text('[data-mach=mach_drill]').replace('\n',' | '))
    pg.screenshot(path='/tmp/mach.png')
    pg.click('[data-mach=mach_drill]'); pg.click('.menu button:has-text("Collect")'); pg.wait_for_timeout(200)
    print('copper', pg.evaluate("RSD.have('copper_ore')"))
    pg.reload(); pg.wait_for_timeout(800)
    print('after reload', pg.evaluate("JSON.stringify(S.mach.mach_drill)")[:200])
    print('errors',errs)
