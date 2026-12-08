import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import data from '../jsQuestionData.mjs';
import { makeBank } from '../questionBank.mjs';
import { DiagnosticSession } from '../diagnosticSession.mjs';

const technology = { key: 'javascript', data };
test('checked-in SQL is generated from current banks, including JavaScript explanations', () => {
    const generated = spawnSync(process.execPath, ['db/seed.js'], {
        cwd: new URL('..', import.meta.url), encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
        timeout: 10000, windowsHide: true,
    });
    assert.ifError(generated.error);
    assert.equal(generated.status, 0, generated.stderr);
    const normalize = text => text.replace(/^\uFEFF/, '').replaceAll('\r\n', '\n').trim();
    assert.equal(normalize(readFileSync(new URL('../db/seed.sql', import.meta.url), 'utf8')), normalize(generated.stdout));
    assert.ok(generated.stdout.includes("'javascript','JavaScript'"));
});
test('JavaScript has 17 topics, 255 explained questions, 10 theoretical and 75 executable Hard tasks', () => {
    const bank = makeBank(technology);
    assert.equal(data.length, 17);
    assert.equal(bank.length, 255);
    assert.equal(new Set(bank.map(q => q.id)).size, 255);
    for (const difficulty of ['easy', 'medium', 'hard']) {
        assert.equal(bank.filter(q => q.difficulty === difficulty).length, 85);
        for (const topic of data) {
            assert.equal(topic[difficulty].length, 5);
            assert.equal(new Set(topic[difficulty].map(q => q[4].skill)).size, 5);
        }
    }
    assert.equal(bank.filter(q => q.difficulty === 'hard' && !q.code).length, 10);
    assert.equal(bank.filter(q => q.difficulty === 'hard' && q.code).length, 75);
    for (const q of bank) assert.ok(q.explanation.length > 50, q.id);
});

// Execute authored examples as programs rather than duplicate their expected calculations.
// DOM examples are run in an actual browser by scripts/check-js-browser.mjs.
for (const topic of data) for (const [index, q] of topic.hard.entries()) {
    const [, options, correct, code, meta] = q;
    if (!code || meta.runtime === 'browser') continue;
    test(`JS output: ${topic.slug}/${index + 1} (${meta.skill})`, () => {
        let directory;
        try {
            let args;
            if (meta.runtime === 'module') {
                directory = mkdtempSync(join(tmpdir(), 'soup-js-module-'));
                assert.equal(code, Object.entries(meta.files).map(([file, source]) => `// --- ${file} ---\n${source}`).join('\n\n'));
                for (const [file, source] of Object.entries(meta.files)) {
                    assert.match(file, /^[a-z-]+\.mjs$/);
                    writeFileSync(join(directory, file), source, 'utf8');
                }
                args = [join(directory, 'main.mjs')];
            } else {
                assert.equal(meta.runtime, 'script');
                args = ['--input-type=commonjs', '-e', code];
            }
            const result = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 8000, windowsHide: true });
            assert.ifError(result.error);
            assert.equal(result.status, 0, result.stderr);
            assert.equal(result.stdout.trim().replaceAll('\r\n', '\n'), options[correct[0]]);
            assert.equal(result.stderr, '');
        } finally {
            // Only remove the unique directory allocated by this test, never user paths.
            if (directory) rmSync(directory, { recursive: true, force: true });
        }
    });
}

test('JavaScript resumes with stable options and completes all topics within 89 questions', () => {
    let session = new DiagnosticSession(technology, { random: () => 0.4 });
    for (let i = 0; i < 20; i++) session.submit(session.current.correctIds);
    const saved = JSON.parse(JSON.stringify(session.state));
    session = new DiagnosticSession(technology, { saved });
    assert.deepEqual(session.state, saved);
    let count = 20;
    while (session.current) {
        assert.ok(++count <= 89);
        session.submit(session.current.correctIds);
    }
    const result = session.result();
    assert.equal(result.confirmedSkills, 34);
    assert.equal(result.topics.length, 17);
    assert.ok(result.topics.every(topic => topic.recommendation === 'skip-core'));
});
