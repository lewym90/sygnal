import sys;sys.path.insert(0,'G')
from szyb import *
rx=set(__import__('json').load(open('G/rx.json')))
def konto(I,J,r,g,m=5,nm='',kol=None,zn=1,pok=True,prz=0):
    o=np.lexsort((kol if kol is not None else np.zeros(len(I)),I));akt=[];eq=np.zeros(T);n=0;R=[];X=[];cs=np.zeros(T)
    for e in o:
        i,j=I[e],J[e];akt=[a for a in akt if a[0]>i]
        if len(akt)>=m or any(a[1]==j for a in akt):continue
        k=min(int(g[e]),T-1-i);akt.append((i+k,j));R.append(r[e]);X.append(e)
        # wycena co godzinę, żeby spadek był prawdziwy
        p=zn*(C[i:i+k+1,j]/C[i,j]-1);p=pd.Series(p).ffill().values.copy();p[-1]=r[e];eq[i+1:i+k+1]+=np.diff(p)/m
    # zysk dzienny
    q=pd.Series(eq,d).resample('1D').sum()['2023-02-01':];w=(1+q.clip(lower=-.95)).cumprod();R=np.array(R)
    if pok:print(f'{nm:58} {len(R)/len(q):4.2f}/d śr {R.mean():+.2%} traf {(R>0).mean():.0%} Sh {q.mean()/q.std()*19.1:4.1f} spadek {(w/w.cummax()-1).min():.0%} lata',{int(y):f'{(1+x).prod()-1:+.0%}' for y,x in q.groupby(q.index.year)},f'najgorsza {R.min():.0%}')
    return q,np.array(X)
if __name__=='__main__':
    jrx=np.array([s in rx for s in S])
    for pr in(-.12,-.15,-.2,-.25):
        for un,lim,ex in(('wszystkie >3M',3e6,True),('duże >20M',2e7,True),('na Revolut X >20M',2e7,jrx)):
            I,J=zdarz((Z[24]<pr)&ok&(v24>lim)&ex,24)
            for cel,g in((.15,48),(0,24)):
                r,gg=wyj(I,J,cel,.99,0,g);q,x=konto(I,J,r-KO,gg,5,f'spadek {pr:.0%}/24h {un}, cel {cel}, do {g}h',kol=Z[24][I,J])
    I,J=zdarz((Z[24]<-.2)&ok&(v24>2e7),24);r,gg=wyj(I,J,.15,.99,0,48);r=r-KO;D_=pd.to_datetime(d[I]).date;x=pd.DataFrame(dict(d=D_,r=r)).groupby('d').r.agg(['mean','size','sum']);print('dni ze zdarzeniami',len(x),'dni z plusem',(x['mean']>0).mean().round(2),'średnia dnia',x['mean'].mean().round(4),'top dni',x.sort_values('size').tail(5).round(3).to_dict('index'));z=x['mean'].sort_values();print('średnia dni bez 5 najlepszych',z[:-5].mean().round(4),'t-stat po dniach',(x['mean'].mean()/x['mean'].std()*len(x)**.5).round(2))
