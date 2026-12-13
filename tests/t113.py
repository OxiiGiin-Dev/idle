# expert kits 0.24: items in the bank, fixed thread totals, thread pouch, sensible materials, 0.23 migration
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
    pg=load({'skills':{},'t':now,'guide':{'i':0,'on':0}}); kits=json.loads(pg.evaluate("JSON.stringify(Object.keys(KITS))")); allsk=json.loads(pg.evaluate("JSON.stringify(SKILL_ORDER)"))
    mats=json.loads(pg.evaluate("JSON.stringify([...new Set(Object.values(KITS).flatMap(K=>[K.tool,K.off].filter(Boolean).flatMap(t=>Object.keys(t[3]))))])")); FIRST=pg.evaluate('SKILLS.cooking.actions[0].id'); FIN=pg.evaluate('JSON.stringify(SKILLS.cooking.actions[0].in)'); pg.close()
    sk={k:XPT[97] for k in allsk}; bank={m:5000 for m in mats}; bank.update({'coins':60000000,'linen':50000})
    st={'skills':sk,'bank':bank,'bankX':40,'kit':{'th':{k:400 for k in kits},'fd':{k:400 for k in kits},'x':{}},'mig22':1,'view':'woodcutting','tab':'skills','t':now,'guide':{'i':0,'on':0}}
    pg=load(st)
    def opentab(k):
        pg.evaluate(f"(()=>{{const b=document.querySelector('[data-view={k}]')||document.querySelector('[data-skill={k}]'); if(b) b.click();}})()"); pg.wait_for_timeout(250)
        JS="(()=>{const t=document.querySelector('[data-grp=\"Expert kit\"]'); if(t){t.click();return 1} return 0})()"
        if not pg.evaluate(JS):
            for i in range(pg.evaluate("document.querySelectorAll('[data-gcat]').length")):
                pg.evaluate(f"document.querySelectorAll('[data-gcat]')[{i}]?.click()"); pg.wait_for_timeout(150)
                if pg.evaluate(JS): break
        pg.wait_for_timeout(200); return bool(pg.query_selector('.kit'))
    made={}; bad=[]
    for k in kits:
        if not opentab(k): bad.append(k); continue
        n=0
        for i in range(8):
            if not pg.evaluate("(()=>{const b=document.querySelector('.kit [data-do=kitmake]:not([aria-disabled])'); if(b){b.click();return 1} return 0})()"): break
            pg.wait_for_timeout(120); n+=1
        made[k]=n
        left=pg.eval_on_selector_all('.kit [data-do=kitmake]','e=>e.map(x=>x.dataset.p)')
        if left: print('  not made',k,left)
    print('no panel:',bad); print('made:',made)
    print('threads left (cap 400/360/300 spent):',pg.evaluate("JSON.stringify([RSD.S.kit.th.woodcutting,RSD.S.kit.th.hunter,RSD.S.kit.th.agility])"),'kit items in bank:',pg.evaluate("Object.keys(RSD.S.bank).filter(k=>k.startsWith('kit_')).length"))
    opentab('woodcutting'); print('wc:',pg.evaluate("[...document.querySelectorAll('.kit p.info')].map(e=>e.innerText).join(' | ')")[:420]); pg.screenshot(path='/tmp/dv/kit_d.png',full_page=True)
    # wear a piece: still counts
    pg.evaluate("document.querySelectorAll('button').forEach(b=>{if(b.innerText.trim()==='Bank')b.click()})"); pg.wait_for_timeout(300)
    n0=pg.evaluate("document.querySelectorAll('[data-bank^=kit_woodcutting]').length"); pg.evaluate("document.querySelector('[data-bank=kit_woodcutting_head]').click()"); pg.wait_for_timeout(200)
    opts=pg.eval_on_selector_all('.menu button','e=>e.map(x=>x.innerText.split(\" \")[0])'); print('bank menu:',opts); pg.click('.menu button:has-text("Wear")'); pg.wait_for_timeout(250)
    opentab('woodcutting'); print('worn hat still counts:',pg.evaluate("document.querySelector('.kit h4.grp small')?.innerText || [...document.querySelectorAll('.kit h4.grp')].pop().innerText"),pg.evaluate("JSON.stringify(RSD.S.equip.head)"))
    pg.locator('button:has-text("Gear")').nth(1).click(); pg.wait_for_timeout(300); pg.hover('[data-thr=cooking]'); pg.wait_for_timeout(400)
    print('pouch slots:',pg.evaluate("document.querySelectorAll('[data-thr]').length"),'| tip:',pg.evaluate("document.querySelector('#tip')?.innerText || [...document.querySelectorAll('.tip')].map(e=>e.innerText).join()").replace('\n',' / ')[:300]); pg.screenshot(path='/tmp/dv/kit_pouch.png',clip={'x':900,'y':80,'width':400,'height':860}); pg.close()
    # migration from 0.23 flags
    st3={'skills':sk,'bank':{'coins':5},'kit':{'th':{'cooking':5000,'mining':3},'x':{},'own':{'cooking':{'tool':1,'head':1},'mining':{'body':1}}},'mig22':1,'view':'cooking','tab':'skills','t':now,'guide':{'i':0,'on':0}}
    pg=load(st3); print('migrated:',pg.evaluate("JSON.stringify([Object.keys(RSD.S.bank).filter(k=>k.startsWith('kit_')),RSD.S.kit.th,RSD.S.kit.fd])")); pg.close()
    # finding threads: 3h offline cooking near the cap
    st4={'skills':{'cooking':XPT[20]},'bank':json.loads(FIN.replace('1','99999')) if FIN!='undefined' else {},'kit':{'th':{'cooking':10},'fd':{'cooking':397},'x':{}},'mig22':1,'view':'cooking','tab':'skills','t':now-3*3600000,'guide':{'i':0,'on':0},'act':{'s':'cooking','a':FIRST}}
    for k in list(st4['bank']): st4['bank'][k]=99999
    pg=load(st4); print('near cap after 3h:',pg.evaluate("JSON.stringify([RSD.S.kit.fd.cooking,RSD.S.kit.th.cooking,!!RSD.S.act])"))
    pg.evaluate("RSD.S.kit.fd.cooking=10;RSD.S.kit.th.cooking=10;RSD.S.kit.x.cooking=1e9"); pg.wait_for_timeout(4000); print('log:',[l for l in pg.inner_text('#log').split('\n') if 'thread' in l][-2:]); pg.close()
    st4['kit']={'th':{},'fd':{},'x':{}}; st4['t']=now-10*3600000
    pg=load(st4,1500); print('10h cooking from level 21: threads',pg.evaluate("RSD.S.kit.fd.cooking||0"),'level',pg.evaluate("lvl(RSD.S.skills.cooking)"),'other skills found',pg.evaluate("Object.keys(RSD.S.kit.fd).filter(k=>k!=='cooking'&&RSD.S.kit.fd[k]).length")); pg.close()
print('errors',errs[:4])
