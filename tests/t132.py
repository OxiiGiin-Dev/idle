# 0.32: RuneScape-style quest requirements, talk steps, the Rekindling
import json,time,sys
sys.argv.append('quick'); exec(open('/tmp/t110.py').read().split("with sync_playwright()")[0])
from playwright.sync_api import sync_playwright
errs=[]
def J(pg,js): return json.loads(pg.evaluate("JSON.stringify("+js+")"))
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx=b.new_context(viewport={'width':1280,'height':800})
    def load(st):
        pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(1000); pg.evaluate("document.querySelectorAll('.modal').forEach(e=>e.remove())"); return pg
    # 1 fresh game: chapter 1 ready, chapter 2 locked with reasons
    pg=load({'t':now,'guide':{'i':0,'on':0},'bank':{'copper_ore':5,'tin_ore':5},'view':'journal','tab':'skills'})
    print('ch1',pg.evaluate("RSD.qStatus(QUEST.story1)"))
    pg.evaluate("document.querySelector('[data-view=journal]')?.click()"); pg.wait_for_timeout(400)
    cards=pg.evaluate("[...document.querySelectorAll('.quest')].slice(0,3).map(c=>c.innerText.replace(/\\n+/g,' | ').slice(0,260))")
    for c in cards: print('  CARD',c)
    pg.click('[data-qstart=story1]'); pg.wait_for_timeout(600)
    print('  step0 after start:',J(pg,"RSD.S.quests.story1"),'log:',pg.evaluate("[...document.querySelectorAll('#log *')].map(e=>e.innerText).filter(t=>/Maren:/.test(t)).slice(-1)[0]||''")[:120])
    pg.click('[data-qgo=story1]'); pg.wait_for_timeout(400); print('  after hand-in:',J(pg,"[RSD.S.quests.story1, RSD.S.bank.copper_ore||0]"))
    print('  talk button:',pg.evaluate("document.querySelector('[data-qgo=story1]')?.innerText"), '| say:',pg.evaluate("document.querySelector('.qsay')?.innerText||''")[:90])
    pg.click('[data-qgo=story1]'); pg.wait_for_timeout(400); print('  done:',J(pg,"[!!RSD.S.qdone.story1, RSD.qp()]"))
    pg.screenshot(path='/tmp/dv/quests1.png')
    pg.close()
    # 2 talk step away from its region travels there
    pg=load({'t':now,'guide':{'i':0,'on':0},'skills':{'hunter':XPT[14],'attack':XPT[10]},'qdone':{'story1':1,'story2':1},'quests':{'story3':{'s':1,'b':0}},'loc':'farms','view':'journal'})
    pg.evaluate("document.querySelector('[data-view=journal]')?.click()"); pg.wait_for_timeout(300)
    print('ch3 talk while in farms:',pg.evaluate("document.querySelector('[data-qgo=story3]')?.innerText")); pg.click('[data-qgo=story3]'); pg.wait_for_timeout(300); print('  travelling to:',J(pg,"RSD.S.trav&&RSD.S.trav.to"))
    pg.close()
    # 3 Rekindling: locked without chapter 13, open after it, shard bonus
    base={'t':now,'guide':{'i':0,'on':0},'skills':{k:XPT[60] for k in ['attack','strength','defence','vitality','mining','smithing','woodcutting','firemaking','fishing','cooking','crafting','fletching','hunter','farming','thieving','agility','divination','prayer','magic','ranged','runecrafting','herblore','construction','slayer','dungeoneering','archaeology','sailing','summoning','invention']},'view':'prestige'}
    pg=load(base); pg.evaluate("document.querySelector('[data-view=prestige]')?.click()"); pg.wait_for_timeout(300)
    print('rekindle before ch13: total',pg.evaluate("total()"),'ok',pg.evaluate("RSD.prestOk()"),'| status:',pg.evaluate("document.querySelector('#vtop .crew .dim')?.innerText")[:110]); pg.close()
    st=dict(base); st['qdone']={f'story{i}':1 for i in range(1,14)}
    pg=load(st); pg.evaluate("document.querySelector('[data-view=prestige]')?.click()"); pg.wait_for_timeout(300)
    print('after ch13: shards',pg.evaluate("RSD.shardsHeld()"),'ok',pg.evaluate("RSD.prestOk()"),'gain',pg.evaluate("RSD.prestGain()"),'raw',pg.evaluate("PRESTIGE.renownAt(total())"))
    print('  status:',pg.evaluate("document.querySelector('#vtop .crew .dim')?.innerText")[:160])
    pg.screenshot(path='/tmp/dv/rekindle.png')
    pg.evaluate("RSD.prestige()"); pg.wait_for_timeout(500)
    print('  after rekindle: prestN',pg.evaluate("RSD.S.prestN"),'marks',pg.evaluate("RSD.S.renown"),'rank',pg.evaluate("RSD.keeperRank()"),'qdone',pg.evaluate("Object.keys(RSD.S.qdone).length"),'known',pg.evaluate("RSD.rekindleKnown()"))
    print('  titles:',pg.evaluate("RSD.clogTitles()"),'| echo ch1:',pg.evaluate("RSD.qStory(QUEST.story1)")[:70])
    print('  side panel button:',pg.evaluate("document.querySelector('[data-view=prestige]')?.innerText.replace(/\\n/g,' ')"))
    pg.close()
print('errors',errs[:4])
