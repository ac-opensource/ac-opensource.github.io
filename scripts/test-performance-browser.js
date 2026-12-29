const assert = require("node:assert/strict");
const path = require("node:path");
const express = require("express");
const { chromium } = require("playwright");

async function main() {
  const app = express();
  app.use(express.static(path.join(__dirname, "..", "dist")));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => {
      const request = window.requestAnimationFrame.bind(window);
      const cancel = window.cancelAnimationFrame.bind(window);
      const pending = new Set();
      window.idleProbe = { calls: 0, pending };
      window.requestAnimationFrame = (callback) => {
        const isIdle = callback.name === "runIdleRotation";
        const id = request((time) => {
          pending.delete(id);
          if (isIdle) window.idleProbe.calls++;
          callback(time);
        });
        if (isIdle) pending.add(id);
        return id;
      };
      window.cancelAnimationFrame = (id) => { pending.delete(id); cancel(id); };
    });
    await page.goto(`${baseUrl}/about.html`);
    const motion = (state) => page.waitForFunction((expected) =>
      document.querySelector("[data-stellar-spectrum]")?.dataset.treeMotion === expected, state);
    const idle = () => motion("idle-rotation");
    async function stopped(label) {
      await page.waitForTimeout(100);
      const before = await page.evaluate(() => window.idleProbe.calls);
      await page.waitForTimeout(350);
      const result = await page.evaluate(() => ({ calls: window.idleProbe.calls, pending: window.idleProbe.pending.size }));
      assert.equal(result.calls - before, 0, `${label}: inactive About animation still executes callbacks`);
      assert.equal(result.pending, 0, `${label}: an idle callback remains queued`);
    }
    await idle();
    const toggle = page.locator("[data-tree-motion-toggle]");
    await toggle.click();
    await stopped("manual pause");
    await toggle.click();
    await idle();
    assert.equal(await page.evaluate(() => window.idleProbe.pending.size), 1);

    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await motion("paused");
    await stopped("offscreen");
    await page.evaluate(() => window.scrollTo(0, 0));
    await idle();

    // Keyboard activation avoids depending on the animated node's screen position.
    const node = page.locator("button[data-node-id]:visible").first();
    await node.focus();
    await stopped("focused node");
    await node.press("Enter");
    await page.locator("[data-stellar-readout]").waitFor({ state: "visible" });
    await stopped("open evidence popup");
    await page.keyboard.press("Escape");
    await toggle.focus();
    await page.mouse.move(0, 0);
    await idle();

    const canvas = await page.locator(".stellar-tree__canvas").elementHandle();
    await node.press("Enter");
    await page.locator("[data-stellar-readout]").waitFor({ state: "visible" });
    const drag = await page.evaluate(() => {
      const box = document.querySelector(".stellar-tree__viewport").getBoundingClientRect();
      for (let y = Math.ceil(box.top + 32); y < box.bottom - 32; y += 12) {
        for (let x = Math.ceil(box.left + 16); x < box.right - 80; x += 12) {
          if (document.elementFromPoint(x, y)?.matches(".stellar-tree__canvas")) {
            return { x, y, yaw: Number(document.querySelector("[data-stellar-spectrum]").dataset.treeYaw) };
          }
        }
      }
    });
    assert(drag, "No exposed nebula surface for a drag");
    await page.mouse.move(drag.x, drag.y);
    await page.mouse.down();
    await page.mouse.move(drag.x + 64, drag.y, { steps: 5 });
    await page.mouse.up();
    await page.mouse.move(0, 0);
    assert(await canvas.evaluate(element => element.isConnected), "Closing a selection replaced the drag surface");
    assert(await page.locator("[data-stellar-readout]").isHidden());
    const yaw = Number(await page.locator("[data-stellar-spectrum]").getAttribute("data-tree-yaw"));
    assert(Math.abs(yaw - drag.yaw) > 0.3, "The first drag after inspecting a signal was lost");
    await idle();

    await page.locator(".stellar-tree__root").focus();
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector("[data-stellar-spectrum]").dataset.sourceIndex === "open");
    await stopped("sources panel");
    const sources = page.locator("#profile-map-evidence");
    const sourceBody = sources.locator(".profile-map-evidence__body");
    assert(await sourceBody.evaluate(body => body.scrollWidth <= body.clientWidth + 1), "Source descriptions are offscreen");
    const filter = sources.getByRole("searchbox", { name: "Filter sources" });
    await filter.fill("surfaces mystc");
    assert.deepEqual(await sources.locator("tbody tr:visible th").allTextContents(), ["Android"]);
    await filter.fill("zznomatch");
    assert.equal(await sources.locator("tbody tr:visible").count(), 0);
    assert(await sources.getByText(/No matches/).isVisible());
    await sources.getByRole("button", { name: "Clear source filter" }).click();
    assert.equal(await sources.locator("tbody tr:visible").count(), 31);
    assert(await filter.evaluate(field => field === document.activeElement));
    await filter.fill("android");
    await page.emulateMedia({ media: "print" });
    assert.equal(await sources.locator("tbody tr:visible").count(), 31);
    await page.emulateMedia({ media: "screen" });
    await filter.press("Escape");
    assert.equal(await filter.inputValue(), "");
    assert(await sources.isVisible());
    await page.keyboard.press("Escape");
    assert(await sources.isHidden());
    assert(await page.locator(".stellar-tree__root").evaluate(root => root === document.activeElement));
    await idle();

    await page.emulateMedia({ reducedMotion: "reduce" });
    await motion("reduced");
    await stopped("reduced motion");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await idle();
    await toggle.click();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await stopped("manual pause after motion preference changes");
    await toggle.click();
    await idle();
    assert.deepEqual(errors, []);
    await page.close();

    const fallback = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
    await fallback.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type.startsWith("webgl") ? null : getContext.call(this, type, ...args);
      };
    });
    await fallback.goto(`${baseUrl}/about.html`);
    await fallback.locator('[data-tree-material="butterfly-still"]').waitFor();
    assert.equal(await fallback.locator("button[data-node-id]").count(), 31);
    assert.equal(await fallback.locator("button[data-band-trigger]").count(), 8);
    await fallback.locator('[data-tree-projection="top"]').click();
    await fallback.locator('[data-tree-projection="top"][aria-pressed="true"]').waitFor();
    for (const width of [1280, 390]) {
      await fallback.setViewportSize({ width, height: 940 });
      await fallback.locator("#profile-map").evaluate(map => map.scrollIntoView({ behavior: "instant" }));
      await fallback.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const missed = await fallback.evaluate(() => {
        const labels = document.querySelectorAll(".stellar-tree__branch-label, .stellar-tree__root, .stellar-tree__signal, .stellar-tree__signal .stellar-spectrum__node-label");
        return [...labels].filter(label => {
          const { x, y, width, height } = label.getBoundingClientRect();
          const target = document.elementFromPoint(x + width / 2, y + height / 2);
          return target?.closest("button") !== label.closest("button");
        }).map(label => label.textContent);
      });
      assert.deepEqual(missed, [], `Another target covers these controls or labels at ${width}px: ${missed.join(", ")}`);
    }
    await fallback.locator('[data-band-trigger="engineering:languages"]').click();
    assert.equal(new URL(fallback.url()).searchParams.get("band"), "engineering:languages");
    assert.equal(new URL(fallback.url()).searchParams.get("node"), null);
    await fallback.keyboard.press("Escape");
    await fallback.locator('[data-node-id="fitness"]').click();
    const tableLink = fallback.locator(".stellar-spectrum__table-link");
    await tableLink.click();
    await fallback.locator("#profile-map-evidence-fitness:focus").waitFor();
    assert(await fallback.locator("[data-stellar-readout]").isHidden(), "The topic popup covers its sources");
    assert(await fallback.locator(".profile-map-evidence__body").evaluate(body => {
      const rect = body.getBoundingClientRect();
      return [...body.querySelectorAll("tbody a")].every(link => {
        const box = link.getBoundingClientRect();
        return box.width > 0 && box.height >= 44 && box.left >= rect.left && box.right <= rect.right;
      });
    }), "Mobile source links must fit and be easy to tap");
    await fallback.locator("#profile-map-evidence summary").click();
    assert(await tableLink.evaluate(link => link === document.activeElement));
    await fallback.close();

    const staticProfile = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    await staticProfile.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
    await staticProfile.goto(`${baseUrl}/about.html#experience-candyspace`);
    await staticProfile.locator("#profile-map-evidence summary").click({ timeout: 5000 });
    assert.equal(await staticProfile.locator("#profile-map-evidence tbody tr:visible").count(), 31);
    assert(await staticProfile.locator(".profile-map-evidence__table-wrap").evaluate(wrap => wrap.scrollWidth <= wrap.clientWidth + 1));
    assert(await staticProfile.locator("#stellar-spectrum-panel").isHidden(), "Failed canvas left a blank map in the profile.");
    await staticProfile.close();

    const resume = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
    const requests = [];
    resume.on("request", (request) => requests.push(new URL(request.url()).pathname));
    await resume.goto(`${baseUrl}/resume.html`);
    await resume.waitForFunction(() => window.prepareUniverseRemnantArtwork().ready);
    const artwork = await resume.evaluate(() => {
      const { image, pixels, palette } = window.prepareUniverseRemnantArtwork();
      return { width: image.naturalWidth, pixels: pixels.length, colors: palette.length };
    });
    assert(artwork.width <= 512 && artwork.pixels && artwork.colors, "Navigation needs a compact texture and a populated fallback palette.");
    assert(!requests.includes("/assets/images/work/supernova-remnant.jpg"), "Résumé downloaded the full Work artwork.");
    const logos = await resume.locator(".resume-logo").evaluateAll(async (images) => {
      await Promise.all(images.map((image) => {
        image.loading = "eager";
        return image.decode();
      }));
      return images.filter(image => !image.currentSrc.endsWith(".svg")).map(image => ({
        width: image.naturalWidth,
        required: image.clientWidth * devicePixelRatio
      }));
    });
    assert(logos.length && logos.every(logo => logo.width >= logo.required && logo.width <= 144), "Use sharp, display-sized résumé logos.");
    await resume.goto(`${baseUrl}/work.html`);
    const hero = await resume.locator(".work-nova__image").evaluate(async image => {
      await image.decode();
      return image.naturalWidth;
    });
    assert.equal(hero, 1254, "The Work hero retains the full-resolution image.");
    const previews = await resume.locator('[data-portfolio-entry] img:not([src$=".svg"], [src*="/ic_"])')
      .evaluateAll(images => Promise.all(images.map(async image => {
        const source = new Image();
        source.src = image.src;
        await source.decode();
        return {
          src: image.getAttribute("src"),
          declared: [Number(image.getAttribute("width")), Number(image.getAttribute("height"))],
          actual: [source.naturalWidth, source.naturalHeight]
        };
      })));
    assert(previews.length, "Work has no project previews.");
    for (const image of previews) assert.deepEqual(image.declared, image.actual, image.src);
    await resume.close();

    for (const profile of [
      { viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 },
      { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 },
      { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 }
    ]) {
      const archive = await browser.newPage({ ...profile, javaScriptEnabled: false, reducedMotion: "reduce" });
      await archive.goto(`${baseUrl}/blog/`);
      for (const base of ["new-zealand-aurora", "photography-misty-mountains"]) {
        const image = archive.locator(`.galaxy-entry img[src*="${base}"]`).first();
        await image.scrollIntoViewIfNeeded();
        await image.evaluate((element) => element.decode());
        const expectedWidth = profile.deviceScaleFactor === 3 ? 1600 : 800;
        const current = await image.evaluate((element) => element.currentSrc);
        assert(current.endsWith(`${base}-${expectedWidth}.jpg`), `${base}: unexpected candidate ${current}`);
      }
      assert(await archive.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Logs overflowed the viewport");
      await archive.close();
    }
    console.log("Performance browser checks passed: About inactive callbacks, compact navigation artwork, full-size Work hero, résumé logos, Logs responsive image selection at desktop/mobile DPR 1/2/3, and no-JavaScript fallback.");
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
