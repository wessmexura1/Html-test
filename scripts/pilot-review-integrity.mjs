import { createHash } from 'node:crypto';

const digest = (value) => createHash('sha256').update(value).digest('hex');

export function reviewReceipt(submission, review) {
    const source = JSON.stringify([submission.id, submission.revision, submission.topicId, submission.form, submission.source]);
    return `${digest(source)} ${digest(JSON.stringify(review))}\n`;
}

export function verifyPilotReviews(entries) {
    const sourceBySubmission = new Map();
    const verified = [];
    for (const { name, review, receipt } of entries) {
        if (receipt === null) continue;
        const match = /^([0-9a-f]{64}) ([0-9a-f]{64})$/.exec(receipt.trim());
        if (!match || match[2] !== digest(JSON.stringify(review))) throw new Error(`Review receipt does not match ${name}`);
        const source = sourceBySubmission.get(review.submissionId);
        if (source && source !== match[1]) throw new Error(`Different solution revisions reviewed for ${review.submissionId}`);
        sourceBySubmission.set(review.submissionId, match[1]);
        verified.push(review);
    }
    return { verified, unverified: entries.length - verified.length };
}
