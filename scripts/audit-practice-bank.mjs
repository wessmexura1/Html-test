import { createHash } from 'node:crypto';
import { createCoverageCatalog } from '../coverageRoute.mjs';
import { followupRationales } from '../followupItems.mjs';
import { practiceItemReviews, reviewedSources } from '../practiceItemReviews.mjs';
import { PRACTICE_REVISION, practiceTasks } from '../practiceTasks.mjs';
import { validatePracticeCatalog } from '../practiceAssessment.mjs';
import html from '../questionData.mjs';
import css from '../cssQuestionData.mjs';
import git from '../gitQuestionData.mjs';
import react from '../reactQuestionData.mjs';
import javascript from '../jsQuestionData.mjs';

// Reviewed snapshots are versioned with the pilot. A content edit needs new
// editorial review rather than silently inheriting the old approval.
const reviewedSnapshots = {
    'html/forms': 'eb91d8139d997b3ed4cc176ab40ef4b894c0693f061c8b21d57b43bec3d78506',
    'css/box-model': '72a1e1dd5ed6966db50d6834f6c9bcefaaaa37bc83cd8732cccc79bf73447694',
    'javascript/js-arrays': '33eed36728469fc63bd067a6c207c193b1614a2608deda8fc962e5fb4e1a1cf6',
    'react/use-effect': 'e23c03ce3b36151d10074df75ec7356b0d56400bac331c09ddd19c2a1ce25017',
    'git/git-commands': 'ed00b32c41ca86610a8dbd6cf5f5e8e9e725f91930ff572d8f9b755ca414ac98',
};

const technologies = Object.entries({ html, css, git, react, javascript }).map(([key, data]) => ({ key, data }));
const catalog = createCoverageCatalog(technologies);
validatePracticeCatalog(catalog);
const required = [...catalog.outcomes.values()].filter((skill) => skill.required);
const auditedIds = new Set();
const snapshots = {};
const scope = {};
for (const [topicId, task] of Object.entries(practiceTasks)) {
    if (!reviewedSources[topicId]) throw new Error('Official source missing for ' + topicId);
    const relevant = required.filter((skill) => skill.topicId === topicId);
    const snapshotsBySkill = [];
    let count = 0;
    for (const skill of relevant) {
        const distinct = new Set(skill.questions.map((question) => question.skillContext));
        if (distinct.size < 2 || !skill.questions.some((question) => question.skillApplied)) {
            throw new Error('Too little independent evidence for ' + skill.id);
        }
        for (const question of skill.questions) {
            const id = question.templateId;
            const rationale = question.reserved ? followupRationales[id.slice('followup-'.length)] : practiceItemReviews[id];
            if (!rationale || rationale.length !== question.options.length || rationale.some((reason) => reason.trim() === '')) {
                throw new Error('Editorial rationale missing for ' + id);
            }
            const { difficulty, prompt, code, skillContext, skillApplied, options, correctIds } = question;
            snapshotsBySkill.push([
                id, skill.id, difficulty, prompt, code, skillContext, skillApplied,
                options.toSorted((a, b) => a.id.localeCompare(b.id)), correctIds.toSorted(), rationale,
            ]);
            auditedIds.add(id);
            count++;
        }
    }
    snapshots[topicId] = createHash('sha256')
        .update(JSON.stringify([PRACTICE_REVISION, reviewedSources[topicId], task, snapshotsBySkill]))
        .digest('hex');
    scope[topicId] = count;
}
if (Object.keys(practiceItemReviews).some((id) => !auditedIds.has(id))) throw new Error('Orphaned editorial review');
if (process.argv.includes('--inspect-snapshot')) {
    console.log(JSON.stringify(snapshots, null, 2));
} else {
    for (const [topicId, digest] of Object.entries(snapshots)) {
        if (reviewedSnapshots[topicId] !== digest) throw new Error('Reviewed content has changed for ' + topicId);
    }
    const allRequiredItems = new Set(required.flatMap((skill) => skill.questions.map((item) => item.templateId)));
    const report = { revision: PRACTICE_REVISION, reviewed: auditedIds.size, requiredItems: allRequiredItems.size, scope };
    if (process.argv.includes('--inventory')) {
        report.remaining = required.flatMap((skill) => skill.questions.filter(({ templateId }) => !auditedIds.has(templateId))
            .map(({ templateId, difficulty, skillContext, prompt }) => ({ id: templateId, skill: skill.id, difficulty, skillContext, prompt })));
    }
    console.log(JSON.stringify(report, null, 2));
}
