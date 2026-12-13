import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':1000})
    def go(s=None):
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        if s: pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(s)))
        pg.goto(U); pg.wait_for_timeout(400); return pg
    sk={k:300000 for k in ['woodcutting','fishing','divination','archaeology','hunter','agility','fletching','cooking']}
    belt={'woodcutting':'iron_axe','fishing':'elm_rod','divination':'garnet_lens','archaeology':'iron_mattock','hunter':'elm_trap'}
    for s_,a in [('woodcutting','elm_logs'),('fishing','gillback'),('divination','mote3'),('archaeology','dig_2_0'),('hunter','boar')]:
        s={'skills':sk,'belt':belt,'act':{'s':s_,'a':a,'p':0},'view':s_,'tab':'skills','t':now-2*3600e3}
        pg=go(s); print(s_,'|',pg.inner_text('.modal').replace('\n',' ')[:230]); pg.close()
    # boosts
    s={'skills':sk,'belt':belt,'bank':{'elm_logs':5,'elm_heartwood':2,'linen':5},'act':{'s':'fletching','a':'bow_3','p':0},'view':'fletching','tab':'skills','t':now-60000}
    pg=go(s); print('boost:',pg.inner_text('.modal').replace('\n',' ')[:230] if pg.query_selector('.modal') else 'nomodal'); pg.close()
    # tooltips
    s={'skills':sk,'belt':belt,'view':'woodcutting','tab':'skills','t':now}
    pg=go(s)
    pg.hover('[data-act=elm_logs]'); pg.wait_for_timeout(200); print('tip act:',pg.inner_text('.tip').replace('\n',' | ')[:500]); pg.screenshot(path='/tmp/tt1.png')
    pg.hover('[data-skill=fishing]'); pg.wait_for_timeout(200); print('tip skill:',pg.inner_text('.tip').replace('\n',' | '))
    pg.click('[data-skill=attack]'); pg.wait_for_timeout(300); pg.hover('[data-mon=rat]'); pg.wait_for_timeout(200); print('tip mon:',pg.inner_text('.tip').replace('\n',' | ')[:400]); pg.screenshot(path='/tmp/tt2.png')
    # live woodcutting opportunity
    pg.click('[data-skill=woodcutting]'); pg.click('[data-act=pine_logs]')
    for i in range(120):
        pg.wait_for_timeout(500)
        if pg.query_selector('#rocker'): pg.click('#rocker',force=True); print('opp clicked'); break
    pg.wait_for_timeout(300); print(pg.inner_text('#log')[-200:].replace('\n',' | '))
    print('errors',errs)
