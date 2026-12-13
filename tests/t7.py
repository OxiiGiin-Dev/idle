import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':1100})
    # fresh: plant manually
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(U); pg.wait_for_timeout(300)
    pg.click('[data-skill=farming]'); pg.click('[data-act=pick_flax]'); pg.wait_for_timeout(5200); print(pg.inner_text('#log')[-200:]); pg.screenshot(path='/tmp/f0.png'); pg.click('[data-tab=bank]'); pg.wait_for_timeout(200)
    pass
    pg.close()
    # offline: 6h with seeds, auto on
    bank={'sweetleaf_seed':40,'potato_seed':60,'flax_seed':40,'tree_seed':5,'oak_tree_seed':3,'compost':10,'potato':30}
    st={'skills':{'farming':1300},'bankX':100,'bank':bank,'view':'farming','tab':'bank',
        'farm':{'p':{'herb1':{'c':'sweetleaf','t':now-6*3600e3,'r':now-6*3600e3+5*60000,'cp':False,'st':'grow'},'allot1':{'c':'potato','t':now-6*3600e3,'r':now-6*3600e3+4*60000,'cp':True,'st':'grow'},'fibre1':{'c':'flax','t':now-6*3600e3,'r':now-6*3600e3+180000,'cp':False,'st':'grow'},'tree1':{'c':'tree0','t':now-6*3600e3,'r':now-6*3600e3+900000,'cp':False,'st':'grow'}},'bin':{'n':0,'r':0},'auto':True,'useC':True},
        't':now-6*3600e3}
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto(U); pg.wait_for_timeout(500)
    print(pg.inner_text('.modal').replace('\n',' ') if pg.query_selector('.modal') else 'NO MODAL')
    pg.click('[data-do=closemodal]'); pg.wait_for_timeout(1300)
    print(pg.inner_text('#log')[-700:])
    pg.screenshot(path='/tmp/f1.png')
    pg.click('[data-do=binveg]'); pg.wait_for_timeout(200); print(pg.inner_text('.bin'))
    pg.set_viewport_size({'width':390,'height':844}); pg.wait_for_timeout(300); pg.screenshot(path='/tmp/f2.png')
    print('errors',errs)
