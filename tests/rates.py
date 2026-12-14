# in-game xp/h and gold/h of every non-combat action at sampled levels, read from the game's own cards
import json,time,re,subprocess
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
src=open('/tmp/cbal.py').read(); XPT=json.loads(re.search(r"XPT=(\[[^\]]*\])",src).group(1))
import sys
NC=sys.argv[1].split(',') if len(sys.argv)>1 else ['woodcutting','mining','fishing','hunter','thieving','agility','divination','archaeology','firemaking','cooking','smithing','fletching','crafting','herblore','runecrafting','construction','invention','summoning','prayer','sailing','dungeoneering','farming']
LVS=[1,10,20,30,40,50,60,70,80,90,99]
res={}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for L in LVS:
        pg=b.new_page(viewport={'width':1600,'height':1000}); pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500)
        belt=pg.evaluate(f"""(()=>{{const b={{}};for(const id in ITEMS){{const t=ITEMS[id].tool;if(!t||t.lv>{L})continue;const cur=b[t.skill];if(!cur||ITEMS[cur].tool.lv<t.lv)b[t.skill]=id}}return b}})()""")
        allsk=pg.evaluate("Object.keys(SKILLS)"); pg.close()
        st={'t':now,'guide':{'i':0,'on':0},'skills':{k:XPT[L-1] for k in allsk},'belt':belt,'built':{},'tab':'skills','view':'woodcutting'}
        pg=b.new_page(viewport={'width':1600,'height':1000}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(900); pg.evaluate("document.querySelectorAll('.modal').forEach(e=>e.remove())")
        for k in NC:
            pg.evaluate(f"document.querySelector('[data-skill={k}]')?.click()"); pg.wait_for_timeout(200)
            rows=[]
            cats=pg.evaluate("document.querySelectorAll('[data-gcat]').length")
            for ci in range(max(1,cats)):
             if cats: pg.evaluate(f"document.querySelectorAll('[data-gcat]')[{ci}]?.click()"); pg.wait_for_timeout(80)
             n=pg.evaluate("document.querySelectorAll('[data-grp]').length")
             for gi in range(max(1,n)):
                if n: pg.evaluate(f"document.querySelectorAll('[data-grp]')[{gi}]?.click()"); pg.wait_for_timeout(80)
                rows+=pg.evaluate("""(s)=>[...document.querySelectorAll('#acts [data-act]')].map(c=>{const id=c.dataset.act, ac=SKILLS[s].actions.find(a=>a.id===id); if(!ac) return null;
                  const meta=c.querySelector('.meta')?.innerText||''; const t=/([\\d.]+)s\\b/.exec(meta), xh=/([\\d,]+) xp\\/h/.exec(meta), fail=/(\\d+)% (fail|miss)/.exec(meta);
                  const v=o=>Object.entries(o||{}).reduce((q,[i,n])=>q+((ITEMS[i]||{}).value||0)*n,0);
                  const sec=t?+t[1]:null, f=fail?+fail[1]/100:0, gold=sec?Math.round(3600/sec*(v(ac.out)*(1-f)-v(ac.in))):null;
                  return {id, lv:ac.lv, grp:ac.group||'', locked:c.classList.contains('locked')||!!c.querySelector('.lock'), sec, xph:xh?+xh[1].replace(/,/g,''):null, gold}}).filter(Boolean)""", k)
            seen={}
            for r in rows: seen[r['id']]=r
            res.setdefault(k,{})[L]=list(seen.values())
        pg.close()
        print('level',L,'done',errs[:2],flush=True)
old=json.load(open('/tmp/skaudit/rates.json')) if len(sys.argv)>1 else {}
old.update(res); json.dump(old,open('/tmp/skaudit/rates.json','w'))
