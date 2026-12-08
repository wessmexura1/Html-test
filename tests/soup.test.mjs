import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { evaluateTopic, nextStep, scoreAnswer, consistencyOf, limitsFor, technologyResult, formatScore, chooseQuestion, bankEvidenceCapacity } from '../soupEngine.mjs';
import { assessmentRevision, makeBank, instantiate, questionRevision, restoreQuestionVariant } from '../questionBank.mjs';
import html from '../questionData.mjs';
import css from '../cssQuestionData.mjs';
import git from '../gitQuestionData.mjs';
import react from '../reactQuestionData.mjs';
import javascript from '../jsQuestionData.mjs';
const technologies = [['html', html], ['css', css], ['git', git], ['react', react], ['javascript', javascript]];

const topic = { slug: 'sample', name: 'Sample' };
const evidence = (sequence) => sequence.map(([difficulty, score, skill, extra = {}], index) => ({
    id: `q${index}`, templateId: `template${index}`, slug: topic.slug,
    difficulty, score, skipped: score === null,
    microSkill: skill || `${difficulty}-${index}`, context: skill || `${difficulty}-${index}`,
    transfer: false, selected: ['a'], ...extra,
}));
const core = [['medium', 1], ['hard', 1], ['medium', 1], ['hard', 1]];

test('reordering authored questions preserves stable IDs, keys and skill interpretation', () => {
    for (const [key, data] of technologies) {
        const original = makeBank({ key, data });
        const reordered = makeBank({ key, data: data.map((topic) => ({
            ...topic, easy: topic.easy.toReversed(), medium: topic.medium.toReversed(), hard: topic.hard.toReversed(),
        })) });
        const byId = new Map(reordered.map((q) => [q.templateId, q]));
        for (const question of original) {
            const match = byId.get(question.templateId);
            assert.equal(questionRevision(match), questionRevision(question), question.templateId);
            assert.equal(assessmentRevision(match), assessmentRevision(question), question.templateId);
        }
    }
});

test('selectable formats and chance of a full uniform guess are distinct from difficulty', () => {
    const bank = makeBank({ key: 'html', data: html });
    const easy = bank.find((q) => q.difficulty === 'easy');
    const medium = bank.find((q) => q.difficulty === 'medium');
    const strict = bank.find((q) => q.difficulty === 'hard' && q.responseType === 'multiple-choice');
    assert.equal(easy.guessProbability, 0.25);
    assert.equal(medium.guessProbability, 0.1);
    assert.equal(strict.guessProbability, 1 / 15);
    assert.equal(strict.scoringMode, 'strict');
});

test('all generated map variants retain the key, distractor identity and context', () => {
    const question = makeBank({ key: 'javascript', data: javascript }).find((q) => q.templateId === 'javascript-js-arrays-hard-0');
    const variants = new Set();
    for (let i = 0; i < 6; i++) {
        const generated = instantiate(question, () => (i + 0.5) / 6);
        const rendered = restoreQuestionVariant(question, generated.parameters);
        const output = [];
        runInNewContext(generated.code, { console: { log: (...args) => output.push(args.join(' ')) } });
        variants.add(generated.code);
        assert.equal(output[0], generated.options.find((item) => generated.correctIds.includes(item.id)).text);
        assert.equal(new Set(generated.options.map(({ text }) => text)).size, 4);
        assert.equal(questionRevision(rendered), questionRevision(generated));
        assert.equal(assessmentRevision(generated), assessmentRevision(question));
    }
    assert.equal(variants.size, 6);
});
const withConsistency = (answers) => {
    for (const answer of answers.slice(0, 2)) {
        answer.consistencyGroupId = 'sample/verified';
        answer.consistencyClaims = { a: true };
    }
    return answers;
};
const score = (sequence, { consistency = false } = {}) => evaluateTopic(topic, consistency ? withConsistency(evidence(sequence)) : evidence(sequence));

test('complete and partial answers use stable option IDs, reject bad and duplicate selections', () => {
    const q = { correctIds: ['a', 'b'] };
    assert.equal(scoreAnswer(q, ['b', 'a']), 1);
    assert.equal(scoreAnswer(q, ['b']), 0.5);
    for (const invalid of [[], ['a', 'x'], ['x'], ['a', 'a'], ['a', 'b', 'x']]) assert.equal(scoreAnswer(q, invalid), 0);
    assert.equal(scoreAnswer({ correctIds: ['a'] }, ['a']), 1);
    const medium = { difficulty: 'medium', correctIds: ['a', 'b'], options: 'abcde'.split('').map((id) => ({ id })) };
    assert.equal(scoreAnswer(medium, ['a', 'b']), 1);
    assert.equal(scoreAnswer(medium, ['a']), 0.5);
    assert.ok(Math.abs(scoreAnswer(medium, ['a', 'c']) - 1 / 6) < 1e-10);
    assert.equal(scoreAnswer(medium, ['c', 'd']), 0);
    assert.equal(scoreAnswer(medium, ['a', 'invalid']), 0);
    assert.equal(scoreAnswer({ ...medium, difficulty: 'hard' }, ['a', 'c']), 0);
});

