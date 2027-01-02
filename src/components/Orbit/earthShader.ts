const VERTEX = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';

const FRAGMENT = `precision highp float;
uniform vec2 r,c;uniform float R,lon,t,tl;uniform sampler2D m;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*n(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
void main(){
  vec2 p=gl_FragCoord.xy,q=(p-c)/R;float d=length(q),px=1./R;
  vec2 L=normalize(vec2(.62,.78));float s=dot(normalize(q),L);float sun=pow(max(s,0.),5.);
  vec3 col=vec3(.006,.012,.04);
  vec2 sc=p/(r.y/26.),sg=floor(sc);float k1=h(sg*.731+17.3),k2=h(sg*1.317+4.1);
  vec2 so=vec2(.2+.6*k2,.2+.6*h(sg*.917+9.7));
  col+=step(.62,k1)*vec3(.75,.85,1.)*smoothstep(.022+.03*k2*k2,0.,length(fract(sc)-so))*(.25+.75*k2)*smoothstep(.12,.5,abs(p.x/r.x-.5)*1.6+.02);
  float a=max(d-1.,0.);
  col+=vec3(.12,.38,1.)*exp(-a*9.)*(.16+.75*pow(max(s*.5+.5,0.),3.));
  col+=vec3(.45,.75,1.)*exp(-a*45.)*(.25+.9*sun);
  col+=vec3(1.,.72,.42)*exp(-a*110.)*sun*1.5;
  if(d<1.){
    float z=sqrt(1.-d*d);vec3 N=vec3(q,z);
    float y=N.y*cos(tl)+N.z*sin(tl),zz=N.z*cos(tl)-N.y*sin(tl);
    float la=asin(clamp(y,-1.,1.)),lo=atan(N.x,zz)+lon,u=fract(lo/6.2831853+.5);
    float land=texture2D(m,vec2(u,la/3.14159265+.5)).r;
    float day=smoothstep(.05,1.,dot(N,normalize(vec3(.62,.78,-.12))));
    vec3 b=mix(vec3(.008,.024,.085),vec3(.02,.1,.3),pow(1.-z,1.5));b+=vec3(.014,.05,.14)*land;
    float rows=210.,ry=la/3.14159265*rows,rw=floor(ry),cs=max(cos((rw+.5)/rows*3.14159265),.05),cn=floor(rows*2.*cs),cx=u*cn;
    vec2 ce=vec2(floor(cx),rw),f=vec2(fract(cx),fract(ry))-.5;
    float li=texture2D(m,vec2((ce.x+.5)/cn,(rw+.5)/rows+.5)).r,k=h(ce+3.);
    b+=li*smoothstep(.34,.14,length(f))*mix(vec3(.16,.36,.8),vec3(1.,.72,.4),step(.72,k))*(.35+1.1*pow(k,5.))*(.75+.25*sin(t*1.5+k*40.))*smoothstep(0.,.35,z);
    vec3 P=vec3(cos(la)*sin(lo),y,cos(la)*cos(lo));
    vec2 w=vec2(P.x+P.z*.7,P.y*1.7+P.z*.5)*2.6;
    float cl=smoothstep(.52,.8,fbm(w+vec2(t*.008,0.)+fbm(w*1.9+7.)*1.1));
    b=mix(b,vec3(.2,.34,.62)*(.35+day*2.4),cl*(.1+day*.75));
    b+=vec3(.1,.34,.9)*pow(1.-z,3.2)*(.35+1.3*sun);
    b+=vec3(.85,.92,1.)*pow(1.-z,7.)*(.18+1.3*sun);
    b+=vec3(1.,.66,.36)*pow(1.-z,13.)*sun*1.4;
    col=mix(col,b,smoothstep(1.,1.-1.8*px,d));
  }
  float sd=length(p-(c+L*R))/r.y;
  col+=vec3(1.,.82,.58)*(.016/(sd+.016))*.95+vec3(.9,.5,.28)*exp(-sd*7.)*.25;
  col=1.-exp(-col*1.25);
  col=mix(vec3(.0196,.0392,.102),col,smoothstep(0.,.14,p.y/r.y));
  col+=(h(p)-.5)/160.;
  gl_FragColor=vec4(col,1.);
}`;

export interface EarthFrame {
  centerX: number;
  centerY: number;
  radius: number;
  lon: number;
  tilt: number;
  time: number;
}

export interface EarthRenderer {
  draw: (frame: EarthFrame) => void;
  dispose: () => void;
}

/** Compiles the globe. Returns null when WebGL is unavailable, so the CSS backdrop stays visible. */
export function createEarth(canvas: HTMLCanvasElement, land: HTMLImageElement): EarthRenderer | null {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return null;

  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

  const texture = gl.createTexture();
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, land);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const at = (name: string) => gl.getUniformLocation(program, name);
  const u = { r: at('r'), c: at('c'), R: at('R'), lon: at('lon'), t: at('t'), tl: at('tl') };

  return {
    draw({ centerX, centerY, radius, lon, tilt, time }) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(u.r, canvas.width, canvas.height);
      gl.uniform2f(u.c, centerX, centerY);
      gl.uniform1f(u.R, radius);
      gl.uniform1f(u.lon, lon);
      gl.uniform1f(u.t, time);
      gl.uniform1f(u.tl, tilt);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.deleteTexture(texture);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    }
  };
}
