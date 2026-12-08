import { ALGORITHM_VERSION, SKILL_REPORT_VERSION, limitsFor, evaluateTopic, validAnswerSelection, technologyResult, bankEvidenceCapacity } from './soupEngine.mjs';
import { makeBank, instantiate, matchesIssuedQuestion, restoreQuestionVariant, sameQuestionContent } from './questionBank.mjs';
import { observedResponse, selectSkillQuestion, summarizeSkillTopic } from './skillEvidence.mjs';

const assessmentKeys = ['coreSkillId', 'outcomeId', 'skillContext', 'skillApplied', 'cognitiveLevel',
    'skillActivity', 'misconceptionIds', 'relatedOutcomes'];

function sessionAnswer(question, selected, skipped, attemptNumber, timestamp) {
    return {
        id: question.id, questionId: question.id, templateId: question.templateId,
        slug: question.slug, difficulty: question.difficulty, microSkill: question.microSkill,
        coreSkillId: question.coreSkillId, skillContext: question.skillContext, skillApplied: question.skillApplied,
        skillActivity: question.skillActivity, ...observedResponse(question, selected, skipped),
        attemptNumber, parameters: question.parameters, timestamp,
        consistencyGroupId: question.consistencyGroupId, consistencyClaims: question.consistencyClaims,
    };
}

function migrateActiveSession(saved, bank) {
    if (!saved || (saved.completedAt && saved.version < ALGORITHM_VERSION)) return saved;
    if (saved.version < 2 || saved.version > ALGORITHM_VERSION) throw new Error(`Unsupported diagnostic session version: ${saved.version}`);
    const migrated = structuredClone(saved);
    const current = new Map(bank.map((q) => [q.templateId, q]));
    for (const question of migrated.queue) {
        const item = current.get(question.templateId);
        const matches = saved.version < SKILL_REPORT_VERSION
            ? item && sameQuestionContent(restoreQuestionVariant(item, question.parameters), question)
            : matchesIssuedQuestion(item, question, { legacyCore: saved.version === SKILL_REPORT_VERSION });
        if (matches) {
            for (const key of assessmentKeys) {
                if (item[key] === undefined) delete question[key];
                else question[key] = item[key];
            }
        } else {
            for (const key of assessmentKeys) delete question[key];
        }
    }
    const questions = new Map(migrated.queue.map((question) => [question.id, question]));
    const answered = new Map();
    for (const answer of migrated.answers) {
        const question = questions.get(answer.id);
        if (!question || answered.has(answer.id) || !validAnswerSelection(question, answer.selected, answer.skipped)) {
            throw new Error(`Invalid saved response: ${answer.id}`);
        }
        answered.set(answer.id, sessionAnswer(question, answer.selected, answer.skipped, migrated.attemptNumber, answer.timestamp));
    }
    migrated.answers = migrated.queue.map(({ id }) => answered.get(id)).filter(Boolean);
    if (saved.version !== ALGORITHM_VERSION) {
        migrated.stopped = {};
        migrated.originalVersion = saved.version;
    }
    migrated.version = ALGORITHM_VERSION;
    return migrated;
}

export class DiagnosticSession {
    constructor(technology, { history = [], random, seed, saved = null } = {}) {
        this.technology = technology;
        this.bank = makeBank(technology);
        this.history = history;
        this.limits = limitsFor(technology.data.length);
        this.state = migrateActiveSession(saved, this.bank) || {
            version: ALGORITHM_VERSION, technologyKey: technology.key,
            attemptId: globalThis.crypto.randomUUID(), attemptNumber: history.length + 1,
            startedAt: new Date().toISOString(), questionIndex: 0, queue: [], answers: [],
            drafts: {}, extraTopics: [], stopped: {}, revisions: [], completedAt: null,
        };
        if (!this.state.completedAt) {
            this.state.seed ??= (seed ?? parseInt(this.state.attemptId.slice(0, 8), 16)) >>> 0;
            this.state.randomState ??= this.state.seed;
        }
        this.random = random ?? (() => {
            this.state.randomState = (Math.imul(this.state.randomState, 1664525) + 1013904223) >>> 0;
            return this.state.randomState / 2 ** 32;
        });
        if (!saved || saved.version !== this.state.version) technology.data.forEach((topic) => this.schedule(topic));
        if (!this.current && !this.state.completedAt) this.scheduleDeferredExtra();
    }

    get current() { return this.state.queue[this.state.questionIndex] || null; }

    selection(topic) {
        const issued = new Set(this.state.queue.map((q) => q.templateId));
        const available = this.bank.filter((q) => q.slug === topic.slug && !issued.has(q.templateId));
        const answers = this.state.answers.filter((answer) => answer.slug === topic.slug);
        return selectSkillQuestion(this.technology.key, topic, answers, available, this.random);
    }

