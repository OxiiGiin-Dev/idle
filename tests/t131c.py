from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(); e=[]; pg.on('pageerror',lambda x:e.append(str(x)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(900); pg.evaluate("document.querySelector('.modal')?.remove()")
    r=pg.evaluate("""(()=>{const out=[];for(const k of SKILL_ORDER.filter(k=>SKILLS[k])){document.querySelector('.ulm')?.remove(); const b=document.createElement('button'); b.dataset.do='unlocks'; b.dataset.k=k; document.body.appendChild(b); b.click(); b.remove(); out.push(k+':'+document.querySelectorAll('.ulr').length)} return out.join(' ')})()""")
    print(r); print('errors',e[:3])
