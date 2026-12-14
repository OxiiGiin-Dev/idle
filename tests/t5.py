import json,time
from playwright.sync_api import sync_playwright
U='file:///home/claude/runestone/index.html'
def page(ctx,st=None,errs=None):
    pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    if st: pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps(st)))
    pg.goto(U); pg.wait_for_timeout(300); return pg
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    ctx=b.new_context(viewport={'width':1280,'height':1000})
    pg=page(ctx,None,errs)
    # live melee fight vs rat
    pg.click('[data-skill=attack]'); pg.click('[data-mon=rat]'); pg.wait_for_timeout(9000)
    print(pg.inner_text('#fight')); print(pg.inner_text('#log')[-300:])
    pg.screenshot(path='/tmp/c1.png')
    meta=json.loads(pg.evaluate("JSON.stringify({o:SKILL_ORDER,items:Object.keys(ITEMS)})")); pg.close()
    def mk(lv,equip,mon,style='accurate',spell='wind',mins=60):
        XP=13034431 if lv==99 else None
        sk={s:(XP if lv==99 else lv) for s in meta['o']}
        bank={i:300 for i in meta['items']}
        return {'skills':sk,'bankX':100,'bank':bank,'equip':equip,'act':{'s':'combat','a':mon,'mh':999,'pt':1,'mt':4,'r':0},'view':'combat','tab':'gear','cb':{'hp':99,'style':style,'spell':spell},'t':int(time.time()*1000)-mins*60000}
    tests=[('melee99 dragon',mk(99,{'weapon':{'id':'celestium_sword','q':1},'body':{'id':'celestium_platebody','q':1},'legs':{'id':'celestium_platelegs','q':1},'head':{'id':'celestium_full_helm','q':1},'shield':{'id':'celestium_kiteshield','q':1}},'ancient_dragon')),
           ('ranged99 wyrm',mk(99,{'weapon':{'id':'bow_11','q':1},'ammo':{'id':'celestium_arrow','q':500},'body':{'id':'wyvern_jerkin','q':1},'legs':{'id':'wyvern_leggings','q':1}},'elder_wyrm')),
           ('magic99 troll',mk(99,{'weapon':{'id':'staff_11','q':1},'body':{'id':'robe_top_11','q':1},'legs':{'id':'robe_skirt_11','q':1}},'troll',spell='primal')),
           ('weak vs dragon',mk(20000,{}, 'ancient_dragon'))]
    for name,st in tests:
        pg=page(ctx,st,errs)
        m=pg.inner_text('.modal').replace('\n',' ')[:400] if pg.query_selector('.modal') else 'NO MODAL'
        print('==',name,'|',m)
        if name.startswith('ranged'):
            pg.click('[data-do=closemodal]'); pg.screenshot(path='/tmp/c2.png')
        pg.close()
    # equip flow via bank menu
    pg=page(ctx,mk(20000,{},'rat',mins=0),errs)
    pg.evaluate("1")
    pg.wait_for_timeout(300)
    if pg.query_selector('.modal'): print('MODAL:', pg.inner_text('.modal')[:200].replace(chr(10),' | ')); pg.evaluate("document.querySelectorAll('.modal').forEach(e=>e.remove())")
    pg.click('[data-tab=bank]'); pg.fill('#bq','iron sword'); pg.wait_for_timeout(200); pg.click('[data-bank=iron_sword]'); pg.click('.menu [data-mi="0"]'); pg.wait_for_timeout(200)
    pg.click('[data-tab=gear]'); pg.wait_for_timeout(200); print(pg.inner_text('#pane')[:300].replace('\n',' '))
    pg.set_viewport_size({'width':390,'height':844}); pg.click('[data-sheet=skills]'); pg.click('[data-skill=attack]'); pg.wait_for_timeout(300); pg.screenshot(path='/tmp/c3.png')
    print('errors',errs)
