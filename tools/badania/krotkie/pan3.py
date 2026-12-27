import sys;sys.path.insert(0,'G')
from sz3 import *
# reguła do wdrożenia: co godzinę; tylko monety z Revolut X, 10 największych, bez monet upadłych z listy (†) i z nimi dla porównania
big=ok&(v24>2e7);n=big.sum(1);sz=np.where(n>=15,((Z[24]<-.15)&big).sum(1)/np.maximum(n,1),0);jrx=np.array([s in rx for s in S]);duze=np.array([s in 'BTC ETH SOL XRP BNB DOGE ADA LINK AVAX LTC TRX SUI NEAR UNI HBAR XLM BCH DOT AAVE'.split() for s in S])
for u in(.15,.2,.25,.3):
    t=[];nx=-1
    for i in np.flatnonzero(sz>=u):
        if i>=nx and i<T-2:t.append(i);nx=i+48
    t=np.array(t)
    for nm,ex,k in(('10 najw. wszystkie',np.ones(len(S),bool),10),('10 najw. z Revolut X',jrx,10),('5 najw. z Revolut X',jrx,5)):
        o=[]
        for g in(12,24,36,48,72):
            r=np.array([np.mean(wyj(np.full(k_,i),j,0,.99,0,g)[0]-KO) for i in t for c in[np.flatnonzero(big[i]&ex)] for j in[c[np.argsort(-v24[i,c])][:k]] for k_ in[len(j)]]);o.append(f'{g}h {r.mean():+.1%}/{(r>0).mean():.0%}/najg {r.min():+.0%}')
        print(f'próg {u:.0%} {nm}: epizodów {len(t)} |',' '.join(o))
    if u==.2:print('  ',[(str(d[i])[:13],f'{np.mean(wyj(np.full(10,i),(c:=np.flatnonzero(big[i]&jrx))[np.argsort(-v24[i,c])][:10],0,.99,0,48)[0]-KO):+.1%}') for i in t if (big[i]&jrx).sum()>=10])
