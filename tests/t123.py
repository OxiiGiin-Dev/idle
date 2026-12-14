# prestige keeps 25% of pouch threads; 1.0 wipe sets beta saves aside
import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); errs=[]
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    st={'skills':{k:XPT[98] for k in ('woodcutting','mining','fishing','cooking','attack','strength','defence','vitality','smithing','crafting')},'bank':{'kit_woodcutting_head':1,'coins':5},
        'xk':{'th':{'woodcutting':101,'mining':40,'cooking':3},'fd':{'woodcutting':300,'mining':40,'cooking':3},'x':{},'f':{}},'renown':0,'renownAll':0,'prestN':0,'mig22':1,'view':'prestige','t':now,'guide':{'i':0,'on':0}}
    pg=b.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)[:200]))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(1000); pg.evaluate("document.querySelectorAll('.modal').forEach(e=>e.remove())")
    print('can prestige:',pg.evaluate("total()"),pg.evaluate("PRESTIGE.total"))
    pg.evaluate("RSD.S.skills.hunter=%d; RSD.S.skills.farming=%d"%(XPT[98],XPT[98]))
    btn=pg.query_selector('[data-do=prestige]') or pg.query_selector('[data-prestige]')
    print('button',bool(btn), pg.evaluate("[...document.querySelectorAll('button')].filter(b=>/prestige/i.test(b.innerText)).map(b=>b.outerHTML.slice(0,90))")[:3])
    pg.close()
    # wipe: a beta save loaded by a 1.x game
    for ep in (0,1):
        pg=b.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)[:200]))
        pg.add_init_script("window.RS_EPOCH=%d; if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%(ep,json.dumps(json.dumps(st))))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(900)
        print('epoch',ep,'-> total',pg.evaluate("total()"),'| archive kept:',pg.evaluate("!!localStorage.getItem('runestone-idle-v1-beta-archive')"),'| ep in save:',pg.evaluate("RSD.S.ep"),'|',[l for l in pg.inner_text('#log').split('\n') if '1.0' in l][:1])
        pg.reload(); pg.wait_for_timeout(800); print('   after reload total',pg.evaluate("total()")); pg.close()
print('errors',errs)
