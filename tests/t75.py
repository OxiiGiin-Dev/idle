import json,time,re
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
XPT=json.loads(re.search(r"XPT=(\[[^\]]*\])",open('/tmp/cbal.py').read()).group(1))
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S;"+js+"})()")
E=[]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':1366,'height':900}); pg.on('pageerror',lambda x:E.append(str(x)[:200]))
    pouch=None
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(300)
    pouch=pg.evaluate("Object.keys(RSD.ITEMS).find(i=>RSD.ITEMS[i].fam && RSD.ITEMS[i].fam.lv<=1)")
    sk={k:XPT[59] for k in ['attack','strength','defence','vitality','summoning']}; sk['prayer']=XPT[8]-5; sk['woodcutting']=XPT[8]-5
    bank={'coins':900,pouch:3,'bladefin':20,'iron_ore':5,'pine_logs':9,'wind_rune':5,'bones':40,'iron_dagger':1,'bronze_full_helm':1,'potion_0':1,'weeds':3,'rough_garnet':2}
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps({'t':now,'guide':{'i':0,'on':0},'tab':'bank','view':'combat','skills':sk,'cb':{'hp':60},'bank':bank,'pray':{'pp':0}})))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(600); pg.evaluate("document.querySelector('.modal')?.remove()")
    print('untagged', pg.evaluate("Object.keys(RSD.ITEMS).filter(i=>!RSD.ITEMS[i].tags).length"), pg.evaluate("JSON.stringify(Object.values(RSD.ITEMS).reduce((o,i)=>(o[i.tags[0]]=(o[i.tags[0]]||0)+1,o),{}))"))
    pg.click('[data-do=btorg]'); pg.wait_for_timeout(300); print('tabs', run(pg,"return JSON.stringify(S.btabs.map(t=>t.n+':'+t.ids.length))"), '| bank order', run(pg,"return Object.keys(S.bank).slice(0,6).join()"))
    # familiar
    pg.click(f'[data-bank="{pouch}"]'); pg.wait_for_timeout(200); o=pg.evaluate("[...document.querySelectorAll('.menu [data-mi]')].map(x=>x.textContent)"); pg.click('.menu [data-mi="%d"]'%[i for i,x in enumerate(o) if x.startswith('Summon')][0]); pg.wait_for_timeout(400)
    print('party', pg.inner_text('.party').replace('\n',' | ')[:200])
    run(pg,"S.fams[0].left=500; return 1"); pg.wait_for_timeout(700); pg.click('[data-famrenew]'); pg.wait_for_timeout(300)
    print('renewed', run(pg,"return JSON.stringify([S.fams[0].left, S.bank['%s']])"%pouch))
    pg.screenshot(path='/tmp/party.png', clip={'x':0,'y':150,'width':980,'height':330})
    # back button
    pg.click('[data-tab=skills]'); pg.click('[data-view=workers]'); pg.wait_for_timeout(300); print('back btn', pg.inner_text('#navback'))
    pg.click('[data-wk=open][data-ws=smithing]'); pg.wait_for_timeout(300); print('on', run(pg,"return S.view"), pg.inner_text('#navback'))
    pg.click('#navback'); pg.wait_for_timeout(300); print('->', run(pg,"return S.view"), pg.inner_text('#navback')); pg.click('#navback'); pg.wait_for_timeout(300); print('->', run(pg,"return S.view"), bool(pg.query_selector('#navback')))
    # level-up banner: prayer level 9 via burying bones; woodcutting
    pg.click('[data-skill=woodcutting]'); pg.wait_for_timeout(200); pg.click('[data-act=pine_logs]'); pg.wait_for_timeout(5000)
    print('banner', (pg.inner_text('.lvup') if pg.query_selector('.lvup') else 'none').replace('\n',' | ')[:300]); pg.screenshot(path='/tmp/lvup.png', clip={'x':300,'y':100,'width':780,'height':330})
    print(E)
