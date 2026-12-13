import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
errs=[]
def seed(hours=0,**kw):
    sk={k:XPT[49] for k in ['construction','prayer','firemaking','herblore']}
    st={'skills':sk,'bank':{'coins':10000,'pine_logs':100,'cedar_logs':50,'bitterwort':500,'brittle_bones':50},'view':'construction','tab':'skills','t':now-int(hours*3600000),'guide':{'i':0,'on':0}}
    st.update(kw); return st
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    def page(st,vp={'width':1300,'height':900},mob=False):
        ctx=b.new_context(viewport=vp,is_mobile=mob,has_touch=mob); pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(800); m=pg.query_selector('.modal'); txt=m.inner_text().replace('\n',' | ') if m else ''; pg.evaluate("document.querySelector('.modal')?.remove()"); return pg,txt
    # 1 planks: 10 minutes of sawing
    pg,txt=page(seed(hours=.05,act={'s':'construction','a':'plank_0','p':0}))
    r=json.loads(pg.evaluate("JSON.stringify([100-(RSD.S.bank.pine_logs||0), RSD.S.bank.plank_0||0, 10000-RSD.S.bank.coins])")); print('1 sawing: logs used',r[0],'planks',r[1],'gold',r[2],'-> per log',r[1]/max(1,r[0]),'planks,',r[2]/max(1,r[0]),'gold')
    print('  card', pg.inner_text('[data-act=plank_0]').replace('\n',' | ')[:120]); pg.close()
    # 2 altar: keep burning bitterwort for 20 minutes
    pg,txt=page(seed(hours=.35,view='prayer',act={'s':'prayer','a':'altar_bitterwort','p':0}))
    r=json.loads(pg.evaluate("JSON.stringify([500-(RSD.S.bank.bitterwort||0), RSD.S.altar, !!RSD.S.act])")); print('2 altar after 21 min of burning: herbs used',r[0],'altar',r[1],'still burning herbs',r[2]); print('  report', txt[-170:])
    tabs=pg.eval_on_selector_all('#acts .gtabs button, .gtabs button','els=>els.map(e=>e.textContent)'); print('  tabs',tabs)
    pg.evaluate("[...document.querySelectorAll('.gtabs button')].find(b=>/herb/i.test(b.textContent)).click()"); pg.wait_for_timeout(200)
    c=pg.query_selector('[data-act=altar_bitterwort]'); print('  card', c.inner_text().replace('\n',' | ')[:200]); c.click(); pg.wait_for_timeout(200); print('  full ->', pg.inner_text('#log').split('\n')[-1])
    pg.screenshot(path='/tmp/dv/altar.png'); pg.close()
    pg,txt=page(seed(view='firemaking')); pg.evaluate("[...document.querySelectorAll('.gtabs button')].find(b=>/onfire/i.test(b.textContent))?.click()"); pg.wait_for_timeout(200); c=pg.query_selector('[data-act=pine_bonfire]'); print('  bonfire card', c.inner_text().replace('\n',' | ')[:120] if c else 'none'); pg.close()
    # 3 tabs
    pg,txt=page(seed())
    print('3 tabs', pg.eval_on_selector_all('#tabs button','els=>els.map(e=>e.textContent+":"+Math.round(e.getBoundingClientRect().width))'), 'navb', pg.eval_on_selector_all('.navb .btn','els=>els.map(e=>e.textContent.trim().slice(0,12)+":"+Math.round(e.getBoundingClientRect().width)+"x"+Math.round(e.getBoundingClientRect().height))'))
    pg.click('#tabs [data-view=market]'); pg.wait_for_timeout(200); print('  market', pg.evaluate("RSD.S.view"), pg.eval_on_selector_all('#tabs button','els=>els.map(e=>e.getAttribute("aria-selected"))'), 'side tab still', pg.evaluate("RSD.S.tab"))
    pg.screenshot(path='/tmp/dv/tabs.png'); pg.click('#tabs [data-tab=bank]'); pg.wait_for_timeout(150); print('  bank tab', pg.evaluate("[RSD.S.tab,RSD.S.view]")); pg.close()
    pg,txt=page(seed(),{'width':390,'height':844},True)
    print('  mobile nav', pg.eval_on_selector_all('.mnav button','els=>els.map(e=>e.textContent+":"+Math.round(e.getBoundingClientRect().width)+"x"+Math.round(e.getBoundingClientRect().height)+(e.scrollWidth>e.clientWidth?" CLIPPED":""))'))
    pg.tap('.mnav [data-view=market]'); pg.wait_for_timeout(250); print('  mobile market', pg.evaluate("RSD.S.view"), pg.eval_on_selector_all('.mnav button','els=>els.map(e=>e.getAttribute("aria-pressed"))')); pg.screenshot(path='/tmp/dv/tabs_m.png'); pg.close()
print('errors',errs)
