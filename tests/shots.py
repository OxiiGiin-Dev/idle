import sys; sys.path.insert(0,"/tmp"); import tabclick
import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); X=13034431; M=5346332
sk={k:M for k in ['attack','strength','defence','vitality','ranged','magic','prayer','slayer','woodcutting','mining','fishing','hunter','farming','thieving','agility','dungeoneering','divination','sailing','firemaking','cooking','smithing','fletching','crafting','herblore','runecrafting','construction','summoning','archaeology']}
base={'skills':sk,'tab':'skills','t':now,'cb':{'hp':90},'loc':'ironpeak','seen':{'farms':1,'greywood':1,'saltmarsh':1,'ironpeak':1,'trollmarch':1},'bank':{'coins':2345678,'iron_ore':4210,'cobalt_bar':380,'starlight_6':900,'roast_chicken':150,'rough_peridot':12,'gold_charm':40,'portent':8},
      'equip':{s:{'id':f'verdite_{n}','q':1} for s,n in [('head','full_helm'),('body','platebody'),('legs','platelegs'),('shield','kiteshield'),('weapon','sword')]},'kills':{'chicken':40,'cow':30,'sheep':25,'goblin':60},'qdone':{'spark':1,'woodsman':1,'farm_hand':1,'goblins':1},'guide':{'i':0,'on':0}}
shots=[('01_mining', dict(base, view='mining', act={'s':'mining','a':'iron_ore'} )),
       ('02_combat', dict(base, view='combat', loc='trollmarch', act={'s':'combat','a':'troll'})),
       ('03_map', dict(base, view='map')),
       ('04_dungeon', dict(base, view='dungeoneering', bonfire={'t':3,'left':80000,'full':80000}, dbox={'items':{'coins':52000,'cobalt_bar':12,'rough_peridot':3,'star_shard_5':2},'streak':3,'auto':'press'}, act={'s':'dungeoneering','a':'delve3'})),
       ('05_challenges', dict(base, view='journal'))]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for name,st in shots:
        pg=b.new_page(viewport={'width':1920,'height':1080}); e=[]; pg.on('pageerror',lambda x:e.append(str(x)))
        pg.add_init_script("localStorage.setItem('runestone-idle-v1',%s)"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(700); pg.evaluate("document.querySelector('.modal')?.remove()")
        if name=='02_combat': pg.wait_for_timeout(6000)
        if name=='04_dungeon': pg.wait_for_timeout(9000)
        if name=='05_challenges': pg.click('[data-jtab=chal]'); pg.wait_for_timeout(300); pg.click('[data-grp="Ironpeak"]'); pg.wait_for_timeout(300)
        if name=='01_mining': pg.wait_for_timeout(4000)
        pg.screenshot(path=f'/home/claude/idle/steam/store/screenshot_{name}_1920x1080.png'); print(name, e[:1]); pg.close()
