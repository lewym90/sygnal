import numpy as np,pandas as pd,warnings;warnings.filterwarnings('ignore')
from sklearn.linear_model import RidgeCV,LogisticRegression
from sklearn.ensemble import HistGradientBoostingClassifier,ExtraTreesClassifier
from sklearn.pipeline import make_pipeline;from sklearn.preprocessing import StandardScaler;from sklearn.impute import SimpleImputer
from sklearn.neighbors import KNeighborsClassifier
X=pd.read_pickle('X.pkl')['2011-07':];X=X.loc[:,X[:'2015-06'].notna().sum()>900];p=pd.read_pickle('p.pkl');lp=np.log(p).reindex(X.index);X=X.clip(X.expanding(200).quantile(.005),X.expanding(200).quantile(.995))
M={'logistyczna':lambda:make_pipeline(SimpleImputer(),StandardScaler(),LogisticRegression(C=.01,max_iter=500)),'drzewa':lambda:make_pipeline(SimpleImputer(),ExtraTreesClassifier(200,min_samples_leaf=60,max_features=.3,n_jobs=2,random_state=0)),'boosting':lambda:HistGradientBoostingClassifier(max_depth=3,learning_rate=.04,max_iter=120,min_samples_leaf=80,random_state=0),'podobne dni (kNN)':lambda:make_pipeline(SimpleImputer(),StandardScaler(),KNeighborsClassifier(150))}
g3=['Metcalfe/2l','opłaty 30/365','NVT'];
for h in(1,7,30,90,180):
    f=lp.shift(-h)-lp;y=(f>0).astype(int);res={k:[] for k in M};res['3 najlepsze ze skanu']=[];base=[];Y=[];W=[]
    for a in pd.date_range('2016-01-01',X.index[-1],freq='120D'):
        te=(X.index>=a)&(X.index<a+pd.Timedelta('120D'))&f.notna();tr=(X.index<a-pd.Timedelta(days=h))&f.notna()
        if te.sum()==0:continue
        Y.append(y[te]);base.append(np.full(te.sum(),y[tr].mean()))
        for k,m in M.items():res[k].append(m().fit(X[tr],y[tr]).predict_proba(X[te])[:,1])
        res['3 najlepsze ze skanu'].append(M['logistyczna']().fit(X.loc[tr,g3],y[tr]).predict_proba(X.loc[te,g3])[:,1])
    Y=np.concatenate(Y);b=np.concatenate(base);bb=((b-Y)**2).mean();print(f'\n{h} dni | sesji {len(Y)}, niezależnych ~{len(Y)//h} | zawsze "wzrośnie": {Y.mean():.1%}')
    al=[]
    for k,v in res.items():
        q=np.concatenate(v);al.append(q);print(f'  {k:22} trafność {((q>.5)==Y).mean():.1%}  zysk na dokładności prawdop. {1-((q-Y)**2).mean()/bb:+.1%}')
    q=np.mean(al,0);print(f'  {"średnia wszystkich":22} trafność {((q>.5)==Y).mean():.1%}  zysk na dokładności prawdop. {1-((q-Y)**2).mean()/bb:+.1%}')
    tr=(X.index<X.index[-1]-pd.Timedelta(days=h))&f.notna();print('  DZIŚ:',{k:round(float(m().fit(X[tr],y[tr]).predict_proba(X.iloc[[-1]])[0,1]),2) for k,m in M.items()})
