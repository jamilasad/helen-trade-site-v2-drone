/*
  Lab sea (products lab, round 4): open water seen straight down from about 200 m, for StowUnfold only (the journey's
  sea, src/scripts/seadrone.ts, is left alone). Everything moves because it is computed, not wobbled:
  - swell and wind waves: a sum of directional waves with sharpened crests, each at its own deep-water speed, so the
    pattern visibly travels (down and to the right, the way the plate's crests run);
  - water colour with depth: dark in the troughs, turquoise where light comes through the crests, the sky in the facets;
  - sun glitter from fine ripples that run fast in three directions, so the sparkle changes every frame;
  - whitecaps that break on crests, spread and dissolve, riding with the waves;
  - around the ship: foam along the hull, a bow wave, and behind her a churned wash and Kelvin arms that trail and fade;
  - slow cloud shadows.
  Round 5: the Codex wake (lab/wake-*, setWake) laid under her, hull box on hull box: two copies stretched astern from
  the stem and cross-faded so the foam streams back past her while the bow wave stays on the stem, the bow wave
  breathing, brighter with speed. The procedural ship foam is halved under it so the two agree. Round 9: right behind
  the stern (where the copies hardly move) a froth streaming astern breaks the art up, so that wash flows too.
  Round 6 (the berth): the wake and the bow wave die away with her speed (at rest only a thin lap along the hull); what
  wake there is stays in the water when she is pushed sideways (Ex.yz: the water's sideways shift since the berth
  began); and as the port comes in the water is sheltered (Ex.x): the swell and the wind waves calm, the whitecaps stop,
  the current slows and the colour turns to the journey's harbour water, so the hand-over does not show.
  The plate (lab/sea-1536) only adds fine colour detail, advected with the flow (two scrolling samples, cross-faded),
  never a fixed backdrop. No dependencies. Returns null without WebGL (the CSS plate then stays).
*/
import { fileBitmap } from '../near';
export interface LabSea {
  /** cam = [tx, ty, z]: screen css px = world * z + t. World px are plate px. */
  draw(time: number, cam: [number, number, number], ship: LabShip): void;
  /** The wake art (foam with alpha) and its hull box [x0, y0, w, h] in px of an image of size `of`, bow at the right. */
  setWake(img: HTMLImageElement | ImageBitmap, hull: [number, number, number, number], of: [number, number]): void;
  resize(w: number, h: number, dpr: number): void;
  destroy(): void;
}
/** Hull centre line from stern (sx, sy) to bow (bx, by) in world px, half beam, speed 0..1, wake length (world px);
 *  shelter 0..1 (harbour water) and off: how far (world px) the water has moved sideways past her (her wake goes with it);
 *  stir 0..1: how hard she is being pushed sideways (round 3f: the water heaps on her leading side, churns behind her). */
export interface LabShip { sx: number; sy: number; bx: number; by: number; half: number; speed: number; wake: number; shelter?: number; off?: [number, number]; stir?: number }

