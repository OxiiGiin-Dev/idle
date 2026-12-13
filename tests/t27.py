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
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(400); return pg
    st={'skills':{'mining':X,'smithing':X},'bank':{'coins':2000000,'plank_0':100,'plank_2':100,'bronze_bar':100,'iron_bar':100,'coal':500,'steel_bar':100},'belt':{'mining':'celestium_pick'},'view':'mining','tab':'bank','bonfire':{'t':3,'left':99999,'full':99999},'t':now}
    pg=go(st)
    pg.click('[data-do=upgui]'); pg.wait_for_timeout(200)
    print(pg.inner_text('.upg').replace('\n',' | ')[:500])
    pg.click('[data-upg=box_mining]'); pg.wait_for_timeout(200)
    pg.click('[data-upg=box_mining]'); pg.wait_for_timeout(200)
    print(run(pg,"return [S.up, S.bank.coins, S.bank.plank_0, S.bank.plank_2]"))
    pg.click('[data-act=copper_ore]', force=True); pg.wait_for_timeout(6000)
    print('box', run(pg,"return [S.box, S.bank.copper_ore||0]"))
    pg.screenshot(path='/tmp/up1.png', full_page=True)
    pg.click('[data-boxbank=mining]'); pg.wait_for_timeout(200)
    print('moved', run(pg,"return [S.box.mining, S.bank.copper_ore||0]"))
    pg.close()
    # offline gather 3h with small box -> overflow to bank
    st2=dict(st); st2['up']={'box_mining':1}; st2['act']={'s':'mining','a':'iron_ore','p':0}; st2['t']=now-3*3600e3
    pg=go(st2); print('offline', pg.inner_text('.modal').replace('\n',' ')[:250]); print(run(pg,"return [JSON.stringify(S.box), S.bank.iron_ore||0]")); pg.close()
    # furnace
    st3=dict(st); st3['view']='smithing'; st3['up']={'furnace':5}; st3['bank']={'iron_ore':300,'coins':10}
    pg=go(st3); pg.click('[data-act=iron_bar]'); pg.wait_for_timeout(9000)
    print('furnace', run(pg,"return [Math.round(S.heat.v), S.bank.iron_bar]"))
    pg.click('[data-do=upgui]'); pg.wait_for_timeout(200); print(pg.inner_text('.upg').replace('\n',' | ')[:300])
    pg.close()
    print('errors',errs)
