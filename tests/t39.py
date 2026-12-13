import sys; sys.path.insert(0,"/tmp"); import tabclick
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
    # prayer: old save with 'might', bar, altar
    st={'skills':{'prayer':X,'attack':X,'strength':X,'defence':X,'vitality':X},'pray':{'on':['might'],'pp':50},'bank':{'bones':100,'ashes':50,'sweetleaf':20,'starfin':100},'view':'prayer','tab':'skills','t':now}
    pg=go(st)
    print('pp', run(pg,"return [S.pray.on, S.pray.pp, R.ITEMS?1:0]"), pg.inner_text('#pray')[:120].replace('\n',' '))
    pg.click('[data-prayer=piety]'); pg.click('[data-prayer=clarity]'); pg.wait_for_timeout(100)
    print('fam', run(pg,"return S.pray.on"))
    pg.click('[data-do=pbar]'); pg.wait_for_timeout(100)
    for pid in ['piety','vitality','wind']: pg.click(f'[data-prayer={pid}]'); pg.wait_for_timeout(80)
    pg.click('[data-do=pbar]'); pg.wait_for_timeout(100)
    print('bar', run(pg,"return S.pray.bar"))
    pg.click('[data-prayer=piety]'); pg.click('[data-prayer=clarity]')  # turn off actives
    pg.click('[data-act=altar_sweetleaf]', force=True); pg.wait_for_timeout(3500)
    print('altar', run(pg,"return S.altar"), pg.inner_text('#pray')[:200].replace('\n',' '))
    x0=run(pg,"return S.skills.prayer")
    pg.click('[data-act=offer_bones]', force=True); pg.wait_for_timeout(3000)
    print('offer', run(pg,"return [S.bank.bones, S.bank.ashes, S.pray.on]"))
    pg.screenshot(path='/tmp/p1.png', full_page=True)
    pg.close()
    # idle bar in combat
    st['view']='combat'; st['pray']={'on':[],'bar':['piety','vitality','wind'],'pp':80}
    pg=go(st); pg.click('[data-mon=goblin]'); pg.wait_for_timeout(2500); print('combat on', run(pg,"return [S.pray.on, R.ITEMS?0:0]")); pg.close()
    # magic
    st3={'skills':{'magic':X,'smithing':1000,'construction':1000},'bank':{'iron_ore':50,'flame_rune':500,'life_rune':100,'star_rune':100,'stone_rune':500,'pine_logs':20,'bones':20,'tide_rune':50,'iron_sword':5},'view':'magic','tab':'skills','t':now}
    pg=go(st3); print('magicview', pg.inner_text('#acts')[:200].replace('\n',' '))
    pg.select_option('#alchsel','iron_sword'); pg.wait_for_timeout(200)
    pg.click('[data-act=high_alch]', force=True); pg.wait_for_timeout(2500)
    print('alch', run(pg,"return [S.bank.iron_sword, S.bank.coins, S.skills.magic>13034431]"))
    pg.click('[data-act=superheat_iron]', force=True); pg.wait_for_timeout(2500)
    print('superheat', run(pg,"return [S.bank.iron_bar, S.skills.smithing]"))
    pg.close()
    print('errors',errs)
