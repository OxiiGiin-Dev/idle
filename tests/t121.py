# 0.28: RS3-style collection log, records page, new achievements
import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); errs=[]
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    st={'skills':{'fishing':XPT[60],'archaeology':XPT[60]},'bank':{'coins':50,'trophy_bluefin':2,'art_dig_0_1':1,'brood_fang':1},'coll':{'dig_0_0':1},'kills':{'troll':40},'delve':{'0':3},'clog':{'pet_mining':1},
        'pets':{'pet_mining':1},'trophy':{'silverfry':5},'mig22':1,'view':'journal','tab':'skills','t':now,'guide':{'i':0,'on':0},
        'equip':{'weapon':{'id':'kit_mining_tool','q':1},'shield':{'id':'kit_mining_off','q':1}},'sets':{'melee':{'eq':{}},'ranged':{'eq':{}},'magic':{'eq':{}}},'st':{'digs':12,'fullfin':1,'made':999}}
    for vp in ({'width':1600,'height':950},{'width':390,'height':844}):
        pg=b.new_page(viewport=vp); pg.on('pageerror',lambda e:errs.append(str(e)[:200]))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(1200); pg.evaluate("document.querySelectorAll('.modal').forEach(e=>e.remove())")
        pg.click('[data-jtab=log]'); pg.wait_for_timeout(300)
        print(vp['width'],'tabs:',pg.eval_on_selector_all('[data-cltab]','e=>e.map(x=>x.innerText.replace(/\\n/g," "))'))
        print('  first page:',pg.evaluate("document.querySelector('.clh').innerText.replace(/\\n/g,' | ')"))
        if vp['width']>1000:
            for tab,page in (('skilling','trophies'),('artefacts','art_r0'),('monsters','mon_trollmarch'),('pets','pets_skill')):
                pg.click(f'[data-cltab={tab}]'); pg.wait_for_timeout(150)
                if pg.query_selector(f'[data-clpage={page}]'): pg.click(f'[data-clpage={page}]'); pg.wait_for_timeout(150)
                print(f'  {tab}/{page}:',pg.evaluate("document.querySelector('.clh').innerText.replace(/\\n/g,' | ')"),'|',pg.evaluate("[...document.querySelectorAll('.clslot')].slice(0,3).map(e=>e.innerText.replace(/\\n/g,' ')).join(' ; ')"))
            pg.click('[data-cltab=artefacts]'); pg.wait_for_timeout(150); pg.click('[data-do=clfav]'); pg.wait_for_timeout(150); pg.screenshot(path='/tmp/dv/clog.png')
            pg.reload(); pg.wait_for_timeout(1000); pg.evaluate("document.querySelectorAll('.modal').forEach(e=>e.remove())"); pg.click('[data-jtab=log]'); pg.wait_for_timeout(300)
            print('  after reload opens favourite:',pg.evaluate("document.querySelector('.clh h3').innerText"),'| fav',pg.evaluate("RSD.S.opt.clogFav"))
            pg.click('[data-jtab=rec]'); pg.wait_for_timeout(300); print('  records:',pg.evaluate("document.querySelector('.recs').innerText.replace(/\\n/g,' ')")[:420]); pg.screenshot(path='/tmp/dv/records.png')
            print('  new achs:',pg.evaluate("['clogpage','kittool','kitpair','kitset','thread100','arch10','finisher','sets3'].map(k=>k+':'+(RSD.S.ach[k]?1:0)).join(' ')"))
        else:
            print('  phone overflow:',pg.evaluate("[...document.querySelectorAll('.clogv *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).length")); pg.screenshot(path='/tmp/dv/clog_m.png',full_page=True)
        pg.close()
print('errors',errs)
