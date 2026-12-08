import { mixedChecks } from './coverageProfiles.mjs';
import { followupItems } from './followupItems.mjs';
import { assessmentRevision, diagnosticMetadata, instantiate, makeBank, matchesIssuedQuestion, questionRevision, questionVariants, restoreQuestionVariant, sameQuestionContent } from './questionBank.mjs';
import { observedResponse, preferredQuestions, QUESTION_PRIORITY, skillAssessment } from './skillEvidence.mjs';
import { contextFor, topicSkillsFor } from './skillProfiles.mjs';
import { ALGORITHM_VERSION, limitsFor, SCORING_REVISION, SKILL_REPORT_VERSION, validAnswerSelection } from './soupEngine.mjs';
import { PRACTICE_REVISION, practiceTasks } from './practiceTasks.mjs';

export { misconceptionLabels } from './questionBank.mjs';

export const MAX_FOLLOWUPS = 3;
export const FOLLOWUP_VERSION = 2;

export function createCoverageCatalog(technologies) {
    const catalog = { topics: new Map(), outcomes: new Map(), questions: new Map(), mixed: new Map(), banks: new Map() };
    const usedReserved = new Set();
    for (const technology of Object.values(technologies)) {
        const key = technology.key;
        const bank = new Map(makeBank(technology).map((question) => [question.templateId, question]));
        catalog.banks.set(key, bank);
        for (const topic of technology.data) {
            const topicId = key + '/' + topic.slug;
            const outcomeIds = [];
            const outcomes = topicSkillsFor(key, topic.slug);
            if (!outcomes.some((skill) => skill.core)) throw new Error('Missing core profile: ' + topicId);
            for (const { outcomeId, label, items, reserved, rechecks, required, prerequisites, core } of outcomes) {
                if (catalog.outcomes.has(outcomeId)) throw new Error('Duplicate outcome: ' + outcomeId);
                const authored = items.map(({ templateId }) => {
                    const question = bank.get(templateId);
                    if (question?.outcomeId !== outcomeId) throw new Error('Incorrect bank key: ' + templateId);
                    return question;
                });
                const probes = reserved.concat(rechecks).map((slot) => {
                    if (!Object.hasOwn(followupItems, slot) || usedReserved.has(slot)) throw new Error('Invalid reserved item: ' + slot);
                    usedReserved.add(slot);
                    const [prompt, code, ...choices] = followupItems[slot];
                    const templateId = 'followup-' + slot;
                    const question = {
                        id: templateId, templateId, slug: topic.slug, topic: topic.name, difficulty: 'hard',
                        prompt, code, options: choices.map((choice, index) => ({ id: templateId + ':' + index, text: choice })),
                        correctIds: [templateId + ':0'], reserved: true, recheckOnly: rechecks.includes(slot),
                    };
                    return { ...question, ...diagnosticMetadata(question, { outcomeId, applied: true, context: contextFor(templateId, slot) }) };
                });
                const questions = authored.concat(probes).map((item) => {
                    const question = { ...item, technology: key };
                    if (catalog.questions.has(question.templateId)) throw new Error('Duplicate outcome assignment: ' + question.templateId);
                    catalog.questions.set(question.templateId, question);
                    return question;
                });
                catalog.outcomes.set(outcomeId, { id: outcomeId, label, technology: key, topicId, core, required, prerequisites, questions });
                outcomeIds.push(outcomeId);
            }
            catalog.topics.set(topicId, { id: topicId, name: topic.name, outcomeIds });
        }
        for (const [templateId, info] of Object.entries(mixedChecks)) {
            const question = bank.get(templateId);
            if (question) catalog.mixed.set(templateId, { ...info, question, topicId: key + '/' + question.slug });
        }
    }
    for (const outcome of catalog.outcomes.values()) {
        if (outcome.prerequisites.some((dependency) => !catalog.outcomes.has(dependency))) {
            throw new Error('Unknown prerequisite: ' + outcome.id);
        }
    }
    for (const id of catalog.outcomes.keys()) checkPrerequisites(catalog.outcomes, id, new Set());
    for (const [templateId, info] of Object.entries(mixedChecks)) {
        if (!catalog.mixed.has(templateId) || catalog.questions.has(templateId) ||
            info.outcomes.some((id) => !catalog.outcomes.has(id)) ||
            (info.applicationOutcome && catalog.outcomes.get(info.applicationOutcome)?.required !== false)) {
            throw new Error('Invalid mixed item: ' + templateId);
        }
    }
    return catalog;
}

