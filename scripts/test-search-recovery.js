const assert = require("node:assert/strict");
const path = require("node:path");
const express = require("express");
const { chromium } = require("playwright");

async function checkPublishedSearch(browser, origin) {
  const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const input = page.locator("[data-evidence-search-input]");
  const links = page.locator(".evidence-result h3 a");
  const hrefs = () => links.evaluateAll(nodes => nodes.map(node => node.getAttribute("href")));
  const search = async query => {
    await input.fill(query);
    await input.press("Enter");
    await page.waitForFunction(() => document.activeElement.id === "results-title");
    return hrefs();
  };

  await page.goto(origin + "/search.html");
  const resume = await search("resume");
  assert.equal(resume[0], "/resume.html#resume-name");
  assert.deepEqual(await search("résumé"), resume);
  assert.deepEqual(await search("re\u0301sume\u0301"), resume);
  assert.equal(await page.locator(".evidence-result").first().locator("mark").first().textContent(), "Résumé");

  const rust = await search("Rust + UniFFI");
  assert(rust.some(href => href.startsWith("/blog/2026-04-07-one-rust-core")));
  assert.deepEqual(await search("Rust+UniFFI"), rust);
  assert(rust.includes("/about.html?node=rust-uniffi#profile-map"));
  assert((await search("iPARA Technologies and Solutions")).includes("/resume.html#experience-ipara"));
  assert((await search("YOYO")).includes("/resume.html#experience-yoyo"));
  const itvx = await search("ITVX");
  assert(!itvx.some(href => /#(?:prev|next)-title$/.test(href)));
  assert(itvx.includes("/work.html#project-itvx"));
  assert(itvx.includes("/resume.html#experience-candyspace"));
  assert(itvx.includes("/about.html#experience-candyspace"));
  await page.locator('[data-scope="work"]').click();
  const work = await hrefs();
  assert(work.length && work.length < itvx.length);
  assert(work.every(href => href.startsWith("/work.html#") || href.startsWith("/blog/case-study-")));
  assert.equal(new URL(page.url()).searchParams.get("scope"), "work");
  await page.reload();
  await links.first().waitFor();
  assert.deepEqual(await hrefs(), work);
  await page.goBack();
  await page.locator('[data-scope="all"][aria-pressed="true"]').waitFor();
  assert.deepEqual(await hrefs(), itvx);
  await page.goForward();
  await page.locator('[data-scope="work"][aria-pressed="true"]').waitFor();
  assert.deepEqual(await hrefs(), work);
  await page.locator("[data-search-edit]").click();
  assert.deepEqual(await input.evaluate(el => [el === document.activeElement, el.selectionStart, el.selectionEnd]), [true, 0, 4]);
  const android = await search("Android");
  assert.equal(new URL(page.url()).searchParams.has("scope"), false);
  assert(android.includes("/about.html?node=android#profile-map"));
  assert(android.includes("/resume.html#skills-android"));
  assert(android.filter(href => href.startsWith("/work.html#project-")).length > 1);

  await search("x".repeat(160));
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(await links.count(), 0);
  await input.fill("");
  assert.equal(new URL(page.url()).searchParams.has("q"), false);
  assert.equal(await page.locator("[data-search-navigation]").getAttribute("data-search-phase"), "idle");

  await search("ITVX");
  let releaseMap;
  const delayedMap = new Promise(resolve => { releaseMap = resolve; });
  await page.route("**/assets/data/profile-map.json", async route => {
    await delayedMap;
    await route.continue();
  });
  await page.locator('a[href="/about.html#experience-candyspace"]').click();
  await page.waitForURL("**/about.html#experience-candyspace");
  const role = page.locator("#experience-candyspace");
  const before = await role.boundingBox();
  releaseMap();
  await page.locator(".stellar-spectrum--enhanced").waitFor();
  const after = await role.boundingBox();
  const header = await page.locator("#site-topbar").boundingBox();
  assert(after.y >= header.y + header.height && after.y < 844);
  assert(Math.abs(before.y - after.y) < 2, "Profile enhancement moved the linked career entry");
  await page.goBack();
  await links.first().waitFor();
  await search("Littlepay");
  assert.equal(await page.locator("[data-search-readout]").textContent(), "1 MATCH");
  await page.locator('a[href="/work.html#project-littlepay"] .evidence-result__arrow').click();
  await page.waitForURL("**/work.html#project-littlepay");
  await page.waitForFunction(() => {
    const target = document.querySelector("#project-littlepay").getBoundingClientRect();
    return target.top >= document.querySelector("#site-topbar").getBoundingClientRect().bottom - 1
      && target.top < innerHeight;
  });
  assert(await page.locator("#more-work").evaluate(el => el.open));
  assert.deepEqual(errors, []);
  await page.close();
  console.log("PASS published search, accents, scoped history, result targets, clear and archive navigation");
}

async function main() {
  const app = express();
  app.use(express.static(path.resolve(__dirname, "..", process.env.SITE_ROOT || "dist")));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const origin = `http://127.0.0.1:${server.address().port}`;
    await checkPublishedSearch(browser, origin);
    const index = {
      version: 1,
      documents: [{
        url: "/work.html", title: "Android reliability", description: "Release evidence",
        type: "Portfolio", sections: [{ id: "android", title: "Android", text: "Android reliability evidence" }]
      }]
    };
    const draftPage = await browser.newPage({ reducedMotion: "reduce" });
    let initialRequest;
    await draftPage.route("**/assets/data/search-index.json", (route) => { initialRequest = route; });
    await draftPage.goto(`${origin}/search.html`);
    await draftPage.locator("[data-evidence-search-input]").fill("Android draft");
    await initialRequest.fulfill({ json: index });
    await draftPage.waitForFunction(() => document.querySelector("[data-search-navigation]").dataset.searchPhase === "idle");
    assert.equal(await draftPage.locator("[data-evidence-search-input]").inputValue(), "Android draft",
      "Loading the index must preserve text typed before submission");
    await draftPage.close();
    console.log("PASS search readiness preserves an unsubmitted draft");
    const stalled = await browser.newPage({ viewport: { width: 320, height: 568 }, reducedMotion: "reduce" });
    let stalledRequests = 0;
    await stalled.route("**/assets/data/search-index.json", route => {
      if (++stalledRequests > 1) return route.fulfill({ json: index });
    });
    await stalled.goto(`${origin}/search.html?q=Android`);
    const retrySearch = stalled.getByRole("button", { name: "Retry search" });
    await retrySearch.waitFor({ timeout: 11000 });
    assert.equal(await stalled.locator("[data-evidence-search-input]").inputValue(), "Android");
    await retrySearch.click();
    await stalled.locator('.evidence-result a[href="/work.html#android"]').waitFor({ timeout: 5000 });
    assert.equal(stalledRequests, 2);
    assert(await retrySearch.isHidden());
    await stalled.close();
    console.log("PASS stalled index times out and retries the requested query");
    for (const failure of ["network", "http", "format", "empty"]) {
      const page = await browser.newPage({ reducedMotion: "reduce" });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      let requests = 0;
      let pendingRequest;
      await page.route("**/assets/data/search-index.json", async (route) => {
        requests += 1;
        if (requests > 1) {
          pendingRequest = route;
          return;
        }
        if (failure === "network") await route.abort("failed");
        else if (failure === "empty") await route.fulfill({ json: { version: 1, documents: [] } });
        else await route.fulfill({ status: failure === "http" ? 503 : 200, json: { version: 0 } });
      });
      const phase = () => page.locator("[data-search-navigation]").getAttribute("data-search-phase");
      const submit = () => page.locator("[data-evidence-search-form]").evaluate((form) => form.requestSubmit());
      const waitForPhase = (value) => page.waitForFunction(
        (expected) => document.querySelector("[data-search-navigation]").dataset.searchPhase === expected,
        value, { timeout: 5000 }
      );
      await page.goto(`${origin}/search.html?q=unmatched`);
      await waitForPhase("error");
      await page.locator("[data-evidence-search-input]").fill("Android");
      const retry = page.waitForRequest("**/assets/data/search-index.json", { timeout: 5000 });
      await submit();
      await retry;
      for (let attempt = 0; attempt < 3; attempt += 1) await submit();
      assert.equal(requests, 2, `${failure}: submissions must share the pending request`);
      assert.equal(await phase(), "loading");
      // Retry failures remain recoverable, and the next query wins while loading.
      await pendingRequest.fulfill({ status: 503, body: "Unavailable" });
      await waitForPhase("error");
      const nextRetry = page.waitForRequest("**/assets/data/search-index.json", { timeout: 5000 });
      await page.locator("[data-search-suggestion]").first().click();
      await nextRetry;
      await page.evaluate(() => {
        history.pushState(null, "", "?q=reliability");
        dispatchEvent(new PopStateEvent("popstate"));
      });
      await pendingRequest.fulfill({ json: index });
      await waitForPhase("results");
      assert.equal(requests, 3);
      assert.equal(await page.locator("[data-evidence-search-input]").inputValue(), "reliability");
      assert.equal(await page.locator(".evidence-result").count(), 1);
      assert.equal(await page.locator(".evidence-result a").getAttribute("href"), "/work.html#android");
      await page.locator("[data-evidence-search-input]").fill("");
      await submit();
      assert.equal(await phase(), "idle");
      assert.equal(requests, 3, "A loaded index should be reused");
      assert.deepEqual(errors, []);
      await page.close();
      console.log(`PASS search recovery: ${failure}, retry failure, concurrent submissions, suggestion, history, index reuse`);
    }
  } finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
