/* The home plate, drawn by one shader: a ray is sent through every pixel at a solid disc (and, during the launch intro,
   at the rest of the logo's dumbbell). uA/uB hold the lettering of the two sides: red = raised rubber, green = painted.
   ui/plateGL.ts sets the uniforms: uM turns it, uF is how far the green reaches on each side, uCore its colour, uN cuts
   the rim into pieces (Train: one per set) and uG paints that many of them green, uD/uS/uAl show the dumbbell, its
   sleeve plate and its metal, uShade the shadow on the page. */

export const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2. - 1., 0, 1);
}`

export const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uRes,uP;
uniform float uR,uT,uTx,uD,uS,uAl,uSh,uCam,uShade;
uniform float uF[2],uN[2],uG[2];
uniform mat3 uM;
uniform vec3 uCore[2],uBody,uDish;
uniform sampler2D uA,uB;
out vec4 o;
float ha(vec2 p) {
  p=fract(p*vec2(123.34,456.21));
  p+=dot(p,p+45.32);
  return fract(p.x*p.y);
}
float no(vec2 p) {
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(ha(i),ha(i+vec2(1,0)),f.x),mix(ha(i+vec2(0,1)),ha(i+vec2(1,1)),f.x),f.y);
}
const vec3 KEY=vec3(-.46,.62,.64);
float prof(float r,float f) {
  float h=.036*smoothstep(.782,.806,r);
  h-=.055*pow(max(0.,(r-.945)/.055),2.2);
  h+=.024*(1.-smoothstep(.2,.218,r));
  h-=.016*(1.-smoothstep(.112,.13,r));
  h+=.006*(smoothstep(.236,.244,r)-smoothstep(.262,.27,r));
  return h;
}
float H(vec2 u,int s) {
  return s==0?textureLod(uA,u,.6).r*.7+textureLod(uA,u,2.).r*.3:textureLod(uB,u,.6).r*.7+textureLod(uB,u,2.).r*.3;
}
vec3 metal(vec3 n,vec3 t,vec3 l,vec3 v,vec3 base,float k) {
  vec3 h=normalize(l+v),h2=normalize(vec3(.7,-.35,.5)+v);
  float a=pow(max(0.,1.-pow(dot(t,h),2.)),70.),b=pow(max(0.,1.-pow(dot(t,h2),2.)),46.);
  return base*(.17+.32*max(dot(n,l),0.)+.1*n.y)+vec3(.95,.97,.94)*(a*.62+b*.2)*k;
}
vec3 face(vec2 p,int s,vec3 l,vec3 v,float cs) {
  float r=length(p),f=uF[s];
  vec2 d=p/max(r,1e-4);
  float e=.004;
  float sl=(prof(r+e,f)-prof(r-e,f))/(2.*e);
  vec3 n=vec3(-sl*d,1.);
  vec2 u=.5+p*.5/1.02;
  float q=1.7/1280.;
  vec2 g=vec2(H(u+vec2(q,0),s)-H(u-vec2(q,0),s),H(u+vec2(0,q),s)-H(u-vec2(0,q),s));
  vec2 m=s==0?texture(uA,u).rg:texture(uB,u).rg;
  m*=uTx;
  float eb=(smoothstep(f-.012,f-.004,r)-smoothstep(f-.004,f+.004,r))*step(.232,r)*step(r,.78)*(1.-smoothstep(.0,.25,H(u,s)*uTx));
  n.xy+=d*eb*.55;
  if(r<.219) {
    vec3 t=normalize(vec3(-d.y,d.x,0));
    n=normalize(n);
    float br=.86+.28*no(vec2(r*520.,2.))+.06*no(vec2(r*90.,7.));
    vec3 c=metal(n,t,l,v,vec3(.42,.44,.43),1.)*br;
    c*=1.-.55*exp(-abs(r-.121)/.006);
    return c;
  }
  float inside=1.-smoothstep(f-.003,f+.002,r);
  inside*=step(r,.79);
  vec3 base=r>.79?uBody:mix(uDish,uCore[s],inside);
  if(r>.79&&uN[s]>.5) {
    float sg=fract(atan(p.x,p.y)/6.2831853+1.)*uN[s],fr=fract(sg),aw=uN[s]<1.5?1.:min(fr,1.-fr)/uN[s]*6.2831853*r;
    float band=smoothstep(.814,.82,r)*(1.-smoothstep(.95,.957,r));
    base=mix(base,uCore[s],band*clamp((uG[s]-sg)/.02,0.,1.)*smoothstep(.012,.018,aw));
    float gr=exp(-pow(aw/.0075,2.))*smoothstep(.8,.815,r)*(1.-smoothstep(.97,.985,r));
    n.xy+=vec2(d.y,-d.x)*(fr<.5?-1.:1.)*gr*.9;
    base*=1.-.55*gr;
  }
  float gl=.075,sp=16.;
  float ink=max(m.x,m.y);
  n.xy+=(vec2(no(p*230.),no(p*230.+9.))-.5)*.15*(1.-.9*ink)*(1.-.5*inside);
  vec2 c0=p*58.,id=floor(c0),ce=fract(c0)-.5+(vec2(ha(id+3.),ha(id+8.))-.5)*.5;
  float fl=step(.972,ha(id))*smoothstep(.3,.12,length(ce*vec2(1.,1.+1.4*ha(id+5.))));
  base=mix(base,mix(vec3(.03,.11,.06),vec3(.06,.066,.063),step(.45,ha(id+1.))),fl*(1.-inside)*(1.-ink)*smoothstep(.965,.93,r));
  gl=mix(.085,.055,inside);
  sp=mix(13.,20.,inside);
  n.xy-=g*.8*uTx;
  n=normalize(n);
  base=mix(base,vec3(.128,.137,.132),m.x);
  base=mix(base,vec3(.86,.83,.74),m.y);
  float ao=1.;
  if(r<.785)ao*=1.-.5*exp(-(.785-r)/.035);
  ao*=1.-.5*exp(-max(r-.219,0.)/.022);
  float rl=length(p+l.xy*.055);
  if(r<.785)ao*=1.-.38*smoothstep(.765,.8,rl);
  float hs=s==0?textureLod(uA,u+l.xy*.005,1.6).r:textureLod(uB,u+l.xy*.005,1.6).r;
  ao*=1.-.5*hs*(1.-m.x)*uTx;
  vec3 h=normalize(l+v);
  float di=max(dot(n,l),0.);
  vec3 c=base*(.24+.14*n.y+.98*di)*ao+vec3(1.,.98,.94)*pow(max(dot(n,h),0.),sp)*gl*ao;
  c*=1.+mix(.24,.14,inside)*dot(p,l.xy);
  c+=vec3(.82,.92,.87)*pow(max(dot(n,h),0.),5.)*smoothstep(.925,.98,r)*.11;
  c+=vec3(.9,1.,.95)*exp(-pow((p.x+p.y*.45-uSh)/.2,2.))*(.045+.16*m.y+.05*inside);
  return c;
}
bool cyl(vec3 a,vec3 d,float r,float z0,float z1,inout float b,inout vec3 n,inout vec3 p) {
  bool hit=false;
  float dz=abs(d.z)<1e-5?1e-5:d.z,t=((dz<0.?z1:z0)-a.z)/dz;
  vec3 q=a+d*t;
  if(t>0.&&t<b&&length(q.xy)<=r) {
    b=t;
    n=vec3(0,0,-sign(dz));
    p=q;
    hit=true;
  }
  float A=dot(d.xy,d.xy),B=dot(a.xy,d.xy),C=dot(a.xy,a.xy)-r*r,h=B*B-A*C;
  if(h>0.&&A>1e-7) {
    t=(-B-sqrt(h))/A;
    q=a+d*t;
    if(t>0.&&t<b&&q.z>z0&&q.z<z1) {
      b=t;
      n=vec3(q.xy/r,0);
      p=q;
      hit=true;
    }
  }
  return hit;
}
vec3 alloy(vec3 n,vec3 p,vec3 l,vec3 v) {
  vec3 c=vec3(.62,.8,.72);
  float r=length(p.xy);
  vec3 t=abs(n.z)>.5?normalize(vec3(-p.y,p.x,0)):normalize(cross(n,vec3(0,0,1)));
  return metal(n,t,l,v,c,.6)+c*.2;
}
void main() {
  vec2 w=vec2(gl_FragCoord.x-uP.x,gl_FragCoord.y-uRes.y+uP.y)/uR;
  vec3 a=vec3(0,0,uCam),d=normalize(vec3(w,0)-a);
  vec3 la=a*uM,ld=d*uM,l=normalize(KEY)*uM,v=-ld;
  float best=1e5;
  vec3 n=vec3(0),p=vec3(0),c=vec3(0);
  float al=0.;
  float px=1./uR;
  // the plate itself
  float dz=abs(ld.z)<1e-5?1e-5:ld.z,t=((dz<0.?uT:-uT)-la.z)/dz;
  vec3 q=la+ld*t;
  float r=length(q.xy);
  float cs=abs(ld.z);
  bool hole=false;
  if(t>0.&&r<1.+px) {
    if(r>.1||uD>0.) {
      int s=dz<0.?0:1;
      float k=s==0?1.:-1.;
      vec2 fp=vec2(q.x*k,q.y);
      vec3 fl=vec3(l.x*k,l.y,l.z*k),fv=vec3(v.x*k,v.y,v.z*k);
      c=face(fp,s,fl,fv,cs);
      if(uD>0.&&r<.1)c=mix(vec3(.004,.007,.006),c,uS);
      if(uAl>0.)c=mix(c,alloy(vec3(0,0,k),vec3(q.xy,0),l,v),uAl);
      al=clamp((1.-r)*uR*cs+.5,0.,1.);
      if(r<.1+px&&uD<=0.)al*=clamp((r-.1)*uR*cs+.5,0.,1.);
      best=t;
    } else hole=true;
  }
  float A=dot(ld.xy,ld.xy),B=dot(la.xy,ld.xy);
  if(al<1.&&A>1e-7) {
    float C=dot(la.xy,la.xy)-1.,h=B*B-A*C;
    if(h>0.) {
      float ts=(-B-sqrt(h))/A;
      vec3 qs=la+ld*ts;
      if(abs(qs.z)<uT) {
        vec3 nn=vec3(qs.xy,0);
        nn.z=pow(abs(qs.z)/uT,6.)*sign(qs.z)*.8;
        nn=normalize(nn);
        vec3 cc=uBody*(.22+.95*max(dot(nn,l),0.))+.05*pow(max(dot(nn,normalize(l+v)),0.),14.);
        cc*=1.-.35*smoothstep(.02,.0,abs(qs.z));
        cc=mix(cc,alloy(normalize(vec3(qs.xy,0)),qs,l,v),uAl);
        c=mix(cc,c,al);
        al=1.;
        best=ts;
      }
    }
    if(hole) {
      float C2=dot(la.xy,la.xy)-.01,h2=B*B-A*C2;
      if(h2>0.) {
        float ti=(-B+sqrt(h2))/A;
        vec3 qi=la+ld*ti;
        if(abs(qi.z)<uT) {
          vec3 ni=vec3(-qi.xy/.1,0);
          c=metal(ni,vec3(0,0,1),l,v,vec3(.3,.32,.31),.5);
          al=1.;
        }
      }
    }
  }
  // the rest of the logo's dumbbell, only while the intro turns it
  if(uD>0.) {
    float b=best;
    if(al<.5)b=1e5;
    vec3 nn=n,pp=p;
    float T=uT;
    if(uS>.002) {
      float z0=T-.001,z1=T+.08*uS+.36*uS;
      if(cyl(la,ld,.66,z0,z1,b,nn,pp)) {
        float rr=length(pp.xy);
        vec3 ac=alloy(nn,pp,l,v);
        vec3 gc=uCore[0]*(.3+.9*max(dot(vec3(0,0,1),l),0.));
        if(rr<.219&&abs(nn.z)>.5)gc=face(pp.xy,0,l,v,cs);
        c=abs(nn.z)>.5?mix(gc,ac,smoothstep(.0,.75,uS)):ac;
        al=1.;
      }
    }
    if(cyl(la,ld,.27,-T-.42,-T,b,nn,pp)||cyl(la,ld,1.,-T-5.02,-T-4.46,b,nn,pp)||cyl(la,ld,.66,-T-5.46,-T-5.1,b,nn,pp)||cyl(la,ld,.27,-T-4.46,-T-4.0,b,nn,pp)) {
      c=alloy(nn,pp,l,v);
      al=1.;
    }
    if(cyl(la,ld,.6,-T-4.02,-T-.4,b,nn,pp)) {
      float z=pp.z+T;
      c=z>-.62||z<-3.8||abs(dot(nn,vec3(0,1,0)*uM))>.86?alloy(nn,pp,l,v):mix(vec3(.004,.03,.012),vec3(.06,.62,.2),smoothstep(-2.0,-2.06,z))*(.35+.8*max(dot(nn,l),0.))+.12*pow(max(dot(nn,normalize(l+v)),0.),30.);
      al=1.;
    }
  }
  float nz=abs((uM*vec3(0,0,1)).z),cy=max(nz,.3);
  vec2 so=vec2(.085,-.115)*(1.+1.5*(1.-nz));
  float s1=.5*(1.-smoothstep(.7,1.36,length((w-so)/vec2(cy,1.)))),s2=.5*(1.-smoothstep(.94,1.07,length((w-so*.3)/vec2(cy,1.)))),sa=(1.-(1.-s1)*(1.-s2))*uShade;
  c=pow(clamp(c,0.,1.),vec3(1./2.2));
  o=vec4(c*al,al+sa*(1.-al));
}`
