import htmlData from "../questionData.mjs";
import cssData from "../cssQuestionData.mjs";
import gitData from "../gitQuestionData.mjs";
import reactData from "../reactQuestionData.mjs";
import jsData from "../jsQuestionData.mjs";
import { makeBank } from "../questionBank.mjs";
import { coreSkillsFor } from "../skillProfiles.mjs";
import { limitsFor } from "../soupEngine.mjs";

const technologies = [
    { name: "HTML", data: htmlData, expectedTopics: 9, expectedQuestions: 135 },
    { name: "CSS", data: cssData, expectedTopics: 14, expectedQuestions: 210 },
    { name: "Git", data: gitData, expectedTopics: 9, expectedQuestions: 135 },
    { name: "React", data: reactData, expectedTopics: 17, expectedQuestions: 255 },
    { name: "JavaScript", data: jsData, expectedTopics: 17, expectedQuestions: 255 },
];

const issues = [];
const normalizedPrompts = new Map();
const theoreticalHardTopics = {
    HTML: new Set(["basics", "text"]),
    CSS: new Set(["css-basics"]),
    Git: new Set(["git-basics", "github-workflow", "gitignore"]),
    React: new Set(["react-basics"]),
    JavaScript: new Set(["js-basics", "js-types"]),
};

const fail = (row, message) =>
    issues.push(`${row.technology}/${row.topic}/${row.difficulty}/${row.index}: ${message}`);

