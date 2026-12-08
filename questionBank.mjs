import { metadataFor } from './questionMetadata.mjs';
import { contextFor, coreSkillsFor } from './skillProfiles.mjs';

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

export function makeBank(technology) {
    const bank = technology.data.flatMap((topic) => {
        const skills = coreSkillsFor(technology.key, topic.slug);
        const mapped = new Map(skills.flatMap((skill) => skill.items.map((item) =>
            [`${item.difficulty}/${item.index}`, { coreSkillId: skill.id, skillApplied: item.applied, skillContext: item.context }],
        )));
        return ['easy', 'medium', 'hard'].flatMap((difficulty) =>
            topic[difficulty].map((question, index) => {
                const templateId = `${technology.key}-${topic.slug}-${difficulty}-${index}`;
                const meta = metadataFor(technology.key, topic.slug, difficulty, index);
                const skill = mapped.get(`${difficulty}/${index}`);
                return {
                    id: templateId, templateId, slug: topic.slug, topic: topic.name, difficulty,
                    prompt: question[0], code: question[3] || '', ...meta,
                    ...(skill && { ...skill, skillContext: contextFor(templateId, skill.skillContext) }),
                    explanation: question[4]?.explanation || '',
                    options: question[1].map((text, i) => ({ id: `${templateId}:option:${i}`, text })),
                    correctIds: question[2].map((i) => `${templateId}:option:${i}`),
                    consistencyClaims: Object.fromEntries(Object.entries(meta.consistencyClaims).map(([i, value]) => [`${templateId}:option:${i}`, value])),
                    parameters: {},
                };
            }));
    });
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

export function instantiate(question, random = Math.random, previous = []) {
    const instance = structuredClone(question);
    if (question.templateId === 'css-units-hard-0') {
        const variants = [18, 20, 22, 24].flatMap((font) => [2, 3].map((factor) => ({ font, factor, root: 16 })));
        const unused = variants.filter((params) => !previous.some((a) => a.templateId === question.templateId && JSON.stringify(a.parameters) === JSON.stringify(params)));
        const choices = unused.length ? unused : variants;
        const params = choices[Math.floor(random() * choices.length)];
        instance.parameters = params;
        instance.code = `html { font-size: ${params.root}px; }\n.card {\n  font-size: ${params.font}px;\n  padding: ${params.factor}em;\n}`;
        const values = [params.font * params.factor, params.root * params.factor, params.font, params.factor];
        instance.options.forEach((option) => { option.text = `${values[Number(option.id.split(':').at(-1))]}px`; });
    }
    for (let i = instance.options.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [instance.options[i], instance.options[j]] = [instance.options[j], instance.options[i]];
    }
    return instance;
}
