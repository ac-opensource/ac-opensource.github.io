(() => {
  "use strict";

  const touch = matchMedia("(pointer: coarse)");
  let width = innerWidth, viewport = innerHeight;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const clamp = t => Math.min(1, Math.max(0, t));
  const tracks = [];
  const add = (selector, progress, linear = false, paint) => {
    document.querySelectorAll(selector).forEach(element => {
      tracks.push({ element, progress, linear, paint, value: null });
    });
  };

  const diagram = name => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", name);
    svg.setAttribute("aria-hidden", "true");
    return svg;
  };
  const passing = ({ top, height }, viewport) => (viewport - top) / (height + viewport);
  const reaching = ({ top, height }, viewport) => (viewport * .88 - top) / (height + viewport * .19);
  const departing = ({ top, height }) => (96 - top) / (height * .84);
  add(".resume-facts, .signals-lifecycle li", reaching);
  const timeline = document.querySelector(".resume-timeline__track");
  if (timeline) {
    const chart = diagram("resume-timeline__course");
    const readout = document.createElement("div");
    readout.className = "resume-timeline__readout";
    readout.setAttribute("aria-hidden", "true");
    timeline.before(readout, chart);
    const links = [...timeline.querySelectorAll("a")];
    for (const link of links) {
      const role = document.getElementById(link.hash.slice(1));
      const row = document.createElement("div");
      const company = link.querySelector(".resume-timeline__company");
      for (const label of [company, role.querySelector("h3"), role.querySelector(".resume-role__duration")]) {
        const text = document.createElement("span");
        text.textContent = label.textContent;
        row.append(text);
      }
      readout.append(row);
    }
    let stops, active = -1, preview;
    const showRole = value => {
      if (!stops) return;
      const nearest = stops.reduce((best, t, i) => Math.abs(t - value) < Math.abs(stops[best] - value) ? i : best, 0);
      if (active === nearest) return;
      active = nearest;
      links.forEach((link, i) => {
        link.classList.toggle("course-active", i === active);
        readout.children[i].classList.toggle("course-active", i === active);
      });
    };
    const layout = () => {
      const width = chart.clientWidth;
      if (!width) return;
      const line = `M0 76 C${width / 3} 86 ${width * 2 / 3} 4 ${width} 16`;
      stops = [];
      const points = links.map(link => {
        const logo = link.querySelector(".resume-logo");
        const x = link.offsetLeft + link.clientLeft + logo.offsetLeft + logo.offsetWidth / 2;
        const t = x / width;
        stops.push(t);
        const k = 1 - t;
        const y = 76 * k ** 3 + 3 * 86 * k ** 2 * t + 3 * 4 * k * t ** 2 + 16 * t ** 3;
        return `<path d="M${x} ${y}V100" stroke-dasharray="2 3"/>
          <circle cx="${x}" cy="${y}" r="4"/>`;
      });
      chart.innerHTML = `<path class="course-area" d="${line} V100 H0Z"/>
        <path d="${line}" fill="none"/>
        <path class="course-trace" d="${line}" pathLength="1"/>
        ${points.join("")}
        <path class="course-cursor" d="${line}" pathLength="1"/>`;
    };
    const clear = () => { preview = undefined; schedule(); };
    const scrub = event => {
      const bounds = chart.getBoundingClientRect();
      preview = clamp((event.clientX - bounds.left) / bounds.width);
      schedule();
    };
    chart.addEventListener("pointerdown", scrub);
    chart.addEventListener("pointermove", scrub);
    chart.addEventListener("pointerleave", event => {
      if (event.pointerType !== "touch") clear();
    });
    window.addEventListener("scroll", clear, { passive: true });
    chart.addEventListener("pointercancel", clear);
    links.forEach((link, i) => {
      link.addEventListener("pointermove", () => { preview = stops?.[i]; schedule(); });
      link.addEventListener("pointerleave", clear);
    });
    timeline.addEventListener("focusin", clear);
    timeline.addEventListener("focusout", clear);
    add(".resume-timeline", ({ bottom }, viewport) => {
      const focused = links.indexOf(document.activeElement);
      return stops?.[focused] ?? preview ?? ((viewport * 1.12 - bottom) / (viewport * .58));
    }, true, showRole);
    layout();
    if ("ResizeObserver" in window) new ResizeObserver(layout).observe(timeline);
    else window.addEventListener("resize", layout);
  }
  add(".resume-role", ({ top, height }, viewport) => (viewport * .44 - top) / height);
  const rail = document.querySelector(".payload-bay__integration-rail");
  if (rail) {
    const visual = document.querySelector(".payload-bay__visual");
    const wire = diagram("payload-wire");
    wire.innerHTML = '<path/><path/><circle r="4"/><circle r="4"/>';
    visual.append(wire);
    const modules = [...rail.querySelectorAll("[data-module]")];
    const parts = modules.map(node => visual.querySelector(`[data-payload-part="${node.dataset.module}"]:not(.satellite__array--left)`));
    let startX, startY, end;
    const connect = (bounds, form, progress, blend) => {
      const focused = modules.indexOf(document.activeElement?.closest("[data-module]"));
      const index = focused < 0 ? Math.round(clamp(progress) * (modules.length - 1)) : focused;
      const node = modules[index];
      const part = parts[index].getBoundingClientRect();
      const approach = (value, target) => {
        if (touch.matches || value === undefined || Math.abs(value - target) < .5) return target;
        schedule();
        return value + (target - value) * Math.min(1, blend * 1.8);
      };
      const inset = node.matches("fieldset") ? node.firstElementChild.offsetHeight : node.clientTop;
      const line = (parseFloat(getComputedStyle(node, "::after").top) || 0) + inset;
      startX = approach(startX, part.left + part.width * .84 - bounds.left);
      startY = approach(startY, part.top + part.height / 2 - bounds.top);
      end = approach(end, node.getBoundingClientRect().top + line - form.top);
      const endX = form.left - bounds.left;
      const endY = end + form.top - bounds.top;
      const path = `M${startX} ${startY} C${endX} ${startY} ${startX} ${endY} ${endX} ${endY}`;
      wire.classList.toggle("is-loaded", node.classList.contains("is-loaded"));
      wire.children[0].setAttribute("d", path);
      wire.children[1].setAttribute("d", path);
      wire.children[2].setAttribute("cx", startX);
      wire.children[2].setAttribute("cy", startY);
      wire.children[3].setAttribute("cx", endX);
      wire.children[3].setAttribute("cy", endY);
    };
    add(".payload-bay__visual", (bounds, viewport, blend) => {
      if (!bounds.width || !bounds.height) return 0;
      if (innerWidth <= 900) return (viewport * .63 - bounds.top - bounds.height / 2) / Math.min(420, viewport * .46);
      const form = rail.getBoundingClientRect();
      const progress = (100 - form.top) / Math.max(160, form.height - bounds.height);
      connect(bounds, form, progress, blend);
      return progress;
    });
    for (const event of ["focusin", "focusout", "input", "change"]) rail.addEventListener(event, schedule);
    visual.addEventListener("transitionend", schedule);
  }
  add(".evidence-search__field", departing);
  const results = document.querySelector(".evidence-search__results ol");
  if (results) {
    add(".evidence-search__results ol", ({ top, height }, viewport) => {
      const row = document.activeElement?.closest(".evidence-result");
      const position = row ? row.offsetTop + 28 : viewport * .49 - top;
      return position / Math.max(1, height);
    }, true);
    results.addEventListener("focusin", schedule);
    results.addEventListener("focusout", schedule);
  }
  add(".signals-hero", ({ top }) => ((innerWidth <= 720 ? 128 : 65) - top) / (innerWidth <= 720 ? 165 : 295));
  const receiver = document.querySelector(".signals-hero");
  if (receiver) {
    const wave = diagram("signals-wave");
    wave.setAttribute("viewBox", "0 0 1000 100");
    wave.setAttribute("preserveAspectRatio", "none");
    const amplitude = u => {
      const envelope = Math.sin(3 * Math.PI * u) ** 6;
      const carrier = Math.sin(42 * Math.PI * u) * (.7 + .3 * Math.sin(10 * Math.PI * u));
      return 50 + 46 * envelope * carrier;
    };
    const trace = ["M0 50"];
    for (let x = 2; x <= 1000; x += 2) trace.push(`L${x} ${amplitude(x / 1000).toFixed(1)}`);
    wave.innerHTML = `<defs><linearGradient id="signal-trace" x1="1" x2="0">
        <stop stop-color="currentColor"/><stop stop-color="currentColor" stop-opacity=".22"/>
      </linearGradient></defs>
      <path d="${trace.join("")}" stroke="url(#signal-trace)"/>
      <ellipse rx="4.5" ry="5" fill="#289aaf"/>`;
    receiver.append(wave);
    const stops = wave.querySelectorAll("stop");
    const cursor = wave.querySelector("ellipse");
    add(".signals-wave", ({ top }, viewport) => (viewport * 1.08 - top) / (viewport * .65), false, t => {
      stops.forEach(stop => stop.setAttribute("offset", t));
      cursor.setAttribute("cx", 1000 * (1 - t));
      cursor.setAttribute("cy", amplitude(1 - t));
    });
  }
  add(".signals-orbit__field", passing);

  const routes = [...document.querySelectorAll(".lost-signal__routes a")];
  let pointed = null;
  add(".lost-signal__sky", (_, height) => {
    const selected = routes.indexOf(pointed || document.activeElement);
    if (selected >= 0) return (selected + 1) / routes.length;
    return scrollY / Math.max(120, document.documentElement.scrollHeight - height);
  }, true);
  for (const link of routes) {
    link.addEventListener("pointerenter", event => {
      if (event.pointerType === "touch") return;
      pointed = link;
      schedule();
    });
    link.addEventListener("pointerleave", () => { pointed = null; schedule(); });
    link.addEventListener("focus", schedule);
    link.addEventListener("blur", schedule);
  }

  let frame, previous;
  function render(time) {
    frame = 0;
    if (reduced.matches || document.hidden) return;
    const blend = 1 - Math.exp(-Math.min(time - previous, 64) / 90);
    previous = time;
    for (const track of tracks) {
      const bounds = track.element.getBoundingClientRect();
      const t = clamp(track.progress(bounds, viewport, blend));
      track.target = track.linear ? t : t * t * (3 - 2 * t);
    }
    for (const track of tracks) {
      if (track.value === track.target) continue;
      const distance = track.target - track.value;
      if (touch.matches || track.value === null || Math.abs(distance) < .001) track.value = track.target;
      else {
        track.value += distance * blend;
        schedule();
      }
      track.element.style.setProperty("--passage", track.value.toFixed(4));
      track.paint?.(track.value);
    }
  }
  function schedule() {
    if (!frame && !reduced.matches && !document.hidden) frame = requestAnimationFrame(render);
  }
  function reset() {
    previous = performance.now();
    for (const track of tracks) {
      track.value = null;
      track.element.style.removeProperty("--passage");
    }
    schedule();
  }
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", () => {
    if (touch.matches && width === innerWidth) return;
    width = innerWidth;
    viewport = innerHeight;
    schedule();
  });
  window.addEventListener("pageshow", reset);
  document.addEventListener("visibilitychange", reset);
  reduced.addEventListener("change", reset);
  if ("ResizeObserver" in window) new ResizeObserver(schedule).observe(document.body);
  reset();
})();
