import json,time
from playwright.sync_api import sync_playwright
now=int(time.time()*1000)
exec([l for l in open('/tmp/cbal.py') if l.startswith('XPT=')][0])
src=open('/tmp/xpaudit.py').read(); SK=eval(src.split("SK=")[1].split("\n")[0])
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for L in (30,60,90):
        st={'t':now,'guide':{'i':0,'on':0},'skills':{k:XPT[L-1] for k in SK+['attack','strength','defence','vitality']},'bank':{'coins':1}}
        pg=b.new_page(); pg.add_init_script("localStorage.setItem('runestone-idle-v1',%s)"%json.dumps(json.dumps(st)))
        pg.goto('file:///home/claude/runestone/index.html'); pg.wait_for_timeout(500)
        r=pg.evaluate("""(L)=>{const S=RSD.S,I=RSD.ITEMS; const rows=[];
          for(const id of Object.keys(I).filter(id=>I[id].tool)){const it=I[id],s=it.tool.skill; if(it.tool.lv<=L&&(!S.belt[s]||I[S.belt[s]].tool.lv<it.tool.lv)) {S.belt[s]=id; S.bank[id]=1;}}
          const avg=q=>Array.isArray(q)?(q[0]+q[1])/2:q;
          for(const k of %s) for(const a of SKILLS[k].actions){ if(a.lv>L||a.lv<L-28||a.once||a.guild||a.star) continue; const h=RSD.card(k,a); const m=h.match(/>([\\d.]+)s</); if(!m) continue; const sec=+m[1];
            let ov=0; for(const [id,q] of Object.entries(a.out||{})) ov+=I[id].value*avg(q)*(id==='coins'?1:1);
            if(a.loot){const tot=a.loot.reduce((n,x)=>n+x[1],0); ov+=a.loot.reduce((n,x)=>n+I[x[0]].value*x[1]/tot*avg(x[2]||1),0);}
            let rv=0; for(const [id,ch,q] of (a.rare||[])) rv+=I[id].value*ch*avg(q||1);
            let iv=0; for(const [id,q] of Object.entries(a.in||{})) iv+=(id==='coins'?1:I[id].value)*q;
            rows.push([k,a.name,a.lv,sec,Math.round((ov+rv-iv*1.035)/sec*3600),Math.round((ov+rv)/sec*3600),a.in?1:0]); }
          return rows; }"""%json.dumps(SK), L)
        print(f'--- level {L}: top net gold/h (inputs bought at 1.035x)')
        for x in sorted(r,key=lambda x:-x[4])[:14]: print(f'  {x[0]:<13}{x[1][:34]:<35} lv{x[2]:<3} {x[3]:>5}s  net {x[4]:>9,}  gross {x[5]:>9,}')
        best={}
        for x in r:
            if not x[6] and (x[0] not in best or x[5]>best[x[0]][5]): best[x[0]]=x
        print('  gather best gross:', '; '.join(f'{k} {v[5]:,} ({v[1][:18]})' for k,v in best.items()))
        pg.close()
