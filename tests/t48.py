import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); X=13034431
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S,R=RSD;"+js+"})()")
sk20=['attack','strength','defence','vitality','woodcutting','mining','fishing','cooking','smithing','crafting','fletching','firemaking','hunter','thieving','agility','herblore','runecrafting','magic','ranged','prayer']
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]; ctx=b.new_context(viewport={'width':1280,'height':900})
    def go(s):
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(s)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500); return pg
    pg=go({'skills':{k:X for k in sk20[:10]},'view':'prestige','tab':'skills','t':now})   # total ~1000ish
    print('at ~1000:', pg.evaluate("RSD.S && 0"), pg.inner_text('.crew').replace('\n',' | ')[:200]); pg.close()
    st={'skills':{k:X for k in sk20[:14]},'view':'prestige','tab':'skills','t':now,'qdone':{'story13':1}}   # total ~1400+
    pg=go(st); print(pg.inner_text('.crew').replace('\n',' | ')[:160])
    pg.click('[data-prestige]'); pg.wait_for_timeout(200); pg.click('.menu [data-mi="0"]'); pg.wait_for_timeout(500)
    print('after1', run(pg,"return JSON.stringify([S.prestN,S.prestBest,S.renown])"))
    costs=[]
    for i in ['wisdom','wisdom','vault','haste']:
        costs.append(run(pg,"return S.renown")); pg.click(f'[data-rbuy={i}]', force=True); pg.wait_for_timeout(150)
    print('renown before each buy', costs, 'now', run(pg,"return JSON.stringify([S.renown,S.rshop])"))
    # second run lower than best: no gain
    pg.evaluate("(()=>{for(const k of %s) RSD.S.skills[k]=13034431})()"%json.dumps(sk20[:12]))
    pg.click('[data-view=journal]'); pg.click('[data-view=prestige]'); pg.wait_for_timeout(300)
    print('below best:', pg.inner_text('.crew').replace('\n',' | ')[:220], pg.get_attribute('[data-prestige]','aria-disabled'))
    pg.evaluate("(()=>{for(const k of %s) RSD.S.skills[k]=13034431})()"%json.dumps(sk20[:18]))
    pg.click('[data-view=journal]'); pg.click('[data-view=prestige]'); pg.wait_for_timeout(300)
    print('above best:', pg.inner_text('.crew').replace('\n',' | ')[:160])
    pg.click('[data-prestige]'); pg.wait_for_timeout(200); pg.click('.menu [data-mi="0"]'); pg.wait_for_timeout(500)
    print('after2', run(pg,"return JSON.stringify([S.prestN,S.prestBest,S.renown,S.renownAll])"))
    pg.screenshot(path='/tmp/pr3.png'); pg.close(); print('errors',errs)
