import assert from 'node:assert/strict';
import test from 'node:test';
import { DiagnosticSession } from '../diagnosticSession.mjs';
import { createCoverageCatalog, coverageRoute, finishFollowup, instrumentRevisions, issueFollowup, MAX_FOLLOWUPS } from '../coverageRoute.mjs';
import { skillStatus } from '../skillEvidence.mjs';
import { followupItems, followupRationales } from '../followupItems.mjs';
import html from '../questionData.mjs';
import css from '../cssQuestionData.mjs';
import git from '../gitQuestionData.mjs';
import react from '../reactQuestionData.mjs';
import javascript from '../jsQuestionData.mjs';

const technologies = Object.fromEntries(Object.entries({ html, css, git, react, javascript }).map(([key, data]) => [key, { key, data }]));
const catalog = createCoverageCatalog(technologies);
const wrong = (question) => [question.options.find(({ id }) => !question.correctIds.includes(id)).id];

function complete(technology, { pick = 0.65, decisions = {}, slug } = {}) {
    const { key, data } = technologies[technology];
    const diagnostic = new DiagnosticSession({ key, data: slug ? data.filter((topic) => topic.slug === slug) : data }, { random: () => pick });
    while (diagnostic.current) {
        const question = diagnostic.current;
        const decision = decisions[question.templateId];
        const selected = decision === 'wrong' ? wrong(question)
            : decision === 'misconception' ? Object.keys(question.misconceptionIds) : question.correctIds;
        assert.ok(diagnostic.submit(selected, decision === 'skip'));
    }
    return { kind: 'completed', session: diagnostic.state, result: diagnostic.result() };
}

function check(attempts = {}) {
    const records = new Map();
    let time = Date.now() + 60000;
    const map = () => coverageRoute(catalog, attempts, (id) => records.get(id));
    function respond(outcome, decision = 'correct') {
        const { next } = map().outcomes.get(outcome);
        assert.ok(next, 'requires an available form: ' + outcome);
        const record = records.get(next.templateId) ?? issueFollowup(next, () => 0.5);
        const result = finishFollowup(record, decision === 'wrong' ? wrong(next) : next.correctIds, decision === 'skip', ++time);
        assert.ok(result);
        records.set(next.templateId, result);
        return next.templateId;
    }
    return { records, map, respond };
}

test('every topic has a required coverage profile and independent confirmable forms', () => {
    assert.equal(catalog.topics.size, 66);
    for (const topic of catalog.topics.values()) {
        assert.ok(topic.outcomeIds.filter((id) => catalog.outcomes.get(id).required).length >= 3, topic.id);
    }
    const reserved = [];
    for (const outcome of catalog.outcomes.values()) {
        assert.equal(skillStatus(outcome.questions.map((q) => ({ ...q, score: 1, skipped: false }))), 'confirmed', outcome.id);
        for (const item of outcome.questions.filter((question) => question.reserved)) {
            const key = item.templateId.replace('followup-', '');
            reserved.push(key);
            assert.equal(item.options.length, 4, item.templateId);
            assert.equal(new Set(item.options.map((option) => option.text.trim())).size, 4, item.templateId);
            assert.equal(item.correctIds.length, 1, item.templateId);
            assert.ok(item.prompt.trim() && item.options.every((option) => option.text.trim()), item.templateId);
            assert.equal(followupRationales[key]?.length, item.options.length, item.templateId);
            assert.ok(followupRationales[key].every((reason) => reason.trim()), item.templateId);
        }
    }
    assert.deepEqual(reserved.toSorted(), Object.keys(followupItems).toSorted());
    assert.deepEqual(reserved.toSorted(), Object.keys(followupRationales).toSorted());
});

test('each complete module can reach practical confirmation with distinct unused items and no second main attempt', () => {
    for (const technology of Object.keys(technologies)) {
        const attempt = complete(technology);
        const original = JSON.stringify(attempt);
        const { map, respond, records } = check({ [technology]: attempt });
        const used = new Set(attempt.session.queue.map((q) => q.templateId));
        const sameModule = [...catalog.outcomes.values()].filter((outcome) => outcome.technology === technology && outcome.required);
        for (const outcome of sameModule) {
            for (let i = 0; i < MAX_FOLLOWUPS && map().outcomes.get(outcome.id).next; i++) {
                const issued = respond(outcome.id);
                assert.ok(!used.has(issued), issued);
                used.add(issued);
            }
            assert.equal(map().outcomes.get(outcome.id).status, 'confirmed', outcome.id);
        }
        assert.ok([...map().topics.values()].filter((row) => row.id.startsWith(technology + '/')).every((row) => row.status === 'practice'));
        assert.ok(records.size > 0);
        assert.equal(JSON.stringify(attempt), original);
    }
});

