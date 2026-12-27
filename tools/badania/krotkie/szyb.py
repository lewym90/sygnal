import numpy as np,ctypes,pandas as pd,warnings;warnings.filterwarnings('ignore')
z=np.load('G/h.npz');O,H,L,C,V=z['A'];S=z['S'];T,N=C.shape;b=list(S).index('BTC');d=pd.to_datetime(1672531200000+np.arange(T)*3600000,unit='ms');rok=d.year.values
zl=np.array([s.rstrip('†') in('USDC','FDUSD','TUSD','DAI','EUR','GBP','PAXG','XAUT','BUSD','USDP','UST','USTC','AEUR','USD1','USDE','XUSD','EURI','RLUSD','PYUSD','BFUSD','WBTC','WBETH','BNSOL','AUD','TRY','LUNA') or s.rstrip('†').endswith(('UP','DOWN','BULL','BEAR')) for s in S])
def lg(k):o=np.full(C.shape,np.nan,np.float32);o[k:]=C[k:]/C[:-k]-1;return o
def su(x,k):c=np.cumsum(np.nan_to_num(x).astype(float),0);o=np.full(C.shape,np.nan);o[k:]=c[k:]-c[:-k];return o
v24=su(V,24);v7=su(V,168)/7;Z={k:lg(k) for k in(1,4,24,72,168)};wiek=np.cumsum(np.isfinite(C),0)
e=pd.Series(C[:,b]).ewm(span=4800,adjust=False).mean().values;bessa=(C[:,b]<e)
ok=(v24>3e6)&(wiek>24*14)&~zl&np.isfinite(C)
lib=ctypes.CDLL('G/szybc.so');P=lambda a,t:a.ctypes.data_as(ctypes.POINTER(t))
Hc,Lc,Cc=[np.ascontiguousarray(x,np.float32) for x in(H,L,C)]
def wyj(i,j,cel=0,stop=.99,kro=0,g=24):
    i=np.ascontiguousarray(i,np.int32);j=np.ascontiguousarray(j,np.int32);r=np.zeros(len(i));q=np.zeros(len(i),np.int32);lib.wyj(ctypes.c_long(len(i)),P(i,ctypes.c_int),P(j,ctypes.c_int),P(Hc,ctypes.c_float),P(Lc,ctypes.c_float),P(Cc,ctypes.c_float),ctypes.c_long(T),ctypes.c_long(N),ctypes.c_double(cel),ctypes.c_double(stop),ctypes.c_double(kro),ctypes.c_int(g),P(r,ctypes.c_double),P(q,ctypes.c_int));return r,q
def zdarz(m,przerwa=24): # pierwsza godzina spełnienia, potem przerwa na tej monecie
    I=[];J=[]
    for j in np.flatnonzero(m.any(0)):
        nx=-1
        for i in np.flatnonzero(m[:,j]):
            if i>=nx and i<T-2:I.append(i);J.append(j);nx=i+przerwa
    return np.array(I),np.array(J)
KO=.003