for (const technology of technologies) {
    const rows = technology.data.flatMap((topic) =>
        ["easy", "medium", "hard"].flatMap((difficulty) =>
            topic[difficulty].map((question, index) => ({
                technology: technology.name,
                topic: topic.slug,
                difficulty,
                index: index + 1,
                question,
            })),
        ),
    );

    if (technology.data.length !== technology.expectedTopics) {
        issues.push(
            `${technology.name}: очікується ${technology.expectedTopics} тем, отримано ${technology.data.length}`,
        );
    }
    if (rows.length !== technology.expectedQuestions) {
        issues.push(
            `${technology.name}: очікується ${technology.expectedQuestions} питань, отримано ${rows.length}`,
        );
    }

    for (const topic of technology.data) {
        for (const difficulty of ["easy", "medium", "hard"]) {
            if (topic[difficulty].length !== 5) {
                issues.push(`${technology.name}/${topic.slug}/${difficulty}: очікується 5 питань`);
            }
        }
    }

    for (const row of rows) {
        const [prompt, options, correct, code = ""] = row.question;
        if (row.technology === 'JavaScript' && !row.question[4]?.explanation?.trim()) {
            fail(row, 'відсутнє авторське пояснення');
        }
        const expected =
            row.difficulty === "easy"
                ? [4, 1]
                : row.difficulty === "medium"
                  ? [5, 2]
                  : code
                    ? [4, 1]
                    : [6, 2];

        if (typeof prompt !== "string" || !prompt.endsWith("?")) {
            fail(row, "питання має завершуватися знаком питання");
        }
        if (!Array.isArray(options) || options.length !== expected[0]) {
            fail(row, `очікується ${expected[0]} варіанти, отримано ${options?.length ?? 0}`);
        }
        if (!Array.isArray(correct) || correct.length !== expected[1]) {
            fail(row, `очікується ${expected[1]} правильні відповіді, отримано ${correct?.length ?? 0}`);
        }
        if (new Set(correct).size !== correct.length) {
            fail(row, "індекси правильних відповідей дублюються");
        }
        if (correct.some((index) => index < 0 || index >= options.length)) {
            fail(row, "індекс правильної відповіді виходить за межі варіантів");
        }
        if (new Set(options.map((option) => option.trim())).size !== options.length) {
            fail(row, "варіанти містять точний дублікат");
        }
        if (options.some((option) => /(завжди|ніколи|автоматично)/iu.test(option))) {
            fail(row, "варіант містить абсолютне слово-підказку");
        }
        if (options.some((option) => !String(option).trim())) {
            fail(row, "варіант відповіді порожній");
        }
        if (row.technology === 'HTML') {
            const bareAttribute = /((?:атрибут(?:а|ів|ом|у|і)?|значення(?:м)?|текст)\s+)(alt|id|class|for|name|src|href|type|rel|scope|lang|title|content|charset|width|height|loading|action|method|required|pattern|placeholder|aria-[\w-]+)(?!\s*=)/iu;
            for (const value of [prompt, ...options]) {
                const prose = value.split(/<[^>]*>/g).join(' ');
                if (bareAttribute.test(prose)) fail(row, 'назву HTML-атрибута в тексті потрібно взяти в одинарні лапки');
            }
        }
        if (code && !code.includes("\n")) {
            fail(row, "Hard-код потрібно форматувати у кілька рядків");
        }
        if (row.difficulty !== "hard" && code) {
            fail(row, `${row.difficulty} не повинен містити Hard-сценарій коду`);
        }
        if (row.difficulty === "medium" && !/(два|дві|обидва|обидві)/iu.test(prompt)) {
            fail(row, "Medium має однозначно вимагати вибір двох відповідей у самому питанні");
        }
        if (row.difficulty === "hard") {
            const shouldBeTheoretical = theoreticalHardTopics[row.technology].has(row.topic);
            if (shouldBeTheoretical && code) {
                fail(row, "Hard для цієї базової теми має бути теоретичним");
            }
            if (!shouldBeTheoretical && !code) {
                fail(row, "Hard для цієї теми має містити необхідний для відповіді код або сценарій");
            }
            if (shouldBeTheoretical && !/(два|дві|обидва|обидві)/iu.test(prompt)) {
                fail(row, "Теоретичний Hard має однозначно вимагати вибір двох відповідей");
            }
        }

        if (row.technology !== "HTML") {
            const promptKey = `${row.technology}:${prompt.trim().toLowerCase()}:${code.trim()}`;
            if (normalizedPrompts.has(promptKey)) {
                fail(row, `питання дублює ${normalizedPrompts.get(promptKey)}`);
            } else {
                normalizedPrompts.set(promptKey, `${row.topic}/${row.difficulty}/${row.index}`);
            }
        }
    }

    const bank = makeBank({ key: technology.name.toLowerCase(), data: technology.data });
    for (const topic of technology.data) {
        const prompts = new Set();
        for (const question of bank.filter((item) => item.slug === topic.slug)) {
            const identity = `${question.difficulty}/${question.prompt}`;
            if (prompts.has(identity)) issues.push(`${technology.name}/${topic.slug}: дубль ключа SQL ${identity}`);
            prompts.add(identity);
        }
        const skills = coreSkillsFor(technology.name.toLowerCase(), topic.slug);
        const mapped = new Set();
        if (!skills.length || skills.length > limitsFor(technology.data.length).perTopic ||
            new Set(skills.map((skill) => skill.id)).size !== skills.length) {
            issues.push(`${technology.name}/${topic.slug}: базові навички мають бути унікальними й укладатися в бюджет першої перевірки`);
        }
        for (const { id, items } of skills) {
            if (!items.some((item) => item.difficulty === 'medium') || !items.some((item) => item.applied) ||
                new Set(items.map((item) => item.context)).size < 2) {
                issues.push(`${technology.name}/${topic.slug}/${id}: потрібні Medium і два різні контексти, один із застосуванням`);
            }
            for (const { templateId } of items) {
                if (!bank.some((question) => question.templateId === templateId) || mapped.has(templateId)) {
                    issues.push(`${technology.name}/${topic.slug}/${id}: некоректне призначення ${templateId}`);
                }
                mapped.add(templateId);
            }
        }
        for (const difficulty of ["medium", "hard"]) {
            const questions = bank.filter((question) => question.slug === topic.slug && question.difficulty === difficulty);
            if (new Set(questions.map((question) => question.microSkill)).size !== questions.length) {
                issues.push(`${technology.name}/${topic.slug}/${difficulty}: MicroSkill мають бути незалежними`);
            }
        }
        const hard = bank.filter((question) => question.slug === topic.slug && question.difficulty === 'hard');
        if (hard.some((question) => question.transfer)) {
            const reviewedContexts = new Set(hard.map((question) => question.context).filter((context) => !context.endsWith('/unreviewed')));
            if (reviewedContexts.size < 3) issues.push(`${technology.name}/${topic.slug}: transfer потребує щонайменше 3 перевірених контекстів Hard`);
        }
    }
}

const consistencyGroups = new Map();
for (const technology of technologies) {
    const key = technology.name.toLowerCase();
    for (const question of makeBank({ key, data: technology.data }).filter((item) => item.consistencyGroupId)) {
        const groupKey = `${key}/${question.slug}/${question.consistencyGroupId}`;
        consistencyGroups.set(groupKey, (consistencyGroups.get(groupKey) || 0) + 1);
    }
}
for (const [group, count] of consistencyGroups) {
    if (count < 3) issues.push(`${group}: для розв’язання суперечності потрібно щонайменше 3 питання в одній темі`);
}

if (issues.length) {
    console.error(issues.join("\n"));
    process.exitCode = 1;
} else {
    const total = technologies.reduce((sum, technology) => sum + technology.data.reduce((n, topic) => n + topic.easy.length + topic.medium.length + topic.hard.length, 0), 0);
    console.log(`Перевірено ${total} питань. Структурних порушень не знайдено.`);
    const authored = technologies.reduce((sum, technology) => sum + technology.data.reduce((count, topic) =>
        count + ['easy', 'medium', 'hard'].reduce((n, difficulty) => n + topic[difficulty].filter((question) => question[4]?.explanation?.trim()).length, 0), 0), 0);
    if (authored < total) console.warn(`Авторські пояснення: ${authored}/${total}; для решти SQL використовує шаблон, який потребує змістового редагування.`);
}