test('a missed map question stays actionable despite a perfect basic arrays result', () => {
    const id = 'javascript/js-arrays/map';
    const missed = 'javascript-js-arrays-hard-0';
    const attempt = complete('javascript', { pick: 0.58, slug: 'js-arrays', decisions: { [missed]: 'wrong' } });
    assert.equal(attempt.result.readyTopics, 1);
    const { map, respond } = check({ javascript: attempt });
    const topic = () => map().topics.get('javascript/js-arrays');
    assert.equal(topic().requiredCount, 4);
    assert.equal(topic().status, 'check');
    assert.equal(map().outcomes.get(id).status, 'review');
    assert.deepEqual(map().outcomes.get(id).evidence.map((item) => [item.templateId, item.score]), [[missed, 0]]);
    respond(id);
    assert.equal(map().outcomes.get(id).status, 'review');
    respond(id);
    assert.equal(map().outcomes.get(id).status, 'confirmed');
    assert.equal(topic().status, 'check', 'in-place mutation still needs direct evidence');
    respond('javascript/js-arrays/mutation');
    respond('javascript/js-arrays/mutation');
    assert.equal(topic().status, 'practice');
});

test('CSS Box Model requires both box-sizing modes and margin; centering is an additional outcome', () => {
    const missed = 'css-box-model-hard-0';
    const attempt = complete('css', { slug: 'box-model', decisions: { [missed]: 'wrong' } });
    assert.equal(attempt.result.readyTopics, 1);
    const { map, respond } = check({ css: attempt });
    const row = () => map().topics.get('css/box-model');
    assert.equal(row().requiredCount, 3);
    assert.equal(row().confirmedCount, 1);
    assert.equal(map().outcomes.get('css/box-model/content-box').status, 'review');
    assert.deepEqual(row().blockedBy['css/box-model/outer-margin'].map((outcome) => outcome.id), ['css/box-model/content-box']);
    respond('css/box-model/content-box');
    respond('css/box-model/content-box');
    assert.equal(row().status, 'check');
    respond('css/box-model/outer-margin');
    respond('css/box-model/outer-margin');
    assert.equal(row().status, 'practice');
});

test('an unresolved React request state can offer a direct HTTP check without opening JavaScript diagnostics', () => {
    const requestState = 'react/data-fetching/request-state';
    const httpError = 'javascript/js-api/http-error';
    const attempt = complete('react', { slug: 'data-fetching', decisions: {
        'react-data-fetching-medium-3': 'wrong',
        'react-data-fetching-hard-3': 'wrong',
        'react-data-fetching-hard-4': 'wrong',
    } });
    const { map, respond } = check({ react: attempt });
    const row = () => map().topics.get('react/data-fetching');
    assert.deepEqual(row().blockedBy[requestState].map((item) => item.id), [httpError]);
    assert.equal(map().outcomes.get(httpError).next.reserved, true);
    respond(httpError);
    respond(httpError);
    assert.deepEqual(row().blockedBy[requestState], []);
    assert.notEqual(map().outcomes.get(requestState).status, 'confirmed');
});

test('isolated timer checks can find a JavaScript gap without assigning an error to React', () => {
    const timer = 'react-use-effect-hard-3';
    const attempt = complete('react', { slug: 'use-effect', decisions: { [timer]: 'wrong' } });
    const attempts = { react: attempt, javascript: { kind: 'available' } };
    const { map, respond } = check(attempts);
    const checks = () => map().topics.get('react/use-effect').checks;
    assert.equal(attempt.result.readyTopics, 1);
    assert.equal(checks().length, 1);
    assert.deepEqual(checks()[0].outcomes.map((item) => item.status), ['unseen', 'unseen']);
    assert.equal(map().outcomes.get('react/use-effect/effect-cleanup').status, 'confirmed');
    const [capture, state] = checks()[0].outcomes;
    respond(capture.id, 'wrong');
    respond(capture.id, 'wrong');
    respond(state.id);
    respond(state.id);
    assert.deepEqual(checks()[0].outcomes.map((item) => item.status), ['gap', 'confirmed']);
    assert.equal(attempts.javascript.kind, 'available');
    assert.deepEqual(map().outcomes.get(capture.id).evidence.map((e) => e.origin), ['followup', 'followup']);
    attempts.javascript = complete('javascript', { slug: 'js-scope' });
    assert.equal(map().outcomes.get(capture.id).status, 'gap', 'general closure questions do not clear the specific gap');
});

