const assert = require("node:assert/strict");
const path = require("node:path");
const express = require("express");
const { chromium, webkit } = require("playwright");

async function visit(page, route) {
  await page.goto(route);
  await page.evaluate(() => document.fonts.ready);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), route);
}

async function scroll(page, top) {
  await page.evaluate(top => window.scrollTo({ top, behavior: "instant" }), top);
}

async function checkMotionOptIn(page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  if (page.viewportSize().width < 500) {
    await visit(page, "/work.html#project-orchestrum");
    for (const id of ["orchestrum", "mempalace", "orchestrum", "persons-finder"]) {
      await page.evaluate(id => { location.hash = "project-" + id; }, id);
      await page.waitForFunction(id => {
        const card = document.getElementById("project-" + id).getBoundingClientRect();
        return card.left >= 0 && card.right <= innerWidth && card.top >= 0 && card.top < innerHeight;
      }, id);
    }
  }
  await visit(page, "/work.html");
  assert.equal(await page.locator("html").getAttribute("data-work-supernova"), "static");
  assert.equal(await page.locator(".wm-progress").count(), 0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.locator('html[data-work-motion="on"]').waitFor();
  if (await page.evaluate(() => Boolean(document.createElement("canvas").getContext("webgl")))) {
    const pause = page.locator("[data-nova-pause]");
    await pause.click();
    await page.locator(".work-nova[data-paused]").waitFor();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await pause.waitFor({ state: "hidden" });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await pause.waitFor({ state: "visible" });
    assert.equal(await pause.textContent(), "Resume motion");
    assert.equal(await page.locator("[data-nova-field]").getAttribute("data-animation-state"), "paused");
  }
  assert.equal(await page.locator(".wm-progress").count(), 1);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await visit(page, "/blog/");
  await page.locator('#galaxy-field[data-ready="true"]').waitFor();
  assert.equal(await page.locator(".lm-progress").count(), 0);
  await visit(page, "/blog/?q=android#blog-feed");
  const read = page.locator('.galaxy-entry[data-slug*="-itvx-"] .galaxy-entry__actions a');
  const position = await read.evaluate(link => {
    link.focus({ preventScroll: true });
    link.scrollIntoView({ block: "center", behavior: "instant" });
    return link.getBoundingClientRect().top;
  });
  await page.keyboard.press("Enter");
  await page.waitForURL("**/case-study-itvx-playback-at-candyspace.html");
  await page.goBack();
  await page.waitForFunction(y => {
    const link = document.activeElement;
    return link.matches('.galaxy-entry[data-slug*="-itvx-"] .galaxy-entry__actions a')
      && Math.abs(link.getBoundingClientRect().top - y) <= 2;
  }, position);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  assert(await read.evaluate((link, y) => document.activeElement === link
    && Math.abs(link.getBoundingClientRect().top - y) <= 2, position), "The archive jumped after restoring the article.");
  assert.equal(await page.locator("#galaxy-search").inputValue(), "android");
  await page.locator("#galaxy-search").evaluate(search => {
    for (const query of ["software engineering", "technical android", "travel photography",
      "shipping production Kotlin", "case study portfolio", "itvx playback"]) {
      for (let i = 0; i <= query.length; i += 1) {
        search.value = query.slice(0, i);
        search.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
  });
  await page.waitForFunction(() => new URLSearchParams(location.search).get("q") === "itvx playback"
    && document.querySelectorAll(".galaxy-entry:not([hidden])").length === 1);
  await page.locator("#galaxy-search").fill("");
  await page.waitForFunction(() => !location.search);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.locator('html[data-logs-motion="on"] .lm-stream:not([hidden])').waitFor({ state: "attached" });
  assert.equal(await page.locator(".lm-progress").count(), 1);
}

async function checkWork(page) {
  await visit(page, "/work.html");
  const action = page.locator(".work-hero__actions a").first();
  assert.equal(await action.evaluate(el => getComputedStyle(el).opacity), "1");
  const stage = page.locator(".work-bitcoin-stage");
  const offset = await stage.evaluate(el => el.getBoundingClientRect().top + el.offsetHeight / 2);
  const shot = page.locator(".work-bitcoin-shot--trade");
  const translation = () => shot.evaluate(el => getComputedStyle(el).translate);
  await page.waitForFunction(() => document.querySelector(".work-nova").style.getPropertyValue("--nova-radius"));
  const rest = await page.locator(".wm-shell").evaluate(el => getComputedStyle(el).transform);
  await scroll(page, offset - page.viewportSize().height * .92);
  await page.waitForFunction(() => +document.querySelector(".work-bitcoin-stage").style.getPropertyValue("--wm-pass") > .4);
  const entry = await translation();
  await scroll(page, offset - page.viewportSize().height * .24);
  await page.waitForFunction(() => +document.querySelector(".work-bitcoin-stage").style.getPropertyValue("--wm-pass") < -.2);
  assert.notEqual(await translation(), entry);
  await scroll(page, 0);
  await page.waitForFunction(start => getComputedStyle(document.querySelector(".wm-shell")).transform === start, rest);
  const briefing = page.locator("#briefing");
  await briefing.evaluate(el => scrollBy({ top: el.getBoundingClientRect().top - innerHeight + 125, behavior: "instant" }));
  for (const media of ["screen", "print"]) {
    await page.emulateMedia({ media });
    assert(await briefing.evaluate(el => [...el.querySelectorAll(".work-briefing__head > div, .work-briefing__presets a, .work-briefing__panel.is-active")]
      .every(item => getComputedStyle(item).opacity === "1" && getComputedStyle(item).clipPath === "none")),
    "The briefing must be readable as soon as it enters the viewport and in print.");
  }
  await page.emulateMedia({ media: "screen" });
  await scroll(page, 0);
  const pause = page.locator("[data-nova-pause]");
  if (await pause.isVisible()) {
    await pause.click();
    await scroll(page, offset);
    await page.waitForFunction(() => document.querySelector(".work-nova").hasAttribute("data-paused"));
    assert.equal(await stage.evaluate(el => +el.style.getPropertyValue("--wm-pass")), 0);
    await pause.click();
    await scroll(page, 0);
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator(".wm-shell").waitFor({ state: "hidden" });
  assert(await action.isVisible());
  await page.emulateMedia({ reducedMotion: "no-preference" });
}

async function checkWorkScreens(page) {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    window.workContexts = [];
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (this.hasAttribute("data-nova-field") && type.startsWith("webgl")) {
        window.workContexts.push(document.documentElement.dataset.bigBang || "inactive");
      }
      return getContext.call(this, type, ...args);
    };
  });
  await visit(page, "/work.html#project-itvx");
  const landing = await page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return {
      top: document.querySelector("#project-itvx").getBoundingClientRect().top,
      header: document.querySelector("#site-topbar").getBoundingClientRect().bottom,
      behavior: getComputedStyle(document.documentElement).scrollBehavior,
      contexts: window.workContexts
    };
  });
  assert(landing.top >= landing.header && landing.top < landing.header + 30, JSON.stringify(landing));
  assert.equal(landing.behavior, "smooth", "Work did not restore in-page scrolling after direct entry.");
  assert.deepEqual(landing.contexts, [], "The offscreen Work hero allocated a renderer.");
  await scroll(page, 0);
  await page.waitForFunction(() => window.workContexts.length);
  assert.deepEqual(await page.evaluate(() => window.workContexts.filter(phase => !["inactive", "complete"].includes(phase))), []);
  await visit(page, "/work.html");
  assert.equal(await page.locator(".work-nova img").count(), 1);
  assert.equal(await page.locator(".work-nova a").count(), 0);
  assert.equal(await page.locator(".work-case .screen-expand, .work-showcase .screen-expand").count(), 7);
  assert.equal(await page.locator(".work-archive-card .screen-expand").count(), 7);
  assert.equal(await page.locator("#project-persons-finder .screen-expand").count(), 1);
  assert.equal(await page.locator("a .screen-expand").count(), 0);
  assert.equal(await page.locator('#project-solo a[href*="play.google.com"] img').count(), 1);
  const touch = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
  const activate = target => touch ? target.tap() : target.click();
  await activate(page.locator('.work-project-links a[href="#project-itvx"]'));
  const project = page.locator("#project-itvx");
  await page.waitForFunction(() => {
    const y = document.getElementById("project-itvx").getBoundingClientRect().top;
    const header = document.getElementById("site-topbar").getBoundingClientRect();
    return location.hash === "#project-itvx" && y >= header.bottom && y < header.bottom + 30;
  });
  const open = project.locator(".screen-expand");
  const viewer = page.getByRole("dialog", { name: "ITVX" });
  const retry = !touch && page.viewportSize().width > 800;
  if (retry) {
    await page.route("**/img_itvx_home.webp", route => route.fulfill({ status: 503, body: "Offline" }), { times: 1 });
  }
  await activate(open);
  if (retry) await viewer.getByRole("button", { name: "Try again" }).click();
  const selected = file => page.waitForFunction(file => {
    const strip = document.querySelector(".screen-viewer__strip");
    const image = strip.children[Math.round(strip.scrollLeft / strip.clientWidth)];
    return image?.src.endsWith(file) && image.naturalWidth > 0;
  }, file);
  await selected("img_itvx_home.webp");
  assert(await viewer.getByRole("button", { name: "Zoom in" }).isEnabled());
  const position = await page.evaluate(() => scrollY);
  if (touch) await viewer.getByRole("button", { name: "Next screen" }).tap();
  else await page.keyboard.press("ArrowRight");
  await selected("img_itvx_live.webp");
  assert.match(await viewer.locator(".screen-viewer__caption").textContent(), /Six Nations/);
  await page.keyboard.press("Home");
  await selected("img_itvx_library.webp");
  await page.keyboard.press("End");
  await selected("img_itvx_live.webp");
  await activate(viewer.getByRole("button", { name: "Zoom in" }));
  const strip = viewer.locator(".screen-viewer__strip");
  assert(await strip.evaluate(el => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight));
  const offset = await strip.evaluate(el => el.scrollTop);
  await page.keyboard.press("ArrowDown");
  assert(await strip.evaluate(el => el.scrollTop) > offset, "Arrow keys pan the enlarged image.");
  if (touch) {
    const { width, height } = page.viewportSize();
    await page.keyboard.press("ArrowRight");
    const pan = await strip.evaluate(el => ({
      x: el.scrollLeft, y: el.scrollTop, width: el.scrollWidth, height: el.scrollHeight
    }));
    assert(pan.x > 0);
    await page.setViewportSize({ width: height, height: width });
    await page.waitForFunction(() => {
      const el = document.querySelector(".screen-viewer__strip");
      return el.clientWidth > el.clientHeight && el.scrollWidth === el.clientWidth;
    });
    await page.setViewportSize({ width, height });
    await page.waitForFunction(pan => {
      const el = document.querySelector(".screen-viewer__strip");
      return el.clientHeight > el.clientWidth && el.scrollWidth === pan.width && el.scrollHeight === pan.height;
    }, pan);
    assert(await strip.evaluate((el, { x, y }) => Math.abs(el.scrollLeft - x) <= 2
      && Math.abs(el.scrollTop - y) <= 2, pan), "Rotation lost the zoomed detail.");
  }
  await activate(viewer.getByRole("button", { name: "Zoom out" }));
  await selected("img_itvx_live.webp");
  if (touch) await viewer.getByRole("button", { name: "Close preview" }).tap();
  else await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.activeElement === document.querySelector("#project-itvx .screen-expand"));
  assert(!await viewer.isVisible());
  assert.equal(await page.evaluate(() => scrollY), position, "Changing screens scrolled the underlying project.");
  if (touch) await checkToolbar(page, ".work-stream-stage");
  const marker = page.locator(".wm-light");
  const first = await marker.evaluate(el => el.style.transform);
  await project.evaluate(el => scrollBy({ top: el.offsetHeight, behavior: "instant" }));
  await page.waitForFunction(start => document.querySelector(".wm-light").style.transform !== start, first);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await marker.waitFor({ state: "hidden" });
  await activate(page.locator("#project-ocbc .screen-expand"));
  await selected("img_ocbc_business_cashflow.webp");
  await page.keyboard.press("Escape");
  await page.emulateMedia({ reducedMotion: "no-preference" });
}

