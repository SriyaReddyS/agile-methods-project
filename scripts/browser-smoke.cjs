const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadAnimals } = require("../server/animals");

const animals = loadAnimals();
const base = process.env.SITE_URL || "http://127.0.0.1:8000/";
const screenshots = process.env.SCREENSHOT_DIR;
const evidence = [];

async function open(page, route) {
    const response = await page.goto(new URL(route, base).href, { waitUntil: "load" });
    assert.equal(response.status(), 200, route);
    assert.ok(await page.evaluate(() =>
        document.documentElement.scrollWidth <= window.innerWidth
    ), route + " overflows the viewport");
}

async function checkImages(locator, count) {
    assert.equal(await locator.count(), count);
    const broken = await locator.evaluateAll(async images => {
        await Promise.all(images.map(async image => {
            image.loading = "eager";
            await image.decode().catch(() => {});
        }));
        return images.filter(image => !image.naturalWidth || !image.alt).map(image => image.src);
    });
    assert.deepEqual(broken, []);
}

async function capture(page, name) {
    if (screenshots) await page.screenshot({ path: path.join(screenshots, name + ".png") });
}

// Stand-in OpenStreetMap tile so tests don't depend on (or load) the real tile server.
const BLANK_TILE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");

async function checkViewport(browser, viewport) {
    const page = await browser.newPage({ viewport });
    await page.route("https://tile.openstreetmap.org/**", route =>
        route.fulfill({ status: 200, contentType: "image/png", body: BLANK_TILE }));
    page.setDefaultTimeout(12000);
    const problems = [];
    page.on("pageerror", error => problems.push(error.message));
    page.on("console", message => {
        if (message.type() === "error") problems.push(message.text() + " " + message.location().url);
    });
    page.on("response", response => {
        if (response.status() >= 400) problems.push(response.status() + " " + response.url());
    });
    try {
        await open(page, "index.html");
        assert.equal(await page.locator("[data-home-animals] .animal-card").count(), 6);

        // Help Animals Near You: involvement filter, Pittsburgh-only ZIP, nearest-first sort.
        const orgCards = page.locator("#organization-grid .organization-card");
        const orgs = await page.evaluate(() => ORGANIZATIONS);
        assert.equal(await orgCards.count(), orgs.length);
        const zip = page.locator("#organization-zip");
        const radius = page.locator("#organization-distance");
        for (const key of ["volunteer", "foster", "donate"]) {
            const box = page.locator(`input[name="organization-involvement"][value="${key}"]`);
            await box.check();
            assert.deepEqual(await orgCards.locator("h3").allTextContents(),
                orgs.filter(o => o.involvement[key]).map(o => o.name), key);
            await box.uncheck();
        }
        // Map pins match the listed organizations that have coordinates.
        const pins = page.locator("#organization-map .organization-pin--org");
        const mappable = list => list.filter(o => typeof o.latitude === "number").length;
        await page.locator("#organization-map .leaflet-tile-pane").waitFor({ state: "attached" });
        assert.equal(await pins.count(), mappable(orgs));
        assert.match(await page.locator("#organization-map-status").textContent(), /in the list only/);
        await page.locator('input[name="organization-involvement"][value="foster"]').check();
        assert.equal(await pins.count(), mappable(orgs.filter(o => o.involvement.foster)));
        await page.locator('input[name="organization-involvement"][value="foster"]').uncheck();
        assert.ok((await page.locator("#organization-map .leaflet-control-attribution").textContent()).includes("OpenStreetMap"));

        await zip.fill("15213");
        assert.equal(await page.locator("#organization-map .organization-pin--you").count(), 1);
        // Popup button jumps to and focuses the matching card.
        await pins.first().click();
        await page.locator(".organization-popup-button").click();
        assert.match(await page.evaluate(() => document.activeElement.id), /^org-card-/);
        const distances = await orgCards.locator(".organization-distance").allTextContents();
        assert.ok(distances.length > 0, "ZIP with Any Distance shows distances");
        const miles = distances.map(text => parseFloat(text));
        assert.deepEqual(miles, [...miles].sort((a, b) => a - b), "nearest first");
        await radius.selectOption("5");
        assert.ok((await orgCards.count()) < orgs.length, "5-mile radius narrows results");
        await zip.fill("10001");
        assert.match(await page.locator("#organization-grid .organization-empty").textContent(), /Pittsburgh-area/);
        await page.locator("#reset-organization-filters").click();
        assert.equal(await orgCards.count(), orgs.length);
        assert.equal(await page.locator("#organization-map .organization-pin--you").count(), 0);
        assert.equal(await zip.inputValue(), "");

        const menu = page.getByRole("button", { name: "Toggle navigation" });
        if (await menu.isVisible()) {
            await menu.click();
            assert.equal(await menu.getAttribute("aria-expanded"), "true");
        }

        await page.getByRole("navigation", { name: "Main navigation" })
            .getByRole("link", { name: "Explore Animals" }).click();
        await page.waitForURL("**/animals.html");
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
        const cards = page.locator(".animal-card");
        assert.equal(await cards.count(), 50);
        assert.equal(await page.locator(".animal-card-placeholder").count(), 0);
        await checkImages(cards.locator("img"), 50);
        const links = cards.locator(".animal-card-link");
        const routes = await links.evaluateAll(nodes => nodes.map(node => node.getAttribute("href")));
        assert.deepEqual(routes, animals.map(a => "animal.html?id=" + a.id));
        await capture(page, "directory-" + viewport.width);
        if (screenshots && viewport.width === 390) {
            await cards.first().scrollIntoViewIfNeeded();
            await capture(page, "directory-cards-390");
            await page.evaluate(() => window.scrollTo(0, 0));
        }

        const search = page.locator("#animal-search-input");
        const status = page.locator("#status-filter");
        const habitat = page.locator("#habitat-filter");
        const reset = page.locator("#reset-filters");
        await search.fill("  whale  ");
        assert.deepEqual(await cards.locator("h3").allTextContents(),
            animals.filter(a => a.commonName.toLowerCase().includes("whale")).map(a => a.commonName));
        await status.selectOption("Endangered");
        assert.deepEqual(await cards.locator("h3").allTextContents(), ["Blue Whale", "Whale Shark"]);
        await search.fill("no such animal");
        assert.equal(await cards.count(), 0);
        assert.equal(await page.locator(".animal-cards-message").textContent(), "No animals to show yet.");
        await page.locator("#clear-animal-search").click();
        assert.equal(await search.inputValue(), "");
        assert.equal(await status.inputValue(), "Endangered");
        await reset.click();

        for (const label of ["Critically Endangered", "Endangered", "Vulnerable", "Near Threatened", "Least Concern"]) {
            await status.selectOption(label);
            assert.deepEqual(await cards.locator("h3").allTextContents(),
                animals.filter(a => a.status.label === label).map(a => a.commonName));
        }
        await reset.click();

        const habitatTags = await habitat.locator("option").evaluateAll(nodes =>
            nodes.map(node => node.value).filter(value => value !== "all"));
        assert.ok(animals.every(a => a.habitat.filters.some(tag => habitatTags.includes(tag))),
            "every animal is reachable by a habitat option");
        for (const tag of habitatTags) {
            await habitat.selectOption(tag);
            assert.deepEqual(await cards.locator("h3").allTextContents(),
                animals.filter(a => a.habitat.filters?.includes(tag)).map(a => a.commonName));
        }
        await reset.click();

        const region = page.locator("#region-filter");
        const regionKeys = await region.locator("option").evaluateAll(nodes =>
            nodes.map(node => node.value).filter(value => value !== "all"));
        assert.ok(regionKeys.length > 0, "region options rendered");
        assert.ok(animals.every(a => a.range.regions.some(r => regionKeys.includes(r))),
            "every animal is reachable by a region option");
        for (const key of regionKeys) {
            await region.selectOption(key);
            assert.deepEqual(await cards.locator("h3").allTextContents(),
                animals.filter(a => a.range.regions.includes(key)).map(a => a.commonName), key);
        }
        await reset.click();
        assert.equal(await region.inputValue(), "all");
        await habitat.selectOption("marine");
        assert.equal(await cards.getByRole("heading", { name: "Blue Whale", exact: true }).count(), 1);
        await reset.click();
        assert.equal(await cards.count(), 50);

        const externalLinks = new Set();
        await links.first().click();
        for (const [index, route] of routes.entries()) {
            const animal = animals[index];
            if (index === 0) {
                await page.waitForURL("**/" + route);
            } else {
                await open(page, route);
            }
            assert.equal(await page.locator("main h1").textContent(), animal.commonName);
            assert.equal(await page.locator(".scientific-name").textContent(), animal.scientificName);
            assert.equal(await page.locator(".status-code").textContent(), animal.status.code);
            assert.equal(await page.getByRole("heading", { name: "How You Can Help in Pittsburgh" }).count(), 1);
            assert.equal(await page.locator(".local-action-card").count(), (animal.localActions || animal.protectionActions).length);
            await checkImages(page.locator(".profile-header img"), 1);
            const sources = await page.locator(".source-list a").evaluateAll(nodes => nodes.map(node => node.getAttribute("href")));
            assert.deepEqual(sources, animal.sources.map(source => source.url));
            for (const link of await page.locator("main a[href^='https://']").evaluateAll(nodes => nodes.map(node => node.href))) {
                externalLinks.add(link);
            }

            const pagination = page.getByRole("navigation", { name: "Animal profile navigation" });
            const expected = [...routes.slice(Math.max(0, index - 1), index), "animals.html", ...routes.slice(index + 1, index + 2)];
            const actual = await pagination.getByRole("link").evaluateAll(nodes => nodes.map(node => node.getAttribute("href")));
            assert.deepEqual(actual, expected);
            assert.deepEqual(await page.locator(".profile-regions a").evaluateAll(nodes => nodes.map(node => node.getAttribute("href"))),
                animal.range.regions.map(r => "animals.html?region=" + r), animal.id + " region links");
            if (animal.id === "african-savanna-elephant") await capture(page, "profile-" + viewport.width);
        }

        // Region link on a profile opens the directory already filtered to that region.
        await page.locator(".profile-regions a").first().click();
        await page.waitForURL("**/animals.html?region=" + animals.at(-1).range.regions[0]);
        assert.equal(await page.locator("#region-filter").inputValue(), animals.at(-1).range.regions[0]);
        assert.deepEqual(await page.locator(".animal-card h3").allTextContents(),
            animals.filter(a => a.range.regions.includes(animals.at(-1).range.regions[0])).map(a => a.commonName));
        await page.goBack();

        await page.getByRole("link", { name: "Previous Animal" }).click();
        await page.waitForURL("**/" + routes.at(-2));
        await page.getByRole("link", { name: "Next Animal" }).click();
        await page.waitForURL("**/" + routes.at(-1));
        await page.getByRole("link", { name: "All Animals" }).click();
        await page.waitForURL("**/animals.html");
        assert.equal(await cards.count(), 50);
        if (await menu.isVisible()) await menu.click();
        await page.getByRole("navigation", { name: "Main navigation" })
            .getByRole("link", { name: "About Us" }).click();
        await page.waitForURL("**/index.html#about");
        assert.ok(await page.locator("#about").isVisible());

        assert.deepEqual(problems, []);
        evidence.push({ viewport, cards: routes.length, details: routes.length, externalLinks: [...externalLinks].sort(), problems });
        console.log("PASS " + viewport.width + "x" + viewport.height + " | 50 cards, 50 details, images, filters and navigation | " + externalLinks.size + " distinct external links");
    } finally {
        await page.close();
    }
}