test('when both isolated React timer skills are confirmed, the composite error remains as a practice target', () => {
    const attempt = complete('react', { slug: 'use-effect', decisions: { 'react-use-effect-hard-3': 'wrong' } });
    const { map, respond } = check({ react: attempt });
    const id = 'react/use-effect';
    const integration = 'react/use-effect/interval-application';
    assert.equal(map().outcomes.get(integration).next, null);
    for (const skill of map().topics.get(id).checks[0].outcomes) {
        respond(skill.id);
        respond(skill.id);
    }
    const [mixed] = map().topics.get(id).checks;
    assert.match(mixed.application, /сценаріях з інтервалом/);
    assert.ok(mixed.outcomes.every((item) => item.status === 'confirmed'));
    respond(integration);
    respond(integration);
    assert.equal(map().topics.get(id).checks[0].integration.status, 'confirmed');
    assert.equal(map().topics.get(id).skills.find((item) => item.id.endsWith('/effect-dependencies')).status, 'confirmed');
});

test('follow-up issuance survives JSON roundtrip; skips and duplicate submits cannot confirm a skill', () => {
    const capture = 'javascript/js-scope/invocation-capture';
    const { records, map, respond } = check();
    const source = map().outcomes.get(capture).next;
    const issued = JSON.parse(JSON.stringify(issueFollowup(source, () => 0.3)));
    records.set(source.templateId, issued);
    assert.deepEqual(map().outcomes.get(capture).next, issued.question);
    assert.equal(finishFollowup(issued, ['fake'], false), null);
    assert.equal(respond(capture, 'skip'), source.templateId);
    assert.equal(finishFollowup(records.get(source.templateId), issued.question.correctIds, false), null);
    respond(capture);
    const after = map().outcomes.get(capture);
    assert.equal(after.status, 'provisional');
    assert.equal(after.issued, 2);
    respond(capture);
    assert.equal(map().outcomes.get(capture).status, 'confirmed');
    assert.equal(map().outcomes.get(capture).next, null);
});

test('three skipped attempts leave a skill unresolved even if further questions exist', () => {
    const state = 'react/state/state-snapshot';
    const primary = complete('react', { slug: 'use-effect' });
    const { map, respond } = check({ react: primary });
    assert.ok(catalog.outcomes.get(state).questions.length > MAX_FOLLOWUPS);
    for (let i = 0; i < MAX_FOLLOWUPS; i++) respond(state, 'skip');
    assert.equal(map().outcomes.get(state).issued, MAX_FOLLOWUPS);
    assert.equal(map().outcomes.get(state).status, 'unseen');
    assert.equal(map().outcomes.get(state).next, null);
});

test('an archived v5 report with response snapshots preserves core evidence', () => {
    const { result } = complete('javascript', { slug: 'js-arrays' });
    const { map } = check({ javascript: { kind: 'completed', result, session: null } });
    assert.equal(map().outcomes.get('javascript/js-arrays/filter').status, 'confirmed');
    assert.equal(map().outcomes.get('javascript/js-arrays/map').next.reserved, true);
    assert.equal(map().topics.get('javascript/js-arrays').status, 'check');
});

test('a report-only archive cannot credit a changed key or an unverifiable edition', () => {
    const attempt = complete('html', { slug: 'forms' });
    const id = 'html/forms/field-label';
    const question = attempt.session.queue.find((item) => item.coreSkillId === 'field-label');
    question.correctIds = [question.correctIds[0], ...wrong(question)];
    const { key, data } = technologies.html;
    const report = new DiagnosticSession({ key, data }, { saved: attempt.session }).result();
    const archive = (result) => check({ html: { kind: 'completed', result, session: null } }).map().outcomes.get(id);
    assert.equal(archive(report).status, check({ html: attempt }).map().outcomes.get(id).status);
    assert.equal(archive(report).evidence.some((item) => item.templateId === question.templateId), false);
    for (const skill of report.topics.find((topic) => topic.slug === 'forms').skills) {
        for (const item of skill.evidence) delete item.revision;
    }
    assert.equal(archive(report).status, 'unseen');
    assert.equal(archive(report).next.reserved, true);
});

