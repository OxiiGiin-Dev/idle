# xp targets and total/remaining xp
import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); errs=[]
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for vp in ({'width':1600,'height':950},{'width':390,'height':844}):
        st={'skills':{'woodcutting':XPT[40]},'mig22':1,'view':'woodcutting','tab':'skills','t':now,'guide':{'i':0,'on':0},'act':{'s':'woodcutting','a':'pine_logs'}}
        pg=b.new_page(viewport=vp); pg.on('pageerror',lambda e:errs.append(str(e)[:200]))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(1200); pg.evaluate("document.querySelectorAll('.modal').forEach(e=>e.remove())")
        print(vp['width'],'head:',pg.inner_text('#skh').replace('\n',' | ')[:220])
        pg.click('#skh [data-do=tgt]'); pg.wait_for_timeout(300)
        pg.select_option('[data-tsel=woodcutting]','lv:43'); pg.wait_for_timeout(200)
        print('  set:',pg.evaluate("JSON.stringify(RSD.S.tgt)"),'|',pg.inner_text('#log').split('\n')[-1])
        pg.fill('[data-txp=mining]','5000'); pg.dispatch_event('[data-txp=mining]','change'); pg.wait_for_timeout(200)
        print('  mining xp target:',pg.evaluate("JSON.stringify(RSD.S.tgt.mining)"))
        if vp['width']>1000: pg.screenshot(path='/tmp/dv/tgt_modal.png')
        pg.click('[data-tx]'); pg.wait_for_timeout(300)
        print('  head after:',pg.evaluate("document.querySelector('.tgtl')?.innerText.replace(/\\n/g,' | ')"),'| side bar:',pg.evaluate("document.querySelectorAll('.sk .tgtmini').length"))
        if vp['width']>1000:
            pg.evaluate("xpSample=undefined"); pg.wait_for_timeout(200)
            # push to the target to see it complete
            pg.evaluate("RSD.S.skills.woodcutting=XPT43-10".replace('XPT43',str(XPT[42]))); pg.wait_for_timeout(6000)
            print('  reached:',pg.evaluate("JSON.stringify(RSD.S.tgt)"),[l for l in pg.inner_text('#log').split('\n') if 'Target' in l][-1:])
            pg.screenshot(path='/tmp/dv/tgt_head.png')
            pg.hover('[data-skill=mining]'); pg.wait_for_timeout(500); print('  tip:',pg.evaluate("document.querySelector('.tip')?.innerText.split('\\n').slice(0,3).join(' | ')"))
            pg.click('[data-view=combat]') if pg.query_selector('[data-view=combat]') else pg.click('[data-skill=attack]'); pg.wait_for_timeout(400); print('  combat button:',bool(pg.query_selector('#skh [data-do=tgt]')))
        else: print('  phone overflow:',pg.evaluate("[...document.querySelectorAll('#skh *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).length"))
        pg.close()
print('errors',errs)
