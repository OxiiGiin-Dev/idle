import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); X=13034431
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S,R=RSD;"+js+"})()")
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':1100})
    def go(s):
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(s)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500); return pg
    # mining combined
    pg=go({'skills':{'mining':300000},'view':'mining','tab':'bank','t':now})
    pg.click('[data-act=copper_ore]', force=True); pg.wait_for_timeout(8000)
    print('mine', run(pg,"return [S.bank.copper_ore, S.bank.tin_ore]"), pg.inner_text('[data-act=copper_ore]').replace('\n',' '))
    pg.close()
    # smithing: no bonfire, logs + ores deposited, bars into furnace
    st={'skills':{'smithing':300000},'bank':{'copper_ore':300,'tin_ore':300,'pine_logs':40,'iron_ore':100},'view':'smithing','tab':'bank','t':now}
    pg=go(st)
    pg.click('[data-do=upgui]'); pg.wait_for_timeout(200)
    pg.click('[data-do=fdep]'); pg.wait_for_timeout(200)
    print('dep', run(pg,"return [JSON.stringify(S.box.smithing), JSON.stringify(S.bank)]"))
    pg.click('[data-act=bronze_bar]'); pg.wait_for_timeout(20000)
    print('smelt', run(pg,"return [JSON.stringify(S.box.smithing), Math.round(S.heat.v), S.heat.re, S.st.logsBurnt, S.bank.bronze_bar||0]"))
    print(pg.inner_text('#mineui').replace('\n',' | ')[:300])
    pg.screenshot(path='/tmp/f1.png')
    pg.close()
    # offline 1h smelting without logs, and with
    st2=dict(st); st2['act']={'s':'smithing','a':'bronze_bar','p':0}; st2['t']=now-3600e3; st2['box']={'smithing':{'copper_ore':300,'tin_ore':300,'pine_logs':40}}; st2['bank']={}
    pg=go(st2); print('off logs', pg.inner_text('.modal').replace('\n',' ')[:200], run(pg,"return [JSON.stringify(S.box.smithing), S.st.logsBurnt]")); pg.close()
    st2['box']={'smithing':{'copper_ore':300,'tin_ore':300}}
    pg=go(st2); print('off nologs', pg.inner_text('.modal').replace('\n',' ')[:200], run(pg,"return [JSON.stringify(S.box.smithing)]")); pg.close()
    # worker smithing
    st3={'skills':{'smithing':300000},'box':{'smithing':{'iron_ore':500}},'bank':{'coins':100000},'hire':[{'n':'Ada','tier':'apprentice','s':'smithing','a':'iron_bar','on':1}],'view':'workers','tab':'skills','t':now-3600e3}
    pg=go(st3); print('worker', run(pg,"return [JSON.stringify(S.box.smithing), S.hire[0].on, S.hire[0].made]")); pg.close()
    print('errors',errs)