export async function instrumentRevisions(catalog) {
    const digest = async (data) => {
        const bytes = new TextEncoder().encode(JSON.stringify(data));
        const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes);
        return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    };
    const banks = [...catalog.banks.entries()].sort(([a], [b]) => a.localeCompare(b));
    const [bank, profiles] = await Promise.all([
        digest(banks.map(([key, bank]) => [key, [...bank.values()].map((q) =>
            [q.templateId, questionRevision(q), assessmentRevision(q), questionVariants(q)])])),
        digest([
            ALGORITHM_VERSION, SCORING_REVISION, QUESTION_PRIORITY, MAX_FOLLOWUPS, FOLLOWUP_VERSION,
            banks.map(([key, bank]) => [key, limitsFor(new Set([...bank.values()].map((question) => question.slug)).size)]),
            [...catalog.outcomes.values()].sort((a, b) => a.id.localeCompare(b.id)).map((skill) => [
                skill.id, skill.core, skill.required, skill.prerequisites,
                skill.questions.map((q) => [q.templateId, Boolean(q.recheckOnly), assessmentRevision(q), q.reserved ? questionRevision(q) : null]),
            ]),
            [...catalog.mixed.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) =>
                [key, value.outcomes, value.applicationOutcome]),
            PRACTICE_REVISION, practiceTasks,
        ]),
    ]);
    return { bank, profiles };
}

function checkPrerequisites(outcomes, id, path) {
    if (path.has(id)) throw new Error('Cyclic prerequisite: ' + id);
    const nextPath = new Set(path).add(id);
    for (const dependency of outcomes.get(id).prerequisites) checkPrerequisites(outcomes, dependency, nextPath);
}


function matchesFollowup(source, saved, schema) {
    if (saved?.id !== source.id || saved?.outcomeId !== source.outcomeId) return false;
    if (schema === FOLLOWUP_VERSION) return matchesIssuedQuestion(source, saved);
    return saved.templateId === source.templateId && saved.skillContext === source.skillContext &&
        saved.skillApplied === source.skillApplied && saved.difficulty === source.difficulty &&
        Array.isArray(saved.options) && Array.isArray(saved.correctIds) &&
        sameQuestionContent(restoreQuestionVariant(source, saved.parameters), saved);
}

function validFollowup(record, source) {
    return (record?.schema === 1 || record?.schema === FOLLOWUP_VERSION) &&
        matchesFollowup(source, record.question, record.schema) &&
        (record.response === null || (Number.isFinite(record.response?.answeredAt) &&
            validAnswerSelection(source, record.response.selected, record.response.skipped)));
}

export function issueFollowup(question, random = Math.random) {
    return { schema: FOLLOWUP_VERSION, question: instantiate(question, random), response: null };
}

export function finishFollowup(record, selected, skipped, answeredAt = Date.now()) {
    if (!record || record.response !== null || !validAnswerSelection(record.question, skipped ? [] : selected, skipped)) return null;
    return { ...record, response: { selected: skipped ? [] : [...selected], skipped, answeredAt } };
}

function evidence(question, { selected, skipped }, origin, timestamp, orderTime = timestamp) {
    return {
        templateId: question.templateId, prompt: question.prompt, difficulty: question.difficulty,
        skillContext: question.skillContext, skillApplied: question.skillApplied, skillActivity: question.skillActivity,
        ...observedResponse(question, selected, skipped), origin, timestamp, orderTime,
    };
}

const isResponse = (source, answer) => typeof answer.skipped === 'boolean' &&
    validAnswerSelection(source, answer.selected, answer.skipped);

