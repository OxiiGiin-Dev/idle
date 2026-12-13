import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
errs=[]
def seed(L=60,hours=0,**kw):
    st={'skills':{k:XPT[L-1] for k in ['invention','woodcutting','divination','crafting','smithing']},'bank':{'coins':1000},'view':'invention','tab':'skills','t':now-int(hours*3600000),'guide':{'i':0,'on':0},'star':{'loc':'','i':0,'left':0,'until':0,'next':now+9e6},'bp':{'done':{},'have':[],'res':None}}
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
    J=lambda pg,e: pg.evaluate("JSON.stringify(%s)"%e)
    def tab(pg,name):
        if not pg.query_selector(f'[data-grp="{name}"]'):
            for c in pg.eval_on_selector_all('[data-gcat]','e=>e.map(x=>x.dataset.gcat)'):
                pg.click(f'[data-gcat="{c}"]'); pg.wait_for_timeout(120)
                if pg.query_selector(f'[data-grp="{name}"]'): break
        pg.click(f'[data-grp="{name}"]'); pg.wait_for_timeout(250)
    comps={'metal_frag':500,'gem_dust':500,'hide_scrap':500,'rare_essence':100,'timber_splinter':100,'arcane_thread':100,'alch_residue':100}
    pg=page(seed(bank={'coins':1000,'blueprint_piece':10,**comps},built={'bp_table':1,'bp_bench':1}))
    print('necro gone:', J(pg,"[SKILL_ORDER.includes('necromancy'), !!QUEST.pale_gate, QUESTS.filter(q=>q.steps.some(s=>s.skill==='necromancy')).length, PRAYERS.filter(p=>JSON.stringify(p).includes('nec')).length, ABILITIES.filter(a=>a.skill==='necromancy').length, QUESTS.length, document.body.innerText.includes('Necroma')]"))
    print('groups', pg.eval_on_selector_all('[data-grp]','e=>e.map(x=>x.textContent.trim())'))
    pg.click('[data-gcat=Attunements]'); pg.wait_for_timeout(150); g=pg.evaluate("[...document.querySelectorAll('[data-grp]')].map(x=>x.dataset.grp).find(x=>x.startsWith('Keen'))"); tab(pg,g); print('keen cards', [e.inner_text().replace('\n',' | ')[:110] for e in pg.query_selector_all('[data-act]')])
    pg.click('[data-act=att_keen_0]'); pg.wait_for_timeout(200); print('locked:', pg.inner_text('#log').split('\n')[-1][:120], J(pg,"RSD.S.act"))
    tab(pg,'Blueprints'); pg.screenshot(path='/tmp/dv/bp.png'); pg.click('[data-do=bpmake]'); pg.wait_for_timeout(150); print('assembled', J(pg,"[RSD.S.bp,RSD.S.bank.blueprint_piece]")); idn=pg.evaluate("RSD.S.bp.have[0]")
    pg.click(f'[data-bpres="{idn}"]'); pg.wait_for_timeout(150); print('research', J(pg,"RSD.S.bp.res&&RSD.S.bp.res.id"), pg.inner_text('#acts').replace('\n',' | ')[:0]); pg.close()
    pg=page(seed(hours=1,bank={'coins':1000,**comps},built={'bp_table':1,'bp_bench':1,'bp_forge':1},bp={'done':{},'have':[],'res':{'id':'keen:1','at':now-3600000,'r':now-1800000}})); pg.wait_for_timeout(1300)
    print('researched', J(pg,"RSD.S.bp"), [l[:140] for l in pg.inner_text('#log').split('\n') if 'Research complete' in l])
    pg.click('[data-gcat=Attunements]'); pg.wait_for_timeout(150); g=pg.evaluate("[...document.querySelectorAll('[data-grp]')].map(x=>x.dataset.grp).find(x=>x.startsWith('Keen'))"); tab(pg,g); pg.click('[data-act=att_keen_0]'); pg.wait_for_timeout(12000); print('built', J(pg,"[RSD.S.bank.att_keen_0,RSD.S.bank.metal_frag]")); pg.evaluate("RSD.S.act=null"); pg.wait_for_timeout(300)
    print('cards now', [e.inner_text().split('\n')[0] for e in pg.query_selector_all('[data-act]')]); pg.click('[data-act=att_keen_1]'); pg.wait_for_timeout(8000); print('upgraded', J(pg,"[RSD.S.bank.att_keen_0||0,RSD.S.bank.att_keen_1||0]")); pg.close()
    # old save: owns attunements, has necromancy xp/view, no bp key
    st=seed(view='necromancy',bank={'coins':5,'att_brutal_5':1},att={'steel_sword':['att_swift_2']}); del st['bp']; st['skills']['necromancy']=XPT[40]; st['act']={'s':'necromancy','a':'ritual0','p':0}
    pg=page(st); print('old save', J(pg,"[RSD.S.bp.done,RSD.S.view,RSD.S.act,RSD.S.att]")); pg.close()
    # fragments from skilling
    pg=page(seed(hours=6,view='woodcutting',belt={'woodcutting':'steel_axe'},act={'s':'woodcutting','a':'elm_logs','p':0})); print('6h woodcutting fragments', J(pg,"RSD.S.bank.blueprint_piece||0")); pg.close()
    pg=page(seed(),{'width':390,'height':844},True); tab(pg,'Blueprints'); print('mobile overflow', pg.evaluate("[...document.querySelectorAll('#acts *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).length")); pg.close()
print('errors',errs)
