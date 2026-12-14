import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
XP=13034431
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':1000})
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e))); pg.goto(U); pg.wait_for_timeout(300)
    order=json.loads(pg.evaluate("JSON.stringify(SKILL_ORDER)")); pg.close()
    st={'skills':{s:XP for s in order},'bank':{'holy_symbol_0_u':3,'mortar_pestle':1,'harvest_sack':1,'linen':50,'rabbit_fur':5,'stone_bowl':4},'t':int(time.time()*1000)}
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto(U); pg.wait_for_timeout(500)
    for c in ['.modal [data-do=closemodal]']:
        if pg.query_selector(c): pg.click(c)
    print('perks', pg.evaluate("[perk('save','herblore'),perk('yield','farming')]"))
    pg.evaluate("RSD.start('prayer','bless_0')"); pg.wait_for_timeout(9000)
    print('bank', pg.evaluate("[S.bank.holy_symbol_0_u||0,S.bank.holy_symbol_0||0]"))
    pg.evaluate("RSD.start('crafting','mortar_pestle')"); pg.wait_for_timeout(5000)
    print('mortar', pg.evaluate("S.bank.mortar_pestle"))
    print('errors',errs)
