import { PRACTICE_REVISION, practiceTasks } from './practiceTasks.mjs';
import { ALGORITHM_VERSION } from './soupEngine.mjs';

export const MAX_SOLUTION_LENGTH = 16000;
const decisions = new Set(['skip', 'study', 'defer']);
const states = new Set(['pass', 'fail', 'unscorable']);
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const reviewerCodePattern = /^[a-z0-9][a-z0-9_-]{1,23}$/;

const isMap = (value) => value && typeof value === 'object' && !Array.isArray(value);
const isTopic = (topicId) => typeof topicId === 'string' && Object.hasOwn(practiceTasks, topicId);
const isUuid = (value) => typeof value === 'string' && uuid.test(value);

export function validatePracticeCatalog(catalog) {
    for (const [topicId, task] of Object.entries(practiceTasks)) {
        const required = catalog.topics.get(topicId)?.outcomeIds.filter((id) => catalog.outcomes.get(id).required);
        const assessed = Object.values(task.outcomes).map((id) => topicId + '/' + id);
        if (!required || new Set(assessed).size !== assessed.length || assessed.length !== required.length ||
            required.some((id) => !assessed.includes(id))) throw new Error('Incomplete rubric for ' + topicId);
        for (const form of [task.practice, task.benchmark]) {
            if (!form.prompt || Object.keys(form.rubric).length !== assessed.length ||
                Object.keys(task.outcomes).some((key) => !form.rubric[key])) throw new Error('Incomplete task form for ' + topicId);
        }
    }
}

export function validSubmission(row) {
    return row?.type === 'soup-solution' && row.revision === PRACTICE_REVISION && isUuid(row.id) &&
        isTopic(row.topicId) && (row.form === 'practice' || row.form === 'benchmark') &&
        typeof row.source === 'string' && row.source.trim() !== '' && row.source.length <= MAX_SOLUTION_LENGTH;
}

export function createSubmission(topicId, form, source, id = globalThis.crypto.randomUUID()) {
    const submission = { type: 'soup-solution', revision: PRACTICE_REVISION, id, topicId, form, source };
    return validSubmission(submission) ? submission : null;
}

export function validReview(review, submission) {
    if (review?.type !== 'soup-review' || review.revision !== PRACTICE_REVISION ||
        !isUuid(review.submissionId) || !isTopic(review.topicId) ||
        (review.form !== 'practice' && review.form !== 'benchmark') ||
        typeof review.reviewer !== 'string' || !reviewerCodePattern.test(review.reviewer) || !isMap(review.ratings)) return false;
    if (submission && (!validSubmission(submission) || submission.id !== review.submissionId ||
        submission.form !== review.form || submission.topicId !== review.topicId)) return false;
    const criteria = Object.keys(practiceTasks[review.topicId].outcomes);
    return Object.keys(review.ratings).length === criteria.length && criteria.every((id) => {
        const rating = review.ratings[id];
        return states.has(rating?.state) && typeof rating.note === 'string' && rating.note.length <= 320 &&
            (rating.state === 'pass' || rating.note.trim().length > 0);
    });
}

export function createReview(submission, reviewer, ratings) {
    if (!validSubmission(submission)) return null;
    const review = {
        type: 'soup-review', revision: PRACTICE_REVISION, submissionId: submission.id,
        topicId: submission.topicId, form: submission.form, reviewer, ratings,
    };
    return validReview(review, submission) ? review : null;
}

export function canRecordReview(review, submission, previous) {
    if (!validSubmission(submission) || !validReview(review, submission)) return false;
    if (!validReview(previous, submission)) return true;
    const criteria = Object.keys(previous.ratings);
    return criteria.every((key) => previous.ratings[key].state === 'unscorable' ||
        previous.ratings[key].state === review.ratings[key].state) &&
        criteria.some((key) => previous.ratings[key].state === 'unscorable' && review.ratings[key].state !== 'unscorable');
}

