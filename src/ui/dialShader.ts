import { FRAGMENT } from './plateShader'

/* Settings' plate: Home's black plate with three things added to its shader. The rim is a ring that turns by itself
   (uSpin, the middle stays still) and has notches to grip; its pieces can each be green or not (uOn); and the plate can be
   divided into portions (uCut, in turns, clockwise from the top) in the colours uInk. */

const CHANGES: [string, string][] = [
  ['uniform sampler2D uA,uB;', 'uniform sampler2D uA,uB;uniform float uSpin[2],uOn[28],uCut[6],uWedge[2],uDay[2];uniform vec3 uInk[3];'],
  // The ring: everything on it is looked up as if it hadn't turned.
  ['  vec2 d=p/max(r,1e-4);\n  float e=.004;', `  vec2 d=p/max(r,1e-4);
  float sp0=r>(uDay[s]>.5?.63:.79)?uSpin[s]:0.,ck=cos(sp0),sk=sin(sp0),an;
  vec2 pr=vec2(ck*p.x-sk*p.y,ck*p.y+sk*p.x),lr=vec2(ck*l.x-sk*l.y,ck*l.y+sk*l.x);
  an=fract(atan(pr.x,pr.y)/6.2831853+1.);
  float e=.004;`],
  ['vec2 u=.5+p*.5/1.02;', 'vec2 u=.5+pr*.5/1.02;'],
  ['  vec2 m=s==0?texture', '  g=vec2(ck*g.x+sk*g.y,ck*g.y-sk*g.x);\n  vec2 m=s==0?texture'],
  ['textureLod(uA,u+l.xy*.005,1.6).r:textureLod(uB,u+l.xy*.005,1.6).r', 'textureLod(uA,u+lr*.005,1.6).r:textureLod(uB,u+lr*.005,1.6).r'],
  ['float sg=fract(atan(p.x,p.y)/6.2831853+1.)*uN[s]', 'float sg=an*uN[s],lit=uOn[s*14+int(sg)]'],
  [`    vec2 st=uSet[s*12+int(min(sg,11.))];
    float up=clamp((st.x*1.03-fr)/.03,0.,1.),in1=band*smoothstep(.012,.018,aw);
    base=mix(mix(base,uCore[s]*.4,in1*max(st.y,up)),uCore[s]*1.45,in1*st.y*up);`, '    base=mix(base,uCore[s]*max(1.,lit),band*min(1.,lit)*smoothstep(.012,.018,aw));'],
  // A day: its hours are painted on the ring in blue, the brighter the greener.
  ['  m*=uTx;', '  m*=uTx;\n  float arc=(s==0?texture(uA,u).b:texture(uB,u).b)*uDay[s]*uTx;'],
  ['  vec3 base=r>.79?uBody:mix(uDish,uCore[s],inside);', '  vec3 base=r>.79?uBody:mix(uDish,uCore[s],inside);\n  base=mix(base,uCore[s]*1.12,arc);'],
  // The portions, with two ridges at the end of each to take hold of.
  ['  if(r>.79&&uN[s]>.5) {', `  if(uWedge[s]>.5&&r<.79&&r>.23) {
    float a=fract(atan(p.x,p.y)/6.2831853+1.),band=smoothstep(.236,.242,r)*(1.-smoothstep(.766,.773,r));
    int k=s*3,w=a<uCut[k]?0:a<uCut[k+1]?1:a<uCut[k+2]?2:3;
    if(w<3)base=mix(base,uInk[w],band);
    for(int i=0;i<4;i++) {
      float c=i==3?0.:uCut[k+i],da=a-c;
      da-=floor(da+.5);
      float y=da*6.2831853*r,gr=(1.-smoothstep(.006,.013,abs(y)))*band;
      base=mix(base,uDish*.35,gr);
      n.xy+=vec2(d.y,-d.x)*sign(y)*gr*.7;
      if(i<3&&uCut[k+i]-(i==0?0.:uCut[k+i-1])>.03) {
        float v2=abs(y+.058)-.014,h2=(1.-smoothstep(.0045,.009,abs(v2)))*(1.-smoothstep(.05,.06,abs(r-.69)));
        base=mix(base,vec3(.80,.78,.70),h2*.85);
      }
    }
  }
  if(r>.955)n.xy+=vec2(d.y,-d.x)*cos(an*6.2831853*96.)*.5*smoothstep(.955,.966,r);
  if(r>.79&&uN[s]>.5) {`],
]
export const DIAL = CHANGES.reduce((s, [from, to]) => {
  if (!s.includes(from)) throw new Error(`plateShader.ts changed, dialShader.ts can't find: ${from.slice(0, 40)}`)
  return s.replace(from, to)
}, FRAGMENT)
