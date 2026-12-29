(function mountWorkMotion() {
  "use strict";

  const root = document.documentElement;
  const page = document.querySelector(".work-page");
  if (!page || !("IntersectionObserver" in window)) return;

  if (location.hash.startsWith("#project-") && document.readyState !== "complete") {
    root.setAttribute("data-work-entry", "");
    window.addEventListener("pageshow", () => {
      requestAnimationFrame(() => root.removeAttribute("data-work-entry"));
    }, { once: true });
  }

  const staticMedia = matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active), print");
  const connection = navigator.connection;
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
  const touch = matchMedia("(pointer: coarse)").matches;
  const allowed = () => !staticMedia.matches && !connection?.saveData;
  if (!allowed()) {
    const blocker = staticMedia.matches ? staticMedia : connection;
    blocker.addEventListener?.("change", mountWorkMotion, { once: true });
    return;
  }

  const nova = page.querySelector(".work-nova");
  const signals = page.querySelector(".work-signals");
  const wallet = page.querySelector(".work-bitcoin-stage");
  const projects = page.querySelector(".work-case-grid");
  if (!nova || !wallet || !signals || !projects) return;
  const stages = page.querySelectorAll([
    ".work-section__head", ".work-briefing__beats", ".work-bitcoin-stage", ".work-stream-stage", ".work-ocbc-stage",
    ".work-openpay-stage", ".work-device-stage", ".work-archive-card__media", ".work-showcase",
    ".work-public-card__image", ".work-agent-art", ".work-memory-art", ".work-cta"
  ].join(","));
  const active = new Map();
  const arcRadius = 462;
  const paused = () => nova.hasAttribute("data-paused");
  const resetTilts = [];
  const clamp = (n) => Math.max(0, Math.min(1, n));
  const smooth = (n) => {
    const t = clamp(n);
    return t * t * (3 - 2 * t);
  };

  const makeFront = () => {
    const ns = "http://www.w3.org/2000/svg";
    const shell = document.createElementNS(ns, "svg");
    shell.setAttribute("viewBox", "-500 0 1000 500");
    shell.setAttribute("aria-hidden", "true");
    shell.classList.add("wm-shell");
    for (let layer = 0; layer < 3; layer += 1) {
      const line = document.createElementNS(ns, "path");
      const radius = arcRadius - 54 * layer;
      let strokes = `M${-radius} 0 a${radius} ${radius} 0 0 0 ${radius * 2} 0`;
      for (let i = 1; i < 138; i += 1) {
        const theta = Math.PI * (i + .21 * layer + .2 * Math.sin(i)) / 138;
        const r = radius - 48 + Math.sin(i * 17 + layer) * 68;
        const length = i % 9 ? 1.2 : 12 + 8 * Math.cos(i);
        const x = Math.cos(theta);
        const y = Math.sin(theta);
        strokes += ` M${(x * r).toFixed(1)} ${(y * r).toFixed(1)} l${(x * length).toFixed(1)} ${(y * length).toFixed(1)}`;
      }
      line.setAttribute("d", strokes);
      line.setAttribute("vector-effect", "non-scaling-stroke");
      shell.append(line);
    }
    nova.prepend(shell);
  };

  let flightFrame = 0;
  let previousTime = 0;
  let viewportWidth = innerWidth;
  let viewportHeight = innerHeight;
  let depth;
  const follow = (current, target, ease) => {
    if (touch || current === undefined || Math.abs(target - current) < .0006 || Math.abs(target - current) > .72) return target;
    if (!flightFrame) flightFrame = requestAnimationFrame(drawFlight);
    return current + (target - current) * ease;
  };
  const set = (element, key, n, unit = "") => {
    element.style.setProperty(key, n.toFixed(unit ? 2 : 4) + unit);
  };

  const scenes = [...projects.querySelectorAll(".work-case > :is(figure, .work-device-stage, .work-openpay-stage)")];
  const track = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  track.classList.add("wm-course");
  track.setAttribute("aria-hidden", "true");
  const light = document.createElement("span");
  light.className = "wm-light";
  light.setAttribute("aria-hidden", "true");
  projects.prepend(track, light);
  let arcs = [];
  let lightY;

  const layoutCourse = () => {
    if (!allowed()) return;
    const narrow = matchMedia("(max-width: 860px)").matches;
    const edge = projects.clientWidth - 10;
    arcs = scenes.map((stage, i) => {
      const top = stage.parentElement.offsetTop + stage.offsetTop;
      const bottom = top + stage.offsetHeight;
      const x = narrow ? edge : stage.offsetLeft + stage.offsetWidth / 2;
      const reach = narrow ? 10 - x : stage.offsetWidth * (i % 2 ? -.435 : .435);
      return { top, bottom, x, reach };
    });
    let path = `M${arcs[0].x} 0`;
    for (const { top, bottom, x, reach } of arcs) {
      const middle = (top + bottom) / 2;
      const side = x + reach;
      const step = (bottom - top) / 6;
      path += ` V${top} C${x} ${top + step} ${side} ${middle - step} ${side} ${middle}` +
        ` S${x} ${bottom - step} ${x} ${bottom}`;
    }
    track.innerHTML = `<path d="${path} V${projects.offsetHeight}"/>`;
    lightY = undefined;
    scheduleFlight();
  };

  function traceCourse(bounds, ease) {
    lightY = follow(lightY, clamp((viewportHeight * .54 - bounds.top) / bounds.height), ease);
    const y = lightY * bounds.height;
    const arc = arcs.find(a => y <= a.bottom) || arcs.at(-1);
    const t = clamp((y - arc.top) / Math.max(1, arc.bottom - arc.top));
    const x = arc.x + arc.reach * smooth(1 - Math.abs(t * 2 - 1));
    light.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
  }

  scenes.forEach((stage, index) => {
    const stars = track.cloneNode(false);
    stars.setAttribute("class", "wm-stars");
    stars.setAttribute("viewBox", "-400 -400 800 800");
    let dust = "";
    let sparks = "";
    for (let i = 0; i < 300; i++) {
      const angle = i * 2.4 + index;
      const radius = 70 + ((i * 137 + index * 57) % 330);
      const x = Math.cos(angle) * radius, y = Math.sin(angle) * radius;
      const point = `M${x.toFixed(1)} ${y.toFixed(1)}`;
      if (i % 11) dust += point + "h.1";
      else sparks += point + `l${(x * .014).toFixed(1)} ${(y * .014).toFixed(1)}`;
    }
    stars.innerHTML = `<path d="${dust}"/><path d="${sparks}"/>`;
    stage.prepend(stars);
  });

  const traceFront = (ease, core, edge, target) => {
    const center = core.top + core.height * .496;
    const travel = Math.min(innerHeight * .5, center + scrollY) - center;
    const approach = clamp(travel / Math.max(1, edge - center + innerHeight * .46));
    depth = follow(depth, approach, ease);
    const lift = Math.min(core.height * .48, 225) * smooth(depth * 1.45);
    const zoom = 1 / (1 - .48 * depth);
    const distance = target.top + target.height / 2 - center - lift;
    const offset = target.left + target.width / 2 - (core.left + core.width * .501);
    const shift = offset * smooth(depth);
    const radius = .12 + .88 * depth;
    const tip = center + lift + distance * radius;
    const energy = smooth(depth * 3) * (1 - smooth((depth - .78) / .22));
    set(nova, "--nova-reach", Math.max(1, distance * 1000 / arcRadius), "px");
    set(nova, "--nova-radius", radius);
    set(nova, "--nova-shell", .27 * energy);
    set(nova, "--nova-shift", shift, "px");
    set(nova, "--nova-margin", 50 - 38 / zoom, "%");
    set(nova, "--nova-lift", lift, "px");
    set(nova, "--nova-scale", zoom);
    set(nova, "--nova-ink", 1 - smooth((depth - .35) / .65));
    set(nova, "--nova-edge", (edge - center - lift) / zoom, "px");
    set(wallet, "--nova-x", target.width / 2 + shift - offset, "px");
    set(wallet, "--nova-arrival", tip - target.top, "px");
    set(wallet, "--nova-impact", energy);
  };

  const drawFlight = (now) => {
    flightFrame = 0;
    if (root.dataset.workMotion !== "on" || !allowed() || paused()) return;
    const elapsed = previousTime ? now - previousTime : 16;
    previousTime = now;
    const ease = 1 - Math.exp(-elapsed / 55);
    if (!touch || viewportWidth !== innerWidth) {
      viewportWidth = innerWidth;
      viewportHeight = innerHeight;
    }
    const views = new Map();
    active.forEach((_, stage) => views.set(stage, stage.getBoundingClientRect()));
    const fraction = clamp(scrollY / Math.max(1, root.scrollHeight - viewportHeight));
    if (!touch && (active.has(nova) || active.has(wallet) || active.has(signals))) {
      const bounds = (stage) => views.get(stage) || stage.getBoundingClientRect();
      traceFront(ease, bounds(nova), bounds(signals).top, bounds(wallet));
    }
    progress.style.transform = `scaleX(${fraction})`;
    if (views.has(projects) && arcs.length) traceCourse(views.get(projects), ease);
    for (const [stage, bounds] of views) {
      if (stage === nova || stage === projects || stage === signals || !bounds.height) continue;
      const mid = bounds.top + bounds.height * .5;
      const position = (mid - viewportHeight * .52) / (viewportHeight * .48 + bounds.height * .25);
      const distance = follow(active.get(stage), Math.max(-1, Math.min(position, 1)), ease);
      if (active.get(stage) === distance) continue;
      active.set(stage, distance);
      set(stage, "--wm-fold", smooth((distance - .04) / .87) * (touch ? .35 : 1));
      set(stage, "--wm-pass", distance);
      set(stage, "--wm-sweep", smooth((.86 - distance) / 1.32));
    }
    if (!flightFrame) previousTime = 0;
  };

  const scheduleFlight = () => {
    if (root.dataset.workMotion === "on" && !paused() && !flightFrame) flightFrame = requestAnimationFrame(drawFlight);
  };

  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) active.set(target, undefined);
      else active.delete(target);
    }
    scheduleFlight();
  }, { rootMargin: "200px" });

  const sync = () => {
    if (!allowed()) {
      delete root.dataset.workMotion;
      observer.disconnect();
      active.clear();
      depth = undefined;
      previousTime = 0;
      resetTilts.forEach(reset => reset());
      window.removeEventListener("scroll", scheduleFlight);
      window.removeEventListener("resize", scheduleFlight);
      window.removeEventListener("pageshow", scheduleFlight);
      cancelAnimationFrame(flightFrame);
      flightFrame = 0;
      return;
    }
    root.dataset.workMotion = "on";
    layoutCourse();
    stages.forEach((stage) => observer.observe(stage));
    observer.observe(projects);
    if (!touch) {
      observer.observe(nova);
      observer.observe(signals);
    }
    window.addEventListener("scroll", scheduleFlight, { passive: true });
    window.addEventListener("resize", scheduleFlight, { passive: true });
    window.addEventListener("pageshow", scheduleFlight);
    scheduleFlight();
  };

  const progress = document.createElement("span");
  progress.className = "wm-progress";
  progress.setAttribute("aria-hidden", "true");
  document.getElementById("site-topbar")?.append(progress);
  if (!touch) makeFront();
  if ("ResizeObserver" in window) {
    const layout = new ResizeObserver(layoutCourse);
    scenes.forEach(stage => layout.observe(stage.parentElement));
  } else window.addEventListener("resize", layoutCourse);
  sync();
  new MutationObserver(() => {
    previousTime = 0;
    if (!paused()) return scheduleFlight();
    resetTilts.forEach(reset => reset());
    stages.forEach((stage) => {
      if (active.has(stage)) active.set(stage, undefined);
      set(stage, "--wm-fold", 0);
      set(stage, "--wm-pass", 0);
      set(stage, "--wm-sweep", .5);
    });
  }).observe(nova, { attributes: true, attributeFilter: ["data-paused"] });
  staticMedia.addEventListener?.("change", sync);
  connection?.addEventListener?.("change", sync);
  document.fonts?.ready.then(scheduleFlight);

  // Pointer light and gallery tilt, eased toward the pointer each frame.
  const surfaces = touch ? [] : page.querySelectorAll(".work-case, .work-public-card, .work-cta");
  surfaces.forEach((surface) => {
    const glint = document.createElement("span");
    glint.className = "wm-glint";
    glint.setAttribute("aria-hidden", "true");
    surface.append(glint);
    const state = { x: 0, y: 0, tx: 0, ty: 0, frame: 0 };
    resetTilts.push(() => {
      cancelAnimationFrame(state.frame);
      state.frame = state.x = state.y = state.tx = state.ty = 0;
      surface.classList.remove("wm-hover");
      surface.style.removeProperty("--wm-tx");
      surface.style.removeProperty("--wm-ty");
    });
    const step = () => {
      state.frame = 0;
      if (paused() || !allowed()) return;
      state.x += (state.tx - state.x) * 0.14;
      state.y += (state.ty - state.y) * 0.14;
      surface.style.setProperty("--wm-tx", state.x.toFixed(4));
      surface.style.setProperty("--wm-ty", state.y.toFixed(4));
      if (Math.abs(state.tx - state.x) > 0.001 || Math.abs(state.ty - state.y) > 0.001) {
        state.frame = requestAnimationFrame(step);
      }
    };
    const kick = () => {
      if (!state.frame) state.frame = requestAnimationFrame(step);
    };
    surface.addEventListener("pointermove", (event) => {
      if (!finePointer.matches || paused() || root.dataset.workMotion !== "on") return;
      const bounds = surface.getBoundingClientRect();
      const px = event.clientX - bounds.left;
      const py = event.clientY - bounds.top;
      surface.style.setProperty("--wm-px", `${px.toFixed(1)}px`);
      surface.style.setProperty("--wm-py", `${py.toFixed(1)}px`);
      surface.classList.add("wm-hover");
      state.tx = (px / bounds.width) * 2 - 1;
      state.ty = (py / bounds.height) * 2 - 1;
      kick();
    }, { passive: true });
    surface.addEventListener("pointerleave", () => {
      surface.classList.remove("wm-hover");
      state.tx = 0;
      state.ty = 0;
      kick();
    });
  });

  const play = (element, keyframes, options) => {
    if (paused() || root.dataset.workMotion !== "on" || typeof element?.animate !== "function") return null;
    try {
      return element.animate(keyframes, options);
    } catch {
      return null;
    }
  };

  const briefing = page.querySelector("[data-work-briefing]");
  if (briefing) {
    let activeTab = briefing.querySelector("[data-brief-preset].is-active");
    const panelObserver = new MutationObserver((mutations) => {
      const panel = mutations
        .map((mutation) => mutation.target)
        .find((target) => target.matches?.("[data-brief-panel]") && !target.hidden);
      const nextTab = briefing.querySelector("[data-brief-preset].is-active");
      if (!panel || !nextTab || nextTab === activeTab) return;
      const previousTab = activeTab;
      activeTab = nextTab;
      const bounds = panel.getBoundingClientRect();
      if (briefing.dataset.briefMotion === "running" || bounds.bottom <= 0 || bounds.top >= innerHeight) return;
      if (previousTab) {
        const from = previousTab.getBoundingClientRect();
        const to = nextTab.getBoundingClientRect();
        const inset = 24;
        play(nextTab, [
          { transform: `translateX(${(from.left - to.left).toFixed(1)}px) scaleX(${((from.width - inset) / Math.max(1, to.width - inset)).toFixed(4)})` },
          { transform: "none" }
        ], { duration: 560, easing: "cubic-bezier(.16,1,.3,1)", pseudoElement: "::after" });
      }
      scheduleFlight();
    });
    briefing.querySelectorAll("[data-brief-panel]").forEach((panel) => {
      panelObserver.observe(panel, { attributes: true, attributeFilter: ["hidden"] });
    });
  }

  page.querySelector("[data-work-archive-dossier]")?.addEventListener("toggle", scheduleFlight);
})();
