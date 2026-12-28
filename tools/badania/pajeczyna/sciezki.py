# ścieżki 13 świec po każdym wejściu łowcy (Kraken), żeby na raz sprawdzać stopy, cele i stawki; tylko dane sprzed wejścia
import sys;sys.path.insert(0,'G')
from kz2 import *
N=13
def sc(m):
    K=wez('k5',m,1);B=wez('b5',m,0);K[K[:,4]<=0]=np.nan;ile=np.isfinite(K[:,3])
    if ile.sum()<2000:return []
    C=ff(K[:,3],6);usd=np.nan_to_num(K[:,4]*K[:,3]);cv=np.cumsum(usd);v24=np.full(NB,np.nan);v24[288:]=cv[288:]-cv[:-288]
    R=rr(B[:,1],B[:,2],B[:,3]);l24=lagz(C,288);l1h=lagz(C,12);wiek=np.cumsum(ile);O=[]
    for zn in(1,-1):
        for k in(8,10,12,14,16,20,25,30,40):
            d=k*R;lv=C*(1-zn*d);hit=(K[1:,2]<lv[:-1]*.9997) if zn>0 else (K[1:,1]>lv[:-1]*1.0003);nx=0
            for i in np.flatnonzero(hit&np.isfinite(lv[:-1])&(v24[:-1]>2e5)&(d[:-1]<.7)):
                if i<nx or i+N+1>=NB:continue
                e=lv[i];p=K[i+1:i+1+N,1:4]/e-1
                if zn<0:p=-p[:,[1,0,2]]   # kolumny: najlepiej, najgorzej, zamknięcie (z punktu widzenia pozycji)
                fav=p[:,0].copy();nf=np.flatnonzero(fav[1:]>.8*d[i]+.0003);nx=i+1+(nf[0]+1 if len(nf) else N-1)
                O.append((m,i+1,zn,k,C[i],d[i],v24[i],usd[i+1],l24[i]*zn,l1h[i]*zn,wiek[i],K[i+1,0]/e-1 if zn>0 else 1-K[i+1,0]/e,p.astype(np.float32)))
    return O
if __name__=='__main__':
    import pandas as pd
    P=[m for m in [x[1] for x in json.load(open('kr/instr.json'))]+[z[0] for z in json.load(open('G/wyc_z.json'))] if glob.glob(f'b5/{m}_*.npy')];P=list(dict.fromkeys(P));print(len(P),flush=True)
    with ProcessPoolExecutor(2) as ex:R=[x for r in ex.map(sc,P,chunksize=4) for x in r]
    D=pd.DataFrame([x[:-1] for x in R],columns='m i zn K C d v24 uf l24 l1h wiek op'.split());X=np.stack([x[-1] for x in R]);o=np.argsort(D.i.values,kind='stable');D=D.iloc[o].reset_index(drop=True);D['dt']=pd.to_datetime(T0+D.i*M5,unit='ms');D['rok']=D.dt.dt.year
    D.to_pickle('G/sd.pkl');np.save('G/sd.npy',X[o]);print(len(D),D.groupby('K').size().to_dict(),X.shape)
