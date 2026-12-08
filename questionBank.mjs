import { metadataFor } from './questionMetadata.mjs';
import { topicSkillsFor } from './skillProfiles.mjs';
import { answerFormat, SCORING_REVISION, scoringModeFor } from './soupEngine.mjs';
import { mixedChecks } from './coverageProfiles.mjs';

export const misconceptionLabels = {
    'spread-deep-copy': 'Поверхнева копія нібито дублює вкладені об’єкти',
};
const misconceptions = {
    'javascript-js-arrays-medium-2': { 2: 'spread-deep-copy' },
    'javascript-js-arrays-hard-4': { 1: 'spread-deep-copy' },
    'followup-copy-shared-field': { 1: 'spread-deep-copy' },
};
const activities = {
    'javascript-js-arrays-hard-0': 'predict-output',
    'javascript-js-arrays-hard-1': 'predict-output',
    'javascript-js-arrays-hard-4': 'predict-output',
    'followup-copy-shared-field': 'select-fix',
    'followup-copy-replace-element': 'predict-output',
    'followup-filter-predicate': 'select-fix',
    'followup-filter-empty': 'predict-output',
    'followup-border-fit-container': 'select-fix',
    'followup-border-padding-invariant': 'predict-output',
    'followup-effect-read-props': 'complete-code',
    'followup-effect-rerender-only': 'predict-output',
};

export function diagnosticMetadata(question, { outcomeId, applied, context, relatedOutcomes } = {}) {
    const choices = misconceptions[question.templateId] ?? {};
    return {
        ...answerFormat(question), outcomeId, relatedOutcomes,
        skillApplied: applied, skillContext: context,
        cognitiveLevel: context ? (applied ? 'apply' : 'understand') : undefined,
        skillActivity: activities[question.templateId] ?? (context ? (applied ? 'apply-rule' : 'explain-rule') : undefined),
        misconceptionIds: Object.fromEntries(question.options.flatMap(({ id }) => {
            const misconception = choices[id.split(':').at(-1)];
            return misconception ? [[id, misconception]] : [];
        })),
    };
}

export function sameQuestionContent(a, b) {
    return Boolean(a && b && a.prompt === b.prompt && (a.code || '') === (b.code || '') &&
        a.options.length === b.options.length && a.correctIds.length === b.correctIds.length &&
        a.correctIds.every((id) => b.correctIds.includes(id)) &&
        a.options.every(({ id, text }) => b.options.some((other) => other?.id === id && other.text === text)));
}

export function questionRevision(question) {
    if (!question) return null;
    const options = question.options.map(({ id, text }) => [id, text, question.correctIds.includes(id)]);
    options.sort(([left], [right]) => left.localeCompare(right));
    return JSON.stringify([question.prompt, question.code || '', options]);
}

export function assessmentRevision(question) {
    if (!question) return null;
    return JSON.stringify([
        SCORING_REVISION, scoringModeFor(question), question.difficulty, question.outcomeId ?? null,
        question.relatedOutcomes ?? [], question.coreSkillId ?? null, question.skillContext ?? null,
        question.skillApplied ?? null, question.cognitiveLevel ?? null, question.skillActivity ?? null,
        Object.entries(question.misconceptionIds ?? {}).sort(([a], [b]) => a.localeCompare(b)),
    ]);
}