test('Medium scoring distinguishes mixed knowledge without rewarding extra selections', () => {
    const question = { difficulty: 'medium', correctIds: ['a', 'b'], options: 'abcde'.split('').map((id) => ({ id })) };
    const choices = question.options.map((option) => option.id);
    const oneChoiceMean = choices.reduce((sum, id) => sum + scoreAnswer(question, [id]), 0) / choices.length;
    const pairs = choices.flatMap((id, index) => choices.slice(index + 1).map((other) => [id, other]));
    const twoChoiceMean = pairs.reduce((sum, pair) => sum + scoreAnswer(question, pair), 0) / pairs.length;
    assert.ok(Math.abs(oneChoiceMean - 0.2) < 1e-10);
    assert.ok(Math.abs(twoChoiceMean - 0.2) < 1e-10);
    assert.equal(pairs.filter((pair) => scoreAnswer(question, pair) === 1).length, 1);
    assert.equal(score([['medium', 1], ['hard', 1], ['medium', 1 / 6], ['hard', 1]]).mediumConfirmed, 1);
});

test('four perfect independent answers yield 89 and do not synthesize EasyRate', () => {
    const result = score(core);
    assert.equal(result.topicScore, 89);
    assert.equal(result.evidenceCap, 89);
    assert.equal(result.easyRate, null);
    assert.equal(result.baseKnowledgeConfirmed, true);
    assert.equal(result.mediumConfirmed, 2);
});

test('three diverse Hard confirmations reach 94; unchecked consistency is reported but not penalized', () => {
    assert.equal(score([...core, ['hard', 1]]).topicScore, 94);
    assert.equal(score([...core, ['hard', 1, null, { transfer: true }]]).topicScore, 100);
    assert.equal(score([...core, ['hard', 1, null, { transfer: true }]]).consistencyStatus, 'NotChecked');
    assert.equal(score([...core, ['hard', 1, null, { transfer: true }]], { consistency: true }).topicScore, 100);
});

test('different microSkills in one context cannot claim transfer across contexts', () => {
    const answers = evidence([...core, ['hard', 1, null, { transfer: true }]]);
    for (const answer of answers) if (answer.difficulty === 'hard') answer.context = 'same-scenario';
    const result = evaluateTopic(topic, answers);
    assert.equal(result.hardMicroSkillCount, 3);
    assert.equal(result.hardContextCount, 1);
    assert.equal(result.topicScore, 89);
    answers[1].context = 'other-scenario';
    answers[4].context = 'third-scenario';
    assert.equal(evaluateTopic(topic, answers).topicScore, 100);
    assert.equal(evaluateTopic(topic, withConsistency(answers)).topicScore, 100);
});

test('extra partial answer reduces rate without replacing confirmations', () => {
    const result = score([...core, ['hard', 1, null, { transfer: true }], ['medium', 0.5]], { consistency: true });
    assert.equal(result.mediumConfirmed, 2);
    assert.equal(result.hardConfirmed, 3);
    assert.ok(Math.abs(result.topicScore - 95.8333333333) < 0.0001);
    const partial = score([['medium', 1], ['hard', 1], ['medium', 0.5], ['hard', 1]]);
    assert.equal(partial.mediumRate, 75);
    assert.equal(partial.mediumConfirmed, 1);
    assert.ok(partial.topicScore === null || partial.topicScore < 85);
});

test('partial theoretical Hard is not a Hard confirmation', () => {
    const r = score([['medium', 1], ['hard', 1], ['medium', 1], ['hard', 0.5]]);
    assert.equal(r.hardRate, 75);
    assert.equal(r.hardConfirmed, 1);
    assert.ok(r.topicScore < 85);
});

