import assert from 'node:assert/strict';
import test from 'node:test';
import { DiagnosticSession } from '../diagnosticSession.mjs';
import { ALGORITHM_VERSION } from '../soupEngine.mjs';
import { observedResponse, preferredQuestions, skillAssessment, skillStatus } from '../skillEvidence.mjs';
import { coreSkillsFor } from '../skillProfiles.mjs';
import html from '../questionData.mjs';
import css from '../cssQuestionData.mjs';
import git from '../gitQuestionData.mjs';
import react from '../reactQuestionData.mjs';
import javascript from '../jsQuestionData.mjs';

const answer = (score, skillContext, skillApplied = false, difficulty = skillApplied ? 'hard' : 'medium') =>
    ({ score, skillContext, skillApplied, difficulty, skipped: score === null });
const wrong = (question) => question.options.find((option) => !question.correctIds.includes(option.id)).id;
const only = (data, slug) => data.filter((topic) => topic.slug === slug);

test('confirmation requires two contexts including application, and a skip is not evidence', () => {
    assert.equal(skillStatus([answer(null, 'case-a', true)]), 'unseen');
    assert.equal(skillStatus([answer(1, 'rule'), answer(1, 'rule'), answer(null, 'case-a', true)]), 'provisional');
    assert.equal(skillStatus([answer(1, 'rule'), answer(1, 'rule-b')]), 'provisional');
    assert.equal(skillStatus([answer(1, 'rule'), answer(1, 'case-a', true)]), 'confirmed');
    assert.equal(skillStatus([answer(1, 'rule', false, 'easy'), answer(1, 'case-a', true)]), 'provisional');
    assert.equal(skillStatus([answer(0.5, 'rule'), answer(1 / 6, 'case-a', true)]), 'review');
    assert.equal(skillStatus([answer(0, 'rule'), answer(0, 'rule')]), 'review');
    assert.equal(skillStatus([answer(0, 'rule'), answer(0, 'case-a', true)]), 'gap');
});

test('a disagreement needs two distinct full checks after the last error', () => {
    const inconsistent = [answer(1, 'rule'), answer(0, 'case-a', true), answer(1, 'case-b', true)];
    assert.equal(skillStatus(inconsistent), 'review');
    assert.equal(skillStatus([...inconsistent, answer(1, 'case-b', true)]), 'review');
    assert.equal(skillStatus([...inconsistent, answer(1, 'case-c', true)]), 'confirmed');
    assert.equal(skillStatus([answer(1, 'rule'), answer(1 / 6, 'another-rule'), answer(1, 'case-a', true)]), 'review');
});

test('a correct filter answer remains visible even if the rest of the topic is missed', () => {
    const session = new DiagnosticSession({ key: 'javascript', data: only(javascript, 'js-arrays') }, { random: () => 0 });
    assert.equal(session.current.coreSkillId, 'filter');
    session.submit(session.current.correctIds);
    assert.equal(session.current.coreSkillId, 'filter');
    assert.equal(session.current.skillApplied, true);
    while (session.current) session.submit([wrong(session.current)]);
    const [topic] = session.result().topics;
    assert.equal(topic.recommendation, 'study');
    assert.equal(topic.skills[0].status, 'review');
    assert.deepEqual(topic.skills[0].evidence.map((item) => item.score), [1, 0]);
    assert.equal(topic.skills[1].status, 'gap');
    assert.equal('topicScore' in topic, false);
});

test('CSS replacements probe the skipped border-box skill and the other skill cannot close it', () => {
    const session = new DiagnosticSession({ key: 'css', data: only(css, 'box-model') }, { random: () => 0 });
    session.submit(session.current.correctIds);
    assert.equal(session.current.coreSkillId, 'border-box');
    const first = session.current.templateId;
    session.submit([], true);
    assert.equal(session.current.coreSkillId, 'border-box');
    assert.notEqual(session.current.templateId, first);
    session.submit([], true);
    while (session.current) session.submit(session.current.correctIds);
    const [topic] = session.result().topics;
    assert.equal(topic.skills[0].status, 'provisional');
    assert.equal(topic.skills[1].status, 'confirmed');
    assert.equal(topic.recommendation, 'review');
});

