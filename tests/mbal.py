import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0]); exec([l for l in open('/tmp/cbal.py') if l.startswith('METALS=')][0]); exec([l for l in open('/tmp/cbal.py') if l.startswith('FISHC=')][0])
TIERS=[1,9,18,27,36,45,54,63,72,81,90,99]
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx=b.new_context()
    pg=ctx.new_page(); pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500)
    info=json.loads(pg.evaluate("JSON.stringify({mons:MONSTERS.filter(m=>!m.bounty&&!m.boss).map(m=>({id:m.id,lv:m.lv,tier:m.tier,region:m.region,weak:m.weak,resist:m.resist})),spells:SPELLS.map(s=>({id:s.id,lv:s.lv,max:s.max,runes:s.runes,els:s.els||null}))})")); pg.close()
    print('spells', [(s['id'],s['lv'],s['max']) for s in info['spells']])
    for L in (25,40,60,80,95):
        t=max(i for i,x in enumerate(TIERS) if x<=L)
        cand=[m for m in info['mons'] if m['lv']<=L+3]; cand.sort(key=lambda m:-m['lv']); ms=cand[:2]
        lances=[s for s in info['spells'] if not s['els'] and s['lv']<=L]; bursts=[s for s in info['spells'] if s['els'] and s['lv']<=L]
        for m in ms:
            row=[]
            for label,sp in (('melee',None),('lance',lances[-1] if lances else None),('burst',bursts[-1] if bursts else None)):
                if label!='melee' and not sp: row.append(f'{label}: -'); continue
                bank={FISHC[t]:2000}
                if sp:
                    for r in sp['runes']: bank[r]=50000
                    bank['wind_rune']=50000
                    eq={'weapon':{'id':f'wand_{t}','q':1},'body':{'id':f'robe_top_{t}','q':1},'legs':{'id':f'robe_skirt_{t}','q':1}}
                    sk={k:XPT[L-1] for k in ['magic','defence','vitality']}; cb={'hp':L,'spell':sp['id']}
                else:
                    me=METALS[t]; eq={s:{'id':f'{me}_{n}','q':1} for s,n in [('head','full_helm'),('body','platebody'),('legs','platelegs'),('shield','kiteshield'),('weapon','sword')]}
                    sk={k:XPT[L-1] for k in ['attack','strength','defence','vitality']}; cb={'hp':L}
                st={'skills':sk,'equip':eq,'bank':bank,'cb':cb,'loc':m.get('region') or 'farms','seen':{m.get('region') or 'farms':1},'view':'combat','tab':'skills','t':now-1800000,'guide':{'i':0,'on':0},'act':{'s':'combat','a':m['id']}}
                pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
                pg.add_init_script("localStorage.setItem('runestone-idle-v1',%s)"%json.dumps(json.dumps(st)))
                pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(450)
                r=pg.evaluate("(()=>{const S=RSD.S; return [S.kills[%s]||0, 2000-(S.bank[%s]||0), !!S.act, S.cb.spell]})()"%(json.dumps(m['id']),json.dumps(FISHC[t])))
                row.append(f"{label}{'('+sp['id']+' max'+str(sp['max'])+')' if sp else ''}: {r[0]} kills, {r[1]} food{'' if r[2] else ' STOPPED'}")
                pg.close()
            print(f"L{L} vs {m['id']} (lv{m['lv']}, weak {m['weak']}):  "+'  |  '.join(row))
print(errs[:3])