async function checkLogs(page) {
  await visit(page, "/blog/");
  await page.locator('#galaxy-field[data-ready="true"]').waitFor();
  const search = page.locator("#galaxy-search");
  const count = await page.locator(".galaxy-entry").count();
  async function expectStars(total) {
    await page.waitForFunction(total => {
      const visible = document.querySelectorAll(".galaxy-entry:not([hidden])").length;
      const stream = document.querySelector(".lm-stream");
      return (total == null ? visible > 0 : total === visible)
        && (visible ? !stream.hidden && stream.querySelectorAll("circle").length === visible : stream.hidden);
    }, total);
  }
  await expectStars(count);
  await search.fill("rust");
  await page.waitForFunction(n => document.querySelectorAll(".galaxy-entry:not([hidden])").length < n, count);
  await expectStars(null);
  assert(await page.locator(".galaxy-node.is-muted").evaluateAll(nodes => nodes.every(node =>
    node.inert && getComputedStyle(node.querySelector(".galaxy-node__label")).visibility === "hidden")));
  await search.fill("unmatched-query-777777");
  await expectStars(0);
  await search.fill("");
  await expectStars(count);
  assert.equal(await page.locator(".galaxy-node[inert]").count(), 0);
  await page.waitForFunction(() => {
    const trail = document.querySelector(".lm-wake");
    const origin = trail.getPointAtLength(0).matrixTransform(trail.getScreenCTM());
    const core = document.querySelector(".galaxy-core").getBoundingClientRect();
    return Math.hypot(origin.x - core.left - core.width / 2, origin.y - core.top - core.height / 2) < 3;
  });
  const entry = page.locator(".galaxy-entry").first();
  await entry.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.locator(".galaxy-entry.lm-current").first().waitFor();
  await page.locator("#galaxy-motion").click();
  await page.locator(".lm-stream").waitFor({ state: "hidden" });
  assert.equal(await page.locator(".galaxy-entry.lm-current").count(), 0);
  await page.locator("#galaxy-motion").click();
  await expectStars(count);
}

