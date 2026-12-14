# brand-new game: open every skill, every side tab, every tab group; start one action in each skill; no page errors
from playwright.sync_api import sync_playwright
import json
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for vp in ({'width':1280,'height':1000},{'width':390,'height':800}):
        pg=b.new_page(viewport=vp); pg.on('pageerror',lambda e:errs.append(str(e)[:160]))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(700); pg.evaluate("document.querySelector('.modal')?.remove()")
        views=json.loads(pg.evaluate("JSON.stringify([...SKILL_ORDER,'combat'])")); n=0
        for v in views:
            pg.evaluate(f"(()=>{{const b=document.querySelector('[data-view={v}]')||document.querySelector('[data-skill={v}]'); if(b) b.click();}})()"); pg.wait_for_timeout(120)
            for i in range(pg.evaluate("document.querySelectorAll('[data-gcat]').length")):
                pg.evaluate(f"document.querySelectorAll('[data-gcat]')[{i}]?.click()"); pg.wait_for_timeout(60)
                for j in range(pg.evaluate("document.querySelectorAll('[data-grp]').length")): pg.evaluate(f"document.querySelectorAll('[data-grp]')[{j}]?.click()"); pg.wait_for_timeout(40); n+=1
            for j in range(pg.evaluate("document.querySelectorAll('[data-grp]').length")): pg.evaluate(f"document.querySelectorAll('[data-grp]')[{j}]?.click()"); pg.wait_for_timeout(40); n+=1
            pg.evaluate("(()=>{const a=document.querySelector('[data-act]:not([disabled])')||document.querySelector('[data-mon]:not([disabled])'); if(a) a.click();})()"); pg.wait_for_timeout(700)
            pg.evaluate("document.querySelectorAll('.modal,.menu').forEach(e=>e.remove())")
        for t in ('bank','market','gear','options','skills'):
            pg.evaluate(f"(()=>{{const b=document.querySelector('[data-tab={t}]')||document.querySelector('[data-sheet={t}]'); if(b) b.click();}})()"); pg.wait_for_timeout(250); pg.evaluate("document.querySelectorAll('.modal,.menu').forEach(e=>e.remove())")
        for d in ('cbtab',):
            pg.evaluate("document.querySelector('[data-view=combat]')?.click()"); pg.wait_for_timeout(200); pg.evaluate("document.querySelector('[data-do=cbtab][data-k=opt]')?.click()"); pg.wait_for_timeout(200)
        pg.wait_for_timeout(3000); pg.reload(); pg.wait_for_timeout(900)
        print(vp['width'],'px: views',len(views),'tab clicks',n,'total level',pg.evaluate("total()"),'kit',pg.evaluate("RSD.S.kit"),'errors so far',len(errs)); pg.close()
print('errors',sorted(set(errs))[:6])
