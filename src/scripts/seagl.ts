/*
  Sea layer (cinema only): draws the sea crop with a slow swell and ripple displacement, and a wake behind the ship.
  No dependencies. Returns null when WebGL is not available, so the journey keeps the still sea.
*/
export interface SeaGL {
  draw(time: number, ship: [number, number, number, number]): void;
  destroy(): void;
}

const VS = 'attribute vec2 p;varying vec2 u;void main(){u=p*.5+.5;u.y=1.-u.y;gl_Position=vec4(p,0.,1.);}';
const FS = `precision mediump float;varying vec2 u;uniform sampler2D t;uniform float T;uniform vec2 S;uniform vec4 W;
void main(){
float d=clamp(u.y*1.12,0.,1.);float a=.0006+.0042*d;vec2 q=u;
q.x+=a*(sin(u.y*150.+T*.8+sin(u.x*18.+T*.35)*1.6)+.5*sin(u.y*330.-T*1.25));
q.y+=a*.7*sin(u.x*92.*(1.-d*.45)+T*1.05);
vec4 c=texture2D(t,q);
float g=sin(u.x*230.+u.y*150.-T*1.6)*sin(u.x*140.-u.y*215.+T*1.1);
c.rgb+=c.a*.04*g*(.35+d);
float px=(W.x-u.x)*S.x,py=(u.y-W.y)*S.y;
float k=step(0.,px)*exp(-px/W.w)*(1.-smoothstep(0.,W.z*14.+px*.05+.01,abs(py-5.)));
float r=.5+.5*sin(px*.16-T*3.2+sin(py*.4)*2.);
c.rgb+=c.a*k*W.z*(.18+.32*r);
gl_FragColor=c;}`;

export function createSea(canvas: HTMLCanvasElement, image: HTMLImageElement, world: [number, number]): SeaGL | null {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const sh = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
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
  const uT = gl.getUniformLocation(pr, 'T'), uS = gl.getUniformLocation(pr, 'S'), uW = gl.getUniformLocation(pr, 'W');
  gl.uniform1i(gl.getUniformLocation(pr, 't'), 0);
  gl.uniform2f(uS, world[0], world[1]);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(0, 0, 0, 0);
  let lost = false;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
  return {
    /** ship = [stern x (0..1 of the crop), waterline y (0..1), wake strength (0..1), wake length (world px)] */
    draw(time, ship) {
      if (lost) return;
      gl.uniform1f(uT, time);
      gl.uniform4f(uW, ship[0], ship[1], ship[2], ship[3]);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    destroy() {
      lost = true;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
