// portfel łowcy z drabiną stawek; gcc -O3 -march=native -shared -fPIC
#include <math.h>
#include <string.h>
typedef struct{int e;double q;}P;
// n transakcji posortowanych po i; w[n]=ułamek kapitału na tę transakcję; r[n]=wynik, kon[n]=świeca wyjścia; lo,cl [n*13] (pozycja, ułamek ceny wejścia); uf obrót świecy; ud max udział w obrocie
// wynik: eq koniec, min dd, dzienne stany; zwraca liczbę wejść; -1 gdy likwidacja
int sim(int n,const int*i,const int*m,const double*w,const double*r,const int*kon,const float*lo,const float*cl,const double*uf,double kap0,double L,double Lm,double ud,double hc,double mm,int i0,int ndni,double*dzien,double*dzmin,double*out){
  P o[512];int no=0,k=0,wej=0;double kasa=kap0,szczyt=kap0,dd=0;int b,liq=0;int D=0;double mn=kap0;
  while(k<n&&i[k]<i0)k++;
  b=k<n?i[k]:i0;
  for(int d=0;d<ndni;d++){dzien[d]=0;dzmin[d]=0;}
  int ost=0;
  while(k<n||no>0){
    if(no==0&&k<n)b=i[k];
    int dn=(b-i0)/288;if(dn>=ndni)break;
    for(;ost<dn;ost++){dzien[ost]=kasa;if(dzmin[ost]==0||dzmin[ost]>kasa)dzmin[ost]=kasa;} // stan na koniec dnia (przybliżenie: zrealizowany)
    double eq=kasa,ek=0;for(int a=0;a<no;a++){int j=b-1-i[o[a].e];eq+=o[a].q*(isfinite(cl[o[a].e*13+j])?cl[o[a].e*13+j]:0);ek+=o[a].q;}
    if(eq<=0){liq=1;kasa=0;break;}
    while(k<n&&i[k]==b){double q=w[k]*eq;double z=0;for(int a=0;a<no;a++)if(m[o[a].e]==m[k])z+=o[a].q;
      if(q>ud*uf[k])q=ud*uf[k];if(ek+q>L*eq)q=L*eq-ek;if(z+q>Lm*eq)q=Lm*eq-z;
      if(q>0.002*eq&&no<512){o[no].e=k;o[no].q=q;no++;ek+=q;wej++;}k++;}
    double wo=kasa,eks=0;for(int a=0;a<no;a++){int j=b-i[o[a].e];double l=lo[o[a].e*13+j];if(j==kon[o[a].e]&&l<-0.9)l=-0.9;wo+=o[a].q*(isfinite(l)?l:0);eks+=o[a].q;}
    if(wo<mm*eks){liq=1;kasa=wo>0?wo*0.5:0;if(kasa<1e-9)kasa=0;no=0;}
    if(wo<0)wo=0;if(wo/szczyt-1<dd)dd=wo/szczyt-1;if(dzmin[dn]==0||wo<dzmin[dn])dzmin[dn]=wo;
    for(int a=0;a<no;){int e=o[a].e;if(b-i[e]>=kon[e]){kasa+=o[a].q*(r[e]-hc);o[a]=o[--no];}else a++;}
    if(no==0&&kasa>szczyt)szczyt=kasa;
    if(kasa<=kap0*1e-3){liq=1;break;}
    b++;
  }
  for(;ost<ndni;ost++){dzien[ost]=kasa;if(dzmin[ost]==0)dzmin[ost]=kasa;}
  out[0]=kasa;out[1]=dd;out[2]=liq;out[3]=wej;return wej;
}