test('a strong applied Medium takes the available deeper check before simple recall', () => {
    const session = new DiagnosticSession({ key: 'css', data: only(css, 'css-basics') }, { random: () => 0 });
    assert.equal(session.current.templateId, 'css-css-basics-medium-4');
    session.submit(session.current.correctIds);
    assert.equal(session.current.templateId, 'css-css-basics-hard-0');
});

test('v4 uses an easier question on the same skill after a weak Medium', () => {
    const technology = { key: 'css', data: only(css, 'box-model') };
    for (const choose of [question => [wrong(question)], question => question.correctIds.slice(0, 1)]) {
        const session = new DiagnosticSession(technology, { random: () => 0 });
        const first = session.current;
        assert.equal(first.difficulty, 'medium');
        session.submit(choose(first));
        assert.equal(session.current.difficulty, 'easy');
        assert.equal(session.current.coreSkillId, first.coreSkillId);
        assert.notEqual(session.current.templateId, first.templateId);
    }
});

test('submitted options are fixed and can be revisited in read-only mode', () => {
    const technology = { key: 'css', data: only(css, 'box-model') };
    const session = new DiagnosticSession(technology, { random: () => 0 });
    const first = session.current;
    const [left, right] = first.correctIds;
    session.submit([left, right]);
    session.state.questionIndex = 0;
    assert.equal(session.submit([right, left]), true);
    session.state.questionIndex = 0;
    assert.equal(session.submit([right]), false);
    assert.equal(session.submit([wrong(first)]), false);
    assert.equal(session.submit([], true), false);
    assert.deepEqual(session.state.answers[0].selected, [left, right]);
});

test('all modules finish inside their budgets and never recommend skipping on zero correct answers', () => {
    for (const [key, data] of Object.entries({ html, css, git, react, javascript })) {
        for (const strategy of ['full', 'wrong', 'partial', 'skip', 'mixed']) {
            const session = new DiagnosticSession({ key, data }, { random: () => 0.3 });
            let count = 0;
            while (session.current) {
                assert.ok(++count <= session.limits.total, `${key} / ${strategy}`);
                const question = session.current;
                const selected = strategy === 'wrong' ? [wrong(question)]
                    : strategy === 'partial' ? question.correctIds.slice(0, 1) : question.correctIds;
                assert.ok(session.submit(selected, strategy === 'skip' || (strategy === 'mixed' && count % 4 === 0)));
            }
            assert.ok(session.state.completedAt);
            const result = session.result();
            assert.equal(result.totalSkills, data.reduce((n, topic) => n + coreSkillsFor(key, topic.slug).length, 0));
            assert.equal(new Set(session.state.queue.map((q) => q.templateId)).size, count);
            assert.ok(session.state.extraTopics.length <= session.limits.extraTopics);
            for (const topic of result.topics) {
                const questions = session.state.queue.filter((q) => q.slug === topic.slug);
                assert.equal(questions[0].difficulty, 'medium');
                assert.ok(questions.length <= (session.state.extraTopics.includes(topic.slug) ? 6 : 5));
            }
            if (strategy === 'full') assert.equal(result.readyTopics, data.length, key);
            if (strategy === 'skip' || strategy === 'wrong') assert.equal(result.readyTopics, 0, key);
            if (strategy === 'skip') assert.ok(result.topics.every((topic) => topic.skills.every((skill) => skill.status === 'unseen')));
        }
    }
});

test('back navigation preserves the queued follow-ups and responses across reload', () => {
    const technology = { key: 'css', data: only(css, 'box-model') };
    const session = new DiagnosticSession(technology, { random: () => 0 });
    const first = session.current;
    session.submit(first.correctIds);
    const second = session.current;
    session.submit(second.correctIds);
    const issued = session.state.queue.map((q) => q.id);
    const saved = JSON.parse(JSON.stringify(session.state));
    const resumed = new DiagnosticSession(technology, { saved });
    assert.deepEqual(JSON.parse(JSON.stringify(resumed.state)), saved);
    resumed.state.questionIndex = 0;
    assert.equal(resumed.submit([wrong(first)]), false);
    assert.deepEqual(resumed.state.queue.map((q) => q.id), issued);
    assert.equal(resumed.state.answers.find((item) => item.id === second.id).score, 1);
    assert.deepEqual(resumed.state.revisions, []);
});

