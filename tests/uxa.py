import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    pg0=b.new_page(); pg0.goto('file:///home/claude/runestone/index.html'); pg0.wait_for_timeout(500); order=pg0.evaluate("SKILL_ORDER"); pg0.close()
    st={'skills':{k:XPT[69] for k in order},'bank':{'coins':123456,'iron_ore':500,'pine_logs':800,'raw_bluefin':60,'steel_bar':40,'bones':50},'built':{'bunkhouse':1,'hearth':1,'trophy_wall':1,'aquarium':1,'bp_table':1},'tab':'skills','t':now,'guide':{'i':0,'on':0},'seen':{'farms':1,'greywood':1},'bonfire':{'t':0,'left':5000,'full':5000}}
    rows=[]
    for mob in (True,False):
        ctx=b.new_context(viewport={'width':390,'height':844} if mob else {'width':1300,'height':900},is_mobile=mob,has_touch=mob); pg=ctx.new_page(); errs=[]
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(900); pg.evaluate("document.querySelector('.modal')?.remove()")
        for v in order+['combat','market','scores','journal','workers','map','prestige']:
            pg.evaluate("(v)=>{RSD.S.view=v; window.scrollTo(0,0)}",v); pg.evaluate("document.querySelector('[data-view], [data-skill]') && 0"); 
            pg.evaluate("(v)=>{const b=document.querySelector(`[data-skill='${v}'],[data-view='${v}']`); if(b) b.click();}",v); pg.wait_for_timeout(250)
            m=pg.evaluate("""()=>{const q=s=>document.querySelector(s), tabs=document.querySelectorAll('.gtabs [data-grp]').length, gt=q('.gtabs'), mu=q('#mineui'), fa=q('#acts [data-act], #acts .act, .mrow, .hsrow');
              const y=e=>e?Math.round(e.getBoundingClientRect().top+scrollY):null, h=e=>e?Math.round(e.getBoundingClientRect().height):0;
              const small=[...document.querySelectorAll('button,[role=tab],select,input')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.height&&(r.height<34||r.width<34)&&!e.disabled}).length;
              const tiny=[...document.querySelectorAll('#stage *, .stage *')].filter(e=>e.children.length===0&&e.textContent.trim()&&parseFloat(getComputedStyle(e).fontSize)<12).length;
              return {tabs, tabH:h(gt), mineH:h(mu), firstY:y(fa), cards:document.querySelectorAll('#acts [data-act]').length, small, tiny, pageH:document.documentElement.scrollHeight}}""")
            rows.append((mob,v,m))
            if v in ('construction','smithing','fishing','agility','invention','combat','market','firemaking','thieving','woodcutting'): pg.screenshot(path=f"/tmp/dv/ux_{'m' if mob else 'd'}_{v}.png")
        if mob:
            for t in ('bank','gear','options'):
                pg.evaluate("(t)=>{const b=document.querySelector(`.mnav [data-sheet='${t}']`); if(b) b.click();}",t); pg.wait_for_timeout(300); pg.screenshot(path=f"/tmp/dv/ux_m_sheet_{t}.png")
        ctx.close()
    print('view           mob: tabs tabH mineH firstCardY cards small tiny pageH | desk: tabs tabH firstY')
    d={(mob,v):m for mob,v,m in rows}
    for v in [r[1] for r in rows if r[0]]:
        a=d[(True,v)]; c=d[(False,v)]
        print(f"{v:<14} {a['tabs']:>3} {a['tabH']:>5} {a['mineH']:>5} {str(a['firstY']):>6} {a['cards']:>4} {a['small']:>4} {a['tiny']:>4} {a['pageH']:>6} | {c['tabs']:>3} {c['tabH']:>4} {str(c['firstY']):>5}")
