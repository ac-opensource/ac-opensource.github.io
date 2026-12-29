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

  function interpolate(points, time) {
    const i = Math.min(points.length - 2, Math.floor(time));
    const t = time - i;
    return points[i].map((b, axis) => {
      const a = (points[i - 1] || points[i])[axis];
      const c = points[i + 1][axis];
      const d = (points[i + 2] || points[i + 1])[axis];
      return b + .5 * t * (c - a + t * (2*a - 5*b + 4*c - d + t * (3*(b - c) + d - a)));
    });
  }

  function camera(position, width, height) {
    const [x, y, z, yaw, pitch, bank] = interpolate(path, Math.max(0, position * 2 + 1));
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

  function galaxyCenter({ eye, basis: m, focal, center }, width) {
    const project = i => -(eye[0]*m[i] + eye[1]*m[i+3] + eye[2]*m[i+6]);
    const scale = focal / project(2);
    return [width/2 + project(0)*scale, center + project(1)*scale];
  }

  function approach(view, offset, t) {
    const { width, height, launch } = layout;
    const [cx, cy] = galaxyCenter(view, width);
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

  const trail = voyage.querySelector(".flight-trail");
  const tail = trail.querySelector("#tail");
  const streak = trail.querySelector("#streak");
  const star = trail.querySelector("g");
  const eyepiece = voyage.querySelector(".eyepiece");
  const photo = eyepiece.querySelector("img");
  const photoSection = eyepiece.closest("section");
  const projects = voyage.querySelector(".projects");
  const posts = voyage.querySelector(".posts");

  function starRoute(width, height) {
    const px = projects.offsetLeft + projects.offsetWidth / 2;
    const py = projects.offsetTop + projects.offsetHeight / 2;
    const notes = [...posts.querySelectorAll("a")].map(link =>
      [posts.offsetLeft + link.offsetLeft, posts.offsetTop + link.offsetTop]
    );
    const moon = eyepiece.parentElement;
    const r = eyepiece.offsetWidth / 2;
    const mx = moon.offsetLeft + r, my = moon.offsetTop + r;
    return [
      galaxyCenter(camera(-.25, width, height), width),
      [width * .38, height * .41],
      [width * .32, height * .29],
      [width * .54, height * .2],
      [px + projects.offsetWidth * .32, py - projects.offsetHeight * .2],
      [px, py],
      [px - projects.offsetWidth * .14, py + projects.offsetHeight * .31],
      [width * .34, height * .52],
      ...notes,
      [mx - r * .78, my + r * .44],
      [mx - r * .68, my - r * .39],
      [mx + r * .55, my - r * .73],
      [mx + r * .88, my + r * .18],
      [width * .44, height * .46],
      [width * .52, height * .64],
      [width * .62, height * .68]
    ];
  }

  function trace(position) {
    const light = smooth(-.23, -.08, position) * (1 - smooth(3.66, 3.94, position));
    trail.style.opacity = light;
    if (!light) return;
    const t = position * 4 + 1;
    const [x, y] = interpolate(layout.route, t);
    const [fromX, fromY] = interpolate(layout.route, Math.max(0, t - 1));
    tail.setAttribute("x1", fromX);
    tail.setAttribute("y1", fromY);
    tail.setAttribute("x2", x);
    tail.setAttribute("y2", y);
    let d = "M" + fromX + " " + fromY;
    for (let i = 23; i >= 0; i--) {
      const [a, b] = interpolate(layout.route, Math.max(0, t - i / 24));
      d += "L" + a.toFixed(1) + " " + b.toFixed(1);
    }
    streak.setAttribute("d", d);
    star.setAttribute("transform", "translate(" + x + " " + y + ") scale(" + Math.min(1, layout.width/560) + ")");
  }

  let aimX = 0, aimY = 0;
  function aim(x, y) {
    const limit = Math.max(1, Math.hypot(x, y));
    aimX = x / limit;
    aimY = y / limit;
    eyepiece.style.setProperty("--aim-x", -aimX * 56 + "%");
    eyepiece.style.setProperty("--aim-y", -aimY * 56 + "%");
  }
  function point(event) {
    const box = eyepiece.getBoundingClientRect();
    aim(((event.clientX - box.left) / box.width - .5) * 2.5,
        ((event.clientY - box.top) / box.height - .5) * 2.5);
  }
  const magnified = () => eyepiece.getAttribute("aria-pressed") === "true";
  function zoomOut() {
    eyepiece.setAttribute("aria-pressed", "false");
  }
  eyepiece.disabled = false;
  eyepiece.addEventListener("click", event => {
    if (magnified()) return zoomOut();
    if (photo.dataset.detail) {
      const detail = new Image();
      detail.onload = () => { photo.src = detail.src; };
      detail.src = photo.dataset.detail;
      delete photo.dataset.detail;
    }
    if (event.detail && !event.target.closest(".magnification")) point(event);
    else aim(0, 0);
    eyepiece.focus({ preventScroll: true });
    eyepiece.setAttribute("aria-pressed", "true");
  });
  eyepiece.addEventListener("pointermove", event => {
    if (event.pointerType === "mouse" && magnified()) point(event);
  });
  eyepiece.addEventListener("keydown", event => {
    if (!magnified()) return;
    if (event.key === "Escape") return zoomOut();
    const step = { ArrowLeft: [-.15, 0], ArrowRight: [.15, 0], ArrowUp: [0, -.15], ArrowDown: [0, .15] }[event.key];
    if (!step || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    aim(aimX + step[0], aimY + step[1]);
  });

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

  function place(element, transform, light, readable = light >= .25) {
    if (!light && element.style.getPropertyValue("--light") === "0") return;
    element.style.setProperty("--pose", light ? transform : "none");
    element.style.setProperty("--light", light);
    element.toggleAttribute("data-distant", !readable);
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
      if (sections[active] !== photoSection && magnified()) zoomOut();
      const focused = document.activeElement?.closest(".voyage > section");
      if (flying && focused && focused !== sections[active]) links[active].focus({ preventScroll: true });
      links.forEach((link, i) => {
        if (i === active) link.setAttribute("aria-current", "step");
        else link.removeAttribute("aria-current");
      });
      layout.active = active;
    }
    voyage.style.setProperty("--progress", Math.max(0, position) / (sections.length - 1));

    const t = entering ? clamp(1 + position / .46) : 1;
    if (flying) {
      trace(position);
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
        const moonDistance = distance * smooth(.06, .28, Math.abs(distance));
        const scale = Math.exp(moon ? moonDistance * 2.05 : .18 * distance - 6 * far * far + 4 * near * near);
        const dx = (scale - 1) * width * (i === 2 ? -.19 : .16);
        const dy = (1 - scale) * height * (moon ? .28 : .095);
        const label = moon ? 1 - smooth(.1, .26, Math.abs(d)) : smooth(-.44, -.19, d) * (1 - smooth(.19, .38, d));
        art.style.setProperty("--label", label);
        if (art === projects) {
          art.style.setProperty("--spread", (near + far) * 2.6);
        }
        if (art === posts) {
          art.style.setProperty("--draw", 1 - smooth(-.58, -.08, d));
        }
        place(art, "translate(" + dx + "px," + dy + "px) scale(" + scale + ")", light, label >= .65);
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
    const route = flying ? starRoute(width, height) : null;
    layout = { width, height, dpr, stops, flying, launch, route };
    previousView = null;
    position = undefined;
    cancelAnimationFrame(frame);
    fly(performance.now());
  }

  function invalidateOrbit() {
    if (layout?.launch) layout.launch.snapshot = null;
  }
  window.addEventListener("orbital:fling", invalidateOrbit);
  window.addEventListener("orbital:reset", invalidateOrbit);
  rig?.addEventListener("transitionend", event => {
    if (event.target === rig && event.propertyName === "transform") measure();
  });
  dashboard?.addEventListener("focusin", event => {
    if (!event.target.matches(":focus-visible")) return;
    if (event.target.matches("[data-orbit-object]")) {
      requestAnimationFrame(() => {
        if (!event.target.matches(":focus-visible")) return;
        const label = event.target.querySelector(".node-label").getBoundingClientRect();
        const delta = Math.min(0, label.top - 8) || Math.max(0, label.bottom + 8 - innerHeight);
        const top = Math.min(Math.floor(layout?.launch?.start ?? Infinity), scrollY + delta);
        if (top === scrollY) return;
        position = undefined;
        window.scrollTo({ top, behavior: "instant" });
        requestRender();
      });
      return;
    }
    if (!dashboard.hasAttribute("data-approach")) return;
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

  function followChapter(event) {
    if (!layout?.flying || !event.target.closest('a[href^="#"]')) return;
    document.documentElement.classList.add("ready");
    requestAnimationFrame(() => document.documentElement.classList.remove("ready"));
  }
  if (dashboard) {
    dashboard.querySelector(".flight-entry").addEventListener("click", followChapter);
    voyage.addEventListener("click", followChapter);
  }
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
