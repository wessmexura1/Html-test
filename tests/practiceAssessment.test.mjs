import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzePilot } from '../pilotAnalysis.mjs';
import { canRecordReview, createReview, createSubmission, freezePrediction, practiceDecision, validPrediction, validReview } from '../practiceAssessment.mjs';
import { practiceTasks } from '../practiceTasks.mjs';
import { reviewReceipt, verifyPilotReviews } from '../scripts/pilot-review-integrity.mjs';

const topicId = 'javascript/js-arrays';
const skills = practiceTasks[topicId].outcomes;
const uid = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const attemptId = 'saved-attempt';
const criterionRatings = (marks = {}) => Object.fromEntries(Object.keys(skills).map((key) => {
    const state = marks[key] ?? 'pass';
    return [key, { state, note: state === 'pass' ? '' : 'Observed behavior differs from the rubric' }];
}));
const topic = (status = 'practice', gaps = []) => ({
    id: topicId, status,
    skills: Object.values(skills).map((id) => ({ id: topicId + '/' + id, required: true, status: gaps.includes(id) ? 'gap' : 'confirmed' })),
});
const code = 'function available(rows) { /* candidate text */ }';

test('skip requires complete theory and a matching, complete practice review', () => {
    const submission = createSubmission(topicId, 'practice', code, uid(1));
    const review = createReview(submission, 'assessor-a', criterionRatings());
    const record = { attemptId, submission, review };
    assert.equal(practiceDecision(topic(), null, attemptId).decision, 'defer');
    assert.equal(practiceDecision(topic(), { ...record, review: null }, attemptId).decision, 'defer');
    assert.equal(practiceDecision(topic(), record, attemptId).decision, 'skip');
    assert.equal(practiceDecision(topic('check'), record, attemptId).decision, 'defer');
    assert.equal(practiceDecision(topic(), record, 'other-attempt').decision, 'defer');
    assert.equal(practiceDecision({ id: 'html/unknown', status: 'practice', skills: [] }, null, attemptId).decision, 'defer');
    const benchmark = createSubmission(topicId, 'benchmark', code, uid(1));
    assert.equal(practiceDecision(topic(), { ...record, review: createReview(benchmark, 'assessor-a', criterionRatings()) }, attemptId).decision, 'defer');
    assert.equal(validReview({ ...review, ratings: { filter: { state: 'pass', note: '' } } }, submission), false);
});

test('practical failure redirects only the relevant skill and an unclear criterion leaves a pause', () => {
    const submission = createSubmission(topicId, 'practice', code, uid(2));
    const review = createReview(submission, 'assessor-a', criterionRatings({ map: 'fail' }));
    const result = practiceDecision(topic('study', ['filter']), { attemptId, submission, review }, attemptId);
    assert.equal(result.decision, 'study');
    assert.deepEqual(result.theoryTargets, ['filter']);
    assert.deepEqual(result.studyTargets, ['map']);
    assert.deepEqual(result.failed.map(({ id }) => id), [topicId + '/map']);
    assert.deepEqual(result.disagreements, [topicId + '/filter', topicId + '/map']);
    assert.equal(result.practical[topicId + '/filter'].state, 'pass');
    const unclear = createReview(submission, 'assessor-a', criterionRatings({ copy: 'unscorable' }));
    assert.equal(practiceDecision(topic(), { attemptId, submission, review: unclear }, attemptId).decision, 'defer');
});

test('solution and review imports enforce identity, format and bounded text', () => {
    const submission = createSubmission(topicId, 'practice', '<section>Авторський текст</section>', uid(1));
    const review = createReview(submission, 'assessor-a', criterionRatings());
    assert.equal(submission.source, '<section>Авторський текст</section>');
    assert.equal(createSubmission(topicId, 'practice', '', uid(1)), null);
    assert.equal(createSubmission(topicId, 'practice', 'a'.repeat(16001), uid(1)), null);
    assert.equal(createSubmission('unknown', 'practice', 'x', uid(1)), null);
    assert.equal(validReview({ ...review, submissionId: uid(9) }, submission), false);
    assert.equal(validReview({ ...review, reviewer: ['assessor-a'] }, submission), false);
});

test('a supplementary review can resolve an unclear criterion and preserves determinate judgments', () => {
    const submission = createSubmission(topicId, 'practice', code, uid(7));
    const previous = createReview(submission, 'assessor-a', criterionRatings({ copy: 'unscorable', map: 'fail' }));
    const update = createReview(submission, 'assessor-a', criterionRatings({ map: 'fail' }));
    const override = createReview(submission, 'assessor-a', criterionRatings());
    assert.equal(canRecordReview(update, submission, previous), true);
    assert.equal(canRecordReview(override, submission, previous), false);
    assert.equal(canRecordReview(update, submission, update), false);
});

function prediction(n, theory, decision) {
    return freezePrediction(topicId, {
        theory, decision, theoryTargets: theory === 'study' ? ['map'] : [], studyTargets: decision === 'study' ? ['map'] : [],
    }, { id: uid(n), participantId: uid(n + 100) });
}

function judge(row, reviewer, marks) {
    const solution = createSubmission(row.topicId, 'benchmark', 'candidate', row.id);
    return createReview(solution, reviewer, criterionRatings(marks));
}

