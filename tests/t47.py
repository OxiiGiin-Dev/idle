import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); X=13034431
NEWG=['Jewellery','Holy symbols','Gauntlets','Gloves','Bone wraps','Bone necklaces','Enchanting','Rocks','Shallows (net)','Market stalls','Rooftop runs','Graceful','Pottery','Pies & cakes','Salves','Sealed arrows','Studded armour','Charcoal','Glass','Bottled wisps','Talismans','Crafting pouches','Restoration','Altar offerings','Foraging']
NEWIDS=['clay','resin2','resin5','resin8','seaweed','beehive','forage_mushroom','forage_berries','forage_truffle','honey_cake']
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    pg=b.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(300)
    acts=json.loads(pg.evaluate("""JSON.stringify(SKILL_ORDER.flatMap(k=>SKILLS[k].actions.filter(a=>%s.includes(a.id)||(%s.includes(a.group)&&!['copper_ore','iron_ore','silverfry','glideray','runestone','sand','glass','coal'].includes(a.id)&&!/_ore$/.test(a.id))).map(a=>[k,a.id,a.in||{},Object.keys(a.out||{}),a.needItem||'',a.rare?a.rare.map(r=>r[0]):[]])))""" % (json.dumps(NEWIDS), json.dumps(NEWG))))
    items=pg.evaluate("Object.keys(ITEMS)"); pg.close()
    print(len(acts),'actions')
    tools={'woodcutting':'celestium_axe','mining':'celestium_pick','fishing':'worldroot_rod','hunter':'worldroot_trap','farming':'celestium_trowel','archaeology':'celestium_mattock','divination':'starstone_lens'}
    bad=[]
    for k,a,inp,out,need,rare in acts:
        bank={i:3000 for i in inp}; 
        if need: bank[need]=1
        bank['coins']=10**6
        st={'skills':{s:X for s in ['necromancy','woodcutting','mining','fishing','hunter','farming','thieving','agility','crafting','cooking','herblore','fletching','smithing','firemaking','divination','runecrafting','summoning','archaeology','prayer']},'bank':bank,'belt':{kk:v for kk,v in tools.items() if v in items},'act':{'s':k,'a':a,'p':0},'view':k,'tab':'skills','t':now-600000,'bankX':50,'qdone':{'pale_gate':1}}
        pg=b.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("localStorage.setItem('runestone-idle-v1',%s)"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(250)
        got=pg.evaluate("(()=>{const S=RSD.S;const h=id=>{let n=S.bank[id]||0;for(const b in S.box)n+=S.box[b][id]||0;return n};return [%s.map(h), %s.map(h), S.skills[%s]]})()" % (json.dumps(out), json.dumps(rare), json.dumps(k)))
        ok = (sum(got[0])>0) if out else (got[2]>X)
        if not ok: bad.append((k,a,got, pg.query_selector('.modal') and pg.inner_text('.modal')[-160:].replace('\n',' ')))
        pg.close()
    print('bad', bad)
    print('errors', errs[:3])
