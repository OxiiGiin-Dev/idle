import json,time,sys
from playwright.sync_api import sync_playwright
now=int(time.time()*1000); X=13034431
sk={k:X for k in ['attack','strength','defence','vitality','ranged','magic','prayer','slayer','necromancy','woodcutting','mining','fishing','hunter','farming','thieving','agility','dungeoneering','divination','archaeology','sailing','firemaking','cooking','smithing','fletching','crafting','herblore','runecrafting','construction','summoning','invention']}
st={'skills':sk,'bank':{'coins':12345678,'rune_sword':3,'iron_ore':5000,'pine_logs':80000,'starfin':200},'qdone':{'pale_gate':1},'equip':{'weapon':{'id':'steel_sword','q':1}},'tab':'skills','t':now}
views=['woodcutting','mining','smithing','combat','farming','sailing','prayer','dungeoneering','slayer','market','journal','workers','prestige','magic','invention','map','construction','cooking']
tabs=['bank','gear','options']
JS="""()=>{const W=document.documentElement.clientWidth,out=[];
if(document.documentElement.scrollWidth>W+1) out.push('PAGE-HSCROLL '+document.documentElement.scrollWidth);
for(const e of document.querySelectorAll('body *')){const r=e.getBoundingClientRect(); if(!r.width||getComputedStyle(e).visibility==='hidden') continue;
 if(r.right>W+2 && !e.closest('.mnav') && getComputedStyle(e).position!=='fixed'){let p=e.parentElement,clip=false;while(p){const o=getComputedStyle(p).overflowX;if(o==='auto'||o==='hidden'||o==='scroll'){clip=true;break}p=p.parentElement} if(!clip) out.push('OVER '+e.tagName+'.'+e.className+' r='+Math.round(r.right)+' '+(e.textContent||'').trim().slice(0,30));}
 if(innerWidth<600 && (e.tagName==='BUTTON'||e.tagName==='SELECT') && (r.height<30) && r.top<6000) out.push('SMALL '+e.className+' '+Math.round(r.width)+'x'+Math.round(r.height)+' '+(e.textContent||'').trim().slice(0,20));}
return [...new Set(out)].slice(0,12)}"""
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
    for w,h,mob in [(1280,900,False),(820,1100,True),(390,844,True)]:
        ctx=b.new_context(viewport={'width':w,'height':h},has_touch=mob,is_mobile=mob and w<500)
        for v in views+['T:'+t for t in tabs]:
            s=dict(st); 
            if v.startswith('T:'): s['tab']=v[2:]; s['view']='woodcutting'
            else: s['view']=v
            pg=ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
            pg.add_init_script("localStorage.setItem('runestone-idle-v1',%s)"%json.dumps(json.dumps(s)))
            pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(400)
            pg.evaluate("document.querySelector('.modal')?.remove()")
            if v.startswith('T:') and w<900: pg.click('[data-sheet=%s]'%v[2:]) if pg.query_selector('[data-sheet=%s]'%v[2:]) else None; pg.wait_for_timeout(200)
            r=pg.evaluate(JS)
            if r: print(w,v,r)
            if len(sys.argv)>1 and v in sys.argv[1:] : pg.screenshot(path=f'/tmp/ui_{w}_{v.replace(":","")}.png', full_page=False)
            pg.close()
        ctx.close()
    print('errors',errs[:3])
