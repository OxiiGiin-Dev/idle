import sys; sys.path.insert(0,"/tmp"); import tabclick
import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); X=13034431
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S;"+js+"})()")
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]; ctx=b.new_context(viewport={'width':1366,'height':768})
    def go(s):
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("localStorage.setItem('runestone-idle-v1',%s)"%json.dumps(json.dumps(s)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500); pg.evaluate("document.querySelector('.modal')?.remove()"); return pg
    sk={k:X for k in ['summoning','divination','attack','strength','defence','vitality','fishing']}
    bank={'gold_charm':5,'wild_charm':5,'spirit_charm':5,'fang_charm':5,'storm_charm':5,'elder_charm':5,'starlight_0':500,'starlight_1':500,'starlight_2':500,'starlight_10':500,'brittle_bones':20,'raw_reedperch':20,'thick_bones':5,'rabbit_fur':5,'flax':20,'grimy_sweetleaf':5,'star_shard_10':2,'elder_bones':5,'fam_crab':1,'fam_snail':1,'fam_tortoise':1,'portent':3,'raw_silverfry':0}
    pg=go({'skills':sk,'bank':bank,'view':'summoning','tab':'skills','t':now})
    print('tabs', [x.inner_text() for x in pg.query_selector_all('[data-grp]')])
    pg.screenshot(path='/tmp/sum1.png')
    pg.click('[data-act=fam_wolf]'); pg.wait_for_timeout(3000); print('made wolf', run(pg,"return S.bank.fam_wolf"))
    slots0=run(pg,"return [RSD.bankSlots()]") if False else None
    print('slots before', pg.evaluate("RSD.S.bank && Object.keys(RSD.S.bank).length"))
    run(pg,"S.fam={id:'fam_crab',left:3000,fg:95,pt:0,ht:0,st:0}; return 1"); pg.wait_for_timeout(4000)
    print('crab forage', run(pg,"return JSON.stringify([S.bank.raw_reedperch,S.bank.raw_brookfin])"), pg.inner_text('#log')[-90:].replace('\n',' | '))
    pg.click('[data-skill=divination]'); pg.wait_for_timeout(300); print('div tabs', [x.inner_text() for x in pg.query_selector_all('[data-grp]')])
    pg.click('[data-act=weave_gold_charm]'); pg.wait_for_timeout(4500); print('woven gold', run(pg,"return S.bank.gold_charm"))
    pg.click('[data-grp="Charm weaving"]'); pg.wait_for_timeout(200); pg.screenshot(path='/tmp/div1.png'); pg.close()
    # portent in combat
    pg=go({'skills':{'attack':X,'strength':X,'defence':1,'vitality':X},'bank':{'portent':3},'view':'combat','tab':'skills','t':now})
    run(pg,"return 1"); pg.click('[data-mon=lich]', force=True); pg.wait_for_timeout(500)
    run(pg,"S.cb.hp=10; return 1"); pg.wait_for_timeout(2500)
    print('portent', run(pg,"return JSON.stringify([S.cb.hp, S.bank.portent])"))
    print('errors', errs)
