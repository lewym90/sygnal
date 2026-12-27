import sys;sys.path.insert(0,'G')
from sz3 import *
big=ok&(v24>2e7);n=big.sum(1)
R=[]
for pr in(-.1,-.15,-.2):
    sz=np.where(n>20,((Z[24]<pr)&big).sum(1)/np.maximum(n,1),0)
    for udz in(.1,.2,.3,.5):
        t=[];nx=-1
        for i in np.flatnonzero(sz>=udz):
            if i>=nx and i<T-2:t.append(i);nx=i+72
        if len(t)<8:continue
        t=np.array(t)
        for kosz in('BTC+ETH','10 największych','5 najmocniej spadłych'):
            for g in(6,24,48,72):
                r=[]
                for i in t:
                    if kosz=='BTC+ETH':j=[b,list(S).index('ETH')]
                    else:
                        c=np.flatnonzero(big[i]);j=c[np.argsort(-v24[i,c])][:10] if kosz[0]=='1' else c[np.argsort(Z[24][i,c])][:5]
                    r.append(np.mean(wyj(np.full(len(j),i),np.array(j),0,.99,0,g)[0]-KO))
                r=np.array(r);y=rok[t];R.append((pr,udz,kosz,g,len(t),r.mean(),np.median(r),(r>0).mean(),r[y<=2024].mean(),r[y>=2025].mean() if (y>=2025).any() else np.nan,(y>=2025).sum(),r.min()))
D=pd.DataFrame(R,columns='spadek udzial koszyk godz epizodow sr med traf do24 od25 n25 najg'.split());pd.set_option('display.width',200)
print('wariantów',len(D),'oba okresy na plusie',((D.do24>0)&(D.od25>0)).sum());print(D[(D.godz.isin([24,48]))].round(3).to_string(index=False))
