(() => {
  "use strict";

  const dialog = document.querySelector(".screen-viewer");
  if (!dialog?.showModal) return;
  const strip = dialog.querySelector(".screen-viewer__strip");
  const title = dialog.querySelector("h2");
  const count = dialog.querySelector(".screen-viewer__count");
  const caption = dialog.querySelector(".screen-viewer__caption");
  const notice = dialog.querySelector(".screen-viewer__notice");
  const retry = notice.querySelector("button");
  const close = dialog.querySelector("[data-screen-close]");
  const zoom = dialog.querySelector("[data-screen-zoom]");
  const [previous, next] = dialog.querySelectorAll("footer button");
  let index = 0;
  let trigger;
  let width, height, center, drag;
  const current = () => strip.children[index];

  function updateLoadState() {
    const state = current()?.dataset.pending;
    notice.hidden = !state;
    zoom.disabled = Boolean(state);
    retry.hidden = state !== "error";
    notice.querySelector("span").textContent = state === "error" ? "Couldn’t load this image." : state ? "Loading image…" : "";
  }

  function select(i) {
    const total = strip.children.length;
    if (!total) return;
    index = Math.max(0, Math.min(total - 1, i));
    const image = current();
    if (image.hasAttribute("aria-current")) return;
    for (const item of strip.children) {
      if (item === image) {
        item.setAttribute("aria-current", "true");
        item.removeAttribute("aria-hidden");
      } else {
        item.removeAttribute("aria-current");
        item.setAttribute("aria-hidden", "true");
      }
    }
    count.textContent = total > 1 ? `${index + 1} / ${total}` : "";
    caption.textContent = image.alt;
    previous.setAttribute("aria-disabled", String(index === 0));
    next.setAttribute("aria-disabled", String(index === total - 1));
    previous.hidden = next.hidden = total === 1;
    updateLoadState();
  }

  function layout() {
    if (!dialog.open) return;
    width = strip.clientWidth;
    height = strip.clientHeight;
    if (!center) {
      strip.scrollTo({ left: width * index, top: 0, behavior: "instant" });
      return;
    }
    const { naturalWidth, naturalHeight } = current();
    const fit = Math.min(width / naturalWidth, height / naturalHeight);
    const scale = Math.max(2 * fit, Math.min(1, 3 * fit));
    strip.style.setProperty("--screen-width", naturalWidth * scale + "px");
    strip.style.setProperty("--screen-height", naturalHeight * scale + "px");
    strip.scrollTo({
      left: center.x * strip.scrollWidth - width / 2,
      top: center.y * strip.scrollHeight - height / 2,
      behavior: "instant"
    });
    center.left = strip.scrollLeft;
    center.top = strip.scrollTop;
  }

  function setZoom(point) {
    drag = null;
    center = point;
    dialog.toggleAttribute("data-zoomed", Boolean(center));
    zoom.title = center ? "Zoom out" : "Zoom in";
    zoom.setAttribute("aria-label", zoom.title);
    layout();
  }

  function show(i) {
    select(i);
    setZoom(null);
  }

  function rememberPan() {
    const { scrollLeft, scrollTop } = strip;
    if (center.left !== scrollLeft) {
      center.left = scrollLeft;
      center.x = (scrollLeft + width / 2) / strip.scrollWidth;
    }
    if (center.top !== scrollTop) {
      center.top = scrollTop;
      center.y = (scrollTop + height / 2) / strip.scrollHeight;
    }
  }

  strip.addEventListener("scroll", () => {
    if (!dialog.open || !width || width !== strip.clientWidth || height !== strip.clientHeight) return;
    if (center) rememberPan();
    else select(Math.round(strip.scrollLeft / width));
  });
  if ("ResizeObserver" in window) new ResizeObserver(layout).observe(strip);
  else window.addEventListener("resize", layout);

  strip.addEventListener("pointerdown", event => {
    if (!center || event.pointerType !== "mouse" || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: strip.scrollLeft, top: strip.scrollTop };
  });
  strip.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId || !event.buttons) return;
    const dx = drag.x - event.clientX, dy = drag.y - event.clientY;
    if (!strip.hasPointerCapture(event.pointerId)) {
      if (Math.hypot(dx, dy) < 5) return;
      strip.setPointerCapture(event.pointerId);
    }
    strip.scrollTo({ left: drag.left + dx, top: drag.top + dy, behavior: "instant" });
    rememberPan();
  });
  strip.addEventListener("pointerup", () => { drag = null; });
  strip.addEventListener("pointercancel", () => { drag = null; });
  strip.addEventListener("click", event => {
    const image = current();
    if (event.target !== image || zoom.disabled) return;
    if (center) return setZoom(null);
    const bounds = image.getBoundingClientRect();
    const fit = Math.min(bounds.width / image.naturalWidth, bounds.height / image.naturalHeight);
    const x = (event.clientX - bounds.left - bounds.width / 2) / (image.naturalWidth * fit) + .5;
    const y = (event.clientY - bounds.top - bounds.height / 2) / (image.naturalHeight * fit) + .5;
    if (x < 0 || x > 1 || y < 0 || y > 1) dialog.close();
    else setZoom({ x, y });
  });
  zoom.addEventListener("click", () => setZoom(center ? null : { x: .5, y: .5 }));
  retry.addEventListener("click", () => {
    close.focus({ preventScroll: true });
    const image = current();
    const source = image.src;
    image.dataset.pending = "loading";
    image.removeAttribute("src");
    image.src = source;
    updateLoadState();
  });
  previous.addEventListener("click", () => { if (index > 0) show(index - 1); });
  next.addEventListener("click", () => { if (index < strip.children.length - 1) show(index + 1); });
  dialog.addEventListener("keydown", event => {
    if (event.metaKey || event.altKey || event.ctrlKey) return;
    if (center && event.key.startsWith("Arrow")) {
      const left = event.key === "ArrowLeft" ? -80 : event.key === "ArrowRight" ? 80 : 0;
      const top = event.key === "ArrowUp" ? -80 : event.key === "ArrowDown" ? 80 : 0;
      strip.scrollBy({ left, top, behavior: "instant" });
      rememberPan();
    } else if (event.key === "Home") show(0);
    else if (event.key === "End") show(strip.children.length - 1);
    else if (event.key === "ArrowLeft") show(index - 1);
    else if (event.key === "ArrowRight") show(index + 1);
    else if ((event.key === "+" || event.key === "=") && !center && !zoom.disabled) zoom.click();
    else if ((event.key === "-" || event.key === "0") && center) zoom.click();
    else return;
    event.preventDefault();
  });
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    setZoom(null);
    strip.replaceChildren();
    trigger?.focus({ preventScroll: true });
  });

  function slide(source, selected) {
    const image = new Image();
    image.alt = source.alt;
    image.draggable = false;
    image.decoding = "async";
    image.fetchPriority = selected ? "high" : "low";
    image.dataset.pending = "loading";
    image.addEventListener("load", () => {
      delete image.dataset.pending;
      if (image === current()) updateLoadState();
    });
    image.addEventListener("error", () => {
      image.dataset.pending = "error";
      if (image === current()) updateLoadState();
    });
    image.src = source.src;
    return image;
  }

  document.querySelectorAll(".work-case > :is(figure, .work-openpay-stage, .work-device-stage), .work-showcase, .work-archive-card__media, .work-public-card__image").forEach(stage => {
    const shots = [...stage.querySelectorAll("img:not(.work-showcase__brand img)")];
    if (!shots.length) return;
    const project = stage.closest("article").querySelector("h3").textContent.trim();
    const front = shots[shots.length === 3 ? 1 : 0];
    const button = document.createElement("button");
    button.type = "button";
    button.className = "screen-expand";
    button.setAttribute("aria-label", "Enlarge " + project + (shots.length > 1 ? " screens" : " image"));
    button.setAttribute("aria-haspopup", "dialog");
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10V4h6m4 0h6v6M4 14v6h6m4 0h6v-6"/></svg>';
    stage.append(button);
    stage.addEventListener("click", event => {
      if (event.target.closest("a")) return;
      const shot = button.contains(event.target) ? front : event.target;
      if (!shots.includes(shot)) return;
      window.scrollTo({ top: window.scrollY, behavior: "instant" });
      trigger = button;
      title.textContent = project;
      strip.replaceChildren(...shots.map(source => slide(source, source === shot)));
      dialog.showModal();
      show(shots.indexOf(shot));
    });
  });
})();
