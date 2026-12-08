import { validPrediction, validReview } from './practiceAssessment.mjs';
import { PRACTICE_REVISION, practiceTasks } from './practiceTasks.mjs';

function rate(errors, total, enrolled = total) {
    const missing = enrolled - total;
    const missingBounds = enrolled ? [errors / enrolled, (errors + missing) / enrolled] : null;
    if (!total) return { errors, total, missing, proportion: null, wilson95: null, missingBounds };
    const z = 1.959963984540054;
    const proportion = errors / total;
    const denominator = 1 + z ** 2 / total;
    const middle = (proportion + z ** 2 / (2 * total)) / denominator;
    const radius = z * Math.sqrt(proportion * (1 - proportion) / total + z ** 2 / (4 * total ** 2)) / denominator;
    return { errors, total, missing, proportion, wilson95: [Math.max(0, middle - radius), Math.min(1, middle + radius)], missingBounds };
}

function benchmark(prediction, reviews) {
    if (reviews.length < 2) return { result: 'awaiting-reviews', criteria: {} };
    const criteria = Object.fromEntries(Object.keys(practiceTasks[prediction.topicId].outcomes).map((key) => {
        const votes = reviews.map((review) => review.ratings[key].state);
        const verdict = ['pass', 'fail', 'unscorable'].find((state) => votes.filter((vote) => vote === state).length >= 2);
        return [key, verdict ?? 'unresolved-review'];
    }));
    const verdicts = Object.values(criteria);
    const result = ['fail', 'unresolved-review', 'unscorable'].find((state) => verdicts.includes(state)) ?? 'pass';
    return { result, criteria };
}

function stats(rows, field) {
    const matrix = { skip: { pass: 0, fail: 0 }, study: { pass: 0, fail: 0 }, defer: { pass: 0, fail: 0 } };
    const enrolled = { skip: 0, study: 0, defer: 0 };
    for (const { prediction, result } of rows) {
        const decision = prediction[field];
        enrolled[decision]++;
        if (result === 'pass' || result === 'fail') matrix[decision][result]++;
    }
    const decided = enrolled.skip + enrolled.study;
    return {
        enrolled, matrix,
        coverage: { decided, total: rows.length, proportion: rows.length ? decided / rows.length : null },
        falseSkip: rate(matrix.skip.fail, matrix.skip.pass + matrix.skip.fail, enrolled.skip),
        unnecessaryStudy: rate(matrix.study.pass, matrix.study.pass + matrix.study.fail, enrolled.study),
    };
}

function skillStats(rows, keys, field) {
    return Object.fromEntries(keys.map((key) => {
        const assigned = rows.filter(({ prediction }) => prediction[field].includes(key));
        const pass = assigned.filter(({ criteria }) => criteria[key] === 'pass').length;
        const fail = assigned.filter(({ criteria }) => criteria[key] === 'fail').length;
        return [key, rate(pass, pass + fail, assigned.length)];
    }));
}

export function analyzePilot(predictions, reviews) {
    const unique = new Map();
    const participants = new Set();
    const instrumentIds = new Set();
    for (const prediction of predictions) {
        if (!validPrediction(prediction)) throw new Error('Invalid prediction or incompatible instrument revision');
        const audit = prediction.audit;
        instrumentIds.add(audit ? JSON.stringify([audit.algorithmVersion, audit.primaryVersion, audit.bank, audit.profiles]) : 'legacy');
        if (instrumentIds.size > 1) throw new Error('Incompatible diagnostic editions. Analyze each edition separately.');
        const previous = unique.get(prediction.id);
        if (previous && previous.participantId === prediction.participantId && previous.topicId === prediction.topicId &&
            previous.theory === prediction.theory && previous.decision === prediction.decision &&
            JSON.stringify(previous.theoryTargets) === JSON.stringify(prediction.theoryTargets) &&
            JSON.stringify(previous.studyTargets) === JSON.stringify(prediction.studyTargets) &&
            JSON.stringify(previous.audit) === JSON.stringify(prediction.audit)) continue;
        if (previous || participants.has(prediction.participantId)) throw new Error('Conflicting assignment for participant ' + prediction.participantId);
        unique.set(prediction.id, prediction);
        participants.add(prediction.participantId);
    }

    const reviewersBySubmission = new Map();
    let unknownReviews = 0;
    for (const review of reviews) {
        if (!validReview(review) || review.form !== 'benchmark') throw new Error('Expected a compatible benchmark review');
        const prediction = unique.get(review.submissionId);
        if (!prediction) {
            unknownReviews++;
            continue;
        }
        if (prediction.topicId !== review.topicId) throw new Error('Review and assignment topics differ for ' + review.submissionId);
        const reviewers = reviewersBySubmission.get(review.submissionId) ?? new Map();
        const previous = reviewers.get(review.reviewer);
        if (previous && Object.keys(review.ratings).some((key) =>
            previous.ratings[key].state !== review.ratings[key].state || previous.ratings[key].note !== review.ratings[key].note)) {
            throw new Error('Conflicting reviews from the same evaluator for ' + review.submissionId);
        }
        reviewers.set(review.reviewer, review);
        if (reviewers.size > 3) throw new Error('Expected two reviews and at most one adjudication for ' + review.submissionId);
        reviewersBySubmission.set(review.submissionId, reviewers);
    }

    const topics = {};
    for (const [topicId, task] of Object.entries(practiceTasks)) {
        const rows = [...unique.values()].filter((prediction) => prediction.topicId === topicId).map((prediction) => {
            const ratings = [...(reviewersBySubmission.get(prediction.id)?.values() ?? [])];
            return { prediction, ...benchmark(prediction, ratings), ratings };
        });
        const counts = { pass: 0, fail: 0, 'awaiting-reviews': 0, 'unresolved-review': 0, unscorable: 0 };
        const criteria = Object.keys(task.outcomes);
        let compared = 0;
        let agreed = 0;
        for (const row of rows) {
            counts[row.result]++;
            for (const [index, first] of row.ratings.entries()) {
                for (const second of row.ratings.slice(index + 1)) {
                    for (const key of criteria) {
                        compared++;
                        if (first.ratings[key].state === second.ratings[key].state) agreed++;
                    }
                }
            }
        }
        const observed = (key) => rows.map(({ prediction }) => prediction.audit?.[key]).filter(Number.isFinite);
        const mean = (values) => ({ count: values.length, mean: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null });
        topics[topicId] = {
            participants: rows.length, benchmark: counts,
            diagnosticWorkload: { questions: mean(observed('answerCount')), durationMs: mean(observed('durationMs')) },
            reviewerPairAgreement: { agreed, compared },
            theoryOnly: stats(rows, 'theory'), withPractice: stats(rows, 'decision'),
            unnecessaryStudyBySkill: {
                theoryOnly: skillStats(rows, criteria, 'theoryTargets'),
                withPractice: skillStats(rows, criteria, 'studyTargets'),
            },
        };
    }
    return { revision: PRACTICE_REVISION, participants: unique.size, unknownReviews, topics };
}
