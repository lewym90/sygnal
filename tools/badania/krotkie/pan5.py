import sys,io,contextlib;sys.path.insert(0,'G')
with contextlib.redirect_stdout(io.StringIO()):from skan import *
zc=np.expm1(F['zmiana 1d']);O_=(V>1e6)&(wiek>14)&~POM&np.isfinite(C);rk=np.argsort(np.argsort(-np.where(O_,V,-1),1),1);big=O_&(rk<40);n=big.sum(1);lr1=np.log1p(np.clip(r1,-.95,10));f2=np.expm1(lr1+np.vstack([lr1[1:],np.zeros((1,len(S)))]))
sz=np.where(n>=30,((zc<-.15)&big).sum(1)/np.maximum(n,1),0);t=[];nx=-1
for i in np.flatnonzero(sz>=.25):
    if i>=nx and i<T-3:t.append(i);nx=i+3
r=np.array([np.nanmean(f2[i,np.argsort(-np.where(big[i],V[i],-1))[:10]])-.003 for i in t]);y=rok[t];a=y<=2022
print('2019–2022:',a.sum(),f'śr {r[a].mean():+.1%} med {np.median(r[a]):+.1%} traf {(r[a]>0).mean():.0%} najg {r[a].min():+.0%}',{int(k):(int((y==k).sum()),f'{r[y==k].mean():+.1%}') for k in sorted(set(y))})
