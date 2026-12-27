import sys;sys.path.insert(0,'G')
from cechy import *
import datetime as dt
z=np.load('G/f.npz');O,H,L,C,V,Fu=z['A'];S=z['S'];r=C/lag(C,1)-1;r=np.where((r>20)|(r<-.995),0,r);Fu=np.nan_to_num(Fu);T,N=C.shape
dz=np.array([dt.date(2020,1,1)+dt.timedelta(i) for i in range(T)]);rok=np.array([d.year for d in dz])
lr=np.log1p(np.clip(np.nan_to_num(r),-.99,20));cum=np.cumsum(lr,0);cum=np.where(np.isfinite(C),cum,np.nan)
v30=sma(V,30);wiek=np.cumsum(np.isfinite(C),0);STAB=np.array([s.startswith(('USDC','BUSD','FDUSD','BTCDOM','DEFI','XAU','XAG','PAXG','TSLA','EUR','QQQ','TQQQ','SQQQ')) for s in S])
s30=np.maximum(std(np.where(np.isfinite(C),lr,np.nan),30),.01)*np.sqrt(365)
r1=np.nan_to_num(np.vstack([r[1:],np.full((1,N),np.nan)]));f1=np.vstack([Fu[1:],np.zeros((1,N))])
def ocena(U,k=.0008,nm='',cicho=False):
    ob=np.abs(U-np.vstack([np.zeros((1,N)),U[:-1]])).sum(1);p=(U*r1).sum(1)-(U*f1).sum(1)-ob*k
    m=np.arange(T)>200;q=p[m];R=rok[m];w=np.cumprod(1+np.clip(q,-.95,None));dd=(w/np.maximum.accumulate(w)-1).min();sh=q.mean()/q.std()*np.sqrt(365)
    lata={int(y):round(float(np.prod(1+np.clip(q[R==y],-.95,None))-1),2) for y in sorted(set(R))}
    if not cicho:print(f'{nm:46} Sharpe {sh:5.2f} (do23 {q[R<=2023].mean()/q[R<=2023].std()*19.1:5.2f}, 24+ {q[R>=2024].mean()/q[R>=2024].std()*19.1:5.2f}) spadek {dd:.0%} lata {lata} obrót/d {ob[m].mean():.2f}')
    return sh,p
if __name__=='__main__':
    print('BTC trzymanie',end=' ');U=np.zeros((T,N));U[:,list(S).index('BTCUSDT')]=1;ocena(U)
    for K in(2,10,20,50,100):
        rk=np.argsort(np.argsort(-np.where((wiek>130)&~STAB&np.isfinite(C),v30,-np.inf),1),1);ok=(rk<K)&(wiek>130)&~STAB&np.isfinite(C)&(v30>1e6)
        for LL in((20,60,120),(5,10,20),(10,20,40),(60,120)):
            sg=np.nan_to_num(sum(np.sign(cum-lag(cum,l)) for l in LL)/len(LL))
            for nm,q in(('obie strony',sg),('tylko wzrost',np.maximum(sg,0)),('tylko spadek',np.minimum(sg,0))):
                if nm!='obie strony' and LL!=(20,60,120):continue
                U=np.where(ok,q*np.minimum(.2/s30,1),0)/max(1,K)*np.sqrt(K)*.7 if K>2 else np.where(ok,q*np.minimum(.2/s30,2),0)/1.41
                g=np.abs(U).sum(1,keepdims=True);U=U/np.maximum(g/2,1);ocena(U,nm=f'{K} monet {LL} {nm}')
