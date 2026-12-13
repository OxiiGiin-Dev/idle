# expert kits: tab on every non-combat skill, thread rate, making pieces, set bonuses, tool + off-hand pair
import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); errs=[]
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx=b.new_context(viewport={'width':1300,'height':950})
    def load(st,wait=900,vp=None):
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        if vp: pg.set_viewport_size(vp)
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(wait); pg.evaluate("document.querySelector('.modal')?.remove()"); return pg
    pg=load({'skills':{},'t':now,'guide':{'i':0,'on':0}}); kits=json.loads(pg.evaluate("JSON.stringify(Object.keys(KITS))")); allsk=json.loads(pg.evaluate("JSON.stringify(SKILL_ORDER)")); pg.close()
    print(len(kits),'kits; skills without one:',[k for k in allsk if k not in kits])
    sk={k:XPT[89] for k in allsk}
    bank={'coins':30000000,'linen':50000,'embersteel_bar':2000,'azurite_bar':2000,'plank_7':2000,'plank_8':2000,'glass':3000,'amethyst':500,'starstone':200,'storm_rune':20000,'charcoal':9000,'potion_5':200,'potion_6':200,'potion_7':200}
    st={'skills':sk,'bank':bank,'bankX':20,'kit':{'th':{k:5000 for k in kits},'x':{},'own':{}},'mig22':1,'view':'woodcutting','tab':'skills','t':now,'guide':{'i':0,'on':0}}
    pg=load(st); missing=[]
    def opentab(k):
        pg.evaluate("document.querySelector('.modal')?.remove()")
        pg.evaluate(f"(()=>{{const b=document.querySelector('[data-view={k}]')||document.querySelector('[data-skill={k}]'); if(b) b.click();}})()"); pg.wait_for_timeout(250)
        if pg.evaluate("RSD.S.view")!=k: return 'noview'
        JS="(()=>{const t=document.querySelector('[data-grp=\"Expert kit\"]'); if(t){t.click();return 1} return 0})()"
        if not pg.evaluate(JS):
            for i in range(pg.evaluate("document.querySelectorAll('[data-gcat]').length")):
                pg.evaluate(f"document.querySelectorAll('[data-gcat]')[{i}]?.click()"); pg.wait_for_timeout(150)
                if pg.evaluate(JS): break
            else: return 'notab'
        pg.wait_for_timeout(200); return 'ok' if pg.query_selector('.kit') else 'nopanel'
    made={}
    for k in kits:
        r=opentab(k)
        if r!='ok' and not pg.query_selector('.kit'): missing.append((k,r)); continue
        n=0
        for i in range(8):
            if not pg.evaluate("(()=>{const b=document.querySelector('.kit [data-do=kitmake]:not([aria-disabled])'); if(b){b.click();return 1} return 0})()"): break
            pg.wait_for_timeout(120); n+=1
        left=pg.eval_on_selector_all('.kit [data-do=kitmake]','e=>e.map(x=>x.dataset.p+": "+x.parentElement.querySelector("small.lock,small.good:last-of-type").innerText)')
        made[k]=n
        if left: print('  not made',k,left[:3])
    print('tab problems:',missing); print('made per skill:',made)
    print('woodcutting owns',pg.evaluate("JSON.stringify(RSD.S.kit.own.woodcutting)"),'threads left',pg.evaluate("RSD.S.kit.th.woodcutting"),'gold',pg.evaluate("RSD.S.bank.coins"))
    opentab('woodcutting'); print('wc summary:',pg.evaluate("[...document.querySelectorAll('.kit p.info')].map(e=>e.innerText).join(' | ')")[:600]); pg.screenshot(path='/tmp/dv/kit_d.png',full_page=True)
    opentab('smithing'); print('smithing:',pg.evaluate("[...document.querySelectorAll('.kit p.info')][1].innerText")); pg.close()
    pg=load(dict(st,view='cooking'),vp={'width':390,'height':800}); pg.evaluate("[...document.querySelectorAll('[data-gcat],[data-grp]')].find(b=>/Expert/.test(b.innerText))?.click()"); pg.wait_for_timeout(200)
    if not pg.query_selector('.kit'): pg.evaluate("document.querySelector('[data-grp=\"Expert kit\"]')?.click()"); pg.wait_for_timeout(200)
    print('phone overflow:',pg.evaluate("[...document.querySelectorAll('.kit *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).length")); pg.screenshot(path='/tmp/dv/kit_m.png',full_page=True); pg.close()
    pg=load({'skills':{},'t':now,'guide':{'i':0,'on':0}}); FIRST=pg.evaluate('SKILLS.woodcutting.actions[0].id'); pg.close()
    # thread rate: 2h offline woodcutting at level 60, no kit
    for own in ({},{'woodcutting':{'tool':1,'off':1,'head':1,'hands':1,'feet':1,'legs':1,'body':1}}):
        st2={'skills':{},'bank':{},'kit':{'th':{},'x':{},'own':own},'mig22':1,'view':'woodcutting','tab':'skills','t':now-3600000,'guide':{'i':0,'on':0},'act':{'s':'woodcutting','a':FIRST}}
        pg=load(st2); a=pg.evaluate("JSON.stringify(SKILLS.woodcutting.actions.filter(a=>a.lv<=60).map(a=>a.id).slice(-3))")
        print('own' if own else 'none','-> 1h from level 1: threads',pg.evaluate("RSD.S.kit.th.woodcutting||0"),'acting',pg.evaluate("!!RSD.S.act"),'xp',round(pg.evaluate("RSD.S.skills.woodcutting")),'logs',pg.evaluate("Object.entries(RSD.S.bank).filter(([k])=>/log/.test(k)).map(x=>x.join(':')).join()"),'| actions',a); pg.close()
print('errors',errs[:4])
