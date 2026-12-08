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
    'css/box-model': 'adfbaf695d4d0f77d8d78effaa05b9ecd77b6c912187e1a53b3bbe3109dd2d01',
    'javascript/js-arrays': '88e32985e40ee902e74d71854f2b2cd5dd1c09015da65721ca9f7b7683cb648f',
    'react/use-effect': '25a53468595d8ad99a203baef2c314a7ca8c9015d283abb78ea953184a162be1',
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
