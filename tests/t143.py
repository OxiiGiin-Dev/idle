import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':800}); pg=ctx.new_page(); pg.goto(U); pg.wait_for_timeout(300)
    order=json.loads(pg.evaluate("JSON.stringify(SKILL_ORDER)")); pg.close()
    st={'skills':{k:13034431 for k in order},'bank':{'coins':10**7,'deep_reel':1,'fishing_net':1,'jar_star':5,'bronze_axe':1,'bronze_pick':1,'pine_rod':1,'pine_trap':1},'t':int(time.time()*1000)}
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto(U); pg.wait_for_timeout(700)
    pg.evaluate("(()=>{const b=RSD.S.belt;for(const id in ITEMS){const t=ITEMS[id].tool;if(!t)continue;const cur=b[t.skill];if(!cur||!ITEMS[cur]||ITEMS[cur].tool.lv<t.lv)b[t.skill]=id}})()")
    for s,a in [('woodcutting','vine_2'),('mining','glimmer_1'),('fishing','frenzy'),('fishing','swarm_1'),('hunter','sprite_star')]:
        x0=pg.evaluate(f"RSD.S.skills.{s}"); pg.evaluate(f"RSD.start('{s}','{a}')"); pg.wait_for_timeout(30000 if a.startswith('sprite') else 9000)
        print(s,a,'xp+',round(pg.evaluate(f"RSD.S.skills.{s}")-x0), 'act', pg.evaluate("RSD.S.act&&RSD.S.act.a"), [l for l in pg.inner_text('#log').split('\n')][-1][:80])
    print('fish', pg.evaluate("Object.keys(RSD.S.bank).filter(k=>k.startsWith('raw_')).map(k=>k+':'+RSD.S.bank[k]).join(' ')"))
    pg.evaluate("RSD.S.view='woodcutting';RSD.render()"); pg.click('[data-tab=bank]'); pg.wait_for_timeout(400); pg.evaluate("document.querySelector('[data-bank=jar_star]').click()"); pg.wait_for_timeout(200)
    o=pg.query_selector('.menu button:has-text("Open")')
    print('menu', pg.inner_text('.menu')[:200].replace(chr(10),' | ') if pg.query_selector('.menu') else 'none')
    if o: o.click(); pg.wait_for_timeout(200)
    print('jar_star', pg.evaluate("RSD.S.bank.jar_star"), [l for l in pg.inner_text('#log').split(chr(10))][-1][:150])
    print('errors',errs[:3])
