import json,time,re
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
XPT=json.loads(re.search(r"XPT=(\[[^\]]*\])",open('/tmp/cbal.py').read()).group(1))
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S;"+js+"})()")
def go(b,sv,vp):
    pg=b.new_page(viewport=vp); pg.on('pageerror',lambda x:E.append(str(x)[:200]))
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(sv)))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(600); pg.evaluate("document.querySelector('.modal')?.remove()"); return pg
E=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    base={'t':now,'guide':{'i':0,'on':0},'tab':'skills'}
    # farming: weeding + compost
    pg=go(b,dict(base,view='farming',skills={'farming':XPT[20]},bank={'coins':500,'weeds':60,'ashes':20,'starlight_0':30,'bucket':4,'turnip_seed':9,'compost':2},
        equip={'weapon':{'id':'iron_sword','q':1},'shield':{'id':'iron_dagger','q':1}}, farm={'p':{'allot1':{'c':'turnip','t':now-9e5,'r':now-1e3,'cp':True,'st':'grow'}}}),{'width':1842,'height':932})
    print('offhand kept', run(pg,"return JSON.stringify(S.equip.shield)"), '| legacy cp', run(pg,"return JSON.stringify(S.farm.p.allot1)"))
    print('tabs', pg.evaluate("[...document.querySelectorAll('[data-gk]')].map(b=>b.dataset.grp).join(',')"))
    pg.click('[data-act=weeding]'); pg.wait_for_timeout(9000)
    print('weeding', run(pg,"return JSON.stringify([S.bank.weeds, Math.round(S.skills.farming-%d), S.mine.stam])"%XPT[20]))
    pg.click('[data-act=weeding]'); pg.wait_for_timeout(200)
    pg.click('[data-do=binweeds]'); pg.wait_for_timeout(200); print('bin', run(pg,"return JSON.stringify(S.farm.bin)"))
    run(pg,"S.farm.bin={n:5,r:0,k:'compost'}; return 1"); pg.wait_for_timeout(1200)
    pg.click('[data-do=binrich]'); pg.wait_for_timeout(1200); pg.click('[data-do=binrich]'); pg.wait_for_timeout(300)
    print('enriched', run(pg,"return JSON.stringify([S.farm.bin, S.bank.ashes, S.bank.starlight_0])"))
    run(pg,"S.farm.bin.r=Date.now()-1; return 1"); pg.wait_for_timeout(1300)
    print(pg.inner_text('.bin')[:260].replace('\n',' | '))
    pg.click('[data-do=binempty]'); pg.wait_for_timeout(300); print('emptied', run(pg,"return JSON.stringify([S.farm.bin, S.bank.star_compost, S.bank.bucket||0])"))
    run(pg,"delete S.farm.p.allot1; return 1"); pg.click('[data-grp="Vegetable plots"]'); pg.wait_for_timeout(300); pg.click('[data-patch=allot1]'); pg.wait_for_timeout(300)
    mi=pg.evaluate("[...document.querySelectorAll('.menu [data-mi]')].map(x=>x.textContent)"); print(mi[:2]); pg.click('.menu [data-mi="0"]'); pg.wait_for_timeout(300)
    print('planted', run(pg,"return JSON.stringify([S.farm.p.allot1.cp, Math.round((S.farm.p.allot1.r-S.farm.p.allot1.t)/1000), S.bank.star_compost, S.bank.bucket])"))
    pg.hover('[data-item=compost]') if pg.query_selector('[data-item=compost]') else None
    pg.screenshot(path='/tmp/farm2.png'); pg.close()
    # skills: hero, search, compact, chain, smithing worker
    pg=go(b,dict(base,view='construction',skills={k:XPT[98] for k in ['smithing','construction','mining','woodcutting']},bank={'coins':5000,'iron_bar':3},built={'bunkhouse':1},wk={'smithing':{'en':{'bronze_bar':1},'re':11}}),{'width':1842,'height':932})
    pg.screenshot(path='/tmp/hero.png', clip={'x':0,'y':0,'width':1400,'height':330})
    pg.fill('#aq','bunk'); pg.wait_for_timeout(300); print('search', pg.inner_text('#acts')[:120].replace('\n',' | '))
    pg.fill('#aq',''); pg.evaluate("RSD.S.opt.compact=true"); pg.evaluate("document.querySelector('[data-skill=smithing]')?.click()"); pg.wait_for_timeout(300); print('compact', pg.evaluate("document.getElementById('acts').className + ' cardH=' + document.querySelector('.act').offsetHeight"))
    pg.evaluate("RSD.S.opt.compact=false")
    pg.click('[data-skill=smithing]'); pg.wait_for_timeout(300); pg.click('[data-grp="Worker"]'); pg.wait_for_timeout(300)
    print('smith worker: buttons', pg.evaluate("document.querySelectorAll('[data-wk=a]').length"), 'groups', pg.evaluate("document.querySelectorAll('[data-wg]').length"), 'height', pg.evaluate("document.getElementById('acts').scrollHeight"))
    pg.click('[data-wg="Smelting"]'); pg.wait_for_timeout(300); print('open smelting', pg.evaluate("document.querySelectorAll('[data-wk=a]').length"))
    pg.fill('#aq','dagger'); pg.wait_for_timeout(300); print('worker search', pg.evaluate("document.querySelectorAll('[data-wk=a]').length"))
    pg.click('[data-do=chains]'); pg.wait_for_timeout(300); pg.fill('#chq','steel sword'); pg.wait_for_timeout(300)
    pg.click('.modal [data-chain="steel_sword"]'); pg.wait_for_timeout(400)
    print(pg.inner_text('.modal .panel')[:900].replace('\n',' | '))
    pg.screenshot(path='/tmp/chain.png'); print(E)
