import json,numpy as np,pandas as pd,glob,warnings;warnings.filterwarnings('ignore')
d=pd.DataFrame(json.load(open('cm.json'))['data']);d['t']=pd.to_datetime(d.time.str[:10]);d=d.set_index('t');d=d[[c for c in d if c not in('asset','time') and 'status' not in c]].astype(float)
bn=json.load(open('../all/BTC.json'))
p=d.PriceUSD.copy()
import urllib.request
k=json.load(urllib.request.urlopen('https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=1000'))
kd=pd.Series({pd.Timestamp(x[0],unit='ms'):float(x[4]) for x in k});last=kd.index[-1]
if last>p.index[-1]:d.loc[last]=np.nan;p.loc[last]=kd.iloc[-1]
d['PriceUSD']=p;d=d[p.first_valid_index():];p=d.PriceUSD;lp=np.log(p);r=lp.diff()
for c in d:
    if c!='PriceUSD':d[c]=d[c].ffill(limit=5)
F={}
sma=lambda s,n:s.rolling(n).mean();ema=lambda s,n:s.ewm(span=n,adjust=False,min_periods=n).mean()
def rsi(s,n):
    x=s.diff();u=x.clip(lower=0).ewm(alpha=1/n,min_periods=n).mean();v=(-x.clip(upper=0)).ewm(alpha=1/n,min_periods=n).mean();return 100-100/(1+u/v)
for n in(50,100,200,365,730,1400):F[f'cena/SMA{n}']=p/sma(p,n)
F['cena/EMA200']=p/ema(p,200)
F['spadek od rekordu']=p/p.cummax();F['spadek od szczytu 1r']=p/p.rolling(365).max();F['nad dołkiem 90d']=p/p.rolling(90).min();F['nad dołkiem 1r']=p/p.rolling(365).min()
ath=p.cummax();F['dni od rekordu']=pd.Series([(i-j).days for i,j in zip(p.index,p.index.to_series().where(p==ath).ffill())],p.index)
for n in(14,30,90):F[f'RSI{n}']=rsi(p,n)
F['RSI tyg']=rsi(p,98)
for n in(7,14,30,60,90,180,365):F[f'zmiana {n}d']=lp.diff(n)
F['zmienność 30d']=r.rolling(30).std();F['zmienność 30/180']=r.rolling(30).std()/r.rolling(180).std();F['skośność 60d']=r.rolling(60).skew();F['najgorszy dzień 30d']=r.rolling(30).min()
F['Bollinger 20']=(p-sma(p,20))/p.rolling(20).std();F['MACD']=(ema(p,12)-ema(p,26))/p;F['trend spadku (nachyl. SMA200)']=sma(p,200).pct_change(20)
F['MVRV']=d.CapMVRVCur;F['MVRV/śr 1r']=d.CapMVRVCur/sma(d.CapMVRVCur,365);rc=d.CapMrktCurUSD/d.CapMVRVCur;F['MVRV-Z']=(d.CapMrktCurUSD-rc)/d.CapMrktCurUSD.expanding(200).std()
F['zmiana ceny zakupu 30d']=rc.pct_change(30)
F['Puell']=d.IssTotUSD/sma(d.IssTotUSD,365);h=d.HashRate;F['hash 30/60']=sma(h,30)/sma(h,60);F['hash zmiana 90d']=np.log(sma(h,7)).diff(90);F['cena/hash']=lp-np.log(sma(h,30))-(lp-np.log(sma(h,30))).rolling(730).mean()
F['aktywne adresy 30/365']=sma(d.AdrActCnt,30)/sma(d.AdrActCnt,365);F['NVT']=np.log(d.CapMrktCurUSD/sma(d.TxTfrCnt,90)/1);F['Metcalfe']=np.log(d.CapMrktCurUSD)-1.5*np.log(sma(d.AdrActCnt,30));F['Metcalfe/2l']=F['Metcalfe']-sma(F['Metcalfe'],730)
fl=(d.FlowInExUSD-d.FlowOutExUSD)/d.CapMrktCurUSD;F['wpływy na giełdy 30d']=fl.rolling(30).sum();F['wpływy brutto 7/90']=sma(d.FlowInExUSD,7)/sma(d.FlowInExUSD,90);F['zapas giełd 30d']=d.SplyExNtv.pct_change(30);F['zapas giełd 90d']=d.SplyExNtv.pct_change(90)
fe=d.FeeTotNtv;F['opłaty 30/365']=sma(fe,30)/sma(fe,365);F['transakcje 30/365']=sma(d.TxCnt,30)/sma(d.TxCnt,365)
g=pd.Series({pd.Timestamp(int(x['timestamp']),unit='s').normalize():float(x['value']) for x in json.load(open('fng.json'))['data']}).sort_index();g=g[~g.index.duplicated()].reindex(p.index).ffill(limit=3);F['Strach i chciwość']=g;F['Strach 30d']=sma(g,30)
s=pd.Series({pd.Timestamp(int(x['date']),unit='s').normalize():x['totalCirculatingUSD'].get('peggedUSD',0) for x in json.load(open('st.json'))}).sort_index();s=s[s>1e9].reindex(p.index).ffill(limit=5)
for n in(30,90):F[f'stablecoiny {n}d']=np.log(s).diff(n)
F['BTC/stablecoiny']=np.log(d.CapMrktCurUSD/s)
Y={}
for n in('EIXIC','DXYNYB','EVIX','ETNX','GCDF','EGSPC','HYG'):
    try:
        x=json.load(open(f'y_{n}.json'))['chart']['result'][0];z=pd.Series(x['indicators']['quote'][0]['close'],pd.to_datetime(x['timestamp'],unit='s').normalize());z=z[~z.index.duplicated()].dropna();Y[n]=z.reindex(p.index.union(z.index)).ffill(limit=5).reindex(p.index).shift(1)
    except Exception as e:print('brak',n,e)