test('a failed Git context remains available through a distinct question after a later full answer', () => {
    const id = 'git/git-commands/staged-commit';
    const attempt = complete('git', { slug: 'git-commands' });
    const outcome = catalog.outcomes.get(id);
    const original = catalog.questions.get('git-git-commands-hard-0');
    const repeat = catalog.questions.get('followup-git-select-path');
    const other = outcome.questions.find((item) => item.difficulty === 'medium' && item.skillContext !== original.skillContext);
    assert.equal(repeat.skillContext, original.skillContext);
    attempt.session.queue = [original, other].map((item) => ({ ...item, id: attempt.session.attemptId + ':' + item.templateId }));
    attempt.session.answers = attempt.session.queue.map((item, index) => ({
        id: item.id, questionId: item.id, templateId: item.templateId,
        selected: index ? item.correctIds : wrong(item), score: index, skipped: false,
    }));
    const focused = { ...catalog, outcomes: new Map(catalog.outcomes).set(id, { ...outcome, questions: [original, other, repeat] }) };
    const attempts = { git: attempt };
    assert.equal(coverageRoute(focused, attempts, () => null).outcomes.get(id).next.templateId, repeat.templateId);
    const followup = finishFollowup(issueFollowup(repeat), repeat.correctIds, false, Date.now() + 60000);
    const resolved = coverageRoute(focused, attempts, (itemId) => itemId === repeat.templateId ? followup : null);
    assert.equal(resolved.outcomes.get(id).status, 'confirmed');
});

test('reviewed equivalent Git and React variants give one context of evidence', () => {
    for (const pair of [
        ['git-git-commands-hard-0', 'followup-git-select-path'],
        ['git-git-commands-hard-2', 'followup-git-readd'],
        ['react-use-effect-hard-1', 'followup-effect-dep-primitive'],
        ['react-state-hard-1', 'followup-state-queue'],
    ]) {
        const items = pair.map((id) => ({ ...catalog.questions.get(id), score: 1, skipped: false }));
        assert.equal(items[0].skillContext, items[1].skillContext);
        assert.equal(skillStatus(items), 'provisional');
    }
});

test('substantively edited HTML items preserve old reports and offer fresh evidence', () => {
    const attempt = complete('html', { slug: 'forms' });
    const id = 'html/forms/field-label';
    const originalReport = JSON.stringify(attempt.result);
    for (const question of attempt.session.queue.filter((item) => item.coreSkillId === 'field-label')) {
        question.prompt = 'Earlier edition of item ' + question.templateId;
    }
    const { map, respond } = check({ html: attempt });
    assert.equal(map().outcomes.get(id).status, 'unseen');
    assert.equal(map().outcomes.get(id).next.reserved, true);
    respond(id);
    respond(id);
    assert.equal(map().outcomes.get(id).status, 'confirmed');
    assert.equal(JSON.stringify(attempt.result), originalReport);
});

test('current coverage recomputes assessment from unique submitted choices and rejects reclassified snapshots', () => {
    const id = 'html/forms/field-label';
    const attempt = complete('html', { slug: 'forms' });
    assert.equal(check({ html: attempt }).map().outcomes.get(id).status, 'confirmed');
    const submitted = attempt.session.answers.find((row) => row.coreSkillId === 'field-label');
    const question = attempt.session.queue.find((row) => row.id === submitted.id);
    submitted.score = 0;
    assert.equal(check({ html: attempt }).map().outcomes.get(id).status, 'confirmed');
    attempt.session.answers.push({ ...submitted });
    assert.equal(check({ html: attempt }).map().outcomes.get(id).status, 'provisional');
    attempt.session.answers.pop();
    question.skillContext = 'archived-context';
    assert.equal(check({ html: attempt }).map().outcomes.get(id).status, 'provisional');
    const report = structuredClone(attempt.result);
    const saved = report.topics[0].skills.find((skill) => skill.id === 'field-label').evidence;
    saved[0].assessmentRevision = 'incompatible-semantics';
    const archived = { kind: 'completed', result: report, session: null };
    assert.equal(check({ html: archived }).map().outcomes.get(id).status, 'provisional');
});

test('v4 archives keep their result separately when the raw choices are unavailable', () => {
    const attempt = complete('html', { slug: 'forms' });
    attempt.session.version = 4;
    const { key, data } = technologies.html;
    const report = new DiagnosticSession({ key, data }, { saved: attempt.session }).result();
    assert.equal(report.version, 4);
    const savedTopic = report.topics.find((topic) => topic.slug === 'forms');
    assert.equal(savedTopic.skills[0].status, 'confirmed');
    const archived = { kind: 'completed', result: report, session: null };
    assert.equal(check({ html: archived }).map().outcomes.get('html/forms/field-label').status, 'unseen');
    assert.equal(savedTopic.skills[0].status, 'confirmed');
});

