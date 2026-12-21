export async function createField(canvas, smooth, replace, touch) {
  const stride = touch ? 4 : 1;
  const coreCount = 16000 / stride;
  const diskCount = 98000 / stride;
  const mistEnd = 105000 / stride;
  const nearStart = 111000 / stride;
  async function galaxy() {
    let seed = 41327;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const spread = () => random() + random() + random() + random() - 2;
    const tau = Math.PI * 2;
    const count = 134000 / stride;
    const trails = 4800 / stride;
    const stars = new Float32Array((count + trails * 2) * 8);
    let slice = performance.now();
    for (let i = 0; i < count; i++) {
      if (i % 1024 === 0 && performance.now() - slice > 4) {
        if (globalThis.scheduler?.yield) await scheduler.yield();
        else await new Promise(resolve => setTimeout(resolve, 0));
        slice = performance.now();
      }
      const arm = i % 4;
      const core = i < coreCount;
      const field = i >= diskCount;
      const near = i >= nearStart;
      const mist = field && i < mistEnd;
      const dust = (!field && i % 11 === 0) || (mist && i % 6 === 0);
      const radius = core ? random() ** 1.3 * .29 : random() ** .82 * 1.22;
      const scatter = core ? random() * tau
        : spread() * (.12 + .07 * radius) + .055 * Math.sin(31 * radius + arm)
          + (random() < .26 ? spread() * .95 : 0);
      const angle = arm * tau / 4 + radius * 5.45 - .6 + scatter;
      let x = radius * Math.cos(angle);
      let y = spread() * (core ? .085 : .028 + .032 * (1 - radius));
      let z = radius * Math.sin(angle);
      if (near) {
        z = random() * 7.5 - 3;
        x = spread() * .99;
        y = spread() * .67 + Math.min(0, z * .32);
      } else if (mist) {
        x = spread() * 5;
        y = -.83 + x * .26 + spread() * .4 + Math.sin(x * 1.3) * .3;
        z = 4 + random() * 4;
      } else if (field) {
        x = (random() - .5) * 32;
        y = (random() - .5) * 23;
        z = 4 + random() * 12;
      }
      const l = random();
      const warm = core || random() < .13;
      const blue = arm === 1 || arm === 2;
      const size = dust ? -(26 + random() * 74) : l > .991 ? 4 + random() * 6 : .85 + l * 1.55;
      const light = dust ? .017 : l > .991 ? .9 : .075 + l * l * .48;
      const alpha = light * (core ? .58 : mist ? .47 : field ? .92 : 1 - smooth(.82, 1.22, radius));
      const j = i * 8;
      stars[j] = x;
      stars[j+1] = y;
      stars[j+2] = z;
      stars[j+3] = touch && !dust ? size * 1.55 : size;
      stars[j+4] = warm ? 1 : blue ? .45 : .81;
      stars[j+5] = warm ? .7 : .68;
      stars[j+6] = warm ? .41 : 1;
      stars[j+7] = touch ? alpha * (dust ? 3.6 : 1.7) : alpha;
    }
    for (let i = 0; i < trails; i++) {
      const source = (count - 1 - i * 4) * 8;
      const offset = (count + i*2) * 8;
      stars.copyWithin(offset, source, source + 8);
      stars.copyWithin(offset + 8, source, source + 8);
      stars[offset + 11] = 0;
    }
    return { stars, count, trails };
  }

  function webGLField(canvas, { stars, count, trails }) {
    const gl = canvas.getContext("webgl", { depth: false, antialias: false, alpha: true });
    if (!gl) return null;
    const program = gl.createProgram();
    function attach(type, source) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }

    attach(gl.VERTEX_SHADER, `
      attribute vec4 star, tint;
      attribute vec2 seed;
      uniform vec4 screen, launch;
      uniform vec2 anchor;
      uniform float density;
      uniform vec3 eye, travel;
      uniform mat3 basis;
      uniform mediump float lines;
      varying vec4 light;
      void main() {
        vec3 v = basis * (star.xyz - eye);
        float depth = max(.006, v.z);
        vec2 p = v.xy / depth;
        float fade = smoothstep(.015, .17, v.z);
        float alpha = fade * tint.w;
        if (lines > .5) {
          vec3 old = v + basis * travel;
          vec2 tail = (old.xy / max(.01, old.z) - p);
          float len = length(tail);
          float head = step(.01, star.w);
          p += tail * min(1., .14 / max(.0001, len)) * (1. - head);
          alpha *= head * smoothstep(.002, .028, len) * .85;
        }
        vec2 pixel = vec2(0., screen.w-screen.y*.5) + p * screen.z + launch.xy;
        if (launch.w < 1. && dot(seed, seed) > 0.) {
          float f = smoothstep(0., .83, launch.w * (1. + .16 * star.y) - .1 * tint.w);
          pixel = mix(anchor + seed * launch.z, pixel, f);
          alpha *= mix(.52, 1., f);
        }
        vec2 uv = pixel / screen.xy;
        gl_Position = vec4(2.*uv.x, -2.*uv.y, 0., 1.);
        bool dust = star.w < 0.;
        float size = dust ? -star.w * clamp(2.6/depth, .45, 1.9)
                          : star.w * clamp(sqrt(2.4/depth), .52, 5.5);
        gl_PointSize = clamp(size * density, 1., 168.);
        light = vec4(tint.rgb, alpha * min(1., .55 + .45 * density));
      }
    `);
    attach(gl.FRAGMENT_SHADER, `
      precision mediump float;
      uniform mediump float lines;
      varying vec4 light;
      void main() {
        float f = light.a;
        if (lines < .5) {
          vec2 p = gl_PointCoord*2.-1.;
          float d = dot(p,p);
          f *= exp(-d*5.) + .36*exp(-d*23.);
        }
        gl_FragColor = vec4(light.rgb * f, f);
      }
    `);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, stars, gl.STATIC_DRAW);
    ["star", "tint"].forEach((name, index) => {
      const location = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, 4, gl.FLOAT, false, 32, index * 16);
    });
    const uniform = name => gl.getUniformLocation(program, name);
    const screen = uniform("screen"), eye = uniform("eye"), basis = uniform("basis");
    const density = uniform("density");
    const launch = uniform("launch"), anchor = uniform("anchor");
    const seed = gl.getAttribLocation(program, "seed");
    const buffer = gl.createBuffer();
    let lastSnapshot;
    const travel = uniform("travel"), lines = uniform("lines");
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    return ({ width, height, launch: geometry }, view, delta) => {
      if (view.launch && geometry.snapshot && lastSnapshot !== geometry.snapshot) {
        lastSnapshot = geometry.snapshot;
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, orbitSeeds(lastSnapshot, stars, count + trails*2), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(seed);
        gl.vertexAttribPointer(seed, 2, gl.FLOAT, false, 0, 0);
      }
      gl.uniform4fv(launch, view.launch || [0, 0, 1, 1]);
      gl.uniform2fv(anchor, view.anchor || [0, 0]);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform4f(screen, width, height, view.focal, view.center);
      gl.uniform1f(density, Math.min(1.26, (Math.min(width, height * 1.8) / 1410) ** .59) * canvas.width / width);
      gl.uniform3fv(eye, view.eye);
      gl.uniformMatrix3fv(basis, false, view.basis);
      gl.uniform1f(lines, 0);
      gl.drawArrays(gl.POINTS, 0, count);
      if (delta) {
        gl.uniform3fv(travel, delta);
        gl.uniform1f(lines, 1);
        gl.drawArrays(gl.LINES, count, trails * 2);
      }
    };
  }

  function orbitSeeds(snapshot, stars, length) {
    const seeds = new Float32Array(length * 2);
    if (!snapshot) return seeds;
    const { pose: m, plane, origin, orbits } = snapshot;
    const unit = Math.min(plane.width, plane.height);
    const project = (x, y, z) => {
      const depth = m[2]*x + m[5]*y + m[8]*z;
      const factor = unit * 1450 / (1450 - unit * depth);
      return [(m[0]*x + m[3]*y + m[6]*z)*factor, (m[1]*x + m[4]*y + m[7]*z)*factor];
    };
    const z = snapshot.view === "top" ? 0 : -35 / unit;
    const [cx, cy] = project(origin.x, origin.y, origin.z + z);
    const rings = orbits.map(({ rx, ry, tilt, center }) => {
      const c = Math.cos(tilt), s = Math.sin(tilt);
      return Array.from({ length: 1024 }, (_, i) => {
        const theta = i * Math.PI / 512;
        const a = rx * Math.cos(theta), b = ry * Math.sin(theta);
        const [x, y] = project(center.x + a*c - b*s, center.y + a*s + b*c, z);
        return [x - cx, y - cy];
      });
    });
    for (let i = 0; i < diskCount; i++) {
      const x = stars[i*8], y = stars[i*8+1], z = stars[i*8+2];
      if (i < coreCount) {
        seeds[i*2] = x * origin.r * unit * 2.8;
        seeds[i*2+1] = (z + y) * origin.r * unit * 1.65;
      } else {
        const ring = rings[Math.min(rings.length - 1, Math.floor(Math.sqrt(x*x + z*z)*5))];
        const angle = Math.atan2(-z, x) * 512 / Math.PI;
        const [a, b] = ring[Math.round(angle) & 1023];
        seeds[i*2] = a + y * 44;
        seeds[i*2+1] = b + y * 62;
      }
    }
    return seeds;
  }

  const field = await galaxy();
  const draw = webGLField(canvas, field);
  if (!draw) return replace(field);
  canvas.addEventListener("webglcontextlost", () => replace(field), { once: true });
  return draw;
}
