import wyj,io,contextlib,json,numpy as np,pandas as pd
from wyj import *
s=pd.Series({pd.Timestamp(int(x['date']),unit='s').normalize():x['totalCirculatingUSD'].get('peggedUSD',0) for x in json.load(open('st.json'))}).sort_index();s=s[s>1e9].reindex(D.index).ffill();dop=(s/s.shift(30)>1)|s.shift(30).isna();dop=dop.shift(1).fillna(True).values
rc=(D.p/D.mv).values;live=np.r_[np.nan,c[1:]/rc[:-1]]
for nm,M,Sg in(('jak w teście',wyj.mv,D.sig.values),('cena teraz < średnia',live,D.sig.values),('to + dolary w sygnale',live,D.sig.values&dop)):
    wyj.mv=M;wyj.S=Sg;print(nm)
    for od in('2015-01-01','2018-01-01','2022-01-01'):
        a=gra(0,'pod EMA50 i EMA20<EMA50',od);b=gra(1,'pod EMA50 i EMA20<EMA50',od);print('  ',od,f'sygnał {a[0]:+.0%} spadek {a[1]:.0%} | dołek+sygnał {b[0]:+.0%} spadek {b[1]:.0%}')
