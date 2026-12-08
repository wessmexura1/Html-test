import { ALGORITHM_VERSION, limitsFor, evaluateTopic, scoreAnswer, technologyResult, bankEvidenceCapacity } from './soupEngine.mjs';
import { makeBank, instantiate, sameQuestionContent } from './questionBank.mjs';
import { selectSkillQuestion, summarizeSkillTopic } from './skillEvidence.mjs';

function migrateActiveSession(saved, bank) {
    if (!saved || saved.version === ALGORITHM_VERSION || saved.completedAt) return saved;
    if (![2, 3].includes(saved.version)) throw new Error(`Unsupported diagnostic session version: ${saved.version}`);
    const migrated = structuredClone(saved);
    const current = new Map(bank.map((q) => [q.templateId, q]));
    for (const question of migrated.queue) {
        const item = current.get(question.templateId);
        const matched = sameQuestionContent(item, question) ? item : null;
        question.coreSkillId = matched?.coreSkillId;
        question.skillApplied = matched?.skillApplied;
        question.skillContext = matched?.skillContext;
    }
    const questions = new Map(migrated.queue.map((question) => [question.id, question]));
    for (const answer of migrated.answers) {
        const question = questions.get(answer.id);
        if (!question) throw new Error(`Cannot migrate answer without question: ${answer.id}`);
        answer.score = answer.skipped ? null : scoreAnswer(question, answer.selected);
        answer.coreSkillId = question.coreSkillId;
        answer.skillApplied = question.skillApplied;
        answer.skillContext = question.skillContext;
    }
    // Retain already issued questions and discard v3 scoring stops. A topic can
    // continue under the new rules wherever there is room in its original budget.
    migrated.stopped = {};
    migrated.version = ALGORITHM_VERSION;
    return migrated;
}

export class DiagnosticSession {
    constructor(technology, { history = [], random = Math.random, saved = null } = {}) {
        this.technology = technology;
        this.bank = makeBank(technology);
        this.random = random;
        this.history = history;
        this.limits = limitsFor(technology.data.length);
        this.state = migrateActiveSession(saved, this.bank) || {
            version: ALGORITHM_VERSION, technologyKey: technology.key,
            attemptId: globalThis.crypto.randomUUID(), attemptNumber: history.length + 1,
            startedAt: new Date().toISOString(), questionIndex: 0, queue: [], answers: [],
            drafts: {}, extraTopics: [], stopped: {}, revisions: [], completedAt: null,
        };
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
        if (!question || (!skipped && (!selected.length || selected.length > question.correctIds.length || new Set(selected).size !== selected.length || selected.some((id) => !question.options.some((o) => o.id === id))))) return false;
        const state = this.state;
        const old = state.answers.find((a) => a.id === question.id);
        const same = old && old.skipped === skipped && (skipped ||
            (old.selected.length === selected.length && selected.every((id) => old.selected.includes(id))));
        if (!same) {
            if (old) {
                // Follow-up items already issued are still evidence in their own
                // right. Keep them and their budget slots when a reply is edited.
                state.revisions.push({ timestamp: new Date().toISOString(), answers: [old] });
                state.answers = state.answers.filter((a) => a.id !== question.id);
            }
            const answer = {
                id: question.id, questionId: question.id, templateId: question.templateId,
                slug: question.slug, difficulty: question.difficulty, microSkill: question.microSkill,
                coreSkillId: question.coreSkillId, skillContext: question.skillContext, skillApplied: question.skillApplied,
                selected: skipped ? [] : [...selected], score: skipped ? null : scoreAnswer(question, selected), skipped,
                attemptNumber: state.attemptNumber, parameters: question.parameters,
                consistencyGroupId: question.consistencyGroupId, consistencyClaims: question.consistencyClaims,
                timestamp: new Date().toISOString(),
            };
            state.answers.push(answer);
            // Keep evidence in presentation order after edits, not in time-of-last-edit order.
            state.answers.sort((a, b) => state.queue.findIndex((q) => q.id === a.id) - state.queue.findIndex((q) => q.id === b.id));
            state.drafts[question.id] = answer.selected;
            this.schedule(this.technology.data.find((t) => t.slug === question.slug));
        }
        state.questionIndex++;
        if (!this.current) this.scheduleDeferredExtra();
        // Revising an answer can append a replacement question to a finished attempt.
        // Such an attempt must remain resumable until the replacement is answered.
        state.completedAt = this.current ? null : new Date().toISOString();
        return { revised: Boolean(old && !same) };
    }

    result() {
        if (this.state.version < ALGORITHM_VERSION) return this.legacyResult();
        const questionIndex = new Map(this.state.queue.map((q) => [q.id, q]));
        const topics = this.technology.data.map((topic) => summarizeSkillTopic(this.technology.key, topic, this.state.answers, questionIndex));
        const skills = topics.flatMap((topic) => topic.skills);
        return {
            version: ALGORITHM_VERSION, technology: this.technology.key, attemptId: this.state.attemptId,
            completedAt: this.state.completedAt, topics, totalSkills: skills.length,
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
