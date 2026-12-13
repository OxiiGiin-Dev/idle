# kit items only work while worn/held; Wear kit button
import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); errs=[]
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx=b.new_context(viewport={'width':1300,'height':950})
    def load(st,wait=900):
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(wait); pg.evaluate("document.querySelector('.modal')?.remove()"); return pg
    parts=['tool','off','head','hands','feet','legs','body']
    bank={'coins':5}; bank.update({f'kit_woodcutting_{p}':1 for p in parts})
    st={'skills':{'woodcutting':XPT[97]},'bank':bank,'mig22':1,'view':'woodcutting','tab':'skills','t':now,'guide':{'i':0,'on':0}}
    pg=load(st); pg.evaluate("document.querySelector('[data-grp=\"Expert kit\"]').click()"); pg.wait_for_timeout(300)
    info=lambda: pg.evaluate("[...document.querySelectorAll('.kit p.info')].map(e=>e.innerText.replace(/\\n/g,' ')).slice(1).join(' | ')")[:330]
    print('in bank :',info()); print('  tags:',pg.eval_on_selector_all('.kitc .tag','e=>e.map(x=>x.innerText).join()'))
    pg.click('[data-do=kitwear]'); pg.wait_for_timeout(400)
    print('worn    :',info()); print('  tags:',pg.eval_on_selector_all('.kitc .tag','e=>e.map(x=>x.innerText).join()'),'| equip',pg.evaluate("JSON.stringify(Object.fromEntries(Object.entries(RSD.S.equip).map(([k,v])=>[k,v.id.replace('kit_woodcutting_','')])))"))
    print('  log:',pg.inner_text('#log').strip().split('\n')[-1][:260]); pg.screenshot(path='/tmp/dv/kit_worn.png',full_page=True)
    pg.locator('button:has-text("Gear")').nth(1).click(); pg.wait_for_timeout(300); pg.click('[data-slot=head]'); pg.wait_for_timeout(200); pg.click('.menu button:has-text("Remove")'); pg.wait_for_timeout(300)
    print('hat off :',info())
    pg.close()
    FIRST='pine_logs'
    for lab,eq in (('bank only',{}),('worn',{'weapon':'tool','shield':'off','head':'head','hands':'hands','feet':'feet','legs':'legs','body':'body'})):
        bk={'coins':5}; bk.update({f'kit_woodcutting_{p}':1 for p in parts if p not in eq.values()})
        st2={'skills':{},'bank':bk,'equip':{s:{'id':f'kit_woodcutting_{p}','q':1} for s,p in eq.items()},'mig22':1,'view':'woodcutting','tab':'skills','t':now-3600000,'guide':{'i':0,'on':0},'act':{'s':'woodcutting','a':FIRST}}
        pg=load(st2); print(lab,'-> 1h: xp',round(pg.evaluate("RSD.S.skills.woodcutting")),'logs',pg.evaluate("RSD.S.bank.pine_logs||0"),'acting',pg.evaluate("!!RSD.S.act")); pg.close()
print('errors',errs[:4])
