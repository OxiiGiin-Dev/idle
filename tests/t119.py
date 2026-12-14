# 0.27: woodcutting drops (no techniques), fishing (no tackle; trophies in the log; aquarium tab), trapping (traps multiply catches), athletics (no training/race)
import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); errs=[]
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
TIERS=[1,9,18,27,36,45,54,63,72,81,90,99]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx=b.new_context(viewport={'width':1300,'height':950})
    def load(st,wait=1200):
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)[:200]))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(wait); pg.evaluate("document.querySelectorAll('.modal').forEach(e=>e.remove())"); return pg
    tabs=lambda pg: pg.evaluate("[...document.querySelectorAll('[data-grp],[data-gcat]')].map(b=>b.dataset.gcat||b.dataset.grp).join(', ')")
    base={'mig22':1,'tab':'skills','guide':{'i':0,'on':0}}
    pg=load(dict(base,t=now),500); TOOLS=json.loads(pg.evaluate("JSON.stringify(Object.fromEntries(Object.entries(ITEMS).filter(([k,v])=>v.tool).map(([k,v])=>[k,[v.tool.skill,v.tool.lv]])))")); pg.close()
    best=lambda sk,lv: max([k for k,(s2,l) in TOOLS.items() if s2==sk and l<=lv], key=lambda k: TOOLS[k][1])
    # 1 woodcutting: 3h offline at a level-60 tree
    st=dict(base,skills={k:XPT[59] for k in ('woodcutting','attack','strength','defence','smithing','crafting','fletching')},bank={},belt={'woodcutting':best('woodcutting',60)},view='woodcutting',t=now-3*3600000,act={'s':'woodcutting','a':'ironbark_logs'})
    pg=load(st,2000); bk=json.loads(pg.evaluate("JSON.stringify(RSD.S.bank)"))
    print('WC 3h:',{k:v for k,v in bk.items() if k in ('ironbark_logs','sticks','kindling','leaves','resin','honeycomb','bird_nest')},'acting',pg.evaluate("!!RSD.S.act"))
    print('  tabs:',tabs(pg),'| technique UI:',pg.evaluate("/Technique for|Old growth|ancient/i.test(document.querySelector('#mineui')?.innerText||'')"))
    pg.close()
    # 2 fishing: tabs, hot spot, trophies to the log (live), migration of an old save
    st=dict(base,skills={'fishing':XPT[60],'construction':XPT[60]},bank={'feather_lure':40,'tackle_box':1,'trophy_silverfry':3,'trophy_bluefin':1,'raw_silverfry':30},built={'trophy_wall':1},mounted={'reedperch':1},trophy={'silverfry':4,'reedperch':1,'bluefin':1},
            tackle={'lure':'feather_lure'},belt={'fishing':'pine_rod'},view='fishing',t=now,v=15)
    pg=load(st)
    print('FISH migrate: coins',pg.evaluate("RSD.S.bank.coins||0"),'| trophies in bank',pg.evaluate("Object.keys(RSD.S.bank).filter(k=>/^trophy_|lure|tackle_box/.test(k))"),'| log',pg.evaluate("JSON.stringify(Object.fromEntries(Object.entries(RSD.S.clog).filter(([k])=>k.startsWith('trophy_'))))"),'| trophy',pg.evaluate("JSON.stringify(RSD.S.trophy)"))
    print('  tabs:',tabs(pg),'| hot panel:',pg.evaluate("(document.querySelector('#mineui')?.innerText||'').match(/biting at the [a-z ]+/)?.[0]"))
    print('  wall perk (3 kinds logged):',pg.evaluate("perk('xp','fishing')"))
    pg.evaluate("TROPHY.ch=1; document.querySelector('[data-act=silverfry]')?.click()"); pg.wait_for_timeout(9000)
    print('  live with TROPHY.ch=1: log',pg.evaluate("RSD.S.clog.trophy_silverfry"),'bank trophies',pg.evaluate("Object.keys(RSD.S.bank).filter(k=>/^trophy_/.test(k)).length"),'| last msg:',[l for l in pg.inner_text('#log').split('\n') if 'trophy' in l][-1:])
    pg.evaluate("document.querySelector('[data-skill=journal],[data-sheet=journal],[data-do=journal]')?.click()"); pg.close()
    st['built']['aquarium']=1; st['aqua']=['silverfry','',''] ; pg=load(st); print('  with aquarium tabs:',tabs(pg)); pg.close()
    # 3 trapping: 1h offline at level 1 (1 trap) and level 96 (6 traps); migration of a caught trap
    for lv in (1,40,96):
        st=dict(base,skills={k:XPT[lv-1] for k in ('hunter','attack','strength','defence','smithing','crafting','fletching','agility')},bank={},belt={'hunter':best('hunter',lv)},view='hunter',t=now-3600000)
        pg=load(st,600); acts=json.loads(pg.evaluate("JSON.stringify(SKILLS.hunter.actions.filter(a=>!a.in&&!a.guild&&a.id!=='beehive'&&a.lv<=%d).map(a=>[a.id,a.lv,Object.keys(a.out)[0]]))"%lv)); pg.close()
        aid,alv,item=acts[-1]
        st['act']={'s':'hunter','a':aid}; pg=load(st,2000); xp=pg.evaluate("RSD.S.skills.hunter")-XPT[lv-1]; n=pg.evaluate("TRAPS.slots.filter(l=>lvl(RSD.S.skills.hunter)>=l).length")
        t=max(i for i,x in enumerate(TIERS) if x<=alv); target=12000*1.22**t
        print(f'  belt {pg.evaluate("RSD.S.belt.hunter")}'); print(f'TRAP lv{lv} {aid} (lv{alv}) traps={n}: xp/h {round(xp):,} = {xp/target:.2f}x target, {item} {pg.evaluate("RSD.S.bank[%s]||0"%json.dumps(item))}/h, acting {pg.evaluate("!!RSD.S.act")}')
        if lv==40: print('  tabs:',tabs(pg),'| card:',pg.evaluate("[...document.querySelectorAll('[data-act=%s] .wk')].map(e=>e.innerText).join(' | ')"%aid)[:200])
        pg.close()
    st=dict(base,skills={'hunter':XPT[30]},bank={},trap={'t':{'0':{'b':'rabbit','at':now-9e5,'r':now-6e5,'d':now+9e6,'st':'caught','n':7,'style':'cage','bait':'none','bait2':'none'}},'style':'cage','bait':'none'},view='hunter',t=now)
    pg=load(st,600); print('  old trap migrate:',pg.evaluate("JSON.stringify([Object.entries(RSD.S.bank).filter(([k])=>k!=='coins'),RSD.S.trap.t])")[:200]); pg.close()
    # 4 athletics
    st=dict(base,skills={'agility':XPT[60]},view='agility',t=now); pg=load(st)
    print('AGI tabs:',tabs(pg),'| race timer:',pg.evaluate("timers().filter(x=>/race/i.test(x.name)).length"))
    pg.evaluate("document.querySelector('[data-act]:not([disabled])')?.click()"); pg.wait_for_timeout(4000); print('  course runs:',pg.evaluate("!!RSD.S.act"),'| changelog top:',pg.evaluate("CHANGELOG[0][0]")); pg.close()
print('errors',sorted(set(errs))[:5])