function primaryEvidence(catalog, attempts) {
    const main = new Map();
    const used = new Set();
    const knownExposure = new Set();
    const mixed = new Map();
    const classified = new Set();

    function observe(source, form, answer, finish) {
        if (!form || main.has(source.templateId) || !isResponse(source, answer)) return;
        const row = evidence(form, answer, 'main', Date.parse(answer.timestamp) || finish, finish);
        const check = catalog.mixed.get(source.templateId);
        if (!source.coreSkillId) classified.add(source.templateId);
        if (check) {
            if (row.skipped || row.score < 1) mixed.set(source.templateId, { ...check, skipped: row.skipped });
        } else {
            main.set(source.templateId, { ...row, order: main.size });
        }
    }

    for (const [key, attempt] of Object.entries(attempts)) {
        const session = attempt.session;
        for (const question of session?.queue ?? []) used.add(question.templateId);
        if (attempt.kind !== 'completed') continue;
        const report = attempt.result;
        const sourceFor = (id) => catalog.questions.get(id) ?? catalog.mixed.get(id)?.question;
        if (session?.version >= SKILL_REPORT_VERSION && session.completedAt && (!report?.attemptId || report.attemptId === session.attemptId)) {
            knownExposure.add(key);
            const queue = new Map(session.queue.map((question) => [question.id, question]));
            const responses = new Map();
            const duplicates = new Set();
            for (const answer of session.answers) {
                if (responses.has(answer.id)) duplicates.add(answer.id);
                responses.set(answer.id, answer);
            }
            const templateIds = session.queue.map(({ templateId }) => templateId);
            if (new Set(templateIds).size !== templateIds.length) continue;
            const finish = Date.parse(session.completedAt) || 0;
            for (const [id, issued] of queue) {
                const answer = responses.get(id);
                if (!catalog.banks.get(key)?.has(issued.templateId)) continue;
                const source = sourceFor(issued.templateId);
                if (!answer || duplicates.has(id) || answer.templateId !== issued.templateId ||
                    id !== session.attemptId + ':' + issued.templateId) continue;
                if (matchesIssuedQuestion(source, issued, { legacyCore: session.version === SKILL_REPORT_VERSION })) {
                    observe(source, restoreQuestionVariant(source, issued.parameters), answer, finish);
                }
            }
        } else if (report?.version > SKILL_REPORT_VERSION && Array.isArray(report.issuedTemplateIds)) {
            const issued = new Set(report.issuedTemplateIds);
            for (const templateId of issued) used.add(templateId);
            knownExposure.add(key);
            const finish = Date.parse(report.completedAt) || 0;
            const observations = new Map();
            for (const topic of report.topics) {
                if (typeof topic?.slug !== 'string') continue;
                const topicId = key + '/' + topic.slug;
                const register = (item, binding) => {
                    if (!issued.has(item?.templateId)) return;
                    if (observations.has(item.templateId)) observations.set(item.templateId, null);
                    else observations.set(item.templateId, { item, binding, topicId });
                };
                for (const skill of topic.skills ?? []) {
                    for (const item of skill.evidence ?? []) register(item, topicId + '/' + skill.id);
                }
                for (const item of topic.supplementalEvidence ?? []) register(item, null);
            }
            for (const observation of observations.values()) {
                if (!observation) continue;
                const { item, binding, topicId } = observation;
                const source = sourceFor(item.templateId);
                if (!source || !catalog.banks.get(key)?.has(item.templateId) || topicId !== key + '/' + source.slug ||
                    (source.coreSkillId ? source.outcomeId !== binding : Boolean(binding))) continue;
                const form = restoreQuestionVariant(source, item.parameters);
                if (form && questionRevision(form) === item.revision && assessmentRevision(source) === item.assessmentRevision) {
                    observe(source, form, item, finish);
                }
            }
        }
    }
    return { main, used, knownExposure, mixed, classified };
}

const recheckModes = new Set(['after-study', 'retention', 'conflict']);

function recheckPlan(outcome, remaining, stored, baseline) {
    const byId = new Map(outcome.questions.map((question) => [question.templateId, question]));
    const available = new Map(remaining.map((question) => [question.templateId, question]));
    const rounds = [];
    let effective = null;
    let active = null;
    for (const round of Array.isArray(stored) ? stored : []) {
        if (active || !recheckModes.has(round?.mode) || !Number.isFinite(round.startedAt) ||
            !Array.isArray(round.items) || !round.items.length || round.items.length > MAX_FOLLOWUPS) break;
        const rows = [];
        let pending = null;
        for (const record of round.items) {
            const id = record?.question?.templateId;
            const source = byId.get(id);
            if (pending || !available.delete(id) || !source || !validFollowup(record, source)) continue;
            if (record.response) rows.push(evidence(restoreQuestionVariant(source, record.question.parameters), record.response,
                'recheck', record.response.answeredAt));
            else pending = record.question;
        }
        const assessment = skillAssessment(rows);
        const candidates = assessment.status === 'confirmed' || assessment.status === 'gap' || round.items.length >= MAX_FOLLOWUPS
            ? [] : preferredQuestions([...available.values()], rows);
        const next = pending ?? candidates[0] ?? null;
        const entry = { mode: round.mode, startedAt: round.startedAt, evidence: rows, assessment };
        if (round.completedAt || !next) {
            rounds.push({ ...entry, completedAt: round.completedAt ?? rows.at(-1)?.timestamp ?? round.startedAt });
            const wasConfirmed = (effective?.assessment ?? baseline).status === 'confirmed';
            if (rows.some((item) => !item.skipped) &&
                (!wasConfirmed || assessment.status === 'confirmed' || assessment.latestNegativeAt !== null)) effective = entry;
        } else {
            active = { ...entry, pending: Boolean(pending), next };
        }
    }
    const fresh = [...available.values()];
    const attainable = skillAssessment(fresh.map((question) => ({ ...question, score: 1 }))).status === 'confirmed';
    return { rounds, effective, active, first: !active && attainable ? preferredQuestions(fresh, [])[0] ?? null : null };
}

