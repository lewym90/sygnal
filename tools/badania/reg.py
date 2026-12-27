import json,sys,numpy as np,pandas as pd,warnings;warnings.filterwarnings('ignore')
def wczyt(a):
    if a=='btc':X=pd.read_pickle('X.pkl');return pd.read_pickle('p.pkl'),X.MVRV
    d=pd.DataFrame(json.load(open(f'cm_{a}.json')).get('data') or []);
    if 'PriceUSD' not in d or 'CapMVRVCur' not in d:return None
    d.index=pd.to_datetime(d.time.str[:10]);p=d.PriceUSD.astype(float).dropna();return p,d.CapMVRVCur.astype(float).reindex(p.index).ffill()
def przyg(p,mv):
    e=p.ewm(span=200,adjust=False,min_periods=200).mean();hi50=p.shift(1).rolling(50).max();sig=(p>e)&(e>e.shift(20))&(p>hi50)
    return pd.DataFrame(dict(p=p,e=e,mv=mv,sig=sig,h20=p.shift(1).rolling(20).max(),h50=hi50,l90=p.rolling(90).min(),l365=p.rolling(365,min_periods=90).min(),s50=p.rolling(50).mean(),s20=p.rolling(20).mean(),s1400=p.rolling(1400).mean()))
def epizody(D):
    c,e,s=D.p.values,D.e.values,D.sig.values;n=len(c);i=200;R=[]
    while i<n:
        if c[i]/e[i]<=.737:
            j=next((k for k in range(i+1,n) if s[k]),None);R.append((i,j))
            if j is None:break
            i=j
        i+=1
    return R
# każda zasada: funkcja (D, i, j) -> lista (dzień, część pieniędzy)
def pierwszy(m,i,j):
    k=np.flatnonzero(m[i:j+1]);return [(i+k[0],1.)] if len(k) else [(j,1.)]
def zasady(D,i,j):
    c=D.p.values;seg=lambda f:f;low=np.minimum.accumulate(np.r_[c[max(0,i-90):i].min() if i else c[0],c[i:]]);L=np.full(len(c),np.nan);L[i:]=low[1:]
    dn=np.zeros(len(c));q=0
    for k in range(i,len(c)):q=0 if c[k]<=L[k] else q+1;dn[k]=q
    mv=D.mv.values;Z={'od razu':[(i,1.)]}
    for w in(13,26,52):Z[f'raty co tydzień {w}x']=[(min(i+7*k,j),1/w) for k in range(w)]
    for x in(.1,.15,.2,.25,.3,.4,.5):Z[f'odbicie {x:.0%} od dołka']=pierwszy(c>=L*(1+x),i,j)
    for x in(15,30,45,60,90):Z[f'{x} dni bez nowego dołka']=pierwszy(dn>=x,i,j)
    for n in('h20','h50','s50','s20'):Z[{'h20':'szczyt 20 dni','h50':'szczyt 50 dni (bez średniej 200)','s50':'cena nad średnią 50','s20':'cena nad średnią 20'}[n]]=pierwszy(c>D[n].values,i,j)
    for x in(1.,.9,.8,.7):Z[f'MVRV < {x}']=pierwszy(mv<x,i,j)
    z=np.minimum.accumulate(np.where(np.isnan(mv[i:]),9,mv[i:]));mm=np.full(len(c),9.);mm[i:]=z
    for x in(1.,.85):
        for y in(.2,.3):Z[f'MVRV było < {x} i odbicie {y:.0%}']=pierwszy((mm<x)&(c>=L*(1+y)),i,j)
        Z[f'MVRV było < {x} i 30 dni bez dołka']=pierwszy((mm<x)&(dn>=30),i,j)
        Z[f'MVRV było < {x} i nad średnią 50']=pierwszy((mm<x)&(c>D.s50.values),i,j)
    Z['raty tylko gdy MVRV < 1']=[(k,1/20) for k in [k for k in range(i,j+1) if mv[k]<1][::7][:20]] or [(j,1.)]
    s=sum(b for _,b in Z['raty tylko gdy MVRV < 1']);
    if s<.999:Z['raty tylko gdy MVRV < 1'].append((j,1-s))
    # własna: połowa w ratach poniżej MVRV 1, połowa po potwierdzeniu (30 dni bez dołka + nad średnią 50)
    Z['WŁASNA: pół raty, pół potwierdzenie']=[(k,b/2) for k,b in Z['raty tylko gdy MVRV < 1']]+[(k,b/2) for k,b in pierwszy((dn>=30)&(c>D.s50.values),i,j)]
    Z['WŁASNA: 30 dni bez dołka i nad średnią 50']=pierwszy((dn>=30)&(c>D.s50.values),i,j)
    # drabina: kolejne części co -10% od pierwszego zakupu
    lad=[(i,.2)]
    for x in(.9,.8,.7,.6):lad+=[(k,.2) for k,_ in pierwszy(c<=c[i]*x,i,j)]
    Z['drabina co -10%']=lad
    Z['sygnał KUP']=[(j,1.)];return Z
if __name__=='__main__':
    al=[]
    for a in ['btc','eth','ltc','xrp','bch','doge','ada','etc','dash','zec','xmr','link']:
        try:r=wczyt(a)
        except Exception as e:r=None
        if r is None:continue
        D=przyg(*r);c=D.p.values
        for i,j in epizody(D):
            if j is None:
                if a=='btc':print('trwa:',D.index[i].date(),round(c[i]));
                continue
            for k,l in zasady(D,i,j).items():
                ile=sum(b/c[q] for q,b in l);sr=1/ile;low=c[i:j+1].min();pierw=min(q for q,_ in l)
                # najgorsza chwila: wartość kupionych monet + wolna gotówka
                w=np.ones(j-i+1)
                for q,b in l:w[q-i:]+=b*(c[q:j+1]/c[q]-1)
                y=min(j+365,len(c)-1);al.append((a,str(D.index[i].date()),k,sr/low-1,c[j]/sr-1,w.min()-1))
    R=pd.DataFrame(al,columns='moneta start zasada nad_dolkiem przewaga spadek'.split());R.to_pickle('reg.pkl')
    B=R[R.moneta=='btc'];print('BTC epizody:',B.start.unique());print(B.pivot_table(index='zasada',columns='start',values='przewaga').mul(100).round(0).assign(sr=B.groupby('zasada').przewaga.median()*100,gorsze=B.groupby('zasada').przewaga.apply(lambda x:(x<0).sum()),nad_dol=B.groupby('zasada').nad_dolkiem.median()*100,spadek=B.groupby('zasada').spadek.min()*100).sort_values('sr').round(0).to_string())
    O=R[R.moneta!='btc'];print('inne: epizodów',O.groupby(['moneta','start']).ngroups);print(O.groupby('zasada').agg(przewaga=('przewaga','median'),gorsze=('przewaga',lambda x:(x<0).mean()),nad_dol=('nad_dolkiem','median'),sp_med=('spadek','median'),sp_max=('spadek','min')).mul(100).round(0).sort_values('przewaga').to_string())
