import { CHALK } from './smokeMoments'

/* The chalk of the launch film's hits (ui/introFilm.ts).

   It is real chalk, not a picture of smoke: 26 million grains squeezed out of the joints between the plates of this very
   dumbbell, carried by simulated air while the dumbbell drops, lifts and turns through them, lit by the film's lamp. The
   camera went with the dumbbell, so whatever is drawn here moves, hides and shades exactly as the dumbbell on screen does.
   It is kept as moments (ui/smokeMoments.ts), one picture each (public/smoke, grey): on top the chalk in front of the dumbbell,
   under it the chalk behind; on the left its light, on the right its thickness. The landing's have two moments each.
   public/smoke/m.webp has small pictures that go with every moment: which way the chalk moves (so the moments flow into each
   other instead of blinking), how much green the plates throw on it, and the shadow and the light it throws on the dumbbell.
   Between them fly crumbs, each a short streak: where one is follows from its number and the time alone. */

export const GRAINS = 620
/** The pictures: how many there are of the slam, and of both hits. */
export const SLAMS = CHALK.slam.length, LANDS = CHALK.land.length, PICTURES = SLAMS + Math.ceil(LANDS / 2)

/** Which two moments an age (s) lies between, and how far; null = it is over. A moment: age (ms), then the middle and half the size of what it shows, in plate radii from the plate. */
export function between(age: number, land: boolean) {
  const m = land ? CHALK.land : CHALK.slam, t = age * 1000, n = m.length
  if (t <= m[0][0] || t >= m[n - 1][0]) return null
  let i = 0
  while (i < n - 2 && t >= m[i + 1][0]) i++
  const a = m[i], b = m[i + 1]
  return { i, a, b, f: Math.max(0, (t - a[0]) / (b[0] - a[0])), back: (t - a[0]) / 1000, on: (b[0] - t) / 1000, first: Math.min(1, (t - m[0][0]) / 8), gone: Math.max(0, t / m[n - 1][0]) }
}

/** Reads the small pictures: 13 moments across, 4 down, each 4 by 2 tiles. `r` goes from the top left, 0 to 1. */
export const SMALL = `
float small(sampler2D s,float n,vec2 k,vec2 r) {
  vec2 e=.5/vec2(48.,102.),u=(vec2(mod(n,13.),floor(n/13.))*vec2(4.,2.)+k+clamp(r,e,1.-e))/vec2(52.,8.);
  return textureLod(s,vec2(u.x,1.-u.y),0.).r;
}
vec2 inside(vec2 w,vec4 b) { return (w-b.xy)/b.zw*vec2(.5,-.5)+.5; }`

export const SMOKE_SHADER = `#version 300 es
precision highp float;
uniform vec2 uRes,uP;
uniform float uR,uLay,uLand,uFade,uRoom,uAge;
uniform vec4 uBox[2];
uniform vec4 uWhen; // the first moment, how far to the next, seconds since the first, seconds to the next
uniform sampler2D uS,uT; // the pictures of the two moments
uniform sampler2D uV;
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
${SMALL}
vec2 speed(float n,vec2 r) {
  vec2 v=vec2(small(uV,n,vec2(0,uLay),r),small(uV,n,vec2(1,uLay),r))*2.-1.;
  return sign(v)*max(abs(v)-.012,0.)*abs(v)*40.;
}
// light and thickness of a moment
vec2 moment(sampler2D s1,float n,vec2 r) {
  float row=uLand>.5?mod(n,2.):uLay;
  vec2 e=.5/vec2(384.,816.),c=clamp(r,e,1.-e),s=vec2(.5);
  vec2 u=(c+vec2(0,row))*s;
  vec2 k=vec2(textureLod(s1,vec2(u.x,1.-u.y),0.).r,textureLod(s1,vec2(u.x+.5,1.-u.y),0.).r);
  vec2 g=smoothstep(vec2(-.12),vec2(-.02),min(r,1.-r)); // the chalk reaches the page's edges: a hard shake may look a little past the picture
  k.y*=k.y;
  return vec2(pow(k.x,2.2),k.y)*g.x*g.y;
}
void main() {
  vec2 w=vec2(gl_FragCoord.x-uP.x,gl_FragCoord.y-(uRes.y-uP.y))/uR;
  // The plate lies on the landing's chalk: only its hole lets some through.
  float under=dot(w,w);
  if(uLand>.5&&under>.05&&under<.8){o=vec4(0);return;}
  float n=uWhen.x,small0=n+uLand*float(${SLAMS});
  vec2 v=mix(speed(small0,inside(w,uBox[0])),speed(small0+1.,inside(w,uBox[1])),uWhen.y);
  // Finer curls than the pictures have, carried along.
  vec2 c=w-v*uAge*.3,z=(vec2(no(c*17.),no(c*17.+40.))-.5)*.022+(vec2(no(c*43.),no(c*43.+9.))-.5)*.010;
  vec2 ra=inside(w-v*uWhen.z+z,uBox[0]),rb=inside(w+v*uWhen.w+z,uBox[1]);
  vec2 k=mix(moment(uS,n,ra),moment(uT,n+1.,rb),uWhen.y);
  if(k.y<.002){o=vec4(0);return;}
  float s=clamp(k.x/k.y,0.,1.),g=mix(small(uV,small0,vec2(2,uLay),ra),small(uV,small0+1.,vec2(2,uLay),rb),uWhen.y);
  // Its own light: white where the lamp is on it, a little of the room in its shadows and of the green near the plates.
  vec3 q=pow(min(s*1.18,1.),1./2.1)*mix(vec3(.87,.94,1.),vec3(1.,.985,.95),smoothstep(.12,.6,s));
  q*=mix(vec3(1),vec3(.80,1.,.86),clamp(g*1.3,0.,.42));
  // Powder, not mist: grains, the more to be seen the thinner it is.
  float a=pow(k.y,.80+.55*smoothstep(.06,.5,uAge)*(1.-uLand)),p=no(c*165.),l=no(c*71.+5.);
  a*=1.+((p-.5)*.50+(l-.5)*.26)*(1.-.8*a);
  q*=1.+(p-.5)*.10;
  a=clamp(a,0.,1.)*uFade;
  o=vec4(q*uRoom*a,a);
}`