test('blinded benchmark analysis separates false skip, unnecessary study and missing comparisons', () => {
    const plans = [prediction(1, 'skip', 'skip'), prediction(2, 'study', 'study'), prediction(3, 'skip', 'skip'), prediction(4, 'skip', 'defer')];
    const review = judge(plans[0], 'rater-a', { map: 'fail' });
    const ratings = [review, review, judge(plans[0], 'rater-b', { map: 'fail' }),
        judge(plans[1], 'rater-a'), judge(plans[1], 'rater-b'), judge(plans[3], 'rater-a'), judge(plans[3], 'rater-b')];
    const output = analyzePilot([...plans, plans[0]], ratings);
    const result = output.topics[topicId];
    assert.equal(output.participants, 4);
    assert.equal(result.withPractice.falseSkip.errors, 1);
    assert.equal(result.withPractice.falseSkip.total, 1);
    assert.equal(result.withPractice.falseSkip.missing, 1);
    assert.deepEqual(result.withPractice.falseSkip.missingBounds, [0.5, 1]);
    assert.equal(result.withPractice.unnecessaryStudy.proportion, 1);
    assert.equal(result.theoryOnly.falseSkip.proportion, 0.5);
    assert.deepEqual(result.theoryOnly.coverage, { decided: 4, total: 4, proportion: 1 });
    assert.deepEqual(result.withPractice.coverage, { decided: 3, total: 4, proportion: 0.75 });
    assert.equal(result.unnecessaryStudyBySkill.withPractice.map.proportion, 1);
    assert.equal(result.benchmark['awaiting-reviews'], 1);
    assert.equal(result.reviewerPairAgreement.compared, 12);
    assert.ok(result.withPractice.falseSkip.wilson95[0] < 0.5);
    assert.equal(output.topics['html/forms'].withPractice.falseSkip.proportion, null);
    assert.equal(validPrediction({ ...plans[2], participantId: [plans[2].participantId] }), false);
    assert.throws(() => analyzePilot([plans[0], { ...plans[2], participantId: plans[0].participantId }], []), /Conflicting assignment/);
});

test('pilot forecasts preserve timing and reject pooled comparisons across instruments', () => {
    const edition = {
        bank: 'a'.repeat(64), profiles: 'b'.repeat(64), primaryVersion: 5,
        answerCount: 72, durationMs: 1_570_000, seed: 315,
    };
    const first = freezePrediction(topicId, {
        theory: 'skip', decision: 'defer', theoryTargets: [], studyTargets: [],
    }, { id: uid(31), participantId: uid(131) }, edition);
    assert.ok(first.audit.recordedAt);
    const output = analyzePilot([first], []).topics[topicId];
    assert.deepEqual(output.diagnosticWorkload.questions, { count: 1, mean: 72 });
    assert.deepEqual(output.withPractice.coverage, { decided: 0, total: 1, proportion: 0 });
    const second = { ...first, id: uid(32), participantId: uid(132), audit: { ...first.audit, bank: 'c'.repeat(64) } };
    assert.throws(() => analyzePilot([first, second], []), /Incompatible diagnostic editions/);
});

test('disagreement waits for an independent rating and absence of evidence is not failure', () => {
    const plan = prediction(1, 'skip', 'skip');
    const a = judge(plan, 'rater-a');
    const b = judge(plan, 'rater-b', { map: 'fail' });
    const c = judge(plan, 'rater-c', { map: 'fail' });
    assert.equal(analyzePilot([plan], [a, b]).topics[topicId].benchmark['unresolved-review'], 1);
    assert.equal(analyzePilot([plan], [a, b, c]).topics[topicId].benchmark.fail, 1);
    assert.throws(() => analyzePilot([plan], [a, { ...b, reviewer: 'rater-a' }]), /Conflicting reviews/);
    const unscorable = ['ra', 'rb'].map((reviewer) => judge(plan, reviewer, { map: 'unscorable' }));
    assert.equal(analyzePilot([plan], unscorable).topics[topicId].withPractice.falseSkip.total, 0);
});

test('an agreed mandatory failure counts even when another criterion is unscorable', () => {
    const plan = prediction(1, 'skip', 'skip');
    const reviews = ['rater-a', 'rater-b'].map((name) => judge(plan, name, { map: 'fail', copy: 'unscorable' }));
    const result = analyzePilot([plan], reviews).topics[topicId];
    assert.equal(result.benchmark.fail, 1);
    assert.equal(result.withPractice.falseSkip.total, 1);
    assert.equal(result.withPractice.falseSkip.errors, 1);
});

test('pilot receipts reject different solutions for the same ID and detect changed reviews', () => {
    const submission = createSubmission(topicId, 'benchmark', code, uid(1));
    const entry = (name, solution) => {
        const review = createReview(solution, name, criterionRatings());
        return { name, review, receipt: reviewReceipt(solution, review) };
    };
    const first = entry('rater-a', submission);
    const other = entry('rater-b', submission);
    assert.equal(verifyPilotReviews([first, other]).verified.length, 2);
    assert.equal(verifyPilotReviews([first, { ...other, receipt: null }]).unverified, 1);
    assert.throws(() => verifyPilotReviews([first, entry('rater-b', { ...submission, source: 'different code' })]), /Different solution revisions/);
    assert.throws(() => verifyPilotReviews([{ ...first, review: other.review }]), /Review receipt does not match/);
});
