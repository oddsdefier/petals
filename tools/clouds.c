// Offline density and light atlas, 8 different volumes. Build with gcc -O3 clouds.c -lm -o clouds.
// ./clouds | convert -size 1024x1024 -depth 8 rgb:- -strip public/clouds.png
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#define W 512
#define H 256
#define D 128
#define min fminf
#define max fmaxf
#define clamp(a,b,c) min(c,max(b,a))
static float rand01(void){return rand()/(float)RAND_MAX;}
float grain[128][128][128],field[D][H][W],sunlight[D][H][W];
unsigned char atlas[1024][1024][3];
static inline float mix(float a,float b,float t){return a+(b-a)*t;}
static inline float smooth(float a){return a*a*(3-2*a);}
float noise(float x,float y,float z){
 int a=(int)x&127,b=(int)y&127,c=(int)z&127;
 int i=(a+1)&127,j=(b+1)&127,k=(c+1)&127;
 x=smooth(x-(int)x);y=smooth(y-(int)y);z=smooth(z-(int)z);
 #define slice(p) mix(mix(grain[p][b][a],grain[p][b][i],x),mix(grain[p][j][a],grain[p][j][i],x),y)
 return mix(slice(c),slice(k),z);
}
float sq(float x){return x*x;}
int main(){
 srand(447);
 for(int i=0;i<128;i++)for(int j=0;j<128;j++)for(int k=0;k<128;k++)grain[i][j][k]=2*rand01()-1;
 for(int n=0;n<8;n++){
 struct Plume {float x,y,z,w,h,d;} p[10];
 float peak=.34f+.3f*rand01();
 for(int i=0;i<10;i++){
   float x=.183f+.634f*i/9;
   float h=(.17f+.42f*exp(-sq((x-peak)/.19f)))*(.59f+.43f*rand01());
   p[i]=(struct Plume){x,.73f-h*.49f,.32f+rand01()*.34f,.095f+rand01()*.054f,h,.26f+rand01()*.14f};
 }
 for(int z=0;z<D;z++) for(int y=0;y<H;y++)for(int x=0;x<W;x++){
   float X=x/(float)W,Y=y/(float)H,Z=z/(float)D;
   float f=(1-fabsf(Y-.686f)*13)-sq((X-.5f)/.48f)-sq((Z-.5f)/.37f);
   for(int i=0;i<10;i++){struct Plume a=p[i]; f=max(f,1-sq((X-a.x)/a.w)-sq((Y-a.y)/(.68f*a.h))-sq((Z-a.z)/a.d));}
   field[z][y][x]=0;
   if(f<-.92f)continue;
   float edge=min(min(X,1-X),min(min(Y,1-Y),min(Z,1-Z)))*16;
   float amplitude=.59f;
   for(float freq=1.f/33;freq<1.7;freq*=2.03f){
     f+=amplitude*noise(x*freq+7*n,y*freq+15,z*freq+6);
     amplitude*=.59f;
   }
   field[z][y][x]=clamp(f*.17f,0.f,.14f)*clamp(edge-.17f,0.f,1.f);
 }
 for(int y=0;y<H;y++)for(int z=0;z<D;z++)for(int x=0;x<W;x++){
   float a=0;
   if(y&&x&&z){
    a=.6f*sunlight[z][y-1][x-1]+.4f*sunlight[z-1][y-1][x];
   }
   sunlight[z][y][x]=a+field[z][y][x];
 }
 for(int y=0;y<H;y++)for(int x=0;x<W;x++){
   float t=1,light=0,depth=0;
   for(int z=0;z<D;z++){
    float f=field[z][y][x];if(f==0)continue;
    float l=sunlight[z][y][x];
    light+=t*f*(.86f*exp(-l*.46f)+.32f*(1-y/(float)H));
    depth+=t*f*(1-z/(float)D); t*=1-f;
   }
   unsigned char *out=atlas[n/2*H+y][n%2*W+x];
   out[0]=round(255*(1-t));out[1]=round(255*min(1.f,light));out[2]=round(255*depth);
 }
 }
 fwrite(atlas,1,sizeof atlas,stdout);
}