(async () => {
    if (screenshots) fs.mkdirSync(screenshots, { recursive: true });
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    try {
        console.log("Chromium " + browser.version());
        for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
            await checkViewport(browser, viewport);
        }

        // If Leaflet can't load, the map shows a message and the list still works.
        const offline = await browser.newPage();
        await offline.route("https://cdnjs.cloudflare.com/**", route => route.abort());
        await offline.goto(new URL("index.html", base).href, { waitUntil: "load" });
        assert.match(await offline.locator("#organization-map .organization-map-fallback").textContent(), /Map unavailable/);
        assert.ok(await offline.locator("#organization-grid .organization-card").count() > 0);
        await offline.close();
        console.log("PASS map fallback when Leaflet is blocked");
        // Trend section: rendered from conservation-trends.js, hidden when a species has none.
        // TEST FIXTURE ONLY (not real IUCN data): served in place of the real file.
        const trendPage = await browser.newPage();
        await trendPage.route("**/conservation-trends.js", route => route.fulfill({
            contentType: "text/javascript",
            body: 'const CONSERVATION_TRENDS = {"amur-leopard": {"population": "Decreasing", "assessed": 2000, ' +
                '"history": [{"year": 1990, "code": "E", "label": "Endangered (pre-1994 category)"}, ' +
                '{"year": 2000, "code": "CR", "label": "Critically Endangered"}], ' +
                '"sourceId": "' + animals[0].status.sources[0] + '", "retrieved": "2000-01-01"}};'
        }));
        await trendPage.goto(new URL("animal.html?id=" + animals[0].id, base).href, { waitUntil: "load" });
        assert.equal(await trendPage.locator(".trend-badge").textContent(), "Decreasing");
        assert.equal(await trendPage.locator(".trend-history li").count(), 2);
        assert.equal(await trendPage.locator(".profile-trend .citation a").count(), 1);
        await trendPage.goto(new URL("animal.html?id=" + animals[1].id, base).href, { waitUntil: "load" });
        assert.equal(await trendPage.locator(".profile-trend").count(), 0);
        await trendPage.close();
        console.log("PASS trend section renders from data and is hidden without it");

        if (process.env.BROWSER_EVIDENCE) fs.writeFileSync(process.env.BROWSER_EVIDENCE, JSON.stringify(evidence, null, 2) + "\n");
    } finally {
        await browser.close();
    }
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
