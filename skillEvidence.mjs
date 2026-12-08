import { coreSkillsFor } from './skillProfiles.mjs';
import { assessmentRevision, questionRevision } from './questionBank.mjs';
import { ALGORITHM_VERSION, answerEvidenceType, scoreAnswer } from './soupEngine.mjs';

const contexts = (answers) => new Set(answers.map((answer) => answer.skillContext).filter(Boolean));
const evidenceType = (answer) => {
    if (answer.skipped) return 'skipped';
    if (answer.evidenceType) return answer.evidenceType;
    if (answer.score === 1) return 'full';
    if (answer.score === 0.5) return 'partial';
    return answer.score === 0 ? 'wrong' : 'mixed';
};
const isNegative = (answer) => ['wrong', 'mixed'].includes(evidenceType(answer));
const fullAnswers = (answers) => answers.filter((answer) => evidenceType(answer) === 'full');

export function observedResponse(question, selected, skipped) {
    return {
        selected: skipped ? [] : [...selected], skipped,
        score: skipped ? null : scoreAnswer(question, selected),
        evidenceType: answerEvidenceType(question, selected, skipped),
        misconceptionSignals: skipped ? [] : selected.map((id) => question.misconceptionIds?.[id]).filter(Boolean),
        testsMisconceptions: [...new Set(Object.values(question.misconceptionIds ?? {}))],
    };
}

export function skillAssessment(answers, version = ALGORITHM_VERSION) {
    const observed = answers.filter((answer) => !answer.skipped);
    const legacy = version === 4;
    const full = fullAnswers(observed);
    const lastError = observed.findLastIndex(legacy ? (answer) => answer.score < 0.5 : isNegative);
    const supporting = fullAnswers(observed.slice(lastError + 1));
    const applied = supporting.filter((answer) => answer.skillApplied);
    const anchored = supporting.some((answer) => answer.difficulty === 'medium');
    const confirmed = contexts(supporting).size >= 2 && applied.length && (anchored || contexts(applied).size >= 2);
    const lastFull = observed.findLastIndex((answer) => evidenceType(answer) === 'full');
    const wrong = observed.slice(lastFull + 1).filter((answer) => legacy ? answer.score === 0 : evidenceType(answer) === 'wrong');
    const gap = (!legacy || !full.length) && contexts(wrong).size >= (full.length ? 3 : 2);
    const status = confirmed ? 'confirmed' : gap ? 'gap' : observed.some((answer) => answer.score < 1) ? 'review'
        : full.length ? 'provisional' : 'unseen';
    const signals = new Map();
    for (const answer of observed) {
        if (evidenceType(answer) === 'full') {
            for (const id of answer.testsMisconceptions ?? []) signals.delete(id);
        }
        for (const id of answer.misconceptionSignals ?? []) {
            if (!signals.has(id)) signals.set(id, new Set());
            if (answer.skillContext) signals.get(id).add(answer.skillContext);
        }
    }
    const last = observed.at(-1);
    const time = (row) => Number.isFinite(row?.timestamp) ? row.timestamp : Date.parse(row?.timestamp);
    return {
        status, assessedContexts: contexts(observed).size, fullAnswers: full.length,
        supportingContexts: contexts(supporting).size, appliedContexts: contexts(applied).size,
        recentWrongContexts: contexts(wrong).size, conflicting: !confirmed && full.length > 0 && lastError !== -1,
        lastCheckedAt: Number.isFinite(time(last)) ? time(last) : null,
        latestNegativeAt: Number.isFinite(time(observed[lastError])) ? time(observed[lastError]) : null,
        misconceptions: [...signals].map(([id, evidence]) => ({ id, contexts: evidence.size })),
    };
}

export function skillStatus(answers) {
    return skillAssessment(answers).status;
}

export function skillEvidenceFor(technology, topic, answers, version) {
    return coreSkillsFor(technology, topic.slug).map(({ id, label }) => {
        const evidence = answers.filter((answer) => answer.slug === topic.slug && answer.coreSkillId === id);
        const assessment = skillAssessment(evidence, version);
        return { id, label, status: assessment.status, assessment, evidence };
    });
}

export const QUESTION_PRIORITY = {
    replaceSkip: 6, rewindToEasy: 5, deepen: 4, openSkill: 3, resolve: 2, corroborate: 1, supplemental: 0,
};

export function preferredQuestions(candidates, evidence) {
    const observed = evidence.filter((answer) => !answer.skipped);
    const supporting = fullAnswers(observed.slice(observed.findLastIndex(isNegative) + 1));
    const supported = contexts(supporting);
    const eligible = candidates.filter((question) => !supported.has(question.skillContext));
    const applied = supporting.some((answer) => answer.skillApplied);
    const anchor = supporting.some((answer) => answer.difficulty === 'medium');
    const before = contexts(observed);
    const testedActivities = new Set(supporting.map((answer) => answer.skillActivity));
    const signals = new Set(skillAssessment(observed).misconceptions.map(({ id }) => id));
    const ranks = (q) => [
        Number(!before.has(q.skillContext)),
        Number(q.difficulty !== 'easy'),
        Number(Object.values(q.misconceptionIds ?? {}).some((id) => signals.has(id))),
        Number(applied && !anchor ? q.difficulty === 'medium' : q.skillApplied === !applied),
        Number(!testedActivities.has(q.skillActivity)),
    ];
    const compare = (a, b) => {
        const left = ranks(a);
        const right = ranks(b);
        for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return right[i] - left[i];
        return 0;
    };
    eligible.sort(compare);
    return eligible.length ? eligible.filter((question) => compare(question, eligible[0]) === 0) : [];
}