    schedule(topic, { allowExtra = false } = {}) {
        const state = this.state;
        delete state.stopped[topic.slug];
        if (state.queue.some((q) => q.slug === topic.slug && !state.answers.some((a) => a.id === q.id))) return;
        const next = this.selection(topic);
        if (!next) return;
        const count = state.queue.filter((q) => q.slug === topic.slug).length;
        const needsExtra = count === this.limits.perTopic;
        if (needsExtra && !allowExtra) {
            state.stopped[topic.slug] = { reason: 'deferred-extra', priority: next.priority };
            return;
        }
        const atLimit = count >= this.limits.perTopic + 1 || state.queue.length >= this.limits.total || (needsExtra && !state.extraTopics.includes(topic.slug) && state.extraTopics.length >= this.limits.extraTopics);
        if (atLimit) {
            state.stopped[topic.slug] = { reason: 'limit' };
            return;
        }
        if (needsExtra && !state.extraTopics.includes(topic.slug)) state.extraTopics.push(topic.slug);
        const instance = instantiate(next.question, this.random, this.history.flatMap((a) => a.answers || []));
        instance.id = `${state.attemptId}:${next.question.templateId}`;
        state.queue.push(instance);
    }

    scheduleDeferredExtra() {
        const state = this.state;
        while (!this.current) {
            const pending = this.technology.data.filter((topic) => state.stopped[topic.slug]?.reason === 'deferred-extra');
            if (!pending.length) return;
            if (state.extraTopics.length >= this.limits.extraTopics || state.queue.length >= this.limits.total) {
                pending.forEach((topic) => { state.stopped[topic.slug] = { reason: 'limit' }; });
                return;
            }
            const highest = Math.max(...pending.map((topic) => state.stopped[topic.slug].priority));
            const tied = pending.filter((topic) => state.stopped[topic.slug].priority === highest);
            const selected = tied[Math.floor(this.random() * tied.length)];
            this.schedule(selected, { allowExtra: true });
        }
    }

    submit(selected, skipped = false) {
        const question = this.current;
        if (!question || this.state.completedAt || !validAnswerSelection(question, skipped ? [] : selected, skipped)) return false;
        const state = this.state;
        const old = state.answers.find((a) => a.id === question.id);
        const same = old && old.skipped === skipped && (skipped ||
            (old.selected.length === selected.length && selected.every((id) => old.selected.includes(id))));
        if (old && !same) return false;
        if (!old) {
            const answer = sessionAnswer(question, selected, skipped, state.attemptNumber, new Date().toISOString());
            state.answers.push(answer);
            state.drafts[question.id] = answer.selected;
            this.schedule(this.technology.data.find((t) => t.slug === question.slug));
        }
        state.questionIndex++;
        if (!this.current) this.scheduleDeferredExtra();
        state.completedAt = this.current ? null : new Date().toISOString();
        return true;
    }

    result() {
        if (this.state.version < SKILL_REPORT_VERSION) return this.legacyResult();
        const version = this.state.version;
        const questionIndex = new Map(this.state.queue.map((q) => [q.id, q]));
        const topics = this.technology.data.map((topic) => summarizeSkillTopic(this.technology.key, topic, this.state.answers, questionIndex, version));
        const skills = topics.flatMap((topic) => topic.skills);
        return {
            version, technology: this.technology.key, attemptId: this.state.attemptId,
            completedAt: this.state.completedAt, topics, totalSkills: skills.length,
            ...(version >= ALGORITHM_VERSION && {
                issuedTemplateIds: this.state.queue.map(({ templateId }) => templateId),
                seed: this.state.seed,
                primaryVersion: this.state.originalVersion ?? version,
            }),
            confirmedSkills: skills.filter((skill) => skill.status === 'confirmed').length,
            readyTopics: topics.filter((topic) => topic.recommendation === 'skip-core').length,
        };
    }

    legacyResult() {
        const rows = this.technology.data.map((topic) => {
            const all = this.state.answers.filter((a) => a.slug === topic.slug);
            const summary = evaluateTopic(topic, all);
            const stop = this.state.stopped[topic.slug];
            const missingMandatory = summary.mediumConfirmed < 2 || summary.mediumMicroSkillCount < 2 || summary.hardConfirmed < 2 || summary.hardMicroSkillCount < 2;
            const blockedBySkip = Boolean(stop && all.some((a) => a.skipped) && (all.at(-1)?.skipped || (missingMandatory && !['third-hard', 'consistency'].includes(stop.requested.reason))));
            const pending = this.state.queue.some((q) => q.slug === topic.slug && !this.state.answers.some((a) => a.id === q.id));
            return {
                ...evaluateTopic(topic, all, { pending, blockedBySkip }),
                bankEvidenceCeiling: bankEvidenceCapacity(this.bank, topic.slug),
                stopReason: stop?.reason || null,
            };
        });
        return { version: this.state.version, technology: this.technology.key, attemptId: this.state.attemptId, completedAt: this.state.completedAt, ...technologyResult(rows), topics: rows };
    }
}
