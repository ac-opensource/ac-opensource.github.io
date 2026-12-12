(() => {
  "use strict";
  let remnantArtwork = null;
  // The authored Work image supplies color and matter density to both the
  // navigation volume and its spatial Canvas fallback. Its paper is not a plane.
  window.prepareUniverseRemnantArtwork = () => {
    if (remnantArtwork) return remnantArtwork;
    const image = new Image();
    remnantArtwork = { image, ready: false, pixels: null, size: 256 };
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = remnantArtwork.size;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      try {
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
        remnantArtwork.pixels = pixels;
        // Keep source colors while bounding the fallback's tinted sprite cache.
        const bins = new Map();
        for (let i = 0; i < pixels.length; i += 4) {
          const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
          if (.975 - (r * .299 + g * .587 + b * .114) / 255 < .055) continue;
          const key = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
          const bin = bins.get(key) || { count: 0, color: [0, 0, 0] };
          bin.count += 1; bin.color[0] += r; bin.color[1] += g; bin.color[2] += b;
          bins.set(key, bin);
        }
        remnantArtwork.palette = [...bins.values()].sort((a, b) => b.count - a.count).slice(0, 24)
          .map(bin => bin.color.map(value => Math.round(value / bin.count)));
        remnantArtwork.ready = true;
      } catch (_error) { /* The procedural spatial fallback remains available. */ }
    };
    const hero = document.querySelector(".work-nova__image");
    image.src = hero?.currentSrc || hero?.src || "/assets/images/work/supernova-navigation.webp";
    return remnantArtwork;
  };
  window.createAboutButterflyField = canvas => {
    // Software raymarching can stall document capture long enough to cancel
    // navigation. Keep the existing spatial fallback on slow WebGL backends.
    const gl = canvas.getContext("webgl", { alpha: true, antialias: false, depth: false, premultipliedAlpha: true, failIfMajorPerformanceCaveat: true });
    if (!gl) return null;
    // Some drivers expose software rasterization as a regular GPU and do not
    // report the caveat. Avoid compiling the volume shader on those backends.
    const rendererInfo = gl.getExtension("WEBGL_debug_renderer_info");
    const rendererName = gl.getParameter(rendererInfo ? rendererInfo.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    if (/swiftshader|llvmpipe|softpipe|software rasterizer/i.test(rendererName || "")) {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      return null;
    }
    let lost = false, disposed = false;
    const onLost = event => { event.preventDefault(); lost = true; };
    canvas.addEventListener("webglcontextlost", onLost);
    const sources = [
      "attribute vec2 position;void main(){gl_Position=vec4(position,0.,1.);}",
      `precision highp float;
      uniform vec2 extent,resolution,center;
      uniform float scale,lightTheme;
      uniform mat3 axes;
      uniform float navigationView,remnant,artworkReady,remnantSize,remnantFlash;
      uniform vec3 navigationEye,navigationRight,navigationDown,navigationForward;
      uniform sampler2D noiseTexture;
      uniform sampler2D remnantTexture;
      float noise(vec3 p){
        vec3 cell=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        vec2 uv=(cell.xy+cell.z*vec2(37.,17.)+f.xy+.5)/256.;
        return mix(texture2D(noiseTexture,uv).r,texture2D(noiseTexture,uv+vec2(37.,17.)/256.).r,f.z);
      }
      float fbm(vec3 p){return noise(p)*.56+noise(p*2.03+9.1)*.29+noise(p*4.09+17.7)*.15;}
      void main(){
        vec2 pixel=gl_FragCoord.xy/resolution*extent;
        vec3 view=normalize(vec3((pixel.x-center.x)/scale,(pixel.y-extent.y+center.y)/scale,-12.5));
        vec3 eye=vec3(axes[0].z,axes[1].z,axes[2].z)*12.5;
        vec3 ray=vec3(dot(axes[0],view),dot(axes[1],view),dot(axes[2],view));
        if(navigationView>.5){
          eye=navigationEye;
          ray=normalize(navigationForward+navigationRight*(pixel.x-center.x)/scale+navigationDown*(extent.y-pixel.y-center.y)/scale);
        }
        float volumeScale=remnant>.5?clamp(remnantSize,.045,1.3):1.;
        float bound=14.*volumeScale;
        float b=dot(eye,ray),c=dot(eye,eye)-bound*bound;
        float discriminant=b*b-c;
        if(discriminant<0.){gl_FragColor=vec4(0);return;}
        float start=max(0.,-b-sqrt(discriminant)),end=-b+sqrt(discriminant);
        float stride=(end-start)/128.;
        float distance=start+stride*.5;
        vec3 accumulated=vec3(0);float opacity=0.;
        for(int i=0;i<128;i++){
          vec3 p=eye+ray*distance;
          // The navigation remnant is a separate field in the same bounded
          // raymarcher. The default About field below remains unchanged.
          if(remnant>.5){
            if(artworkReady>.5){
              vec3 q=p/volumeScale;
              vec2 uv=q.xy/24.+vec2(.501,.504);
              if(all(greaterThan(uv,vec2(0)))&&all(lessThan(uv,vec2(1)))){
                // Lift the real image into a cloud with an irregular depth
                // profile. Off-axis rays traverse matter and reveal its volume.
                vec3 ink=texture2D(remnantTexture,uv).rgb;
                float pigment=max(0.,.975-dot(ink,vec3(.299,.587,.114)));
                float edge=smoothstep(.025,.28,pigment);
                float coarse=fbm(q*.7);
                float centerDepth=(coarse-.5)*.7;
                float halfDepth=.45+pigment*1.1;
                float depth=1.-smoothstep(halfDepth*.32,halfDepth,abs(q.z-centerDepth));
                float fibers=.45+fbm(q*2.6)*1.1;
                float density=edge*depth*fibers*(.08+pigment*.72);
                float absorption=1.-exp(-density*stride/volumeScale*5.5);
                // Keep the cobalt/copper drawing recognizable on either sky.
                vec3 color=ink*(.78+.72*coarse);
                float core=exp(-dot(q.xy,q.xy)*8.)*exp(-q.z*q.z*2.);
                color+=vec3(1.25,.93,.56)*core*(1.+remnantFlash*2.);
                color=mix(color,color*.82,lightTheme);
                accumulated+=(1.-opacity)*color*absorption;
                opacity+=(1.-opacity)*absorption;
                if(opacity>.987)break;
              }
              distance+=stride;
              continue;
            }
            vec3 q=vec3(dot(p.xy,vec2(.79,.613)),dot(p.xy,vec2(-.613,.79)),p.z)/volumeScale;
            q.yz=mat2(.969,-.247,.247,.969)*q.yz;
            float radius=length(q/vec3(12.2,6.4,4.8));
            if(radius<1.25){
              float coarse=fbm(q*.58);
              float fine=fbm(q*1.9+coarse*3.);
              float ridge=1.-abs(fine*2.-1.);
              float boundary=radius-.85+(coarse-.5)*.29;
              float shell=exp(-abs(boundary)*36.);
              float lace=pow(ridge,14.);
              float cavity=1.-smoothstep(.57,.91,radius);
              float threads=exp(-abs(fine-.51)*48.);
              float skin=shell*(.08+lace*.95);
              float diffuse=exp(-abs(boundary+.12)*11.)*(.055+coarse*.055);
              float interior=cavity*threads*.22;
              float core=exp(-dot(q,q)*3.8);
              float density=skin+diffuse+interior+core*1.5;
              float absorption=1.-exp(-density*stride/volumeScale*1.9);
              vec3 blue=mix(vec3(.035,.12,.33),vec3(.26,.69,.88),ridge);
              blue=mix(blue,vec3(.08,.49,.45),smoothstep(.56,.76,coarse)*.65);
              vec3 copper=mix(vec3(.50,.12,.045),vec3(1.35,.91,.52),lace);
              float hot=clamp(skin/(density+.001)*smoothstep(.38,.66,coarse)+interior*1.2,0.,1.);
              vec3 color=mix(blue,copper,hot)+vec3(1.2,1.35,1.5)*core;
              color*=.86+fine*.7;
              accumulated+=(1.-opacity)*color*absorption;
              opacity+=(1.-opacity)*absorption;
              if(opacity>.987)break;
            }
            distance+=stride;
            continue;
          }
          float axial=dot(p.xy,vec2(.681,.732));
          vec3 q=vec3(dot(p.xy,vec2(-.732,.681)),p.z,axial);
          float a=abs(axial),t=a/10.2;
          float angle=atan(q.y,q.x);
          float radius=length(q.xy);
          // An unequal pair of rounded bipolar lobes, enclosing a luminous waist.
          float swell=pow(min(t,1.),.78);
          float profile=.55+7.8*swell*(.88+.12*sin(axial*.7));
          profile*=1.+.14*sin(angle*3.+axial*.45)+.08*cos(angle*5.-axial*.31);
          float cap=1.-smoothstep(6.8+noise(q*.7)*1.8,10.4,a);
          if(radius<profile+1.4&&cap>0.){
            vec3 flow=q*vec3(.7,.7,.38);
            float coarse=fbm(flow);
            float fine=fbm(q*2.1+coarse*2.5);
            float ridge=1.-abs(fine*2.-1.);
            float boundary=radius-profile+(coarse-.5)*2.6;
            float shell=exp(-abs(boundary)*5.2);
            float strings=pow(max(0.,.5+.5*sin(angle*17.+axial*1.15+(coarse-.5)*8.)),8.);
            float lace=pow(ridge,5.)*(.2+strings*1.6);
            float cavity=1.-smoothstep(-.85,.05,boundary);
            float internal=exp(-abs(fine-.51)*23.)*cavity;
            float diffuse=cavity*(.025+.17*coarse)*(.3+.7*fine)+internal*.19;
            float skin=shell*(.1+lace*1.1);
            float core=exp(-dot(q*vec3(.9,.9,.48),q*vec3(.9,.9,.48))*1.4);
            float density=(diffuse+skin+core*.78)*cap;
            float absorption=1.-exp(-density*stride*1.5);
            vec3 blue=mix(vec3(.08,.18,.40),vec3(.22,.72,.94),fine);
            blue=mix(blue,vec3(.43,.23,.62),smoothstep(.48,.78,coarse)*.38);
            vec3 gold=mix(vec3(.74,.14,.035),vec3(1.52,.85,.28),ridge);
            vec3 color=mix(blue,gold,clamp(shell*.92+strings*shell*.25+internal*.32,0.,1.));
            color+=vec3(.47,.68,.88)*core*1.4;
            color*=.78+fine*.8+strings*shell*.42;
            color=mix(color,color*vec3(.84,.86,.88),lightTheme);
            accumulated+=(1.-opacity)*color*absorption;
            opacity+=(1.-opacity)*absorption;
            if(opacity>.987)break;
          }
          distance+=stride;
        }
        gl_FragColor=vec4(accumulated,opacity);
      }`
    ];
    const shaders=[];
    for(let i=0;i<2;i++){
      const shader=gl.createShader(i?gl.FRAGMENT_SHADER:gl.VERTEX_SHADER);
      if(!shader){shaders.forEach(value=>gl.deleteShader(value));canvas.removeEventListener("webglcontextlost",onLost);return null;}
      gl.shaderSource(shader,sources[i]);gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){gl.deleteShader(shader);shaders.forEach(value=>gl.deleteShader(value));canvas.removeEventListener("webglcontextlost",onLost);return null;}
      shaders.push(shader);
    }
    const program=gl.createProgram();
    if(!program){shaders.forEach(value=>gl.deleteShader(value));canvas.removeEventListener("webglcontextlost",onLost);return null;}
    shaders.forEach(value=>gl.attachShader(program,value));gl.linkProgram(program);shaders.forEach(value=>gl.deleteShader(value));
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)){gl.deleteProgram(program);canvas.removeEventListener("webglcontextlost",onLost);return null;}
    const buffer=gl.createBuffer();
    if(!buffer){gl.deleteProgram(program);canvas.removeEventListener("webglcontextlost",onLost);return null;}
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);
    const noiseTexture=gl.createTexture();
    if(!noiseTexture){gl.deleteBuffer(buffer);gl.deleteProgram(program);canvas.removeEventListener("webglcontextlost",onLost);return null;}
    const lattice=new Uint8Array(256*256*4);let seed=19471;
    for(let i=0;i<lattice.length;i+=4){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const value=seed>>>24;lattice[i]=value;lattice[i+1]=value;lattice[i+2]=value;lattice[i+3]=255;}
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,noiseTexture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,256,256,0,gl.RGBA,gl.UNSIGNED_BYTE,lattice);
    const position=gl.getAttribLocation(program,"position");
    const uniforms=Object.fromEntries(["extent","resolution","center","scale","axes","lightTheme","noiseTexture","navigationView","navigationEye","navigationRight","navigationDown","navigationForward","remnant","remnantTexture","artworkReady","remnantSize","remnantFlash"].map(name=>[name,gl.getUniformLocation(program,name)]));
    const remnantTexture=gl.createTexture();
    if(!remnantTexture){gl.deleteTexture(noiseTexture);gl.deleteBuffer(buffer);gl.deleteProgram(program);canvas.removeEventListener("webglcontextlost",onLost);return null;}
    let artworkUploaded=false;
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,remnantTexture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([250,249,244,255]));
    canvas.dataset.particleCount="0";canvas.dataset.renderer="raymarched-volume";
    return {
      draw({width,height,centerX,centerY,baseScale,axes,lightTheme,navigation,remnant=false,remnantState=null}){
        if(disposed||lost||gl.isContextLost()||!(width>0&&height>0&&baseScale>0))return false;
        // Preserve filament detail across the full overscan surface, with a
        // smaller mobile budget while rotation remains enabled.
        const pixelBudget=navigation?180000:window.matchMedia("(max-width: 720px)").matches?800000:1500000;
        const ratio=Math.min(window.devicePixelRatio||1,Math.sqrt(pixelBudget/(width*height)));
        const w=Math.max(1,Math.floor(width*ratio)),h=Math.max(1,Math.floor(height*ratio));
        if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
        gl.viewport(0,0,w,h);gl.useProgram(program);gl.disable(gl.BLEND);
        gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,noiseTexture);gl.uniform1i(uniforms.noiseTexture,0);
        gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,remnantTexture);
        if(remnant&&!artworkUploaded){
          const artwork=window.prepareUniverseRemnantArtwork();
          if(artwork.ready){
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
            gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,artwork.image);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);artworkUploaded=true;
          }
        }
        gl.uniform1i(uniforms.remnantTexture,1);gl.uniform1f(uniforms.artworkReady,artworkUploaded?1:0);
        gl.uniform1f(uniforms.remnantSize,Number.isFinite(remnantState?.size)?remnantState.size:1);
        gl.uniform1f(uniforms.remnantFlash,Number.isFinite(remnantState?.flash)?remnantState.flash:0);
        gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.enableVertexAttribArray(position);gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);
        gl.uniform2f(uniforms.extent,width,height);gl.uniform2f(uniforms.resolution,w,h);gl.uniform2f(uniforms.center,centerX,centerY);
        gl.uniform1f(uniforms.scale,baseScale);gl.uniform1f(uniforms.lightTheme,lightTheme?1:0);gl.uniformMatrix3fv(uniforms.axes,false,axes||[1,0,0,0,1,0,0,0,1]);
        gl.uniform1f(uniforms.navigationView,navigation?1:0);
        gl.uniform1f(uniforms.remnant,remnant?1:0);
        if(navigation){
          for(const [name,value] of Object.entries(navigation))gl.uniform3f(uniforms[name],value.x,value.y,value.z);
        }
        gl.drawArrays(gl.TRIANGLES,0,6);return !gl.isContextLost();
      },
      dispose(){disposed=true;canvas.removeEventListener("webglcontextlost",onLost);gl.deleteTexture(noiseTexture);gl.deleteTexture(remnantTexture);gl.deleteBuffer(buffer);gl.deleteProgram(program);}
    };
  };
})();
