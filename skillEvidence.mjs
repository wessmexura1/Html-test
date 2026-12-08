import { coreSkillsFor } from './skillProfiles.mjs';
import { questionRevision } from './questionBank.mjs';

const contexts = (answers) => new Set(answers.map((answer) => answer.skillContext));

export function skillStatus(answers) {
    const observed = answers.filter((answer) => !answer.skipped);
    const full = observed.filter((answer) => answer.score === 1);
    const wrong = observed.filter((answer) => answer.score === 0);
    // A mixed Medium contains an incorrect choice. It interrupts confirmation,
    // but only a zero-score answer counts toward a repeated gap.
    const lastError = observed.findLastIndex((answer) => answer.score < 0.5);
    const cleanFull = observed.slice(lastError + 1).filter((answer) => answer.score === 1);
    const applied = cleanFull.filter((answer) => answer.skillApplied);
    const anchored = cleanFull.some((answer) => answer.difficulty === 'medium');
    if (contexts(cleanFull).size >= 2 && applied.length && (anchored || contexts(applied).size >= 2)) return 'confirmed';
    if (!full.length && contexts(wrong).size >= 2) return 'gap';
    if (wrong.length || observed.some((answer) => answer.score < 1)) return 'review';
    return full.length ? 'provisional' : 'unseen';
}

export function skillEvidenceFor(technology, topic, answers) {
    return coreSkillsFor(technology, topic.slug).map(({ id, label }) => {
        const evidence = answers.filter((answer) => answer.slug === topic.slug && answer.coreSkillId === id);
        return { id, label, status: skillStatus(evidence), evidence };
    });
}

export function selectSkillQuestion(technology, topic, answers, available, random) {
    const skills = skillEvidenceFor(technology, topic, answers);
    const last = answers.at(-1);
    if (!last) {
        const first = skills.find((skill) => available.some((q) => q.coreSkillId === skill.id && q.difficulty === 'medium'));
        const options = available.filter((q) => q.difficulty === 'medium' && (!first || q.coreSkillId === first.id));
        const ruleChecks = options.filter((q) => !q.skillApplied);
        const pool = ruleChecks.length ? ruleChecks : options;
        return pool.length ? { question: pool[Math.floor(random() * pool.length)], priority: 0 } : null;
    }

    const choices = [];
    for (const [index, skill] of skills.entries()) {
        if (skill.status === 'confirmed' || skill.status === 'gap') continue;
        const candidates = available.filter((q) => q.coreSkillId === skill.id);
        const observed = skill.evidence.filter((answer) => !answer.skipped);
        const observedContexts = contexts(observed.filter((answer) => answer.score === 0 || answer.score === 1));
        const distinct = candidates.filter((q) => !observedContexts.has(q.skillContext));
        const hasAppliedFull = observed.some((answer) => answer.score === 1 && answer.skillApplied);
        const firstFailedMedium = skill.evidence.length === 1 && observed.length === 1 &&
            observed[0].difficulty === 'medium' && observed[0].score < 1;
        const easy = candidates.filter((q) => q.difficulty === 'easy');
        // The first weak Medium can get a simpler prerequisite probe, even when
        // that probe shares the same rule context. Its evidence stays dependent.
        if (firstFailedMedium && easy.length) {
            choices.push({ pool: easy, priority: 45, index });
            continue;
        }
        if (!distinct.length) continue;
        const opening = !skill.evidence.length;
        const substantive = distinct.filter((q) => q.difficulty !== 'easy');
        const eligible = substantive.length ? substantive : distinct;
        const preferred = eligible.filter((q) => opening ? q.difficulty === 'medium' : q.skillApplied !== hasAppliedFull);
        // Give both core skills a first observation, then spend remaining slots
        // on independent checks. A last skipped item gets a same-skill replacement.
        let priority = opening ? 40 : skill.status === 'review' ? 30 : 25;
        const skippedAgain = skill.evidence.at(-2)?.skipped;
        if (last.skipped && last.coreSkillId === skill.id && !skippedAgain) priority = 50;
        if (answers.length === 1 && last.score === 1 && last.coreSkillId === skill.id && preferred.length) priority = 42;
        choices.push({ pool: preferred.length ? preferred : eligible, priority, index });
    }
    choices.sort((a, b) => b.priority - a.priority || a.index - b.index);
    const best = choices[0];
    if (best) return { question: best.pool[Math.floor(random() * best.pool.length)], priority: best.priority };
    if (answers.length >= 5 || answers.some((answer) => !answer.coreSkillId) ||
        !skills.length || !skills.every((skill) => skill.status === 'confirmed')) return null;
    const supplemental = available.filter((q) => !q.coreSkillId && q.difficulty !== 'easy');
    return supplemental.length ? { question: supplemental[Math.floor(random() * supplemental.length)], priority: 0 } : null;
}

function topicRecommendation(skills) {
    if (skills.some((skill) => skill.status === 'gap')) return 'study';
    if (!skills.length || skills.some((skill) => skill.status !== 'confirmed')) return 'review';
    return 'skip-core';
}

export function summarizeSkillTopic(technology, topic, answers, questionIndex) {
    const topicAnswers = answers.filter((answer) => answer.slug === topic.slug);
    const describe = (answer) => {
        const question = questionIndex.get(answer.id);
        return {
            templateId: answer.templateId, prompt: question?.prompt ?? '', revision: questionRevision(question),
            ...(question?.parameters?.font && { parameters: question.parameters }),
            skipped: answer.skipped, score: answer.score,
        };
    };
    const skills = skillEvidenceFor(technology, topic, topicAnswers).map(({ evidence, ...skill }) => ({
        ...skill,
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
