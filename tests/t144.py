import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':900}); pg=ctx.new_page(); pg.goto(U); pg.wait_for_timeout(300)
    order=json.loads(pg.evaluate("JSON.stringify(SKILL_ORDER)")); pg.close()
    now=int(time.time()*1000)
    st={'skills':{k:1500000 for k in order},'bank':{'coins':1000,'turnip_seed':30,'crabapple_seed':3,'pine_tree_seed':3,'sweetleaf_seed':5,'starlight_5':50,'pine_logs':10,'starlight_1':20,'bronze_trowel':1},
        'farm':{'p':{'allot1':{'c':'turnip','t':now-7200e3,'r':now-3600e3,'st':'grow'},'tree1':{'c':'tree0','t':now-86400e3*3,'r':now-86400e3*2,'st':'ready','d':now-86400e3}},'last':{'allot1':'turnip','tree1':'tree0'}},'t':now}
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto(U); pg.wait_for_timeout(800); pg.evaluate("document.querySelectorAll('.modal').forEach(e=>e.remove())")
    print('states', pg.evaluate("JSON.stringify(Object.fromEntries(Object.entries(RSD.S.farm.p).map(([k,v])=>[k,v.st])))"))
    pg.evaluate("RSD.S.view='farming';RSD.render()"); pg.wait_for_timeout(300)
    x0=pg.evaluate("RSD.S.skills.farming")
    pg.click('[data-do=farmall]'); pg.wait_for_timeout(300)
    print('after tend', pg.evaluate("JSON.stringify(Object.fromEntries(Object.entries(RSD.S.farm.p).map(([k,v])=>[k,v.st+':'+v.c+':'+Math.round((v.r-v.t)/60000)])))"), 'xp+', round(pg.evaluate("RSD.S.skills.farming")-x0), 'turnips', pg.evaluate("RSD.have('turnip')"), 'logs', pg.evaluate("RSD.have('pine_logs')"))
    pg.evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Orchard')).click()"); pg.wait_for_timeout(300); pg.click('[data-patch=fruit1]'); pg.wait_for_timeout(200); print('fruit menu', pg.inner_text('.menu')[:120].replace('\n',' | '))
    pg.click('.menu button >> nth=0'); pg.wait_for_timeout(200)
    print('fruit', pg.evaluate("JSON.stringify(RSD.S.farm.p.fruit1 && [RSD.S.farm.p.fruit1.c, Math.round((RSD.S.farm.p.fruit1.r-RSD.S.farm.p.fruit1.t)/60000)])"))
    pg.screenshot(path='/tmp/farm.png', full_page=True)
    for s,a in [('divination','transmute_logs_1'),('archaeology','cache_0')]:
        pg.evaluate("(()=>{const b=RSD.S.belt;for(const id in ITEMS){const t=ITEMS[id].tool;if(!t||t.lv>77)continue;const cur=b[t.skill];if(!cur||!ITEMS[cur]||ITEMS[cur].tool.lv<t.lv)b[t.skill]=id}})()")
        pg.evaluate(f"RSD.start('{s}','{a}')"); pg.wait_for_timeout(8000); print(a, pg.evaluate("JSON.stringify([RSD.S.act&&RSD.S.act.a, RSD.have('birch_logs'), RSD.have('arch_mat_0')])"))
    print('errors',errs[:3])
