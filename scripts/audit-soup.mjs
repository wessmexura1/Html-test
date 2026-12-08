// Read-only simulations. Results are reproducible examples, not population estimates.
import html from '../questionData.mjs';
import css from '../cssQuestionData.mjs';
import git from '../gitQuestionData.mjs';
import react from '../reactQuestionData.mjs';
import javascript from '../jsQuestionData.mjs';
import { DiagnosticSession } from '../diagnosticSession.mjs';
import { makeBank } from '../questionBank.mjs';

const technologies = { html, css, git, react, javascript };
const cohortSize = process.argv.includes('--quick') ? 20 : 100;
function seededRandom(seed) {
    let value = seed >>> 0;
    return () => ((value = (Math.imul(value, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

function randomOptions(options, random) {
    const available = [...options];
    return Array.from({ length: options.length }, () =>
        available.splice(Math.floor(random() * available.length), 1)[0]);
}

function run(key, data, seed, strategy) {
    const session = new DiagnosticSession({ key, data }, { random: seededRandom(seed) });
    const draw = seededRandom(seed + 100_003);
    const learned = new Map();
    const missing = session.current?.coreSkillId;
    const missingTopic = session.current?.slug;
    while (session.current) {
        const question = session.current;
        if (!learned.has(question.slug) && question.coreSkillId) learned.set(question.slug, question.coreSkillId);
        const belongsToOtherSkill = question.coreSkillId !== learned.get(question.slug);
        const wrong = question.options.find((option) => !question.correctIds.includes(option.id));
        const noisy = strategy === 'strong-with-lapses' ? draw() : 1;
        const lacksSkill = strategy === 'one-known-gap' && question.slug === missingTopic && question.coreSkillId === missing;
        const skip = strategy === 'skipped' || (strategy === 'one-skill-skip' && belongsToOtherSkill) || noisy < 0.05;
        let selected = question.correctIds;
        if (strategy === 'wrong' || (strategy === 'one-skill-error' && belongsToOtherSkill) || lacksSkill || noisy < 0.1) selected = [wrong.id];
        if (strategy === 'partial') selected = question.correctIds.slice(0, 1);
        if (strategy === 'guess-one' || strategy === 'guess-pair' || (strategy === 'theory-strong' && question.skillApplied)) {
            const limit = strategy === 'guess-one' ? 1 : question.correctIds.length;
            selected = randomOptions(question.options, draw).slice(0, limit).map((option) => option.id);
        }
        if (strategy === 'longest') {
            selected = [...question.options].sort((a, b) => b.text.length - a.text.length)
                .slice(0, question.correctIds.length).map((option) => option.id);
        }
        if (!session.submit(selected, skip)) throw new Error('Question could not be submitted');
        if (session.state.answers.length > session.limits.total) throw new Error('Exceeded question limit');
    }

    const result = session.result();
    const skills = result.topics.flatMap((topic) => topic.skills);
    const missingStatus = result.topics.find((topic) => topic.slug === missingTopic)?.skills.find((skill) => skill.id === missing)?.status;
    return {
        questions: session.state.answers.length,
        readyTopics: result.readyTopics,
        recommendedSkips: result.topics.filter((topic) => topic.recommendation === 'skip-core').map((topic) => topic.slug),
        confirmedSkills: result.confirmedSkills,
        provisionalSkills: skills.filter((skill) => skill.status === 'provisional').length,
        skillsToStudy: skills.filter((skill) => skill.status === 'gap').length,
        unseenSkills: skills.filter((skill) => skill.status === 'unseen').length,
        reviewSkills: skills.filter((skill) => skill.status === 'review').length,
        missingStatus: strategy === 'one-known-gap' ? missingStatus : null,
    };
}

function cohort(key, data, strategy) {
    const runs = Array.from({ length: cohortSize }, (_, seed) => run(key, data, seed + 1, strategy));
    const mean = (field) => runs.reduce((sum, result) => sum + result[field], 0) / runs.length;
    return {
        runs: runs.length,
        meanQuestions: mean('questions'),
        meanReadyTopics: mean('readyTopics'),
        gaps: runs.reduce((sum, result) => sum + result.skillsToStudy, 0),
        unresolved: runs.reduce((sum, result) => sum + result.reviewSkills + result.provisionalSkills + result.unseenSkills, 0),
        ...(strategy === 'one-known-gap' && {
            targetResults: Object.fromEntries(['confirmed', 'gap', 'provisional', 'review', 'unseen'].map((status) =>
                [status, runs.filter((result) => result.missingStatus === status).length])),
        }),
    };
}

const stats = Object.fromEntries(Object.entries(technologies).map(([key, data]) => {
    const bank = makeBank({ key, data });
    const perfect = Array.from({ length: 30 }, (_, seed) => run(key, data, seed + 1, 'full'));
    const deterministic = Object.fromEntries(['wrong', 'skipped', 'partial', 'one-skill-skip', 'one-skill-error']
        .map((strategy) => [strategy, run(key, data, 1, strategy)]));
    const heuristic = Object.fromEntries(['guess-one', 'guess-pair', 'longest'].map((strategy) => {
        const trials = Array.from({ length: cohortSize }, (_, seed) => run(key, data, seed + 1, strategy));
        const skips = trials.flatMap((result) => result.recommendedSkips);
        return [strategy, {
            trials: trials.length,
            maxConfirmedSkills: Math.max(...trials.map((result) => result.confirmedSkills)),
            recommendedSkips: skips.length,
            topics: [...new Set(skips)],
        }];
    }));
    return [key, {
        topics: data.length,
        bank: bank.length,
        coreItems: bank.filter((question) => question.coreSkillId).length,
        perfect: {
            runs: perfect.length,
            minReadyTopics: Math.min(...perfect.map((result) => result.readyTopics)),
            questionRange: [Math.min(...perfect.map((result) => result.questions)), Math.max(...perfect.map((result) => result.questions))],
        },
        deterministic,
        heuristic,
        synthetic: Object.fromEntries(['one-known-gap', 'strong-with-lapses', 'theory-strong']
            .map((strategy) => [strategy, cohort(key, data, strategy)])),
    }];
}));
console.log(JSON.stringify(stats, null, 2));
