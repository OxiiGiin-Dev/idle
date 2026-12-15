import re
class Ed:
    def __init__(s,p): s.p=p; s.t=open(p).read()
    def dl(s,prefix,n=1):
        L=s.t.split('\n'); idx=[i for i,l in enumerate(L) if l.strip().startswith(prefix)]
        assert len(idx)==n,(prefix,len(idx))
        for i in reversed(idx): del L[i]
        s.t='\n'.join(L)
    def rp(s,a,b,n=1):
        assert s.t.count(a)==n,(a[:90],s.t.count(a)); s.t=s.t.replace(a,b)
    def rx(s,pat,rep,n=1,flags=re.M):
        s.t,k=re.subn(pat,rep,s.t,flags=flags); assert k==n,(pat,k)
    def save(s): open(s.p,'w').write(s.t)
