import { readFile, unlink, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { createReview, validSubmission } from '../practiceAssessment.mjs';
import { practiceTasks } from '../practiceTasks.mjs';
import { reviewReceipt } from './pilot-review-integrity.mjs';

try {
    const [input, reviewer, output] = process.argv.slice(2);
    if (!input || !reviewer || !output) {
        throw new Error('Usage: node scripts/review-practice.mjs <solution.json> <reviewer-code> <review.json>');
    }
    const submission = JSON.parse((await readFile(input, 'utf8')).replace(/^\uFEFF/, ''));
    if (!validSubmission(submission)) throw new Error('Invalid solution or incompatible instrument revision');
    const { prompt, rubric } = practiceTasks[submission.topicId][submission.form];
    console.log(prompt + '\n\n' + submission.source.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '') + '\n');
    const terminal = createInterface({ input: process.stdin, output: process.stdout });
    const ratings = {};
    try {
        for (const [criterion, check] of Object.entries(rubric)) {
            console.log('\n' + check);
            let state;
            while (!state) {
                const choice = (await terminal.question('[p] pass  [f] fail  [u] unscorable > ')).trim();
                state = new Map([['p', 'pass'], ['f', 'fail'], ['u', 'unscorable']]).get(choice);
            }
            let note = '';
            while (state !== 'pass' && !note) {
                note = (await terminal.question('Observed result, up to 320 characters > ')).trim().slice(0, 320);
            }
            ratings[criterion] = { state, note };
        }
    } finally {
        terminal.close();
    }
    const review = createReview(submission, reviewer, ratings);
    if (!review) throw new Error('Invalid review or reviewer code');
    const options = { encoding: 'utf8', flag: 'wx' };
    await writeFile(output, JSON.stringify(review, null, 2) + '\n', options);
    if (submission.form === 'benchmark') {
        try {
            await writeFile(output + '.sha256', reviewReceipt(submission, review), options);
        } catch (error) {
            await unlink(output);
            throw error;
        }
    }
    console.log(output);
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