async function checkLogsPreview(page) {
  await page.setViewportSize({ width: 320, height: 568 });
  await visit(page, "/blog/");
  await page.locator("#galaxy-motion").tap();
  const search = page.locator("#galaxy-search");
  await search.fill("a");
  await search.press("Enter");
  await page.locator('.galaxy-hero[data-galaxy-activity="paused"][data-encounter-phase="remnant"]').waitFor();
  const matches = page.locator(".galaxy-node.is-match");
  assert(await matches.count() > 20);
  assert(await matches.evaluateAll(stars => stars.every(star => {
    star.scrollIntoView({ block: "center", behavior: "instant" });
    const box = star.getBoundingClientRect();
    return star.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
  })), "Tapping a paused result would open another entry.");

  await page.setViewportSize({ width: 640, height: 360 });
  await search.fill("ITVX");
  await search.press("Enter");
  await page.waitForFunction(() => {
    const bar = document.querySelector(".galaxy-playback").getBoundingClientRect();
    const header = document.querySelector("#site-topbar").getBoundingClientRect();
    return bar.top >= header.bottom && bar.top < header.bottom + 24;
  });
  assert(await matches.evaluate(star => {
    const rect = star.getBoundingClientRect();
    return rect.top >= document.querySelector(".galaxy-playback").getBoundingClientRect().bottom
      && rect.bottom <= innerHeight;
  }), "The only search result is outside the visible field.");
  await matches.tap();
  await page.locator('#galaxy-focus[data-frame-state="settled"]').waitFor();
  const body = page.locator("#galaxy-focus-body");
  assert(await body.evaluate(el => {
    el.scrollTop = el.scrollHeight;
    return el.tabIndex === 0 && el.scrollTop > 0;
  }));
  for (const action of ["#galaxy-release", "#galaxy-focus-link"]) {
    assert(await page.locator(action).evaluate(el => {
      const r = el.getBoundingClientRect();
      return r.top >= document.querySelector("#site-topbar").getBoundingClientRect().bottom
        && r.bottom <= innerHeight && r.height >= 44
        && el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    }), action + " is covered or clipped in landscape.");
  }
  await page.locator("#galaxy-release").tap();
  await page.locator("#galaxy-replay").tap();
  await page.locator('.galaxy-hero[data-galaxy-activity="running"]').waitFor();
  await page.emulateMedia({ reducedMotion: "reduce" });
  const bookmark = page.locator(".galaxy-entry:not([hidden]) [data-bookmark-slug]");
  const saved = page.locator("[data-saved-filter]");
  await bookmark.tap();
  assert.equal(await bookmark.getAttribute("aria-pressed"), "true");
  await saved.tap();
  await bookmark.tap();
  assert(await saved.evaluate(button => button === document.activeElement));
  const showAll = page.locator("[data-galaxy-no-matches] button");
  assert(await showAll.evaluate(button => {
    const b = button.getBoundingClientRect();
    return b.top >= document.querySelector("#site-topbar").getBoundingClientRect().bottom && b.bottom <= innerHeight;
  }), "Removing the last bookmark stranded the reader below the filters.");
  await showAll.tap();
  assert.equal(await saved.getAttribute("aria-pressed"), "false");
  assert.equal(await search.inputValue(), "");
  assert.equal(await page.locator(".galaxy-entry[hidden]").count(), 0);
}

