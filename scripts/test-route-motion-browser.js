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
  await search.fill("unmatched-query-777777");
  await expectStars(0);
  await search.fill("");
  await expectStars(count);
  const entry = page.locator(".galaxy-entry").first();
  await entry.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.locator(".galaxy-entry.lm-current").first().waitFor();
  await page.locator("#galaxy-motion").click();
  await page.locator(".lm-stream").waitFor({ state: "hidden" });
  assert.equal(await page.locator(".galaxy-entry.lm-current").count(), 0);
  await page.locator("#galaxy-motion").click();
  await expectStars(count);
}

async function checkArticle(page) {
  await visit(page, "/blog/2026-04-07-one-rust-core-across-android-and-ios.html");
  const mobile = page.viewportSize().width <= 920;
  if (mobile) await page.locator("[data-trajectory-details] summary").click();
  const link = page.locator("[data-trajectory-link]:visible").nth(3);
  const id = await link.getAttribute("data-section-id");
  await link.click();
  await page.waitForFunction(async id => {
    const y = scrollY;
    await new Promise(requestAnimationFrame);
    const top = document.getElementById(id).getBoundingClientRect().top;
    const header = document.getElementById("site-topbar").getBoundingClientRect().bottom;
    return scrollY === y && location.hash === "#" + id && top >= header && top <= header + 52
      && document.querySelector("[data-article-debrief]").dataset.activeSection === id;
  }, id);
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
  await visit(page, "/contact.html");
  const satellite = page.locator(".satellite");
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
  const direction = await page.locator(".signals-receiver__dish").evaluate(el => getComputedStyle(el).transform);
  await scroll(page, 180);
  await page.waitForFunction(start => getComputedStyle(document.querySelector(".signals-receiver__dish")).transform !== start, direction);
  await visit(page, "/404.html");
  const probe = await page.locator(".lost-signal__probe").boundingBox();
  await page.locator(".lost-signal__routes a").last().focus();
  await page.waitForFunction(x => Math.abs(document.querySelector(".lost-signal__probe").getBoundingClientRect().left - x) > 10, probe.x);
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
          await checkWork(page);
          await checkLogs(page);
          await checkArticle(page);
          await checkInstruments(page);
          assert.deepEqual(errors, []);
          await page.close();
          console.log(engine.name(), viewport.width, "route motion passed");
        }
        const phone = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
        phone.setDefaultTimeout(10000);
        const errors = [];
        phone.on("pageerror", error => errors.push(error.message));
        await checkTouchScrolling(phone, engine);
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
