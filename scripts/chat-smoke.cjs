/* Run against the mock chat server:
 *   CHATBOT_MODE=mock PORT=8001 node server/server.js &
 *   SITE_URL=http://127.0.0.1:8001/ node scripts/chat-smoke.cjs
 * Checks that a conversation is saved for the tab (sessionStorage),
 * follows the visitor to another page, and is cleared by "New chat".
 */
const { chromium } = require("playwright");
const assert = require("node:assert/strict");

const base = process.env.SITE_URL || "http://127.0.0.1:8001/";

(async () => {
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const problems = [];
    page.on("pageerror", error => problems.push(error.message));

    const userMessages = () => page.locator(".chatbot-message--user").allTextContents();
    const assistantCount = () => page.locator(".chatbot-message--assistant:not(.chatbot-message--loading)").count();

    try {
        // Ask on the directory page.
        await page.goto(new URL("animals.html", base).href);
        await page.getByRole("button", { name: "Ask Wildlife Guardian" }).click();
        await page.locator("#chatbot-input").fill("What threatens the tiger?");
        await page.locator(".chatbot-send").click();
        await page.locator(".chatbot-sources a").first().waitFor();
        assert.deepEqual(await userMessages(), ["What threatens the tiger?"]);

        // Moving to another species' profile keeps the conversation.
        await page.goto(new URL("animal.html?id=amur-leopard", base).href);
        await page.getByRole("button", { name: "Ask Wildlife Guardian" }).click();
        assert.deepEqual(await userMessages(), ["What threatens the tiger?"]);
        assert.equal(await assistantCount(), 2, "intro + restored answer");
        assert.match(await page.locator(".chatbot-message--note").textContent(), /Amur Leopard/);
        assert.equal(await page.locator(".chatbot-context").textContent(), "Asking about: Amur Leopard");
        // Restored source links all come from species records.
        const known = await page.evaluate(() => ANIMALS.flatMap(a => a.sources.map(s => s.url)));
        for (const href of await page.locator(".chatbot-sources a").evaluateAll(n => n.map(a => a.href))) {
            assert.ok(known.includes(href), "unknown source " + href);
        }

        // A follow-up is sent with the saved history.
        const request = page.waitForRequest(req => req.url().endsWith("/api/chat"));
        await page.locator("#chatbot-input").fill("How can people help?");
        await page.locator(".chatbot-send").click();
        const body = JSON.parse((await request).postData());
        assert.equal(body.speciesId, "amur-leopard");
        assert.equal(body.messages[0].content, "What threatens the tiger?");
        await page.waitForFunction(() => document.querySelectorAll(".chatbot-message--user").length === 2 &&
            !document.querySelector(".chatbot-message--loading"));

        // Tampered storage cannot inject links.
        await page.evaluate(() => {
            const saved = JSON.parse(sessionStorage.getItem("wg-chat-v1"));
            saved.turns[0].result.sources.push({ url: "https://evil.example/", title: "bad" });
            sessionStorage.setItem("wg-chat-v1", JSON.stringify(saved));
        });
        await page.reload();
        assert.equal(await page.locator(".chatbot-sources a[href='https://evil.example/']").count(), 0);

        // "New chat" clears the saved conversation.
        await page.getByRole("button", { name: "Ask Wildlife Guardian" }).click();
        await page.getByRole("button", { name: "Start a new chat" }).click();
        assert.equal(await page.evaluate(() => sessionStorage.getItem("wg-chat-v1")), null);
        await page.reload();
        assert.deepEqual(await userMessages(), []);

        // Blocked storage: chat still works.
        await page.addInitScript(() => {
            Object.defineProperty(window, "sessionStorage", { get() { throw new Error("blocked"); } });
        });
        await page.goto(new URL("index.html", base).href);
        await page.getByRole("button", { name: "Ask Wildlife Guardian" }).click();
        await page.locator("#chatbot-input").fill("Where does the red panda live?");
        await page.locator(".chatbot-send").click();
        await page.waitForFunction(() => !document.querySelector(".chatbot-message--loading") &&
            document.querySelectorAll(".chatbot-message--user").length === 1);
        assert.equal(await page.locator(".chatbot-message--error").count(), 0);

        assert.deepEqual(problems, []);
        console.log("PASS chat history: saved across pages, sanitized on restore, cleared by New chat, works without storage");
    } finally {
        await browser.close();
    }
})().catch(error => {
    console.error(error);
    process.exit(1);
});
