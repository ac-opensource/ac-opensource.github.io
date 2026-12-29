(function mountLogsMotion() {
  "use strict";

  // Logs choreography. On a direct visit the galaxy forms: the disk spins up
  // from its core, the nucleus ignites, and entries light up along the arms.
  const root = document.documentElement;
  const hero = document.querySelector(".galaxy-hero");
  const field = document.getElementById("galaxy-field");
  const archive = document.querySelector(".galaxy-index");
  if (!hero || !field || !archive || !("IntersectionObserver" in window)) return;

  const staticMedia = matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active), print");
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
  const allowed = () => !staticMedia.matches;
  const paused = () => document.getElementById("galaxy-motion")?.getAttribute("aria-pressed") === "true";
  if (typeof Element.prototype.animate !== "function") return;
  if (!allowed()) {
    staticMedia.addEventListener?.("change", mountLogsMotion, { once: true });
    return;
  }

  const ease = "cubic-bezier(.16,1,.3,1)";
  const running = new Set();

  const play = (element, keyframes, options) => {
    if (!element || !allowed()) return null;
    try {
      const animation = element.animate(keyframes, options);
      running.add(animation);
      animation.finished.catch(() => {}).finally(() => running.delete(animation));
      return animation;
    } catch {
      return null;
    }
  };

  // ---------- Galaxy formation ----------
  // The renderer simulates the formation itself (spiral-galaxy-archive.js:
  // a turbulent cloud collapses, spins up, flattens and lights inside-out).
  // This script only decides when it should play and when each article,
  // a star on its arm, switches on once the gas at its radius has settled.
  const formationWanted = () => allowed() && !root.dataset.universeMotion
    && scrollY < 40
    && !location.hash
    && location.search.length <= 1
    && !document.hidden;

  const form = () => {
    field.querySelectorAll(".galaxy-node").forEach((node) => {
      const radius = Number(node.dataset.progress) || 0;
      node.style.setProperty("--node-form-at", (0.35 + radius * 0.5).toFixed(3));
    });
    hero.dispatchEvent(new CustomEvent("galaxy:form"));
  };

  // Formation plays where it can be seen: immediately when the galaxy is on
  // screen, or just before it scrolls in on stacked (mobile) layouts.
  const formWhenVisible = () => {
    if (field.getBoundingClientRect().top < innerHeight) {
      form();
      return;
    }
    hero.dataset.galaxyFormation = "waiting";
    const approach = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      approach.disconnect();
      // A filter or saved view chosen meanwhile owns the galaxy; never replay over it.
      if (allowed() && location.search.length <= 1 && hero.dataset.merger !== "remnant") form();
      else hero.dataset.galaxyFormation = "skipped";
    }, { rootMargin: "0px 0px 20% 0px" });
    approach.observe(field);
  };

  if (field.dataset.ready === "true" || !formationWanted()) {
    hero.dataset.galaxyFormation = "skipped";
  } else {
    // The archive builds its nodes asynchronously. Start in the same task it
    // marks the field ready, before the first galaxy frame is painted.
    const readiness = new MutationObserver(() => {
      if (field.dataset.ready !== "true") return;
      readiness.disconnect();
      window.clearTimeout(fallback);
      if (formationWanted()) formWhenVisible();
      else hero.dataset.galaxyFormation = "skipped";
    });
    const fallback = window.setTimeout(() => {
      readiness.disconnect();
      hero.dataset.galaxyFormation = "skipped";
    }, 4000);
    readiness.observe(field, { attributes: true, attributeFilter: ["data-ready"] });
  }

  const onScreen = (element) => {
    const bounds = element.getBoundingClientRect();
    return bounds.bottom > 0 && bounds.top < innerHeight;
  };

  const progress = document.createElement("span");
  progress.className = "lm-progress";
  progress.setAttribute("aria-hidden", "true");
  document.getElementById("site-topbar")?.append(progress);
  root.dataset.logsMotion = "on";

  const stream = archive.querySelector(".lm-stream");
  const resetTilts = [];
  const cue = hero.querySelector(".galaxy-hero__index-link i");
  const motion = document.getElementById("galaxy-motion");
  const core = field.querySelector(".galaxy-core");
  if (stream && cue && motion && core) {
    const paths = [...stream.querySelectorAll("path")];
    const stars = stream.querySelector("g");
    const cursor = stream.querySelector("i");
    const heading = archive.querySelector(".galaxy-index__header");
    const wake = paths[0].cloneNode(false);
    wake.classList.add("lm-wake");
    stars.before(wake);
    let launch = 0, bend = 0, end = 0, lengths = [], lastPhase;
    let stops = [], frame, dirty = true;
    let width = innerWidth, readingHeight = innerHeight;
    const clamp = value => Math.min(1, Math.max(0, value));

    function measure() {
      dirty = false;
      const origin = stream.getBoundingClientRect();
      const marker = cue.getBoundingClientRect();
      const nucleus = core.getBoundingClientRect();
      const cx = nucleus.left + nucleus.width / 2 - origin.left;
      const cy = nucleus.top + nucleus.height / 2 - origin.top;
      const x = marker.left - origin.left + 14;
      const y = marker.top - origin.top;
      launch = cy - readingHeight * .08;
      bend = heading.getBoundingClientRect().top - origin.top;
      const nodes = new Map([...field.querySelectorAll(".galaxy-node")].map(node => [node.dataset.slug, node]));
      stops = [...archive.querySelectorAll(".galaxy-entry:not([hidden])")].map(entry => {
        const bounds = entry.getBoundingClientRect();
        return { entry, node: nodes.get(entry.dataset.slug), top: bounds.top - origin.top, bottom: bounds.bottom - origin.top };
      });
      end = stops.at(-1)?.bottom ?? bend;
      stream.style.height = `${end}px`;
      stream.style.setProperty("--bend", `${bend}px`);
      if (!stops.length) return;

      // Unwind the four arms into the reading order of the visible archive.
      const span = x - cx;
      const shoulder = cy + (y - cy) * .42;
      lengths = paths.map((path, index) => {
        const shelf = bend * [.47, .21, .62, .34][index];
        const spread = [.82, .6, .98, .72][index];
        path.setAttribute("d", `M${cx} ${cy}
          C${cx + span * .44} ${cy} ${cx + span * spread} ${cy} ${cx + span * spread} ${shoulder}
          S${x - 32} ${y - 14} ${x} ${y}
          C${x + 32} ${y + 14} ${x + 55} ${shelf} ${x - 28} ${shelf}
          S0 ${bend * .16} 0 ${bend}`);
        return path.getTotalLength();
      });
      wake.setAttribute("d", paths[0].getAttribute("d"));
      lastPhase = null;
      stars.replaceChildren(...stops.map(stop => {
        const { entry, node } = stop;
        stop.arm = Number(node?.dataset.arm) || 0;
        const minutes = Number(node?.dataset.readingMinutes) || 4;
        const star = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        stop.star = star;
        star.setAttribute("r", Math.min(2.3, .7 + minutes * .14));
        star.style.setProperty("--tone", entry.style.getPropertyValue("--entry-color") || "var(--blue)");
        entry.style.setProperty("--star-size", `${Math.min(9, 4 + minutes * .5)}px`);
        return star;
      }));
    }

    function trace() {
      frame = 0;
      if (stream.hidden) return;
      if (dirty) measure();
      if (!stops.length) return;
      const top = stream.getBoundingClientRect().top;
      const range = Math.max(1, root.scrollHeight - innerHeight);
      progress.style.transform = `scaleX(${clamp(scrollY / range)})`;
      if (top + launch > readingHeight || top + end < 0) return;
      const readingLine = readingHeight * .42 - top;
      const remaining = Math.max(0, range - scrollY);
      const finish = clamp(1 - remaining / innerHeight);
      const last = stops.at(-1);
      const lastCenter = (last.top + last.bottom) / 2;
      const position = Math.min(end, readingLine + Math.max(0, lastCenter - readingLine - remaining) * finish * finish);
      const t = clamp((position - launch) / (bend - launch));
      const phase = t * t * (3 - 2 * t);
      const distance = lengths[0] * phase;
      const point = position >= bend
        ? { x: 0, y: position }
        : paths[0].getPointAtLength(distance);
      if (phase !== lastPhase) stream.style.setProperty("--launch", clamp(phase * 9));
      const tail = clamp((position - bend) / 128);
      const trail = 128 * (1 - tail);
      wake.style.strokeDasharray = `${trail} ${lengths[0] + 128}`;
      wake.style.strokeDashoffset = trail - distance;
      wake.style.opacity = 1 - tail;
      cursor.style.transform = `translate3d(${point.x}px, ${point.y}px, 0)`;
      cursor.style.setProperty("--tail", tail);
      stops.forEach(({ entry, top, bottom, star, arm }, index) => {
        if (phase !== lastPhase) {
          const fraction = phase * (.46 + .52 * (index + .5) / stops.length);
          const spot = paths[arm].getPointAtLength(lengths[arm] * fraction);
          star.setAttribute("cx", spot.x);
          star.setAttribute("cy", spot.y);
        }
        const active = top <= position && bottom > position;
        entry.classList.toggle("lm-current", active);
        if (active) entry.style.setProperty("--lm-reading", ((position - top) / (bottom - top)).toFixed(4));
      });
      lastPhase = phase;
    }

    function schedule() {
      if (!stream.hidden && !frame && !document.hidden) frame = requestAnimationFrame(trace);
    }
    function refresh() {
      dirty = true;
      stream.hidden = !allowed() || paused() || !archive.querySelector(".galaxy-entry:not([hidden])");
      progress.hidden = stream.hidden;
      if (stream.hidden) resetTilts.forEach(reset => reset());
      archive.querySelectorAll(".lm-current").forEach(entry => entry.classList.remove("lm-current"));
      schedule();
    }
    if ("ResizeObserver" in window) new ResizeObserver(refresh).observe(archive);
    new MutationObserver(refresh).observe(motion, { attributes: true, attributeFilter: ["aria-pressed"] });
    new MutationObserver(refresh).observe(document.getElementById("galaxy-count"), { childList: true });
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", () => {
      if (!finePointer.matches && width === innerWidth) return;
      width = innerWidth;
      readingHeight = innerHeight;
      refresh();
    });
    window.addEventListener("pageshow", refresh);
    staticMedia.addEventListener("change", refresh);
    refresh();
  }

  // ---------- Live counts tick when a filter changes them ----------
  const counters = [document.getElementById("galaxy-count"), ...archive.querySelectorAll("[data-galaxy-group-count]")].filter(Boolean);
  const countObserver = new MutationObserver((mutations) => {
    new Set(mutations.map((mutation) => mutation.target.nodeType === Node.TEXT_NODE ? mutation.target.parentElement : mutation.target))
      .forEach((counter) => {
        if (!counter || paused() || !onScreen(counter)) return;
        play(counter, [
          { opacity: 0, translate: "0 -0.45em" },
          { opacity: 1, translate: "0 0" }
        ], { duration: 420, easing: ease });
      });
  });
  counters.forEach((counter) => countObserver.observe(counter, { childList: true, characterData: true, subtree: true }));

  // ---------- Start here: cards lean toward the pointer ----------
  archive.querySelectorAll(".galaxy-feature").forEach((card) => {
    const glint = document.createElement("span");
    glint.className = "lm-glint";
    glint.setAttribute("aria-hidden", "true");
    card.querySelector(".galaxy-feature__media")?.append(glint);
    const state = { x: 0, y: 0, tx: 0, ty: 0, frame: 0 };
    resetTilts.push(() => {
      cancelAnimationFrame(state.frame);
      state.frame = state.x = state.y = state.tx = state.ty = 0;
      card.classList.remove("lm-hover");
      card.style.removeProperty("--lm-tx");
      card.style.removeProperty("--lm-ty");
    });
    const step = () => {
      state.frame = 0;
      if (paused() || !allowed()) return;
      state.x += (state.tx - state.x) * 0.14;
      state.y += (state.ty - state.y) * 0.14;
      card.style.setProperty("--lm-tx", state.x.toFixed(4));
      card.style.setProperty("--lm-ty", state.y.toFixed(4));
      if (Math.abs(state.tx - state.x) > 0.001 || Math.abs(state.ty - state.y) > 0.001) state.frame = requestAnimationFrame(step);
    };
    const kick = () => {
      if (!state.frame) state.frame = requestAnimationFrame(step);
    };
    card.addEventListener("pointermove", (event) => {
      if (!finePointer.matches || root.dataset.logsMotion !== "on" || paused()) return;
      const bounds = card.getBoundingClientRect();
      const px = event.clientX - bounds.left;
      const py = event.clientY - bounds.top;
      card.style.setProperty("--lm-px", `${px.toFixed(1)}px`);
      card.style.setProperty("--lm-py", `${py.toFixed(1)}px`);
      card.classList.add("lm-hover");
      state.tx = (px / bounds.width) * 2 - 1;
      state.ty = (py / bounds.height) * 2 - 1;
      kick();
    }, { passive: true });
    card.addEventListener("pointerleave", () => {
      card.classList.remove("lm-hover");
      state.tx = 0;
      state.ty = 0;
      kick();
    });
  });

  // If motion becomes unwelcome mid-visit, settle everything immediately.
  const stand = () => {
    if (allowed()) {
      root.dataset.logsMotion = "on";
      return;
    }
    running.forEach((animation) => animation.finish?.());
    delete root.dataset.logsMotion;
  };
  staticMedia.addEventListener?.("change", stand);
})();
