(() => {
  "use strict";

  const reading = window.ReadingActions;

  const elements = {
    canvas: document.getElementById("galaxy-sky"),
    categories: document.getElementById("galaxy-categories"),
    core: document.querySelector(".galaxy-core__horizon"),
    count: document.getElementById("galaxy-count"),
    empty: document.getElementById("galaxy-empty"),
    field: document.getElementById("galaxy-field"),
    focus: document.getElementById("galaxy-focus"),
    focusBody: document.getElementById("galaxy-focus-body"),
    focusLink: document.getElementById("galaxy-focus-link"),
    focusMeta: document.getElementById("galaxy-focus-meta"),
    focusSummary: document.getElementById("galaxy-focus-summary"),
    focusTitle: document.getElementById("galaxy-focus-title"),
    focusTopics: document.getElementById("galaxy-focus-topics"),
    hero: document.querySelector(".galaxy-hero"),
    list: document.getElementById("galaxy-list"),
    nodes: document.getElementById("galaxy-nodes"),
    range: document.getElementById("galaxy-range"),
    release: document.getElementById("galaxy-release"),
    search: document.getElementById("galaxy-search"),
    status: document.getElementById("infinite-status"),
    total: document.getElementById("galaxy-total"),
    tuner: document.getElementById("galaxy-tuner")
  };

  if (Object.values(elements).some((element) => !element)) return;

  // Optional on the production Logs page: case studies get their own list and
  // a curated "Start here" band sits above the archive. Experiments omit both.
  const caseStudyList = document.getElementById("galaxy-case-studies");
  const featuredBand = document.getElementById("galaxy-featured");
  const noMatches = document.querySelector("[data-galaxy-no-matches]");
  const entryLists = [elements.list, caseStudyList].filter(Boolean);
  const entryHeadingTag = elements.list.closest("[data-galaxy-group]") ? "h4" : "h3";

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)");
  const printMedia = window.matchMedia("print");
  const touch = window.matchMedia("(pointer: coarse)");
  const mobileLayout = window.matchMedia("(max-width: 767px)");
  const categoryColors = Object.freeze({
    hobby: "#5887c9",
    reflection: "#7187b2",
    technical: "#2864c7",
    work: "#385f92"
  });
  const geometry = window.UniversePerspective?.model.galaxyGeometry || Object.freeze({
    arms: 4,
    centerX: 0.5,
    centerY: 0.52,
    phase: -0.78,
    radiusX: 0.49,
    radiusY: 0.43,
    twist: 5.65
  });
  const state = { category: "all", query: "", savedOnly: false, selected: "" };
  const nodeElements = new Map();
  const entryElements = new Map();
  const observedEntryImages = new WeakSet();
  let bookmarks = new Set();
  let posts = [];
  let choreographyTimer = 0;
  let focusFrame = 0;
  let focusTimer = 0;
  let focusFrameGeneration = 0;
  let hasRendered = false;
  let layoutFrame = 0;
  let layoutTimer = 0;
  let searchTimer = 0;

  const canvasState = {
    animationFrame: 0,
    budget: null,
    approach: 0,
    approachStart: 0,
    approachDirection: 0,
    labelApproach: 0,
    context: elements.canvas.getContext("2d", { alpha: true }),
    companionParticles: [],
    dpr: 1,
    field: { centerX: 0, centerY: 0, radiusX: 0, radiusY: 0 },
    height: 0,
    intersectsViewport: true,
    merger: { progress: 0, target: 0, signature: "", encounter: null, sprites: [] },
    lastDraw: 0,
    elapsed: 0,
    lastOrbitLayout: 0,
    lastOrbitFocus: 0,
    paused: false,
    mergerOffset: { x: 0, y: 0 },
    parallax: { x: 0, y: 0, targetX: 0, targetY: 0 },
    particles: [],
    remnantParticles: [],
    stars: [],
    starSprites: [],
    nucleusSprite: null,
    hazeSprite: null,
    gpu: null,
    rendererInitialized: false,
    // 1 is a formed galaxy; logs-motion.js can replay its formation from 0.
    formation: 1,
    // Article nodes ride the spin only during the arrival formation, not a re-form.
    formationNodes: true,
    // 0..1 while a cleared search's remnant relaxes back into the archive.
    release: 1,
    width: 0
  };
  const LABEL_LAYOUT_SECONDS = 1.5;
  const MOBILE_APPROACH = 0.48;
  const FORMATION_SECONDS = 5; // spinRate() in the shader assumes 5 s

  const normalize = (value) => String(value || "").trim().toLocaleLowerCase("en-US");
  const searchable = value => normalize(value).normalize("NFD").replace(/\p{M}/gu, "");
  const articleUrl = (post) => `/blog/${encodeURIComponent(post.slug)}.html`;
  const displayCategory = (category) => category === "work" ? "portfolio" : String(category || "writing");
  const timestamp = (value) => Number.isFinite(Date.parse(value)) ? Date.parse(value) : 0;
  const isCaseStudy = (post) => post.category === "work" || post.slug.startsWith("case-study-");
  const listFor = (post) => (caseStudyList && isCaseStudy(post) ? caseStudyList : elements.list);

  function bindBrowseHandoff() {
    const link = document.querySelector('.galaxy-ledger__browse[href="#blog-feed"]');
    const target = document.getElementById("blog-feed");
    if (!link || !target) return;
    target.tabIndex = -1;
    link.addEventListener("click", () => {
      requestAnimationFrame(() => target.focus({ preventScroll: true }));
    });
  }

  function rememberEntry(link) {
    const entry = link.closest(".galaxy-entry");
    if (!entry) return;
    const fromEntry = {
      slug: entry.dataset.slug,
      link: [...entry.querySelectorAll("a")].indexOf(link),
      top: link.getBoundingClientRect().top
    };
    history.replaceState({ ...history.state, fromEntry }, "");
  }

  function restoreEntry(fromEntry) {
    if (!fromEntry || performance.getEntriesByType("navigation")[0]?.type !== "back_forward") return;
    const restore = () => {
      const entry = entryElements.get(fromEntry.slug);
      if (!entry || entry.hidden) return;
      const link = entry.querySelectorAll("a")[fromEntry.link] || entry.querySelector("a");
      if (!link || !link.getClientRects().length) return;
      if (!document.activeElement?.matches("body, #blog-feed") && document.activeElement !== link) return;
      cancelFocusFraming();
      const bounds = link.getBoundingClientRect();
      const header = document.getElementById("site-topbar")?.getBoundingClientRect().bottom || 0;
      const top = Math.max(header + 8, Math.min(fromEntry.top, innerHeight - bounds.height - 8));
      if (Math.abs(bounds.top - top) > 2) window.scrollBy({ top: bounds.top - top, behavior: "instant" });
      link.focus({ preventScroll: true });
    };
    // WebKit can scroll to #blog-feed again after the first frame on Back.
    const afterNavigation = () => requestAnimationFrame(() => requestAnimationFrame(restore));
    if (document.readyState === "complete") afterNavigation();
    else window.addEventListener("pageshow", afterNavigation, { once: true });
  }

  function text(tag, className, value) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    element.textContent = value;
    return element;
  }

  function minutesFor(post) {
    const minutes = Number.parseInt(String(post.readingTime || "").match(/\d+/)?.[0] || "1", 10);
    return Math.min(12, Math.max(1, minutes));
  }

  function nodeLabel(post) {
    const authoredLabels = {
      "2026-08-06-how-i-rebuilt-my-homepage-as-an-interactive-orbital-system": "Interactive orbital homepage",
      "2026-07-21-what-building-persons-finder-taught-me": "Small backend · AI-ready engineering",
      "2026-04-09-how-i-use-mempalace-with-local-agents": "MemPalace for local agents",
      "2026-04-07-one-rust-core-across-android-and-ios": "One Rust core · Android + iOS",
      "2026-03-26-career-trajectory-platform-ownership": "Career growth as ownership",
      "2026-03-26-cognitive-profile-deep-dive": "Assessments as calibration",
      "2026-03-26-e2e-and-visual-qa-for-personal-websites": "End-to-end + visual QA",
      "2026-03-26-editable-blog-system-on-github-pages": "Editable blog · GitHub Pages",
      "2026-03-26-from-mobile-developer-to-ai-accelerated-engineer": "AI-accelerated engineer",
      "2026-03-26-prompt-patterns-for-production-ready-code": "Production-ready prompt patterns",
      "2024-10-08-running-ai-fleet-learnings": "Running an agent fleet",
      "2024-11-02-sunrise-trail-runs": "A month in New Zealand",
      "2024-09-14-film-photography-gallery": "Photography experiments",
      "2024-05-22-building-with-kotlin-and-swift": "Kotlin + Swift boundaries"
    };
    if (authoredLabels[post.slug]) return authoredLabels[post.slug];
    const value = String(post.title || "Untitled").replace(/^Deep Dive:\s*/i, "").trim();
    const colon = value.indexOf(":");
    if (colon >= 3 && colon <= 28) return value.slice(0, colon);
    if (value.length <= 32) return value;
    const shortened = value.slice(0, 32).replace(/\s+\S*$/, "").trim();
    return `${shortened || value.slice(0, 29)}…`;
  }

  function heroSource(post) {
    const source = String(post.heroImage || "").trim();
    if (!source || source.startsWith("data:") || source.startsWith("javascript:")) return "";
    try {
      const url = new URL(source, window.location.origin);
      return url.origin === window.location.origin ? `${url.pathname}${url.search}` : url.href;
    } catch (_error) {
      return source;
    }
  }

  function matches(post, terms) {
    if (state.category !== "all" && post.category !== state.category) return false;
    if (state.savedOnly && !bookmarks.has(post.slug)) return false;
    return terms.every(term => post.searchText.includes(term));
  }

  function readUrlState() {
    const parameters = new URLSearchParams(window.location.search);
    const availableCategories = new Set(["all", ...posts.map((post) => post.category)]);
    const category = normalize(parameters.get("category") || "all");
    const selected = String(parameters.get("target") || "").trim();
    return {
      category: availableCategories.has(category) ? category : "all",
      query: String(parameters.get("q") || "").slice(0, 160),
      savedOnly: Boolean(reading) && parameters.get("saved") === "1",
      selected: posts.some((post) => post.slug === selected) ? selected : ""
    };
  }

  function writeUrl(mode = "replaceState") {
    const url = new URL(window.location.href);
    const query = state.query.trim();
    if (query) url.searchParams.set("q", query);
    else url.searchParams.delete("q");
    if (state.category !== "all") url.searchParams.set("category", state.category);
    else url.searchParams.delete("category");
    if (state.savedOnly) url.searchParams.set("saved", "1");
    else url.searchParams.delete("saved");
    if (state.selected) url.searchParams.set("target", state.selected);
    else url.searchParams.delete("target");
    if (url.href === location.href && history.state?.galaxy && !history.state.fromEntry) return;
    window.history[mode]({ galaxy: { ...state } }, "", url);
  }

  function seededRandom(seed) {
    let value = seed >>> 0;
    return () => {
      value += 0x6D2B79F5;
      let result = value;
      result = Math.imul(result ^ (result >>> 15), result | 1);
      result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
      return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
    };
  }

  function spiralPoint(progress, arm, centerX, centerY, radiusX, radiusY, angleJitter = 0, radialJitter = 0, approach = canvasState.approach) {
    const angle = arm * Math.PI * 2 / geometry.arms + progress * geometry.twist + geometry.phase + angleJitter;
    const radius = Math.max(0, progress + radialJitter);
    if (approach) return projectDisk(angle, radius, centerX, centerY, radiusX, radiusY, 0, approach);
    return {
      angle,
      x: centerX + Math.cos(angle) * radius * radiusX,
      y: centerY + Math.sin(angle) * radius * radiusY
    };
  }

  // Keep the rim in frame while moving toward the bulge. The near side of
  // the inclined disk advances faster. WebGL uses the same projection.
  function projectDisk(angle, radius, centerX, centerY, radiusX, radiusY, depth = 0, approach = canvasState.approach) {
    const turn = angle - approach * 0.34;
    const sine = Math.sin(turn);
    const relief = Math.max(0, 1 - radius) * (0.76 + 0.38 * sine * radius + depth);
    const scale = 1 / (1 - approach * relief);
    return {
      angle: turn,
      x: centerX + Math.cos(turn) * radius * radiusX * scale,
      y: centerY + sine * radius * radiusY * scale,
      scale
    };
  }

  function remnantPoint(progress, arm, centerX, centerY, radiusX, radiusY, angleJitter = 0, radialJitter = 0) {
    const angle = arm * Math.PI + progress * 7.3 - 1.08 + angleJitter;
    const radius = Math.max(0, progress + radialJitter);
    return {
      angle,
      x: centerX + Math.cos(angle) * radius * radiusX,
      y: centerY + Math.sin(angle) * radius * radiusY
    };
  }

  function createParticle(random, index, arms, { compact = false, remnant = false } = {}) {
    const radius = Math.pow(random(), remnant ? 0.88 : 0.82);
    const brightness = random();
    const particle = {
      alpha: 0.42 + random() * 0.52,
      // Narrow, irregular strands leave dark lanes between the luminous arms.
      angleJitter: (random() - 0.5) * (0.12 + radius * 0.22)
        + Math.sin(radius * 24 + index % arms) * 0.025,
      arm: index % arms,
      phase: random() * Math.PI * 2,
      radialJitter: (random() - 0.5) * (0.015 + radius * 0.025),
      radius,
      size: (compact ? 0.8 : 1) * (0.6 + Math.pow(brightness, 4) * 4.2),
      tone: random(),
      variant: index % 3
    };
    particle.fade = Math.min(1, (1.06 - radius) * 6);
    particle.spriteIndex = (particle.tone < 0.12 ? 2 : particle.tone < 0.42 ? 1 : 0) * 3 + particle.variant;
    particle.spriteSize = 8 + particle.size * 11;
    particle.frequency = 1 / Math.pow(radius * radius + 0.25 * 0.25, 0.75);
    return particle;
  }

  function buildStarSprites() {
    // Rasterize bloom and neighboring dust once, rather than blurring every star every frame.
    return ["224, 237, 255", "150, 201, 255", "255, 205, 165"].map((tone, toneIndex) =>
      Array.from({ length: 3 }, (_, variant) => {
        const sprite = document.createElement("canvas");
        sprite.width = 64;
        sprite.height = 64;
        const context = sprite.getContext("2d");
        const glow = context.createRadialGradient(32, 32, 0, 32, 32, 28);
        glow.addColorStop(0, "rgba(255, 255, 255, 1)");
        glow.addColorStop(0.065, `rgba(${tone}, 0.96)`);
        glow.addColorStop(0.16, `rgba(${tone}, 0.28)`);
        glow.addColorStop(0.42, `rgba(${tone}, 0.045)`);
        glow.addColorStop(1, `rgba(${tone}, 0)`);
        context.fillStyle = glow;
        context.fillRect(0, 0, 64, 64);
        const random = seededRandom(0x57A2 + toneIndex * 31 + variant);
        for (let index = 0; index < 9; index += 1) {
          const x = 8 + random() * 48;
          const y = 8 + random() * 48;
          context.fillStyle = `rgba(${tone}, ${0.25 + random() * 0.6})`;
          const size = 0.65 + random() * 1.3;
          context.fillRect(x, y, size, size);
        }
        return sprite;
      })
    );
  }

  function createGpuRenderer() {
    const canvas = document.createElement("canvas");
    let gl;
    const shaders = [];
    let program;
    let buffer;
    let texture;
    let staticBuffer;
    try {
      gl = canvas.getContext("webgl", { alpha: true, antialias: false, depth: false,
        stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false });
      if (!gl) return null;
      const compile = (type, source) => {
        const shader = gl.createShader(type);
        shaders.push(shader);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error("Galaxy shader compilation failed");
        return shader;
      };
      program = gl.createProgram();
      gl.attachShader(program, compile(gl.VERTEX_SHADER, `
        attribute vec2 position;
        attribute vec2 uv;
        attribute float opacity;
        attribute vec4 orbit;
        attribute vec3 anchor;
        uniform vec2 viewport;
        uniform vec4 field;
        uniform float elapsed;
        uniform float reduced;
        uniform float orbital;
        uniform float formation;
        uniform float approach;
        varying vec2 textureUv;
        varying vec2 hazeUv;
        varying float haze;
        varying float alpha;
        // Keep in step with formationPose() in the canvas fallback.
        // The young disk spins fast and spins down into the steady orbit. Like a
        // density wave, the arm pattern turns as one rigid shape (3 extra turns),
        // so the arms always trail. Only the bulge, inside the arms, whips round
        // faster still (+3.5 turns, Gaussian within r ~ 0.1), so no arm is ever
        // bent into a leading curve. Decays as (1 - f)^3 over 5 seconds.
        // Keep in step with formationSpin() and FORMATION_SECONDS.
        float spinTurns(float radius) {
          return 3.0 + 3.5 * exp(-(radius * radius) / 0.0049);
        }
        float spinAt(float radius) {
          if (formation >= 1.0) return 0.0;
          return 6.2831853 * spinTurns(radius) * pow(1.0 - formation, 3.0);
        }
        float spinRate(float radius) {
          if (formation >= 1.0) return 0.0;
          return 6.2831853 * spinTurns(radius) * 3.0 * pow(1.0 - formation, 2.0) / 5.0;
        }
        float settleAt(float radius) {
          if (formation >= 1.0) return 1.0;
          float local = clamp((formation - radius * 0.5) / 0.5, 0.0, 1.0);
          return local * local * (3.0 - 2.0 * local);
        }
        void main() {
          vec2 corner = position;
          vec2 point = position;
          alpha = opacity;
          haze = 0.0;
          // Gas uses the flat haze sprite (atlas cell 11) on the same quad corners.
          hazeUv = vec2(0.75, 0.5) + step(0.0, position) * 0.25;
          if (orbital > 0.5) {
            float bulge = smoothstep(0.0, 0.45, formation);
            if (anchor.z > 1.5) {
              float settle = settleAt(orbit.y);
              float stars = smoothstep(0.35, 0.85, settle);
              float angle = orbit.x - elapsed * 0.012 * orbit.z + spinAt(orbit.y);
              float radius = orbit.y;
              vec2 axes = field.zw;
              if (settle < 1.0) {
                // Diffuse gas in a thick, irregular halo settles into the thin
                // disk, scatter converging into the arms; stars form inside-out.
                float scatter = fract(orbit.w * 4.3262379) - 0.5;
                float cloud = orbit.y * 1.3 + 0.12 + 0.18 * fract(orbit.w * 1.618034);
                angle += (1.0 - settle) * scatter * 1.2;
                radius = mix(cloud, orbit.y, settle) + (1.0 - settle) * 0.04 * sin(orbit.w * 3.0 + elapsed * 0.8);
                axes.y = mix(field.z * 0.8, field.w, settle);
                float ignite = smoothstep(0.6, 0.85, settle) * (1.0 - smoothstep(0.85, 1.0, settle));
                haze = 1.0 - stars;
                alpha *= mix(0.26, 1.0 + 0.45 * ignite, stars) * smoothstep(0.0, 0.15, formation);
              }
              corner *= mix(7.0, 1.0, stars);
              // Long-exposure smear: while the disk spins fast, each sprite
              // stretches along its orbit by roughly one frame of travel.
              float smear = spinRate(orbit.y) * radius * axes.x / 60.0;
              if (smear > 0.5) {
                vec2 tangent = normalize(vec2(-sin(angle) * axes.x, cos(angle) * axes.y));
                float stretch = min(6.0, 1.0 + smear / max(4.0, length(corner) * 1.4142));
                corner += tangent * dot(corner, tangent) * (stretch - 1.0);
                alpha /= sqrt(stretch);
              }
              angle -= approach * 0.34;
              vec2 direction = vec2(cos(angle), sin(angle));
              float depth = (fract(orbit.w * 1.618034) - 0.5) * 0.26;
              float relief = max(0.0, 1.0 - radius) * (0.76 + 0.38 * direction.y * radius + depth);
              point = anchor.xy + field.xy + (corner + direction * radius * axes) / (1.0 - approach * relief);
              alpha *= mix(0.9 + sin(elapsed * 0.45 + orbit.w) * 0.1, 1.0, reduced);
            } else if (anchor.z > 0.5) {
              // The bulge glow condenses first; its bright core point follows.
              point = corner * mix(0.5, 1.0, bulge) * (1.0 + approach * 0.85) + anchor.xy + field.xy;
              bool corePoint = uv.x < 0.25 && uv.y < 0.25;
              alpha *= corePoint ? smoothstep(0.25, 0.7, formation) : bulge;
            } else {
              point = corner + anchor.xy;
              alpha *= mix(0.85 + sin(elapsed * 0.7 + orbit.w) * 0.15, 1.0, reduced);
            }
          }
          gl_Position = vec4(point / viewport * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
          textureUv = uv;
        }`));
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, `
        precision mediump float;
        uniform sampler2D atlas;
        varying vec2 textureUv;
        varying vec2 hazeUv;
        varying float haze;
        varying float alpha;
        void main() {
          vec4 color = texture2D(atlas, textureUv);
          if (haze > 0.001) color = mix(color, texture2D(atlas, hazeUv), haze);
          gl_FragColor = vec4(color.rgb, color.a * alpha);
        }`));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("Galaxy shader linking failed");
      gl.useProgram(program);
      buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      // 3,200 sprites covers wide-screen stars, both galaxies, their nuclei, and
      // the gas haze drawn alongside stars during encounters and re-formation.
      const vertices = new Float32Array(3200 * 6 * 5);
      gl.bufferData(gl.ARRAY_BUFFER, vertices.byteLength, gl.DYNAMIC_DRAW);
      for (const [name, size, offset] of [["position", 2, 0], ["uv", 2, 8], ["opacity", 1, 16]]) {
        const location = gl.getAttribLocation(program, name);
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, size, gl.FLOAT, false, 20, offset);
      }
      const atlas = document.createElement("canvas");
      atlas.width = atlas.height = 512;
      const ctx = atlas.getContext("2d");
      canvasState.starSprites.flat().forEach((sprite, index) => {
        ctx.drawImage(sprite, index % 4 * 128, Math.floor(index / 4) * 128, 128, 128);
      });
      ctx.drawImage(canvasState.nucleusSprite, 256, 256, 128, 128);
      ctx.drawImage(canvasState.hazeSprite, 384, 256, 128, 128);
      // Cell 9 is an antialiased background star; cell 10 is the nucleus glow;
      // cell 11 is the broad, flat gas haze used while the galaxy forms.
      ctx.fillStyle = "rgb(195, 216, 239)";
      ctx.beginPath();
      ctx.arc(192, 320, 60, 0, Math.PI * 2);
      ctx.fill();
      texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ONE, gl.ONE);
      const viewport = gl.getUniformLocation(program, "viewport");
      const orbital = gl.getUniformLocation(program, "orbital");
      const field = gl.getUniformLocation(program, "field");
      const elapsed = gl.getUniformLocation(program, "elapsed");
      const reduced = gl.getUniformLocation(program, "reduced");
      const formation = gl.getUniformLocation(program, "formation");
      const approach = gl.getUniformLocation(program, "approach");
      const orbitLocation = gl.getAttribLocation(program, "orbit");
      const anchorLocation = gl.getAttribLocation(program, "anchor");
      staticBuffer = gl.createBuffer();
      let staticKey = "";
      let staticCount = 0;
      let orbitalFrame = false;
      const bindAttributes = (stride) => {
        for (const [name, size, offset] of [["position", 2, 0], ["uv", 2, 8], ["opacity", 1, 16]]) {
          gl.vertexAttribPointer(gl.getAttribLocation(program, name), size, gl.FLOAT, false, stride, offset);
        }
      };
      let count = 0;
      const corners = [0, 1, 2, 2, 1, 3];
      const renderer = {
        begin() {
          count = 0;
          orbitalFrame = false;
          gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
          bindAttributes(20);
          gl.disableVertexAttribArray(orbitLocation);
          gl.disableVertexAttribArray(anchorLocation);
          gl.uniform1f(orbital, 0);
          if (canvas.width !== elements.canvas.width || canvas.height !== elements.canvas.height) {
            canvas.width = elements.canvas.width;
            canvas.height = elements.canvas.height;
            gl.viewport(0, 0, canvas.width, canvas.height);
          }
          gl.uniform2f(viewport, canvasState.width, canvasState.height);
          gl.clear(gl.COLOR_BUFFER_BIT);
        },
        sprite(index, x, y, size, alpha) {
          if (alpha <= 0 || x + size / 2 < 0 || y + size / 2 < 0
            || x - size / 2 > canvasState.width || y - size / 2 > canvasState.height) return;
          if (count + 30 > vertices.length) return;
          const left = x - size / 2, top = y - size / 2;
          const u = index % 4 / 4, v = Math.floor(index / 4) / 4;
          // Triangle vertices share the original sprite geometry and UVs.
          for (const corner of corners) {
            const right = corner & 1, bottom = corner >> 1;
            vertices[count++] = left + right * size;
            vertices[count++] = top + bottom * size;
            vertices[count++] = u + right / 4;
            vertices[count++] = v + bottom / 4;
            vertices[count++] = alpha;
          }
        },
        orbit(companion, centerX, centerY, radiusX, radiusY) {
          orbitalFrame = true;
          const key = [canvasState.width, canvasState.height, radiusX, radiusY, companion, canvasState.budget.tier].join(":");
          gl.bindBuffer(gl.ARRAY_BUFFER, staticBuffer);
          if (key !== staticKey) {
            const data = [];
            const append = (index, size, alpha, angle, radius, frequency, phase, x, y, kind) => {
              const u = index % 4 / 4, v = Math.floor(index / 4) / 4;
              for (const corner of corners) {
                const right = corner & 1, bottom = corner >> 1;
                data.push((right - 0.5) * size, (bottom - 0.5) * size,
                  u + right / 4, v + bottom / 4, alpha,
                  angle, radius, frequency, phase, x, y, kind);
              }
            };
            for (const star of canvasState.stars) {
              append(9, star.radius * 128 / 60, star.alpha * 0.48, 0, 0, 0, star.phase,
                star.x * canvasState.width, star.y * canvasState.height, 0);
            }
            const particles = companion ? canvasState.remnantParticles : canvasState.particles;
            for (const particle of particles) {
              const angle = companion ? particle.arm * Math.PI + particle.radius * 7.3 - 1.08
                : particle.arm * Math.PI * 2 / geometry.arms + particle.radius * geometry.twist + geometry.phase;
              append(particle.spriteIndex, particle.spriteSize, particle.alpha * particle.fade,
                angle + particle.angleJitter, particle.radius + particle.radialJitter,
                particle.frequency, particle.phase, 0, 0, 2);
            }
            const radius = Math.min(radiusX, radiusY) * 0.4;
            append(10, radius * 2, 1, 0, 0, 0, 0, 0, 0, 1);
            append(0, radius * 0.65, 1, 0, 0, 0, 0, 0, 0, 1);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
            staticCount = data.length / 12;
            staticKey = key;
          }
          bindAttributes(48);
          gl.enableVertexAttribArray(orbitLocation);
          gl.vertexAttribPointer(orbitLocation, 4, gl.FLOAT, false, 48, 20);
          gl.enableVertexAttribArray(anchorLocation);
          gl.vertexAttribPointer(anchorLocation, 3, gl.FLOAT, false, 48, 36);
          gl.uniform1f(orbital, 1);
          gl.uniform1f(elapsed, canvasState.elapsed);
          gl.uniform1f(reduced, reducedMotion.matches ? 1 : 0);
          gl.uniform1f(formation, companion ? 1 : canvasState.formation);
          gl.uniform1f(approach, canvasState.approach);
          gl.uniform4f(field, centerX, centerY, radiusX, radiusY * (companion ? 0.78 : 1));
          gl.drawArrays(gl.TRIANGLES, 0, staticCount);
        },
        flush() {
          if (orbitalFrame) return;
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, vertices.subarray(0, count));
          gl.drawArrays(gl.TRIANGLES, 0, count / 5);
        }
      };
      canvas.className = "galaxy-sky";
      canvas.setAttribute("aria-hidden", "true");
      canvas.addEventListener("webglcontextlost", (event) => {
        event.preventDefault();
        // Fall back immediately, including when paused or showing a settled search.
        canvasState.gpu = null;
        canvas.remove();
        elements.hero.dataset.galaxyRenderer = "canvas";
        drawGalaxyIfVisible();
      }, { once: true });
      elements.canvas.after(canvas);
      shaders.forEach((shader) => gl.deleteShader(shader));
      elements.hero.dataset.galaxyRenderer = "webgl";
      return renderer;
    } catch (_error) {
      if (!gl) return null;
      shaders.forEach((shader) => gl.deleteShader(shader));
      if (program) gl.deleteProgram(program);
      if (buffer) gl.deleteBuffer(buffer);
      if (staticBuffer) gl.deleteBuffer(staticBuffer);
      if (texture) gl.deleteTexture(texture);
      return null;
    }
  }

  // Forming gas: a broad, flat falloff with no bright centre, so neighbouring
  // particles merge into one continuous cloud instead of separate bokeh.
  function buildHazeSprite() {
    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = 128;
    const context = sprite.getContext("2d");
    const glow = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    glow.addColorStop(0, "rgba(176, 200, 238, 0.42)");
    glow.addColorStop(0.35, "rgba(160, 188, 232, 0.3)");
    glow.addColorStop(0.68, "rgba(140, 172, 222, 0.1)");
    glow.addColorStop(1, "rgba(122, 160, 214, 0)");
    context.fillStyle = glow;
    context.fillRect(0, 0, 128, 128);
    return sprite;
  }

  function buildNucleusSprite() {
    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = 256;
    const context = sprite.getContext("2d");
    const glow = context.createRadialGradient(128, 128, 0, 128, 128, 128);
    glow.addColorStop(0, "rgba(248, 251, 255, 0.8)");
    glow.addColorStop(0.09, "rgba(226, 239, 255, 0.38)");
    glow.addColorStop(0.3, "rgba(163, 195, 235, 0.12)");
    glow.addColorStop(1, "rgba(122, 166, 214, 0)");
    context.fillStyle = glow;
    context.fillRect(0, 0, 256, 256);
    return sprite;
  }

  function performanceBudgetFor(width) {
    if (width <= 480) {
      return { companion: 80, dpr: 1, impact: 28, particles: 300, remnant: 180, stars: 90, tier: "phone" };
    }
    if (width < 760) {
      return { companion: 130, dpr: 1, impact: 48, particles: 430, remnant: 260, stars: 140, tier: "compact" };
    }
    if (width < 1200) {
      return { companion: 160, dpr: 1.25, impact: 72, particles: 500, remnant: 350, stars: 220, tier: "medium" };
    }
    return { companion: 200, dpr: 1.25, impact: 96, particles: 600, remnant: 400, stars: 280, tier: "wide" };
  }

  function buildCanvasScene() {
    const random = seededRandom(0xAC202608);
    const compact = canvasState.width < 760;
    const budget = canvasState.budget || performanceBudgetFor(canvasState.width);
    if (!canvasState.starSprites.length) canvasState.starSprites = buildStarSprites();
    if (!canvasState.nucleusSprite) canvasState.nucleusSprite = buildNucleusSprite();
    if (!canvasState.hazeSprite) canvasState.hazeSprite = buildHazeSprite();
    if (!canvasState.rendererInitialized) {
      canvasState.rendererInitialized = true;
      canvasState.gpu = createGpuRenderer();
      if (!canvasState.gpu) elements.hero.dataset.galaxyRenderer = "canvas";
    }
    canvasState.stars = Array.from({ length: budget.stars }, () => ({
      alpha: 0.16 + random() * 0.7,
      phase: random() * Math.PI * 2,
      radius: 0.25 + random() * 1.25,
      x: random(),
      y: random()
    }));
    canvasState.particles = Array.from({ length: budget.particles }, (_, index) => createParticle(random, index, geometry.arms, { compact }));
    canvasState.companionParticles = Array.from({ length: budget.companion }, (_, index) => createParticle(random, index, 2, { compact, remnant: true }));
    canvasState.remnantParticles = Array.from({ length: budget.remnant }, (_, index) => createParticle(random, index, 2, { compact, remnant: true }));

  }

  function resizeCanvas() {
    const heroRect = elements.hero.getBoundingClientRect();
    const fieldRect = elements.field.getBoundingClientRect();
    const coreRect = elements.core.getBoundingClientRect();
    canvasState.width = Math.max(1, Math.round(heroRect.width));
    canvasState.height = Math.max(1, Math.round(heroRect.height));
    canvasState.approachStart = Math.max(0, fieldRect.top + window.scrollY - canvasState.parallax.y - canvasState.mergerOffset.y - 100);
    const previousTier = canvasState.budget?.tier;
    canvasState.budget = performanceBudgetFor(canvasState.width);
    canvasState.dpr = Math.min(window.devicePixelRatio || 1, canvasState.budget.dpr);
    elements.hero.dataset.galaxyBudget = canvasState.budget.tier;
    elements.hero.dataset.galaxyDpr = canvasState.dpr.toFixed(2);
    elements.hero.dataset.galaxyFramePacing = "display";
    elements.hero.dataset.galaxyParticleBudget = String(
      canvasState.budget.particles + canvasState.budget.companion + canvasState.budget.remnant
    );
    elements.canvas.width = Math.round(canvasState.width * canvasState.dpr);
    elements.canvas.height = Math.round(canvasState.height * canvasState.dpr);
    elements.canvas.style.width = `${canvasState.width}px`;
    elements.canvas.style.height = `${canvasState.height}px`;
    canvasState.field = {
      centerX: coreRect.left - heroRect.left + coreRect.width / 2 - canvasState.parallax.x - canvasState.mergerOffset.x,
      centerY: coreRect.top - heroRect.top + coreRect.height / 2 - canvasState.parallax.y - canvasState.mergerOffset.y,
      radiusX: fieldRect.width * geometry.radiusX,
      radiusY: fieldRect.height * geometry.radiusY
    };
    buildCanvasScene();
    if (canvasState.merger.encounter && previousTier !== canvasState.budget.tier) startEncounter();
    drawGalaxyIfVisible();
    scheduleLabelCollisions({ updateFocus: true });
    positionFocus();
  }

  function drawSelectedArm(context, centerX, centerY, radiusX, radiusY, mergerProgress) {
    const selectedNode = state.selected ? nodeElements.get(state.selected) : null;
    if (!selectedNode) return;
    const arm = Number.parseInt(selectedNode.dataset.arm || "0", 10);
    context.save();
    context.beginPath();
    for (let step = 0; step <= 84; step += 1) {
      const progress = 0.04 + step / 84 * 0.94;
      const point = mergerProgress > 0.5
        ? remnantPoint(progress, arm, centerX, centerY, radiusX * 0.92, radiusY * 0.78)
        : spiralPoint(progress, arm, centerX, centerY, radiusX, radiusY, orbitalOffset(progress));
      if (step === 0) context.moveTo(point.x, point.y);
      else context.lineTo(point.x, point.y);
    }
    context.strokeStyle = "rgba(176, 214, 255, 0.18)";
    context.lineWidth = 0.65;
    context.stroke();
    context.restore();
  }

  function drawParticleSet(context, particles, pointFor, time, alphaMultiplier = 1, distortion = 0) {
    context.save();
    context.globalCompositeOperation = "lighter";
    particles.forEach((particle) => {
      const point = pointFor(particle);
      const fade = particle.fade;
      const shimmer = reducedMotion.matches ? 1 : 0.9 + Math.sin(time * 0.00045 + particle.phase) * 0.1;
      const tidalX = distortion * Math.sin(particle.phase + particle.radius * 9) * (0.2 + particle.radius) * 20;
      const tidalY = distortion * Math.cos(particle.phase * 0.7 + particle.radius * 7) * (0.2 + particle.radius) * 11;
      const tone = particle.tone < 0.12 ? 2 : particle.tone < 0.42 ? 1 : 0;
      const size = particle.spriteSize * (point.scale ?? 1);
      const alpha = particle.alpha * fade * shimmer * alphaMultiplier * (point.alpha ?? 1);
      const haze = point.haze ?? 0;
      if (canvasState.gpu) {
        if (haze > 0.001) canvasState.gpu.sprite(11, point.x + tidalX, point.y + tidalY, size, alpha * haze);
        canvasState.gpu.sprite(particle.spriteIndex, point.x + tidalX, point.y + tidalY, size, alpha * (1 - haze));
        return;
      }
      if (haze > 0.001) {
        context.globalAlpha = alpha * haze;
        context.drawImage(canvasState.hazeSprite, point.x + tidalX - size / 2, point.y + tidalY - size / 2, size, size);
      }
      context.globalAlpha = alpha * (1 - haze);
      context.drawImage(canvasState.starSprites[tone][particle.variant],
        point.x + tidalX - size / 2, point.y + tidalY - size / 2, size, size);
    });
    context.restore();
  }

  function orbitalAngle(particle, companion = false, elapsed = canvasState.elapsed) {
    if (!companion && geometry.angle) return geometry.angle(particle.radius, particle.arm, particle.angleJitter, elapsed);
    const base = companion
      ? particle.arm * Math.PI + particle.radius * 7.3 - 1.08
      : particle.arm * Math.PI * 2 / geometry.arms + particle.radius * geometry.twist + geometry.phase;
    // The arms wind toward increasing angles outward, so orbit toward decreasing
    // angles to keep the arms trailing. The time scale is slow at rest.
    const frequency = particle.frequency ?? 1 / Math.pow(particle.radius * particle.radius + 0.25 * 0.25, 0.75);
    return base + particle.angleJitter - elapsed * 0.012 * frequency;
  }

  function orbitalOffset(radius, elapsed) {
    return orbitalAngle({ arm: 0, radius, angleJitter: 0 }, false, elapsed)
      - (radius * geometry.twist + geometry.phase);
  }

  // Galaxy formation, shared with the WebGL vertex shader: diffuse gas in a
  // thick, irregular halo settles into the thin inclined disk with a slight
  // wind-up along the orbit, the arms emerge from scatter, and stars form
  // inside-out. Gas draws as soft haze that condenses into crisp stars.
  const smoothstep = (from, to, value) => {
    const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
    return t * t * (3 - 2 * t);
  };

  // Matches spinAt() in the WebGL shader: a rigid pattern spin (arms always
  // trail) plus a faster bulge confined inside the arms, decaying as (1 - f)^3.
  function formationSpin(radius, elapsed = canvasState.elapsed) {
    const formation = canvasState.formation + (elapsed - canvasState.elapsed) / FORMATION_SECONDS;
    if (formation >= 1) return 0;
    return Math.PI * 2 * (3 + 3.5 * Math.exp(-(radius * radius) / 0.0049)) * Math.pow(1 - formation, 3);
  }

  function formationSettle(radius) {
    if (canvasState.formation >= 1) return 1;
    return smoothstep(0, 1, (canvasState.formation - radius * 0.5) / 0.5);
  }

  function formationPose(particle, angle, radius, radiusX, radiusY) {
    const settle = formationSettle(radius);
    const spin = formationSpin(radius);
    if (settle >= 1 && spin === 0) return null;
    const fraction = (value) => value - Math.floor(value);
    const scatter = fraction(particle.phase * 4.3262379) - 0.5;
    const cloud = radius * 1.3 + 0.12 + 0.18 * fraction(particle.phase * 1.618034);
    const stars = smoothstep(0.35, 0.85, settle);
    const ignite = smoothstep(0.6, 0.85, settle) * (1 - smoothstep(0.85, 1, settle));
    return {
      angle: angle + spin + (1 - settle) * scatter * 1.2,
      radius: cloud + (radius - cloud) * settle + (1 - settle) * 0.04 * Math.sin(particle.phase * 3 + canvasState.elapsed * 0.8),
      radiusY: radiusX * 0.8 + (radiusY - radiusX * 0.8) * settle,
      alpha: (0.26 + (0.74 + 0.45 * ignite) * stars) * smoothstep(0, 0.15, canvasState.formation),
      haze: 1 - stars,
      scale: 7 - 6 * stars
    };
  }

  function setFormation(value) {
    const startLabels = canvasState.formationNodes && canvasState.formation < 0.9 && value >= 0.9;
    canvasState.formation = Math.min(1, Math.max(0, value));
    elements.hero.style.setProperty("--galaxy-formation", canvasState.formation.toFixed(4));
    if (canvasState.formation >= 1 && ["forming", "reforming"].includes(elements.hero.dataset.galaxyFormation)) {
      elements.hero.dataset.galaxyFormation = "formed";
    }
    if (startLabels || canvasState.formation === 1) {
      canvasState.lastOrbitLayout = canvasState.elapsed;
      scheduleLabelCollisions({ updateFocus: true });
    }
  }

  function beginFormation() {
    if (reducedMotion.matches || canvasState.merger.target || elements.hero.dataset.merger === "remnant") return;
    if (canvasState.paused) {
      elements.hero.dataset.galaxyFormation = "skipped";
      scheduleLabelCollisions({ updateFocus: true });
      return;
    }
    canvasState.formationNodes = true;
    elements.hero.dataset.galaxyFormation = "forming";
    setFormation(0);
    syncGalaxyActivity();
  }

  // Clearing a search: the merged remnant relaxes outward into the disk plane and
  // dissolves into gas while the full galaxy re-forms from a part-formed state
  // (inner disk settled, outer gas still falling in, a little spin left).
  function beginRelease() {
    canvasState.release = 0;
    canvasState.formationNodes = false;
    elements.hero.dataset.galaxyFormation = "reforming";
    setFormation(0.38);
  }

  function completeFormation() {
    canvasState.release = 1;
    if (canvasState.formation < 1) setFormation(1);
  }

  function updateOrbitingNodes() {
    if (canvasState.merger.target || elements.hero.classList.contains("is-node-choreography")) return;
    const width = canvasState.field.radiusX / geometry.radiusX;
    const height = canvasState.field.radiusY / geometry.radiusY;
    posts.forEach((post, index) => {
      const node = nodeElements.get(post.slug);
      const position = nodePosition(index, posts.length);
      const x = (position.x - parseFloat(node.style.getPropertyValue("--node-x"))) * width / 100;
      const y = (position.y - parseFloat(node.style.getPropertyValue("--node-y"))) * height / 100;
      node.style.translate = `${x.toFixed(2)}px ${y.toFixed(2)}px`;
    });
    // Keep labels readable and the open preview anchored without measuring every frame.
    if ((!canvasState.formationNodes || canvasState.formation === 1) && canvasState.elapsed - canvasState.lastOrbitLayout >= LABEL_LAYOUT_SECONDS) {
      canvasState.lastOrbitLayout = canvasState.elapsed;
      scheduleLabelCollisions({ updateFocus: true });
    }
    if (state.selected && canvasState.elapsed - canvasState.lastOrbitFocus >= 0.1) {
      canvasState.lastOrbitFocus = canvasState.elapsed;
      positionFocus();
    }
  }

  function startEncounter() {
    const merger = canvasState.merger;
    if (!window.GalaxyDynamics || !canvasState.particles.length) return;
    const seeds = (particles, companion) => particles.map((particle) => ({
      radius: Math.max(0.06, particle.radius + particle.radialJitter),
      angle: orbitalAngle(particle, companion),
      spin: -1
    }));
    merger.encounter = new window.GalaxyDynamics.Encounter(
      seeds(canvasState.particles, false), seeds(canvasState.companionParticles, true)
    );
    merger.sprites = [...canvasState.particles, ...canvasState.companionParticles];
    canvasState.lastDraw = 0;
    merger.progress = 0;
    merger.settled = false;
    if (elements.motion) {
      elements.motion.disabled = false;
      elements.motion.textContent = canvasState.paused ? "Resume motion" : "Pause motion";
    }
    const field = elements.field.getBoundingClientRect();
    const hero = elements.hero.getBoundingClientRect();
    merger.nodeFrame = { width: field.width, height: field.height, x: field.left - hero.left, y: field.top - hero.top };
    merger.nodes = posts.map((post, index) => {
      const node = nodeElements.get(post.slug);
      const initial = nodePosition(index, posts.length);
      const x = (initial.x / 100 - geometry.centerX) / geometry.radiusX;
      const y = (initial.y / 100 - geometry.centerY) / geometry.radiusY;
      let closest = 0;
      let distance = Infinity;
      merger.encounter.particles.slice(0, canvasState.particles.length).forEach((star, i) => {
        const d = (star.x + 1.4 - x) ** 2 + (star.y + 0.25 - y) ** 2;
        if (d < distance) { distance = d; closest = i; }
      });
      node.getAnimations().forEach((animation) => animation.cancel());
      node.style.visibility = "";
      return { node, particle: closest, match: node.classList.contains("is-match"),
        targetX: parseFloat(node.style.getPropertyValue("--node-x")) / 100 * field.width,
        targetY: parseFloat(node.style.getPropertyValue("--node-y")) / 100 * field.height };
    });
    elements.hero.classList.add("is-encounter-choreography");
    elements.hero.dataset.encounterPhase = "approach";
    elements.hero.classList.add("is-merging");
    if (shouldAnimateGalaxy()) elements.hero.dataset.galaxyActivity = "running";
    if (!canvasState.animationFrame && shouldAnimateGalaxy()) {
      canvasState.animationFrame = requestAnimationFrame(animateGalaxy);
    }
  }

  function setMergerTarget(target, { replay = false } = {}) {
    const merger = canvasState.merger;
    const previous = merger.target;
    const signature = JSON.stringify([state.category, state.query.trim(), state.savedOnly]);
    const changed = target !== merger.target || signature !== merger.signature;
    merger.target = target;
    merger.signature = signature;
    if (elements.replay) elements.replay.hidden = !target;
    if (!target || reducedMotion.matches || canvasState.paused) {
      merger.encounter = null;
      if (elements.motion) {
        elements.motion.disabled = reducedMotion.matches;
        elements.motion.textContent = canvasState.paused ? "Resume motion" : "Pause motion";
      }
      elements.hero.classList.remove("is-encounter-choreography");
      nodeElements.forEach((node) => {
        node.style.translate = "";
        node.style.opacity = "";
        node.style.visibility = target && !node.classList.contains("is-match") ? "hidden" : "";
      });
      merger.progress = target;
      elements.hero.dataset.encounterPhase = target ? "remnant" : "archive";
      elements.hero.classList.remove("is-merging");
      if (!target && previous && !reducedMotion.matches && !canvasState.paused) beginRelease();
    } else if (changed || replay || !merger.encounter) {
      startEncounter();
    }
    if (shouldAnimateGalaxy()) elements.hero.dataset.galaxyActivity = "running";
    if (!canvasState.animationFrame && shouldAnimateGalaxy()) {
      canvasState.lastDraw = 0;
      canvasState.animationFrame = requestAnimationFrame(animateGalaxy);
    }
  }

  function drawNucleus(context, x, y, radius, alpha = 1, coreAlpha = alpha) {
    context.save();
    context.globalCompositeOperation = "lighter";
    context.globalAlpha = alpha;
    if (canvasState.gpu) {
      canvasState.gpu.sprite(10, x, y, radius * 2, alpha);
      canvasState.gpu.sprite(0, x, y, radius * 0.65, coreAlpha);
      context.restore();
      return;
    }
    context.drawImage(canvasState.nucleusSprite, x - radius, y - radius, radius * 2, radius * 2);
    const size = radius * 0.65;
    context.globalAlpha = coreAlpha;
    context.drawImage(canvasState.starSprites[0][0], x - size / 2, y - size / 2, size, size);
    context.restore();
  }

  function drawEncounter(context, delta, centerX, centerY, radiusX, radiusY) {
    const merger = canvasState.merger;
    const encounter = merger.encounter;
    // Twelve simulation units in four wall-clock seconds. Keep each physics advance bounded.
    let remaining = Math.min(delta, 0.1) * 3;
    while (remaining > 0 && encounter.time < window.GalaxyDynamics.duration) {
      const step = Math.min(remaining, 0.1);
      encounter.advance(step);
      remaining -= step;
    }
    const phase = encounter.phase;
    const reveal = Math.min(1, encounter.time / 1.5);
    const ease = reveal * reveal * (3 - 2 * reveal);
    const zoom = 1 - ease * 0.52;
    const cameraX = -1.4 * (1 - ease);
    const cameraY = -0.25 * (1 - ease);
    const project = (star) => ({
      x: centerX + (star.x - cameraX) * radiusX * zoom,
      y: centerY + ((star.y - cameraY) * radiusY + star.z * radiusX * 0.28) * zoom
    });
    merger.progress = Math.min(1, encounter.time / window.GalaxyDynamics.duration);
    // Finish the physical encounter with an authored two-arm reading constellation.
    // This visual relaxation keeps the search endpoint legible, rather than claiming
    // that a collisionless gravitational remnant spontaneously forms a spiral disk.
    const settle = Math.max(0, (merger.progress - 0.58) / 0.42);
    const blend = settle * settle * (3 - 2 * settle);
    const stellarPoint = (star, particle) => {
      const physical = project(star);
      const spiral = remnantPoint(particle.radius, particle.arm % 2, centerX, centerY,
        radiusX * 0.92, radiusY * 0.78, particle.angleJitter * 0.45, particle.radialJitter * 0.5);
      return { x: physical.x + (spiral.x - physical.x) * blend,
        y: physical.y + (spiral.y - physical.y) * blend };
    };
    elements.hero.dataset.encounterPhase = phase;
    elements.hero.dataset.encounterTime = encounter.time.toFixed(2);
    elements.hero.dataset.encounterSeparation = encounter.separation.toFixed(3);
    elements.hero.classList.toggle("is-merging", phase !== "remnant");
    elements.hero.classList.add("has-stellar-encounter");
    // Mergers drag glowing gas into tidal bridges and tails, then compress it
    // where the cores meet and trigger a burst of young star formation.
    const gas = smoothstep(0.05, 0.25, merger.progress) * (1 - smoothstep(0.55, 0.85, merger.progress));
    const starburst = smoothstep(0.42, 0.58, merger.progress) * (1 - smoothstep(0.7, 0.95, merger.progress));
    const [coreA, coreB] = encounter.cores;
    context.save();
    context.globalCompositeOperation = "lighter";
    encounter.particles.forEach((star, index) => {
      const particle = merger.sprites[index];
      const point = stellarPoint(star, particle);
      // Escaped stars continue on their trajectories; only distant light fades from view.
      const distance = Math.hypot(star.x, star.y, star.z);
      const visibility = Math.min(1, Math.max(0, (7 - distance) / 3)) * (1 - blend) + blend;
      const tone = particle.tone < 0.12 ? 2 : particle.tone < 0.42 ? 1 : 0;
      const size = particle.spriteSize * (0.72 + zoom * 0.28);
      const presence = visibility * (star.galaxy === 1 ? Math.min(1, reveal * 3) : 1);
      const nearestCore = Math.min(Math.hypot(star.x - coreA.x, star.y - coreA.y), Math.hypot(star.x - coreB.x, star.y - coreB.y));
      const alpha = particle.alpha * presence * (1 + 0.6 * starburst * Math.max(0, 1 - nearestCore / 0.7));
      const hazeAlpha = index % 3 === 0 ? particle.alpha * presence * gas * 0.1 : 0;
      if (canvasState.gpu) {
        if (hazeAlpha > 0.003) canvasState.gpu.sprite(11, point.x, point.y, size * 5.5, hazeAlpha);
        canvasState.gpu.sprite(particle.spriteIndex, point.x, point.y, size, alpha);
        return;
      }
      if (hazeAlpha > 0.003) {
        context.globalAlpha = hazeAlpha;
        context.drawImage(canvasState.hazeSprite, point.x - size * 2.75, point.y - size * 2.75, size * 5.5, size * 5.5);
      }
      context.globalAlpha = Math.min(1, alpha);
      context.drawImage(canvasState.starSprites[tone][particle.variant], point.x - size / 2, point.y - size / 2, size, size);
    });
    context.restore();
    const frame = merger.nodeFrame;
    merger.nodes.forEach(({ node, particle, match, targetX, targetY }) => {
      const point = stellarPoint(encounter.particles[particle], merger.sprites[particle]);
      const dx = (point.x - frame.x - targetX) * (1 - blend);
      const dy = (point.y - frame.y - targetY) * (1 - blend);
      node.style.translate = `${dx.toFixed(2)}px ${dy.toFixed(2)}px`;
      node.style.opacity = match ? "1" : String(Math.max(0, 1 - merger.progress * 1.5));
      node.style.visibility = !match && merger.progress >= 2 / 3 ? "hidden" : "";
    });
    if (merger.progress >= 1) {
      elements.hero.classList.remove("is-encounter-choreography");
      elements.hero.dataset.galaxyActivity = "settled";
      if (!merger.settled) {
        merger.settled = true;
        if (elements.motion) { elements.motion.disabled = true; elements.motion.textContent = "Merge complete"; }
        scheduleLabelCollisions({ updateFocus: true });
      }
    }
    encounter.cores.forEach((core, index) => {
      const point = project(core);
      point.x += (centerX - point.x) * blend;
      point.y += (centerY - point.y) * blend;
      drawNucleus(context, point.x, point.y, Math.min(radiusX, radiusY) * 0.3,
        index === 1 ? Math.min(1, reveal * 3) : 1);
    });
  }

  function updateApproach(delta) {
    const current = canvasState.approach;
    const distance = canvasState.field.radiusY * 1.65;
    const start = canvasState.approachStart;
    const target = smoothstep(start, start + distance, window.scrollY) * (mobileLayout.matches ? MOBILE_APPROACH : 1);
    if (reducedMotion.matches || canvasState.merger.target) {
      canvasState.approach = 0;
    } else if (!canvasState.paused && !state.selected && delta) {
      const next = touch.matches ? target : current + (target - current) * (1 - Math.exp(-delta * 12));
      canvasState.approach = Math.abs(target - next) < 0.001 ? target : next;
    }
    if (current === canvasState.approach) {
      if (touch.matches) canvasState.approachDirection = 0;
      return;
    }
    elements.core.parentElement.style.transform = `translate(-50%, -50%) scale(${1 + canvasState.approach * 0.85})`;
    const direction = Math.sign(target - (touch.matches ? current : canvasState.approach));
    const turn = direction !== canvasState.approachDirection;
    canvasState.approachDirection = direction;
    if (!mobileLayout.matches && !canvasState.merger.target && (turn || Math.abs(canvasState.approach - canvasState.labelApproach) > 0.1)) {
      scheduleLabelCollisions();
    }
  }

  function drawGalaxy(time) {
    const context = canvasState.context;
    if (!context || !canvasState.width || !canvasState.height) return;
    const delta = canvasState.lastDraw && shouldAnimateGalaxy() && (!window.UniversePerspective || document.documentElement.dataset.universePerspective === "ready")
      ? Math.min(0.1, Math.max(0, (time - canvasState.lastDraw) / 1000)) : 0;
    canvasState.lastDraw = time;
    const mobileOrbit = mobileLayout.matches && canvasState.formation === 1 && !canvasState.merger.target;
    if (!mobileOrbit) canvasState.elapsed += delta;
    else if (!canvasState.approachDirection) canvasState.elapsed += delta * 0.3;
    if (canvasState.formation < 1) setFormation(canvasState.formation + delta / FORMATION_SECONDS);
    if (canvasState.release < 1) canvasState.release = Math.min(1, canvasState.release + delta / 1.4);
    updateApproach(delta);
    updateOrbitingNodes();
    const parallax = canvasState.parallax;
    if (!reducedMotion.matches && !canvasState.paused) {
      // Match the former 30 fps easing without speeding up on high-refresh displays.
      const easing = 1 - Math.pow(1 - 0.075, delta * 30);
      parallax.x += (parallax.targetX - parallax.x) * easing;
      parallax.y += (parallax.targetY - parallax.y) * easing;
    } else if (reducedMotion.matches) {
      parallax.x = 0;
      parallax.y = 0;
    }
    for (const axis of ["x", "y"]) {
      const value = `${parallax[axis].toFixed(2)}px`;
      if (elements.hero.style.getPropertyValue(`--parallax-${axis}`) !== value) {
        elements.hero.style.setProperty(`--parallax-${axis}`, value);
      }
    }
    canvasState.gpu?.begin();
    context.setTransform(canvasState.dpr, 0, 0, canvasState.dpr, 0, 0);
    if (!canvasState.gpu || state.selected || canvasState.hadSelection) {
      context.clearRect(0, 0, canvasState.width, canvasState.height);
    }
    canvasState.hadSelection = Boolean(state.selected);
    const clock = canvasState.elapsed * 1000;
    const gpuOrbit = canvasState.gpu && canvasState.release >= 1
      && !(canvasState.merger.target && canvasState.merger.encounter && !reducedMotion.matches);
    if (!gpuOrbit) canvasState.stars.forEach((star) => {
      const pulse = reducedMotion.matches ? 1 : 0.85 + Math.sin(clock * 0.0007 + star.phase) * 0.15;
      if (canvasState.gpu) {
        canvasState.gpu.sprite(9, star.x * canvasState.width, star.y * canvasState.height,
          star.radius * 128 / 60, star.alpha * pulse * 0.48);
        return;
      }
      context.beginPath();
      context.fillStyle = `rgba(195, 216, 239, ${star.alpha * pulse * 0.48})`;
      context.arc(star.x * canvasState.width, star.y * canvasState.height, star.radius, 0, Math.PI * 2);
      context.fill();
    });
    const { radiusX, radiusY } = canvasState.field;
    const centerX = canvasState.field.centerX + parallax.x;
    const centerY = canvasState.field.centerY + parallax.y;
    const merger = canvasState.merger;
    if (merger.target && merger.encounter && !reducedMotion.matches) {
      drawEncounter(context, delta, centerX, centerY, radiusX, radiusY);
    } else {
      if (elements.hero.classList.contains("has-stellar-encounter")) elements.hero.classList.remove("has-stellar-encounter");
      const phase = merger.target ? "remnant" : "archive";
      if (elements.hero.dataset.encounterPhase !== phase) elements.hero.dataset.encounterPhase = phase;
      drawSelectedArm(context, centerX, centerY, radiusX, radiusY, merger.target);
      if (gpuOrbit) {
        canvasState.gpu.orbit(Boolean(merger.target), centerX, centerY, radiusX, radiusY);
      } else {
        if (!merger.target && canvasState.release < 1) {
          const relax = smoothstep(0, 1, canvasState.release);
          const gas = smoothstep(0, 0.6, relax) * 0.8;
          drawParticleSet(context, canvasState.remnantParticles, (particle) => {
            const angle = orbitalAngle(particle, true) - relax * 1.1;
            const radius = (particle.radius + particle.radialJitter) * (1 + 0.4 * relax);
            return { x: centerX + Math.cos(angle) * radius * radiusX,
              y: centerY + Math.sin(angle) * radius * radiusY * (0.78 + 0.22 * relax),
              alpha: (1 - relax) * (1 - relax), haze: gas, scale: 1 + 4 * gas };
          }, clock);
        }
        const particles = merger.target ? canvasState.remnantParticles : canvasState.particles;
        drawParticleSet(context, particles, (particle) => {
          const angle = orbitalAngle(particle, Boolean(merger.target));
          const radius = particle.radius + particle.radialJitter;
          const pose = merger.target ? null : formationPose(particle, angle, radius, radiusX, radiusY);
          const phase = particle.phase * 1.618034;
          const point = projectDisk(pose?.angle ?? angle, pose?.radius ?? radius, centerX, centerY, radiusX,
            pose?.radiusY ?? radiusY * (merger.target ? 0.78 : 1), (phase - Math.floor(phase) - 0.5) * 0.26);
          if (pose) {
            point.alpha = pose.alpha;
            point.scale *= pose.scale;
          }
          return point;
        }, clock);
        const bulge = merger.target ? 1 : smoothstep(0, 0.45, canvasState.formation);
        const corePoint = merger.target ? 1 : smoothstep(0.25, 0.7, canvasState.formation);
        drawNucleus(context, centerX, centerY, Math.min(radiusX, radiusY) * 0.4 * (0.5 + 0.5 * bulge) * (1 + canvasState.approach * 0.85), bulge, corePoint);
      }
    }
    canvasState.gpu?.flush();
    if (elements.phase) {
      const labels = { archive: "Stars in orbit", approach: "Two galaxies approaching", "first-passage": "First passage",
        "tidal-tails": "Tidal tails", coalescence: "Cores coalescing", remnant: "A shared galaxy" };
      const label = reducedMotion.matches ? "Motion reduced" : canvasState.paused ? "Motion paused" : labels[elements.hero.dataset.encounterPhase];
      if (elements.phase.textContent !== label) elements.phase.textContent = label;
    }
  }

  function drawGalaxyIfVisible(time = performance.now()) {
    if (!canvasState.intersectsViewport || document.hidden) return;
    drawGalaxy(time);
  }

  function animateGalaxy(time) {
    canvasState.animationFrame = 0;
    if (reducedMotion.matches) {
      syncMotionPreference();
      return;
    }
    if (!shouldAnimateGalaxy()) return;
    drawGalaxy(time);
    canvasState.animationFrame = window.requestAnimationFrame(animateGalaxy);
  }

  function shouldAnimateGalaxy() {
    return canvasState.intersectsViewport && !document.hidden && !reducedMotion.matches && !canvasState.paused
      && !printMedia.matches && !document.documentElement.dataset.universeMotion
      && !(canvasState.merger.encounter && canvasState.merger.progress >= 1);
  }

  function stopGalaxy() {
    window.cancelAnimationFrame(canvasState.animationFrame);
    canvasState.animationFrame = 0;
  }

  function syncMotionPreference() {
    if (reducedMotion.matches) completeFormation();
    syncGalaxyActivity();
  }

  function syncGalaxyActivity({ drawStaticFrame = true } = {}) {
    stopGalaxy();
    canvasState.lastDraw = 0;
    if (reducedMotion.matches) {
      setMergerTarget(canvasState.merger.target);
      elements.hero.classList.remove("is-merging");
      if (elements.field.dataset.labelLayoutState === "deferred") scheduleLabelCollisions({ updateFocus: true });
    }
    if (elements.motion) {
      elements.motion.disabled = reducedMotion.matches || Boolean(canvasState.merger.encounter && canvasState.merger.settled);
      elements.motion.textContent = canvasState.merger.encounter && canvasState.merger.settled ? "Merge complete" : canvasState.paused ? "Resume motion" : "Pause motion";
      elements.motion.setAttribute("aria-pressed", String(canvasState.paused));
    }
    if (elements.replay) elements.replay.disabled = reducedMotion.matches;
    const active = shouldAnimateGalaxy();
    elements.hero.dataset.galaxyActivity = active ? "running" : "paused";
    if (drawStaticFrame) drawGalaxyIfVisible();
    if (active) canvasState.animationFrame = window.requestAnimationFrame(animateGalaxy);
  }

  function observeGalaxyVisibility() {
    const heroRect = elements.hero.getBoundingClientRect();
    canvasState.intersectsViewport = heroRect.bottom > 0 && heroRect.top < window.innerHeight;
    if (!("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver((entries) => {
      const intersectsViewport = Boolean(entries[0]?.isIntersecting);
      if (intersectsViewport === canvasState.intersectsViewport) return;
      canvasState.intersectsViewport = intersectsViewport;
      syncGalaxyActivity();
    });
    observer.observe(elements.hero);
  }

  function nodePosition(index, total, elapsed = canvasState.elapsed, approach = canvasState.approach) {
    const rings = Math.ceil(total / geometry.arms);
    const arm = index % geometry.arms;
    const ring = Math.floor(index / geometry.arms);
    const progress = rings <= 1 ? 0.5 : (ring + 0.32) / (rings - 0.2);
    const radius = 0.3 + progress * 0.65;
    const spin = canvasState.formationNodes ? formationSpin(radius, elapsed) : 0;
    const point = spiralPoint(radius, arm, geometry.centerX * 100, geometry.centerY * 100, geometry.radiusX * 100, geometry.radiusY * 100, orbitalOffset(radius, elapsed) + spin, 0, approach);
    return {
      angle: point.angle,
      arm,
      progress: radius,
      x: Math.max(6, Math.min(94, point.x)),
      y: Math.max(6, Math.min(94, point.y))
    };
  }

  function remnantNodePosition(index, total) {
    const arms = 2;
    const rings = Math.max(1, Math.ceil(total / arms));
    const arm = index % arms;
    const ring = Math.floor(index / arms);
    const progress = (ring + 0.38) / (rings + 0.05);
    const radius = rings === 1 ? 0.374 + index * 0.126
      : Math.sqrt(0.22 ** 2 + progress * (0.92 ** 2 - 0.22 ** 2));
    const point = remnantPoint(
      radius,
      arm,
      geometry.centerX * 100,
      geometry.centerY * 100,
      geometry.radiusX * 92,
      geometry.radiusY * 78
    );
    return {
      angle: point.angle,
      arm,
      progress: radius,
      x: Math.max(7, Math.min(93, point.x)),
      y: Math.max(7, Math.min(93, point.y))
    };
  }

  function ejectedNodePosition(index, total) {
    const base = nodePosition(index, total);
    return {
      ...base,
      x: Math.max(1, Math.min(99, geometry.centerX * 100 + (base.x - geometry.centerX * 100) * 1.42)),
      y: Math.max(1, Math.min(99, geometry.centerY * 100 + (base.y - geometry.centerY * 100) * 1.42))
    };
  }

  function orbitalNodePosition(position, radians, scale) {
    const normalizedX = (position.x - geometry.centerX * 100) / (geometry.radiusX * 100);
    const normalizedY = (position.y - geometry.centerY * 100) / (geometry.radiusY * 100);
    const cosine = Math.cos(radians);
    const sine = Math.sin(radians);
    return {
      x: geometry.centerX * 100 + (normalizedX * cosine - normalizedY * sine) * geometry.radiusX * 100 * scale,
      y: geometry.centerY * 100 + (normalizedX * sine + normalizedY * cosine) * geometry.radiusY * 100 * scale
    };
  }

  function currentNodePosition(node, fieldRect) {
    const rect = node.getBoundingClientRect();
    return {
      opacity: Number.parseFloat(getComputedStyle(node).opacity) || 0.075,
      x: (rect.left - fieldRect.left + rect.width / 2) / fieldRect.width * 100,
      y: (rect.top - fieldRect.top + rect.height / 2) / fieldRect.height * 100
    };
  }

  function animateNodePath(node, from, to, { filtered, index, isVisible, wasFiltered }) {
    if (typeof node.animate !== "function") return 0;
    const direction = index % 2 ? -1 : 1;
    let first;
    let second;
    let opacityStops;
    let duration;

    if (filtered) {
      first = orbitalNodePosition(from, direction * (isVisible ? 0.68 : 0.54), isVisible ? 0.96 : 1.08);
      second = orbitalNodePosition(from, direction * (isVisible ? 1.72 : 1.34), isVisible ? 0.64 : 1.46);
      opacityStops = isVisible
        ? [from.opacity, Math.max(0.48, from.opacity), 0.92, 1]
        : [from.opacity, Math.max(0.16, from.opacity * 0.82), Math.max(0.1, from.opacity * 0.3), 0.075];
      duration = 1050;
    } else {
      first = orbitalNodePosition(from, direction * -0.72, wasFiltered ? 0.88 : 0.98);
      second = orbitalNodePosition(to, direction * 0.34, 1.08);
      opacityStops = [from.opacity, Math.max(0.34, from.opacity), 0.82, 1];
      duration = 900;
    }

    const delay = Math.min(180, index * 10);
    node.animate([
      { left: `${from.x}%`, opacity: opacityStops[0], top: `${from.y}%` },
      { easing: "cubic-bezier(.42, 0, .58, 1)", left: `${first.x}%`, opacity: opacityStops[1], offset: 0.32, top: `${first.y}%` },
      { easing: "cubic-bezier(.22, .68, .28, 1)", left: `${second.x}%`, opacity: opacityStops[2], offset: 0.72, top: `${second.y}%` },
      { left: `${to.x}%`, opacity: opacityStops[3], top: `${to.y}%` }
    ], {
      delay,
      duration,
      easing: "linear",
      fill: "backwards"
    });
    return duration + delay;
  }

  function labelSide(position, index) {
    const horizontal = Math.cos(position.angle);
    const vertical = Math.sin(position.angle);
    if (Math.abs(horizontal) > Math.abs(vertical) * 0.9) return horizontal >= 0 ? "right" : "left";
    if (Math.abs(vertical) > 0.58) return vertical >= 0 ? "below" : "above";
    return ["right", "below", "left", "above"][index % 4];
  }

  function overlapArea(left, right, padding = 3, dx = 0, dy = 0) {
    const overlapX = Math.min(left.right + dx, right.right) - Math.max(left.left + dx, right.left) + 2 * padding;
    if (overlapX <= 0) return 0;
    const overlapY = Math.min(left.bottom + dy, right.bottom) - Math.max(left.top + dy, right.top) + 2 * padding;
    return overlapY > 0 ? overlapX * overlapY : 0;
  }

  function coversMarker(rect, x, y, padding) {
    return x > rect.left - padding && x < rect.right + padding
      && y > rect.top - padding && y < rect.bottom + padding;
  }

  function resolveLabelCollisions() {
    if (elements.field.hidden) return;
    const phase = elements.hero.dataset.galaxyFormation;
    const waiting = phase === "waiting" && !canvasState.merger.target;
    if ((waiting || (phase === "forming" && canvasState.formation < 0.9)) && shouldAnimateGalaxy()) {
      elements.field.dataset.labelLayoutState = "deferred";
      return;
    }
    const startedAt = performance.now();
    elements.field.dataset.labelLayoutState = "running";
    const fieldRect = elements.field.getBoundingClientRect();
    const protectedRects = [elements.hero.querySelector(".galaxy-copy"), elements.hero.querySelector(".galaxy-playback")]
      .filter(Boolean)
      .map((element) => element.getBoundingClientRect())
      .filter((rect) => rect.width > 0 && rect.height > 0);
    const narrow = fieldRect.width <= 480;
    const distances = narrow
      ? [6, 12, 18, 24, 30, 36, 44, 52, 64, 76, 92, 108, 126, 144, 162, 180]
      : [16, 30, 46, 62];
    const offsets = [0, ...distances.flatMap((d) => [-d, d])].flatMap((nudge) => {
      const gaps = narrow && Math.abs(nudge) <= 44 ? [-2, 0, 4, 10, 18, 30] : [0];
      return gaps.map((gap) => ({ gap, nudge }));
    });
    const rootFontSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize || "16");
    // Check the same orbital clock at the next layout pass, without measuring on every frame.
    const orbiting = !canvasState.merger.target && canvasState.formation >= 0.9 && shouldAnimateGalaxy();
    const mobileOrbit = orbiting && mobileLayout.matches;
    canvasState.labelApproach = canvasState.approach;
    const nextApproach = mobileOrbit ? MOBILE_APPROACH : Math.max(0, Math.min(1, canvasState.approach + canvasState.approachDirection * 0.14));
    const interval = canvasState.approachDirection ? 0.25 : LABEL_LAYOUT_SECONDS;
    const nextTime = canvasState.elapsed + (mobileOrbit ? LABEL_LAYOUT_SECONDS / 2 : interval);
    const markers = [...nodeElements.values()]
      .filter((node) => !node.classList.contains("is-muted"))
      .map((node, index) => {
        const near = mobileOrbit ? nodePosition(index, posts.length, nextTime, 0) : null;
        const rect = near ? null : node.getBoundingClientRect();
        const centerX = near ? fieldRect.left + fieldRect.width * near.x / 100 : rect.left + rect.width / 2;
        const centerY = near ? fieldRect.top + fieldRect.height * near.y / 100 : rect.top + rect.height / 2;
        const next = orbiting ? nodePosition(index, posts.length, nextTime, nextApproach) : null;
        const nextX = next ? fieldRect.left + fieldRect.width * next.x / 100 : centerX;
        const nextY = next ? fieldRect.top + fieldRect.height * next.y / 100 : centerY;
        // A swipe can cross the full depth range before the next orbital layout.
        const path = [];
        if (mobileOrbit) {
          for (const time of [canvasState.elapsed, canvasState.elapsed + LABEL_LAYOUT_SECONDS]) {
            for (let step = 0; step <= 4; step++) {
              const point = nodePosition(index, posts.length, time, MOBILE_APPROACH * step / 4);
              path.push({
                x: fieldRect.left + fieldRect.width * point.x / 100 - centerX,
                y: fieldRect.top + fieldRect.height * point.y / 100 - centerY
              });
            }
          }
        }
        return { node, centerX, centerY, nextX, nextY, path };
      });
    const descriptors = markers.map(({ node, centerX, centerY, nextX, nextY, path }) => {
      const label = node.querySelector(".galaxy-node__label");
      if (!label) return null;
      const labelRect = label.getBoundingClientRect();
      const nodeStyle = getComputedStyle(node);
      const nodeSize = Number.parseFloat(nodeStyle.getPropertyValue("--node-size"))
        * rootFontSize;
      const labelWidth = labelRect.width;
      const labelHeight = labelRect.height;
      const current = node.dataset.labelSide || "right";
      const previousX = mobileOrbit && parseFloat(label.style.getPropertyValue("--label-nudge-x"));
      const previousY = mobileOrbit && parseFloat(label.style.getPropertyValue("--label-nudge-y"));
      const alternatives = [current, "right", "left", "above", "below"].filter((side, index, values) => values.indexOf(side) === index);
      const others = markers.filter(marker => marker.node !== node).map(marker => {
        const points = [{ x: marker.centerX, y: marker.centerY, r: 8 }];
        if (orbiting) points.push({ x: marker.nextX + centerX - nextX, y: marker.nextY + centerY - nextY, r: mobileOrbit ? 8 : 6 });
        for (let i = 0; i < path.length; i++) {
          points.push({ x: marker.centerX + marker.path[i].x - path[i].x, y: marker.centerY + marker.path[i].y - path[i].y, r: 5 });
        }
        const left = Math.min(...points.map(p => p.x - p.r));
        const right = Math.max(...points.map(p => p.x + p.r));
        return { left, right, points };
      });
      const candidates = [];
      let nearby = 0;

      alternatives.forEach((side) => {
        const vertical = side === "left" || side === "right";
        const axisStart = vertical ? centerY - labelHeight / 2 : centerX - labelWidth / 2;
        const labelLength = vertical ? labelHeight : labelWidth;
        // Edge candidates let labels clear the copy without moving their nodes.
        const clearanceNudges = protectedRects.flatMap((rect) => [
          (vertical ? rect.top : rect.left) - 8 - labelLength - axisStart,
          (vertical ? rect.bottom : rect.right) + 8 - axisStart
        ]);
        const direction = side === "left" || side === "above" ? -1 : 1;
        const baseX = centerX - labelWidth / 2 + (vertical ? direction * (labelWidth / 2 + nodeSize * 0.52) : 0);
        const baseY = centerY - labelHeight / 2 + (vertical ? 0 : direction * (labelHeight / 2 + nodeSize * 0.45));
        offsets.concat(clearanceNudges.map((nudge) => ({ nudge, gap: 0 }))).forEach(({ nudge, gap }) => {
          const nudgeX = vertical ? direction * gap : nudge;
          const nudgeY = vertical ? nudge : direction * gap;
          const left = baseX + nudgeX;
          const top = baseY + nudgeY;
          const rect = {
            bottom: top + labelHeight,
            height: labelHeight,
            left,
            right: left + labelWidth,
            top,
            width: labelWidth
          };
          const inBounds = rect.left >= fieldRect.left + 5
            && rect.right <= fieldRect.right - 5
            && rect.top >= fieldRect.top + 5
            && rect.bottom <= fieldRect.bottom - 5;
          if (!inBounds) return;
          if (protectedRects.some((protectedRect) => overlapArea(rect, protectedRect, 4) > 0)) return;
          const nextRect = orbiting ? {
            left: left + nextX - centerX, right: rect.right + nextX - centerX,
            top: top + nextY - centerY, bottom: rect.bottom + nextY - centerY
          } : rect;
          if (mobileOrbit && (nextRect.left < fieldRect.left + 6 || nextRect.right > fieldRect.right - 6
            || nextRect.top < fieldRect.top + 6 || nextRect.bottom > fieldRect.bottom - 6
            || protectedRects.some(area => overlapArea(nextRect, area, 4) > 0))) return;
          if (others.some(marker => {
            if (marker.left >= rect.right || marker.right <= rect.left) return false;
            for (const point of marker.points) if (coversMarker(rect, point.x, point.y, point.r)) return true;
            return false;
          })) return;
          const sideCost = side === current ? 0 : 5;
          const detachment = Math.max(0, Math.abs(nudge) - labelLength / 2);
          const cost = sideCost + Math.abs(nudge) * 0.06 + gap * 0.45 + detachment * 0.4;
          if (cost <= 10) nearby += 1;
          const change = Number.isFinite(previousX) && Number.isFinite(previousY)
            ? Math.abs(previousX - nudgeX) + Math.abs(previousY - nudgeY) + sideCost * 10 : 0;
          candidates.push({
            cost: cost + change * 0.5,
            nextRect,
            path,
            nudgeX,
            nudgeY,
            rect,
            side
          });
        });
      });

      candidates.sort((left, right) => left.cost - right.cost);
      return {
        candidates,
        nearby,
        label,
        minutes: Number(node.dataset.readingMinutes),
        node
      };
    })
      .filter(Boolean)
      .sort((left, right) => left.nearby - right.nearby || right.minutes - left.minutes);

    const candidateOverlap = (a, b) => {
      if (!mobileOrbit) return overlapArea(a.rect, b.rect, 2) + (orbiting ? overlapArea(a.nextRect, b.nextRect, 1) : 0);
      let largest = 0;
      for (let i = 0; i < a.path.length; i++) {
        const dx = a.path[i].x - b.path[i].x;
        const dy = a.path[i].y - b.path[i].y;
        largest = Math.max(largest, overlapArea(a.rect, b.rect, 3, dx, dy));
      }
      return largest;
    };
    let placements = [];
    let bestPeak = Infinity;
    const order = descriptors.filter((descriptor) => descriptor.candidates.length);
    // If a title is pushed far away, give it first choice and keep the closest complete layout.
    for (let attempt = 0; attempt < 10; attempt += 1) {
      let peak = 0;
      let priorityIndex = 0;
      const trial = [];
      order.forEach((descriptor, index) => {
        let best = null;
        for (const candidate of descriptor.candidates) {
          if (best && candidate.cost >= best.score) break;
          let collisions = 0;
          for (const placement of trial) {
            collisions += candidateOverlap(candidate, placement.candidate);
            if (best && collisions * 1000 + candidate.cost >= best.score) break;
          }
          const score = collisions * 1000 + candidate.cost;
          if (!best || score < best.score) best = { candidate, score };
          if (!collisions) break;
        }
        trial.push({ ...descriptor, candidate: best.candidate });
        if (best.score > peak) {
          peak = best.score;
          priorityIndex = index;
        }
      });
      if (peak < bestPeak) {
        placements = trial;
        bestPeak = peak;
      }
      if (bestPeak < 20 || priorityIndex === 0) break;
      order.unshift(...order.splice(priorityIndex, 1));
    }

    const collisionScore = (candidate, index, ceiling = Number.POSITIVE_INFINITY) => {
      let total = 0;
      for (let candidateIndex = 0; candidateIndex < placements.length; candidateIndex += 1) {
        if (candidateIndex === index) continue;
        total += candidateOverlap(candidate, placements[candidateIndex].candidate);
        if (total >= ceiling) break;
      }
      return total;
    };

    for (let pass = 0; pass < placements.length; pass += 1) {
      let moved = false;
      placements.forEach((placement, index) => {
        const currentCollision = collisionScore(placement.candidate, index);
        if (currentCollision <= 0) return;
        let bestCandidate = placement.candidate;
        let bestCollision = currentCollision;
        let bestScore = currentCollision * 1000 + placement.candidate.cost;
        for (const candidate of placement.candidates) {
          const collision = collisionScore(candidate, index, bestCollision || Number.POSITIVE_INFINITY);
          const score = collision * 1000 + candidate.cost;
          if (score >= bestScore) continue;
          bestCandidate = candidate;
          bestCollision = collision;
          bestScore = score;
          if (collision === 0) break;
        }
        if (bestCandidate === placement.candidate) return;
        placement.candidate = bestCandidate;
        moved = true;
      });
      if (!moved) break;
    }

    if (mobileOrbit) {
      placements.forEach((entry, index) => {
        if (!collisionScore(entry.candidate, index)) return;
        for (const candidate of entry.candidates) {
          const conflicts = placements.filter(other => other !== entry && candidateOverlap(candidate, other.candidate));
          if (conflicts.length !== 1) continue;
          const [neighbor] = conflicts;
          const alternate = neighbor.candidates.find(option => !candidateOverlap(option, candidate)
            && placements.every(other => other === entry || other === neighbor || !candidateOverlap(option, other.candidate)));
          if (!alternate) continue;
          entry.candidate = candidate;
          neighbor.candidate = alternate;
          return;
        }
      });
    }

    placements.forEach(({ candidate, label, node }) => {
      node.dataset.labelSide = candidate.side;
      label.style.setProperty("--label-nudge-x", `${candidate.nudgeX}px`);
      label.style.setProperty("--label-nudge-y", `${candidate.nudgeY}px`);
    });

    let overlapCount = 0;
    let clippedCount = descriptors.length - placements.length;
    const accepted = placements.map((placement) => placement.candidate.rect);
    accepted.forEach((rect, index) => {
      if (rect.left < fieldRect.left + 2 || rect.right > fieldRect.right - 2
        || rect.top < fieldRect.top + 2 || rect.bottom > fieldRect.bottom - 2) clippedCount += 1;
      for (let candidate = index + 1; candidate < accepted.length; candidate += 1) {
        if (overlapArea(rect, accepted[candidate], 2) > 0) overlapCount += 1;
      }
    });
    elements.field.dataset.labelOverlapCount = String(overlapCount);
    elements.field.dataset.labelClippedCount = String(clippedCount);
    elements.field.dataset.labelLayoutMs = (performance.now() - startedAt).toFixed(2);
    elements.field.dataset.labelPlacementCount = String(placements.length);
    elements.field.dataset.labelLayoutRuns = String(Number(elements.field.dataset.labelLayoutRuns || "0") + 1);
    elements.field.dataset.labelLayoutState = "settled";
  }

  function scheduleLabelCollisions({ delay = 0, updateFocus = false } = {}) {
    window.clearTimeout(layoutTimer);
    window.cancelAnimationFrame(layoutFrame);
    layoutTimer = 0;
    layoutFrame = 0;
    elements.field.dataset.labelLayoutState = "scheduled";
    // Measure once the particle-bound nodes reach their readable result positions.
    if (canvasState.merger.encounter && !canvasState.merger.settled) return;
    const queueFrame = () => {
      layoutTimer = 0;
      layoutFrame = window.requestAnimationFrame(() => {
        layoutFrame = 0;
        resolveLabelCollisions();
        if (updateFocus) positionFocus();
      });
    };
    if (delay > 0) layoutTimer = window.setTimeout(queueFrame, delay);
    else queueFrame();
  }

  function syncCategoryRailAffordance() {
    const rail = elements.categories;
    const overflow = rail.scrollWidth - rail.clientWidth;
    if (overflow <= 2) {
      rail.dataset.railState = "fit";
      elements.tuner.dataset.categoryRailState = "fit";
      return;
    }
    const atStart = rail.scrollLeft <= 2;
    const atEnd = rail.scrollLeft >= overflow - 2;
    rail.dataset.railState = atStart ? "start" : atEnd ? "end" : "middle";
    elements.tuner.dataset.categoryRailState = rail.dataset.railState;
  }

  function revealActiveCategory() {
    if (!mobileLayout.matches) return;
    const active = state.savedOnly
      ? elements.savedFilter
      : elements.categories.querySelector(`button[data-category="${CSS.escape(state.category)}"]`);
    if (!active) return;
    window.requestAnimationFrame(() => {
      const railRect = elements.categories.getBoundingClientRect();
      const activeRect = active.getBoundingClientRect();
      const centeredLeft = elements.categories.scrollLeft
        + activeRect.left - railRect.left
        - (railRect.width - activeRect.width) / 2;
      elements.categories.scrollLeft = Math.max(0, centeredLeft);
      syncCategoryRailAffordance();
    });
  }

  function createNode(post, index) {
    const position = nodePosition(index, posts.length);
    const minutes = minutesFor(post);
    const visibleLabel = nodeLabel(post);
    const node = document.createElement("button");
    node.type = "button";
    node.className = "galaxy-node";
    node.dataset.slug = post.slug;
    node.dataset.arm = String(position.arm);
    node.dataset.progress = position.progress.toFixed(4);
    node.dataset.labelSide = labelSide(position, index);
    node.dataset.readingMinutes = String(minutes);
    node.style.setProperty("--node-color", categoryColors[post.category] || categoryColors.technical);
    node.style.setProperty("--node-size", `${(1.03 + minutes * 0.105).toFixed(3)}rem`);
    node.style.setProperty("--node-x", `${position.x.toFixed(3)}%`);
    node.style.setProperty("--node-y", `${position.y.toFixed(3)}%`);
    node.setAttribute("aria-label", `${visibleLabel}. ${post.title}. ${post.date}, ${displayCategory(post.category)}, ${post.readingTime || "reading time unavailable"}.`);
    node.setAttribute("aria-pressed", "false");
    node.setAttribute("aria-controls", "galaxy-focus");
    node.title = post.title;
    node.append(text("span", "galaxy-node__label", visibleLabel));
    nodeElements.set(post.slug, node);
    elements.nodes.append(node);
  }

  function createEntryActions(post) {
    const actions = document.createElement("p");
    actions.className = "galaxy-entry__actions";
    const read = text("a", "", "Read entry");
    read.href = articleUrl(post);
    actions.append(read);
    if (!reading) return actions;
    const share = text("button", "", "Share");
    share.type = "button";
    share.setAttribute("aria-live", "polite");
    share.dataset.shareSlug = post.slug;
    const bookmark = text("button", "", bookmarks.has(post.slug) ? "Bookmarked" : "Bookmark");
    bookmark.type = "button";
    bookmark.dataset.bookmarkSlug = post.slug;
    bookmark.setAttribute("aria-pressed", String(bookmarks.has(post.slug)));
    actions.append(share, bookmark);
    return actions;
  }

  function enhanceEntry(entry, post) {
    entry.dataset.slug = post.slug;
    entry.dataset.blogSlug = post.slug;
    entry.dataset.blogSelected = "false";
    entry.style.setProperty("--entry-color", categoryColors[post.category] || categoryColors.technical);

    const body = entry.querySelector(".galaxy-entry__body");
    if (body && !body.querySelector(".galaxy-entry__actions")) body.append(createEntryActions(post));

    const media = entry.querySelector(".galaxy-entry__media");
    const image = media?.querySelector("img");
    entry.classList.toggle("has-media", Boolean(image));
    entry.dataset.hasMedia = String(Boolean(image));
    if (image && !observedEntryImages.has(image)) {
      const removeBrokenMedia = () => {
        media.remove();
        entry.classList.remove("has-media");
        entry.dataset.hasMedia = "false";
      };
      image.addEventListener("error", removeBrokenMedia, { once: true });
      observedEntryImages.add(image);
      if (image.complete && image.currentSrc && image.naturalWidth === 0) removeBrokenMedia();
    }

    entryElements.set(post.slug, entry);
    return entry;
  }

  function createEntry(post) {
    const entry = document.createElement("article");
    const source = heroSource(post);
    entry.className = "galaxy-entry";

    const meta = text("p", "galaxy-entry__meta", displayCategory(post.category));
    const date = text("time", "", post.date);
    date.dateTime = post.date;
    meta.append(date, text("span", "", post.readingTime || ""));

    const body = document.createElement("div");
    body.className = "galaxy-entry__body";
    const heading = document.createElement(entryHeadingTag);
    const headingLink = text("a", "", post.title);
    headingLink.href = articleUrl(post);
    heading.append(headingLink);
    body.append(heading, text("p", "galaxy-entry__summary", post.summary || ""));

    if (post.topics?.length) {
      const topics = document.createElement("ul");
      topics.className = "galaxy-entry__topics";
      topics.setAttribute("aria-label", "Topics");
      post.topics.forEach((topic) => topics.append(text("li", "", topic)));
      body.append(topics);
    }
    entry.append(meta, body);

    if (source) {
      const media = document.createElement("a");
      media.className = "galaxy-entry__media";
      media.href = articleUrl(post);
      media.setAttribute("aria-label", `Read ${post.title}`);
      const image = document.createElement("img");
      image.src = source;
      image.alt = post.heroAlt || "";
      image.loading = "lazy";
      image.decoding = "async";
      media.append(image);
      entry.append(media);
    }

    return enhanceEntry(entry, post);
  }

  function syncEntries() {
    entryElements.clear();
    const existingEntries = new Map();
    entryLists.forEach((list) => {
      [...list.querySelectorAll(":scope > article")].forEach((entry) => {
        const slug = String(entry.dataset.blogSlug || entry.dataset.slug || "").trim();
        if (slug && !existingEntries.has(slug)) existingEntries.set(slug, entry);
      });
    });

    const orderedEntries = new Map(entryLists.map((list) => [list, []]));
    posts.forEach((post) => {
      const existing = existingEntries.get(post.slug);
      orderedEntries.get(listFor(post)).push(existing ? enhanceEntry(existing, post) : createEntry(post));
    });
    const expectedEntries = new Set([...orderedEntries.values()].flat());
    entryLists.forEach((list) => {
      [...list.children].forEach((child) => {
        if (!expectedEntries.has(child)) child.remove();
      });
    });
    orderedEntries.forEach((entries, list) => {
      entries.forEach((entry, index) => {
        const current = list.children[index];
        if (current !== entry) list.insertBefore(entry, current || null);
      });
    });
  }

  function syncGroups(visibleSlugs, filtered) {
    if (featuredBand) featuredBand.hidden = filtered;
    entryLists.forEach((list) => {
      const group = list.closest("[data-galaxy-group]");
      if (!group) return;
      const visibleCount = posts.filter((post) => listFor(post) === list && visibleSlugs.has(post.slug)).length;
      group.hidden = visibleCount === 0;
      const count = group.querySelector("[data-galaxy-group-count]");
      if (count) count.textContent = String(visibleCount);
    });
  }

  function createCategories() {
    const counts = new Map();
    posts.forEach((post) => counts.set(post.category, (counts.get(post.category) || 0) + 1));
    const categories = [...counts].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]));
    const appendCategory = ([category, count]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.category = category;
      button.style.setProperty("--node-color", categoryColors[category] || categoryColors.technical);
      button.append(category === "all" ? "all writing" : displayCategory(category), " ",
        text("span", "galaxy-category-count", count));
      button.setAttribute("aria-pressed", String(category === state.category));
      elements.categories.append(button);
    };

    appendCategory(["all", posts.length]);

    const savedButton = document.createElement("button");
    savedButton.type = "button";
    savedButton.hidden = !reading;
    savedButton.dataset.savedFilter = "";
    savedButton.style.setProperty("--node-color", categoryColors.technical);
    const savedLabel = text("span", "galaxy-saved-filter__label", "saved");
    savedLabel.append(text("span", "", " reading"));
    savedButton.append(
      savedLabel,
      text("span", "galaxy-saved-filter__count", "0")
    );
    elements.categories.append(savedButton);
    categories.forEach(appendCategory);
    elements.categories.setAttribute("aria-label", "Filter writing by category or saved status");
    elements.savedFilter = savedButton;

    const savedStatus = text("output", "galaxy-saved-status", "0 saved entries");
    savedStatus.id = "galaxy-saved-count";
    savedStatus.setAttribute("aria-live", "polite");
    elements.categories.after(savedStatus);
    elements.savedStatus = savedStatus;
  }

  function updateBookmarkControls() {
    entryLists.flatMap((list) => [...list.querySelectorAll("button[data-bookmark-slug]")]).forEach((button) => {
      const bookmarked = bookmarks.has(button.dataset.bookmarkSlug);
      button.setAttribute("aria-pressed", String(bookmarked));
      button.textContent = bookmarked ? "Bookmarked" : "Bookmark";
    });
  }

  function updateSavedFilter() {
    const savedCount = posts.filter((post) => bookmarks.has(post.slug)).length;
    const noun = savedCount === 1 ? "entry" : "entries";
    elements.tuner.toggleAttribute("data-empty-saved", state.savedOnly && !savedCount);
    elements.savedFilter?.setAttribute("aria-pressed", String(state.savedOnly));
    elements.savedFilter?.removeAttribute("aria-label");
    const visibleCount = elements.savedFilter?.querySelector(".galaxy-saved-filter__count");
    if (visibleCount) visibleCount.textContent = String(savedCount);
    if (elements.savedStatus) elements.savedStatus.textContent = `${savedCount} saved ${noun}`;
  }

  function positionFocus() {
    const node = state.selected ? nodeElements.get(state.selected) : null;
    if (!node || elements.focus.hidden) return;
    const headerBottom = document.querySelector("#site-topbar")?.getBoundingClientRect().bottom || 0;
    elements.focus.style.setProperty("--focus-height", Math.floor(innerHeight - headerBottom - 16) + "px");
    const fieldRect = elements.field.getBoundingClientRect();
    const nodeRect = node.getBoundingClientRect();
    const popupWidth = elements.focus.offsetWidth;
    const popupHeight = elements.focus.offsetHeight;
    const body = elements.focusBody;
    const scrollable = body.scrollHeight > body.clientHeight;
    if (scrollable !== (body.tabIndex === 0)) body.tabIndex = scrollable ? 0 : -1;
    const gap = 18;
    const margin = 10;
    const anchorX = nodeRect.left - fieldRect.left + nodeRect.width / 2;
    const anchorY = nodeRect.top - fieldRect.top + nodeRect.height / 2;
    const nodeLeft = anchorX - node.offsetWidth / 2;
    const nodeRight = anchorX + node.offsetWidth / 2;
    const nodeTop = anchorY - node.offsetHeight / 2;
    const nodeBottom = anchorY + node.offsetHeight / 2;
    const spaceRight = fieldRect.width - nodeRight - gap;
    const spaceLeft = nodeLeft - gap;
    const spaceBelow = fieldRect.height - nodeBottom - gap;
    const spaceAbove = nodeTop - gap;
    let placement = spaceRight >= popupWidth ? "right" : spaceLeft >= popupWidth ? "left" : spaceBelow >= popupHeight ? "below" : "above";
    if (placement === "above" && spaceAbove < popupHeight && spaceBelow > spaceAbove) placement = "below";

    let left = nodeRight + gap;
    let top = anchorY - Math.min(68, popupHeight * 0.28);
    if (placement === "left") left = nodeLeft - gap - popupWidth;
    if (placement === "below") {
      left = anchorX - popupWidth / 2;
      top = nodeBottom + gap;
    }
    if (placement === "above") {
      left = anchorX - popupWidth / 2;
      top = nodeTop - gap - popupHeight;
    }
    const safeViewportTop = headerBottom + 8;
    const lastTop = fieldRect.height - popupHeight - margin;
    const minimumTop = Math.max(margin, Math.min(lastTop, safeViewportTop - fieldRect.top));
    const maximumTop = Math.min(lastTop, window.innerHeight - fieldRect.top - popupHeight - 8);
    left = Math.max(margin, Math.min(fieldRect.width - popupWidth - margin, left));
    top = Math.max(minimumTop, Math.min(maximumTop, top));
    elements.focus.style.setProperty("--focus-left", `${left}px`);
    elements.focus.style.setProperty("--focus-top", `${top}px`);
    elements.focus.dataset.placement = placement;
  }

  function cancelFocusFraming() {
    window.cancelAnimationFrame(focusFrame);
    window.clearTimeout(focusTimer);
    focusFrame = 0;
    focusTimer = 0;
    focusFrameGeneration += 1;
    document.documentElement.removeAttribute("data-galaxy-focus-framing");
  }

  function scheduleFocusFraming() {
    cancelFocusFraming();
    if (elements.focus.hidden || !state.selected) return;
    const generation = focusFrameGeneration;
    const root = document.documentElement;
    root.dataset.galaxyFocusFraming = "true";
    elements.focus.dataset.frameState = "framing";
    let attempts = 0;
    let previousTop = null;
    let stableFrames = 0;

    const settle = () => {
      if (generation !== focusFrameGeneration || elements.focus.hidden || !state.selected) return;
      attempts += 1;
      positionFocus();
      const headerBottom = document.querySelector("#site-topbar")?.getBoundingClientRect().bottom || 0;
      let bounds = elements.focus.getBoundingClientRect();
      const safeTop = headerBottom + 8;
      const safeBottom = window.innerHeight - 8;
      const delta = bounds.top < safeTop
        ? bounds.top - safeTop
        : bounds.bottom > safeBottom
          ? bounds.bottom - safeBottom
          : 0;
      if (Math.abs(delta) > 1) {
        window.scrollTo({ left: window.scrollX, top: window.scrollY + delta, behavior: "auto" });
        positionFocus();
        bounds = elements.focus.getBoundingClientRect();
      }
      const fieldBounds = elements.field.getBoundingClientRect();
      const safelyFramed = bounds.top >= safeTop - 1
        && bounds.bottom <= safeBottom + 1
        && bounds.top >= fieldBounds.top - 1
        && bounds.bottom <= fieldBounds.bottom + 1;
      const stable = previousTop !== null && Math.abs(bounds.top - previousTop) <= 0.5;
      stableFrames = safelyFramed && stable ? stableFrames + 1 : 0;
      previousTop = bounds.top;
      elements.focus.dataset.frameAttempts = String(attempts);
      if (stableFrames >= 2 || attempts >= 10) {
        elements.focus.dataset.frameState = safelyFramed ? "settled" : "unframed";
        root.removeAttribute("data-galaxy-focus-framing");
        window.clearTimeout(focusTimer);
        focusFrame = 0;
        focusTimer = 0;
        return;
      }
      focusFrame = window.requestAnimationFrame(settle);
    };

    focusFrame = window.requestAnimationFrame(settle);
    focusTimer = window.setTimeout(() => {
      if (generation !== focusFrameGeneration || elements.focus.dataset.frameState === "settled") return;
      window.cancelAnimationFrame(focusFrame);
      focusFrame = window.requestAnimationFrame(settle);
    }, 240);
  }

  function renderFocus() {
    const post = posts.find((candidate) => candidate.slug === state.selected);
    nodeElements.forEach((node, slug) => node.setAttribute("aria-pressed", String(slug === state.selected)));
    entryElements.forEach((entry, slug) => {
      const selected = slug === state.selected;
      entry.classList.toggle("is-selected", selected);
      entry.dataset.blogSelected = String(selected);
    });
    if (!post) {
      cancelFocusFraming();
      elements.focus.hidden = true;
      drawGalaxyIfVisible();
      return;
    }
    elements.focusMeta.textContent = `${post.date} · ${displayCategory(post.category)} · ${post.readingTime || "reading time unavailable"}`;
    elements.focusTitle.textContent = post.title;
    elements.focusSummary.textContent = post.summary || "";
    elements.focusTopics.textContent = (post.topics || []).join(" · ");
    elements.focusTopics.hidden = !(post.topics || []).length;
    const url = articleUrl(post);
    const changed = elements.focus.hidden || elements.focusLink.getAttribute("href") !== url;
    elements.focusLink.href = url;
    elements.focus.hidden = false;
    if (changed) elements.focusBody.scrollTop = 0;
    drawGalaxyIfVisible();
    positionFocus();
    scheduleFocusFraming();
  }

  function render(bookmarkSlug) {
    window.clearTimeout(searchTimer);
    searchTimer = 0;
    const query = searchable(state.query);
    const terms = query.match(/[\p{L}\p{N}]+(?:\.[\p{L}\p{N}]+)*(?:\+\+|#)?/gu) || (query ? [query] : []);
    const visible = posts.filter(post => matches(post, terms));
    const visibleSlugs = new Map(visible.map((post, index) => [post.slug, index]));
    const activeSlug = bookmarkSlug || document.activeElement?.closest(".galaxy-entry")?.dataset.slug;
    // Entries read top to bottom across the writing and case-study lists.
    const listOrder = state.savedOnly && activeSlug
      ? entryLists.flatMap((list) => [...list.querySelectorAll(":scope > article")].map((entry) => entry.dataset.slug))
      : [];
    const previouslyVisibleSlugs = listOrder.filter((slug) => !entryElements.get(slug)?.hidden);
    const activeVisibleIndex = previouslyVisibleSlugs.indexOf(activeSlug);
    const needsSavedFocusHandoff = state.savedOnly
      && activeVisibleIndex >= 0
      && !visibleSlugs.has(activeSlug);
    if (state.selected && !visibleSlugs.has(state.selected)) {
      state.selected = "";
      writeUrl("replaceState");
    }
    const filtered = state.category !== "all" || state.savedOnly || Boolean(query);
    // A search or filter owns the galaxy: land any formation at once.
    if (filtered) completeFormation();
    const wasFiltered = elements.hero.dataset.merger === "remnant";
    const canChoreograph = !filtered && hasRendered && !reducedMotion.matches && !canvasState.paused && typeof Element.prototype.animate === "function";
    const fieldRect = canChoreograph ? elements.field.getBoundingClientRect() : null;
    const startingPositions = new Map();
    if (canChoreograph) {
      nodeElements.forEach((node, slug) => startingPositions.set(slug, currentNodePosition(node, fieldRect)));
      nodeElements.forEach((node) => node.getAnimations().forEach((animation) => animation.cancel()));
      elements.hero.classList.add("is-node-choreography");
    }
    let longestChoreography = 0;
    let firstMatchY = visible.length ? 100 : 50;
    posts.forEach((post, index) => {
      const node = nodeElements.get(post.slug);
      const matchIndex = visibleSlugs.get(post.slug) ?? -1;
      const position = filtered
        ? (matchIndex >= 0 ? remnantNodePosition(matchIndex, visible.length) : ejectedNodePosition(index, posts.length))
        : nodePosition(index, posts.length);
      const slug = post.slug;
      const isVisible = visibleSlugs.has(slug);
      if (filtered && isVisible) firstMatchY = Math.min(firstMatchY, position.y);
      node.style.translate = "";
      node.style.opacity = "";
      node.style.visibility = filtered && !isVisible && reducedMotion.matches ? "hidden" : "";
      node.style.setProperty("--node-x", `${position.x.toFixed(3)}%`);
      node.style.setProperty("--node-y", `${position.y.toFixed(3)}%`);
      node.style.setProperty("--node-delay", "0ms");
      node.dataset.arm = String(position.arm);
      node.dataset.progress = position.progress.toFixed(4);
      node.dataset.labelSide = labelSide(position, index);
      node.classList.toggle("is-muted", !isVisible);
      node.classList.toggle("is-ejected", filtered && !isVisible);
      node.classList.toggle("is-match", filtered && isVisible);
      node.inert = !isVisible;
      node.tabIndex = isVisible ? 0 : -1;
      if (canChoreograph) {
        longestChoreography = Math.max(longestChoreography, animateNodePath(
          node,
          startingPositions.get(slug),
          position,
          { filtered, index, isVisible, wasFiltered }
        ));
      }
    });
    entryElements.forEach((entry, slug) => { entry.hidden = !visibleSlugs.has(slug); });
    syncGroups(visibleSlugs, filtered);
    let savedFocusTarget = null;
    if (needsSavedFocusHandoff) {
      const visibleInListOrder = listOrder.filter((slug) => visibleSlugs.has(slug));
      const nextSlug = visibleInListOrder[activeVisibleIndex] || visibleInListOrder[activeVisibleIndex - 1] || "";
      savedFocusTarget = nextSlug
        ? entryElements.get(nextSlug)?.querySelector("button[data-bookmark-slug]")
        : null;
      if (!savedFocusTarget) savedFocusTarget = elements.savedFilter;
    }
    elements.categories.querySelectorAll("button[data-category]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.category === state.category));
    });
    updateSavedFilter();
    elements.count.textContent = `${visible.length} ${visible.length === 1 ? "entry" : "entries"}`;
    elements.status.textContent = visible.length
      ? `[${visible.length} ${state.savedOnly ? "saved " : ""}published ${visible.length === 1 ? "entry" : "entries"} · engineering, systems, and life]`
      : `[no ${state.savedOnly ? "saved " : ""}published entry matches these filters]`;
    elements.empty.textContent = state.savedOnly
      ? (posts.some((post) => bookmarks.has(post.slug)) ? "No saved reading matches these filters." : "No saved reading yet. Bookmark an entry to add it to this constellation.")
      : "No writing matches that subject yet.";
    elements.empty.hidden = visible.length !== 0;
    if (noMatches) {
      noMatches.hidden = elements.empty.hidden;
      if (!noMatches.hidden) {
        noMatches.querySelector("p").textContent = state.savedOnly
          ? elements.empty.textContent : "No matches. Try fewer words or clear the filters.";
      }
    }
    if (savedFocusTarget) {
      savedFocusTarget.focus({ preventScroll: true });
      savedFocusTarget.scrollIntoView({ block: savedFocusTarget === elements.savedFilter ? "center" : "nearest", behavior: "instant" });
    }
    if (elements.categories.dataset.railState !== "fit") revealActiveCategory();
    elements.playback?.style.setProperty("--first-match-y", (firstMatchY / 100).toFixed(5));
    elements.hero.dataset.merger = filtered ? "remnant" : "archive";
    setMergerTarget(filtered ? 1 : 0);
    renderFocus();
    window.clearTimeout(choreographyTimer);
    if (canChoreograph) {
      choreographyTimer = window.setTimeout(() => {
        elements.hero.classList.remove("is-node-choreography");
      }, longestChoreography + 80);
    } else {
      elements.hero.classList.remove("is-node-choreography");
    }
    scheduleLabelCollisions({
      delay: canChoreograph && !reducedMotion.matches ? longestChoreography + 60 : 0,
      updateFocus: true
    });
    hasRendered = true;
  }

  function selectPost(slug, { focus = false } = {}) {
    if (!posts.some((post) => post.slug === slug)) return;
    if (state.selected === slug) {
      releasePost();
      return;
    }
    state.selected = slug;
    writeUrl("pushState");
    renderFocus();
    if (focus) elements.focusLink.focus({ preventScroll: true });
  }

  function releasePost({ restoreFocus = false } = {}) {
    if (!state.selected) return;
    const selectedNode = nodeElements.get(state.selected);
    state.selected = "";
    writeUrl("pushState");
    renderFocus();
    if (restoreFocus) selectedNode?.focus({ preventScroll: true });
  }

  function showBookmarks(saved, bookmarkSlug) {
    bookmarks = saved;
    if (!hasRendered) return;
    updateBookmarkControls();
    if (state.savedOnly) render(bookmarkSlug);
    else updateSavedFilter();
  }

  function revealGalaxy(target) {
    const shortViewport = target === elements.field && innerHeight < target.offsetHeight;
    if (shortViewport && elements.replay?.offsetHeight) target = elements.playback;
    const center = target === elements.core || (shortViewport && target === elements.field);
    target.scrollIntoView({
      behavior: reducedMotion.matches ? "auto" : "smooth",
      block: center ? "center" : "start"
    });
  }

  function bindEvents() {
    elements.motion = document.getElementById("galaxy-motion");
    elements.replay = document.getElementById("galaxy-replay");
    elements.phase = document.getElementById("galaxy-phase");
    elements.playback = document.querySelector(".galaxy-playback");
    elements.playback?.removeAttribute("hidden");
    elements.motion?.addEventListener("click", () => {
      canvasState.paused = !canvasState.paused;
      if (!canvasState.paused && canvasState.merger.target && !canvasState.merger.encounter) setMergerTarget(1);
      syncGalaxyActivity();
      if (!canvasState.merger.target) scheduleLabelCollisions();
    });
    elements.replay?.addEventListener("click", () => {
      canvasState.paused = false;
      setMergerTarget(1, { replay: true });
      syncGalaxyActivity();
      revealGalaxy(mobileLayout.matches ? elements.field : elements.core);
    });
    elements.hero.addEventListener("pointermove", (event) => {
      if (reducedMotion.matches || event.pointerType === "touch") return;
      const rect = elements.hero.getBoundingClientRect();
      canvasState.parallax.targetX = ((event.clientX - rect.left) / rect.width - 0.5) * 14;
      canvasState.parallax.targetY = ((event.clientY - rect.top) / rect.height - 0.5) * 10;
    }, { passive: true });
    elements.hero.addEventListener("pointerleave", () => {
      canvasState.parallax.targetX = 0;
      canvasState.parallax.targetY = 0;
    }, { passive: true });
    const scheduleSearch = event => {
      window.clearTimeout(searchTimer);
      searchTimer = 0;
      if (event.isComposing) return;
      state.query = elements.search.value.slice(0, 160);
      searchTimer = window.setTimeout(() => {
        writeUrl();
        render();
      }, reducedMotion.matches ? 40 : mobileLayout.matches ? 120 : 260);
    };
    elements.search.addEventListener("input", scheduleSearch);
    elements.search.addEventListener("compositionend", scheduleSearch);
    elements.search.addEventListener("change", () => {
      if (searchTimer) writeUrl();
    });
    elements.tuner.addEventListener("submit", (event) => {
      event.preventDefault();
      window.clearTimeout(searchTimer);
      state.query = elements.search.value.slice(0, 160);
      writeUrl();
      render();
      if (!mobileLayout.matches) return;
      const target = elements.empty.hidden ? elements.field : elements.tuner;
      if (target === elements.field) elements.search.blur();
      window.setTimeout(() => revealGalaxy(target), reducedMotion.matches ? 0 : 40);
    });
    elements.tuner.addEventListener("reset", () => window.setTimeout(() => {
      window.clearTimeout(searchTimer);
      state.query = "";
      writeUrl();
      render();
      elements.search.focus();
    }));
    noMatches?.querySelector("button").addEventListener("click", () => {
      elements.search.value = "";
      Object.assign(state, { query: "", category: "all", savedOnly: false, selected: "" });
      writeUrl("pushState");
      render();
      elements.search.focus();
    });
    elements.categories.addEventListener("click", (event) => {
      if (event.target.closest("button[data-saved-filter]")) {
        state.savedOnly = !state.savedOnly;
      } else {
        const button = event.target.closest("button[data-category]");
        if (!button || button.dataset.category === state.category) return;
        state.category = button.dataset.category;
      }
      writeUrl("pushState");
      render();
      if (noMatches && !noMatches.hidden) noMatches.scrollIntoView({ block: "nearest", behavior: "instant" });
    });
    elements.categories.addEventListener("scroll", syncCategoryRailAffordance, { passive: true });
    entryLists.forEach((list) => list.addEventListener("click", (event) => {
      const link = event.target.closest("a[href]");
      if (link && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
        rememberEntry(link);
        return;
      }
      const share = event.target.closest("button[data-share-slug]");
      if (share) {
        const post = posts.find(candidate => candidate.slug === share.dataset.shareSlug);
        if (post) reading.share(post, share);
        return;
      }
      const bookmark = event.target.closest("button[data-bookmark-slug]");
      if (bookmark) {
        const saved = reading.toggle(bookmark.dataset.bookmarkSlug, bookmark);
        if (saved) showBookmarks(saved, bookmark.dataset.bookmarkSlug);
      }
    }));
    elements.nodes.addEventListener("click", (event) => {
      const node = event.target.closest("button[data-slug]");
      if (!node) return;
      event.stopPropagation();
      selectPost(node.dataset.slug, { focus: event.detail === 0 });
    });
    elements.nodes.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      const visible = [...nodeElements.values()].filter((node) => node.tabIndex === 0);
      const current = visible.indexOf(document.activeElement);
      if (current < 0 || !visible.length) return;
      const delta = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1;
      visible[(current + delta + visible.length) % visible.length].focus();
      event.preventDefault();
    });
    elements.release.addEventListener("click", (event) => {
      event.stopPropagation();
      releasePost({ restoreFocus: true });
    });
    elements.focus.addEventListener("click", (event) => event.stopPropagation());
    document.addEventListener("click", (event) => {
      if (!state.selected || event.target.closest(".galaxy-node") || event.target.closest("#galaxy-focus")) return;
      releasePost();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !state.selected) return;
      releasePost({ restoreFocus: true });
      event.preventDefault();
    });
    window.addEventListener("resize", () => {
      if (elements.hero.offsetWidth === canvasState.width && elements.hero.offsetHeight === canvasState.height
        && Math.min(window.devicePixelRatio || 1, canvasState.budget.dpr) === canvasState.dpr) {
        if (canvasState.formation < 0.9) scheduleLabelCollisions({ updateFocus: true });
        else if (state.selected) positionFocus();
        return;
      }
      resizeCanvas();
      syncCategoryRailAffordance();
    }, { passive: true });
    document.addEventListener("visibilitychange", syncGalaxyActivity);
    const syncBackground = () => syncGalaxyActivity({ drawStaticFrame: false });
    printMedia.addEventListener?.("change", syncBackground);
    document.addEventListener("universe-perspective:depart", syncBackground);
    document.addEventListener("universe-perspective:settled", syncBackground);
    window.addEventListener("popstate", () => {
      const next = readUrlState();
      state.category = next.category;
      state.query = next.query;
      state.savedOnly = next.savedOnly;
      state.selected = next.selected;
      elements.search.value = state.query;
      render();
    });
    reducedMotion.addEventListener?.("change", syncMotionPreference);
    // Page choreography (logs-motion.js) asks for a formation replay on arrival.
    elements.hero.addEventListener("galaxy:form", beginFormation);
  }

  function publishedEntries() {
    return entryLists.flatMap(list => Array.from(list.querySelectorAll(":scope > .galaxy-entry"), entry => ({
      slug: entry.dataset.slug,
      category: entry.dataset.postCategory,
      title: entry.querySelector(".galaxy-entry__body :is(h3, h4) a")?.textContent.trim(),
      summary: entry.querySelector(".galaxy-entry__summary")?.textContent.trim(),
      date: entry.querySelector("time")?.dateTime,
      readingTime: entry.querySelector(".galaxy-entry__meta span")?.textContent.trim(),
      topics: Array.from(entry.querySelectorAll(".galaxy-entry__topics li"), topic => topic.textContent.trim())
    })));
  }

  function showArchiveError() {
    if (entryLists.some(list => list.querySelector(".galaxy-entry"))) return;
    elements.empty.textContent = "The archive could not be loaded. Reload this page to try again.";
    elements.empty.hidden = false;
  }

  async function loadPosts() {
    const entries = publishedEntries();
    const expected = Number(document.getElementById("blog-feed")?.dataset.archiveCount);
    if (entries.length && entries.length === expected && entries.every(post => post.slug && post.title && post.category)
      && new Set(entries.map(post => post.slug)).size === expected) return entries;
    try {
      const response = await fetch("/blog/posts.json", {
        headers: { Accept: "application/json" }, signal: AbortSignal.timeout?.(8000)
      });
      if (!response.ok) throw new Error(`Archive manifest returned ${response.status}`);
      const payload = await response.json();
      if (!Array.isArray(payload) || !payload.length || payload.some(post => !post?.slug?.trim() || !post.title?.trim())) {
        throw new Error("Invalid archive manifest");
      }
      return payload;
    } catch (error) {
      console.warn("Using the published archive on this page", error);
      if (entries.length) return entries;
      return Array.isArray(window.AC_LOG_POSTS) ? window.AC_LOG_POSTS : [];
    }
  }

  async function init() {
    const payload = await loadPosts();
    posts = payload
      .filter((post) => post && String(post.slug || "").trim() && String(post.title || "").trim())
      .map((post) => ({
        ...post,
        category: normalize(post.category || "technical"),
        slug: String(post.slug).trim(),
        topics: Array.isArray(post.topics) ? post.topics : []
      }))
      .sort((left, right) => timestamp(right.date) - timestamp(left.date) || left.slug.localeCompare(right.slug));

    if (!posts.length) {
      showArchiveError();
      return;
    }

    reading?.watch(showBookmarks);
    posts.forEach((post, index) => {
      post.searchText = searchable([post.title, post.summary, post.category, displayCategory(post.category), ...post.topics].join(" "));
      createNode(post, index);
    });
    syncEntries();
    createCategories();
    syncCategoryRailAffordance();

    const years = posts.map((post) => Number(String(post.date).slice(0, 4))).filter(Number.isFinite);
    elements.total.textContent = `${posts.length} published entries`;
    elements.range.textContent = `${Math.min(...years)} → ${Math.max(...years)}`;
    elements.tuner.hidden = false;
    elements.field.hidden = false;
    elements.field.dataset.ready = "true";

    const initial = readUrlState();
    state.category = initial.category;
    state.query = initial.query;
    state.savedOnly = initial.savedOnly;
    state.selected = initial.selected;
    elements.search.value = state.query;
    restoreEntry(history.state?.fromEntry);
    writeUrl();
    bindBrowseHandoff();
    bindEvents();
    observeGalaxyVisibility();
    resizeCanvas();
    render();
    syncGalaxyActivity({ drawStaticFrame: false });
    const resizeIfNeeded = () => {
      if (elements.hero.offsetHeight !== canvasState.height || elements.hero.offsetWidth !== canvasState.width) resizeCanvas();
    };
    if ("ResizeObserver" in window) {
      new ResizeObserver(resizeIfNeeded).observe(elements.hero);
    } else resizeIfNeeded();
    requestAnimationFrame(syncCategoryRailAffordance);
    document.fonts?.ready.then(() => scheduleLabelCollisions({ updateFocus: true }));
  }

  // Navigation samples the same live phase and actual responsive field. It
  // never advances this clock independently of Pause or visibility handling.
  window.UniverseGalaxy = Object.freeze({
    snapshot() {
      const core = elements.core.getBoundingClientRect();
      const field = elements.field.getBoundingClientRect();
      return {
        elapsed: canvasState.elapsed, formation: canvasState.formation, paused: canvasState.paused,
        approach: canvasState.approach,
        mode: canvasState.merger.progress > 0 ? "encounter" : "spiral",
        focus: { x: core.left + core.width / 2, y: core.top + core.height / 2,
          r: field.width * geometry.radiusX, radiusX: field.width * geometry.radiusX, radiusY: field.height * geometry.radiusY },
      };
    },
  });

  init().catch((error) => {
    console.error("Spiral galaxy archive unavailable", error);
    showArchiveError();
  });
})();
