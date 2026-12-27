import numpy as np,pandas as pd
from scipy.stats import rankdata
X=pd.read_pickle('X.pkl');p=pd.read_pickle('p.pkl');lp=np.log(p)
X=X['2012':];lp=lp['2012':] ;rng=np.random.default_rng(1)
for h in(7,30,90,180,365):
    # zwrot ponad typowy z poprzednich 4 lat (żeby malejący z latami wzrost nie udawał przewidywania)
    f=(lp.shift(-h)-lp);out=[];nul=[]
    for c in X:
        ok=X[c].notna()&f.notna();a=rankdata(X[c][ok]);b=rankdata(f[ok]);n=len(a)
        if n<1500:continue
        a=(a-a.mean())/a.std();b=(b-b.mean())/b.std();A=np.fft.rfft(a);B=np.fft.rfft(b);cc=np.fft.irfft(A*np.conj(B),n)/n
        ic=cc[0];nn=cc[max(h,180):n-max(h,180)];out.append((c,ic,np.mean(np.abs(nn)>=abs(ic)),n));
        half=[np.corrcoef(rankdata(X[c][ok][z]),rankdata(f[ok][z]))[0,1] for z in(slice(None,n//2),slice(n//2,None))];out[-1]+=tuple(half)
    o=pd.DataFrame(out,columns='cecha IC p n I_pol II_pol'.split());o=o.sort_values('p');m=len(o);o['q']=(o.p*m/np.arange(1,m+1))[::-1].cummin()[::-1]
    print('\n== zysk za',h,'dni; cech',m,'; p<0,05:',(o.p<.05).sum(),'(przypadkiem ok.',round(m*.05,1),'); po poprawce q<0,1:',(o.q<.1).sum());print(o.head(9).round(3).to_string(index=False))
