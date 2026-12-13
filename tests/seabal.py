import json,time,sys
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
TIERS=[1,9,18,27,36,45,54,63,72,81,90,99]
SHIP=['raft','raft','raft','sloop','sloop','sloop','brig','brig','brig','galleon','galleon','galleon']
NCREW={'raft':1,'sloop':2,'brig':3,'galleon':4}
HOURS=float(sys.argv[1]) if len(sys.argv)>1 else 3
ONLY=[int(x) for x in sys.argv[2].split(',')] if len(sys.argv)>2 else [1,4,7,10,11]
OFF=int(sys.argv[3]) if len(sys.argv)>3 else 4
UP=int(sys.argv[4]) if len(sys.argv)>4 else 0
SH=['raft','sloop','brig','galleon']
CB=int(sys.argv[5]) if len(sys.argv)>5 else 0
KITS=int(sys.argv[6]) if len(sys.argv)>6 else 0
def crew(n,stat,L): 
    b=CB or 2+L//10
    return [{'name':f'The Test {k}','fight':b+(3 if stat=='fight' else 0),'sail':b+(3 if stat=='sail' else 0),'scout':b+(3 if stat=='scout' else 0),'traits':[],'lv':1,'v':0,'pay':{'type':'share','amt':.15}} for k in range(n)]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx=b.new_context(); errs=[]
    print(f'{HOURS}h per row'); print('dest lv order  voyages  gold/h   chests/h pearls/h  sxp/h  rations/h ship legends')
    for i in ONLY:
        for order,stat in (('haul','sail'),('dive','scout'),('raid','fight')):
            L=min(99,TIERS[i]+OFF); sh=SH[min(3,SH.index(SHIP[i])+UP)]
            sk={k:XPT[L-1] for k in ['sailing','attack','strength','defence','vitality']}
            st={'skills':sk,'bank':dict({'rations':100000,'coins':0,'plank_0':10000,'plank_3':10000,'plank_6':10000,'plank_9':10000},**({'ship_kit_0':10000,'ship_kit_1':10000,'ship_kit_2':10000,'ship_kit_3':10000} if KITS else {})),'built':{sh:1},'view':'sailing','tab':'skills','t':now-int(HOURS*3600000),'guide':{'i':0,'on':0},
                'sea':{'crews':crew(NCREW[sh],stat,L),'offers':[],'offAt':now+9e9,'isl':[],'found':[],'dest':f'voyage{i}','auto':1,'order':order,'ship':sh},'act':{'s':'sailing','a':f'voyage{i}'}}
            pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
            pg.add_init_script("localStorage.setItem('runestone-idle-v1',%s)"%json.dumps(json.dumps(st)))
            pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(600)
            r=pg.evaluate("(()=>{const S=RSD.S;return [S.st.voyages||0,S.bank.coins||0,S.bank.sea_chest||0,S.bank.pearl||0,Math.round(S.skills.sailing-%d),100000-(S.bank.rations||0),Object.keys(S.built).join('+')||'SUNK',JSON.stringify(S.sea.legends),!!S.act,40000-['plank_0','plank_3','plank_6','plank_9'].reduce((n,k)=>n+(S.bank[k]||0),0),['ship_kit_0','ship_kit_1','ship_kit_2','ship_kit_3'].reduce((n,k)=>n+(S.bank[k]?10000-S.bank[k]:0),0),Math.round(S.skills.construction||0)]})()"%sk['sailing'])
            print(f"{i:>3} {L:>3} {order:<5} {r[0]:>6} {r[1]/HOURS:>9.0f} {r[2]/HOURS:>8.1f} {r[3]/HOURS:>8.1f} {r[4]/HOURS:>8.0f} {r[5]/HOURS:>7.0f}   {r[6]} {r[7]} act:{r[8]} planks/h {r[9]/HOURS:.1f} kits/h {r[10]/HOURS:.1f} bxp {r[11]}")
            pg.close()
    print('errors',errs)