export function makeBank(technology) {
    const bank = technology.data.flatMap((topic) => {
        const skills = topicSkillsFor(technology.key, topic.slug);
        const mapped = new Map();
        for (const skill of skills) {
            for (const item of skill.items) {
                if (mapped.has(item.templateId)) throw new Error('Duplicate skill assignment: ' + item.templateId);
                mapped.set(item.templateId, { ...item, outcomeId: skill.outcomeId, coreSkillId: skill.core ? skill.id : undefined });
            }
        }
        return ['easy', 'medium', 'hard'].flatMap((difficulty) =>
            topic[difficulty].map((question) => {
                const authored = question[4];
                if (!Number.isSafeInteger(authored?.slot) || authored.slot < 0) throw new Error('Missing stable key: ' + topic.slug);
                const templateId = `${technology.key}-${topic.slug}-${difficulty}-${authored.slot}`;
                const meta = metadataFor(technology.key, topic.slug, difficulty, authored.slot, authored);
                const skill = mapped.get(templateId);
                const item = {
                    id: templateId, templateId, slug: topic.slug, topic: topic.name, difficulty,
                    prompt: question[0], code: question[3] || '', ...meta,
                    coreSkillId: skill?.coreSkillId,
                    explanation: authored.explanation || '',
                    options: question[1].map((text, i) => ({ id: `${templateId}:option:${i}`, text })),
                    correctIds: question[2].map((i) => `${templateId}:option:${i}`),
                    consistencyClaims: Object.fromEntries(Object.entries(meta.consistencyClaims).map(([i, value]) => [`${templateId}:option:${i}`, value])),
                    parameters: {},
                };
                return { ...item, ...diagnosticMetadata(item, { ...skill, relatedOutcomes: mixedChecks[templateId]?.outcomes }) };
            }));
    });
    if (new Set(bank.map((question) => question.templateId)).size !== bank.length) throw new Error('Duplicate question key');
    const counters = new Map();
    for (const question of bank) {
        const size = question.options.length;
        const pairs = question.correctIds.length === 1 ? Array.from({ length: size }, (_, i) => [i]) :
            Array.from({ length: size }, (_, i) => Array.from({ length: size - i - 1 }, (_, j) => [i, i + j + 1])).flat();
        const key = `${question.difficulty}/${size}`;
        const counter = counters.get(key) || 0;
        counters.set(key, counter + 1);
        const positions = pairs[counter % pairs.length];
        const correct = question.options.filter((o) => question.correctIds.includes(o.id));
        const other = question.options.filter((o) => !question.correctIds.includes(o.id));
        question.options = Array.from({ length: size }, (_, i) => positions.includes(i) ? correct.shift() : other.shift());
    }
    return bank;
}

const variants = {
    'css-units-hard-0': {
        parameters: [18, 20, 22, 24].flatMap((font) => [2, 3].map((factor) => ({ font, factor, root: 16 }))),
        render: ({ font, factor, root }) => ({
            code: `html { font-size: ${root}px; }\n.card {\n  font-size: ${font}px;\n  padding: ${factor}em;\n}`,
            values: [font * factor, root * factor, font, factor].map((value) => value + 'px'),
        }),
    },
    'javascript-js-arrays-hard-0': {
        parameters: [1, 3, 5].flatMap((left) => [2, 3].map((factor) => ({ left, right: left + 2, factor }))),
        render: ({ left, right, factor }) => {
            const before = JSON.stringify([left, right]);
            const after = JSON.stringify([left * factor, right * factor]);
            return {
                code: `const source = [${left}, ${right}];\nconst result = source.map(x => x * ${factor});\nconsole.log(JSON.stringify(result), JSON.stringify(source));`,
                values: [`${after} ${before}`, `${after} ${after}`, `${before} ${after}`, `${before} ${before}`],
            };
        },
    },
};

export function restoreQuestionVariant(question, parameters) {
    if (!parameters || Object.keys(parameters).length === 0) return question;
    const match = variants[question.templateId]?.parameters.find((candidate) =>
        Object.keys(parameters).length === Object.keys(candidate).length &&
        Object.entries(candidate).every(([key, value]) => parameters[key] === value));
    if (!match) return null;
    const { code, values } = variants[question.templateId].render(match);
    const options = question.options.map((option) => ({ ...option, text: values[Number(option.id.split(':').at(-1))] }));
    return { ...question, parameters: match, code, options };
}

export function questionVariants(question) {
    return (variants[question.templateId]?.parameters ?? []).map((params) =>
        questionRevision(restoreQuestionVariant(question, params)));
}

export function matchesIssuedQuestion(source, issued, { legacyCore = false } = {}) {
    if (!source || source.templateId !== issued?.templateId || source.slug !== issued.slug ||
        !Array.isArray(issued.options) || !Array.isArray(issued.correctIds) ||
        !sameQuestionContent(restoreQuestionVariant(source, issued.parameters), issued)) return false;
    if (legacyCore) {
        return Boolean(source.coreSkillId && source.coreSkillId === issued.coreSkillId &&
            source.difficulty === issued.difficulty && source.skillContext === issued.skillContext &&
            source.skillApplied === issued.skillApplied);
    }
    return assessmentRevision(source) === assessmentRevision(issued);
}

export function instantiate(question, random = Math.random, previous = []) {
    const parameterSets = variants[question.templateId]?.parameters;
    let rendered = question;
    if (parameterSets) {
        const unused = parameterSets.filter((params) => !previous.some((a) => a.templateId === question.templateId && JSON.stringify(a.parameters) === JSON.stringify(params)));
        const choices = unused.length ? unused : parameterSets;
        rendered = restoreQuestionVariant(question, choices[Math.floor(random() * choices.length)]);
    }
    const instance = structuredClone(rendered);
    for (let i = instance.options.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [instance.options[i], instance.options[j]] = [instance.options[j], instance.options[i]];
    }
    return instance;
}