for n,z in Y.items():
    if n in('EVIX','ETNX'):F[n]=z;F[n+' zm 60d']=z.diff(60)
    else:F[n+' zm 60d']=np.log(z).diff(60);F[n+'/SMA200']=z/sma(z,200)
hv=pd.to_datetime(['2009-01-03','2012-11-28','2016-07-09','2020-05-11','2024-04-20']);F['dni od halvingu']=pd.Series([(i-hv[hv<=i][-1]).days for i in p.index],p.index)
F['cykl 4-letni (sin)']=np.sin(F['dni od halvingu']/1430*2*np.pi);F['cykl 4-letni (cos)']=np.cos(F['dni od halvingu']/1430*2*np.pi);F['miesiąc: lis-kwi']=pd.Series(p.index.month.isin([11,12,1,2,3,4]).astype(float),p.index)
# prawo potęgowe liczone tylko z przeszłości
x=np.log((p.index-pd.Timestamp('2009-01-03')).days.values);y=lp.values;n=np.arange(1,len(x)+1);cs=np.cumsum
sx,sy,sxx,sxy=cs(x),cs(y),cs(x*x),cs(x*y);b=(n*sxy-sx*sy)/(n*sxx-sx**2+1e-12);a=(sy-b*sx)/n;F['prawo potęgowe']=pd.Series(y-a-b*x,p.index).where(n>400)
# własne
F['WŁASNY kapitulacja']=(-r.clip(upper=0)).rolling(30).sum()/r.abs().rolling(365).mean()/30
F['WŁASNY wyczerpanie']=r.rolling(10).std()/r.rolling(60).std()*np.sign(p/p.rolling(60).min()-1.05)
F['WŁASNY ból']=pd.concat([(lp-lp.shift(k)).clip(upper=0) for k in range(10,361,10)],axis=1).mean(axis=1).where(lp.shift(360).notna())
F['WŁASNY odsprzedaż']=F['MVRV']*(p/p.rolling(90).min())
X=pd.DataFrame(F).replace([np.inf,-np.inf],np.nan)
X.to_pickle('X.pkl');p.to_pickle('p.pkl')
if __name__=='__main__':print(X.shape,p.index[0],p.index[-1]);print(X.iloc[-1].to_string())
