# 0.29: xp milestones, collection log ranks and titles, time estimate gone
import json,sys
sys.argv.append('quick'); exec(open('/tmp/t110.py').read().split("with sync_playwright()")[0])
from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx=b.new_context(viewport={'width':1366,'height':900})
    st={'skills':{'woodcutting':13100000,'mining':999990,'fishing':2e8},'t':now,'guide':{'i':0,'on':0},'view':'mining'}
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(1000); pg.evaluate("document.querySelector('.modal')?.remove()")
    pg.evaluate("RSD.gainXp('mining',50)"); pg.wait_for_timeout(700)
    print('log:',[l for l in pg.evaluate("[...document.querySelectorAll('#log *')].map(e=>e.innerText).filter(t=>/Milestone/.test(t))")][:2])
    print('badges:',pg.evaluate("[...document.querySelectorAll('.sk .mile')].map(b=>b.closest('.sk').dataset.skill+':'+b.innerText).join(' ')"))
    # clog: fill every slot of the Monsters tab plus enough to pass 25%
    n=pg.evaluate("""(()=>{const S=RSD.S; let c=0; for(const t of CLOG_TABS) for(const p of t.pages) for(const [id] of p.items){ if(t.id==='monsters'||c<60){S.clog[id]=1;c++} } return c})()""")
    pg.wait_for_timeout(13000)
    print('logged',n,'| rank msg:',pg.evaluate("[...document.querySelectorAll('#log *')].map(e=>e.innerText).filter(t=>/Collection log rank/.test(t)).slice(-1)[0]||''")[:160])
    print('perk rare now', pg.evaluate("(()=>{try{return perk('rare')}catch(e){return 'n/a'}})()"))
    pg.evaluate("document.querySelector('[data-tab=options]')?.click()"); pg.wait_for_timeout(400)
    print('titles:',pg.evaluate("[...document.querySelectorAll('[data-title] option')].map(o=>o.textContent).join(' | ')"))
    pg.evaluate("(()=>{const s=document.querySelector('[data-title]'); s.value=s.options[s.options.length-1].value; s.dispatchEvent(new Event('change',{bubbles:true}))})()"); pg.wait_for_timeout(500)
    print('top bar:',pg.evaluate("document.getElementById('tot').textContent"))
    pg.evaluate("document.querySelector('[data-tab=skills]')?.click()"); pg.wait_for_timeout(300); pg.evaluate("document.querySelector('[data-view=journal]')?.click()"); pg.wait_for_timeout(500)
    pg.evaluate("document.querySelector('[data-jtab=log]')?.click()"); pg.wait_for_timeout(400)
    print('clog rank line:',pg.evaluate("document.querySelector('.clrank')?.innerText"))
    pg.evaluate("document.querySelector('[data-jtab=rec]')?.click()"); pg.wait_for_timeout(400)
    print('milestone rows:',pg.evaluate("document.querySelectorAll('.xmr').length"),'lit',pg.evaluate("document.querySelectorAll('.xmp .on').length")); pg.screenshot(path='/tmp/dv/recs.png',full_page=False)
    pg.evaluate("RSD.S.tgt.mining={t:'lv',v:99,from:0}; RSD.S.view='mining'; document.querySelector('[data-skill=mining]')?.click()"); pg.wait_for_timeout(800)
    print('target line:',pg.evaluate("document.querySelector('.tgtl')?.innerText"))
print('errors',sorted(set(errs))[:5])
