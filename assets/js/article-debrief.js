(() => {
  "use strict";

  document.querySelectorAll("[data-article-debrief]").forEach((root) => {
    const body = root.querySelector("[data-debrief-body]");
    if (!body) return;

    const links = Array.from(root.querySelectorAll("[data-trajectory-link]"));
    const figures = Array.from(body.querySelectorAll("figure"));
    const linkedIds = new Set(links.map((link) => link.dataset.sectionId).filter(Boolean));
    const targets = Array.from(
      body.querySelectorAll("[data-debrief-heading][id], [data-article-figure][id]")
    ).filter((target) => linkedIds.has(target.id));
    if (!targets.length || !links.length) return;

    const targetById = new Map(targets.map((target) => [target.id, target]));
    let activeId = "";
    let frame = 0;

    function setActive(id) {
      if (!targetById.has(id) || activeId === id) return;
      activeId = id;
      root.dataset.activeSection = id;

      targets.forEach((target) => {
        target.dataset.active = String(target.id === id);
      });
      links.forEach((link) => {
        const selected = link.dataset.sectionId === id;
        link.dataset.active = String(selected);
        if (selected) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      });

      const activeTarget = targetById.get(id);
      const activeContainer = activeTarget?.closest("section, aside");
      figures.forEach((figure) => {
        const selectedFigure = figure === activeTarget;
        const relatedSectionFigure = !activeTarget?.matches("figure") && Boolean(activeContainer?.contains(figure));
        figure.dataset.debriefRelated = String(selectedFigure || relatedSectionFigure);
      });
    }

    const rail = root.querySelector(".article-region__rail");
    const stops = [...root.querySelectorAll(".article-trajectory--desktop [data-trajectory-item]")];
    const header = document.getElementById("site-topbar");
    const course = document.createElement("span");
    course.className = "article-course";
    course.setAttribute("aria-hidden", "true");
    const markers = targets.map(() => course.appendChild(document.createElement("i")));
    header?.append(course);
    const touch = matchMedia("(pointer: coarse)");
    let width = innerWidth, viewport = innerHeight;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const pause = root.querySelector("[data-aurora-pause]");
    const hero = root.querySelector(".article-region__hero, .work-post-hero");
    const frames = root.dataset.articleMode === "photography" ? figures : [];
    const mission = root.dataset.debriefVariant === "mission";
    const clamp = value => Math.max(0, Math.min(1, value));
    let lastStop = -1;

    function updateFromViewport() {
      frame = 0;
      if (document.hidden) return;
      const threshold = Math.max((header?.offsetHeight || 0) + 52, Math.min(viewport * .3, 260));
      const end = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4;
      const positions = targets.map(target => target.getBoundingClientRect().top);
      const index = end ? targets.length - 1 : Math.max(0, positions.findLastIndex(y => y <= threshold));
      const stop = stops[index];
      const current = stop?.offsetTop ?? 0;
      const next = stops[index + 1]?.offsetTop ?? current;
      const bounds = body.getBoundingClientRect();
      const span = (positions[index + 1] ?? bounds.bottom) - positions[index];
      const fraction = clamp((threshold - positions[index]) / Math.max(1, span));
      const distance = current + (next - current) * fraction;
      const through = threshold - bounds.top;
      const remaining = document.documentElement.scrollHeight - viewport - scrollY;
      const range = Math.max(1, Math.min(bounds.height, through + remaining));
      const reading = end ? 1 : clamp(through / range);
      const approachRange = Math.max(1, viewport - threshold);
      const paused = pause?.getAttribute("aria-pressed") === "true";
      const motion = !reduced.matches && !paused;
      const art = motion && hero ? hero.getBoundingClientRect() : null;
      const pictures = motion ? frames.map(figure => figure.getBoundingClientRect()) : [];

      if (stop && rail?.clientHeight && index !== lastStop) {
        lastStop = index;
        const start = stop.getBoundingClientRect().top - rail.getBoundingClientRect().top;
        if (!rail.contains(document.activeElement) && (start < 0 || start + stop.clientHeight > rail.clientHeight)) {
          rail.scrollTo({ top: rail.scrollTop + start - rail.clientHeight * .35, behavior: motion ? "smooth" : "instant" });
        }
      }
      setActive(targets[index].id);
      if (!reduced.matches) {
        course.style.setProperty("--read", reading.toFixed(5));
        course.style.opacity = clamp((viewport - bounds.top) / approachRange);
        positions.forEach((top, i) => {
          const offset = clamp((top - bounds.top) / range);
          markers[i].style.left = (offset * 100).toFixed(3) + "%";
          markers[i].classList.toggle("passed", reading >= offset);
          if (motion && mission) {
            const approach = clamp((viewport - top) / approachRange);
            targets[i].style.setProperty("--approach", approach.toFixed(4));
          }
        });
        rail?.style.setProperty("--read-to", distance.toFixed(1) + "px");
      }
      if (art) {
        const approach = clamp((art.top - viewport * .52) / (viewport * .48));
        const exit = clamp((viewport * .28 - art.top) / (viewport * .28 + art.height));
        hero.style.setProperty("--depth", (exit * exit - approach * approach).toFixed(4));
      }
      pictures.forEach(({ top }, i) => {
        const remaining = clamp((top - viewport * .33) / (viewport * .67));
        frames[i].style.setProperty("--approach", (remaining * remaining).toFixed(4));
      });
    }

    reduced.addEventListener("change", scheduleViewportUpdate);
    pause?.addEventListener("click", scheduleViewportUpdate);
    window.addEventListener("pageshow", scheduleViewportUpdate);
    if ("ResizeObserver" in window) new ResizeObserver(scheduleViewportUpdate).observe(body);

    function scheduleViewportUpdate() {
      if (frame || document.hidden) return;
      frame = window.requestAnimationFrame(updateFromViewport);
    }

    function hashTargetId() {
      try {
        return decodeURIComponent(window.location.hash.replace(/^#/, ""));
      } catch (_error) {
        return window.location.hash.replace(/^#/, "");
      }
    }

    links.forEach((link) => {
      link.addEventListener("click", () => {
        const id = link.dataset.sectionId || "";
        if (targetById.has(id)) setActive(id);
        const details = link.closest("[data-trajectory-details]");
        if (details) details.open = false;
      });
    });

    window.addEventListener("scroll", scheduleViewportUpdate, { passive: true });
    window.addEventListener("resize", () => {
      if (touch.matches && width === innerWidth) return;
      width = innerWidth;
      viewport = innerHeight;
      scheduleViewportUpdate();
    }, { passive: true });
    window.addEventListener("hashchange", () => {
      const id = hashTargetId();
      if (targetById.has(id)) setActive(id);
      else scheduleViewportUpdate();
    });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) scheduleViewportUpdate();
    });

    const hashId = hashTargetId();
    setActive(targetById.has(hashId) ? hashId : targets[0].id);
    scheduleViewportUpdate();
  });
})();
