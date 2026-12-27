import sys;sys.path.insert(0,'G')
from szyb import *
import itertools
hi168=pd.DataFrame(C).rolling(168,min_periods=100).max().shift(1).values;rel=Z[24]-Z[24][:,[b]]
W={'+3–5%/1h':(Z[1]>.03)&(Z[1]<=.05),'+5%/1h':Z[1]>.05,'+5–10%/24h':(Z[24]>.05)&(Z[24]<=.1),'+10%/24h':Z[24]>.1,'szczyt 7 dni':C>hi168,'szczyt 7 dni + obrót 2x':(C>hi168)&(v24>2*v7),'+5% ponad BTC, BTC rośnie':(rel>.05)&(Z[24][:,[b]]>.01),'mocna 7 dni, cofnięcie 1h':(Z[168]>.2)&(Z[4]<-.03),'spadek -5%/1h':Z[1]<-.05,'spadek -10%/24h':Z[24]<-.1,'spadek -10%/4h':Z[4]<-.1,'spadek -20%/24h':Z[24]<-.2}
R=[]
for nm,m in W.items():
    for un,lim in(('wszystkie',3e6),('duże',5e7)):
        I,J=zdarz(m&ok&(v24>lim),12)
        if len(I)<200:continue
        A=rok[I]<=2024;B_=rok[I]>=2025
        for et,q in(('zawsze',np.ones(len(I),bool)),('bessa',bessa[I]),('hossa',~bessa[I])):
            if (A&q).sum()<150 or (B_&q).sum()<150:continue
            for cel,st,kr,g in itertools.product((0,.02,.04,.08,.15),(.02,.04,.08,.99),(0,.03,.06),(6,24,48)):
                r=wyj(I[q],J[q],cel,st,kr,g)[0]-KO;R.append((nm,un,et,cel,st,kr,g,q.sum(),r[A[q]].mean(),r[B_[q]].mean(),(r>0).mean(),np.median(r)))
D=pd.DataFrame(R,columns='sygnal swiat kiedy cel stop kro godz n sr_do24 sr_25_26 traf med'.split());print('wariantów',len(D),'| na plusie do 2024:',(D.sr_do24>0).sum(),'| w obu okresach:',((D.sr_do24>0)&(D.sr_25_26>0)).sum())
pd.set_option('display.width',200);g=D.groupby(['sygnal']).agg(wariantow=('n','size'),plus_obu=('sr_do24',lambda x:((x>0)&(D.loc[x.index,'sr_25_26']>0)).sum()),najl_do24=('sr_do24','max'),najl_25=('sr_25_26','max')).round(4);print(g.to_string())
x=D[(D.sr_do24>0)&(D.sr_25_26>0)];x=x.assign(m=x[['sr_do24','sr_25_26']].min(axis=1)).sort_values('m',ascending=False);print(x.head(14).round(4).to_string(index=False))
y=D[(D.sygnal=='+10%/24h')&(D.swiat=='wszystkie')&(D.kiedy=='zawsze')];print('zielone +10%: najwyższa trafność',y.sort_values('traf').tail(3)[['cel','stop','kro','godz','traf','sr_do24','sr_25_26']].round(4).to_string(index=False))
