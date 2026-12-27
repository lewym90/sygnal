import sys;sys.path.insert(0,'G')
from trend import *
import trend,pandas as pd
b=list(S).index('BTCUSDT');F=cechy(O,H,L,C,V,r,b)
for n in(1,3,7,30):F[f'opłata za trzymanie {n}d']=sma(np.where(np.isfinite(C),Fu,np.nan),n)
ok0=(wiek>90)&~STAB&np.isfinite(C)
def ls(x,uni,q,h,k,wol=True,beta=True):
    z=np.where(uni&np.isfinite(x),x,np.nan);n=np.isfinite(z).sum(1,keepdims=True);rk=np.argsort(np.argsort(np.where(np.isfinite(z),z,np.inf),1),1).astype(float);rk=np.where(np.isfinite(z),(rk+.5)/n,np.nan)
    Lg=(rk>1-q)*1.;Sh=(rk<q)*1.
    if wol:Lg=np.nan_to_num(Lg/s30);Sh=np.nan_to_num(Sh/s30)
    Lg/=np.maximum(Lg.sum(1,keepdims=True),1e-9);Sh/=np.maximum(Sh.sum(1,keepdims=True),1e-9);W=np.where(n>=20,np.nan_to_num(Lg)-np.nan_to_num(Sh),0)*.5
    if beta: # wyzeruj wrażliwość na BTC pozycją w BTC
        W=W.copy();W[:,b]-=np.nansum(W*np.clip(np.nan_to_num(F['beta']),0,2.5),1)
    return sum(np.vstack([np.zeros((j,N)),W[:T-j]]) for j in range(h))/h
if __name__=='__main__':
    R=[];P={}
    for un,(K,k) in {'30':(30,.0008),'100':(100,.0012),'200':(200,.0015)}.items():
        rkv=np.argsort(np.argsort(-np.where(ok0,v30,-np.inf),1),1);uni=ok0&(rkv<K)&(v30>2e6)
        for n,x in F.items():
            for h in(1,3,7,14):
                U=ls(x,uni,.2,h,k);ob=np.abs(U-np.vstack([np.zeros((1,N)),U[:-1]])).sum(1);br=(U*r1).sum(1)-(U*f1).sum(1)
                for zn in(1,-1):
                    p=zn*br-ob*k;m=np.arange(T)>200;a=m&(rok<=2023);c=m&(rok>=2024);sh=lambda q:p[q].mean()/p[q].std()*19.1
                    R.append((un,n,zn,h,sh(a),sh(c),p[a].mean()*365,p[c].mean()*365,ob[m].mean()));P[(un,n,zn,h)]=p
    D=pd.DataFrame(R,columns='monet cecha znak H Sh_do23 Sh_24 zysk_do23 zysk_24 obrot'.split());pd.set_option('display.width',200);D.to_pickle('G/ls.pkl');import pickle;pickle.dump(P,open('G/lsP.pkl','wb'))
    print('prób',len(D),'zgodność okresów',round(D[['Sh_do23','Sh_24']].corr('spearman').iloc[0,1],2));print(D.sort_values('Sh_do23',ascending=False).head(30).round(2).to_string(index=False))
    x=D.sort_values('Sh_do23',ascending=False).head(40);print('40 najlepszych do 2023: potem mediana Sharpe',round(x.Sh_24.median(),2),'na plusie',(x.Sh_24>0).mean())
    print('najlepsze 24+ dla orientacji');print(D.sort_values('Sh_24',ascending=False).head(12).round(2).to_string(index=False))
