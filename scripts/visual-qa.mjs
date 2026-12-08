// Browser layout smoke test without adding a runtime dependency to the site.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';
import { ALGORITHM_VERSION } from '../soupEngine.mjs';
import { savedKey } from '../attemptPolicy.mjs';

const currentKey = (kind, technology) => JSON.stringify(savedKey(kind, technology, ALGORITHM_VERSION));
const chromePath = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const profile = await mkdtemp(join(tmpdir(), 'soup-chrome-'));
const shots = await mkdtemp(join(tmpdir(), 'soup-visual-'));
console.log(`Visual audit screenshots: ${shots}`);
const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
await server.listen();
const port = server.httpServer.address().port;
const browser = spawn(chromePath, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`,
], { stdio: 'ignore' });

let socket;
const pending = new Map();
let nextId = 1;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function readyPort() {
    for (let i = 0; i < 100; i++) {
        try { return Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); }
        catch { await pause(100); }
    }
    throw new Error('Chrome did not expose a debugging port');
}
function send(method, params = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        socket.send(JSON.stringify({ id, method, params }));
    });
}
async function evaluate(expression) {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
}
async function waitFor(selector) {
    for (let i = 0; i < 100; i++) {
        if (await evaluate(`Boolean(document.querySelector(${JSON.stringify(selector)}))`)) return;
        await pause(100);
    }
    throw new Error(`Missing ${selector}`);
}
async function click(selector) {
    assert.equal(await evaluate(`Boolean(document.querySelector(${JSON.stringify(selector)}))`), true, selector);
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
    await pause(150);
}
async function waitForAttemptWrites(technology) {
    await evaluate(`navigator.locks.request(${JSON.stringify('soup-attempt-' + technology)}, () => {})`);
    const key = currentKey('session', technology);
    if (await evaluate(`Boolean(JSON.parse(localStorage.getItem(${key}))?.completedAt)`)) await waitFor('.result-card');
}

async function verifyJavaScript(width, port) {
    const snapshot = `JSON.parse(localStorage.getItem(${currentKey('session', 'javascript')}))`;
    const submit = async () => {
        const code = await evaluate(`(() => {
            const state = ${snapshot};
            const question = state.queue[state.questionIndex];
            for (const input of document.querySelectorAll('input[name=answer]')) {
                if (input.checked !== question.correctIds.includes(input.value)) input.click();
            }
            document.querySelector('[data-action=answer]').click();
            return Boolean(question.code);
        })()`);
        await waitForAttemptWrites('javascript');
        return code;
    };
    await submit();
    const saved = await evaluate(snapshot);
    await click('[data-action=back]');
    assert.equal(await evaluate('document.querySelector("fieldset.options").disabled'), true);
    assert.equal(await evaluate('document.querySelector("[data-action=answer]").textContent'), 'Далі');
    await click('[data-action=answer]');
    await waitForAttemptWrites('javascript');
    assert.deepEqual((await evaluate(snapshot)).answers, saved.answers, 'revisiting a submitted question cannot change its evidence');
    const beforeReload = await evaluate(snapshot);
    await send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
    await waitFor('.hero');
    await click('[data-action=technologies]');
    await click('[data-tech=javascript]');
    await waitFor('[data-action=resume]');
    await click('[data-action=resume]');
    await waitFor('.question-card');
    assert.deepEqual(await evaluate(snapshot), beforeReload, 'resume preserves the issued JavaScript question');
    let sawCode = false;
    for (let issued = 1; issued < 89 && !await evaluate('Boolean(document.querySelector(".skill-report"))'); issued++) {
        if (!sawCode && await evaluate('Boolean(document.querySelector(".question-layout-code"))')) {
            await capture('javascript-code', width);
            sawCode = true;
        }
        await submit();
    }
    assert.ok(sawCode, 'JavaScript issued a question with code');
    const result = await evaluate(`JSON.parse(localStorage.getItem(${currentKey('result', 'javascript')}))`);
    assert.deepEqual([result.confirmedSkills, result.readyTopics, result.topics.length], [34, 17, 17]);
    await capture('javascript-result', width);
    const outcome = '[data-outcome="javascript/js-arrays/filter"]';
    const recheck = outcome + ' [data-mode=retention]';
    await click(outcome + ' summary');
    await click(recheck);
    await waitFor('.followup-heading');
    const first = await evaluate('document.querySelector(".followup-heading").textContent');
    await click('[data-action=followup-result]');
    await click(recheck);
    await waitFor('.followup-heading');
    assert.equal(await evaluate('document.querySelector(".followup-heading").textContent'), first, 'issued recheck resumes unchanged');
    await submitCorrectFollowup();
    await click(recheck);
    await waitFor('.followup-heading');
    await submitCorrectFollowup();
    await waitFor(outcome + ' .recheck-history');
    assert.equal(await evaluate(`document.querySelector(${JSON.stringify(outcome + ' > summary b')}).textContent`), 'Підтверджено');
    assert.deepEqual(await evaluate(`JSON.parse(localStorage.getItem(${currentKey('result', 'javascript')}))`), result);
    await capture('javascript-recheck', width);
}

async function verifyStaleDocument() {
    await evaluate(`(async () => {
        const frame = document.createElement('iframe');
        frame.hidden = true;
        frame.src = location.href;
        document.body.append(frame);
        const find = async (selector) => {
            for (let i = 0; i < 100; i++) {
                const element = frame.contentDocument?.querySelector(selector);
                if (element) return element;
                await new Promise(resolve => setTimeout(resolve, 20));
            }
            throw new Error('Missing in secondary document: ' + selector);
        };
        (await find('[data-action=technologies]')).click();
        (await find('[data-tech=css]')).click();
        (await find('[data-action=resume]')).click();
        const option = await find('input[name=answer]');
        document.querySelector('[data-action=answer]').click();
        await navigator.locks.request('soup-attempt-css', () => {});
        option.click();
        await navigator.locks.request('soup-attempt-css', () => {});
        const warning = await find('[data-storage-warning]');
        const count = JSON.parse(localStorage.getItem(${currentKey('session', 'css')})).answers.length;
        if (count !== 1 || !warning.textContent.includes('іншій вкладці')) throw new Error('Stale draft was not rejected');
        frame.remove();
    })()`);
}
async function submitCorrectFollowup() {
    await evaluate(`(() => {
        const answers = [...document.querySelectorAll('input[name=answer]')];
        const records = Object.keys(localStorage).flatMap((key) => {
            if (key.includes('-followup-')) return [JSON.parse(localStorage.getItem(key))];
            if (key.includes('-rechecks-')) return JSON.parse(localStorage.getItem(key)).flatMap((round) => round.items);
            return [];
        });
        const record = records.find(({ question, response }) =>
            !response && question.options.some(({ id }) => answers.some((input) => input.value === id)));
        if (!record) throw new Error('Pending follow-up snapshot not found');
        for (const id of record.question.correctIds) answers.find((input) => input.value === id).click();
        document.querySelector('[data-action=answer-followup]').click();
    })()`);
    await waitFor('.skill-report');
}
async function verifyPractice(width, port) {
    const detail = '[data-practice-topic="css/box-model"]';
    const recommendation = '[data-coverage-topic="css/box-model"] .skill-recommendation';
    const css = '.note { box-sizing: content-box; width: 120px; padding: 10px; border: 2px solid; }\n' +
        '.badge { box-sizing: border-box; width: 140px; padding: 8px; border: 1px solid; margin-inline: 12px; }';
    for (const skill of ['content-box', 'outer-margin']) {
        const selector = `[data-outcome="css/box-model/${skill}"]`;
        for (let step = 0; step < 3; step++) {
            const status = await evaluate(`document.querySelector(${JSON.stringify(selector + ' summary b')}).textContent`);
            if (status === 'Підтверджено') break;
            if (!await evaluate(`document.querySelector(${JSON.stringify(selector)}).open`)) await click(selector + ' summary');
            await click(selector + ` [data-skill="css/box-model/${skill}"]`);
            await waitFor('.followup-heading');
            await submitCorrectFollowup();
        }
    }
    const url = `http://127.0.0.1:${port}/?pilot=css%2Fbox-model`;
    await send('Page.navigate', { url });
    await waitFor('.hero');
    await click('[data-action="later"]');
    await click('[data-action="route-result"][data-tech="css"]');
    assert.match(await evaluate(`document.querySelector('${recommendation}').textContent`), /перед пропуском/iu);
    await click(detail + ' summary');
    await click(detail + ' [data-action="open-practice"]');
    await waitFor('#practice-source');
    await capture('practice-editor', width);
    await evaluate(`(() => {
        const editor = document.querySelector('#practice-source');
        editor.value = ${JSON.stringify(css)};
        editor.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await click('[data-action="practice-back"]');
    await click(detail + ' [data-action="open-practice"]');
    assert.equal(await evaluate('document.querySelector("#practice-source").value'), css, 'draft survives returning to the map');
    await click('[data-action="submit-practice"]');
    await waitFor('.practice-solution');
    assert.equal(await evaluate('document.querySelector(".practice-solution").textContent'), css);
    await click('#header-back');
    await click(detail + ' [data-action="open-pilot"]');
    await click('[data-action="freeze-pilot"]');
    await waitFor('#practice-source');
    const frozen = await evaluate('JSON.parse(localStorage.getItem("soup-practice-1-pilot-assignment")).prediction');
    assert.deepEqual([frozen.theory, frozen.decision], ['skip', 'defer']);
    assert.match(frozen.audit.bank, /^[a-f0-9]{64}$/);
    assert.ok(frozen.audit.answerCount > 0);
    await click('[data-action="practice-back"]');
    await click(detail + ' [data-action="open-practice"]');
    const importReview = `(different) => {
        const { submission } = JSON.parse(localStorage.getItem('soup-practice-1-practice-css/box-model'));
        const review = { type: 'soup-review', revision: submission.revision, submissionId: different ? crypto.randomUUID() : submission.id,
            topicId: submission.topicId, form: submission.form, reviewer: 'qa-reviewer',
            ratings: Object.fromEntries(['content','border','margin'].map(key => [key, { state: 'pass', note: '' }])) };
        const input = document.querySelector('[data-practice-review]');
        const payload = new DataTransfer();
        payload.items.add(new File([JSON.stringify(review)], 'review.json', { type: 'application/json' }));
        input.files = payload.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
    }`;
    await evaluate(`(${importReview})(true)`);
    await waitFor('.session-notice');
    assert.match(await evaluate('document.querySelector(".session-notice").textContent'), /не відповідає/);
    await evaluate(`(${importReview})(false)`);
    for (let i = 0; i < 100 && await evaluate('Boolean(document.querySelector("[data-practice-review]"))'); i++) await pause(30);
    await click('[data-action="practice-back"]');
    assert.match(await evaluate(`document.querySelector('${recommendation}').textContent`), /Тему можна пропустити/);
    await click(detail + ' [data-action="open-pilot"]');
    await waitFor('#practice-source');
    await evaluate('document.querySelector("#practice-source").value = ".meter { width: 140px; }"');
    await click('[data-action="submit-practice"]');
    await waitFor('.practice-solution');
    const packet = await evaluate('JSON.parse(localStorage.getItem("soup-practice-1-pilot-assignment"))');
    assert.deepEqual(packet.prediction, frozen, 'later route changes never alter a frozen prediction');
    assert.equal(packet.submission.id, frozen.id);
    assert.equal(packet.submission.decision, undefined, 'blind solution excludes the recommendation');
    assert.equal(packet.submission.form, 'benchmark');
}
async function capture(name, width) {
    await evaluate('document.fonts.ready.then(() => true)');
    // A full-page screenshot alone does not trigger offscreen lazy images.
    await evaluate(`(async () => {
        for (const img of document.querySelectorAll('img')) {
            img.scrollIntoView({ behavior: 'instant', block: 'center' });
            await new Promise(resolve => setTimeout(resolve, 80));
            await img.decode();
        }
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    })()`);
    assert.equal(await evaluate('document.fonts.check("400 16px e-Ukraine")'), true, 'e-Ukraine font');
    const issues = await evaluate(`(() => {
        const width = innerWidth;
        const overflow = document.documentElement.scrollWidth - width;
        const escaped = [...document.querySelectorAll('button, h1, h2, h3, .topic, .option, .module-summary')]
            .filter(el => { const r = el.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > width + 1); })
            .map(el => ({ name: el.className || el.tagName, text: el.textContent.slice(0, 50) }));
        return { overflow, escaped };
    })()`);
    assert.ok(issues.overflow <= 0 && issues.escaped.length === 0,
        `${name} ${width}px: ${JSON.stringify(issues)}`);
    const height = await evaluate('document.documentElement.scrollHeight');
    const screenshot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true,
        clip: { x: 0, y: 0, width, height, scale: 1 } });
    await writeFile(join(shots, `${name}-${width}.png`), Buffer.from(screenshot.data, 'base64'));
}

try {
    const debugPort = await readyPort();
    const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
    const target = targets.find(item => item.type === 'page');
    assert.ok(target, 'Chrome page target');
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
    socket.addEventListener('message', event => {
        const message = JSON.parse(event.data);
        if (!message.id || !pending.has(message.id)) return;
        const { resolve, reject } = pending.get(message.id);
        pending.delete(message.id);
        message.error ? reject(new Error(message.error.message)) : resolve(message.result);
    });
    await send('Page.enable');
    await send('Runtime.enable');
    if (process.argv.includes('--render-social')) {
        await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
        await send('Page.navigate', { url: `http://127.0.0.1:${port}/scripts/social-preview.html` });
        await waitFor('footer');
        await evaluate('document.fonts.ready.then(() => true)');
        const social = await send('Page.captureScreenshot', { format: 'png' });
        await writeFile(new URL('../public/social-preview.png', import.meta.url), Buffer.from(social.data, 'base64'));
    }
    for (const width of [320, 390, 520, 600, 768, 1280]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
        await send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
        await waitFor('.hero');
        // A separate empty browser profile for each width, without relaunching Chrome.
        await evaluate('localStorage.clear()');
        if (width === 320) await evaluate('localStorage.setItem("soup-v2-result-html", "legacy")');
        await send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
        await waitFor('.hero');
        if (width === 320) {
            assert.equal(await evaluate('localStorage.getItem("soup-v2-result-html")'), 'legacy', 'loading the app preserves legacy storage');
            await evaluate('localStorage.removeItem("soup-v2-result-html")');
        }
        await capture('home', width);
        assert.equal(await evaluate('document.querySelector(".preview-question p").getClientRects().length > 0'), true, 'the example keeps its full prompt');
        const homeAudit = await evaluate(`(() => {
            const cta = document.querySelector('.hero [data-action=technologies]').getBoundingClientRect();
            const sample = document.querySelector('.preview-code').getBoundingClientRect();
            const smallTargets = [...document.querySelectorAll('button, a')].filter(el => {
                const r = el.getBoundingClientRect();
                return r.width && r.bottom > 0 && !el.hidden && (r.width < 44 || r.height < 44);
            }).map(el => el.textContent);
            return { ctaBottom: cta.bottom, sampleTop: sample.top, smallTargets, h1: document.querySelectorAll('h1').length };
        })()`);
        assert.ok(homeAudit.ctaBottom <= 740 && homeAudit.sampleTop < 740, `first fold: ${JSON.stringify(homeAudit)}`);
        assert.deepEqual(homeAudit.smallTargets, [], 'home touch targets at least 44px');
        assert.equal(homeAudit.h1, 1, 'one main heading');
        if (width === 390) {
            await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
            await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
            assert.equal(await evaluate('document.activeElement.dataset.action'), 'technologies', 'keyboard reaches primary action');
            assert.notEqual(await evaluate('getComputedStyle(document.activeElement).outlineStyle'), 'none', 'visible keyboard focus');
            await click('a[href="#how-it-works"]');
            await pause(600);
            assert.ok(await evaluate('Math.abs(document.querySelector("#how-it-works").getBoundingClientRect().top) < 100'), 'process anchor');
            await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
            assert.equal(await evaluate('getComputedStyle(document.documentElement).scrollBehavior'), 'auto', 'reduced motion');
            await send('Emulation.setEmulatedMedia', { features: [] });
        }
        if (width === 320) {
            await click('[data-action="later"]');
            assert.equal(await evaluate('document.body.textContent.includes("Діагностика вже доступна для HTML, CSS та Git.")'), false, 'removed placeholder copy');
            await click('#header-back');
            assert.equal(await evaluate('Boolean(document.querySelector(".hero"))'), true, 'back from learning route');
        }
        await click('[data-action="technologies"]');
        await capture('technologies', width);
        await click('[data-tech="css"]');
        await capture('css-topics', width);
        assert.equal(await evaluate('document.querySelectorAll(".topic-image h3").length'), 6, 'CSS photos retain visible topic names');
        if (width === 320) {
            await click('#header-back');
            assert.equal(await evaluate('Boolean(document.querySelector(".tech-grid"))'), true, 'back to technologies');
            await click('[data-tech="css"]');
        }
        await click('[data-action="begin-test"]');
        await waitFor('.question-card');
        await capture('question', width);
        assert.match(await evaluate('document.querySelector(".progress-row").textContent'), /розпочато тем: 1 \/ 14/);
        assert.equal(await evaluate('document.querySelector("fieldset legend").textContent'), await evaluate('document.querySelector(".question-heading h2").textContent'));
        if (width === 520) {
            for (let step = 0; step < 75 && !await evaluate('Boolean(document.querySelector(".result-card"))'); step++) {
                await evaluate('document.querySelector("[data-action=skip]").click()');
                await waitForAttemptWrites('css');
            }
            assert.equal(await evaluate('Boolean(document.querySelector(".result-card"))'), true, 'incomplete result after skips');
            assert.equal(await evaluate('document.querySelector(".result-score").textContent.trim()'), '0 / 28', 'nothing confirmed when every question was skipped');
            assert.equal(await evaluate('document.querySelectorAll("[data-outcome] summary b").length'), 43, 'CSS mandatory and additional outcomes reported');
            assert.equal(await evaluate('[...document.querySelectorAll("[data-outcome] summary b")].every(e => e.textContent === "Не перевірено")'), true);
            await capture('incomplete-result', width);
        }
        if (width === 390) {
            await evaluate(`(() => {
                const inputs = [...document.querySelectorAll('input[name=answer]')];
                inputs.slice(0, 3).forEach(input => input.click());
            })()`);
            assert.equal(await evaluate('document.querySelectorAll("input[name=answer]:checked").length'), 2);
            assert.match(await evaluate('document.querySelector("[data-selection-status]").textContent'), /Зніми один/);
            await evaluate('document.querySelectorAll("input[name=answer]:checked")[1].click()');
            await pause(200); // Wait for the disabled-to-enabled color transition.
            assert.equal(await evaluate('Boolean(document.querySelector(".option:has(input:checked)"))'), true, 'selected state');
            assert.equal(await evaluate('document.querySelector("[data-action=answer]").disabled'), false, 'submit enabled');
            const submitAppearance = await evaluate(`(() => {
                const button = document.querySelector('[data-action=answer]');
                return { background: getComputedStyle(button).backgroundColor, disabled: button.disabled,
                    selectorDisabled: button.matches(':disabled'), html: button.outerHTML };
            })()`);
            assert.equal(submitAppearance.background, 'rgb(53, 79, 82)', `enabled submit: ${JSON.stringify(submitAppearance)}`);
            await capture('selected-question', width);
            await verifyStaleDocument();
        }
        if (width === 320) {
            const attemptId = await evaluate(`JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.includes('-session-css')))).attemptId`);
            await click('[data-action="back"]');
            assert.equal(await evaluate('Boolean(document.querySelector("[data-action=resume]"))'), true, 'resume after back');
            assert.equal(await evaluate('Boolean(document.querySelector("[data-action=begin-test]"))'), false, 'no second attempt');
            await send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
            await waitFor('.hero');
            await click('[data-action="technologies"]');
            await click('[data-tech="css"]');
            assert.equal(await evaluate('Boolean(document.querySelector("[data-action=resume]"))'), true, 'resume after reload');
            await click('[data-action="resume"]');
            assert.equal(await evaluate(`JSON.parse(localStorage.getItem(Object.keys(localStorage).find(key => key.includes('-session-css')))).attemptId`), attemptId);
        }
        if (width === 320 || width === 600 || width === 1280) {
            let sawCode = false;
            for (let step = 0; step < 75; step++) {
                if (await evaluate('Boolean(document.querySelector(".result-card"))')) break;
                if (!sawCode && await evaluate('Boolean(document.querySelector(".code"))')) {
                    await capture('code-question', width);
                    const placement = await evaluate(`(() => {
                        const code = document.querySelector('.code-panel').getBoundingClientRect();
                        const card = document.querySelector('.question-card').getBoundingClientRect();
                        const prompt = document.querySelector('.question-heading').getBoundingClientRect();
                        const desktop = code.right < card.left;
                        const copy = new Event('copy', { bubbles: true, cancelable: true });
                        document.querySelector('.code').dispatchEvent(copy);
                        const editor = document.querySelector('.code');
                        const fixture = document.createElement('span');
                        fixture.textContent = 'line\\n'.repeat(250);
                        editor.append(fixture);
                        const scrolls = editor.scrollHeight > editor.clientHeight && Math.abs(editor.closest('.code-panel').getBoundingClientRect().height - code.height) <= 1;
                        fixture.remove();
                        return { left: desktop, above: code.bottom <= card.top,
                            promptBeforeCode: prompt.bottom <= code.top,
                            heightDifference: Math.abs(code.height - card.height - (desktop ? prompt.height : 0)), scrolls,
                            copyPrevented: copy.defaultPrevented,
                            copyButton: Boolean(document.querySelector('.code-copy')),
                            font: getComputedStyle(document.querySelector('.code')).fontFamily,
                            fontLoaded: document.fonts.check('14px "JetBrains Mono"'),
                            tokens: document.querySelectorAll('.code [class^="code-token-"]').length };
                    })()`);
                    assert.equal(width === 1280 ? placement.left : placement.above, true, `code position at ${width}px`);
                    assert.ok(placement.heightDifference <= 1, `code and question height at ${width}px: ${JSON.stringify(placement)}`);
                    if (width !== 1280) assert.ok(placement.promptBeforeCode, 'mobile shows the prompt before the terminal');
                    assert.ok(placement.scrolls, 'long code scrolls inside the terminal without increasing panel height');
                    assert.equal(placement.copyPrevented, true, 'code copy blocked');
                    assert.equal(placement.copyButton, false, 'no code copy button');
                    assert.equal(placement.fontLoaded, true, 'JetBrains Mono font');
                    assert.ok(placement.tokens > 0, 'syntax highlighting');
                    sawCode = true;
                }
                await evaluate(`(() => {
                    const key = Object.keys(localStorage).find(key => key.includes('-session-css'));
                    const state = JSON.parse(localStorage.getItem(key));
                    const question = state.queue[state.questionIndex];
                    for (const id of question.correctIds) {
                        const input = [...document.querySelectorAll('input[name="answer"]')]
                            .find(input => input.value === id);
                        if (!input) throw new Error('Missing correct option ' + id);
                        input.click();
                    }
                    document.querySelector('[data-action="answer"]').click();
                })()`);
                await waitForAttemptWrites('css');
            }
            assert.equal(await evaluate('Boolean(document.querySelector(".result-card"))'), true, 'CSS result');
            assert.equal(sawCode, true, 'CSS code question');
            assert.equal(await evaluate('document.querySelector(".result-score").textContent.trim()'), '28 / 28', 'perfect CSS confirms all core skills');
            await click('.skill-detail summary');
            assert.equal(await evaluate('Boolean(document.querySelector(".skill-detail[open] li"))'), true, 'evidence available under each skill');
            await capture('result', width);
            await click('[data-action="route-from-result"]');
            await waitFor('[data-action="route-result"][data-tech="css"]');
            await click('#header-back');
            await waitFor('.skill-report');
            await click(width === 600 ? '#header-back' : '[data-action="module"]');
            assert.equal(await evaluate('Boolean(document.querySelector("[data-action=begin-test]"))'), false, 'no retry after result');
            assert.equal(await evaluate('Boolean(document.querySelector("[data-action=last-result]"))'), true, 'result remains accessible');
            await click('[data-action="last-result"]');
            assert.equal(await evaluate('Boolean(document.querySelector(".result-card"))'), true, 'stored result');
            await click('.brand');
            await click('[data-action="later"]');
            await waitFor('[data-action="route-result"][data-tech="css"]');
            await capture('learning-route', width);
            await click('[data-action="route-result"][data-tech="css"]');
            assert.equal(await evaluate('document.querySelector(".result-score").textContent.trim()'), '28 / 28', 'learning route opens saved result');
            if (width === 320 || width === 1280) {
                const detail = '[data-outcome="css/box-model/outer-margin"]';
                await click(detail + ' summary');
                await click(detail + ' [data-skill="css/box-model/outer-margin"]');
                await waitFor('.followup-heading');
                const prompt = await evaluate('document.querySelector(".followup-heading").textContent');
                await capture('coverage-followup', width);
                await send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
                await waitFor('.hero');
                await click('[data-action="later"]');
                await click('[data-action="route-result"][data-tech="css"]');
                await click(detail + ' summary');
                assert.equal(await evaluate(`document.querySelector(${JSON.stringify(detail + ' [data-skill="css/box-model/outer-margin"]')}).textContent`), 'Продовжити доперевірку');
                await click(detail + ' [data-skill="css/box-model/outer-margin"]');
                await waitFor('.followup-heading');
                assert.equal(await evaluate('document.querySelector(".followup-heading").textContent'), prompt, 'follow-up restores the same issued item');
                await submitCorrectFollowup();
                assert.equal(await evaluate(`document.querySelector(${JSON.stringify(detail + ' summary b')}).textContent`), 'Попередньо підтверджено');
                assert.equal(await evaluate('document.querySelector(".result-score").textContent.trim()'), '28 / 28');
                await verifyPractice(width, port);
            }
            await send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
            await waitFor('.hero');
            await click('[data-action="technologies"]');
            await click('[data-tech="css"]');
            assert.equal(await evaluate('Boolean(document.querySelector("[data-action=begin-test]"))'), false, 'no retry after reload');
        }
        if (width === 320 || width === 1280) {
            for (const technology of ['html', 'javascript', 'react', 'git']) {
                await click('.brand');
                await click('[data-action="technologies"]');
                await click(`[data-tech="${technology}"]`);
                await capture(`${technology}-topics`, width);
                if (technology === 'react' && width === 1280) await evaluate('crypto.randomUUID = () => "00000001-0000-4000-8000-000000000000"');
                await click('[data-action="begin-test"]');
                await waitFor('.question-card');
                await capture(`${technology}-question`, width);
                if (technology === 'javascript' && width === 320) await verifyJavaScript(width, port);
                if (technology === 'react' && width === 1280) {
                    const jsState = await evaluate(`localStorage.getItem(${currentKey('session', 'javascript')})`);
                    for (let step = 0; step < 90 && !await evaluate('Boolean(document.querySelector(".skill-report"))'); step++) {
                        await evaluate(`(() => {
                            const state = JSON.parse(localStorage.getItem(${currentKey('session', 'react')}));
                            const question = state.queue[state.questionIndex];
                            const ids = question.templateId === 'react-use-effect-hard-3'
                                ? [question.options.find(({ id }) => !question.correctIds.includes(id)).id]
                                : question.correctIds;
                            const answers = [...document.querySelectorAll('input[name=answer]')];
                            for (const id of ids) answers.find((input) => input.value === id).click();
                            document.querySelector('[data-action=answer]').click();
                        })()`);
                        await waitForAttemptWrites('react');
                    }
                    const timer = '[data-mixed-check="react-use-effect-hard-3"]';
                    await click(timer + ' summary');
                    await capture('coverage-dependencies', width);
                    await click(timer + ' [data-skill="javascript/js-scope/invocation-capture"]');
                    await waitFor('.followup-heading');
                    assert.match(await evaluate('document.querySelector(".progress-row").textContent'), /JavaScript/);
                    await submitCorrectFollowup();
                    assert.match(await evaluate(`document.querySelector(${JSON.stringify(timer)}).textContent`), /Попередньо підтверджено/);
                    await click(timer + ' [data-skill="javascript/js-scope/invocation-capture"]');
                    await waitFor('.followup-heading');
                    await submitCorrectFollowup();
                    await click(timer + ' [data-skill="react/use-effect/interval-application"]');
                    await waitFor('.followup-heading');
                    assert.match(await evaluate('document.querySelector(".progress-row").textContent'), /React/);
                    await submitCorrectFollowup();
                    assert.equal(await evaluate(`localStorage.getItem(${currentKey('session', 'javascript')})`), jsState);
                    await evaluate('delete crypto.randomUUID');
                }
            }
            if (width === 1280) {
                await click('.brand');
                await click('[data-action="technologies"]');
                await click('[data-tech="javascript"]');
                await waitFor('[data-action="resume"]');
                await click('[data-action="resume"]');
                await waitFor('.question-card');
                await verifyJavaScript(width, port);
            }
        }
        console.log(`Audited ${width}px: home, modules, question flow and applicable result states.`);
    }
    console.log(`Layout smoke test passed at 320, 390, 520, 600, 768 and 1280 px. Screenshots: ${shots}`);
} finally {
    socket?.close();
    browser.kill();
    await server.close();
}
