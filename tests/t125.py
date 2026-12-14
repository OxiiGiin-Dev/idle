# 0.29 magic: flares hit every foe, siphons heal, new utility spells run
import json,sys
sys.argv.append('quick'); exec(open('/tmp/t110.py').read().split("with sync_playwright()")[0])
from playwright.sync_api import sync_playwright
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx=b.new_context(viewport={'width':1300,'height':950})
    def load(st,wait=1200):
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(wait); pg.evaluate("document.querySelector('.modal')?.remove()"); return pg
    st=seed('magic',90,{'id':'troll','region':'hills'},False,[],ago=0); st['skills']={k:XPT[98] for k in st['skills']}
    pg=load(st)
    for r in ('wind_rune','tide_rune','stone_rune','frost_rune','light_rune','star_rune','life_rune','shadow_rune','void_rune'): pg.evaluate(f"RSD.give('{r}',50000)")
    for sid in ('flare_star','siphon_void'):
        r=pg.evaluate("""((sid)=>{const S=RSD.S; S.cb.spell=sid; const o=RSD.offence(); return JSON.stringify([o.ok,o.why||'',o.sp&&o.sp.name])})('%s')"""%sid); print(sid,'offence',r)
    # fight a pack: find a monster area whose fights have 3+ foes
    pg.evaluate("document.querySelector('[data-view=combat]')?.click()"); pg.wait_for_timeout(300)
    pg.evaluate("RSD.S.cb.spell='flare_star'; RSD.S.cb.hp=99")
    btn=pg.evaluate("(()=>{const b=document.querySelector('[data-mon]:not([disabled])'); if(b){b.click(); return b.dataset.mon} return ''})()"); pg.wait_for_timeout(500)
    # force a pack of 3 foes on the live fight
    pg.evaluate("(()=>{const a=RSD.S.act; if(a&&a.foes){const f=a.foes[0]; a.foes=[0,1,2].map(()=>Object.assign({},f,{hp:9999,max:9999}));}})()")
    pg.wait_for_timeout(9000)
    print('fight',btn,'foe hp after flares:',pg.evaluate("JSON.stringify((RSD.S.act&&RSD.S.act.foes||[]).map(f=>f.hp))"))
    pg.evaluate("(()=>{const a=RSD.S.act; RSD.S.cb.spell='siphon_void'; RSD.S.cb.hp=20; if(a&&a.foes){a.foes=[Object.assign({},a.foes[0],{hp:99999,max:99999})]}})()")
    pg.wait_for_timeout(9000); print('hp after siphoning from 20:',pg.evaluate("RSD.S.cb.hp"),'foe',pg.evaluate("JSON.stringify((RSD.S.act&&RSD.S.act.foes||[]).map(f=>f.hp))"))
    pg.close()
    # utility spells
    st={'skills':{'magic':XPT[98]},'bank':{'sand':300,'flame_rune':5000,'wind_rune':5000,'stone_rune':5000,'light_rune':5000,'primal_rune':500,'gold_bar':50,'rough_peridot':20,'iron_bar':30,'pine_logs':50,'clay':40,'compost':40,'life_rune':500,'stardust':100,'star_rune':500},'view':'magic','tab':'skills','t':now,'guide':{'i':0,'on':0}}
    pg=load(st)
    for a in ('glassfire','gilding','gemsight_peridot','edge_etch_iron','ember_kiss','kiln_breath','quicken_soil','starloam'):
        pg.evaluate(f"(()=>{{const x=document.querySelector('[data-grp]'); }})()")
        pg.evaluate(f"RSD.start('magic','{a}')"); pg.wait_for_timeout(4000)
        out=json.loads(pg.evaluate(f"JSON.stringify(SKILLS.magic.actions.find(x=>x.id==='{a}').out)")); k=list(out)[0]
        print(a.ljust(18),'made',k,pg.evaluate(f"RSD.S.bank['{k}']||0"),'still on',pg.evaluate("RSD.S.act&&RSD.S.act.a"))
    # spellbook card labels
    pg.evaluate("document.querySelector('[data-skill=magic]')?.click()"); pg.wait_for_timeout(300)
    print('groups:',pg.evaluate("[...document.querySelectorAll('[data-grp]')].map(b=>b.innerText).join(' / ')"))
print('errors',sorted(set(errs))[:5])
