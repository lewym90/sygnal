import re,numpy as np,pandas as pd,warnings;warnings.filterwarnings('ignore')
src=open('oos.py').read().split('g3=')[0];exec(src)
M.pop('boosting')
for h,krok in((30,240),(90,240),(180,240)):
    f=lp.shift(-h)-lp;y=(f>0).astype(int);Q=[];I=[];B=[]
    for a in pd.date_range('2016-01-01',X.index[-1],freq=f'{krok}D'):
        te=(X.index>=a)&(X.index<a+pd.Timedelta(f'{krok}D'))&f.notna();tr=(X.index<a-pd.Timedelta(days=h))&f.notna()
        if te.sum()==0:continue
        Q.append(np.mean([m().fit(X[tr],y[tr]).predict_proba(X[te])[:,1] for m in M.values()],0));I.append(X.index[te]);B.append(np.full(te.sum(),y[tr].mean()))
    I=I[0].append(I[1:]);q=pd.Series(np.concatenate(Q),I);yy=y[I];ff=f[I];ok=(q>.5)==yy
    # próba losowa: te same prognozy przesunięte w czasie (zachowuje ich "ciągi")
    n=len(q);obs=ok.mean();z=np.array([((np.roll(q.values,s)>.5)==yy.values).mean() for s in range(max(h,120),n-max(h,120),7)])
    print(f'\n{h} dni: trafność {obs:.1%}, zawsze "wzrośnie" {yy.mean():.1%}, przypadkowe przesunięcia śr. {z.mean():.1%}, szansa przypadku {np.mean(z>=obs):.2f}')
    print('  wg lat trafność / zawsze wzrośnie:',{int(k):(round(ok[I.year==k].mean(),2),round(yy[I.year==k].mean(),2)) for k in sorted(set(I.year))})
    st=ff.iloc[::h];sq=q.iloc[::h];print('  okna bez nakładania:',len(st),'trafnych',f'{((sq>.5)==(st>0)).mean():.0%}','| śr. zysk gdy model mówi wzrost',f'{(np.exp(ff[q>.5])-1).mean():+.0%}','gdy spadek',f'{(np.exp(ff[q<=.5])-1).mean():+.0%}')
