import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
errs=[]
SK=['mining','fishing','construction','firemaking','crafting','runecrafting','archaeology','divination','magic','fletching']
def seed(L=60,hours=0,**kw):
    st={'skills':{**{k:XPT[L-1] for k in SK},'agility':XPT[0]},'bank':{'coins':1000,'crab_cage':1,'fishing_net':1,'lure_kit':1},'belt':{'mining':'steel_pick','fishing':'ironbark_rod','archaeology':'steel_mattock','divination':'garnet_lens'},'view':'mining','tab':'skills','t':now-int(hours*3600000),'guide':{'i':0,'on':0},'seen':{'farms':1},'star':{'loc':'','i':0,'left':0,'until':0,'next':now+9e6}}
    for k,v in kw.items():
        if isinstance(v,dict) and isinstance(st.get(k),dict): st[k]={**st[k],**v}
        else: st[k]=v
    return st
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    def page(st,vp={'width':1300,'height':900},mob=False):
        ctx=b.new_context(viewport=vp,is_mobile=mob,has_touch=mob); pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(900); pg.evaluate("document.querySelector('.modal')?.remove()"); return pg
    H="const S=RSD.S;const h=id=>{let n=S.bank[id]||0;for(const b in S.box)n+=S.box[b][id]||0;return n};"
    def q(pg,ids,extra=''): return pg.evaluate("(()=>{"+H+"return JSON.stringify(["+",".join("h('%s')"%i for i in ids)+extra+"])})()")
    def tab(pg,name): pg.click(f'[data-grp="{name}"]'); pg.wait_for_timeout(200)
    def log(pg,n=2): return pg.inner_text('#log').split('\n')[-n:]
    # --- mining geodes
    pg=page(seed(hours=2,act={'s':'mining','a':'iron_ore','p':0})); print('iron 2h [ore,geode,rough_garnet,spirit]', q(pg,['iron_ore','geode','rough_garnet','iron_spirit']))
    pg.evaluate("RSD.give('geode',20)"); pg.close()
    # --- star: live
    pg=page(seed(star={'loc':'farms','i':5,'left':3,'until':now+1800000,'next':0},bank={'coins':1000,'stardust':1000}))
    tab(pg,'Shooting star'); print('star tab:', pg.inner_text('#acts')[:260].replace('\n',' | '))
    pg.screenshot(path='/tmp/dv/star.png')
    pg.click('[data-starbuy=keen]'); pg.click('[data-starbuy=geode]'); print('shop', pg.evaluate("JSON.stringify([RSD.S.starshop, RSD.S.bank.stardust, RSD.S.bank.large_geode])"))
    pg.click('[data-act=fallen_star]'); pg.wait_for_timeout(9000); print('star mined:', pg.evaluate("JSON.stringify([RSD.S.star.loc, RSD.S.st.stars, RSD.S.act, RSD.S.bank.stardust])"), log(pg,3)); pg.close()
    # star spawn + travel
    pg=page(seed(star={'loc':'','i':0,'left':0,'until':0,'next':1},seen={'farms':1,'greywood':1})); pg.wait_for_timeout(1500); print('spawned', pg.evaluate("JSON.stringify(RSD.S.star)")); pg.close()
    # star offline 2h
    pg=page(seed(hours=2,star={'loc':'farms','i':5,'left':400,'until':now-3600000,'next':0},act={'s':'mining','a':'fallen_star','p':0})); pg.wait_for_timeout(1200); print('star offline', q(pg,['stardust'],",S.star.loc,S.st.stars,Math.round(S.skills.mining-%d)"%XPT[59])); pg.close()
    # --- fishing
    pg=page(seed(hours=2,view='fishing',tackle={'lure':'heavy_sinker'},bank={'coins':1000,'crab_cage':1,'tackle_box':1,'heavy_sinker':5000},act={'s':'fishing','a':'rockclaw','p':0}))
    print('rockclaw 2h sinker [fish,trophy,sinkers,roe]', q(pg,['raw_rockclaw','trophy_rockclaw','heavy_sinker','rockclaw_roe'],",S.trophy")); pg.close()
    pg=page(seed(view='fishing',built={'trophy_wall':1,'aquarium':1},trophy={'rockclaw':2},bank={'coins':1000,'tackle_box':1,'feather_lure':30,'trophy_rockclaw':2,'raw_bluefin':60,'raw_silverfry':100,'fishing_net':1}))
    print('hot panel:', pg.inner_text('.wcp')); tab(pg,'Tackle'); pg.screenshot(path='/tmp/dv/tackle.png',full_page=True)
    pg.click('[data-lure=feather_lure]'); pg.click('[data-mount=rockclaw]'); pg.click('[data-tank="0"]'); pg.wait_for_timeout(150); print('tank menu', pg.eval_on_selector_all('.menu button','e=>e.map(x=>x.textContent)')); pg.click('.menu [data-mi="0"]'); pg.wait_for_timeout(150)
    print('tackle state', pg.evaluate("JSON.stringify([RSD.S.tackle,RSD.S.mounted,RSD.S.aqua,RSD.S.bank.trophy_rockclaw,RSD.S.bank.raw_bluefin,RSD.S.ach.trophy1?1:0])"))
    pg.reload(); pg.wait_for_timeout(1000); print('reload', pg.evaluate("JSON.stringify([RSD.S.tackle,RSD.S.mounted,RSD.S.aqua])")); pg.close()
    # --- kiln
    pg=page(seed(view='firemaking',bank={'coins':1000,'clay':200,'sand':50,'ashes':50,'pine_logs':100,'charcoal':50},bonfire={'t':0,'left':5000,'full':5000}))
    tab(pg,'Kiln'); pg.click('[data-batch=kiln][data-i="0"]'); pg.wait_for_timeout(150); print('kiln menu', pg.eval_on_selector_all('.menu button','e=>e.map(x=>x.textContent)')); pg.click('.menu button >> text=Fire bricks'); pg.wait_for_timeout(150)
    print('kiln', pg.evaluate("JSON.stringify([RSD.S.kiln.map(v=>v&&[v.a,v.n,Math.round((v.r-v.at)/60000)]),RSD.S.bank.clay])")); pg.screenshot(path='/tmp/dv/kiln.png')
    tab(pg,'Bonfires'); pg.click('[data-act=stoke]'); pg.wait_for_timeout(3500); print('stoke', pg.evaluate("JSON.stringify([RSD.S.stoke,RSD.S.bank.charcoal])"), log(pg,1)); pg.close()
    pg=page(seed(hours=3,view='firemaking',kiln=[{'a':'brick','n':40,'at':now-3*3600000,'r':now-3*3600000+40*60000}],bank={'coins':1000,'clay':500})); print('kiln offline 3h [brick,clay]', q(pg,['brick','clay'],",S.st.kilns,S.kiln[0]&&S.kiln[0].n")); pg.close()
    # --- crafting
    pg=page(seed(hours=1,view='crafting',bank={'coins':1000,'rough_garnet':3000},act={'s':'crafting','a':'garnet','p':0})); print('cut garnet 1h [gem,flawless,flawed,rough]', q(pg,['garnet','flawless_garnet','flawed_garnet','rough_garnet']))
    pg.evaluate("RSD.give('silver_bar',2);RSD.give('flawless_garnet',2)"); pg.fill('input[type=search]','flawless'); pg.wait_for_timeout(300); print('fl cards', [e.inner_text().replace('\n',' | ')[:70] for e in pg.query_selector_all('[data-act]')]); print('fl stats', pg.evaluate("JSON.stringify([RSD.ITEMS.garnet_ring.stats,RSD.ITEMS.fl_garnet_ring.stats])")); pg.close()
    # --- runes
    pg=page(seed(hours=1,view='runecrafting',bank={'coins':1000,'runestone':20000},act={'s':'runecrafting','a':'flame','p':0})); a=q(pg,['flame_rune','runestone'],",Math.round(S.skills.runecrafting-%d)"%XPT[59]); pg.close()
    pg=page(seed(hours=1,view='runecrafting',bank={'coins':1000,'runestone':20000,'rune_pouch_2':1},act={'s':'runecrafting','a':'flame','p':0})); print('flame 1h none vs pouch2', a, q(pg,['flame_rune','runestone'],",Math.round(S.skills.runecrafting-%d)"%XPT[59])); print('card', pg.inner_text('[data-act=flame]').replace('\n',' | ')[:160]); pg.close()
    pg=page(seed(hours=.5,view='runecrafting',bank={'coins':1000,'tide_rune':2000,'flame_rune':2000},act={'s':'runecrafting','a':'steam','p':0})); print('steam .5h', q(pg,['steam_rune','tide_rune'])); pg.close()
    pg=page(seed(view='magic')); print('spells', pg.evaluate("JSON.stringify(SPELLS.filter(s=>s.lv<=60).map(s=>s.name+' '+s.lv+' max'+s.max))")); pg.close()
    # --- excavation
    pg=page(seed(hours=6,view='archaeology',act={'s':'archaeology','a':'dig_0_0','p':0})); print('dig 6h [dmg,shards]', q(pg,['dmg_dig_0_0','relic_shard'],",S.coll")); 
    pg.evaluate("RSD.give('dmg_dig_0_0',3);RSD.give('relic_shard',100);RSD.give('bronze_bar',5)"); pg.wait_for_timeout(11000); pg.evaluate("document.querySelector('.modal')?.remove()"); pg.reload(); pg.wait_for_timeout(600); pg.evaluate("document.querySelector('.modal')?.remove()")
    pg.click('[data-act=restore_dig_0_0]'); pg.wait_for_timeout(16000); print('restored', q(pg,['art_dig_0_0','dmg_dig_0_0','bronze_bar']), pg.inner_text('[data-act=restore_dig_0_0]').replace('\n',' | ')[:120])
    tab(pg,'Collectors'); pg.screenshot(path='/tmp/dv/coll.png'); pg.click('[data-donate=dig_0_0]'); pg.wait_for_timeout(150); print('donated', pg.evaluate("JSON.stringify([RSD.S.coll,RSD.S.bank.art_dig_0_0,RSD.S.st.donated])"), log(pg,1))
    if pg.query_selector('[data-artsell=dig_0_0]'): pg.click('[data-artsell=dig_0_0]'); pg.wait_for_timeout(100); print('sold', pg.evaluate("JSON.stringify([RSD.S.bank.art_dig_0_0||0,RSD.S.bank.coins])"))
    pg.close()
    # --- starlore
    for m in ('both','memory','light'):
        pg=page(seed(hours=1,view='divination',div={'mode':m},act={'s':'divination','a':'mote3','p':0})); print('mote3 1h',m, q(pg,['starlight_3'],",Math.round(S.skills.divination-%d)"%XPT[59])); pg.close()
    pg=page(seed(view='divination',bank={'coins':1000,'starlight_0':500})); pg.click('[data-divmode=memory]'); print('mode', pg.evaluate("RSD.S.div.mode"), pg.inner_text('[data-act=mote3]').replace('\n',' | ')[:80])
    tab(pg,'Constellations'); pg.click('[data-chart="0"]'); pg.wait_for_timeout(150); print('chart', pg.evaluate("JSON.stringify([RSD.S.chart&&RSD.S.chart.i,RSD.S.bank.starlight_0])")); pg.screenshot(path='/tmp/dv/cons.png'); pg.close()
    pg=page(seed(hours=2,view='divination',chart={'i':0,'at':now-7200000,'r':now-3600000})); pg.wait_for_timeout(1300); print('charted', pg.evaluate("JSON.stringify([RSD.S.cons,RSD.S.chart,RSD.S.ach.cons1?1:0])")); pg.close()
    # --- gold + mobile
    pg=page(seed(tab='bank')); print('bank head:', pg.evaluate("document.querySelector('.bgold')===null"), pg.inner_text('#gold')); pg.close()
    for v,t in (('mining','Shooting star'),('fishing','Tackle'),('firemaking','Kiln'),('archaeology','Collectors'),('divination','Constellations')):
        pg=page(seed(view=v,built={'aquarium':1,'trophy_wall':1},star={'loc':'farms','i':5,'left':300,'until':now+1800000,'next':0}),{'width':390,'height':844},True); tab(pg,t)
        print(v,'mobile overflow', pg.evaluate("[...document.querySelectorAll('#acts *, #mineui *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).length"), 'gold visible', pg.evaluate("(()=>{window.scrollTo(0,600);const r=document.getElementById('gold').getBoundingClientRect();return r.bottom>0&&r.top<innerHeight})()")); pg.screenshot(path='/tmp/dv/m_%s.png'%v); pg.close()
print('errors',errs)