const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FS = `precision highp float;
uniform sampler2D tex;uniform sampler2D wk;uniform vec4 Wb;uniform vec4 R;uniform vec3 C;uniform float T;uniform vec4 Hull;uniform vec4 Mot;uniform vec2 Px;uniform vec4 Ex;
const float MPX=.12;                                   // metres per world px (the ship is about 150 m long)
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
// round 19 (speed): the noise's corners come from a small table (unit 2) that the chip blends itself: one look-up instead of
// four sums and three mixes, the same noise to the eye (NT px a side, repeating)
uniform sampler2D nz;
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return texture2D(nz,(i+f+.5)/256.).r;}
const mat2 RO=mat2(1.6,1.2,-1.2,1.6);                 // each octave turned and doubled: no grid-aligned streaks
// and the four layers of it that foam, froth and cloud shadows are made of are added up once, at the start, into a second
// table (unit 3, BAKE): another four look-ups less each time
uniform sampler2D fb;
float fbm(vec2 p){return texture2D(fb,p/32.).r;}
// one wave with a sharpened crest (troughs broad, crests narrow, like trochoidal waves); x in metres
void wv(vec2 x,vec2 d,float lam,float A,float sh,float ph,inout float h,inout vec2 g){
  float k=6.2832/lam,w=sqrt(9.81*k),th=k*dot(d,x)-w*T+ph;
  float s=max(sin(th)*.5+.5,1e-4),q=pow(s,sh);
  h+=A*(2.*q-1.);
  g+=A*sh*(q/s)*cos(th)*k*d;
}
// one copy of the wake art, stretched astern by c (0..1) about the stem: dl = (px astern of the stem, px off her centre
// line). Round 3g: astern of her, inside her beam, that stretch would bring the art's cut-out of her hull out past her
// stern (a calm patch the shape of her stern), so there the copy is stretched about her stern instead (the cut-out stays
// under her), cross-faded back to the stem stretch a little further astern and out at her sides
vec4 wkS(vec2 dl,float c,float br,float len,float hb){
  vec2 st=br*vec2(1.+.1*c,1.+.05*c),s=dl/st;
  vec2 u=vec2(Wb.x-s.x/len*Wb.y,Wb.z+s.y/hb*Wb.w),i=step(vec2(0.),u)*step(u,vec2(1.));
  vec4 A=texture2D(wk,u)*i.x*i.y;
  float m=smoothstep(len-hb*.25,len,dl.x)*(1.-smoothstep(len*st.x+hb*.4,len*st.x+hb*1.6,dl.x))*(1.-smoothstep(.85,1.2,abs(s.y)/hb));
  if(m<.001)return A;
  vec2 v=vec2(Wb.x-(len*1.012+max(dl.x-len,0.)/st.x)/len*Wb.y,u.y),j=step(vec2(0.),v)*step(v,vec2(1.));
  return mix(A,texture2D(wk,v)*j.x*j.y,m);
}
void main(){
  vec2 sp=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y)/R.z;          // css px from the stage's top-left
  vec2 w=(sp-C.xy)/C.z;                                          // world px
  vec2 x=w*MPX;                                                  // metres
  // ---- waves: swell, then wind waves (their phase bent a little by slow noise, so nothing repeats), then ripples
  float hs=0.,hw=0.;vec2 g=vec2(0.),gw=vec2(0.);
  float shl=Ex.x,swA=1.-.8*shl,wiA=1.-.55*shl;                  // sheltered: the swell is kept out, the wind waves shorten
  wv(x,normalize(vec2(.41,.91)),95.,.9*swA,1.5,0.,hs,g);
  wv(x,normalize(vec2(.52,.85)),58.,.38*swA,1.5,1.7,hs,g);
  float bend=fbm(x*.012)*9.;
  wv(x,normalize(vec2(.2,.98)),24.,.3*wiA*wiA,2.,4.1+bend,hw,gw);
  wv(x,normalize(vec2(.78,.63)),15.,.19*wiA,2.2,2.3-bend,hw,gw);
  wv(x,normalize(vec2(-.12,.99)),9.5,.1*wiA,2.,.6+bend*.7,hw,gw);
  wv(x,normalize(vec2(.92,.4)),6.1,.055,1.6,5.2,hw,gw);
  g+=gw;
  vec2 gr=vec2(0.);float hr=0.;
  wv(x,normalize(vec2(.55,.84)),2.7,.017,1.,3.3,hr,gr);
  wv(x,normalize(vec2(-.35,.94)),1.9,.012,1.,1.1,hr,gr);
  wv(x,normalize(vec2(.97,.25)),1.35,.009,1.,4.4,hr,gr);
  vec2 q=RO*x*.9+vec2(T*.9,T*.55);                              // capillary chop, fast, in a turned frame
  gr+=vec2(vn(q+vec2(.5,0.))-vn(q-vec2(.5,0.)),vn(q+vec2(0.,.5))-vn(q-vec2(0.,.5)))*.07;
  // ---- the ship: a = distance behind the stern along her course, l = across it, f = along the hull 0..1
  vec2 ax=normalize(Hull.zw-Hull.xy),nx=vec2(-ax.y,ax.x);
  vec2 rs=w-Hull.xy;float a=-dot(rs,ax),l=dot(rs,nx),len=length(Hull.zw-Hull.xy);
  float hb=Mot.x,spd=Mot.y,Lw=max(Mot.z,1.),ap=max(a,0.);
  // the wake is in the water: when the water has moved sideways past her (the berth), it went with the water
  vec2 rsw=rs-Ex.yz;float aw=-dot(rsw,ax),lw=dot(rsw,nx),apw=max(aw,0.);
  float left=exp(-length(Ex.yz)/(hb*2.2));                       // and it breaks up as she leaves it behind
  float f=clamp(dot(rs,ax)/len,0.,1.);
  float hlf=hb*(f>.86?(1.-f)/.14*.9+.1:1.);                     // the hull narrows to the bow over its last 14 %
  float dout=length(w-(Hull.xy+ax*f*len))-hlf;                  // px outside the hull
  float sw=smoothstep(.18,.6,spd);                               // under way (moored at 0.16: no wake, only lapping)
  // only pixels near her pay for the ship's water (most of the frame is open sea)
  bool near=(a>-len-hb*4.&&a<Lw*3.&&abs(l)<hb*5.+ap*.5)||(aw>-len-hb*4.&&aw<Lw*3.&&abs(lw)<hb*5.+apw*.5);
  float churn=0.,calm=1.,armB=0.,ech=0.,swept=0.,ridge=0.;
  if(near){
    // round 3f, the berth's sideways push (Ex.w: how hard she is being moved, 0..1). The water she moves into heaps in
    // a foaming ridge along her leading side; the water she leaves churns behind her trailing side, eddying, in a band
    // that thins away from the hull. Both settle as she touches (Ex.w back to 0: only the thin lap, as the journey has)
    float stir=Ex.w,lt=l*sign(dot(Ex.yz,nx)+1e-4);              // lt > 0: her trailing side
    float inH=smoothstep(-len-hb*.4,-len+hb*.7,a)*(1.-smoothstep(-hb*.7,hb*.2,a));   // alongside her, stern to stem
    swept=stir*inH*step(0.,lt)*smoothstep(-2.,8.,dout)*exp(-max(dout,0.)/(hb*1.15))*(.55+.45*fbm(RO*w*.03+vec2(T*.25,-T*.2)));
    ridge=stir*inH*step(lt,0.)*step(-3.,dout)*exp(-max(dout,0.)/(3.+hb*.14));
    calm*=1.-.55*clamp(swept*1.6,0.,1.);
    g+=swept*(vec2(fbm(RO*w*.06+T*vec2(.7,-.9)),fbm(RO*w*.06-T*vec2(.8,.6)+3.))-.5)*.45;
    churn=smoothstep(-hb*.1,hb*.7,aw)*exp(-apw/Lw)*exp(-lw*lw/(hb*hb*(.32+apw*.0035)))*sw*left;
    calm=1.-.75*clamp(churn*2.,0.,1.);                           // the wash flattens the small waves
    g=g*mix(1.,.6,clamp(churn*2.,0.,1.));
    g+=churn*(vec2(fbm(RO*w*.05+T*.9),fbm(RO*w*.05-T*.8+7.))-.5)*.35;
    // Kelvin arms: short feathered crests along two lines at 19.5 degrees, fading behind her
    float arm=abs(abs(lw)-(hb*.85+apw*.354));
    armB=step(0.,aw)*exp(-arm*arm/(30.+apw*.25))*exp(-apw/(Lw*1.3))*sw*left;
    ech=sin(apw*.11+vn(w*.02)*4.-T*1.8);                          // short crests, not evenly spaced
    g+=armB*ech*.16*(nx*sign(lw)*.8-ax*.6);
  }
  g+=gr*calm;
  // ---- the plate, as fine detail only: two samples flowing with the waves and cross-faded; its blur is taken away
  // (colour grain) and its slope becomes small bumps (so the glitter follows its ripples too)
  vec3 det=vec3(0.);
  if(R.w>.5){
    vec2 uv=w/Px,fl=normalize(vec2(.41,.91))*2.2*(1.-.7*shl)/MPX/Px*5.;   // 2.2 m/s (less in the harbour), over a 5 s cycle
    float p0=fract(T/5.),p1=fract(T/5.+.5),w0=1.-abs(2.*p0-1.),w1=1.-w0;
    vec2 u0=uv-fl*p0,u1=uv-fl*p1+vec2(.37,.21),ex=vec2(1./1024.,0.),ey=vec2(0.,1./1024.);
    vec3 lw=vec3(.3,.5,.2);
    det=(texture2D(tex,u0).rgb-texture2D(tex,u0,3.5).rgb)*w0+(texture2D(tex,u1).rgb-texture2D(tex,u1,3.5).rgb)*w1;
    det=clamp(det,-.07,.07);
    vec2 b0=vec2(dot(texture2D(tex,u0+ex).rgb-texture2D(tex,u0-ex).rgb,lw),dot(texture2D(tex,u0+ey).rgb-texture2D(tex,u0-ey).rgb,lw));
    vec2 b1=vec2(dot(texture2D(tex,u1+ex).rgb-texture2D(tex,u1-ex).rgb,lw),dot(texture2D(tex,u1+ey).rgb-texture2D(tex,u1-ey).rgb,lw));
    vec2 db=(b0*w0+b1*w1)*1.6;
    g+=db*min(1.,.3/max(length(db),1e-3))*calm;
  }
  vec3 n=normalize(vec3(-g,1.));
  // ---- light: early sun from the upper left, a camera straight above the stage's centre
  vec2 ctr=R.xy/R.z*.5;
  vec3 V=normalize(vec3((ctr-sp)/(length(ctr)*2.4),1.));
  vec3 L=normalize(vec3(-.46,-.58,.67));
  float fres=.02+.98*pow(1.-max(dot(n,V),0.),5.);
  vec3 rf=reflect(-V,n);
  vec3 sky=mix(vec3(.80,.84,.82),vec3(.36,.55,.68),smoothstep(.0,.85,rf.z));
  float crest=clamp(hs*.25+hw*.75,-1.,1.);                      // -1 deep trough .. 1 crest
  vec3 deep=vec3(.018,.235,.27),turq=vec3(.045,.47,.47);
  vec3 body=mix(deep,turq,smoothstep(-.6,1.,crest)*.7)*(.78+.5*max(dot(n,L),0.)-.12*n.z);
  // sun through the crest faces that lean towards the light
  body+=vec3(.02,.16,.14)*smoothstep(.2,1.,crest)*max(dot(normalize(vec3(-g*3.,1.)).xy,-L.xy),0.)*1.2;
  // ---- whitecaps: cells drifting with the wind waves; each breaks on a crest, spreads, and dissolves
  vec2 wd=normalize(vec2(.3,.95)),wn=vec2(-wd.y,wd.x);
  vec2 xc=x-wd*T*3.2;
  float cs=24.,caps=0.;
  vec2 ci=floor(xc/cs);
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
    vec2 c=ci+vec2(float(i),float(j));
    float r1=h21(c),r2=h21(c+17.3),r3=h21(c+31.7);
    float per=6.+6.*r3,life=fract(T/per+r1*7.);
    float on=step(.4,r2);
    vec2 d=xc-(c+vec2(r1,r2))*cs;
    float sz=2.+6.5*life;
    vec2 dd=vec2(dot(d,wd),dot(d,wn));
    caps+=on*smoothstep(0.,.05,life)*exp(-life*3.8)*1.35*exp(-(dd.x*dd.x/(sz*sz*.28)+dd.y*dd.y/(sz*sz*1.9)));
  }
  float lace=fbm(RO*x*.8+vec2(T*.12,-T*.07));
  float foamC=smoothstep(.22,.7,caps*(.4+1.1*lace)*smoothstep(-.4,.4,crest))*(1.-shl);   // no whitecaps in the basin
  // ---- the ship's foam: along the hull, piled at the stem and spreading in a feathered V, then behind her the wash
  // (aerated water, foam in patches that break up as they fall astern) and the arms
  float shipFoam=0.;
  if(near){
    float froth=.5+.5*fbm(RO*w*.08+T*vec2(1.1,-.7));
    float side=(1.-smoothstep(-hb*.4,hb*.2,a))*smoothstep(-len-hb*1.5,-len-hb*.5,a);   // along the sides and round the stem
    float bow=smoothstep(.7,1.,f);
    // at rest only a thin lap along her sides; under way it thickens, most at the bow
    float hullFoam=side*step(-3.,dout)*exp(-max(dout,0.)/(2.+spd*(10.+bow*20.)))*(.14+spd*(.68+bow*.6))*froth;
    vec2 rb=w-Hull.zw-Ex.yz;float ab=-dot(rb,ax),abp=max(ab,0.),lb=abs(dot(rb,nx));   // abp keeps every exp() finite ahead of her (0*inf = NaN)
    float vl=lb-(hb*.35+abp*.38);
    float bowV=left*step(0.,ab)*exp(-vl*vl/(14.+abp*.5))*exp(-abp/(len*.3+1.))*sw*(.35+.65*fbm(RO*w*.05-ax*T*1.5))*(.6+.4*sin(abp*.09-T*2.));
    float cushion=exp(-length(rb)/(hb*.5))*spd*.8*froth;         // the water heaped at the stem: only under way
    vec2 wl=vec2(dot(w,ax),dot(w,nx));                           // foam in the wash is drawn out along her course
    float t1=fbm(wl*vec2(.018,.06)+vec2(T*.2,-T*.15)),t2=fbm(RO*(wl*vec2(.05,.14))-vec2(T*.5,0.));
    float wash=churn*smoothstep(.42,.82,t1*.65+t2*.45+.22*exp(-ap/(Lw*.25)));
    float arms=armB*smoothstep(.15,.95,(ech*.35+.65)*(.35+.8*fbm(RO*w*.07)));
    shipFoam=(hullFoam+bowV*.8+cushion+arms*.35+wash*.8)*(Mot.w>.5?.5:1.);
    float eddy=fbm(RO*w*.045+vec2(T*.35,-T*.28)),bub=fbm(RO*w*.11-vec2(T*.6,T*.4));
    shipFoam+=swept*smoothstep(.45,.85,eddy*.6+bub*.5+.2*exp(-max(dout,0.)/(hb*.35)))*.85+ridge*(.45+.55*froth)*.9;
  }
  // ---- the wake art: its hull box on hers (Wb: stem u, hull length u, centre v, half beam v). Two copies stretched
  // astern about the stem and cross-faded: the foam streams back, the bow wave stays put and breathes a little
  vec4 wa=vec4(0.);
  if(Mot.w>.5){
    float d=len-dot(rsw,ax);                                     // px astern of the stem (where the water has taken it)
    float br=1.+.03*sin(T*2.1)*exp(-max(d,0.)/(len*.1));
    float c0=fract(T/2.4),c1=fract(T/2.4+.5),k0=1.-abs(2.*c0-1.);
    wa=(wkS(vec2(d,lw),c0,br,len,hb)*k0+wkS(vec2(d,lw),c1,br,len,hb)*(1.-k0))*clamp(.45+.6*spd,0.,1.)*smoothstep(.03,.32,spd)*left;   // gone when she stops
    // round 9: right behind her stern the copies are stretched about the stern, so the churned water there stood still.
    // A froth that streams astern with the water (and slowly boils) now breaks the art up there; further astern the
    // stretch carries it, so this fades out over about half her length
    float ast=max(d-len,0.),nearS=smoothstep(len*.86,len*.99,d)*exp(-ast/(len*.5));
    if(nearS>.01&&wa.a>.004){
      float run=(45.+80.*spd)*T;                                   // world px the water has run astern
      vec2 fp=vec2(d-run,lw*1.5)/(hb*.5);
      float fr=fbm(RO*fp+vec2(T*.23,-T*.19)),fb=fbm(RO*(fp*2.2)-vec2(T*.55,T*.4)+5.);
      float k=mix(1.,.3+1.15*smoothstep(.28,.74,fr*.72+fb*.42),nearS);
      wa=min(wa*k,vec4(1.));
    }
  }
  // ---- cloud shadows, slow
  float cl=smoothstep(.48,.78,fbm(x*.0042+vec2(T*.011,T*.006)));
  // ---- compose
  vec3 col=mix(body,sky,fres)*(1.-.22*cl);
  col+=det*(.55+.6*smoothstep(-.4,1.,crest));                    // the plate's grain, riding the swell
  // glitter: where the sun can glint at all (a lobe), tiny facets catch it for a moment each (twinkling sparkles)
  vec3 Hv=normalize(L+V);float nh=max(dot(n,Hv),0.),lobe=pow(nh,170.);
  vec2 sc=floor(w*.8);float tw=floor(T*9.+h21(sc)*9.);
  float spark=step(1.-lobe*.45,h21(sc+tw*1.31));
  float glit=(pow(nh,1600.)*3.+lobe*.06+spark*1.1)*(1.-.85*cl)*calm;
  col+=vec3(1.,.93,.80)*glit;
  col=mix(col,vec3(.26,.60,.58),clamp(churn*1.2,0.,1.)*.55);      // aerated water in the wash: pale turquoise
  col=mix(col,vec3(.24,.56,.55),clamp(swept*1.3,0.,1.)*.4);       // and where she has been pushed out of it
  float foam=clamp(foamC+shipFoam,0.,1.);
  vec3 fc=vec3(.90,.95,.95)*(.82+.25*max(dot(n,L),0.))*(1.-.18*cl);
  col=mix(col,fc,foam*.9);
  col=col*(1.-wa.a)+wa.rgb*(.92+.12*max(dot(n,L),0.));          // premultiplied foam, lit a touch by the swell
  // the basin: the journey's harbour water, keeping this water's own light and shade. Round 3d: retuned to the journey's
  // water as it is drawn now (deeper, about rgb 21 82 88, and more textured), so the cross-fade is texture, not tone
  col=mix(col,vec3(.047,.294,.312)+(col-vec3(.03,.26,.29))*.85,shl*.88);
  gl_FragColor=vec4(col,1.);
}`;