async function checkArticle(page) {
  await visit(page, "/blog/2026-04-07-one-rust-core-across-android-and-ios.html");
  const mobile = page.viewportSize().width <= 920;
  if (mobile) await page.locator("[data-trajectory-details] summary").click();
  const link = page.locator("[data-trajectory-link]:visible").nth(3);
  const id = await link.getAttribute("data-section-id");
  await page.evaluate(() => {
    addEventListener("scrollend", () => { window.articleJumpEnded = true; }, { once: true });
    window.stableFrames = 0;
  });
  await link.click();
  await page.waitForFunction(id => {
    const top = document.getElementById(id).getBoundingClientRect().top;
    const header = document.getElementById("site-topbar").getBoundingClientRect().bottom;
    window.stableFrames = window.articleJumpEnded && window.previousY === scrollY ? window.stableFrames + 1 : 0;
    window.previousY = scrollY;
    return window.stableFrames >= 3 && location.hash === "#" + id && top >= header && top <= header + 52
      && Math.abs(top - parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)) < 1
      && document.querySelector("[data-article-debrief]").dataset.activeSection === id
      && document.querySelectorAll(".article-course i.passed").length === 4;
  }, id);
  assert(await page.evaluate(async () => {
    const y = scrollY;
    await new Promise(requestAnimationFrame);
    return scrollY === y;
  }), "The article moved after the section jump ended.");
  if (mobile) assert.equal(await page.locator("[data-trajectory-details]").evaluate(el => el.open), false);
  await scroll(page, 0);
  await page.waitForFunction(() => document.querySelector("[data-trajectory-link]").getAttribute("aria-current") === "location");
}

