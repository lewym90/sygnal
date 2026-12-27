import sys;sys.path.insert(0,'G')
from tsim import *
M=json.load(open('G/tm.json'));D=[d for d in okres('2026-12-08','2026-12-21') if len(glob.glob(f'ts/*_{d}.npy'))>25];print(len(D),'dni',D[-1])
for y in(.002,.003,.005,.0075,.01,.015,.02):
    for lat in(1,3,10):opis(licz(M,D,y=y,lat=lat),D,f'y {y:.2%} opóźn. {lat}s')
for ys in(3,5,8):
    for lat in(1,3):opis(licz(M,D,y=.003,ys=ys,lat=lat),D,f'y max(0,3%, {ys}×ruch/min) opóźn. {lat}s')
