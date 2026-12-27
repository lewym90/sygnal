import sys;sys.path.insert(0,'G')
from cechy import *
O,H,L,C,V,S,r=wczyt();b=list(S).index('BTC');F=cechy(O,H,L,C,V,r,b);T=len(C);import datetime as dt
dz=np.array([dt.date(2019,1,1)+dt.timedelta(i) for i in range(T)]);rok=np.array([d.year for d in dz]);e=ema(C[:,[b]],200)[:,0];bessa=C[:,b]<e
POM=np.array([s.rstrip('†') in('USDC','FDUSD','TUSD','DAI','EUR','GBP','PAXG','XAUT','BUSD','USDP','UST','USTC','SUSD','AEUR','USD1','USDE','XUSD','EURI','RLUSD','PYUSD','BFUSD','WBTC','WBETH','BNSOL','PAX','USDS','AUD','TRY','LUNA') or s.rstrip('†').endswith(('UP','DOWN','BULL','BEAR')) for s in S])
v30=F['wielkość obrotu'];wiek=F['wiek'];r1=np.vstack([r[1:],np.full((1,len(S)),np.nan)])
# moneta znika z giełdy: ostatni dzień liczony jako strata 0 dalej, bo sprzedajemy po ostatniej cenie
r1=np.nan_to_num(r1)
np.savez('G/pom.npz',POM=POM)
def port(x,ok,K,H_,koszt,znak=1):
    """co dzień 1/H portfela w K najwyższych; zwraca dzienny wynik netto"""
    z=np.where(ok&np.isfinite(x),znak*x,-np.inf);T,N=z.shape;W=np.zeros((T,N));ilu=np.isfinite(z).sum(1)
    top=np.argpartition(-z,K,axis=1)[:,:K]
    for i in range(T):
        if ilu[i]>=3*K:W[i,top[i]]=1/K
    U=sum(np.vstack([np.zeros((h,N)),W[:T-h]]) for h in range(H_))/H_
    ob=np.abs(U-np.vstack([np.zeros((1,N)),U[:-1]])).sum(1);return (U*r1).sum(1)-ob*koszt,ob,U
if __name__=='__main__':
    okA=(v30>np.log(3e6))&(wiek>60)&~POM&np.isfinite(C)
    ran=np.argsort(np.argsort(-np.where(okA,v30,-np.inf),1),1);uni={'50 największych':okA&(ran<50),'wszystkie >3 mln $':okA}
    ucz=(rok<=2023)&(np.arange(T)>200);W=[]
    for un,ok in uni.items():
        ryn=np.where(ok,r1,0).sum(1)/np.maximum(ok.sum(1),1)
        for n,x in F.items():
            for zn in(1,-1):
                for h in(1,3,7,14):
                    p,ob,_=port(x,ok,5,h,.002,zn);g=lambda m:np.mean(np.log1p(np.clip(p[m],-.9,None)))*365;t=lambda m:p[m].mean()/p[m].std()*np.sqrt(m.sum())
                    W.append((un,n,zn,h,g(ucz&bessa),t(ucz&bessa),g(ucz&~bessa),g((rok>=2024)&bessa),t((rok>=2024)&bessa),g((rok>=2024)&~bessa),np.mean((p-ryn)[ucz])*365,(p-ryn)[ucz].mean()/(p-ryn)[ucz].std()*np.sqrt(ucz.sum()),(p-ryn)[rok>=2024].mean()/(p-ryn)[rok>=2024].std()*np.sqrt((rok>=2024).sum())))
        print(un,'śr. moneta: bessa do 2023',round(np.log1p(ryn[ucz&bessa]).mean()*365,2),'bessa 2024+',round(np.log1p(ryn[(rok>=2024)&bessa]).mean()*365,2),'dni bessy',(ucz&bessa).sum(),((rok>=2024)&bessa).sum())
    import pandas as pd;D=pd.DataFrame(W,columns='swiat cecha znak H bes_ucz t_bes hos_ucz bes_24 t_bes24 hos_24 przew t_przew t_przew24'.split());D.to_pickle('G/skan.pkl');pd.set_option('display.width',220)
    print('prób',len(D));print('NAJLEPSZE W BESSIE (wybrane do 2023), obok lata 2024+');print(D.sort_values('t_bes',ascending=False).head(25).round(2).to_string(index=False))
    print('NAJLEPSZA PRZEWAGA NAD RYNKIEM do 2023');print(D.sort_values('t_przew',ascending=False).head(20).round(2).to_string(index=False))
    for a,c in(('t_bes','t_bes24'),('t_przew','t_przew24')):print('zgodność rankingu okresów',a,round(D[[a,c]].corr('spearman').iloc[0,1],2))