async function checkInstruments(page) {
  await visit(page, "/resume.html");
  await page.waitForFunction(() => {
    const dots = [...document.querySelectorAll(".resume-timeline__course circle")];
    const logos = [...document.querySelectorAll(".resume-timeline__item img")];
    const mid = el => {
      const bounds = el.getBoundingClientRect();
      return bounds.left + bounds.width / 2;
    };
    return logos.length && dots.length === logos.length && dots.every((el, i) => Math.abs(mid(el) - mid(logos[i])) < 2);
  });
  const company = page.locator(".resume-timeline__item a").nth(2);
  await company.focus();
  await page.waitForFunction(name => document.querySelector(".resume-timeline__readout .course-active span")?.textContent === name,
    await company.locator(".resume-timeline__company").textContent());
  await visit(page, "/contact.html");
  const satellite = page.locator(".satellite");
  assert.equal(await page.locator(".payload-wire").isVisible(), page.viewportSize().width > 900);
  const angle = await satellite.evaluate(el => getComputedStyle(el).rotate);
  await scroll(page, 240);
  await page.waitForFunction(start => getComputedStyle(document.querySelector(".satellite")).rotate !== start, angle);
  assert(await satellite.evaluate(el => el.getBoundingClientRect().bottom > 0 && el.getBoundingClientRect().top < innerHeight));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".satellite")).rotate === "none");
  await page.emulateMedia({ reducedMotion: "no-preference" });

  await visit(page, "/search.html?q=android");
  const target = await page.locator(".evidence-search__field-target").boundingBox();
  assert(target.x >= 0 && target.x + target.width <= page.viewportSize().width);
  await page.locator(".evidence-result h3 a").last().focus();
  await page.waitForFunction(() => {
    const row = document.activeElement.closest(".evidence-result");
    const marker = parseFloat(getComputedStyle(row.parentElement, "::after").top);
    return Math.abs(marker - row.offsetTop - 28) < 2;
  });
  await visit(page, "/signals.html");
  const wave = page.locator(".signals-wave");
  const start = await wave.evaluate(el => Number(el.style.getPropertyValue("--passage")));
  const direction = await page.locator(".signals-receiver__dish").evaluate(el => getComputedStyle(el).transform);
  await scroll(page, 180);
  await page.waitForFunction(start => getComputedStyle(document.querySelector(".signals-receiver__dish")).transform !== start, direction);
  await scroll(page, 550);
  await page.waitForFunction(start => Number(document.querySelector(".signals-wave").style.getPropertyValue("--passage")) > start, start);
  await visit(page, "/404.html");
  const probe = await page.locator(".lost-signal__probe").boundingBox();
  await page.locator(".lost-signal__routes a").last().focus();
  await page.waitForFunction(x => Math.abs(document.querySelector(".lost-signal__probe").getBoundingClientRect().left - x) > 10, probe.x);
}

