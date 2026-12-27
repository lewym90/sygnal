import sys;sys.path.insert(0,'G')
from sz3 import *
jrx=np.array([s in rx for s in S]);rk=np.argsort(np.argsort(-np.where(ok,v24,-1),1),1)
for nm,big,mn in(('>20M, min 15',ok&(v24>2e7),15),('>10M, min 15',ok&(v24>1e7),15),('>5M, min 15',ok&(v24>5e6),15),('30 największych',ok&(rk<30),25),('40 największych',ok&(rk<40),30),('60 największych',ok&(rk<60),40)):
    n=big.sum(1)
    for u in(.2,.25,.3):
        sz=np.where(n>=mn,((Z[24]<-.15)&big).sum(1)/np.maximum(n,1),0);t=[];nx=-1
        for i in np.flatnonzero(sz>=u):
            if i>=nx and i<T-2:t.append(i);nx=i+48
        r=[]
        for i in t:
            c=np.flatnonzero(ok[i]&jrx&(v24[i]>3e6));j=c[np.argsort(-v24[i,c])][:10];r.append(np.mean(wyj(np.full(len(j),i),j,0,.99,0,48)[0]-KO))
        r=np.array(r);y=rok[np.array(t)];print(f'{nm} próg {u:.0%}: {len(t)}x śr {r.mean():+.1%} med {np.median(r):+.1%} traf {(r>0).mean():.0%} najg {r.min():+.0%}',{int(k):(int((y==k).sum()),f'{r[y==k].mean():+.1%}') for k in sorted(set(y))})
