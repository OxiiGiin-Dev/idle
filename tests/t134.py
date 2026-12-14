import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
XP=13034431
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':1000})
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e))); pg.goto(U); pg.wait_for_timeout(300)
    order=json.loads(pg.evaluate("JSON.stringify(SKILL_ORDER)")); pg.close()
    bank={'grace_mark':20,'honeycomb':10,'burnt_fish':6,'bucket':2,'compost':3,'infusion_2':3,'gloom_flux':3,'lunarite_ore':3,'rough_starstone':2,'brine_crystal':2,'light_rune':50,'tide_rune':50,'barbed_spear':1,'antique_0':10,'antique_1':10}
    st={'skills':{s:XP for s in order},'bank':bank,'t':int(time.time()*1000)}
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto(U); pg.wait_for_timeout(500)
    print('hunter extra', pg.evaluate("perk('extra','hunter')"))
    for s,a,w,ids in [('agility','mx_nails',4000,['grace_mark','nails']),('cooking','honey_glaze',4000,['honeycomb','honey_glaze']),('cooking','scrap_compost',4000,['burnt_fish','compost']),
                      ('herblore','tonic_rich',4000,['compost','rich_compost']),('smithing','lunarite_bar_flux',4000,['gloom_flux','lunarite_bar']),('magic','brinesight_starstone',4000,['brine_crystal','starstone']),
                      ('construction','museum',20000,[])]:
        before=pg.evaluate("ids=>ids.map(i=>S.bank[i]||0)",ids)
        pg.evaluate(f"RSD.start('{s}','{a}')"); pg.wait_for_timeout(w)
        print(s,a,before,'->',pg.evaluate("ids=>ids.map(i=>S.bank[i]||0)",ids), 'built' if a=='museum' and pg.evaluate("!!S.built.museum") else '')
    print('errors',errs)
