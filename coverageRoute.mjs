import { additionalOutcomes, coreFollowups, mixedChecks, optionalOutcomes, prerequisites } from './coverageProfiles.mjs';
import { followupItems } from './followupItems.mjs';
import { instantiate, makeBank, questionRevision, sameQuestionContent } from './questionBank.mjs';
import { skillStatus } from './skillEvidence.mjs';
import { contextFor, coreSkillsFor } from './skillProfiles.mjs';
import { scoreAnswer } from './soupEngine.mjs';

export const MAX_FOLLOWUPS = 3;
export const FOLLOWUP_VERSION = 1;
const difficultyFor = { e: 'easy', m: 'medium', h: 'hard' };
const split = (value) => value ? value.split(' ') : [];

export function createCoverageCatalog(technologies) {
    const catalog = { topics: new Map(), outcomes: new Map(), questions: new Map(), mixed: new Map() };
    const usedReserved = new Set();
    for (const technology of Object.values(technologies)) {
        const key = technology.key;
        const bank = new Map(makeBank(technology).map((question) => [question.templateId, question]));
        for (const topic of technology.data) {
            const topicId = key + '/' + topic.slug;
            const outcomeIds = [];
            const extras = additionalOutcomes[key]?.[topic.slug];
            if (!extras?.length) throw new Error('Missing coverage profile: ' + topicId);
            const core = coreSkillsFor(key, topic.slug).map((skill) => ({
                ...skill,
                slots: skill.items.map((item) => item.difficulty[0] + item.index + (item.applied ? '*' : '')),
            }));
            const outcomes = core.concat(extras.map(([id, label, slots]) => ({ id, label, slots: split(slots) })));
            for (const { id, label, slots } of outcomes) {
                const outcomeId = topicId + '/' + id;
                if (catalog.outcomes.has(outcomeId)) throw new Error('Duplicate outcome: ' + outcomeId);
                const questions = slots.concat(split(coreFollowups[outcomeId])).map((slot) => {
                    const isBankItem = /^[emh]\d\*?$/.test(slot);
                    let question;
                    if (isBankItem) {
                        const source = bank.get(key + '-' + topic.slug + '-' + difficultyFor[slot[0]] + '-' + slot[1]);
                        if (!source || (source.coreSkillId && source.coreSkillId !== id)) throw new Error('Incorrect bank slot: ' + outcomeId + ' ' + slot);
                        const skillApplied = slot.endsWith('*');
                        question = { ...source, skillApplied, skillContext: skillApplied ? slot.slice(0, -1) : 'rule' };
                    } else {
                        if (!followupItems[slot] || usedReserved.has(slot)) throw new Error('Invalid reserved item: ' + slot);
                        usedReserved.add(slot);
                        const [prompt, code, ...choices] = followupItems[slot];
                        const templateId = 'followup-' + slot;
                        question = {
                            id: templateId, templateId, slug: topic.slug, topic: topic.name, difficulty: 'hard',
                            prompt, code, options: choices.map((choice, index) => ({ id: templateId + ':' + index, text: choice })),
                            correctIds: [templateId + ':0'], skillContext: slot, skillApplied: true, reserved: true,
                        };
                    }
                    if (catalog.questions.has(question.templateId)) throw new Error('Duplicate outcome assignment: ' + question.templateId);
                    question = { ...question, technology: key, outcomeId, skillContext: contextFor(question.templateId, question.skillContext) };
                    catalog.questions.set(question.templateId, question);
                    return question;
                });
                const required = !optionalOutcomes.has(outcomeId);
                catalog.outcomes.set(outcomeId, { id: outcomeId, label, technology: key, topicId, required, questions });
                outcomeIds.push(outcomeId);
            }
            catalog.topics.set(topicId, { id: topicId, name: topic.name, outcomeIds });
        }
        for (const [templateId, info] of Object.entries(mixedChecks)) {
            const question = bank.get(templateId);
            if (question) catalog.mixed.set(templateId, { ...info, question, topicId: key + '/' + question.slug });
        }
    }
    for (const [id, required] of Object.entries(prerequisites)) {
        if (!catalog.outcomes.has(id) || required.some((dependency) => !catalog.outcomes.has(dependency))) {
            throw new Error('Unknown prerequisite: ' + id);
        }
    }
    for (const id of catalog.outcomes.keys()) checkPrerequisites(id, new Set());
    for (const [templateId, info] of Object.entries(mixedChecks)) {
        if (!catalog.mixed.has(templateId) || catalog.questions.has(templateId) ||
            info.outcomes.some((id) => !catalog.outcomes.has(id)) ||
            (info.applicationOutcome && catalog.outcomes.get(info.applicationOutcome)?.required !== false)) {
            throw new Error('Invalid mixed item: ' + templateId);
        }
    }
    return catalog;
}

