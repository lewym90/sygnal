import sys;sys.path.insert(0,'G')
from konto3 import *
q=z(.05)
for zl,k in((500,137.),(1000,274.),(2000,548.),(5000,1370.),(20000,5480.)):
    for ud in(.5,1.):
        o=[]
        for r in(2023,2024,2025,2026):
            a=q[pd.to_datetime(q.t,unit='s').dt.year==r];ks,dd,mm,H=konto(a,kap=k,udzial=ud,dzwignia=1000.,L=2.,vmin=5e4,maks=1e6,koszt=.005,od=f'{r}-01-01');o.append(f'{r}: {zl*ks/k:.0f} zł (spadek {dd:.0%}, najg.mies {mm.min():+.0%})')
        print(zl,'zł stawka',f'{ud:.0%}',' | '.join(o))
# od losowego startu, 30 i 90 dni, 5000 zł
for ud in(.5,1.):
    for dni in(7,30,90,365):
        w=[]
        for s in pd.date_range('2024-01-01','2026-12-26',freq='9D'):
            e=s+pd.Timedelta(days=dni)
            if e>pd.Timestamp('2026-12-27'):break
            a=q[(q.t>=s.timestamp())&(q.t<e.timestamp())];w.append(5000*(konto(a,kap=1370.,udzial=ud,dzwignia=1000.,L=2.,vmin=5e4,maks=1e6,koszt=.005,od=str(s.date()))[0]/1370 if len(a) else 1)-5000)
        w=np.array(w);print(f'stawka {ud:.0%} po {dni} dniach z 5000 zł: średnio {w.mean():+.0f} zł, mediana {np.median(w):+.0f}, najgorzej {w.min():+.0f}, 10% najsłabszych {np.quantile(w,.1):+.0f}, 10% najlepszych {np.quantile(w,.9):+.0f}, na plusie {(w>0).mean():.0%}, zero {(w==0).mean():.0%} (n {len(w)})')
