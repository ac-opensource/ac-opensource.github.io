(function mountSupernova() {
  const field = document.querySelector('[data-nova-field]');
  const nova = field?.closest('.work-nova');
  const image = nova?.querySelector('img');
  const surface = nova?.querySelector('[data-nova-ignite]');
  const pause = document.querySelector('[data-nova-pause]');
  const hint = document.querySelector('[data-nova-hint]');
  const fxCanvas = nova?.querySelector('[data-nova-fx]');
  if (!field || !image || !surface || !pause) return;
  let paintedState = { size: 1, flash: 0, phase: 'remnant' };
  let paintedFocus = null;
  const measureLandmarkFocus = () => {
    const bounds = image.getBoundingClientRect();
    paintedFocus = bounds.width > 0 && bounds.height > 0 ? {
      x: bounds.left + bounds.width * .501,
      y: bounds.top + bounds.height * .496,
      r: Math.min(bounds.width, bounds.height) / 2,
    } : null;
    return paintedFocus;
  };
  window.UniversePageLandmark = Object.freeze({
    kind: 'supernova',
    measureFocus: measureLandmarkFocus,
    snapshot: () => ({ ...paintedState, focus: paintedFocus }),
  });
  const staticMedia = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active), print');
  const touch = matchMedia('(pointer: coarse)').matches;
  const compact = matchMedia('(max-width: 700px)');
  const connection = navigator.connection;
  const suppressed = () => staticMedia.matches || connection?.saveData;
  const idleHint = touch ? 'Tap to collapse & ignite.' : 'Move to stir. Press to collapse & ignite.';
  let fx = null;
  const staticView = () => {
    paintedState = { size: 1, flash: 0, phase: 'remnant' };
    fx?.hide();
    if (fxCanvas) fxCanvas.hidden = true;
    field.hidden = true;
    surface.hidden = true;
    pause.hidden = true;
    delete nova.dataset.renderer;
    document.documentElement.dataset.workSupernova = 'static';
    if (hint) hint.textContent = 'A supernova, at rest.';
  };
  staticView();
  if (suppressed()) {
    const blocker = staticMedia.matches ? staticMedia : connection;
    blocker.addEventListener?.('change', mountSupernova, { once: true });
    return;
  }
  const opening = () => ['pending', 'running', 'revealing'].includes(document.documentElement.dataset.bigBang);
  if (opening()) {
    const observer = new MutationObserver(() => {
      if (opening()) return;
      observer.disconnect();
      requestAnimationFrame(mountSupernova);
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-big-bang'] });
    return;
  }
  if (document.hidden) {
    document.addEventListener('visibilitychange', mountSupernova, { once: true });
    return;
  }
  if (location.hash && document.readyState !== 'complete') {
    window.addEventListener('load', () => requestAnimationFrame(mountSupernova), { once: true });
    return;
  }
  if (!image.complete) {
    image.addEventListener('load', mountSupernova, { once: true });
    return;
  }
  if (!image.naturalWidth) return;
  const bounds = nova.getBoundingClientRect();
  if (bounds.bottom < 0 || bounds.top > innerHeight) {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      mountSupernova();
    });
    observer.observe(nova);
    return;
  }
  const gl = field.getContext('webgl', { alpha: true, antialias: false, depth: false, premultipliedAlpha: false });
  if (!gl) return;
  const vertex = `attribute vec2 position; varying vec2 uv; void main(){uv=position*.5+.5;gl_Position=vec4(position,0.,1.);}`;
  const fragment = `
    precision mediump float;
    varying vec2 uv;
    uniform sampler2D artwork;
    uniform float time;
    uniform float sequence;
    uniform vec2 pointer;
    uniform sampler2D noiseLattice;
    uniform vec4 pulse;
    uniform vec3 burst;
    // The lattice uses the original GPU hash. Only its interpolation remains
    // per pixel; out-of-bounds coordinates retain the procedural path.
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    #define COORD highp
    #else
    #define COORD mediump
    #endif
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float noise(vec2 p){
      vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      if(i.x < -128. || i.y < -128. || i.x > 126. || i.y > 126.)
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
      COORD vec2 coordinate=i;
      coordinate=(coordinate+f+128.5)/256.;
      vec2 latticeValue=texture2D(noiseLattice,coordinate).rg;
      return latticeValue.x+latticeValue.y/255.;
    }
    float cloud(vec2 p){return noise(p)*.57+noise(p*2.03)*.28+noise(p*4.01)*.15;}
    void main(){
      vec2 core=vec2(.501,.504);
      vec2 d=uv-core;
      float r=length(d);
      vec2 direction=d/max(r,.025);
      float envelope=smoothstep(.015,.12,r)*(1.-smoothstep(.45,.7,r));
      float slow=time*.15;
      vec2 flow=vec2(cloud(uv*5.+vec2(slow,-slow*.6)),cloud(uv*5.+vec2(-slow*.7,slow)+7.))-.5;
      float wave=sin(r*29.-time*1.3+cloud(uv*6.)*4.);
      float size=pulse.x;
      float impact=pulse.y;
      float tension=pulse.z;
      float front=impact > 0. ? exp(-pow((r-pulse.w*.85)*13.,2.))*impact : 0.;
      vec2 drag=(pointer-core)*exp(-r*3.5)*smoothstep(.025,.15,r)*.06;
      vec2 displaced=uv-flow*.075*envelope-direction*(wave*.012+front*.045)*envelope-drag;
      // Expansion follows irregular cloud density rather than drawing geometric rings.
      displaced=core+(displaced-core)/max(.045,size);
      vec3 ink;
      // burst: x flash, y signed zoom (negative pulls matter inward), z chromatic split.
      if(abs(burst.y) > .004 || burst.z > .0005) {
        vec2 relative=displaced-core;
        vec2 split=relative*(burst.z+front*.05);
        ink=vec3(texture2D(artwork,clamp(displaced+split,0.,1.)).r,texture2D(artwork,clamp(displaced,0.,1.)).g,texture2D(artwork,clamp(displaced-split,0.,1.)).b);
        float weight=1.;
        for(int tap=1;tap<6;tap++) {
          float k=float(tap)/5.;
          float w=1.-k*.6;
          ink+=texture2D(artwork,clamp(core+relative*(1.-burst.y*k),0.,1.)).rgb*w;
          weight+=w;
        }
        ink/=weight;
      } else {
        ink=texture2D(artwork,clamp(displaced,0.,1.)).rgb;
      }
      float textureEdge=1.-smoothstep(.43,.64,length(displaced-core));
      ink=mix(vec3(.98,.976,.957),ink,textureEdge);
      float density=clamp(1.-dot(ink,vec3(.299,.587,.114)),0.,1.);
      float filament=cloud(displaced*17.+vec2(time*.12,-time*.1));
      float energy=(.5+.5*sin(time*.85-r*19.+filament*5.))*density;
      ink=mix(ink,ink*vec3(.88,1.025,1.09),energy*.35);
      // Matter piles up into a copper rim on the shock front.
      ink=mix(ink,ink*vec3(.8,.6,.46),front*.6);
      // The detonation burns warm light into the cloud before it cools back to ink.
      ink=mix(ink,vec3(1.,.82,.55),burst.x*exp(-r*r/.035)*.85);
      ink*=mix(vec3(1.),vec3(1.,.93,.82),burst.x*.55);
      float glow=exp(-r*r/(.0003+tension*.0012+impact*.012))*(.16+tension*.8+impact*1.2);
      if(impact > 0.) {
        float angle=atan(d.y,d.x);
        float rays=pow(max(0.,sin(angle*47.+cloud(vec2(angle*3.,r*9.-sequence*2.))*5.)),18.);
        float ejecta=rays*exp(-r*7.)*(1.-smoothstep(.3,.62,r))*impact;
        ink=mix(ink,vec3(.84,.69,.44),ejecta*.4);
      }
      ink=mix(ink,vec3(1.,.94,.78),glow);
      float edge=1.-smoothstep(.48,.7,length((uv-.5)*vec2(1.,.94)));
      gl_FragColor=vec4(ink,edge);
    }`;
  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  };
  const vs = compile(gl.VERTEX_SHADER, vertex);
  const fs = compile(gl.FRAGMENT_SHADER, fragment);
  if (!vs || !fs) return;
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'position');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const uniforms = Object.fromEntries(['time','sequence','pointer','pulse','burst'].map(name => [name, gl.getUniformLocation(program,name)]));
  // Bake the original mediump hash once on this GPU (CPU sin is not
  // guaranteed to match shader sin). Two channels preserve 16-bit values;
  // hardware bilinear sampling performs the four-corner interpolation.
  const latticeVertex = compile(gl.VERTEX_SHADER, vertex);
  const latticeFragment = compile(gl.FRAGMENT_SHADER, `
    precision mediump float;
    void main(){
      vec2 p=floor(gl_FragCoord.xy)-128.;
      float h=fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);
      gl_FragColor=vec4(floor(h*255.)/255.,fract(h*255.),0.,1.);
    }`);
  if (!latticeVertex || !latticeFragment) return;
  const latticeProgram = gl.createProgram();
  gl.attachShader(latticeProgram, latticeVertex);
  gl.attachShader(latticeProgram, latticeFragment);
  gl.linkProgram(latticeProgram);
  gl.deleteShader(latticeVertex);
  gl.deleteShader(latticeFragment);
  if (!gl.getProgramParameter(latticeProgram, gl.LINK_STATUS)) return;
  const lattice = gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, lattice);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const target = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, lattice, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return;
  gl.useProgram(latticeProgram);
  const latticePosition = gl.getAttribLocation(latticeProgram, 'position');
  gl.enableVertexAttribArray(latticePosition);
  gl.vertexAttribPointer(latticePosition, 2, gl.FLOAT, false, 0, 0);
  gl.viewport(0, 0, 256, 256);
  gl.disable(gl.DITHER);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(target);
  gl.deleteProgram(latticeProgram);
  gl.enable(gl.DITHER);
  gl.useProgram(program);
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  gl.uniform1i(gl.getUniformLocation(program, 'noiseLattice'), 1);
  gl.activeTexture(gl.TEXTURE0);
  let ready = false, visible = false, paused = false, lost = false;
  let frame = 0, previous = 0, elapsed = 0, pulseStart = 0;
  let sampleStart = 0, sampleFrames = 0;
  let targetX = .5, targetY = .5, pointerX = .5, pointerY = .5;
  const entryReady = () => {
    const root = document.documentElement;
    // Begin the collapse during arrival, alongside the navigation animation.
    return !opening() && root.dataset.universeMotion !== 'depart';
  };
  const canRun = () => ready && visible && !document.hidden && !paused && !suppressed() && !lost && entryReady();
  const settled = () => touch && elapsed - pulseStart >= (window.WorkSupernovaFx?.duration || 6);
  const render = () => {
    gl.uniform1f(uniforms.time, elapsed);
    const sequenceAge = elapsed-pulseStart;
    const age = Math.min(6, sequenceAge);
    gl.uniform1f(uniforms.sequence, age);
    const collapse = Math.min(1, age/3);
    const blast = Math.max(0, Math.min(1, (age-3)/.7));
    const settle = Math.max(0, Math.min(1, (age-3.7)/2.3));
    const expansion = .045 + (1.27-.045)*(1-Math.pow(1-blast,4));
    const smoothSettle = settle*settle*(3-2*settle);
    const size = age < 3 ? 1-Math.pow(collapse,2.3)*.955 : expansion+(1-expansion)*smoothSettle;
    const impact = age < 3 ? 0 : Math.exp(-(age-3)*2.1);
    const tension = age < 3 ? Math.pow(collapse,3) : 0;
    gl.uniform4f(uniforms.pulse, size, impact, tension, blast);
    // Zoom blur streaks matter inward during collapse and outward on detonation.
    const flash = age < 3 ? 0 : Math.exp(-(age-3)/.16);
    gl.uniform3f(uniforms.burst, flash, age < 3 ? -tension*.09 : impact*.17, tension*.004+impact*.014);
    const phase = age < 3 ? 'collapsing' : age < 3.7 ? 'exploding' : age < 6 ? 'settling' : 'remnant';
    paintedState = { size, flash, phase };
    if (field.dataset.phase !== phase) field.dataset.phase = phase;
    gl.uniform2f(uniforms.pointer, pointerX, pointerY);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    fx?.frame(sequenceAge);
  };
  const tick = now => {
    frame = 0;
    if (!canRun()) { previous = 0; return; }
    // Paint each display frame: interval gates can drop 60 Hz callbacks to 30 Hz.
    // Time-based, so slow GPUs drop frames instead of stretching the sequence;
    // pause, visibility and resume still restart from dt = 0.
    const dt = previous ? Math.min(.25,(now-previous)/1000) : 0;
    elapsed += dt;
    previous = now;
    const follow = 1-Math.exp(-5*dt);
    pointerX += (targetX-pointerX)*follow;
    pointerY += (targetY-pointerY)*follow;
    render();
    if (settled()) { sync(); return; }
    if (!sampleStart) sampleStart = now;
    else sampleFrames += 1;
    if (now-sampleStart >= 1000) {
      field.dataset.observedFps = (sampleFrames*1000/(now-sampleStart)).toFixed(1);
      sampleStart = now;
      sampleFrames = 0;
    }
    frame = requestAnimationFrame(tick);
  };
  const sync = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    previous = 0;
    sampleStart = 0;
    sampleFrames = 0;
    nova.toggleAttribute('data-paused', paused);
    field.dataset.animationState = !canRun() ? 'paused' : settled() ? 'idle' : 'flowing';
    if (field.dataset.animationState === 'flowing') frame = requestAnimationFrame(tick);
  };
  const resize = (redraw = false) => {
    measureLandmarkFocus();
    if (!ready || lost || suppressed()) return;
    const bounds = field.getBoundingClientRect();
    const budget = touch ? 320000 : 750000;
    const ratio = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(budget / Math.max(1,bounds.width*bounds.height)));
    const width = Math.max(1,Math.floor(bounds.width*ratio));
    const height = Math.max(1,Math.floor(bounds.height*ratio));
    fx?.resize();
    if (field.width !== width || field.height !== height) {
      field.width = width; field.height = height;
      gl.viewport(0,0,width,height);
      field.dataset.pixelCount = String(width*height);
      field.dataset.frameRate = '60';
      field.dataset.framePacing = 'display';
      redraw = true;
    }
    if (redraw) render();
  };
  const showRenderer = () => {
    field.hidden = false;
    surface.hidden = false;
    pause.hidden = false;
    nova.dataset.renderer = 'active';
    document.documentElement.dataset.workSupernova = 'interactive';
    if (hint) hint.textContent = idleHint;
    resize(true);
    sync();
  };
  const initialize = () => {
    if (ready || !image.naturalWidth || lost || suppressed()) return;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
    ready = true;
    fx = window.WorkSupernovaFx?.create({ canvas: fxCanvas, nova, hint, idleHint, touch, compact: () => touch || compact.matches }) || null;
    fx?.reset(0);
    showRenderer();
  };
  surface.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse') return;
    const rect = field.getBoundingClientRect();
    targetX = (event.clientX-rect.left)/rect.width;
    targetY = 1-(event.clientY-rect.top)/rect.height;
  }, { passive: true });
  surface.addEventListener('pointerleave', () => { targetX=.5; targetY=.5; });
  surface.addEventListener('click', () => {
    if (!ready || lost || suppressed()) return;
    // A pulse is a deliberate resume action; repeated clicks do not create flashing.
    paused=false; pause.textContent='Pause motion';
    if (elapsed-pulseStart < 6) { sync(); return; }
    pulseStart=elapsed;
    field.dataset.pulseCount=String(Number(field.dataset.pulseCount || 0)+1);
    fx?.reset(Number(field.dataset.pulseCount));
    sync();
  });
  pause.addEventListener('click', () => {
    paused=!paused;
    pause.textContent=paused ? 'Resume motion' : 'Pause motion';
    sync();
  });
  const preferenceChanged = () => {
    if (suppressed()) { sync(); staticView(); }
    else if (ready && !lost) showRenderer();
    else initialize();
  };
  staticMedia.addEventListener('change',preferenceChanged);
  connection?.addEventListener?.('change',preferenceChanged);
  document.addEventListener('visibilitychange',sync);
  new MutationObserver(sync).observe(document.documentElement, { attributes: true, attributeFilter: ['data-big-bang','data-universe-motion'] });
  new IntersectionObserver(([entry]) => { visible=entry.isIntersecting; sync(); }).observe(nova);
  new ResizeObserver(() => resize()).observe(nova);
  field.addEventListener('webglcontextlost', event => {
    event.preventDefault(); lost=true; sync(); staticView();
  });
  initialize();
})();
