// Optional browser QA: use an installed Playwright or set PLAYWRIGHT_MODULE to its index.mjs.
// This is a development-only check, not a runtime website dependency.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import data from '../jsQuestionData.mjs';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
await server.listen();
const address = server.httpServer.address();
const url = `http://127.0.0.1:${address.port}`;
let browser;
try {
    browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_CHANNEL ? { channel: process.env.BROWSER_CHANNEL } : {}) });
    const page = await browser.newPage();
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.goto(url);
    let count = 0;
    for (const topic of data) for (const q of topic.hard) {
        if (q[4].runtime !== 'browser') continue;
        const actual = await page.evaluate(code => {
            const messages = [];
            // Each fixture uses detached nodes and an isolated lexical scope.
            new Function('console', code)({ log: (...args) => messages.push(args.map(String).join(' ')) });
            return messages.join('\n');
        }, q[3]);
        assert.equal(actual, q[1][q[2][0]], `${topic.slug}/${q[4].skill}`);
        count++;
    }
    assert.equal(count, 8);
    console.log(`Verified ${count} DOM/event Hard examples in Chromium.`);

    assert.deepEqual(pageErrors, []);
} finally {
    await browser?.close();
    await server.close();
}
