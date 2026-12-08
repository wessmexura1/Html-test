import { validAnswerSelection } from './soupEngine.mjs';

// The app has no account or server-side identity. This policy applies per browser origin.
export const attemptLockKey = (technology) => `soup-one-attempt-${technology}`;
export const savedKey = (kind, technology, version) => `soup-v${version}-${kind}-${technology}`;

function parseStored(raw) {
    if (!raw) return null;
    try { return JSON.parse(raw); } catch { return null; }
}

function validSession(session, technology, version) {
    if (!Number.isInteger(session?.version) || session.version < 2 || session.version > version ||
        session.technologyKey !== technology || typeof session.attemptId !== 'string' ||
        !Array.isArray(session.queue) || !session.queue.length || !Array.isArray(session.answers) ||
        !Number.isInteger(session.questionIndex) || session.questionIndex < 0 || session.questionIndex > session.queue.length ||
        !session.drafts || !session.stopped || !Array.isArray(session.revisions) || !Array.isArray(session.extraTopics)) return false;
    const questions = new Map(session.queue.map((item) => [item?.id, item]));
    if (questions.size !== session.queue.length || !session.queue.every((item) =>
        typeof item?.id === 'string' && typeof item.prompt === 'string' &&
        Array.isArray(item.options) && item.options.every((option) => typeof option?.id === 'string') &&
        Array.isArray(item.correctIds))) return false;
    const answered = new Set(session.answers.map((answer) => answer?.id));
    if (answered.size !== session.answers.length || !session.answers.every((answer) => {
        const question = questions.get(answer?.id);
        return question && validAnswerSelection(question, answer.selected, answer.skipped ?? false);
    })) return false;
    if (session.version < 5) return true;
    const templates = new Set(session.queue.map((question) => question.templateId));
    return Number.isSafeInteger(session.storageRevision ?? 0) && (session.storageRevision ?? 0) >= 0 &&
        templates.size === session.queue.length && session.queue.every((question) => {
        const ids = new Set(question.options.map((option) => option?.id));
        const keys = new Set(question.correctIds);
        return typeof question.templateId === 'string' && question.templateId.startsWith(technology + '-') &&
            question.id === `${session.attemptId}:${question.templateId}` &&
            ids.size === question.options.length && question.options.every((option) => typeof option?.id === 'string' && typeof option.text === 'string') &&
            keys.size > 0 && keys.size === question.correctIds.length && question.correctIds.every((id) => ids.has(id));
    }) && session.answers.every((answer) => typeof answer.skipped === 'boolean' &&
        questions.get(answer.id).templateId === answer.templateId && answer.questionId === answer.id) &&
        session.queue.every((question, index) => answered.has(question.id) === (index < answered.size)) &&
        session.questionIndex <= answered.size && (!session.completedAt ||
            (answered.size === session.queue.length && session.questionIndex === session.queue.length));
}

export function attemptState(storage, technology, version) {
    let sessionRaw = storage.getItem(savedKey('session', technology, version));
    let resultRaw = storage.getItem(savedKey('result', technology, version));
    // A version bump preserves the original attempt and any saved report.
    for (let previous = version - 1; previous >= 2 && !sessionRaw && !resultRaw; previous--) {
        sessionRaw = storage.getItem(savedKey('session', technology, previous));
        resultRaw = storage.getItem(savedKey('result', technology, previous));
    }
    const lock = storage.getItem(attemptLockKey(technology));
    const saved = parseStored(sessionRaw);
    let session = validSession(saved, technology, version) ? saved : null;
    const report = parseStored(resultRaw);
    const lockId = parseStored(lock)?.attemptId;
    if (session && lockId && lockId !== session.attemptId) session = null;
    let result = report?.technology === technology && Array.isArray(report.topics) &&
        (!report.attemptId || ((!lockId || lockId === report.attemptId) && (!session || session.attemptId === report.attemptId))) ? report : null;
    if (!session || (session.completedAt && !result)) {
        const attemptId = session?.attemptId ?? result?.attemptId ?? parseStored(lock)?.attemptId;
        for (let revision = version; revision >= 2; revision--) {
            const history = parseStored(storage.getItem(savedKey('history', technology, revision)));
            if (!Array.isArray(history)) continue;
            const archived = history.findLast((entry) => validSession(entry, technology, version) &&
                Boolean(entry.completedAt) && (!attemptId || entry.attemptId === attemptId));
            if (!archived) continue;
            const { result: archivedReport, ...archivedSession } = archived;
            session ??= archivedSession;
            if (!result && archivedReport?.technology === technology && Array.isArray(archivedReport.topics) &&
                (!archivedReport.attemptId || archivedReport.attemptId === session.attemptId)) result = archivedReport;
            break;
        }
    }
    if (result || session?.completedAt) return { kind: 'completed', session, result };
    if (session) return { kind: 'active', session, result: null };
    if (lock || sessionRaw || resultRaw) return { kind: 'blocked', session, result };
    return { kind: 'available', session: null, result: null };
}

export function claimAttempt(storage, technology, version, state) {
    if (!validSession(state, technology, version) || attemptState(storage, technology, version).kind !== 'available') return false;
    const sessionKey = savedKey('session', technology, version);
    storage.setItem(sessionKey, JSON.stringify(state));
    try {
        storage.setItem(attemptLockKey(technology), JSON.stringify({
            attemptId: state.attemptId, startedAt: state.startedAt, version,
        }));
    } catch (error) {
        storage.removeItem(sessionKey);
        throw error;
    }
    return true;
}

export function saveAttempt(storage, technology, version, state) {
    const { kind, session } = attemptState(storage, technology, version);
    const revision = state.storageRevision ?? 0;
    if (kind !== 'active' || session.attemptId !== state.attemptId || !validSession(state, technology, version) ||
        (session.storageRevision ?? 0) !== revision) return false;
    storage.setItem(savedKey('session', technology, version), JSON.stringify({ ...state, storageRevision: revision + 1 }));
    state.storageRevision = revision + 1;
    return true;
}
