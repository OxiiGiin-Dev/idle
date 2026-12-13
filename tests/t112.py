# rune pouch (storage, worn, saves runes), quiver (worn, holds arrows, refills), binding mould, migration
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
    last=lambda pg: pg.inner_text('#log').strip().split('\n')[-1]
    def menu(pg,sel,text):
        pg.click(sel); pg.wait_for_timeout(200); o=pg.eval_on_selector_all('.menu button','e=>e.map(x=>x.innerText)')
        if text: pg.click(f'.menu button:has-text("{text}")'); pg.wait_for_timeout(250)
        return o
    m={'id':'troll','region':'hills'}
    # 1 migration: old save with pouch in bank, quiver in bank, arrows equipped
    st=seed('ranged',60,m,True,[],ago=0); st['bank'].update({'rune_pouch_2':1,'quiver_1':1}); del st['act']; st['tab']='bank'; st['view']='woodcutting'
    pg=load(st); print('migrate:',pg.evaluate("JSON.stringify([RSD.S.bank.rune_mould_2,RSD.S.equip.ammo,RSD.S.qv,Object.entries(RSD.S.bank).filter(([k])=>/arrow/.test(k)),RSD.S.mig22])"))
    print(' tags/icons:',pg.evaluate("JSON.stringify(['rune_mould_1','rune_pouch_1','quiver_0'].map(k=>[RSD.ITEMS[k].tags.join('/'),!!RSD.ITEMS[k].art||RSD.ITEMS[k].shape,RSD.ITEMS[k].slot]))"))
    pg.close()
    # 2 pouch: put runes in, limits, wear, cast from it
    st=seed('magic',60,m,True,[],ago=0); del st['act']; st['tab']='bank'; st['view']='woodcutting'; st['mig22']=1; st['bank'].update({'rune_pouch_1':1}); st['bank']['flame_rune']=1500; st['bank']['wind_rune']=600
    pg=load(st)
    o=menu(pg,'[data-bank=flame_rune]','Put in rune pouch'); print('put flame:',last(pg))
    menu(pg,'[data-bank=wind_rune]','Put in rune pouch'); menu(pg,'[data-bank=frost_rune]','Put in rune pouch'); menu(pg,'[data-bank=storm_rune]','Put in rune pouch'); print('4th kind:',last(pg))
    print(' rp',pg.evaluate("JSON.stringify([RSD.S.rp,RSD.S.bank.flame_rune,RSD.S.bank.wind_rune||0])"))
    menu(pg,'[data-bank=rune_pouch_1]','Wear'); print('wear:',last(pg),pg.evaluate("JSON.stringify(RSD.S.equip.ammo)"))
    pg.locator('button:has-text("Gear")').nth(1).click(); pg.wait_for_timeout(300); print(' gear line:',pg.evaluate("[...document.querySelectorAll('p.info')].map(e=>e.innerText).filter(t=>/pouch/i.test(t)).join(' | ')")); pg.screenshot(path='/tmp/dv/pouch_gear.png',clip={'x':900,'y':80,'width':400,'height':520})
    print(' slot menu:',[x for x in menu(pg,'[data-slot=ammo]',None) if 'Take' in x or 'Empty' in x]); pg.evaluate("document.querySelector('.menu')?.remove()")
    st['equip']['ammo']={'id':'rune_pouch_1','q':1}; del st['bank']['rune_pouch_1']; st['rp']={'flame_rune':1000,'wind_rune':600}; st['bank']['flame_rune']=500; st['bank']['wind_rune']=0; st['act']={'s':'combat','a':'troll'}; st['view']='combat'; st['t']=now-1800000; st['cb']['spell']='flame'
    pg2=load(st); r=json.loads(pg2.evaluate("JSON.stringify([RSD.S.rp,RSD.S.bank.flame_rune||0,RSD.S.bank.wind_rune||0,RSD.S.kills.troll||0,!!RSD.S.act])")); print('30 min casting from pouch:',r, '(pouch drains before bank)'); pg2.close(); pg.close()
    # 3 quiver
    st=seed('ranged',60,m,True,[],ago=0); del st['act']; st['tab']='bank'; st['view']='woodcutting'; st['mig22']=1; arrow='steel_arrow'; del st['equip']['ammo']; st['bank'].update({'quiver_0':1,arrow:1300})
    pg=load(st); menu(pg,'[data-bank=quiver_0]','Wear'); menu(pg,f'[data-bank={arrow}]','Wear'); print('load quiver:',last(pg),pg.evaluate("JSON.stringify([RSD.S.equip.ammo,RSD.S.qv,RSD.S.bank['%s']])"%arrow))
    print(' offence ok',pg.evaluate("JSON.stringify([RSD.offence().ok,RSD.offence().max])")); pg.close()
    st['equip']['ammo']={'id':'quiver_0','q':1}; del st['bank']['quiver_0']; st['qv']={'id':arrow,'q':500}; st['bank'][arrow]=800; st['act']={'s':'combat','a':'troll'}; st['view']='combat'; st['t']=now-3600000
    pg=load(st); print('60 min shooting:',pg.evaluate("JSON.stringify([RSD.S.qv,RSD.S.bank['%s']||0,RSD.S.kills.troll||0,!!RSD.S.act])"%arrow)); pg.screenshot(path='/tmp/dv/quiver_cb.png'); pg.close()
    # 4 mould batches, pouch alone does not
    for have in ({'rune_pouch_3':1},{'rune_mould_3':1}):
        st={'skills':{'runecrafting':XPT[60]},'bank':dict(have,runestone=500),'mig22':1,'view':'runecrafting','tab':'skills','t':now,'guide':{'i':0,'on':0}}
        pg=load(st); print(list(have)[0],'-> card says:',pg.evaluate("(document.body.innerText.match(/Mould: binds \\d at a time/)||['no batch'])[0]")); pg.close()
print('errors',errs[:4])
