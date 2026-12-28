# ile kontraktów dziennie spełnia warunek obrotu (potrzebne do depozytu pod czekające zlecenia)
import sys;sys.path.insert(0,'G')
from oder import *
import pandas as pd
def f(m):
    K=wez('k5',m,1);u=np.nan_to_num(K[:,4]*K[:,3]);d=u[:len(u)//288*288].reshape(-1,288).sum(1);return m,d
P=[m for m in [x[1] for x in json.load(open('kr/instr.json'))]+[z[0] for z in json.load(open('G/wyc_z.json'))] if glob.glob(f'b5/{m}_*.npy')];P=list(dict.fromkeys(P))
with ProcessPoolExecutor(2) as ex:R=dict(ex.map(f,P))
D=pd.DataFrame(R);D.index=pd.Timestamp('2023-01-01')+pd.to_timedelta(np.arange(len(D)),'D');D.to_pickle('G/obroty.pkl')
for v in(2e5,5e5,1e6):print(v,((D>v).sum(1)).resample('QE').mean().round(0).astype(int).tolist())
