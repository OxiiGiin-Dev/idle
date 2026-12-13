import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
now=int(time.time()*1000)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':1100})
    def go(s):
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(s)))
        pg.goto(U); pg.wait_for_timeout(500); return pg
    sk={'sailing':1500000,'attack':300000,'strength':300000,'defence':300000,'vitality':300000}
    s={'skills':sk,'bank':{'rations':400,'coins':50000},'built':{'brig':1},'view':'sailing','tab':'skills','t':now}
    pg=go(s)
    pg.click('[data-hire="0"]'); pg.wait_for_timeout(200)
    pg.click('[data-act=voyage4]'); pg.wait_for_timeout(300)
    pg.screenshot(path='/tmp/s1.png',full_page=True)
    st=pg.evaluate("1")
    print(pg.inner_text('#sea').replace('\n',' ')[:500])
    pg.close()
    # offline 4h voyages tier 4 with crew & brig, 3 islands owned + found ones
    crew={'name':'The Test Dogs','fight':8,'sail':8,'scout':8,'traits':['keen','greedy'],'lv':1,'v':0,'pay':{'type':'wage','amt':300,'at':now-4*3600e3}}
    isl=[{'name':'Gullrock','k':0,'t':3,'at':now-4*3600e3,'acc':{}},{'name':'Mistcay','k':5,'t':4,'at':now-4*3600e3,'acc':{}},{'name':'Kelpkey','k':3,'t':6,'at':now-4*3600e3,'acc':{}}]
    s={'skills':sk,'bank':{'rations':400,'coins':50000},'built':{'brig':1},'act':{'s':'sailing','a':'voyage4','p':0},'sea':{'crew':crew,'offers':[],'offAt':0,'isl':isl,'found':[{'name':'Amberholm','k':1,'t':5}]},'view':'sailing','tab':'skills','t':now-4*3600e3}
    pg=go(s); print('offline:',pg.inner_text('.modal').replace('\n',' ')[:600] if pg.query_selector('.modal') else 'NOMODAL'); pg.click('[data-do=closemodal]')
    print('log:',pg.inner_text('#log').replace('\n',' | ')[-600:])
    # claim with full list
    if pg.query_selector('[data-claim="0"]'):
        pg.click('[data-claim="0"]'); pg.wait_for_timeout(150); print(pg.inner_text('.menu').replace('\n',' | ')); pg.click('.menu [data-mi="1"]'); pg.wait_for_timeout(200)
        print('isl after:',pg.inner_text('#sea').replace('\n',' ')[-400:])
    pg.screenshot(path='/tmp/s2.png',full_page=True)
    print('errors',errs)
