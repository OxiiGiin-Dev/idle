# abilities: style resources, new abilities, auto-fire (live + offline) and its damage vs. no abilities
import json,time,sys
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
for k in ('XPT=','METALS=','FISHC='): exec([l for l in open('/tmp/cbal.py') if l.startswith(k)][0])
TIERS=[1,9,18,27,36,45,54,63,72,81,90,99]; HIDES=['rabbit','fox','boar','deer','lynx','wolf']
errs=[]
def seed(style,L,m,auto,bar,ago=1800000,extra=None):
    t=max(i for i,x in enumerate(TIERS) if x<=L); bank={FISHC[t]:4000}; cb={'hp':L}
    if style=='magic':
        eq={'weapon':{'id':f'wand_{t}','q':1},'body':{'id':f'robe_top_{t}','q':1},'legs':{'id':f'robe_skirt_{t}','q':1}}; sk=['magic','defence','vitality']; cb['spell']=extra or 'flame'
        for r in ('wind_rune','flame_rune','frost_rune','storm_rune','stone_rune','tide_rune'): bank[r]=90000
    elif style=='ranged':
        h=HIDES[min(t,5)]; eq={'weapon':{'id':f'bow_{t}','q':1},'ammo':{'id':METALS[t]+'_arrow','q':90000},'body':{'id':h+'_jerkin','q':1},'legs':{'id':h+'_leggings','q':1}}; sk=['ranged','defence','vitality']
    else:
        me=METALS[t]; eq={s:{'id':f'{me}_{n}','q':1} for s,n in [('head','full_helm'),('body','platebody'),('legs','platelegs'),('shield','kiteshield'),('weapon','sword')]}; sk=['attack','strength','defence','vitality']
    return {'skills':{k:XPT[L-1] for k in sk},'equip':eq,'bank':bank,'cb':cb,'bar':bar,'opt':{'autoAb':auto,'autoSpec':False},'loc':m.get('region') or 'farms','seen':{m.get('region') or 'farms':1},'view':'combat','tab':'skills','t':now-ago,'guide':{'i':0,'on':0},'act':{'s':'combat','a':m['id']}}
BARS={'melee':['heavy_blow','rend','cleave','decimate','slam','berserk','second_wind'],'ranged':['hunters_mark','pierce','deadshot','crippling','barrage','volley','second_wind'],'magic':['surge','unleash','firestorm','frost_nova','drain_life','second_wind','brace']}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx=b.new_context(viewport={'width':1300,'height':950})
    pg=ctx.new_page(); pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500)
    mons=json.loads(pg.evaluate("JSON.stringify(MONSTERS.filter(m=>!m.bounty&&!m.boss).map(m=>({id:m.id,lv:m.lv,region:m.region})))")); pg.close()
    def load(st,wait=500):
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(wait); pg.evaluate("document.querySelector('.modal')?.remove()"); return pg
    # 1. offline: 30 minutes with and without auto-fire
    if 'quick' not in sys.argv:
      for L in (30,60,90):
        m=sorted([x for x in mons if x['lv']<=L],key=lambda x:-x['lv'])[0]
        for style in ('melee','ranged','magic'):
            out=[]
            for auto in (False,True):
                pg=load(seed(style,L,m,auto,BARS[style])); r=pg.evaluate("(()=>{const S=RSD.S;return [S.kills[%s]||0,!!S.act]})()"%json.dumps(m['id'])); out.append(r); pg.close()
            k0,k1=out[0][0],out[1][0]
            print(f"L{L} {style:6} vs {m['id']:14} off {k0:4} kills{'' if out[0][1] else ' STOPPED'} | auto {k1:4} kills{'' if out[1][1] else ' STOPPED'} | {('+%d%%'%round((k1/k0-1)*100)) if k0 else '-'}")
    # 2. live: resources build, finisher spends, auto-fire fires, manual switch holds an ability back
    m=sorted([x for x in mons if x['lv']<=60],key=lambda x:-x['lv'])[0]
    for style in ('melee','ranged','magic'):
        fin={'melee':'decimate','ranged':'deadshot','magic':'unleash'}[style]
        st=seed(style,60,m,True,BARS[style],ago=0); st['autoOff']={fin:1}; pg=load(st,700)
        seen=set(); mx=0
        for i in range(70):
            pg.wait_for_timeout(600)
            r=pg.evaluate("(()=>{const S=RSD.S,a=S.act;return [Object.keys(S.cd), S.cb.fury||0, S.cb.charge||0, a&&a.foes?Math.max(0,...a.foes.map(f=>f.mk||0)):0, document.querySelector('.sres')?document.querySelector('.sres').innerText.replace(/\\n/g,' '):'NO METER']})()")
            seen|=set(r[0]); mx=max(mx,r[1],r[2],r[3])
        print(style,'auto used:',sorted(seen),'| peak resource',mx,'| finisher held back:',fin not in seen,'|',r[4][:60])
        if style=='melee': pg.screenshot(path='/tmp/dv/ab_live.png')
        # manual finisher
        pg.evaluate("RSD.S.mine.stam=40;RSD.S.mine.rest=0;RSD.S.cb.stun=0")
        pg.evaluate("document.querySelector('[data-abil=%s]')&&document.querySelector('[data-abil=%s]').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))"%(fin,fin)); pg.wait_for_timeout(200)
        print('   manual',fin,'on cooldown:',pg.evaluate("!!RSD.S.cd['%s']"%fin),'resource after:',pg.evaluate("(()=>{const S=RSD.S;return [S.cb.fury||0,S.cb.charge||0]})()"))
        if style=='magic':
            pg.click('[data-do=cbtab][data-k=opt]'); pg.wait_for_timeout(300); pg.screenshot(path='/tmp/dv/ab_edit.png',full_page=True)
            before=pg.evaluate("RSD.S.bar.join()"); pg.click('[data-do=abmove][data-d="1"]'); pg.wait_for_timeout(200); print('   reorder:',before,'->',pg.evaluate("RSD.S.bar.join()"))
            pg.click('[data-do=cbtab][data-k=battle]'); pg.wait_for_timeout(200); pg.click('[data-do=autoab]'); pg.wait_for_timeout(200); print('   switch off ->',pg.evaluate("RSD.S.opt.autoAb"))
        pg.close()
    pg=ctx.new_page(); pg.set_viewport_size({'width':390,'height':800}); pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(seed('ranged',60,m,True,BARS['ranged'],ago=0))))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(6000); pg.evaluate("document.querySelector('.modal')?.remove()"); pg.screenshot(path='/tmp/dv/ab_phone.png',full_page=True)
print('errors',errs[:4])
