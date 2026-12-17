/*
  Overhead sea (cinema only). A screen-space canvas over the map that redraws the water from the stitched sea crop at
  the camera's own transform, so it stays sharp at every zoom. On top of the photo: moving swell and ripples (analytic
  height field), sun glints, a lapping line along the quay walls, foam around the hull and a Kelvin wake behind the ship.
  No dependencies. Returns null when WebGL is not available (the journey then keeps the CSS ripple layers).
*/
export interface DroneSea {
  /** cam = [tx, ty, z] (screen px = world * z + t), ship = hull box and motion, see DroneShip. */
  draw(time: number, cam: [number, number, number], ship: DroneShip): void;
  resize(w: number, h: number, dpr: number): void;
  destroy(): void;
}
/** Hull centre line from stern (sx, sy) to bow (bx, by) in world px, half beam, speed 0..1, wake length (world px). */
export interface DroneShip { sx: number; sy: number; bx: number; by: number; half: number; speed: number; wake: number }

const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FS = `precision highp float;
uniform sampler2D tex;uniform vec4 R;uniform vec3 C;uniform vec4 Sea;uniform float T;
uniform vec4 Hull;uniform vec4 Mot;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
// sum of directional waves: returns slope (dh/dx, dh/dy) in world px units
vec2 waves(vec2 p,float t){
  vec2 g=vec2(0.);
  vec2 d1=normalize(vec2(.86,.5)),d2=normalize(vec2(.6,-.8)),d3=normalize(vec2(-.3,.95)),d4=normalize(vec2(.97,-.25)),d5=normalize(vec2(-.8,-.6));
  float k;
  k=6.2832/150.;g+=d1*k*1.2*cos(dot(d1,p)*k-t*sqrt(9.81*k*10.)*.55);
  k=6.2832/76.; g+=d2*k*.75*cos(dot(d2,p)*k-t*sqrt(9.81*k*10.)*.55+1.3);
  k=6.2832/41.; g+=d3*k*.42*cos(dot(d3,p)*k-t*sqrt(9.81*k*10.)*.55+2.1);
  k=6.2832/23.; g+=d4*k*.14*cos(dot(d4,p)*k-t*sqrt(9.81*k*10.)*.55+.7);
  k=6.2832/13.; g+=d5*k*.06*cos(dot(d5,p)*k-t*sqrt(9.81*k*10.)*.55+4.);
  // fine wind ripples, drifting
  vec2 q=p*.11+vec2(t*.35,t*.21);
  g+=vec2(vn(q+vec2(.5,0.))-vn(q-vec2(.5,0.)),vn(q+vec2(0.,.5))-vn(q-vec2(0.,.5)))*.05;
  return g;
}
void main(){
  vec2 sp=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y)/R.z;           // css px from the scene's top-left
  vec2 w=(sp-C.xy)/C.z;                                          // world px
  vec2 uv=(w-Sea.xy)/Sea.zw;
  if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.){gl_FragColor=vec4(0.);return;}
  // ship frame: a = distance behind the stern along the course, l = lateral offset, f = position along the hull
  vec2 ax=normalize(Hull.zw-Hull.xy);vec2 nx=vec2(-ax.y,ax.x);
  vec2 rs=w-Hull.xy;float a=-dot(rs,ax);float l=dot(rs,nx);float len=length(Hull.zw-Hull.xy);
  float hb=Mot.x,spd=Mot.y,L=Mot.z;float ap=max(a,0.);   // ap keeps every exp() finite ahead of the stern (0*inf = NaN)
  // waves, damped a little in the ship's lee and churned in the wake
  vec2 g=waves(w,T);
  // prop wash: ramps in smoothly behind the stern (no hard edge at the stern line) and widens with distance
  float churn=smoothstep(-hb*.15,hb*.9,a)*exp(-ap/max(L,1.))*spd*exp(-l*l/(hb*hb*(.55+ap*.012)));
  g+=churn*vec2(vn(w*.09+T*1.3)-.5,vn(w*.09-T*1.1+7.)-.5)*.22;
  vec2 duv=g*2.6/Sea.zw;
  vec4 c=texture2D(tex,uv+duv);
  float m=texture2D(tex,uv).a;
  if(m<.004){gl_FragColor=vec4(0.);return;}
  c.rgb/=max(c.a,.001);
  vec3 n=normalize(vec3(-g*2.2,1.));
  // light from the top-left, early morning
  vec3 sun=normalize(vec3(-.55,-.62,.56));
  vec3 v=vec3(0.,0.,1.);
  vec3 hv=normalize(sun+v);
  float sh=dot(n,hv);
  float glint=pow(max(sh,0.),420.)*1.5+pow(max(sh,0.),60.)*.05;
  float sky=(1.-n.z)*2.6;
  vec3 col=c.rgb*(1.+dot(n.xy,vec2(-.55,-.62))*.38)+vec3(.62,.72,.78)*sky*.1+vec3(1.,.93,.78)*glint;
  // lapping line where the water meets a quay wall (the mask falls off next to land)
  float e=0.;
  for(int i=0;i<6;i++){float an=float(i)*1.047;vec2 o=vec2(cos(an),sin(an))*4.5/Sea.zw;e=max(e,1.-texture2D(tex,uv+o).a);}
  float lap=e*(.55+.45*sin(dot(w,vec2(.11,.07))+T*1.7+vn(w*.05)*6.));
  // hull foam: distance to the hull capsule
  float f=clamp(dot(rs,ax)/len,0.,1.);
  // distance outside the hull (the hull narrows to the bow over its last 14 %)
  float dout=length(w-(Hull.xy+ax*f*len))-hb*(f>.86?(1.-f)/.14*.9+.1:1.);
  // foam only along the sides and the bow: none around the square stern (the wake takes over there)
  float onHull=smoothstep(hb*.1,-hb*.5,a)*step(-len-hb,a);
  float bow=smoothstep(.7,1.,f);
  float hullFoam=onHull*step(-3.,dout)*exp(-max(dout,0.)/(5.+spd*(14.+bow*26.)))*(.22+spd*(.8+bow*.6))*(.65+.35*vn(w*.18+T*2.));
  // Kelvin wake: two arms at 19.5 degrees plus the turbulent centre wash
  float arm=abs(abs(l)-(hb*.8+ap*.354));
  float arms=step(0.,a)*exp(-arm*arm/(18.+ap*.12))*exp(-ap/max(L,1.))*spd;
  arms*=.35+.65*vn(w*.06+vec2(T*.5,-T*.3));   // broken up by noise, never a dotted line
  float wash=churn*(.5+.5*vn(w*.16-ax*T*9.))*1.15;
  float foam=clamp(hullFoam+arms*.4+wash+lap*.38,0.,1.);
  col=mix(col,vec3(.93,.97,.98),foam*.85);
  gl_FragColor=vec4(col*m,m);
}`;

