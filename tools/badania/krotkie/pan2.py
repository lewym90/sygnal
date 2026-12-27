import sys,io,contextlib;sys.path.insert(0,'G')
with contextlib.redirect_stdout(io.StringIO()):from skan import *
zc=np.expm1(F['zmiana 1d']);big=(v30>np.log(2e7))&(wiek>14)&~POM&np.isfinite(C);n=big.sum(1)
print('monet >20M$ wg lat',{y:int(np.median(n[rok==y])) for y in range(2019,2027)})
lr1=np.log1p(np.clip(r1,-.95,10));f2=np.expm1(lr1+np.vstack([lr1[1:],np.zeros((1,len(S)))]));f1_=np.expm1(lr1)
for lim in(2e7,5e6):
    big=(v30>np.log(lim))&(wiek>14)&~POM&np.isfinite(C);n=big.sum(1)
    for pr,u in((-.15,.2),(-.15,.3),(-.2,.2)):
        sz=np.where(n>=10,((zc<pr)&big).sum(1)/np.maximum(n,1),0);t=[];nx=-1
        for i in np.flatnonzero(sz>=u):
            if i>=nx and i<T-3:t.append(i);nx=i+3
        X=[]
        for i in t:
            c=np.flatnonzero(big[i]);j=c[np.argsort(-v30[i,c])][:10];X.append((rok[i],np.nanmean(f1_[i,j])-.003,np.nanmean(f2[i,j])-.003))
        X=np.array(X);a=X[:,0]<=2022
        for nm,q in(('2019–2022 (nowe)',a),('2023–2026',~a)):
            if q.sum():print(f'>{lim/1e6:.0f}M spadek {pr:.0%} u {u:.0%} monet, zamknięcia dobowe, {nm}: epizodów {q.sum()}, po 1 dniu {X[q,1].mean():+.1%}, po 2 dniach {X[q,2].mean():+.1%} (med {np.median(X[q,2]):+.1%}), trafne {(X[q,2]>0).mean():.0%}, najgorszy {X[q,2].min():+.0%}')
        print('   po latach 2 dni',{int(y):(int((X[:,0]==y).sum()),f'{X[X[:,0]==y,2].mean():+.1%}') for y in sorted(set(X[:,0]))})