async function checkOrbitKeyboard(page) {
  const viewport = page.viewportSize();
  const tab = page.context().browser().browserType() === webkit ? "Alt+Tab" : "Tab";
  const expectLabel = key => page.waitForFunction(key => {
    const node = document.activeElement;
    if (node.dataset.orbitObject !== key || !node.matches(":focus-visible")) return false;
    const label = node.querySelector(".node-label");
    const rect = label.getBoundingClientRect();
    return Number(getComputedStyle(label).opacity) > .9 && rect.top >= 5 && rect.bottom <= innerHeight - 5
      && node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  }, key);
  for (const reducedMotion of ["reduce", "no-preference"]) {
    await page.emulateMedia({ reducedMotion });
    await page.setViewportSize({ width: 390, height: 844 });
    await visit(page, "/");
    await page.keyboard.press(tab);
    await page.locator('[data-orbit-object="projects"]').focus();
    await page.keyboard.press(tab);
    await expectLabel("threads");
    await page.keyboard.press("End");
    await expectLabel("contact");
    await page.keyboard.press("Enter");
    await page.locator(".detail-close:focus").waitFor();
    await page.keyboard.press("Escape");
    await expectLabel("contact");
  }
  await page.setViewportSize(viewport);
}

async function checkPortfolioFlight(page) {
  await visit(page, "/");
  const touch = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
  const follow = async id => {
    const link = page.locator(id === "start" ? ".flight-entry" : `.flight-window a[href="#${id}"]`);
    await page.evaluate(() => {
      window.chapterJumpEnded = false;
      addEventListener("scrollend", () => { window.chapterJumpEnded = true; }, { once: true });
    });
    if (touch) await link.tap();
    else await link.click();
    await page.waitForFunction(id => window.chapterJumpEnded
      && Math.abs(document.getElementById(id).getBoundingClientRect().top) < 2
      && document.querySelector(".flight-window [aria-current]")?.hash === "#" + id, id);
  };
  await follow("start");
  const trail = page.locator(".flight-trail");
  assert(await trail.isVisible());
  const stop = await page.evaluate(() => {
    const work = document.getElementById("work").getBoundingClientRect().top;
    const writing = document.getElementById("writing").getBoundingClientRect().top;
    return scrollY + (work + writing) / 2;
  });
  await scroll(page, stop);
  await page.waitForFunction(() => Math.abs(Number(document.querySelector(".voyage").style.getPropertyValue("--progress")) - .375) < .001);
  const hiddenPost = page.locator(".posts a").first();
  assert(await hiddenPost.evaluate(link => {
    const rect = link.getBoundingClientRect();
    return Number(getComputedStyle(link.querySelector("span")).opacity) === 0 &&
      !link.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  }), "A hidden article title accepted a tap between chapters.");

  await follow("photography");
  const scope = page.locator(".eyepiece");
  await page.waitForFunction(() => !document.querySelector(".moon").hasAttribute("data-distant"));
  assert(await page.evaluate(() => !performance.getEntriesByType("resource").some(r => r.name.includes("photography-moon-1600"))));
  const zoom = () => scope.locator("img").evaluate(img => img.getBoundingClientRect().width / img.offsetWidth);
  if (touch) {
    await scope.tap();
    assert.equal(await scope.getAttribute("aria-pressed"), "true");
    await scope.tap();
  } else {
    await scope.focus();
    await page.keyboard.press("Enter");
    const left = await scope.locator("img").evaluate(img => img.getBoundingClientRect().left);
    await page.keyboard.press("ArrowRight");
    assert(await scope.locator("img").evaluate(img => img.getBoundingClientRect().left) < left);
    await page.keyboard.press("Escape");
  }
  assert.equal(await scope.getAttribute("aria-pressed"), "false");
  await page.waitForFunction(() => document.querySelector(".eyepiece img").naturalWidth === 1600);
  await scope.click();
  assert(Math.abs(await zoom() - 2.5) < .03, "The eyepiece should magnify the photo.");
  await page.keyboard.press("Escape");
  assert.equal(await scope.getAttribute("aria-pressed"), "false", "Escape should work after pointer activation.");
  await scope.click();
  await scroll(page, await page.locator("#writing").evaluate(el => el.getBoundingClientRect().top + scrollY));
  await page.waitForFunction(() => document.activeElement.matches('.flight-window a[href="#writing"]'));
  assert.equal(await scope.getAttribute("aria-pressed"), "false");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator(".voyage.reading").waitFor({ state: "attached" });
  assert(!await trail.isVisible());
  await page.emulateMedia({ reducedMotion: "no-preference" });
}