test('new skill checks preserve the baseline and use a fresh round for recovery', () => {
    const id = 'javascript/js-arrays/shallow-copy';
    const attempt = complete('javascript', { slug: 'js-arrays', decisions: {
        'javascript-js-arrays-medium-2': 'misconception', 'javascript-js-arrays-hard-4': 'misconception',
    } });
    const report = JSON.stringify(attempt.result);
    const map = (rounds) => coverageRoute(catalog, { javascript: attempt }, () => null, (key) => key === id ? rounds : []);
    const before = map([]).outcomes.get(id);
    assert.equal(before.status, 'gap');
    assert.deepEqual(before.assessment.misconceptions, [{ id: 'spread-deep-copy', contexts: 2 }]);
    assert.ok(before.recheck.first.recheckOnly);
    const initial = issueFollowup(before.recheck.first, () => 0);
    const now = Date.now() + 60_000;
    const rounds = [{ mode: 'after-study', startedAt: now, items: [initial] }];
    const pending = map(JSON.parse(JSON.stringify(rounds))).outcomes.get(id);
    assert.equal(pending.status, 'gap');
    assert.equal(pending.recheck.active.next.templateId, initial.question.templateId);
    rounds[0].items[0] = finishFollowup(initial, initial.question.correctIds, false, now + 1);
    const second = map(rounds).outcomes.get(id).recheck.active.next;
    assert.notEqual(second.skillContext, initial.question.skillContext);
    rounds[0].items.push(finishFollowup(issueFollowup(second), second.correctIds, false, now + 2));
    const recovered = map(rounds).outcomes.get(id);
    assert.equal(recovered.status, 'confirmed');
    assert.equal(recovered.baselineAssessment.status, 'gap');
    assert.equal(recovered.recheck.rounds.length, 1);
    assert.equal(recovered.assessment.misconceptions.length, 0);
    assert.equal(recovered.recheck.first, null);
    assert.equal(JSON.stringify(attempt.result), report);
});

test('an entirely skipped retention check retains the previous evidence and consumes the shown tasks', () => {
    const id = 'javascript/js-arrays/filter';
    const attempt = complete('javascript', { slug: 'js-arrays' });
    const map = (rounds) => coverageRoute(catalog, { javascript: attempt }, () => null, (key) => key === id ? rounds : []);
    const before = map([]).outcomes.get(id);
    assert.equal(before.status, 'confirmed');
    const startedAt = Date.now();
    const first = finishFollowup(issueFollowup(before.recheck.first), [], true, startedAt + 1);
    const rounds = [{ mode: 'retention', startedAt, items: [first] }];
    const second = map(rounds).outcomes.get(id).recheck.active.next;
    rounds[0].items.push(finishFollowup(issueFollowup(second), [], true, startedAt + 2));
    const after = map(rounds).outcomes.get(id);
    assert.equal(after.status, 'confirmed');
    assert.equal(after.recheck.active, null);
    assert.equal(after.recheck.first, null);
    assert.equal(after.recheck.rounds[0].assessment.status, 'unseen');
    rounds[0].items[0] = finishFollowup(issueFollowup(before.recheck.first), before.recheck.first.correctIds, false, startedAt + 1);
    const incomplete = map(rounds).outcomes.get(id);
    assert.equal(incomplete.recheck.rounds[0].assessment.status, 'provisional');
    assert.equal(incomplete.status, 'confirmed');
});

test('a shared prerequisite is checked once even along multiple paths', () => {
    const custom = structuredClone(catalog);
    const terminal = 'html/forms/field-label';
    const target = 'css/box-model/outer-margin';
    for (const id of custom.outcomes.get(target).prerequisites) custom.outcomes.get(id).prerequisites = [terminal];
    const route = coverageRoute(custom, {}, () => null);
    assert.deepEqual(route.topics.get('css/box-model').blockedBy[target].map(({ id }) => id), [terminal]);
    assert.equal(route.outcomes.get(terminal).status, 'unseen');
});

test('instrument fingerprints change when question content or prerequisite definitions change', async () => {
    const current = await instrumentRevisions(catalog);
    assert.deepEqual(await instrumentRevisions(catalog), current);
    const changed = structuredClone(catalog);
    const source = changed.banks.get('css').get('css-box-model-medium-1');
    source.prompt += ' Нова редакція.';
    const formRevision = await instrumentRevisions(changed);
    assert.notEqual(formRevision.bank, current.bank);
    changed.outcomes.get('css/box-model/border-box').prerequisites = ['css/box-model/content-box'];
    assert.notEqual((await instrumentRevisions(changed)).profiles, current.profiles);
});
