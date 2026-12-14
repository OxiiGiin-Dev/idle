# 0.30 desktop: fake desktop bridge -> options, backups restore, close-save, presence; keyboard; gamepad focus nav
import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); errs=[]
FAKE = """
window.__d={saves:[],pres:[],full:false,start:false,quit:0,folders:[],close:null};
const bak=JSON.stringify({skills:{woodcutting:500000},bank:{coins:12345},t:%d,v:15,ep:0});
window.desktop={loadSave:()=>null,writeSave:j=>{},saveNow:j=>{__d.saves.push(JSON.parse(j).skills.woodcutting||0);return true},
 backups:()=>[{name:'runestone-2026-12-14-03.json',t:Date.now()-3600e3,size:20480}],readBackup:n=>bak,achieve:()=>{},presence:p=>__d.pres.push(p),
 steam:true,version:'0.30.0-beta',name:'Tester',fullscreen:on=>{if(on!=null)__d.full=!!on;return __d.full},onFullscreen:fn=>{__d.fsfn=fn},
 setting:(k,v)=>{if(v!=null)__d.start=!!v;return __d.start},openFolder:w=>__d.folders.push(w),onClose:fn=>{__d.close=fn},quit:()=>__d.quit++,log:()=>{}};
""" % now
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=b.new_page(viewport={'width':1280,'height':800}); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.add_init_script(FAKE)
    pg.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('runestone-idle-v1',%s)}"%json.dumps(json.dumps({'t':now,'skills':{'mining':2000},'guide':{'i':0,'on':0},'act':{'s':'mining','a':'copper_ore'},'tab':'skills','view':'mining'})))
    pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(1500); pg.evaluate("document.querySelector('.modal')?.remove()")
    print('presence:',pg.evaluate("JSON.stringify(__d.pres.slice(-1))"))
    pg.keyboard.press('o'); pg.wait_for_timeout(300); print('O -> tab',pg.evaluate("RSD.S.tab"))
    print('desktop rows:',pg.evaluate("[...document.querySelectorAll('.opt .row span:first-child')].map(e=>e.innerText.split('\\n')[0]).filter(t=>/Fullscreen|start in|Steam|backups|Mute/i.test(t)).join(' | ')"))
    pg.click('[data-do=dfull]'); pg.wait_for_timeout(200); pg.click('[data-do=dstartfull]'); pg.wait_for_timeout(200)
    print('full',pg.evaluate("__d.full"),'startFull',pg.evaluate("__d.start"),'toggle shows',pg.evaluate("document.querySelector('[data-do=dfull]').getAttribute('aria-checked')"))
    pg.click('[data-do=dfolder][data-k=logs]'); print('folders',pg.evaluate("__d.folders"))
    pg.click('[data-do=credits]'); pg.wait_for_timeout(200); print('credits modal:',pg.evaluate("document.querySelector('.modal h2')?.innerText")); pg.keyboard.press('Escape')
    pg.click('[data-do=controls]'); pg.wait_for_timeout(200); print('controls modal:',pg.evaluate("document.querySelector('.modal h2')?.innerText")); pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    pg.click('[data-do=dbackups]'); pg.wait_for_timeout(300); print('backup rows',pg.evaluate("document.querySelectorAll('[data-dbak]').length"))
    pg.click('[data-dbak]'); pg.wait_for_timeout(600); print('after restore: wc xp',pg.evaluate("RSD.S.skills.woodcutting"),'coins',pg.evaluate("RSD.S.bank.coins"),'saveNow calls',pg.evaluate("__d.saves"))
    pg.evaluate("__d.close()"); print('close handler saved:',pg.evaluate("__d.saves.slice(-1)"))
    # keyboard J goes to journal, Backspace back
    pg.keyboard.press('j'); pg.wait_for_timeout(400); print('J ->',pg.evaluate("RSD.S.view")); pg.keyboard.press('Backspace'); pg.wait_for_timeout(400); print('Backspace ->',pg.evaluate("RSD.S.view"))
    # gamepad: fake one pad, press down a few times then A
    pg.evaluate("""(()=>{window.__gp={buttons:Array.from({length:17},()=>({pressed:false})),axes:[0,0,0,0]}; navigator.getGamepads=()=>[__gp]; dispatchEvent(new Event('gamepadconnected'));})()""")
    def tap(i):
        pg.evaluate(f"__gp.buttons[{i}].pressed=true"); pg.wait_for_timeout(80); pg.evaluate(f"__gp.buttons[{i}].pressed=false"); pg.wait_for_timeout(80)
    tap(13); f1=pg.evaluate("document.activeElement.outerHTML.slice(0,80)"); tap(13); tap(13); f2=pg.evaluate("document.activeElement.outerHTML.slice(0,80)")
    print('pad focus:',f1,'->',f2, 'body.pad',pg.evaluate("document.body.classList.contains('pad')"))
    tap(5); print('RB tab ->',pg.evaluate("RSD.S.tab")); tap(4); print('LB tab ->',pg.evaluate("RSD.S.tab"))
    tap(9); print('Start ->',pg.evaluate("RSD.S.tab"))
    pg.click('[data-do=credits]'); pg.wait_for_timeout(200); tap(1); print('B closes modal:',pg.evaluate("!document.querySelector('.modal')"))
    pg.click('[data-do=dquit]'); print('quit calls',pg.evaluate("__d.quit"))
    # mute in background toggle exists for web too
    pg.screenshot(path='/tmp/dv/deskopts.png')
print('errors',errs[:4])
