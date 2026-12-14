# every action/monster card on every skill and tab: wrapping stat lines, wrapping titles, overflow, font sizes
import json,time,sys,collections
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
VP=[(1280,720),(1920,1080),(390,800)] if len(sys.argv)<2 else [tuple(map(int,sys.argv[1].split('x')))]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for W,H in VP:
        pg=b.new_page(viewport={'width':W,'height':H})
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(800)
        order=json.loads(pg.evaluate("JSON.stringify(SKILL_ORDER.filter(k=>SKILLS[k]))"))
        st={'t':now,'skills':{k:1300000 for k in order},'bank':{'coins':9e9},'guide':{'i':0,'on':0},'tab':'skills','view':'woodcutting'}
        pg.close(); pg=b.new_page(viewport={'width':W,'height':H}); pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st))); pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(1000); pg.evaluate("document.querySelectorAll('.modal').forEach(e=>e.remove())")
        issues=collections.Counter(); samp={}; ex={}; sizes=collections.Counter(); cards=0
        def scan(where):
            global cards, samp
            r=pg.evaluate("""()=>{const out=[];for(const c of document.querySelectorAll('#acts .act, #acts .mon, .act')){const cr=c.getBoundingClientRect(); if(!cr.width) continue;
              const h3=c.querySelector('h3'), m=c.querySelector('.meta'); const lh=x=>parseFloat(getComputedStyle(x).lineHeight)||parseFloat(getComputedStyle(x).fontSize)*1.3;
              const o={id:c.dataset.act||c.dataset.mon||'', w:Math.round(cr.width), h:Math.round(cr.height), mt:m?[...m.children].map(e=>e.innerText).join(' | '):'', wk:[...c.querySelectorAll('.wk')].map(e=>e.innerText).join(' || ')};
              if(h3) o.h3wrap = h3.getBoundingClientRect().height > lh(h3)*1.5;
              if(m){const sp=[...m.children].filter(e=>e.getBoundingClientRect().width&&!e.classList.contains('br')); o.metawrap = new Set(sp.map(e=>Math.round(e.getBoundingClientRect().top))).size > m.querySelectorAll('.br').length+1;}
              o.orphan = [...c.querySelectorAll('.req')].some(q=>{const it=[...q.children].filter(e=>e.getBoundingClientRect().width); if(it.length<3) return false; const tops=it.map(e=>Math.round(e.getBoundingClientRect().top)); const last=tops[tops.length-1]; return tops.filter(t=>t===last).length===1 && new Set(tops).size>1;});
              o.wkwrap = [...c.querySelectorAll('.wk')].some(e=>e.getBoundingClientRect().height>parseFloat(getComputedStyle(e).fontSize)*2.2);
              o.over = [...c.querySelectorAll('*')].some(e=>e.scrollWidth>e.clientWidth+2 && getComputedStyle(e).overflow!=='visible');
              o.sizes=[...new Set([...c.querySelectorAll('span,div,small,b,p')].filter(e=>e.childNodes.length&&[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())).map(e=>e.className.split(' ')[0]+':'+getComputedStyle(e).fontSize))];
              out.push(o)} return out}""")
            for o in r:
                cards+=1
                for k in ('h3wrap','metawrap','over','orphan','wkwrap'):
                    if o.get(k): issues[k]+=1; ex.setdefault(k,[]).append(where+':'+o['id']); samp.setdefault(k,{}).setdefault(where.split('#')[0],o['mt'] if k=='metawrap' else o['wk'])
                for s in o['sizes']: sizes[s]+=1
        for k in order+['combat']:
            pg.evaluate("document.querySelector('[data-tab=skills]')?.click()"); pg.wait_for_timeout(100)
            kk='attack' if k=='combat' else k
            pg.evaluate(f"(()=>{{const b=document.querySelector('[data-skill={kk}]'); if(b) b.click(); else {{RSD.S.view='{k}'}}}})()"); pg.wait_for_timeout(350)
            n=pg.evaluate("document.querySelectorAll('[data-grp]').length")
            scan(k)
            for i in range(n):
                pg.evaluate(f"document.querySelectorAll('[data-grp]')[{i}]?.click()"); pg.wait_for_timeout(120); scan(k+'#'+str(i))
                m=pg.evaluate("document.querySelectorAll('[data-gcat]').length")
            pg.evaluate("document.querySelectorAll('.modal,.menu').forEach(e=>e.remove())")
        print(f'== {W}x{H}: {cards} card views; issues', dict(issues))
        for k,v in ex.items(): print('  ',k,len(set(v)),sorted(set(v))[:14])
        [print('  SAMPLE',k,sk,'::',t[:150]) for k in ('metawrap','wkwrap') for sk,t in samp.get(k,{}).items()]
        print('  text sizes in cards:', sorted(sizes.items(), key=lambda x:-x[1])[:24])
        pg.close()