test('an early Hard error needs three independent full Hard answers to recover; skips are excluded', () => {
    const one = score([['medium', 1], ['hard', 0], ['medium', 1], ['hard', 1], ['hard', 1], ['hard', 1, null, { transfer: true }]]);
    assert.equal(one.hardRecovered, true);
    assert.equal(one.scoreCap, 100);
    assert.ok(Math.abs(one.topicScore - 91.6666666667) < 1e-8);
    const pendingRecovery = score([['medium', 1], ['hard', 0], ['medium', 1], ['hard', 1], ['hard', 1]]);
    assert.equal(pendingRecovery.scoreCap, 89);
    assert.equal(nextStep(topic, evidence([['medium', 1], ['hard', 0], ['medium', 1], ['hard', 1], ['hard', 1]]), { bankCapacity: 100 }).reason, 'hard-recovery');
    const two = score([['medium', 1], ['hard', 0], ['medium', 1], ['hard', 0], ['hard', 1]]);
    assert.equal(two.scoreCap, 84.99);
    assert.ok(two.topicScore < 85);
    const skip = score([['medium', 1], ['hard', null], ['hard', 1], ['medium', 1], ['hard', 1]]);
    assert.equal(skip.hardRate, 100);
    assert.equal(skip.scoreCap, 100);
    assert.equal(skip.topicScore, 89);
});

test('same microSkill cannot unlock independent evidence', () => {
    const r = score([['medium', 1, 'same'], ['hard', 1], ['medium', 1, 'same'], ['hard', 1], ['hard', 1, null, { transfer: true }]]);
    assert.equal(r.mediumMicroSkillCount, 1);
    assert.ok(r.topicScore === null || r.topicScore < 85);
    const h = score([['medium', 1], ['hard', 1, 'same'], ['medium', 1], ['hard', 1, 'same']]);
    assert.ok(h.topicScore < 85);
});

test('Easy error is evidence for zero, while skips are not', () => {
    assert.equal(score([['medium', 0], ['easy', 0]]).topicScore, 0);
    assert.equal(score([['medium', null], ['medium', null]]).dataStatus, 'NotEvaluated');
    assert.equal(score([['medium', 0], ['easy', null]]).dataStatus, 'InsufficientData');
    assert.equal(score([['medium', 0], ['easy', 1], ['medium', 0]]).topicScore, 64.99);
    assert.ok(Math.abs(score([['medium', 0], ['easy', 1], ['medium', 1]]).topicScore - 78.57142857) < 0.0001);
    assert.equal(score([['medium', 1]]).dataStatus, 'InsufficientData');
    assert.equal(score([['medium', 0], ['easy', 1]]).baseKnowledgeConfirmed, false);
});

test('two independent full Medium answers confirm the base even when Easy was asked', () => {
    const result = score([
        ['medium', 0.5, 'm1'],
        ['easy', 0, 'foundation'],
        ['medium', 1, 'm2'],
        ['medium', 1, 'm3'],
    ]);
    assert.equal(result.mediumConfirmed, 2);
    assert.equal(result.mediumMicroSkillCount, 2);
    assert.equal(result.baseKnowledgeConfirmed, true);
});

test('a failed first Medium needs Easy and a separate Medium before the base is confirmed', () => {
    const first = evidence([['medium', 1 / 6, 'm1']]);
    assert.equal(nextStep(topic, first).difficulty, 'easy');
    const withEasy = evidence([['medium', 1 / 6, 'm1'], ['easy', 1, 'foundation']]);
    assert.equal(evaluateTopic(topic, withEasy).baseKnowledgeConfirmed, false);
    assert.equal(nextStep(topic, withEasy).difficulty, 'medium');
    const withMedium = evidence([['medium', 1 / 6, 'm1'], ['easy', 1, 'foundation'], ['medium', 1, 'm2']]);
    assert.equal(evaluateTopic(topic, withMedium).baseKnowledgeConfirmed, true);
    assert.equal(nextStep(topic, withMedium).reason, 'medium-confirmation');
});

test('v3 legacy planner: M H M H H; weak and partial first answers go to Easy', () => {
    const sequence = [];
    for (const difficulty of ['medium', 'hard', 'medium', 'hard', 'hard']) {
        assert.equal(nextStep(topic, evidence(sequence)).difficulty, difficulty);
        sequence.push([difficulty, 1]);
    }
    sequence[4][3] = { transfer: true };
    assert.equal(nextStep(topic, evidence(sequence)), null);
    assert.equal(nextStep(topic, evidence([['medium', 0.5]])).difficulty, 'easy');
    assert.equal(nextStep(topic, evidence([['medium', 0], ['easy', 0]])).reason, 'foundation-confirmation');
    assert.equal(nextStep(topic, evidence([['medium', 0], ['easy', 1]])).difficulty, 'medium');
    assert.equal(nextStep(topic, evidence([['medium', 1], ['hard', null]])).difficulty, 'hard');
    assert.equal(nextStep(topic, evidence([['medium', 1], ['hard', 1], ['medium', 0.5]])).difficulty, 'medium');
});

