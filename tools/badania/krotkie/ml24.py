import sys;sys.path.insert(0,'G')
from sz3 import *
from sklearn.ensemble import HistGradientBoostingRegressor
import json
lim=2e7;U_=ok&(v24>lim);lr=np.log1p(np.clip(np.nan_to_num(Z[1]),-.9,5))
st=lambda k:np.sqrt(np.maximum(su(lr*lr,k)/k,0));s24,s168=st(24),st(168);Z[12]=lg(12);Z[720]=lg(720);Z[8]=lg(8)
hi=lambda k:C/pd.DataFrame(H).rolling(k,min_periods=k//2).max().values-1;lo=lambda k:C/pd.DataFrame(L).rolling(k,min_periods=k//2).min().values-1
FT=[Z[k] for k in(1,4,8,12,24,72,168,720)]+[Z[k]-Z[k][:,[b]] for k in(4,24,168)]+[s24,s24/s168,np.log(v24),v24/v7,V*24/np.maximum(v24,1),hi(24),hi(168),hi(720),lo(24),lo(168)]
n=np.maximum(U_.sum(1),1);szer=lambda k,p:np.where(U_,Z[k]<p,0).sum(1)/n
Mk=[Z[k][:,b] for k in(1,4,24,72,168,720)]+[s24[:,b],s168[:,b],szer(24,-.1),szer(24,-.15),szer(24,0),szer(4,-.05),(C[:,b]/e-1),d.hour.values,d.dayofweek.values]
Mk=np.stack(Mk,1).astype(np.float32);co=np.arange(T)%4==0;I,J=np.nonzero(U_&co[:,None]);k=(I>800);I,J=I[k],J[k];X=np.hstack([np.stack([f[I,J] for f in FT],1),Mk[I]]).astype(np.float32);print('przykładów',len(I),'cech',X.shape[1])
for g in(24,48):
    r=wyj(I,J,0,.99,0,g)[0]-KO;y=np.clip(r,-.25,.25);p=np.full(len(I),np.nan)
    for a in range(24*365,T,24*90):
        tr=np.flatnonzero(I<a-g-2);te=np.flatnonzero((I>=a)&(I<a+24*90))
        if not len(te):continue
        p[te]=np.mean([HistGradientBoostingRegressor(max_depth=4,learning_rate=.03,max_iter=150,min_samples_leaf=1500,l2_regularization=50,max_features=.4,random_state=q).fit(X[tr],y[tr]).predict(X[te]) for q in range(2)],0)
    m=np.isfinite(p);q=pd.qcut(p[m],10,labels=False,duplicates='drop');print(f'\n{g}h: wynik netto wg dziesiątych części prognozy (od najgorszej):',[f'{r[m][q==k].mean():+.2%}' for k in range(q.max()+1)])
    # tylko wybór monety, bez wyczucia rynku
    for pr in(.005,.01,.02,.03):
        w=m&(p>pr)
        if w.sum()>50:konto(I[w],J[w],r[w],np.full(w.sum(),g),5,f'{g}h prognoza>{pr:.1%}, 5 miejsc',kol=-p[w]);dn=pd.Series(r[w]).groupby(I[w]//24).mean();print('    dni z sygnałem',len(dn),'na plusie',(dn>0).mean().round(2),'średnia dnia',dn.mean().round(4),'bez 5 najlepszych',dn.sort_values()[:-5].mean().round(4))