export function createDroneSea(canvas: HTMLCanvasElement, image: HTMLImageElement, sea: { x: number; y: number; w: number; h: number }): DroneSea | null {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'default' });
  if (!gl) return null;
  const sh = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; }
    return s;
  };
  const vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS);
  if (!vs || !fs) return null;
  const pr = gl.createProgram()!;
  gl.attachShader(pr, vs);
  gl.attachShader(pr, fs);
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
  gl.useProgram(pr);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const u = (n: string) => gl.getUniformLocation(pr, n);
  const uR = u('R'), uC = u('C'), uSea = u('Sea'), uT = u('T'), uHull = u('Hull'), uMot = u('Mot');
  gl.uniform1i(u('tex'), 0);
  gl.uniform4f(uSea, sea.x, sea.y, sea.w, sea.h);
  gl.clearColor(0, 0, 0, 0);
  let lost = false, dpr = 1, ch = 1;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
  return {
    resize(w, h, d) {
      dpr = d;
      canvas.width = Math.max(1, Math.round(w * d));
      canvas.height = ch = Math.max(1, Math.round(h * d));
      gl.viewport(0, 0, canvas.width, canvas.height);
    },
    draw(time, cam, s) {
      if (lost) return;
      gl.uniform4f(uR, canvas.width, ch, dpr, 0);
      gl.uniform3f(uC, cam[0], cam[1], cam[2]);
      gl.uniform1f(uT, time);
      gl.uniform4f(uHull, s.sx, s.sy, s.bx, s.by);
      gl.uniform4f(uMot, s.half, s.speed, s.wake, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    destroy() {
      lost = true;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
