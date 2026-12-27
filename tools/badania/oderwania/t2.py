import sys;sys.path.insert(0,'G')
from tsim import *
M=json.load(open('G/tm.json'));D=okres('2026-12-08','2026-12-21')
for sk,win in((.003,3),(.005,5),(.01,10),(.01,60),(.02,60)):
    for ok in(5,20,60):
        for y in(0,.002,.005):
            for lat in(1,2):
                x=licz(M,D,skok=sk,win=win,okno=ok,y=y,lat=lat,tmax=600,prog=.0002);
                if len(x)>15:opis(x,D,f'skok {sk:.1%}/{win}s okno {ok}s y {y:.1%} opóźn {lat}s')
