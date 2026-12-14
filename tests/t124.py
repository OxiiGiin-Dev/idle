# excavation income, measured: 6h digging at a hotspot, then restore everything found and price it all
import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    pg=b.new_page(); pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500)
    TOOLS=json.loads(pg.evaluate("JSON.stringify(Object.fromEntries(Object.entries(ITEMS).filter(([k,v])=>v.tool&&v.tool.skill==='archaeology').map(([k,v])=>[k,v.tool.lv])))")); pg.close()
    for area,lv in (('dig_2_0',25),('dig_6_0',60),('dig_10_0',95)):
        matt=max([k for k,l in TOOLS.items() if l<=lv],key=lambda k:TOOLS[k])
        st={'skills':{'archaeology':XPT[lv-1],'smithing':XPT[lv-1]},'bank':{},'belt':{'archaeology':matt},'mig22':1,'view':'archaeology','tab':'skills','t':now-6*3600000,'guide':{'i':0,'on':0},'act':{'s':'archaeology','a':area}}
        pg=b.new_page(); pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(2500)
        r=(pg.evaluate("""(()=>{const S=RSD.S,B=S.bank,val=id=>(ITEMS[id]||{}).value||0;
          const dmg=Object.keys(B).filter(k=>k.startsWith('dmg_')), out={};
          let restoreGold=0,restoreCost=0,restoreTicks=0,n=0,matsUsed=0,shardsUsed=0;
          for(const d of dmg){const a=SKILLS.archaeology.actions.find(x=>x.id==='restore_'+d.slice(4)); const q=B[d]; n+=q;
            for(const [id,k] of Object.entries(a.in)){ if(/^dmg_/.test(id))continue; if(id==='relic_shard') shardsUsed+=k*q; else if(/^arch_mat/.test(id)) matsUsed+=k*q; else restoreCost+=val(id)*1.02*k*q; }
            restoreGold+=val('art_'+d.slice(4))*q; restoreTicks+=a.ticks*q; }
          const shards=B.relic_shard||0, mats=Object.entries(B).filter(([k])=>/^arch_mat/.test(k)).reduce((s,[k,v])=>s+v,0), matId=Object.keys(B).find(k=>/^arch_mat/.test(k));
          return {artefacts:n, shards, mats, shardVal:val('relic_shard'), matVal:matId?val(matId):0, restoreGold, restoreCost, restoreHours:restoreTicks*0.6/3600, shardsUsed, matsUsed, dmgVal: dmg.reduce((s,d)=>s+val(d)*B[d],0), other:Object.entries(B).filter(([k])=>!/^(dmg_|arch_mat|relic_shard)/.test(k)).map(([k,v])=>[k,v,val(k)]).filter(x=>x[2]*x[1]>500)}})()"""))
        H=6+r['restoreHours']
        sell_raw=r['shards']*r['shardVal']+r['mats']*r['matVal']+r['dmgVal']
        restored=r['restoreGold']-r['restoreCost']+(r['shards']-r['shardsUsed'])*r['shardVal']+(r['mats']-r['matsUsed'])*r['matVal']
        other=sum(v*x for k,v,x in r['other'])
        print(f"{area} lv{lv}: {r['artefacts']} artefacts in 6h, shards {r['shards']}, materials {r['mats']} | sell everything raw: {round((sell_raw+other)/6):,}/h | restore then sell: {round((restored+other)/H):,}/h (incl. {r['restoreHours']*60:.0f} min restoring) | other drops {round(other/6):,}/h")
        pg.close()