/** The crumbs: thrown out of the joints, slowed by the air, then falling. Each is drawn from where it was a moment ago to where it
 *  is. uSide 1 = those in front of the dumbbell, -1 = those behind; uSunk how far the dumbbell has moved down since the hit. A few
 *  come so close to the eye that they are big and out of focus. */
export const GRAIN_VERTEX = `#version 300 es
precision highp float;
uniform vec2 uRes,uP;
uniform float uR,uCam,uAge,uLand,uD,uSide,uSunk;
uniform mat3 uM;
out vec3 vL; // along, across, and how long the streak is, in its own half widths
out float vA,vS;
flat out float vN;
float ha(float n) { return fract(sin(n*12.9898+uLand*4.1)*43758.5453); }
vec3 place(float i,float t) {
  float e=ha(i+3.3)<.4?-1.:1.,a=ha(i+1.)*6.2831853,s=ha(i+2.7),k=3.2+6.*ha(i+6.1);
  vec3 r=vec3(cos(a),sin(a),0);
  bool eye=uLand<.5&&i<5.;
  vec3 p=uLand>.5?r*.99:r*.97+vec3(0,0,e*1.14);
  vec3 u=uLand>.5?r*(1.5+7.*s*s)+vec3(0,0,1.5*ha(i+9.)):r*(5.+34.*s*s)+vec3(0,0,e*(ha(i+9.)-.4)*13.);
  vec3 w=uM*p,v=uM*u;
  if(eye){w=vec3(.6,0,.9);v=vec3((ha(i+4.)-.62)*13.,(ha(i+5.)-.5)*17.,15.+10.*s);k=3.4;}
  w+=v*(1.-exp(-k*t))/k;
  w.y+=uSunk-5.*t*t;
  return w;
}
void main() {
  float i=float(gl_VertexID/6);
  int c=gl_VertexID%6;
  vec2 q=vec2(c==1||c==2||c==4?1.:-1.,c==2||c==4||c==5?1.:-1.);
  float b=ha(i+5.3),x=uAge/(.22+.75*b);
  vec3 w=place(i,uAge),o=place(i,max(uAge-.014,0.));
  float z=uCam/max(uCam-w.z,.35),near=smoothstep(uCam-2.6,uCam-.6,w.z);
  vec2 f=w.xy*z,g=o.xy*uCam/max(uCam-o.z,.35),l=f-g;
  float h=max((.0022+.0062*b*b*b*b)*z*(1.+9.*near),.62*uD/uR),n=length(l);
  vec2 d=n>1e-5?l/n:vec2(1,0),m=(f+g)*.5+d*q.x*(n*.5+h)+vec2(-d.y,d.x)*q.y*h;
  vec2 s=vec2(uP.x,uRes.y-uP.y)+m*uR;
  bool off=uAge<=0.||x>=1.||w.z>uCam-.5||(uLand<.5&&w.z*uSide<0.);
  gl_Position=off?vec4(2,2,0,1):vec4(s/uRes*2.-1.,0,1);
  vL=vec3(q.x*(n*.5+h)/h,q.y,n*.5/h);
  vN=i;
  vS=mix(.55,1.,near);
  vA=(1.-x*x)*mix(.95/(1.+.22*n/h),.07,near)*(.35+.65*smoothstep(-3.2,.6,w.y))*(.55+.45*ha(i+7.7));
}`
export const GRAIN = `#version 300 es
precision highp float;
in vec3 vL;
in float vA,vS;
flat in float vN;
out vec4 o;
void main() {
  // A bright, uneven crumb in front, thinning out behind.
  float on=clamp((vL.x+vL.z+1.)/(2.*vL.z+2.),0.,1.),wide=mix(.25,1.,on)*(1.-.28*sin(atan(vL.y,vL.x-vL.z)*3.+vN*2.4));
  float r=length(vec2(max(abs(vL.x)-vL.z,0.),vL.y/wide)),a=smoothstep(1.,1.-vS,r)*vA*mix(.10,1.,on*on);
  o=vec4(vec3(.96,.95,.91)*a,a);
}`
