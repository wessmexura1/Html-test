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
    const ids = new Set(session.queue.map((item) => item?.id));
    return ids.size === session.queue.length && session.queue.every((item) =>
        typeof item?.id === 'string' && typeof item.prompt === 'string' &&
        Array.isArray(item.options) && Array.isArray(item.correctIds)) &&
        session.answers.every((answer) => ids.has(answer?.id) && Array.isArray(answer.selected));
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
    let result = report?.technology === technology && Array.isArray(report.topics) ? report : null;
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
    if (attemptState(storage, technology, version).kind !== 'available') return false;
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
    if (kind !== 'active' || session.attemptId !== state.attemptId ||
        (session.storageRevision ?? 0) !== revision) return false;
    storage.setItem(savedKey('session', technology, version), JSON.stringify({ ...state, storageRevision: revision + 1 }));
    state.storageRevision = revision + 1;
    return true;
}
