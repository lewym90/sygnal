import sys;sys.path.insert(0,'G')
import io,contextlib
with contextlib.redirect_stdout(io.StringIO()):from skan import *
N_=len(S);ran=np.argsort(np.argsort(-np.where((v30>np.log(3e6))&(wiek>60)&~POM&np.isfinite(C),v30,-np.inf),1),1)
z7=np.expm1(F['zmiana 7d']);z3=np.expm1(F['zmiana 3d'])
def sym(sig,H_,mx,koszt=.002,ucz=None,nm='',prior=None):
    W=np.zeros((T,N_));kon=np.full(N_,-1)
    for t in range(200,T-1):
        trz=kon>t;kon[~trz]=-1;w=mx-trz.sum()
        if w>0:
            k=np.flatnonzero(sig[t]&~trz)
            if len(k):
                k=k[np.argsort((prior if prior is not None else z7)[t,k])][:w];kon[k]=t+H_
        W[t]=(kon>t)/mx
    ob=np.abs(W-np.vstack([np.zeros((1,N_)),W[:-1]])).sum(1);p=(W*r1).sum(1)-ob*koszt;m=(rok>=2020);q=p[m];w=np.cumprod(1+np.clip(q,-.9,None))
    print(f'{nm:52} rok {np.log(w[-1])/len(q)*365:+.0%} Sharpe {q.mean()/q.std()*19.1:.2f} spadek {(w/np.maximum.accumulate(w)-1).min():.0%} zajęte {W[m].sum(1).mean():.0%} lata',{int(y):round(float(np.prod(1+np.clip(q[rok[m]==y],-.9,None))-1),2) for y in range(2020,2027)});return p
for K in(20,50,150):
    ok=(ran<K)&(v30>np.log(3e6))&(wiek>60)&~POM&np.isfinite(C)
    for pr,zz,H_ in((-.2,z7,7),(-.3,z7,7),(-.3,z7,3),(-.4,z7,7),(-.2,z3,3),(-.3,z3,3),(-.3,z3,7)):
        sym(ok&(zz<pr),H_,10,nm=f'{K} największych, spadek {pr:.0%} w {7 if zz is z7 else 3}d, trzymaj {H_}d')
ok=(ran<50)&(v30>np.log(3e6))&(wiek>60)&~POM&np.isfinite(C);bt7=z7[:,[b]]
sym(ok&(z7<-.25)&(bt7<-.1),7,10,nm='50, -25% i BTC -10% w tydzień (panika rynku)');sym(ok&(z7<-.25)&(bt7>-.05),7,10,nm='50, -25% sama z siebie (BTC > -5%)')
