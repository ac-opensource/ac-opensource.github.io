(() => {
  "use strict";

  const touch = matchMedia("(pointer: coarse)");
  let width = innerWidth, viewport = innerHeight;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const clamp = t => Math.min(1, Math.max(0, t));
  const tracks = [];
  const add = (selector, progress, linear = false) => {
    document.querySelectorAll(selector).forEach(element => {
      tracks.push({ element, progress, linear, value: null });
    });
  };

  const passing = ({ top, height }, viewport) => (viewport - top) / (height + viewport);
  const reaching = ({ top, height }, viewport) => (viewport * .88 - top) / (height + viewport * .19);
  const departing = ({ top, height }) => (96 - top) / (height * .84);
  add(".resume-facts, .signals-lifecycle li", reaching);
  const timeline = document.querySelector(".resume-timeline__track");
  if (timeline) {
    const chart = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    chart.setAttribute("class", "resume-timeline__course");
    chart.setAttribute("aria-hidden", "true");
    timeline.before(chart);
    const layout = () => {
      const width = chart.clientWidth;
      if (!width) return;
      const line = `M0 76 C${width / 3} 86 ${width * 2 / 3} 4 ${width} 16`;
      const stops = [...timeline.querySelectorAll(".resume-logo")].map(logo => {
        const link = logo.closest("a");
        const x = link.offsetLeft + link.clientLeft + logo.offsetLeft + logo.offsetWidth / 2;
        const t = x / width;
        const k = 1 - t;
        const y = 76 * k ** 3 + 3 * 86 * k ** 2 * t + 3 * 4 * k * t ** 2 + 16 * t ** 3;
        return `<path d="M${x} ${y}V100" stroke-dasharray="2 3"/>
          <circle cx="${x}" cy="${y}" r="4"/>`;
      });
      chart.innerHTML = `<path class="course-area" d="${line} V100 H0Z"/>
        <path d="${line}" fill="none"/>
        <path class="course-trace" d="${line}" pathLength="1"/>
        ${stops.join("")}
        <path class="course-cursor" d="${line}" pathLength="1"/>`;
    };
    layout();
    if ("ResizeObserver" in window) new ResizeObserver(layout).observe(timeline);
    else window.addEventListener("resize", layout);
  }
  add(".resume-timeline", ({ bottom }, viewport) => (viewport * 1.15 - bottom) / (viewport * .55));
  add(".resume-role", ({ top, height }, viewport) => (viewport * .44 - top) / height);
  const rail = document.querySelector(".payload-bay__integration-rail");
  add(".payload-bay__visual", ({ top, height }, viewport) => {
    if (innerWidth <= 900) return (viewport * .63 - top - height / 2) / Math.min(420, viewport * .46);
    const form = rail.getBoundingClientRect();
    return (100 - form.top) / Math.max(160, form.height - height);
  });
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
      const t = clamp(track.progress(bounds, viewport));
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
