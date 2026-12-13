import sys; sys.path.insert(0,"/tmp"); import tabclick
import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); X=13034431
def run(pg,js): return pg.evaluate("(()=>{const S=RSD.S,R=RSD;"+js+"})()")
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':1100})
    def go(s):
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(s)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500); return pg
    crew=lambda n,pay: {'name':n,'fight':10,'sail':10,'scout':10,'traits':['lucky'],'lv':1,'v':0,'pay':pay}
    st={'skills':{'sailing':X},'bank':{'rations':200,'coins':100000},'built':{'raft':1,'brig':1},'sea':{'crew':crew('The Old Salts',{'type':'share','amt':.15}),'offers':[crew('The Gulls',{'type':'wage','amt':100,'at':0}),crew('The Tars',{'type':'share','amt':.1})],'offAt':now+3600e3,'isl':[],'found':[]},'view':'sailing','tab':'skills','t':now}
    pg=go(st)
    pg.click('[data-hire="0"]'); pg.wait_for_timeout(200); pg.click('[data-hire="0"]'); pg.wait_for_timeout(200)
    print('crews', run(pg,"return S.sea.crews.map(c=>c.name)"))
    pg.click('[data-act=voyage5]', force=True); pg.wait_for_timeout(200)
    pg.click('[data-do=setsail]'); pg.wait_for_timeout(9000)
    print(pg.inner_text('#sea').replace('\n',' | ')[:500])
    pg.screenshot(path='/tmp/sail1.png')
    pg.click('[data-do=sailhome]'); pg.wait_for_timeout(300)
    print('home', run(pg,"return [S.act&&S.act.ph]"))
    # try another skill while at sea
    pg.click('[data-skill=mining]'); pg.wait_for_timeout(200); pg.click('[data-act=copper_ore]', force=True); pg.wait_for_timeout(200)
    print(pg.inner_text('#log')[-500:].replace('\n',' | '))
    pg.close()
    # offline 6h with auto re-sail
    st2=dict(st); st2['act']={'s':'sailing','a':'voyage5','p':0}; st2['t']=now-6*3600e3; st2['sea']=dict(st['sea']); st2['sea']['crews']=[crew('A',{'type':'share','amt':.1}),crew('B',{'type':'share','amt':.1}),crew('C',{'type':'share','amt':.1})]
    st2['sea']['ship']='brig'
    pg=go(st2); print('offline', pg.inner_text('.modal').replace('\n',' ')[:500]); print(run(pg,"return JSON.stringify([S.act&&S.act.ph, S.st.voyages, S.bank.rations, S.built])")); pg.close()
    st2['sea']['ship']='raft'
    pg=go(st2); print('raft offline', run(pg,"return JSON.stringify([S.st.voyages, S.bank.rations, S.bank.coins])")); pg.close()
    print('errors',errs)