async function checkTouchScrolling(page, engine) {
  await visit(page, "/");
  await page.locator(".voyage.flying").waitFor({ state: "attached" });
  if (engine === chromium) {
    const client = await page.context().newCDPSession(page);
    const target = await page.locator('[data-orbit-object="about"] .node-label').boundingBox();
    const x = Math.round(target.x + target.width / 2);
    const y = Math.round(target.y + target.height / 2);
    const touch = (type, offset) => client.send("Input.dispatchTouchEvent", {
      type, touchPoints: type === "touchEnd" ? [] : [{ x, y: y - offset, id: 1 }]
    });
    await page.evaluate(() => addEventListener("scrollend", () => { window.swipeEnded = true; }, { once: true }));
    await touch("touchStart", 0);
    for (let dy = 16; dy <= 240; dy += 16) await touch("touchMove", dy);
    await touch("touchEnd");
    await page.waitForFunction(() => window.swipeEnded && scrollY > 100 && !document.querySelector("[data-dragging]"));
    await client.detach();
  }
  await scroll(page, await page.locator(".voyage").evaluate(el => el.offsetTop + 20));
  await page.waitForFunction(() => document.querySelector(".flight-window [aria-current]")?.hash === "#start");
  const positions = await page.evaluate(async () => {
    const text = document.querySelector("#start .copy");
    const top = () => text.getBoundingClientRect().top;
    const before = top();
    scrollBy({ top: 64, behavior: "instant" });
    const during = top();
    await new Promise(requestAnimationFrame);
    return [before, during, top()];
  });
  assert(Math.max(...positions) - Math.min(...positions) < 1, "The chapter moved with the page before the next animation frame.");
  await checkToolbar(page, "#start .copy");
  await page.locator('.flight-window a[href="#writing"]').tap();
  await page.waitForFunction(() => document.querySelector(".flight-window [aria-current]")?.hash === "#writing"
    && Math.abs(document.querySelector("#writing").getBoundingClientRect().top) < 2);
  assert(await page.locator(".posts a").first().evaluate(el => {
    const rect = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  }), "The writing link is covered by another chapter.");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(() => document.querySelector(".voyage.reading") &&
    document.querySelector("#writing .copy").getBoundingClientRect().top > document.querySelector("#work .copy").getBoundingClientRect().bottom);
  await page.emulateMedia({ reducedMotion: "no-preference" });

  await visit(page, "/blog/");
  await page.locator('#galaxy-field[data-ready="true"]').waitFor();
  await checkToolbar(page, ".galaxy-entry");
  await visit(page, "/blog/2024-11-02-sunrise-trail-runs.html");
  await checkToolbar(page, ".article-region__body");
  await visit(page, "/signals.html");
  await scroll(page, 460);
  await page.waitForFunction(() => [...document.querySelectorAll(".signals-lifecycle li")].some(el => {
    const t = Number(el.style.getPropertyValue("--passage"));
    return t > 0 && t < 1;
  }));
  await checkToolbar(page, ".signals-lifecycle");
}

