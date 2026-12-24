/* Add food's plate: a black stoneware dinner plate, drawn by one shader on the same canvas as Home's and Train's plates
   (ui/plateGL.ts). A ray through every pixel meets a round plate with a raised rim and a soft well, the same on both
   sides, so it is a dinner plate whichever way it has turned. uA/uB hold the lettering of the two sides: red = pressed
   into the clay, green = glazed in cream, green and blue = in uHot. uM turns it, uSh is where the light crossing it is. */

export const FOOD_PLATE = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uRes,uP;
uniform float uR,uTx,uSh;
uniform mat3 uM;
uniform vec3 uHot;
uniform sampler2D uA,uB;
out vec4 o;
const float CAM=7.,T=.034;
const vec3 KEY=vec3(-.46,.62,.64);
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
// how high the plate is at r: well, wall, rim, lip, and the rings left by the potter's wheel
float top(float r) {
  float h=.088*smoothstep(.716,.806,r)+.2*max(0.,r-.785);
  h+=.009*exp(-pow((r-.968)/.012,2.));
  h-=.06*pow(max(0.,(r-.972)/.028),2.);
  return h+.00034*sin(r*96.+.6*sin(r*31.))*(1.-smoothstep(.6,.7,r));
}
vec2 ink(vec2 u,int s,float b) { return s==0?textureLod(uA,u,b).rg:textureLod(uB,u,b).rg; }
vec3 face(vec2 p,int s,vec3 l,vec3 v) {
  float r=length(p),e=.004;
  vec2 d=p/max(r,1e-4);
  float sl=(top(r+e)-top(r-e))/(2.*e);
  vec3 n=vec3(-sl*d,1.);
  vec2 u=.5+p*.5/1.02;
  vec3 m=(s==0?texture(uA,u).rgb:texture(uB,u).rgb)*uTx;
  float q=1.7/1280.;
  vec2 g=vec2(ink(u+vec2(q,0),s,.8).r-ink(u-vec2(q,0),s,.8).r,ink(u+vec2(0,q),s,.8).r-ink(u-vec2(0,q),s,.8).r);
  // letters are pressed in; the glaze fills the painted ones, so those lie nearly flush
  n.xy+=g*uTx*(.62-.5*m.y);
  float cloud=no(p*7.+3.)*.6+no(p*23.)*.4,grain=no(p*170.);
  n.xy+=(vec2(no(p*46.),no(p*46.+9.))-.5)*.022;
  n=normalize(n);
  vec3 base=vec3(.0104,.0113,.0109)*(.62+.76*cloud)*(.86+.28*grain);
  // stoneware: a few iron specks under the glaze
  vec2 c0=p*44.,id=floor(c0),ce=fract(c0)-.5+(vec2(ha(id+3.),ha(id+8.))-.5)*.6;
  base+=vec3(.05,.047,.041)*step(.972,ha(id))*smoothstep(.17,.05,length(ce))*.8*(1.-m.x);
  // the edge, where the glaze runs thin
  base=mix(base,vec3(.03,.029,.026),.55*smoothstep(.962,.978,r)*(.6+.4*no(vec2(atan(p.x,p.y)*9.,2.))));
  base=mix(base,vec3(.105,.112,.107),m.x);
  base=mix(base,mix(vec3(.871,.823,.708),uHot,clamp(m.z/max(m.y,.01),0.,1.)),m.y);
  float ao=1.-.42*exp(-pow((r-.716)/.045,2.));
  ao*=1.-.34*smoothstep(.69,.79,length(p+l.xy*.075))*(1.-smoothstep(.72,.78,r));
  vec3 h=normalize(l+v),rf=reflect(-v,n);
  float di=max(dot(n,l),0.),w=dot(rf,l);
  vec3 c=base*(.3+.16*n.y+1.02*di)*ao;
  c*=1.+.26*dot(p,l.xy);
  // the glaze: a wide soft window, a small bright one, and the room in the slopes that turn away
  float wide=smoothstep(.62,1.,w),tight=pow(max(dot(n,h),0.),90.);
  c+=vec3(1.,.985,.95)*(wide*wide*.085+tight*.26)*ao*(1.-.6*m.y);
  // a tall window mirrored in the flat of the plate, soft and barely there, bent by the thrown rings
  float win=smoothstep(.34,.0,abs(p.x*.8-p.y*.42+.34+n.x*1.6))*smoothstep(.74,.3,r);
  c+=vec3(.78,.95,.86)*win*.0085*(1.-m.y);
  c+=vec3(.5,.82,.66)*pow(max(dot(rf,normalize(vec3(.62,-.6,.42))),0.),9.)*.034;
  c+=vec3(.75,.9,.82)*pow(1.-max(dot(n,v),0.),3.)*.12;
  c+=vec3(.9,1.,.95)*exp(-pow((p.x+p.y*.45-uSh)/.2,2.))*(.035+.16*m.y);
  return c;
}
void main() {
  vec2 w=vec2(gl_FragCoord.x-uP.x,gl_FragCoord.y-uRes.y+uP.y)/uR;
  vec3 a=vec3(0,0,CAM),d=normalize(vec3(w,0)-a);
  vec3 la=a*uM,ld=d*uM,l=normalize(KEY)*uM,v=-ld,c=vec3(0);
  float al=0.,px=1./uR,dz=abs(ld.z)<1e-5?1e-5:ld.z,t=((dz<0.?T:-T)-la.z)/dz,cs=abs(ld.z);
  vec3 q=la+ld*t;
  float r=length(q.xy);
  if(t>0.&&r<1.+px) {
    int s=dz<0.?0:1;
    float k=s==0?1.:-1.;
    c=face(vec2(q.x*k,q.y),s,vec3(l.x*k,l.y,l.z*k),vec3(v.x*k,v.y,v.z*k));
    al=clamp((1.-r)*uR*cs+.5,0.,1.);
  }
  // its edge, seen while it turns
  float A=dot(ld.xy,ld.xy),B=dot(la.xy,ld.xy);
  if(al<1.&&A>1e-7) {
    float C=dot(la.xy,la.xy)-1.,h=B*B-A*C;
    if(h>0.) {
      vec3 qs=la+ld*((-B-sqrt(h))/A);
      if(abs(qs.z)<T) {
        vec3 nn=normalize(vec3(qs.xy,qs.z/T*.9));
        vec3 cc=vec3(.016,.0165,.0155)*(.3+1.1*max(dot(nn,l),0.))+vec3(1.,.98,.95)*.16*pow(max(dot(nn,normalize(l+v)),0.),26.);
        c=mix(cc,c,al);
        al=1.;
      }
    }
  }
  float nz=abs((uM*vec3(0,0,1)).z),cy=max(nz,.3);
  vec2 so=vec2(.085,-.115)*(1.+1.5*(1.-nz));
  float s1=.5*(1.-smoothstep(.7,1.36,length((w-so)/vec2(cy,1.)))),s2=.5*(1.-smoothstep(.94,1.07,length((w-so*.3)/vec2(cy,1.)))),sa=1.-(1.-s1)*(1.-s2);
  c=pow(clamp(c,0.,1.),vec3(1./2.2));
  o=vec4(c*al,al+sa*(1.-al));
}`