export function selectSkillQuestion(technology, topic, answers, available, random) {
    const skills = skillEvidenceFor(technology, topic, answers);
    const last = answers.at(-1);
    if (!last) {
        const first = skills.find((skill) => available.some((q) => q.coreSkillId === skill.id && q.difficulty === 'medium'));
        const options = available.filter((q) => q.difficulty === 'medium' && (!first || q.coreSkillId === first.id));
        const ruleChecks = options.filter((q) => !q.skillApplied);
        const pool = ruleChecks.length ? ruleChecks : options;
        return pool.length ? { question: pool[Math.floor(random() * pool.length)], priority: QUESTION_PRIORITY.openSkill } : null;
    }

    const choices = [];
    for (const [index, skill] of skills.entries()) {
        if (skill.status === 'confirmed' || skill.status === 'gap') continue;
        const candidates = available.filter((q) => q.coreSkillId === skill.id);
        const first = skill.evidence[0];
        const weakMedium = skill.evidence.length === 1 && !first.skipped && first.difficulty === 'medium' && first.score < 1;
        const easy = candidates.filter((q) => q.difficulty === 'easy');
        const opening = !first;
        const openingOptions = candidates.filter((q) => q.difficulty === 'medium');
        const tested = contexts(skill.evidence.filter((answer) => !answer.skipped));
        const fresh = candidates.filter((question) => !tested.has(question.skillContext));
        const pool = weakMedium && easy.length ? easy :
            opening && openingOptions.length ? openingOptions : preferredQuestions(fresh, skill.evidence);
        if (!pool.length) continue;
        let priority = opening ? QUESTION_PRIORITY.openSkill :
            skill.status === 'review' ? QUESTION_PRIORITY.resolve : QUESTION_PRIORITY.corroborate;
        if (weakMedium && easy.length) priority = QUESTION_PRIORITY.rewindToEasy;
        if (answers.length === 1 && last.score === 1 && last.coreSkillId === skill.id) priority = QUESTION_PRIORITY.deepen;
        if (last.skipped && last.coreSkillId === skill.id && !skill.evidence.at(-2)?.skipped) priority = QUESTION_PRIORITY.replaceSkip;
        choices.push({ pool, priority, index, opening });
    }
    const unopened = choices.filter((choice) => choice.opening);
    const eligible = unopened.length && unopened.length >= 5 - answers.length ? unopened : choices;
    eligible.sort((a, b) => b.priority - a.priority || a.index - b.index);
    const best = eligible[0];
    if (best) return { question: best.pool[Math.floor(random() * best.pool.length)], priority: best.priority };
    if (answers.length >= 5 || answers.some((answer) => !answer.coreSkillId) ||
        !skills.length || !skills.every((skill) => skill.status === 'confirmed')) return null;
    const supplemental = available.filter((q) => !q.coreSkillId && q.difficulty !== 'easy');
    return supplemental.length ? { question: supplemental[Math.floor(random() * supplemental.length)], priority: QUESTION_PRIORITY.supplemental } : null;
}

function topicRecommendation(skills) {
    if (skills.some((skill) => skill.status === 'gap')) return 'study';
    if (!skills.length || skills.some((skill) => skill.status !== 'confirmed')) return 'review';
    return 'skip-core';
}

export function summarizeSkillTopic(technology, topic, answers, questionIndex, version = ALGORITHM_VERSION) {
    const topicAnswers = answers.filter((answer) => answer.slug === topic.slug);
    const describe = (answer) => {
        const question = questionIndex.get(answer.id);
        return {
            templateId: answer.templateId, prompt: question?.prompt ?? '', revision: questionRevision(question),
            ...(version >= ALGORITHM_VERSION && {
                assessmentRevision: assessmentRevision(question), selected: answer.selected, timestamp: answer.timestamp,
            }),
            ...(Object.keys(question?.parameters ?? {}).length && { parameters: question.parameters }),
            skipped: answer.skipped, score: answer.score,
        };
    };
    const skills = skillEvidenceFor(technology, topic, topicAnswers, version).map(({ evidence, assessment, ...skill }) => ({
        ...skill, ...(version >= ALGORITHM_VERSION && { assessment }),
        evidence: evidence.map((answer) => ({
            ...describe(answer), applied: answer.skillApplied, difficulty: answer.difficulty,
        })),
    }));
    return {
        slug: topic.slug,
        name: topic.name,
        skills,
        recommendation: topicRecommendation(skills),
        supplementalEvidence: topicAnswers.filter((answer) => !answer.coreSkillId).map(describe),
        answeredCount: topicAnswers.filter((answer) => !answer.skipped).length,
        skippedCount: topicAnswers.filter((answer) => answer.skipped).length,
    };
}
