// The plaster wall behind the phone pages, lit by whatever lamps the page has on it.
// Drawn only while something moves, so a still screen costs no battery. Without WebGL the wall is plain and dark.
window.wall = (() => {
  const canvas = document.getElementById('wall'), scenes = [];
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const FRAG = `precision highp float;
    uniform vec4 V;            // width, height, pixels per point, how far the page is scrolled
    uniform vec4 L[3];         // each lamp: where its glass is, how bright, how narrow the beam
    uniform vec4 F;            // the fan: middle, radius, turn
    float hs(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
    float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
      return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
    float hgt(vec2 p){mat2 m=mat2(.8,.6,-.6,.8);vec2 q=m*p+90.;float a=ns(q*.021)*5.;q=m*q;a+=ns(q*.052)*2.;q=m*q;a+=ns(q*.13)*.62;q=m*q;return a+ns(q*.31)*.2;}
    void main(){
      vec2 p=vec2(gl_FragCoord.x/V.z,V.y-gl_FragCoord.y/V.z),t=p-vec2(0.,V.w),e=vec2(1.2,0.);
      float h=hgt(t),u=clamp(V.x,320.,520.)/360.;
      vec3 n=normalize(vec3(h-hgt(t+e.xy),h-hgt(t+e.yx),1.7));
      vec3 c=vec3(.052,.083,.104)*(.86+.3*n.x-.2*n.y);
      for(int i=0;i<3;i++){
        vec2 q=(L[i].xy-p)/u;float z=58.,d=dot(q,q)+z*z;
        float cone=smoothstep(-8.,34.,-q.y-abs(q.x)*(.42+1.2*L[i].w));
        c+=vec3(.62,.36,.143)*L[i].z*(cone*max(0.,dot(n,normalize(vec3(q,z))))*z*z/d*(1.+d/20000.)*2.7+.035*exp(-dot(q,q)/16000.));
      }
      if(F.z>0.){
        vec2 f=(p-F.xy)/F.z-vec2(.12,.29);float r=length(f),a=atan(f.y,f.x)-F.w;
        c*=1.-.42*(smoothstep(0.,.6,cos(a*5.+7.85))*smoothstep(.93,.78,r)+smoothstep(.95,1.,r)*smoothstep(1.1,1.03,r));
      }
      c=pow(c/(1.+c*.42),vec3(.8));
      gl_FragColor=vec4(c+(hs(t*3.1)-.5)*.012,1.);
    }`;
  let gl = null, at = {}, running = false, last = 0;

  function start() {
    gl = canvas?.getContext('webgl', { alpha: false, antialias: false, depth: false });
    if (!gl) return;
    const p = gl.createProgram();
    for (const [kind, src] of [[gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(kind);
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
    }
    gl.bindAttribLocation(p, 0, 'a');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { canvas.hidden = true; gl = null; return; }
    gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    at = Object.fromEntries(['V', 'L', 'F'].map(n => [n, gl.getUniformLocation(p, n)]));
  }

  function draw({ lamps = [], fan = null, top = 0 }) {
    if (!gl || gl.isContextLost()) return;
    const w = canvas.clientWidth, h = canvas.clientHeight, d = Math.min(devicePixelRatio || 1, 1.25);
    if (!w || !h) return;
    const W = Math.round(w * d), H = Math.round(h * d);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; gl.viewport(0, 0, W, H); }
    const l = new Float32Array(12);
    lamps.slice(0, 3).forEach((x, i) => l.set([x.x, x.y, x.on, x.narrow || 0], i * 4));
    gl.uniform4f(at.V, w, H / d, d, top);
    gl.uniform4fv(at.L, l);
    fan ? gl.uniform4f(at.F, fan.x, fan.y, fan.r, fan.turn) : gl.uniform4f(at.F, 0, 0, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function frame(now) {
    const dt = Math.min(.05, Math.max(.001, (now - last) / 1000));
    last = now;
    const s = scenes.find(([el]) => el && !el.hidden);
    // With no lamp of its own, a page still gets a little light from above.
    const v = s ? s[1](dt, now / 1000) : { lamps: [{ x: innerWidth / 2, y: -30, on: .7 }] };
    draw(v);
    running = !!v.moving && !document.hidden;
    if (running) requestAnimationFrame(frame);
  }
  function wake() {
    if (running || document.hidden) return;
    running = true; last = performance.now() - 16;
    requestAnimationFrame(frame);
  }

  canvas?.addEventListener('webglcontextlost', e => e.preventDefault());
  canvas?.addEventListener('webglcontextrestored', () => { start(); wake(); });
  addEventListener('resize', wake);
  addEventListener('scroll', wake, true);
  document.addEventListener('visibilitychange', () => { running = false; wake(); });
  document.fonts?.ready.then(wake);
  start();
  return {
    wake, get calm() { return calm.matches; },
    scene(el, fn) { scenes.push([el, fn]); wake(); },
    ease: (a, b, speed, dt) => calm.matches || Math.abs(a - b) < .003 ? b : b + (a - b) * Math.exp(-speed * dt),
  };
})();
