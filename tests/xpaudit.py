import json,time,re
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
TIERS=[1,9,18,27,36,45,54,63,72,81,90,99]
METAL=['bronze','iron','steel','cobalt','verdite','duskiron','azurite','embersteel','lunarite','celestium','celestium','celestium']
SK=['woodcutting','mining','fishing','hunter','divination','archaeology','smithing','crafting','cooking','herblore','fletching','firemaking','runecrafting','summoning','construction','thieving','agility','magic','prayer','necromancy','invention','farming','dungeoneering','sailing']
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    out={}
    for L in (30,60,90):
        t=max(i for i,x in enumerate(TIERS) if x<=L)
        st={'t':now,'guide':{'i':0,'on':0},'skills':{k:XPT[L-1] for k in SK+['attack','strength','defence','vitality']},'bank':{'coins':1}}
        pg=b.new_page(); pg.add_init_script("localStorage.setItem('runestone-idle-v1',%s)"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500)
        # put the best tools the level allows on the belt
        r=pg.evaluate("""(L)=>{const S=RSD.S; const res={};
          const TOOLS=Object.keys(RSD.ITEMS).filter(id=>RSD.ITEMS[id].tool);
          for(const id of TOOLS){const it=RSD.ITEMS[id],s=it.tool.skill; if(it.tool.lv<=L&&(!S.belt[s]||RSD.ITEMS[S.belt[s]].tool.lv<it.tool.lv)) {S.belt[s]=id; S.bank[id]=1;}}
          for(const k of %s){ let best=null;
            for(const a of SKILLS[k].actions){ if(a.lv>L||a.once||a.guild) continue; const h=RSD.card(k,a); const m=h.match(/([\\d,]+) xp\\/h/); if(!m) continue; const v=+m[1].replace(/,/g,''); if(!best||v>best[1]) best=[a.name,v,a.lv]; }
            res[k]=best; }
          return res; }"""%json.dumps(SK), L)
        target=12000*1.22**t
        print(f'--- level {L}: target ~{target:,.0f} xp/h (XPH tier {t})')
        for k in SK:
            v=r.get(k)
            print(f'{k:<14}', '-' if not v else f'{v[1]:>9,}  {v[1]/target:4.2f}x  {v[0]} (lv {v[2]})')
        pg.close()
