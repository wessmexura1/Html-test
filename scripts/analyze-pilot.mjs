import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { analyzePilot } from '../pilotAnalysis.mjs';
import { verifyPilotReviews } from './pilot-review-integrity.mjs';

async function readDataset(directory, withReceipts = false) {
    const entries = await readdir(directory, { withFileTypes: true });
    return Promise.all(entries.filter((file) => file.isFile() && file.name.endsWith('.json')).sort((a, b) => a.name.localeCompare(b.name))
        .map(async (file) => {
            try {
                const path = join(directory, file.name);
                const data = JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''));
                if (!withReceipts) return data;
                const receipt = await readFile(path + '.sha256', 'utf8').catch((error) => {
                    if (error.code === 'ENOENT') return null;
                    throw error;
                });
                return { name: file.name, review: data, receipt };
            } catch (error) {
                throw new Error(file.name + ': ' + error.message, { cause: error });
            }
        }));
}

try {
    const [predictions, reviews] = process.argv.slice(2);
    if (!predictions || !reviews) throw new Error('Usage: node scripts/analyze-pilot.mjs <predictions-dir> <benchmark-reviews-dir>');
    const [predicted, graded] = await Promise.all([readDataset(predictions), readDataset(reviews, true)]);
    const { verified, unverified } = verifyPilotReviews(graded);
    if (unverified) console.error(`Excluded ${unverified} review file(s) without a matching .sha256 receipt.`);
    console.log(JSON.stringify(analyzePilot(predicted, verified), null, 2));
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