export function practiceDecision(topic, record, attemptId) {
    const task = Object.hasOwn(practiceTasks, topic.id) ? practiceTasks[topic.id] : null;
    const submission = record?.attemptId === attemptId &&
        validSubmission(record.submission) && record.submission.topicId === topic.id && record.submission.form === 'practice'
        ? record.submission : null;
    const review = validReview(record?.review, submission) && submission ? record.review : null;
    const failed = review ? Object.entries(review.ratings).filter(([, value]) => value.state === 'fail')
        .map(([key, value]) => ({ id: topic.id + '/' + task.outcomes[key], note: value.note })) : [];
    const practical = Object.fromEntries(Object.entries(review?.ratings ?? {}).map(([key, value]) =>
        [topic.id + '/' + task.outcomes[key], value]));
    const disagreements = topic.skills.filter((skill) => {
        const state = practical[skill.id]?.state;
        return (state === 'pass' && ['gap', 'review'].includes(skill.status)) ||
            (state === 'fail' && skill.status === 'confirmed');
    }).map((skill) => skill.id);
    const theory = topic.status === 'practice' ? 'skip' : topic.status === 'study' ? 'study' : 'defer';
    const gaps = new Set(topic.skills.filter((skill) => skill.required && skill.status === 'gap').map((skill) => skill.id));
    const theoryTargets = Object.entries(task?.outcomes ?? {}).filter(([, id]) => gaps.has(topic.id + '/' + id)).map(([key]) => key);
    for (const [key, value] of Object.entries(review?.ratings ?? {})) {
        if (value.state === 'pass') gaps.delete(topic.id + '/' + task.outcomes[key]);
    }
    for (const item of failed) gaps.add(item.id);
    const studyTargets = Object.entries(task?.outcomes ?? {}).filter(([, id]) => gaps.has(topic.id + '/' + id)).map(([key]) => key);
    let decision = 'defer';
    if (gaps.size) decision = 'study';
    else if (theory === 'skip' && review && Object.values(review.ratings).every(({ state }) => state === 'pass')) decision = 'skip';
    return { task, submission, review, failed, practical, disagreements, theory, decision, theoryTargets, studyTargets };
}

function validTargets(targets, decision, criteria) {
    return Array.isArray(targets) && new Set(targets).size === targets.length &&
        targets.every((key) => criteria.includes(key)) && (decision === 'study' ? targets.length > 0 : targets.length === 0);
}

export function validPrediction(row) {
    if (row?.type !== 'soup-prediction' || row.revision !== PRACTICE_REVISION || !isUuid(row.id) || !isUuid(row.participantId) ||
        !isTopic(row.topicId) || !decisions.has(row.theory) || !decisions.has(row.decision) ||
        (row.decision === 'skip' && row.theory !== 'skip')) return false;
    if (row.audit !== undefined && !validPilotAudit(row.audit)) return false;
    const criteria = Object.keys(practiceTasks[row.topicId].outcomes);
    return validTargets(row.theoryTargets, row.theory, criteria) && validTargets(row.studyTargets, row.decision, criteria);
}

function validPilotAudit(audit) {
    if (!audit || typeof audit.recordedAt !== 'string' || !Number.isFinite(Date.parse(audit.recordedAt)) ||
        !Number.isInteger(audit.algorithmVersion) || audit.algorithmVersion < 5 ||
        !Number.isInteger(audit.primaryVersion) || audit.primaryVersion < 2 || audit.primaryVersion > audit.algorithmVersion ||
        !['bank', 'profiles'].every((key) => typeof audit[key] === 'string' && /^[a-f\d]{64}$/.test(audit[key]))) return false;
    return ['answerCount', 'durationMs', 'seed'].every((key) =>
        audit[key] === null || (Number.isSafeInteger(audit[key]) && audit[key] >= 0));
}

export function freezePrediction(topicId, { theory, decision, theoryTargets, studyTargets }, ids = {}, edition = null) {
    const row = {
        type: 'soup-prediction', revision: PRACTICE_REVISION, topicId, theory, decision,
        theoryTargets: [...theoryTargets], studyTargets: [...studyTargets],
        id: ids.id ?? globalThis.crypto.randomUUID(), participantId: ids.participantId ?? globalThis.crypto.randomUUID(),
        ...(edition && { audit: { ...edition, algorithmVersion: ALGORITHM_VERSION, recordedAt: new Date().toISOString() } }),
    };
    return validPrediction(row) ? row : null;
}