function checkPrerequisites(id, path) {
    if (path.has(id)) throw new Error('Cyclic prerequisite: ' + id);
    const nextPath = new Set(path).add(id);
    for (const dependency of prerequisites[id] ?? []) checkPrerequisites(dependency, nextPath);
}

function questionVariant(source, saved) {
    // V4 instantiates this template with a different font and scale factor.
    if (source.templateId === 'css-units-hard-0') {
        const { font, factor, root } = saved.parameters ?? {};
        const fontIndex = [18, 20, 22, 24].indexOf(font);
        if (fontIndex < 0 || ![2, 3].includes(factor) || root !== 16) return null;
        const variantIndex = fontIndex * 2 + (factor - 2);
        return instantiate(source, () => (variantIndex + 0.5) / 8);
    }
    return source;
}

function matchesQuestion(source, saved) {
    return source.templateId === saved?.templateId && Array.isArray(saved.options) &&
        Array.isArray(saved.correctIds) && sameQuestionContent(questionVariant(source, saved), saved);
}

function matchesArchivedQuestion(source, item) {
    return source && source.templateId === item.templateId && Boolean(item.revision) &&
        questionRevision(questionVariant(source, item)) === item.revision;
}

function evidence(question, { score, skipped }, origin, timestamp) {
    return {
        templateId: question.templateId, prompt: question.prompt, difficulty: question.difficulty,
        skillContext: question.skillContext, skillApplied: question.skillApplied,
        score, skipped, origin, timestamp,
    };
}

function validFollowup(record, source) {
    return record?.schema === FOLLOWUP_VERSION && record.question?.id === source.id &&
        matchesQuestion(source, record.question) && (
            !record.response || (typeof record.response.skipped === 'boolean' && Array.isArray(record.response.selected) &&
            Number.isFinite(record.response.answeredAt) && (
                record.response.skipped ? record.response.selected.length === 0 :
                    validSelection(record.question, record.response.selected)
            ))
        );
}

function validSelection(question, selected) {
    return selected.length > 0 && selected.length <= question.correctIds.length &&
        new Set(selected).size === selected.length && selected.every((id) => question.options.some((option) => option.id === id));
}

export function issueFollowup(question, random = Math.random) {
    return { schema: FOLLOWUP_VERSION, question: instantiate(question, random), response: null };
}

export function finishFollowup(record, selected, skipped, answeredAt = Date.now()) {
    if (!record || record.response || (!skipped && !validSelection(record.question, selected))) return null;
    return { ...record, response: { selected: skipped ? [] : [...selected], skipped, answeredAt } };
}

