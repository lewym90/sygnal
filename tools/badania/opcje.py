import json,datetime as D,numpy as np
from scipy.stats import norm
o=json.load(open('opt.json'))['result'];now=D.datetime(2026,12,27,18);E={}
for x in o:
    _,e,k,c=x['instrument_name'].split('-');t=D.datetime.strptime(e,'%d%b%y')+D.timedelta(hours=8);T=(t-now).total_seconds()/31557600
    if x.get('mark_iv') and x['open_interest']>0:E.setdefault((t,T),{}).setdefault(float(k),[]).append((x['mark_iv'],x['underlying_price'],c))
PLN=206824/49957
for (t,T),m in sorted(E.items()):
    if T<.05:continue
    K=np.array(sorted(m));F=np.mean([v[1] for k in K for v in m[k]]);iv=np.array([np.mean([v[0] for v in m[k] if (v[2]=='C')==(k>=F)] or [v[0] for v in m[k]]) for k in K])/100
    if len(K)<8:continue
    co=np.polyfit(np.log(K/F),iv,3 if len(K)>12 else 2,w=np.exp(-2*np.abs(np.log(K/F))));lo,hi=np.log(K[0]/F),np.log(K[-1]/F)
    s=lambda k:np.polyval(co,np.clip(np.log(k/F),lo,hi));C=lambda k:F*norm.cdf((np.log(F/k)+s(k)**2*T/2)/(s(k)*T**.5))-k*norm.cdf((np.log(F/k)-s(k)**2*T/2)/(s(k)*T**.5))
    P=lambda k:float(-(C(k*1.005)-C(k*.995))/(k*.01))
    g=np.arange(15000,250000,250);cd=np.array([1-P(k) for k in g]);q=lambda a:g[np.argmax(cd>=a)]
    print(t.date(),'IV',round(float(s(F))*100),'| nad 313 tys. zł',f'{P(313080/PLN):.0%}','| nad 260 tys.',f'{P(260000/PLN):.0%}','| wyżej niż dziś',f'{P(49957):.0%}','| pod 169 tys.',f'{1-P(40833):.0%}','| pod 125 tys.',f'{1-P(125000/PLN):.0%}','| 80% przedział tys. zł',round(q(.1)*PLN/1e3),'-',round(q(.9)*PLN/1e3),'mediana',round(q(.5)*PLN/1e3))
