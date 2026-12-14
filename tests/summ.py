import json,re
R=json.load(open('rates.json'))
src=open('/tmp/cbal.py').read(); XPT=json.loads(re.search(r"XPT=(\[[^\]]*\])",src).group(1))
LV=[1,10,20,30,40,50,60,70,80,90,99]
def design(L):
    T=[1,9,18,27,36,45,54,63,72,81,90,99]; i=max(j for j,t in enumerate(T) if t<=L); return 12000*1.22**i
dh=0
for L in range(1,99): dh+=(XPT[L]-XPT[L-1])/design(L)
print('design hours to 99: %.0f'%dh)
summ={}
for k,byL in R.items():
    bx=[];bg=[];parsed=0
    for L in LV:
        rows=[r for r in byL[str(L)] if not r['locked'] and r['lv']<=L]
        parsed=max(parsed,sum(1 for r in rows if r['xph']))
        xs=[r['xph'] for r in rows if r['xph']]; gs=[r['gold'] for r in rows if r['gold'] is not None and r['sec']]
        bx.append(max(xs) if xs else 0); bg.append(max(gs) if gs else None)
    hrs=0
    for L in range(1,99):
        s=max(i for i,l in enumerate(LV) if l<=L); x=bx[s] or 1
        hrs+=(XPT[L]-XPT[L-1])/x
    summ[k]=dict(bx=bx,bg=bg,hrs=hrs,parsed=parsed)
    print(k.ljust(13),' '.join(f"{x/1000:.0f}" for x in bx),f"| {hrs:6.0f}h |",' '.join(f"{(g or 0)/1000:.0f}" for g in bg),'|',parsed)
json.dump(summ,open('summ.json','w'))
