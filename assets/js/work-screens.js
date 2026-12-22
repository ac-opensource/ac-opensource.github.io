(() => {
  "use strict";

  const dialog = document.querySelector(".screen-viewer");
  if (!dialog?.showModal) return;
  const strip = dialog.querySelector(".screen-viewer__strip");
  const title = dialog.querySelector("h2");
  const status = dialog.querySelector("[role=status]");
  const [close, previous, next] = dialog.querySelectorAll("button");
  let index = 0;
  let trigger;

  function select(i) {
    const count = strip.children.length;
    index = Math.max(0, Math.min(count - 1, i));
    const text = count > 1 ? `${index + 1} / ${count}` : "";
    if (status.textContent !== text) status.textContent = text;
    previous.setAttribute("aria-disabled", String(index === 0));
    next.setAttribute("aria-disabled", String(index === count - 1));
    previous.hidden = next.hidden = count === 1;
  }

  function show(i) {
    select(i);
    strip.scrollTo({ left: strip.clientWidth * index, behavior: "instant" });
  }

  strip.addEventListener("scroll", () => {
    if (strip.clientWidth) select(Math.round(strip.scrollLeft / strip.clientWidth));
  });
  previous.addEventListener("click", () => show(index - 1));
  next.addEventListener("click", () => show(index + 1));
  dialog.addEventListener("keydown", event => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    show(index + (event.key === "ArrowLeft" ? -1 : 1));
  });
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    if (event.target === strip || event.target === dialog) dialog.close();
  });
  dialog.addEventListener("close", () => {
    strip.replaceChildren();
    trigger.focus({ preventScroll: true });
  });

  document.querySelectorAll(".work-case > :is(figure, .work-openpay-stage, .work-device-stage), .work-showcase").forEach(stage => {
    const project = stage.closest("article").querySelector("h3").textContent;
    const shots = [...stage.querySelectorAll("img:not(.work-showcase__brand img)")];
    const front = shots[shots.length === 3 ? 1 : 0];
    const button = document.createElement("button");
    button.type = "button";
    button.className = "screen-expand";
    button.setAttribute("aria-label", "Enlarge " + project + " screens");
    button.setAttribute("aria-haspopup", "dialog");
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10V4h6m4 0h6v6M4 14v6h6m4 0h6v-6"/></svg>';
    stage.append(button);
    stage.addEventListener("click", event => {
      const shot = button.contains(event.target) ? front : event.target;
      if (!shots.includes(shot)) return;
      window.scrollTo({ top: window.scrollY, behavior: "instant" });
      trigger = button;
      title.textContent = project;
      strip.replaceChildren(...shots.map(source => {
        const img = new Image();
        img.alt = source.alt;
        img.src = source.src;
        return img;
      }));
      dialog.showModal();
      show(shots.indexOf(shot));
    });
  });
})();