test('recent independent misses can establish a gap after a historical success', () => {
    const earlier = answer(1, 'rule');
    const misses = [answer(0, 'rule'), answer(0, 'case-a', true), answer(0, 'case-b', true)];
    assert.equal(skillStatus([earlier, ...misses.slice(0, 2)]), 'review');
    assert.equal(skillStatus([earlier, ...misses, answer(0, 'case-b', true)]), 'gap');
    assert.equal(skillAssessment([earlier, ...misses], 4).status, 'review');
    assert.equal(skillStatus([earlier, ...misses, answer(1, 'new-a', true), answer(1, 'new-b', true)]), 'confirmed');
});

test('a mixed strict response can score zero without counting as a complete miss', () => {
    const q = { difficulty: 'hard', options: 'abcdef'.split('').map((id) => ({ id })), correctIds: ['a', 'b'] };
    const mixed = observedResponse(q, ['a', 'c'], false);
    assert.equal(mixed.score, 0);
    assert.equal(mixed.evidenceType, 'mixed');
    assert.equal(skillStatus([answer(0, 'rule'), { ...mixed, skillContext: 'case-b' }]), 'review');
    const corroborated = [answer(1, 'rule'), answer(1, 'case-a', true)];
    assert.equal(skillStatus([...corroborated, answer(0.5, 'case-b')]), 'confirmed');
    assert.equal(skillStatus([...corroborated, { ...mixed, skillContext: 'case-b' }]), 'review');
});

test('question selection favors an unexplored context over a repeated error context', () => {
    const existing = { skillContext: 'arithmetic', difficulty: 'hard', skillApplied: true };
    const next = { ...existing, skillContext: 'checking-a-configuration' };
    assert.deepEqual(preferredQuestions([existing, next], [answer(0, 'arithmetic', true)]), [next]);
    assert.deepEqual(preferredQuestions([existing], [answer(0, 'arithmetic', true)]), [existing]);
});

test('a seeded session replays its choices and continues identically after reload', () => {
    const technology = { key: 'css', data: css };
    const uninterrupted = new DiagnosticSession(technology, { seed: 416 });
    const second = new DiagnosticSession(technology, { seed: 416 });
    const appearance = (q) => [q.templateId, q.options, q.code, q.parameters];
    for (let index = 0; index < 20; index++) {
        assert.deepEqual(appearance(uninterrupted.current), appearance(second.current));
        uninterrupted.submit(uninterrupted.current.correctIds);
        second.submit(second.current.correctIds);
    }
    const resumed = new DiagnosticSession(technology, { saved: JSON.parse(JSON.stringify(second.state)) });
    while (uninterrupted.current) {
        assert.deepEqual(appearance(uninterrupted.current), appearance(resumed.current));
        uninterrupted.submit(uninterrupted.current.correctIds);
        resumed.submit(resumed.current.correctIds);
    }
    assert.equal(resumed.current, null);
});

test('active v2/v3 attempts rescore unchanged questions and do not credit changed items to v4 skills', () => {
    const technology = { key: 'css', data: only(css, 'box-model') };
    for (const version of [2, 3]) {
        const session = new DiagnosticSession(technology, { random: () => 0 });
        const question = session.current;
        session.submit([question.correctIds[0], wrong(question)]);
        const saved = structuredClone(session.state);
        saved.version = version;
        saved.answers[0].score = version === 2 ? 0 : saved.answers[0].score;
        const migrated = new DiagnosticSession(technology, { saved, random: () => 0 });
        assert.equal(migrated.state.version, ALGORITHM_VERSION);
        assert.equal(migrated.state.attemptId, saved.attemptId);
        assert.equal(migrated.current.id, saved.queue[saved.questionIndex].id);
        assert.ok(Math.abs(migrated.state.answers[0].score - 1 / 6) < 1e-10);
        assert.equal(migrated.state.answers[0].coreSkillId, 'border-box');
        saved.queue[0].prompt = 'Історична редакція питання?';
        const changed = new DiagnosticSession(technology, { saved, random: () => 0 });
        assert.equal(changed.state.answers[0].coreSkillId, undefined);
        assert.equal(changed.result().topics[0].supplementalEvidence[0].prompt, saved.queue[0].prompt);
    }
});
