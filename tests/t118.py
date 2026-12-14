# 0.26: excavation bar + materials + two kinds per hotspot; thread pity; magic elements
import json,time,sys
sys.argv.append('quick'); exec(open('/tmp/t110.py').read().split("with sync_playwright()")[0])
from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx=b.new_context(viewport={'width':1300,'height':950})
    def load(st,wait=900):
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(wait); pg.evaluate("document.querySelector('.modal')?.remove()"); return pg
    # 1 excavation: 3h at the first hotspot (level 1 region) and 3h at a level-90 one
    for area,lv,matt in (('dig_0_0',20,'bronze_mattock'),('dig_10_0',95,'lunarite_mattock')):
        st={'skills':{'archaeology':XPT[lv-1]},'bank':{},'belt':{'archaeology':matt},'mig22':1,'view':'archaeology','tab':'skills','t':now-3*3600000,'guide':{'i':0,'on':0},'act':{'s':'archaeology','a':area}}
        pg=load(st,1500); r=area.split('_')[1]
        print(area,'3h:',pg.evaluate("JSON.stringify([Object.entries(RSD.S.bank).filter(([k])=>/^dmg_|^arch_mat|relic_shard/.test(k)),RSD.S.arch,!!RSD.S.act,ARCH.digs(%s)])"%r)[:420])
        if area=='dig_0_0':
            print('  card:',pg.evaluate("[...document.querySelectorAll('[data-act=dig_0_0] .wk')].map(e=>e.innerText.replace(/\\n/g,' ')).join(' | ')")[:300]); pg.screenshot(path='/tmp/dv/arch.png')
            need=json.loads(pg.evaluate("JSON.stringify(SKILLS.archaeology.actions.find(a=>a.id==='restore_dig_0_0').in)")); print('  restore needs:',need)
        pg.close()
    # 2 thread pity: many hours of cooking xp fed straight in
    pg=load({'skills':{'cooking':XPT[70]},'mig22':1,'t':now,'guide':{'i':0,'on':0}})
    res=pg.evaluate("""(()=>{const S=RSD.S; const out=[]; let dry=0,maxDry=0,last=0; const hours=150, rolls=hours*XKIT.rolls;
      // replay the roll itself (same rule as the game): chance = base + step * misses
      let f=0,found=0; for(let i=0;i<rolls;i++){ if(Math.random()<Math.min(1,XKIT.base+XKIT.step*f)){found++;maxDry=Math.max(maxDry,f);f=0}else f++ }
      return [found/hours, maxDry, maxDry/XKIT.rolls]})()""")
    print('thread pity over 150h: %.2f an hour, longest dry streak %d rolls (%.1f h)'%tuple(res))
    pg.evaluate("RSD.S.xk.f.cooking=40"); pg.locator('button:has-text("Gear")').nth(1).click(); pg.wait_for_timeout(300); pg.hover('[data-thr=cooking]'); pg.wait_for_timeout(400); print('  tip:',pg.evaluate("document.querySelector('#tip')?.innerText||''").replace('\n',' / ')[-130:]); pg.close()
    # 3 elements: Surge with every spell
    m={'id':'troll','region':'hills'}; st=seed('magic',60,m,False,['surge','firestorm','unleash'],ago=0); st['skills']={k:XPT[98] for k in st['skills']}; st['cb']['hp']=30
    pg=load(st,1200); spells=json.loads(pg.evaluate("JSON.stringify(SPELLS.map(s=>[s.id,s.els||[s.el||s.id],Object.keys(s.runes)]))"))
    for r in set(x for s in spells for x in s[2]): pg.evaluate(f"RSD.give('{r}',5000)")
    for sid,els,_ in spells:
        out=pg.evaluate("""((sid)=>{const S=RSD.S,a=S.act; if(!a||!a.foes) return 'no fight'; S.cb.spell=sid; S.cd={}; S.mine.stam=40; S.mine.rest=0; S.cb.stun=0; S.cb.charge=2; S.cb.hp=30;
          const f=a.foes.find(x=>x.hp>0); if(!f) return 'no foe'; f.hp=9999; f.dots=null; f.stun=0; f.sund=0; f.weak=0; f.expo=0; f.shield=0; const hp0=S.cb.hp; let hit=0;
          for(let i=0;i<12&&!hit;i++){ S.cd={}; S.mine.stam=40; const h=f.hp; document.querySelector('[data-abil=surge]').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true})); hit=h-f.hp; }
          const r=[hit?'hit':'MISS', Object.keys(f.dots||{}).join('+')||'-', 'stun'+(f.stun||0),'sund'+(f.sund||0),'weak'+(f.weak||0),'expo'+(f.expo||0),'hp+'+(S.cb.hp-hp0),'charge'+S.cb.charge]; f.hp=80; return r.join(' ')})(%s)"""%json.dumps(sid))
        print(' ',sid.ljust(9),'/'.join(els).ljust(13),out)
    pg.evaluate("RSD.S.cb.spell='flame'"); pg.wait_for_timeout(700); pg.evaluate("document.querySelector('[data-do=cbfold][data-k=style]')?.click()"); pg.wait_for_timeout(300); pg.screenshot(path='/tmp/dv/spells.png',full_page=True)
    print('spell list shows effects:',pg.evaluate("document.querySelectorAll('.elx').length"))
print('errors',errs[:4])
