import assert from 'node:assert/strict';
import test from 'node:test';
import { attemptState, claimAttempt, saveAttempt, savedKey } from '../attemptPolicy.mjs';

function memoryStorage(initial = {}) {
    const data = new Map(Object.entries(initial));
    return {
        get length() { return data.size; },
        key(index) { return [...data.keys()][index] ?? null; },
        getItem(key) { return data.get(key) ?? null; },
        setItem(key, value) { data.set(key, String(value)); },
        removeItem(key) { data.delete(key); },
    };
}

const savedSession = (key, attemptId = 'first') => ({
    version: 2, technologyKey: key, attemptId, startedAt: 'today',
    queue: [{ id: 'q1', prompt: 'Питання?', options: [{ id: 'right', text: 'Так' }], correctIds: ['right'] }],
    questionIndex: 0, answers: [], drafts: {}, stopped: {}, revisions: [], extraTopics: [], completedAt: null,
});

test('v4 opens a saved v3 report and does not reset attempts or history', () => {
    const result = { version: 3, technology: 'html', topics: [] };
    const storage = memoryStorage({ 'soup-v3-result-html': JSON.stringify(result), 'soup-v3-history-html': '[]' });
    assert.deepEqual(attemptState(storage, 'html', 4), { kind: 'completed', result, session: null });
    assert.equal(claimAttempt(storage, 'html', 4, { attemptId: 'new' }), false);
    assert.equal(storage.getItem('soup-v3-history-html'), '[]');
});

test('starting a module claims its only attempt; unfinished session stays resumable', () => {
    const storage = memoryStorage();
    const state = savedSession('html');
    assert.equal(claimAttempt(storage, 'html', 2, state), true);
    assert.equal(attemptState(storage, 'html', 2).kind, 'active');
    assert.equal(claimAttempt(storage, 'html', 2, { ...state, attemptId: 'second' }), false);
    assert.equal(attemptState(storage, 'css', 2).kind, 'available');
    storage.setItem(savedKey('session', 'html', 2), JSON.stringify({ ...state, completedAt: 'later' }));
    assert.equal(attemptState(storage, 'html', 2).kind, 'completed');
    assert.equal(claimAttempt(storage, 'html', 2, { ...state, attemptId: 'third' }), false);
    assert.equal(attemptState(storage, 'html', 3).kind, 'completed', 'version change must retain the completed attempt');
    assert.equal(claimAttempt(storage, 'html', 3, { ...state, version: 3, attemptId: 'fourth' }), false);
});

test('v2 and v3 active sessions remain resumable in v4 without granting a second attempt', () => {
    const storage = memoryStorage();
    const state = savedSession('css', 'legacy');
    assert.equal(claimAttempt(storage, 'css', 2, state), true);
    assert.equal(attemptState(storage, 'css', 3).kind, 'active');
    assert.equal(attemptState(storage, 'css', 4).kind, 'active');
    assert.equal(claimAttempt(storage, 'css', 4, { ...state, version: 4, attemptId: 'new' }), false);
    assert.equal(claimAttempt(storage, 'git', 3, { ...savedSession('git', 'legacy'), version: 3 }), true);
    assert.equal(attemptState(storage, 'git', 4).kind, 'active');
});

test('missing or corrupt session cannot silently unlock a claimed attempt', () => {
    const storage = memoryStorage();
    const state = savedSession('react');
    claimAttempt(storage, 'react', 2, state);
    storage.removeItem(savedKey('session', 'react', 2));
    assert.equal(attemptState(storage, 'react', 2).kind, 'blocked');
    assert.equal(claimAttempt(storage, 'react', 2, state), false);
    storage.setItem(savedKey('session', 'react', 2), '{bad json');
    assert.equal(attemptState(storage, 'react', 2).kind, 'blocked');
    storage.setItem(savedKey('session', 'react', 2), JSON.stringify({ ...state, answers: [{ id: 'absent', selected: [] }] }));
    assert.equal(attemptState(storage, 'react', 4).kind, 'blocked');
});

test('a stale draft cannot overwrite a saved response or reopen a completed attempt', () => {
    const storage = memoryStorage();
    claimAttempt(storage, 'html', 2, savedSession('html'));
    const stale = attemptState(storage, 'html', 2).session;
    const current = attemptState(storage, 'html', 2).session;
    current.answers.push({ id: 'q1', selected: ['right'] });
    assert.equal(saveAttempt(storage, 'html', 2, current), true);
    stale.drafts.q1 = ['wrong'];
    assert.equal(saveAttempt(storage, 'html', 2, stale), false);
    current.completedAt = 'later';
    assert.equal(saveAttempt(storage, 'html', 2, current), true);
    assert.equal(saveAttempt(storage, 'html', 2, { ...current, completedAt: null }), false);
    assert.deepEqual(attemptState(storage, 'html', 2).session.answers[0].selected, ['right']);
});

test('a matching historical archive restores a completed attempt without reopening it', () => {
    const report = { version: 3, technology: 'css', attemptId: 'first', topics: [] };
    const session = { ...savedSession('css'), version: 3, completedAt: 'later' };
    const lock = { version: 3, attemptId: session.attemptId };
    const storage = memoryStorage({
        'soup-one-attempt-css': JSON.stringify(lock),
        'soup-v3-history-css': JSON.stringify([{ ...session, result: report }, { ...session, attemptId: 'other' }]),
        'soup-v4-session-css': '{corrupt session',
    });
    assert.deepEqual(attemptState(storage, 'css', 4), { kind: 'completed', session, result: report });
    assert.equal(claimAttempt(storage, 'css', 4, savedSession('css', 'new')), false);
    assert.equal(storage.getItem('soup-v4-session-css'), '{corrupt session');
});

test('a current attempt cannot store duplicate or foreign responses', () => {
    const technology = 'css';
    const templateId = 'css-box-model-medium-1';
    const id = 'first:' + templateId;
    const state = { ...savedSession(technology), version: 5 };
    state.queue = [{ ...state.queue[0], id, templateId }];
    const storage = memoryStorage();
    assert.equal(claimAttempt(storage, technology, 5, state), true);
    const answer = { id, questionId: id, templateId, selected: ['right'], skipped: false };
    state.answers = [answer, answer];
    assert.equal(saveAttempt(storage, technology, 5, state), false);
    state.answers = [{ ...answer, selected: ['unrecognized'] }];
    assert.equal(saveAttempt(storage, technology, 5, state), false);
    state.answers = [{ ...answer, templateId: 'some-other-template' }];
    assert.equal(saveAttempt(storage, technology, 5, state), false);
    state.answers = [answer];
    state.questionIndex = 1;
    state.completedAt = 'later';
    assert.equal(saveAttempt(storage, technology, 5, state), true);
});
