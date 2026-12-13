import json,time,re,random
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
XPT=json.loads(re.search(r"XPT=(\[[^\]]*\])",open('/tmp/cbal.py').read()).group(1))
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S;"+js+"})()")
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); E=[]
    # A. off-hand weapon survives reload?
    pg=b.new_page(); pg.on('pageerror',lambda x:E.append('A '+str(x)))
    sv={'t':now,'guide':{'i':0,'on':0},'skills':{'attack':XPT[30]},'equip':{'weapon':{'id':'iron_sword','q':1},'shield':{'id':'iron_dagger','q':1}},'cb':{'dot':{'t':'poison','left':3,'next':1,'dmg':2}}}
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(sv)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500)
    print('A offhand after load:', run(pg,"return JSON.stringify([S.equip, S.bank.iron_dagger||0])"))
    # salvage keys
    print('salv:', pg.evaluate("JSON.stringify(['iron_sword','iron_dagger','copper_ring','wand_3','orb_3','longbow_3','bow_3'].map(i=>[i,RSD.ITEMS[i].salv||null]))"))
    # tick cost
    print('tick ms:', pg.evaluate("(()=>{const t=performance.now(); for(let i=0;i<2000;i++) RSD.step&&RSD.step(); return RSD.step? (performance.now()-t)/2000 : 'no RSD.step'})()"))
    pg.close()
    # B. fuzz: random clicks on a rich save, desktop and mobile
    sk={k:XPT[84] for k in ['attack','strength','defence','vitality','ranged','magic','prayer','slayer','necromancy','woodcutting','mining','fishing','hunter','farming','thieving','agility','dungeoneering','divination','archaeology','sailing','firemaking','cooking','smithing','fletching','crafting','herblore','runecrafting','construction','summoning','invention']}
    for vp,mob in [({'width':1366,'height':900},False),({'width':390,'height':844},True)]:
        pg=b.new_page(viewport=vp,is_mobile=mob,has_touch=mob); errs=[]; last=['']
        pg.on('pageerror',lambda x:errs.append(str(x)[:150]+' AFTER '+last[0]))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(300)
        bank=pg.evaluate("(()=>{const o={coins:5e7}; const ids=Object.keys(RSD.ITEMS); for(let i=0;i<ids.length;i+=3) o[ids[i]]=RSD.ITEMS[ids[i]].stack?500:3; for (const k of ['bronze_bar','iron_bar','pine_logs','plank_0','plank_1','linen','turnip_seed','flax_seed','bladefin','wind_rune','bones']) o[k]=500; return o})()")
        sv={'t':now,'guide':{'i':0,'on':0},'skills':sk,'bank':bank,'bankX':200,'qdone':{'pale_gate':1},'built':{'bunkhouse':1,'bunkhouse_0_0':1,'bunkhouse_1_0':1,'raft':1},'cb':{'hp':85},'pray':{'pp':200}}
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(sv)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(600)
        random.seed(7)
        JS="""(seed)=>{ const els=[...document.querySelectorAll('button,[data-act],[data-bank],[data-skill],[data-mi],select')].filter(e=>e.offsetParent && !/reset|import|bakload|sndplay|bakdl/.test((e.dataset.do||'')+Object.keys(e.dataset).join()) && e.type!=='file');
          if(!els.length) return 'none'; const e=els[Math.floor(seed*els.length)]; const d=Object.entries(e.dataset).map(([k,v])=>k+'='+v).join(',')||e.textContent.trim().slice(0,20);
          if(e.tagName==='SELECT'){ const o=e.options[Math.floor(seed*7919)%e.options.length]; if(o){e.value=o.value; e.dispatchEvent(new Event('change',{bubbles:true}));} } else { const r=e.getBoundingClientRect(); e.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:r.x+5,clientY:r.y+5})); } return d; }"""
        for i in range(2500):
            try: last[0]=pg.evaluate(JS, random.random()) or ''
            except Exception as ex: errs.append('EVAL '+str(ex)[:100]); break
            if i%50==0: pg.wait_for_timeout(120)
        uniq={}
        for e in errs: uniq[e.split(' AFTER ')[0]]=e
        print('FUZZ', 'mobile' if mob else 'desktop', len(errs), 'errors;', len(uniq), 'unique'); [print('   ',v[:260]) for v in list(uniq.values())[:8]]
        print('   state ok:', run(pg,"return [Object.keys(S.wk).length, Object.keys(S.bank).length, S.view, !!S.act].join()"))
        pg.close()
    print(E)