export function coverageRoute(catalog, attempts, readFollowup) {
    const main = new Map();
    const used = new Set();
    const freshBank = new Set();
    const mixed = new Map();
    const classified = new Set();

    function observe(source, answer, timestamp, topicId) {
        const check = catalog.mixed.get(source.templateId);
        if (!source.coreSkillId) classified.add(topicId + '/' + source.prompt);
        if (check) {
            if (answer.skipped || answer.score < 1) mixed.set(source.templateId, { ...check, skipped: answer.skipped });
            return;
        }
        main.set(source.templateId, { ...evidence(source, answer, 'main', timestamp), order: main.size });
    }

    for (const [key, attempt] of Object.entries(attempts)) {
        const session = attempt.session;
        for (const question of session?.queue ?? []) used.add(question.templateId);
        if (attempt.kind !== 'completed') continue;
        const report = attempt.result;
        if (session?.version >= 4 && session.completedAt && (!report?.attemptId || report.attemptId === session.attemptId)) {
            freshBank.add(key);
            const queue = new Map(session.queue.map((question) => [question.id, question]));
            for (const answer of session.answers) {
                const source = catalog.questions.get(answer.templateId) ?? catalog.mixed.get(answer.templateId)?.question;
                if (source && matchesQuestion(source, queue.get(answer.id))) {
                    observe(source, answer, Date.parse(session.completedAt) || 0, key + '/' + source.slug);
                }
            }
        } else if (report?.version >= 4) {
            // A report alone cannot establish unrecorded questions the person has seen.
            const timestamp = Date.parse(report.completedAt) || 0;
            for (const topic of report.topics) {
                for (const skill of topic.skills ?? []) {
                    for (const item of skill.evidence) {
                        const source = catalog.questions.get(item.templateId);
                        if (source?.outcomeId === key + '/' + topic.slug + '/' + skill.id && matchesArchivedQuestion(source, item)) {
                            observe(source, item, timestamp, key + '/' + topic.slug);
                        }
                    }
                }
                for (const item of topic.supplementalEvidence ?? []) {
                    const check = catalog.mixed.get(item.templateId);
                    if (check?.question.slug === topic.slug && check.question.templateId.startsWith(key + '-') && matchesArchivedQuestion(check.question, item)) {
                        observe(check.question, item, timestamp, key + '/' + topic.slug);
                    }
                }
            }
        }
    }

    const outcomes = new Map();
    for (const outcome of catalog.outcomes.values()) {
        const evidenceRows = [];
        let issued = 0;
        let pending = null;
        const remaining = [];
        for (const question of outcome.questions) {
            const primary = main.get(question.templateId);
            if (primary) evidenceRows.push(primary);
            const record = readFollowup(question.templateId);
            if (validFollowup(record, question)) {
                issued++;
                if (!primary && record.response) {
                    const { selected, skipped, answeredAt } = record.response;
                    const score = skipped ? null : scoreAnswer(question, selected);
                    evidenceRows.push(evidence(question, { score, skipped }, 'followup', answeredAt));
                }
                if (!record.response) pending ??= record.question;
            } else if (question.reserved || (freshBank.has(outcome.technology) && !used.has(question.templateId))) {
                remaining.push(question);
            }
        }
        evidenceRows.sort((a, b) => a.timestamp - b.timestamp || (a.order ?? 0) - (b.order ?? 0));
        const status = skillStatus(evidenceRows);
        const lastError = evidenceRows.findLastIndex((item) => !item.skipped && item.score < 0.5);
        const seen = new Set(evidenceRows.slice(lastError + 1).filter((item) => item.score === 1).map((item) => item.skillContext));
        const distinct = remaining.filter((item) => !seen.has(item.skillContext));
        const nextQuestion = distinct.find((question) => question.difficulty !== 'easy') ?? distinct[0];
        const available = status === 'confirmed' || status === 'gap' || issued >= MAX_FOLLOWUPS ? null : nextQuestion ?? null;
        outcomes.set(outcome.id, { ...outcome, status, evidence: evidenceRows, next: pending ?? available, pending: Boolean(pending), issued });
    }

    const contextual = new Set();
    for (const [id, check] of catalog.mixed) {
        if (!check.applicationOutcome) continue;
        contextual.add(check.applicationOutcome);
        if (mixed.has(id) && check.outcomes.every((skillId) => outcomes.get(skillId).status === 'confirmed')) continue;
        const current = outcomes.get(check.applicationOutcome);
        outcomes.set(current.id, { ...current, next: null, pending: false });
    }

    const topics = new Map();
    for (const topic of catalog.topics.values()) {
        const skills = topic.outcomeIds.filter((id) => !contextual.has(id)).map((id) => outcomes.get(id));
        const required = skills.filter((skill) => skill.required);
        const confirmedCount = required.filter((skill) => skill.status === 'confirmed').length;
        const study = required.some((skill) => skill.status === 'gap');
        const status = study ? 'study' : confirmedCount === required.length ? 'practice' : 'check';
        const blockedBy = Object.fromEntries(skills.map((skill) => [skill.id, (
            skill.status === 'confirmed' ? [] : (prerequisites[skill.id] ?? []).map((id) => outcomes.get(id)).filter((dependency) => dependency.status !== 'confirmed')
        )]));
        const checks = [...mixed.values()].filter((check) => check.topicId === topic.id);
        topics.set(topic.id, { ...topic, skills, requiredCount: required.length, confirmedCount, status, blockedBy,
            checks: checks.map((check) => ({
                ...check, outcomes: check.outcomes.map((id) => outcomes.get(id)),
                integration: outcomes.get(check.applicationOutcome),
            })),
        });
    }
    return { outcomes, topics, classified };
}
