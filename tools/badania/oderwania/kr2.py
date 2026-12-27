import sys;sys.path.insert(0,'G')
from krtest import *
print('=====')
# świat i sygnał z Binance, wykonanie i opłaty Kraken
z=np.load('G/f.npz');Ab=z['A'];o=int((t0-int(z['t0']))//D);nb=Ab.shape[1]-o
X=np.full((6,T,N),np.nan)
for j,s in enumerate(S):
    k=[i for i,q in enumerate(z['S']) if q in(s+'USDT','1000'+s+'USDT')]
    if k:X[:,:nb,j]=Ab[:,o:,k[0]][:,:T]
mm=np.isfinite(X[3]).sum(1);print('monet wspólnych',mm[[100,500,1000,1700]],'ostatni dzień sygnału',dz[nb-1])
Cb,Vb,Fbb=X[3],X[4],X[5];Ok=np.isfinite(C)&np.isfinite(Cb)
platne=np.where(np.isfinite(Fk),np.clip(Fk,-.02,.02),np.nan_to_num(Fbb));zbuduj(Fbb,platne)
vb=sma(Vb,30);kr_v=sma(V,30)
def swiat(K,mk):
    base=(np.cumsum(np.isfinite(Cb),0)>90)&(np.cumsum(np.isfinite(C),0)>35)&Ok&(kr_v>mk)&~zloz.STAB;q=np.argsort(np.argsort(-np.where(base,vb,-np.inf),1),1);return base&(q<K)
end=np.arange(T)<nb
for K,mk in((20,1e5),(30,1e5),(30,3e5),(40,1e5)):
    for nm,w in(('opłaty',FU),('siła',MO),('razem',MIX)):
        for h in(7,14):
            u=swiat(K,mk)&end[:,None];U=ls.ls(zloz.zl(u,w),u,.2,h,0);U[~end]=0;zloz.wynik(U,.0010,f'Kraken wg Binance {K} >{mk/1e6} {nm} {h}d',od=250)