test('the next Hard is requested only when it can add missing high-band evidence', () => {
    assert.equal(nextStep(topic, evidence(core), { bankCapacity: 89 }), null);
    const threeWithoutTransfer = evidence([...core, ['hard', 1]]);
    const transferStep = nextStep(topic, threeWithoutTransfer, { bankCapacity: 100 });
    assert.equal(transferStep.reason, 'third-hard');
    assert.equal(transferStep.needTransfer, true);
    assert.equal(nextStep(topic, threeWithoutTransfer, { bankCapacity: 94 }), null);
    threeWithoutTransfer[4].transfer = true;
    threeWithoutTransfer[4].context = threeWithoutTransfer[3].context;
    const contextStep = nextStep(topic, threeWithoutTransfer, { bankCapacity: 100 });
    assert.equal(contextStep.reason, 'third-hard');
    assert.equal(contextStep.needContext, true);
});

test('consistency uses semantic claims; a third independent correct check resolves the conflict', () => {
    const a = (value, id, result) => ({ templateId: id, score: result, selected: ['a'], consistencyGroupId: 'g', consistencyClaims: { a: value } });
    assert.equal(consistencyOf([a(true, '1', 1), a(false, '2', 0)]).consistencyResolved, false);
    assert.equal(consistencyOf([a(true, '1', 1), a(false, '2', 0), a(true, '3', 1)]).consistencyResolved, true);
    assert.equal(consistencyOf([a(true, '1', 1), a(false, '2', 0), a(true, '1', 1)]).consistencyResolved, false);
    assert.equal(consistencyOf(evidence([['medium', 1], ['hard', 0]])).consistencyResolved, true);
    const answers = evidence(core);
    Object.assign(answers[0], a(true, '1', 1));
    Object.assign(answers[1], a(false, '2', 0));
    const r = evaluateTopic(topic, answers);
    assert.ok(r.topicScore < 85);
});

test('absence of a linked pair is reported as unchecked, not as verified consistency', () => {
    const unchecked = consistencyOf(evidence(core));
    assert.equal(unchecked.consistencyStatus, 'NotChecked');
    assert.equal(unchecked.consistencyChecked, false);
    assert.equal(unchecked.consistencyResolved, true);
    assert.equal(unchecked.consistencyVerified, false);
    const linked = [
        { templateId: 'a', skipped: false, score: 1, selected: ['x'], consistencyGroupId: 'g', consistencyClaims: { x: true } },
        { templateId: 'b', skipped: false, score: 1, selected: ['x'], consistencyGroupId: 'g', consistencyClaims: { x: true } },
    ];
    assert.equal(consistencyOf(linked).consistencyStatus, 'Consistent');
    assert.equal(consistencyOf(linked).consistencyChecked, true);
    assert.equal(consistencyOf(linked).consistencyVerified, true);
});

test('bank evidence ceiling separates item-bank limits from learner mistakes', () => {
    const htmlBank = makeBank({ key: 'html', data: html });
    const cssBank = makeBank({ key: 'css', data: css });
    const reactBank = makeBank({ key: 'react', data: react });
    assert.equal(bankEvidenceCapacity(htmlBank, 'basics'), 89);
    assert.equal(bankEvidenceCapacity(htmlBank, 'seo'), 100);
    assert.equal(bankEvidenceCapacity(cssBank, 'responsive'), 100);
    assert.equal(bankEvidenceCapacity(reactBank, 'components'), 100);
    assert.equal(bankEvidenceCapacity(htmlBank, 'head'), 100);
    assert.equal(bankEvidenceCapacity(cssBank, 'box-model'), 100);
});

test('coverage and routing use real evaluated scores before display', () => {
    const r = technologyResult([{ dataStatus: 'Evaluated', topicScore: 95 }, { dataStatus: 'InsufficientData', topicScore: null }]);
    assert.equal(r.technologyScore, null);
    assert.equal(r.provisionalScore, 95);
    assert.equal(r.technologyCoverage, 50);
    assert.equal(r.status, 'Incomplete');
    assert.equal(formatScore(84.99), '84.99%');
    assert.equal(formatScore(null), '—');
    assert.deepEqual([9, 14, 17].map((n) => limitsFor(n).total), [47, 73, 89]);
});