async function checkToolbar(page, selector) {
  const viewport = page.viewportSize();
  const sample = () => page.evaluate(async selector => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return {
      top: Math.round(document.querySelector(selector).getBoundingClientRect().top),
      scrollHeight: document.documentElement.scrollHeight,
      progress: [...document.querySelectorAll(".signals-lifecycle li")].map(el => el.style.getPropertyValue("--passage"))
    };
  }, selector);
  const before = await sample();
  await page.evaluate(() => {
    window.canvasResizes = 0;
    const observer = new MutationObserver(records => { window.canvasResizes += records.length; });
    document.querySelectorAll("canvas").forEach(canvas => observer.observe(canvas, { attributeFilter: ["width", "height"] }));
  });
  for (const height of [viewport.height + 64, viewport.height]) {
    await page.setViewportSize({ ...viewport, height });
    assert.deepEqual(await sample(), before, `Toolbar height shifted ${selector}.`);
  }
  assert.equal(await page.evaluate(() => window.canvasResizes), 0, `Toolbar height reset the canvas near ${selector}.`);
}

async function main() {
  const app = express().use(express.static(path.join(__dirname, "..", "dist")));
  const server = await new Promise(resolve => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  try {
    const baseURL = "http://127.0.0.1:" + server.address().port;
    for (const engine of [chromium, webkit]) {
      const browser = await engine.launch();
      try {
        for (const viewport of [{ width: 1280, height: 650 }, { width: 390, height: 710 }]) {
          const page = await browser.newPage({ baseURL, viewport });
          page.setDefaultTimeout(10000);
          const errors = [];
          page.on("pageerror", error => errors.push(error.message));
          await checkMotionOptIn(page);
          await checkWork(page);
          await checkLogs(page);
          await checkArticle(page);
          await checkInstruments(page);
          if (viewport.width === 390) await checkOrbitKeyboard(page);
          await checkPortfolioFlight(page);
          await checkWorkScreens(page);
          assert.deepEqual(errors, []);
          await page.close();
          console.log(engine.name(), viewport.width, "route motion passed");
        }
        const phone = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
        phone.setDefaultTimeout(10000);
        const errors = [];
        phone.on("pageerror", error => errors.push(error.message));
        await checkTouchScrolling(phone, engine);
        await checkPortfolioFlight(phone);
        await checkWorkScreens(phone);
        await checkLogsPreview(phone);
        assert.deepEqual(errors, []);
        await phone.close();
        console.log(engine.name(), "touch scrolling and mobile toolbar passed");
      } finally {
        await browser.close();
      }
    }
  } finally {
    server.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