/* round 19 (speed): fbm's table, 32 x 32 cells of the coarsest layer, each layer twice as fine and half as strong, repeating */
const BAKE = `precision highp float;uniform float N;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
void main(){vec2 q=gl_FragCoord.xy/N;float s=0.,a=.5,m=32.;
  for(int o=0;o<4;o++){vec2 p=q*m+vec2(.37,.61)*float(o),i=floor(p),f=fract(p);f=f*f*(3.-2.*f);float k=float(o)*37.;
    #define H(x,y) h21(mod(i+vec2(x,y),m)+k)
    s+=a*mix(mix(H(0,0),H(1,0),f.x),mix(H(0,1),H(1,1),f.x),f.y);a*=.5;m*=2.;}
  gl_FragColor=vec4(vec3(s),1.);}`;

/* round 13 (speed): the shaders compile in the background. With KHR_parallel_shader_compile (Chrome, Edge, Firefox)
   the driver compiles on its own thread and we only look again once it says it is done; without it, compiling, linking
   and the plate's upload are still separate tasks with a breath between. It used to be one 120 ms task on a phone. */
const later = () => new Promise<void>((ok) => {
  const ric = (window as unknown as { requestIdleCallback?: (f: () => void, o: { timeout: number }) => void }).requestIdleCallback;
  if (ric) ric(() => ok(), { timeout: 120 }); else setTimeout(ok, 16);
});
export async function createLabSea(canvas: HTMLCanvasElement, plate: HTMLImageElement | null): Promise<LabSea | null> {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'default' });
  if (!gl) return null;
  const par = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null;
  const plateBm = plate ? fileBitmap(plate, { size: [1024, 1024] }) : Promise.resolve(null);   // decoding meanwhile
  const sh = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const vs = sh(gl.VERTEX_SHADER, VS);
  if (!par) await later();
  const fs = sh(gl.FRAGMENT_SHADER, FS);
  const pr = gl.createProgram()!, pb = gl.createProgram()!;
  gl.attachShader(pr, vs);
  gl.attachShader(pr, fs);
  if (!par) await later();
  gl.linkProgram(pr);
  gl.attachShader(pb, vs);
  gl.attachShader(pb, sh(gl.FRAGMENT_SHADER, BAKE));
  gl.linkProgram(pb);
  if (par) {
    const t0 = performance.now();
    while (!(gl.getProgramParameter(pr, par.COMPLETION_STATUS_KHR) && gl.getProgramParameter(pb, par.COMPLETION_STATUS_KHR)) && performance.now() - t0 < 8000) await new Promise((ok) => setTimeout(ok, 32));
  } else await later();
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS) || !gl.getProgramParameter(pb, gl.LINK_STATUS)) {
    for (const s of [vs, fs]) if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(s));
    return null;
  }
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const use = (q: WebGLProgram) => {
    gl.useProgram(q);
    const loc = gl.getAttribLocation(q, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  };
  // the noise tables (round 19): the corners, then the layers added up by the chip itself (BAKE)
  const table = (unit: number, n: number, px: Uint8Array | null) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    const f = px ? gl.LUMINANCE : gl.RGBA;
    gl.texImage2D(gl.TEXTURE_2D, 0, f, n, n, 0, f, gl.UNSIGNED_BYTE, px);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.REPEAT);
    return t;
  };
  const corners = new Uint8Array(256 * 256);
  for (let i = 0, r = 1234567; i < corners.length; i++) { r = (Math.imul(r, 1103515245) + 12345) >>> 0; corners[i] = (r >>> 16) & 255; }
  table(2, 256, corners);
  const layers = table(3, 512, null), frame = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, layers, 0);
  gl.activeTexture(gl.TEXTURE4);                                 // (the target may not be bound where the shader reads)
  use(pb);
  gl.viewport(0, 0, 512, 512);
  gl.uniform1f(gl.getUniformLocation(pb, 'N'), 512);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(frame);
  gl.deleteProgram(pb);
  gl.activeTexture(gl.TEXTURE0);
  use(pr);
  await later();                                                // (round 13: the plate's upload is a task of its own)
  // the plate on a power-of-two canvas: WebGL 1 can then mipmap it (its blur is the low-pass) and mirror-repeat it
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  let hasPlate = 0, pw = 1536, ph = 1024;
  if (plate && plate.naturalWidth) {
    // (round 13: sized and decoded in the background; drawing it on a canvas and uploading that was 60+ ms on a phone)
    const bm = await plateBm;
    if (bm) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bm); bm.close(); }
    else {
      const c = document.createElement('canvas');
      c.width = c.height = 1024;
      c.getContext('2d')!.drawImage(plate, 0, 0, 1024, 1024);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    }
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    hasPlate = 1; pw = plate.naturalWidth; ph = plate.naturalHeight;
  } else {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
  const u = (n: string) => gl.getUniformLocation(pr, n);
  const uR = u('R'), uC = u('C'), uT = u('T'), uHull = u('Hull'), uMot = u('Mot'), uWb = u('Wb'), uEx = u('Ex');
  gl.uniform1i(u('tex'), 0);
  gl.uniform1i(u('wk'), 1);
  gl.uniform1i(u('nz'), 2);
  gl.uniform1i(u('fb'), 3);
  let hasWake = 0;
  gl.uniform2f(u('Px'), pw, ph);
  let lost = false, dpr = 1, cw = 1, ch = 1;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
  return {
    resize(w, h, d) {
      dpr = d;
      canvas.width = cw = Math.max(1, Math.round(w * d));
      canvas.height = ch = Math.max(1, Math.round(h * d));
      gl.viewport(0, 0, cw, ch);
    },
    draw(time, cam, s) {
      if (lost) return;
      gl.uniform4f(uR, cw, ch, dpr, hasPlate);
      gl.uniform3f(uC, cam[0], cam[1], cam[2]);
      gl.uniform1f(uT, time % 3600);
      gl.uniform4f(uHull, s.sx, s.sy, s.bx, s.by);
      gl.uniform4f(uMot, s.half, s.speed, s.wake, hasWake);
      gl.uniform4f(uEx, s.shelter ?? 0, s.off?.[0] ?? 0, s.off?.[1] ?? 0, s.stir ?? 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    setWake(img, [x0, y0, w, h], [W, H]) {
      if (lost || !img.width) return;
      gl.activeTexture(gl.TEXTURE1);                              // unit 1; the plate keeps unit 0
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);    // no dark fringes where the foam thins out (a bitmap comes premultiplied)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform4f(uWb, (x0 + w) / W, w / W, (y0 + h / 2) / H, h / 2 / H);
      hasWake = 1;
    },
    destroy() {
      lost = true;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
