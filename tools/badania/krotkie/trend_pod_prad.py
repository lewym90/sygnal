import json,urllib.request,numpy as np,itertools
def kl(s):
    o=[];t=1502928000000
    while True:
        r=json.loads(urllib.request.urlopen(f'https://data-api.binance.vision/api/v3/klines?symbol={s}USDT&interval=1d&limit=1000&startTime={t}',timeout=30).read())
        o+=r
        if len(r)<1000:break
        t=r[-1][0]+1
    return np.array([[x[0],float(x[4])] for x in o[:-1]])
D={s:kl(s) for s in('BTC','ETH')}
import datetime as dt
for s,z in D.items():
    c=z[:,1];n=len(c);y=np.array([dt.datetime.utcfromtimestamp(t/1000).year for t in z[:,0]])
    sg=np.stack([np.r_[np.zeros(L),np.sign(c[L:]-c[:-L])] for L in(14,28,60)],1);r=np.r_[c[1:]/c[:-1]-1,0]
    print(s,'teraz',sg[-1],c[-1])
    for st in itertools.product((1,-1),repeat=3):
        m=(sg==st).all(1);m[:60]=0;m[-1]=0
        a=r[m];b=r[m&(y>=2022)]
        print(st,'dni',m.sum(),f'nast. dzień śr {a.mean()*100:+.2f}% (od 2022: {b.mean()*100:+.2f}%, {len(b)} dni) t={a.mean()/a.std()*np.sqrt(len(a)):+.1f}')
    def konto(w,od=60):
        w=np.array(w,float);zm=np.r_[0,np.abs(np.diff(w))];p=w*r-zm*0.0006;return p
    k=sg.sum(1)/3
    W={'jak jest':k,'bez gry na spadek przy (+,-,-)':np.where((sg==(1,-1,-1)).all(1),0,k),'spadek tylko gdy wszystkie 3':np.where((k<0)&(k>-1),0,k),'pełna stawka tylko 3/3':np.where(abs(k)==1,k,0),'tylko wzrost':np.maximum(k,0)}
    for nm,w in W.items():
        p=konto(w);p[:60]=0
        e=np.cumprod(1+p);dd=(e/np.maximum.accumulate(e)-1).min()
        print(f'  {nm:34s} Sharpe {p[60:].mean()/p[60:].std()*365**.5:.2f} spadek {dd:.0%}',{int(q):f'{(np.prod(1+p[y==q])-1)*100:+.0f}%' for q in range(2019,2027)})
print('=== Duet: 20/60/120 i zmienność')
for s,z in D.items():
    c=z[:,1];y=np.array([dt.datetime.utcfromtimestamp(t/1000).year for t in z[:,0]]);r=np.r_[c[1:]/c[:-1]-1,0];rr=np.r_[0,c[1:]/c[:-1]-1]
    sg=np.stack([np.r_[np.zeros(L),np.sign(c[L:]-c[:-L])] for L in(20,60,120)],1);k=sg.sum(1)/3
    vol=np.array([np.nan if i<60 else rr[i-59:i+1].std()*365**.5 for i in range(len(c))]);w=np.clip(k*.2/vol,-2,2);w[:120]=0
    s14=np.r_[np.zeros(14),np.sign(c[14:]-c[:-14])]
    print(s,'teraz',sg[-1],'14 dni',s14[-1],round(w[-1],3))
    for nm,x in {'jak jest':w,'bez spadku gdy 14 dni rośnie':np.where((w<0)&(s14>0),0,w),'bez spadku gdy 20 dni rośnie':np.where((w<0)&(sg[:,0]>0),0,w),'tylko wzrost':np.maximum(w,0)}.items():
        p=x*r-np.r_[0,abs(np.diff(x))]*.0006;p[:120]=0;e=np.cumprod(1+p);print(f'  {nm:32s} Sharpe {p[120:].mean()/p[120:].std()*365**.5:.2f} spadek {(e/np.maximum.accumulate(e)-1).min():.0%}',{int(q):f'{(np.prod(1+p[y==q])-1)*100:+.0f}%' for q in range(2019,2027)})
print('=== portfel BTC+ETH po połowie, bot Trend')
n=min(len(D['BTC']),len(D['ETH']));P={}
for od,do in((2018,2026),(2022,2026)):
  for nm in('jak jest','bez spadku gdy 14 dni rośnie','tylko wzrost'):
    q=0
    for s in D:
        c=D[s][-n:,1];r=np.r_[c[1:]/c[:-1]-1,0];sg=np.stack([np.r_[np.zeros(L),np.sign(c[L:]-c[:-L])] for L in(14,28,60)],1);k=sg.sum(1)/3
        if nm[0]=='b':k=np.where((k<0)&(sg[:,0]>0),0,k)
        if nm[0]=='t':k=np.maximum(k,0)
        k=k.copy();k[:60]=0;q=q+.5*(k*r-np.r_[0,abs(np.diff(k))]*.0006)
    y=np.array([dt.datetime.utcfromtimestamp(t/1000).year for t in D['BTC'][-n:,0]]);m=(y>=od);p=q[m];e=np.cumprod(1+p);print(od,nm,f'Sharpe {p.mean()/p.std()*365**.5:.2f} rocznie {(e[-1]**(365/len(p))-1):+.0%} mies. {(e[-1]**(30.4/len(p))-1):+.1%} spadek {(e/np.maximum.accumulate(e)-1).min():.0%}')
