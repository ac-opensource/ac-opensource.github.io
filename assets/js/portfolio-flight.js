(() => {
  "use strict";

  const voyage = document.querySelector(".voyage");
  if (!voyage) return;
  const controls = voyage.querySelector(".flight-window");
  const links = [...voyage.querySelectorAll("nav a")];
  const sections = links.map(link => voyage.querySelector(link.hash));
  const touch = matchMedia("(pointer: coarse)");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const clamp = value => Math.max(0, Math.min(1, value));
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, value) => {
    const t = clamp((value - a) / (b - a));
    return t * t * (3 - 2 * t);
  };

  // World position, yaw, pitch and bank. Each pair of spans reaches one portfolio anchor.
  const path = [
    [ .34, -2.2, -3.9, -.09, .62,  .38],
    [   0,-1.48,-2.55,    0, .56,  .26],
    [-.32, -.48,-1.19,  .12, .44, -.08],
    [-.42, -.08, -.52,  .11, .18, -.28],
    [-.24, .015, -.08,  .61, .08, -.06],
    [ .13, .032,  .32,  .65,-.05,  .24],
    [ .38, -.05,  .82,  .08,-.15,  .31],
    [ .32, -.16, 1.48, -.22,-.13, -.09],
    [ .04, -.21,  2.2, -.35, .02, -.18],
    [-.12, -.12,  3.1, -.06, .16,    0]
  ];

  function camera(position, width, height) {
    const time = Math.max(0, position * 2 + 1);
    const i = Math.min(path.length - 2, Math.floor(time));
    const t = time - i;
    const [x, y, z, yaw, pitch, bank] = path[i].map((b, axis) => {
      const a = (path[i - 1] || path[i])[axis];
      const c = path[i + 1][axis];
      const d = (path[i + 2] || path[i + 1])[axis];
      return b + .5 * t * (c - a + t * (2*a - 5*b + 4*c - d + t * (3*(b - c) + d - a)));
    });
    const narrow = clamp((1.35 - width / height) / .8);
    const focal = height * mix(1.68 - narrow * .98, 1.07 - narrow * .37, smooth(.1, 1, position));
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const cb = Math.cos(bank), sb = Math.sin(bank);
    const basis = [
      cy*cb - sy*sp*sb, -cy*sb - sy*sp*cb, sy*cp,
      cp*sb, cp*cb, sp,
      -sy*cb - cy*sp*sb, sy*sb - cy*sp*cb, cy*cp
    ];
    return { eye: [x, y, z], basis, focal, center: height * (.5 - .1 * narrow) };
  }

  function canvasField(canvas, {stars, count}) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    return ({ width, dpr }, { eye, basis: m, focal, center, launch = [0, 0] }) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(dpr, 0, 0, dpr, (width/2 + launch[0]) * dpr, (center + launch[1]) * dpr);
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < count * 8; i += 40) {
        const x = stars[i] - eye[0], y = stars[i+1] - eye[1], z = stars[i+2] - eye[2];
        const depth = m[2]*x + m[5]*y + m[8]*z;
        if (depth < .015 || stars[i+3] < 0) continue;
        const scale = focal / depth;
        const size = Math.min(5, stars[i+3] * Math.sqrt(1.2 / depth));
        ctx.fillStyle = stars[i+4] === 1 ? "#ffdfaf" : "#bfd6ff";
        ctx.globalAlpha = stars[i+7] * smooth(.015, .17, depth);
        ctx.fillRect((m[0]*x + m[3]*y + m[6]*z) * scale, (m[1]*x + m[4]*y + m[7]*z) * scale, size, size);
      }
    };
  }

  const dashboard = document.getElementById("dashboard");
  const stage = dashboard?.querySelector(".camera-window");
  const rig = stage?.querySelector(".camera-rig");

  function launchGeometry() {
    const origin = stage.querySelector(".field-origin").getBoundingClientRect();
    const box = stage.getBoundingClientRect();
    const x = origin.left + origin.width / 2;
    const y = origin.top + origin.height / 2;
    const index = dashboard.querySelector(".field-map").getBoundingClientRect();
    dashboard.style.setProperty("--index-left", index.x + "px");
    stage.style.setProperty("--pivot", (x - box.left) + "px " + (y - box.top) + "px");
    return { ...layout.launch, x, y, snapshot: window.UniversePageLandmark?.snapshot() };
  }

  function approach(view, offset, t) {
    const { width, height, launch } = layout;
    const { eye, basis: m, focal, center } = view;
    const project = i => -(eye[0]*m[i] + eye[1]*m[i+3] + eye[2]*m[i+6]);
    const scale = focal / project(2);
    const cx = width/2 + project(0)*scale, cy = center + project(1)*scale;
    const pan = smooth(0, .8, t);
    const x = mix(launch.x, cx, pan), y = mix(launch.y, cy, pan);
    const zoom = Math.exp(1.75 * smooth(0, .86, t));
    view.launch = [x - cx, y - cy, zoom, smooth(.18, .72, t)];
    view.anchor = [x - width/2, y - height/2];
    const paint = (name, value) => dashboard.style.setProperty(name, value);
    paint("--pan", (x - launch.x) + "px " + (y - launch.y) + "px");
    paint("--zoom", zoom);
    paint("--pin", Math.max(0, -offset - height) + "px");
    paint("--ink-light", 1 - smooth(.035, touch.matches ? .20 : .28, t));
    paint("--core-light", 1 - smooth(.16, .38, t));
    paint("--sculpture-light", 1 - smooth(.23, .42, t));
    paint("--ring-light", 1 - smooth(.21, .56, t));
    paint("--index-light", 1 - (touch.matches ? smooth(.09, .22, t) : smooth(.43, .57, t)));
    paint("--night", smooth(.045, touch.matches ? .305 : .36, t));
    if (touch.matches) {
      const extent = Math.hypot(width, height) / Math.min(width, height);
      const spread = mix(.48, extent * 3.3, smooth(.07, .49, t));
      paint("--bloom", `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${spread})`);
    } else {
      paint("--center", x + "px " + y + "px");
      paint("--reach", (smooth(.08, .49, t) * 182 - 80) + "%");
    }
    dashboard.toggleAttribute("data-dark-index", t > .32);
    dashboard.toggleAttribute("data-departed", t > .26);
    dashboard.toggleAttribute("data-zooming", t > .045);
    dashboard.toggleAttribute("data-index-away", t > (touch.matches ? .21 : .54));
    dashboard.toggleAttribute("data-map-away", t >= .56);
    canvas.style.setProperty("--starlight", smooth(.115, .42, t));
  }

  let canvas = voyage.querySelector("#sky");
  let layout, draw, frame, previousView, position, previousTime;
  const elements = sections.map(section => ({
    plane: section.querySelector(".flight-plane"),
    copy: section.querySelector(".copy"),
    art: section.querySelector(".art, .location")
  }));

  function fallback(field) {
    const replacement = canvas.cloneNode(false);
    canvas.replaceWith(replacement);
    canvas = replacement;
    draw = canvasField(canvas, field);
    previousView = null;
    requestRender();
    return draw;
  }

  function prepareField() {
    draw = null;
    import("./intro.js?v=20261220-touch1").then(async ({ createField }) => {
      draw = await createField(canvas, smooth, fallback, touch.matches);
      previousView = null;
      requestRender();
    }).catch(error => {
      console.warn("Portfolio sky unavailable", error);
    });
  }

  function place(element, transform, light) {
    if (!light && element.style.getPropertyValue("--light") === "0") return;
    element.style.setProperty("--pose", light ? transform : "none");
    element.style.setProperty("--light", light);
    element.toggleAttribute("data-distant", light < .1);
  }

  function fly(now) {
    frame = 0;
    if (!voyage.offsetHeight) {
      dashboard?.removeAttribute("data-approach");
      return;
    }
    if (!layout) return measure();
    const { width, height, stops, flying } = layout;
    const offset = -voyage.getBoundingClientRect().top;
    const docked = flying && stage && offset < 0;
    dashboard?.toggleAttribute("data-docked", Boolean(docked));
    const entering = docked && scrollY > layout.launch.start;
    if (entering && !layout.launch.snapshot) {
      layout.launch = launchGeometry();
    }
    dashboard?.toggleAttribute("data-approach", Boolean(entering));
    if (draw === undefined && (!stage || scrollY > 0)) prepareField();
    if ((docked && !entering) || (!flying && offset < -height - 1)) {
      previousView = null;
      position = undefined;
      return;
    }
    let target = Math.max(-.46, Math.min(0, offset / height * .46));
    for (let i = 1; i < stops.length; i++) {
      target += clamp((offset - stops[i-1]) / (stops[i] - stops[i-1]));
    }
    const elapsed = Math.min(64, now - previousTime);
    previousTime = now;
    const previousPosition = position;
    const moving = flying && position != null && Math.abs(target - position) < 1.1;
    position = moving && !touch.matches ? mix(position, target, 1 - Math.exp(-elapsed / 76)) : target;
    if (entering) position = Math.max(target - .12, Math.min(target + .12, position, 0));
    if (Math.abs(position - target) < .00035) position = target;
    const active = Math.max(0, Math.round(position));
    if (active !== layout.active) {
      links.forEach((link, i) => {
        if (i === active) link.setAttribute("aria-current", "step");
        else link.removeAttribute("aria-current");
      });
      layout.active = active;
    }
    voyage.style.setProperty("--progress", Math.max(0, position) / (sections.length - 1));

    const t = entering ? clamp(1 + position / .46) : 1;
    if (flying) {
      const arrival = smooth(.71, .98, t);
      controls.style.setProperty("--arrival", arrival);
      controls.toggleAttribute("data-entering", arrival < .1);
      elements.forEach(({ copy, art }, i) => {
        const d = position - i;
        const opacity = arrival * smooth(-.5, -.18, d) * (1 - smooth(.16, .48, d));
        const drift = d > 0 ? d * height * .34 : Math.max(-12, d * height * .1);
        place(copy, touch.matches ? "none" : "translateY(" + -drift + "px)", opacity);
        if (!art) return;
        if (i === sections.length - 1) {
          place(art, "none", opacity);
          return;
        }
        const moon = art.classList.contains("moon");
        const light = smooth(moon ? -1.2 : -.86, -.17, d) * (1 - smooth(.19, moon ? .9 : .54, d));
        if (!light) return place(art, "none", 0);
        const distance = Math.max(-1.2, Math.min(d, .78));
        const near = Math.max(0, distance - .22);
        const far = Math.min(0, distance + .22);
        const scale = Math.exp(moon ? distance * 2.05 : .18 * distance - 6 * far * far + 4 * near * near);
        const dx = (scale - 1) * width * (i === 2 ? -.19 : .16);
        const dy = (1 - scale) * height * (moon ? .28 : .095);
        const label = smooth(-.44, -.19, d) * (1 - smooth(.19, .38, d));
        art.style.setProperty("--label", moon ? 1 - smooth(.03, .14, Math.abs(d)) : label);
        place(art, "translate(" + dx + "px," + dy + "px) scale(" + scale + ")", light);
      });
      const remaining = Math.min(1.05, 4 - position);
      const rise = remaining * height * .66;
      elements.at(-1).plane.style.setProperty("--horizon", "translateY(" + rise + "px) scale(" + (1 + remaining * .22) + ")");
      elements.at(-1).plane.style.setProperty("--daylight", smooth(2.95, 3.95, position));
    }

    if (!flying && previousView) return;
    const view = camera(flying ? position : 0, width, height);
    if (entering) approach(view, offset, t);
    const delta = moving && previousView && position !== previousPosition && elapsed > 0
      ? view.eye.map((v, i) => (v - previousView.eye[i]) * Math.min(1, 20 / elapsed))
      : null;
    draw?.(layout, view, delta);
    previousView = view;
    if (position !== target || delta) requestRender();
  }

  function requestRender() {
    if (!frame) frame = requestAnimationFrame(fly);
  }

  function measure() {
    dashboard?.removeAttribute("data-approach");
    dashboard?.removeAttribute("data-docked");
    if (!voyage.offsetHeight) return;
    const { width, height } = canvas.getBoundingClientRect();
    if (touch.matches) voyage.style.setProperty("--view", height + "px");
    const dpr = Math.min(devicePixelRatio, touch.matches ? 1.35 : 1.75, Math.sqrt(3200000 / (width * height)));
    if (canvas.width !== Math.round(width * dpr)) canvas.width = Math.round(width * dpr);
    if (canvas.height !== Math.round(height * dpr)) canvas.height = Math.round(height * dpr);
    const flying = !reduced.matches && elements.every(({ plane }) => plane.offsetHeight <= height + 2);
    voyage.classList.toggle("reading", !flying);
    voyage.classList.toggle("flying", flying);
    const stops = sections.map(section => section.offsetTop);
    const launch = flying && stage ? { start: 0 } : null;
    if (launch && voyage.offsetTop > height) {
      const core = stage.querySelector(".field-origin").getBoundingClientRect();
      launch.start = Math.max(0, Math.min(voyage.offsetTop - height, core.y + core.height/2 + scrollY - height*.5));
    }
    if (launch) dashboard.style.setProperty("--hold", -launch.start + "px");
    layout = { width, height, dpr, stops, flying, launch };
    previousView = null;
    position = undefined;
    cancelAnimationFrame(frame);
    fly(performance.now());
  }

  rig?.addEventListener("transitionend", event => {
    if (event.target === rig && event.propertyName === "transform") measure();
  });
  dashboard?.addEventListener("focusin", event => {
    if (!dashboard.hasAttribute("data-approach") || !event.target.matches(":focus-visible")) return;
    const index = event.target.closest(".field-map");
    if (index && !dashboard.hasAttribute("data-index-away")) return;
    const top = index ? voyage.offsetTop - layout.height : 0;
    position = undefined;
    window.scrollTo({ top, behavior: "instant" });
  });

  voyage.addEventListener("focusin", event => {
    const section = event.target.closest(".voyage > section") ||
      (dashboard?.hasAttribute("data-docked") && sections[0]);
    if (!section || !layout?.flying) return;
    requestAnimationFrame(() => {
      if (!event.target.matches(":focus-visible")) return;
      const top = voyage.offsetTop + section.offsetTop;
      if (Math.abs(scrollY - top) < 2) return;
      position = undefined;
      window.scrollTo({ top, behavior: "instant" });
      requestRender();
    });
  });
  window.addEventListener("scroll", requestRender, { passive: true });
  function resize() {
    if (touch.matches && layout?.width === innerWidth && Math.abs(innerHeight - layout.height) < layout.height * .24) return;
    voyage.style.removeProperty("--view");
    measure();
  }
  window.addEventListener("resize", resize);
  touch.addEventListener("change", resize);
  window.addEventListener("pageshow", event => {
    if (event.persisted) measure();
    if (document.body.classList.contains("intro-page")) document.documentElement.classList.add("ready");
  });
  reduced.addEventListener("change", measure);
  if ("ResizeObserver" in window) {
    const observer = new ResizeObserver(measure);
    elements.forEach(({ plane }) => observer.observe(plane));
    if (dashboard) observer.observe(dashboard);
  }
  document.fonts.ready.then(measure);
  measure();
})();
