import { FRAGMENT } from './plateShader'
import { SMALL } from './smokeShader'

/* The launch film's shader (ui/introFilm.ts): Home's plate with the rest of a dumbbell behind it, so the plate the film
   lands on is Home's own. The dumbbell is nine round parts on one axis; every pixel goes through them from the nearest to
   the farthest until nothing shows through, which also keeps every edge smooth. uW is the app's name, cast in the rubber
   of the first plate (public/name.webp: how far each point is from the letters, so they stay sharp at any size).
   uDb 1 = the whole dumbbell, 0 = only the plate; uO where its front plate stands; uX how far the black, green and outer
   plates are pulled apart, and from the dumbbell's middle to its ends; uFuel the level and tilt of the fuel; uNm the name
   instead of the lettering; uBore how solid the dark in the hole is; uLift how high it is above the page; uHit the flash as the plates
   slam; uChalk the chalk laid on the plates before the hit, and the marks of it after; uAir, uBox and uV the shadow of the
   chalk in the air (ui/smokeShader.ts). */

const CHANGES: [string, string][] = [
  ['uniform sampler2D uA,uB;', 'uniform sampler2D uA,uB,uW,uV;\nuniform vec4 uAir,uBox[2];\nuniform vec2 uChalk;\nuniform float uDb,uNm,uBore,uLift,uHit;\nuniform vec3 uO,uKey;\nuniform vec4 uX;\nuniform vec2 uFuel;'],
  ['const vec3 KEY=vec3(-.46,.62,.64);', ''],
  ['normalize(KEY)', 'normalize(uKey)'],
  // The name: how far a point is inside its letters, in plate radii (less than 0 outside).
  ['vec3 face(vec2 p', 'float word(vec2 p) {\n  return (textureLod(uW,.5+p*.5/1.02,0.).r-.5)*.1;\n}\nvec3 face(vec2 p'],
  // The name covers the lettering, so that isn't even looked up there: close up it is the whole screen.
  ['  vec2 g=vec2(H(', '  bool nm=uNm>.5&&s==0;\n  vec2 g=vec2(0),m=vec2(0);\n  if(!nm) {\n  g=vec2(H('],
  ['  vec2 m=s==0?', '  m=s==0?'],
  ['  m*=uTx;', '  m*=uTx;\n  }'],
  ['smoothstep(.0,.25,H(u,s)*uTx)', 'smoothstep(.0,.25,nm&&abs(r-f)>.02?0.:H(u,s)*uTx)'],
  ['  float hs=s==0?', '  float hs=nm?0.:s==0?'],
  ['  float eb=(', `  if(nm) {
    float y=.004,z=word(p),j=clamp((z+.003)/.017,0.,1.);
    if(j>0.&&j<1.)g=vec2(word(p+vec2(y,0))-word(p-vec2(y,0)),word(p+vec2(0,y))-word(p-vec2(0,y)))/(2.*y)*4.6*j*(1.-j);
    m=vec2(smoothstep(-.8,.8,z*uR*max(cs,.3)));
  }
  float eb=(`],
  ['  ao*=1.-.5*hs*', '  if(nm)hs=smoothstep(-.012,.01,word(p+l.xy*.02));\n  ao*=1.-.5*hs*'],
  ['void main() {', `${SMALL}
// How much of the lamp gets through the chalk in the air at a point of the picture.
float clear(vec2 p) {
  if(uAir.z<=0.)return 1.;
  float a=small(uV,uAir.x,vec2(3,0),inside(p,uBox[0])),b=small(uV,uAir.x+1.,vec2(3,0),inside(p,uBox[1]));
  return mix(1.,mix(a,b,uAir.y),uAir.z);
}
// The light the chalk throws around itself.
float bounce(vec2 p) {
  if(uAir.z<=0.)return 0.;
  float a=small(uV,uAir.x,vec2(3,1),inside(p,uBox[0])),b=small(uV,uAir.x+1.,vec2(3,1),inside(p,uBox[1])),c=mix(a,b,uAir.y);
  return c*c*uAir.z;
}
// Chalk on rubber: rubbed on in patches, k = how much.
vec3 chalky(vec3 b,vec2 p,float k) {
  if(k<=0.)return b;
  float n=no(p*1.9)*.5+no(p*5.3+4.)*.3+no(p*21.)*.2;
  return mix(b,vec3(.52,.53,.51),k*smoothstep(.22,.92,n)*(.55+.45*no(p*90.))*(.7+.3*no(p*210.)));
}
// Where part i stands on the axis (from the middle), half its width, its radius, and what it is made of: 0 black rubber,
// 1 green, 2 steel, 3 the fuel in its glass.
vec4 part(int i) {
  int k=i<4?i:8-i;
  vec4 q=k==0?vec4(uX.w,.1,1.,0.):k==1?vec4(1.03+uX.y,.12,.9,1.):k==2?vec4(.79+uX.x,.1,.7,0.):k==3?vec4(.61,.07,.43,2.):vec4(0,.54,.33,3.);
  if(i>4)q.x=-q.x;
  return q;
}
vec3 rubber(vec3 n,vec3 b,vec3 l,vec3 v,vec3 up) {
  float f=max(dot(n,normalize(l+v)),0.);
  vec3 c=b*(.2+1.05*max(dot(n,l),0.))+vec3(1.,.98,.94)*(.07*pow(f,9.)+.12*pow(f,60.));
  return c+vec3(.46,.62,.54)*.2*pow(1.-max(dot(n,v),0.),2.6)*(.35+.65*max(dot(n,up),0.));
}
vec3 steel(vec3 n,vec3 p,vec3 l,vec3 v) {
  bool flat1=abs(n.z)>.5;
  vec3 t=flat1?normalize(vec3(-p.y,p.x,0)):normalize(cross(n,vec3(0,0,1)));
  return metal(n,t,l,v,vec3(.42,.44,.43),1.)*(.88+.24*no(vec2(flat1?length(p.xy)*420.:p.z*420.,2.)));
}
vec3 fuel(vec3 p,vec3 d,float r,vec3 l,vec3 v,vec3 up) {
  vec3 n=vec3(p.xy/r,0),s=normalize(up+vec3(0,0,uFuel.y));
  // through the glass: how far the ray goes, and how much of that is fuel
  float w=min(-2.*dot(p.xy,d.xy)/max(dot(d.xy,d.xy),1e-4),3.),f=dot(p,s)-uFuel.x*r,g=dot(p+d*w,s)-uFuel.x*r;
  float lit=max(dot(n,l),0.),e=1.-max(dot(n,v),0.),h=max(dot(n,normalize(l+v)),0.);
  vec3 c=vec3(.004,.018,.011)+vec3(.05,.09,.07)*e*e;
  if(f<0.) {
    c=mix(vec3(.12,.86,.30),vec3(.02,.42,.13),smoothstep(0.,1.9*r,g<0.?w:w*f/(f-g)))*(.55+.65*lit);
    // light that went through the fuel gathers on the far side
    c+=vec3(.20,.85,.30)*.55*pow(max(dot(n,-normalize(vec3(l.xy,1e-4))),0.),3.);
  } else if(g<0.)c=vec3(.16,.80,.34);
  c+=vec3(.55,1.,.66)*.6*smoothstep(.02,.0,abs(f));
  c*=1.-.5*pow(e,3.);
  // the glass: the lamp's reflection, a clean strip, and a thin one along the other side
  return c+vec3(1.,1.,.97)*(.5*smoothstep(.972,.98,h)+.16*pow(h,30.))+vec3(.6,.75,.68)*.35*smoothstep(.72,.8,e)*(1.-smoothstep(.86,.95,e));
}
// One pixel of the dumbbell; the colour is already multiplied by how much of the pixel it covers.
vec4 dumbbell(vec3 a,vec3 d,vec3 l,vec3 v) {
  vec3 C=vec3(0),up=vec3(uM[0].y,uM[1].y,uM[2].y);
  float K=0.,A=max(dot(d.xy,d.xy),1e-9),sn=sqrt(A),cs=abs(d.z),B=dot(a.xy,d.xy),X=a.x*d.y-a.y*d.x,D=abs(X)/sn,px=1./uR;
  bool near=d.z<0.;
  float sg=near?1.:-1.,dz=cs<1e-5?-sg*1e-5:d.z,last=0.,lr=0.;
  a.z+=uX.w;
  for(int j=0;j<9;j++) {
    vec4 q=part(near?j:8-j);
    float gap=j==0?0.:(last-q.x)*sg-q.y;
    last=q.x-sg*q.y;
    // the bar, where the plates are still apart
    if(gap>.004&&D<.17+px) {
      float t=(-B-sqrt(max(.0289*A-X*X,0.)))/A,z=a.z+d.z*t,o=(z-q.x)*sg-q.y;
      float k=clamp((.17-D)*uR+.5,0.,1.)*clamp(o*sn*uR+.5,0.,1.)*step(o,gap+px);
      if(k>0.) {
        vec3 hp=vec3(a.xy+d.xy*t,z);
        C+=(1.-K)*k*steel(vec3(hp.xy/.17,0),hp,l,v);
        K+=(1.-K)*k;
      }
    }
    float r=q.z;
    if(D<r+px) {
      int mt=int(q.w+.5);
      // its face
      float t=(q.x+sg*q.y-a.z)/dz;
      vec2 f=a.xy+d.xy*t;
      float rr=length(f),k=t>0.?clamp((r-rr)*uR*cs+.5,0.,1.):0.;
      if(k>0.) {
        vec3 c;
        if(near&&j==0) {
          c=face(f,0,l,v,cs);
          if(rr<.1) {
            // down the hole: its steel wall runs away into the dark
            vec3 w=a+d*(-B+sqrt(max(.01*A-X*X,0.)))/A;
            c=mix(c,metal(vec3(-w.xy/.1,0),vec3(0,0,1),l,v,vec3(.3,.32,.31),.6)*exp(-max(q.x+q.y-w.z,0.)*17.),clamp((.1-rr)*uR*cs+.5,0.,1.));
          }
        } else {
          vec3 n=normalize(vec3(f/max(rr,1e-4)*pow(clamp((rr-r+.07)/.07,0.,1.),2.2)*.9,sg));
          c=mt==2?steel(n,vec3(f,q.x),l,v):rubber(n,chalky(mt==1?uCore[1]:uBody,f+q.x*3.,uChalk.x*.32+uChalk.y*.24),l,v,up);
          c*=1.-.62*exp(-max(rr-lr,0.)/.06)*exp(-max(gap,0.)/.12);
        }
        C+=(1.-K)*k*c;
        K+=(1.-K)*k;
      }
      // its edge
      if(K<.996&&D<r) {
        t=(-B-sqrt(max(r*r*A-X*X,0.)))/A;
        float z=a.z+d.z*t,o=(z-q.x)/q.y;
        k=t>0.?clamp((r-D)*uR+.5,0.,1.)*clamp((o*sg+1.)*q.y*sn*uR+.5,0.,1.)*step(o*sg,1.+2.*px/(q.y*max(sn,.02))):0.;
        if(k>0.) {
          o=clamp(o,-1.,1.);
          vec3 hp=vec3(a.xy+d.xy*t,z),c;
          if(mt==3){c=fuel(hp,d,r,l,v,up);if(uChalk.y>0.)c=mix(c,vec3(.50,.51,.48),uChalk.y*(.03+.20*smoothstep(.3,1.,dot(hp.xy/r,up.xy)))*(.4+.6*no(vec2(hp.z*60.,atan(hp.y,hp.x)*20.))));}
          else {
            vec3 n=normalize(vec3(hp.xy/r,pow(abs(o),6.)*sign(o)*.8));
            if(mt==2)c=steel(n,hp,l,v);
            else {
              float y=atan(hp.y,hp.x)*150.;
              n.xy+=(vec2(no(vec2(z*190.,y)),no(vec2(z*190.+9.,y)))-.5)*.12;
              c=rubber(normalize(n),chalky(mt==1?uCore[1]:uBody,vec2(y*.022,z*2.+q.x),uChalk.y*(.10+.24*smoothstep(.6,1.,abs(o))+.40*smoothstep(.2,1.,dot(normalize(n),up)))),l,v,up);
              if(mt==0)c*=1.-.35*smoothstep(.2,.0,abs(o));
            }
          }
          c*=1.-.5*exp(-(1.-abs(o))*q.y/.018);
          C+=(1.-K)*k*c;
          K+=(1.-K)*k;
        }
      }
    }
    lr=r;
    if(K>.996)break;
  }
  return vec4(C,K);
}
void main() {`],
  ['  vec3 la=a*uM', '  vec3 la=(a-uO)*uM'],
  ['  // the plate itself\n', `  if(uDb>0.) {
    vec4 k=dumbbell(la,ld,l,v);
    float s3=.5*(1.-smoothstep(.7-.3*uLift,1.36+.5*uLift,length(w-vec2(.085,-.115)*(1.+2.4*uLift)))),
      s4=.5*(1.-uLift)*(1.-smoothstep(.94-.2*uLift,1.07+.2*uLift,length(w-vec2(.0255,-.0345)*(1.+2.4*uLift))));
    float bo=bounce(w);
    // In its shadow, in its light, and seen through the bright air in front of the lens.
    k.rgb=(k.rgb*(1.+.9*uHit)*mix(.34,1.,clear(w))*(1.+1.5*bo)+vec3(.95,.97,1.)*.045*bo*k.a)*(1.+(ha(floor(gl_FragCoord.xy*.5)+fract(uAir.y*7.)*31.)-.5)*.16*uAir.z);
    o=vec4(pow(clamp(k.rgb/max(k.a,1e-4),0.,1.),vec3(1./2.2))*k.a,k.a+(1.-(1.-s3)*(1.-s4))*uShade*(1.-k.a));
    return;
  }
  // the plate itself
`],
  // Just landed: the dark of the bar is still in the hole.
  ['  float nz=abs(', '  if(hole&&uBore>0.) {\n    c*=al;\n    al=mix(al,1.,uBore);\n    c/=max(al,1e-4);\n  }\n  float nz=abs('],
]
export const FILM = CHANGES.reduce((s, [from, to]) => {
  if (!s.includes(from)) throw new Error(`plateShader.ts changed, filmShader.ts can't find: ${from.slice(0, 40)}`)
  return s.replace(from, to)
}, FRAGMENT)