test('bank metadata is complete; shuffled options retain identity; generated values stay coherent', () => {
    for (const [key, data] of technologies) {
        const bank = makeBank({ key, data });
        for (const q of bank) {
            assert.ok(q.microSkill && q.context && q.templateId);
            const rendered = instantiate(q, () => 0.3);
            assert.equal(scoreAnswer(rendered, q.correctIds), 1);
            assert.equal(new Set(rendered.options.map((o) => o.id)).size, q.options.length);
        }
    }
    const q = makeBank({ key: 'css', data: css }).find((q) => q.templateId === 'css-units-hard-0');
    for (const random of [0, 0.25, 0.5, 0.99]) {
        const instance = instantiate(q, () => random);
        assert.equal(instance.options.find((o) => o.id === instance.correctIds[0]).text, `${instance.parameters.font * instance.parameters.factor}px`);
    }
});

test('each consistency group can be resolved inside the same topic', () => {
    const grouped = new Map();
    for (const [key, data] of technologies) {
        for (const question of makeBank({ key, data }).filter((q) => q.consistencyGroupId)) {
            const groupKey = `${key}/${question.slug}/${question.consistencyGroupId}`;
            grouped.set(groupKey, [...(grouped.get(groupKey) || []), question]);
        }
    }
    for (const key of ['html/head', 'css/box-model', 'git/git-commands', 'react/use-effect', 'javascript/js-events']) {
    }
    for (const questions of grouped.values()) assert.ok(questions.length >= 3);
});

test('authored answer positions are balanced before per-session shuffling', () => {
    for (const [key, data] of technologies) {
        const groups = Map.groupBy(makeBank({ key, data }), (q) => `${q.difficulty}/${q.options.length}/${q.correctIds.length}`);
        for (const questions of groups.values()) {
            const optionCount = questions[0].options.length;
            const correctCount = questions[0].correctIds.length;
            const combinations = correctCount === 1
                ? Array.from({ length: optionCount }, (_, i) => `${i}`)
                : Array.from({ length: optionCount }, (_, i) =>
                    Array.from({ length: optionCount - i - 1 }, (_, j) => `${i},${i + j + 1}`),
                ).flat();
            const counts = Object.fromEntries(combinations.map((combination) => [combination, 0]));
            for (const question of questions) {
                const positions = question.options
                    .map((option, index) => question.correctIds.includes(option.id) ? index : null)
                    .filter((index) => index !== null)
                    .join(',');
                counts[positions]++;
            }
            const distribution = Object.values(counts);
            assert.ok(Math.max(...distribution) - Math.min(...distribution) <= 1);
        }
    }
});

test('new skills and unused questions are preferred on retest', () => {
    const bank = makeBank({ key: 'git', data: git });
    const candidates = bank.filter((q) => q.slug === 'git-commands' && q.difficulty === 'medium');
    const previous = [{ answers: candidates.slice(0, 4).map((q) => ({ templateId: q.templateId })) }];
    assert.equal(chooseQuestion(bank, 'git-commands', { difficulty: 'medium' }, new Set(), [], previous).templateId, candidates[4].templateId);
});

test('Hard selection prefers reviewed independent contexts when the bank provides them', () => {
    const candidates = [
        { slug: 'sample', difficulty: 'hard', templateId: 'unreviewed', microSkill: 'a', context: 'sample/unreviewed', transfer: false },
        { slug: 'sample', difficulty: 'hard', templateId: 'reviewed', microSkill: 'b', context: 'sample/application', transfer: true },
    ];
    assert.equal(chooseQuestion(candidates, 'sample', { difficulty: 'hard', reason: 'high-check' }, new Set(), [], [], () => 0).templateId, 'reviewed');
});

test('third Hard prefers genuine transfer over a new skill when transfer is missing', () => {
    const candidates = [
        { slug: 'sample', difficulty: 'hard', templateId: 'new-skill', microSkill: 'new', context: 'sample/new', transfer: false },
        { slug: 'sample', difficulty: 'hard', templateId: 'transfer', microSkill: 'known', context: 'sample/transfer', transfer: true },
    ];
    const prior = [{ slug: 'sample', difficulty: 'hard', score: 1, microSkill: 'known', context: 'sample/old' }];
    assert.equal(chooseQuestion(candidates, 'sample', { difficulty: 'hard', reason: 'third-hard', needTransfer: true, needContext: true }, new Set(), prior, [], () => 0).templateId, 'transfer');
});