export function coverageRoute(catalog, attempts, readFollowup, readRechecks = () => []) {
    const { main, used, knownExposure, mixed, classified } = primaryEvidence(catalog, attempts);
    const outcomes = new Map();
    for (const outcome of catalog.outcomes.values()) {
        const baseline = [];
        const reserve = [];
        let issued = 0;
        let pending = null;
        for (const question of outcome.questions) {
            const primary = main.get(question.templateId);
            if (primary) baseline.push(primary);
            const record = readFollowup(question.templateId);
            if (validFollowup(record, question)) {
                issued++;
                if (!primary && record.response) {
                    const form = restoreQuestionVariant(question, record.question.parameters);
                    baseline.push(evidence(form, record.response, 'followup', record.response.answeredAt));
                }
                if (!record.response) pending ??= record.question;
            } else if (!record && (question.reserved || (knownExposure.has(outcome.technology) && !used.has(question.templateId)))) {
                reserve.push(question);
            }
        }
        baseline.sort((a, b) => a.orderTime - b.orderTime || (a.order ?? 0) - (b.order ?? 0));
        const baselineAssessment = skillAssessment(baseline);
        const recheck = recheckPlan(outcome, reserve, readRechecks(outcome.id), baselineAssessment);
        const assessment = recheck.effective?.assessment ?? baselineAssessment;
        const candidates = preferredQuestions(reserve.filter((item) => !item.recheckOnly), baseline);
        const next = baselineAssessment.status === 'confirmed' || baselineAssessment.status === 'gap' || issued >= MAX_FOLLOWUPS
            ? null : candidates[0] ?? null;
        outcomes.set(outcome.id, {
            ...outcome, status: assessment.status, assessment, baseline, baselineAssessment,
            primaryStatus: skillAssessment(baseline.filter((item) => item.origin === 'main')).status,
            evidence: recheck.effective?.evidence ?? baseline,
            next: recheck.active || recheck.rounds.length ? null : pending ?? next,
            pending: Boolean(pending && !recheck.active && !recheck.rounds.length), issued, recheck,
        });
    }

    const contextual = new Set();
    for (const [id, check] of catalog.mixed) {
        if (!check.applicationOutcome) continue;
        contextual.add(check.applicationOutcome);
        if (mixed.has(id) && check.outcomes.every((skillId) => outcomes.get(skillId).status === 'confirmed')) continue;
        const current = outcomes.get(check.applicationOutcome);
        outcomes.set(current.id, { ...current, next: null, pending: false, recheck: { ...current.recheck, first: null, active: null } });
    }

    function unresolved(skill, seen) {
        if (!skill || skill.status === 'confirmed' || seen.has(skill.id)) return [];
        seen.add(skill.id);
        const dependencies = (skill.prerequisites ?? []).map((id) => outcomes.get(id)).filter((item) => item?.status !== 'confirmed');
        return dependencies.length ? dependencies.flatMap((dependency) => unresolved(dependency, seen)) : [skill];
    }
    const frontier = (ids) => {
        const seen = new Set();
        return ids.flatMap((id) => unresolved(outcomes.get(id), seen));
    };
    const topics = new Map();
    for (const topic of catalog.topics.values()) {
        const skills = topic.outcomeIds.filter((id) => !contextual.has(id)).map((id) => outcomes.get(id));
        const required = skills.filter((skill) => skill.required);
        const confirmedCount = required.filter((skill) => skill.status === 'confirmed').length;
        const study = required.some((skill) => skill.status === 'gap');
        const status = study ? 'study' : confirmedCount === required.length ? 'practice' : 'check';
        const blockedBy = Object.fromEntries(skills.map((skill) => [skill.id,
            skill.status === 'confirmed' ? [] : frontier(skill.prerequisites ?? []),
        ]));
        const checks = [...mixed.values()].filter((check) => check.topicId === topic.id);
        topics.set(topic.id, { ...topic, skills, requiredCount: required.length, confirmedCount, status, blockedBy,
            checks: checks.map((check) => ({
                ...check, outcomes: check.outcomes.map((id) => outcomes.get(id)),
                targets: frontier(check.outcomes),
                integration: outcomes.get(check.applicationOutcome),
            })),
        });
    }
    return { outcomes, topics, classified };
}
