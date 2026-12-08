import htmlData from "../questionData.mjs";
import cssData from "../cssQuestionData.mjs";
import gitData from "../gitQuestionData.mjs";
import reactData from "../reactQuestionData.mjs";
import jsData from "../jsQuestionData.mjs";
import { makeBank } from "../questionBank.mjs";
import { coreSkillsFor } from "../skillProfiles.mjs";

const technologies = [
    { slug: "html", name: "HTML", data: htmlData },
    { slug: "css", name: "CSS", data: cssData },
    { slug: "git", name: "Git", data: gitData },
    { slug: "react", name: "React", data: reactData },
    { slug: "javascript", name: "JavaScript", data: jsData },
];

const sql = (value) => String(value).replaceAll("'", "''");
const optional = (value) => value ? `'${sql(value)}'` : "NULL";
const json = (value) => `'${JSON.stringify(value).replaceAll("'", "''")}'::jsonb`;

function explanation(item, technologyName) {
    if (item[4]?.explanation) return item[4].explanation;
    const [prompt, options, correct, code = ""] = item;
    const correctAnswers = correct.map((index) => options[index]);
    const rule = correctAnswers.join("; ");
    const details = options.map((option, index) => {
        if (correct.includes(index)) {
            return `Варіант «${option}» правильний: це один із результатів або правил, які безпосередньо виконує умову питання.`;
        }
        return code
            ? `Варіант «${option}» неправильний: він не відповідає фактичному результату наведеного коду. Правильний результат: «${rule}».`
            : `Варіант «${option}» неправильний: він суперечить перевірюваному правилу ${technologyName}. Для цієї умови правильні положення: «${rule}».`;
    });

    return `Питання перевіряє: ${prompt} Правило, яке потрібно запам’ятати: ${rule} ${details.join(" ")}`;
}

console.log("BEGIN;");
console.log("LOCK TABLE questions IN SHARE ROW EXCLUSIVE MODE;");

for (const technology of technologies) {
    console.log(
        `INSERT INTO technologies(slug,name) VALUES ('${technology.slug}','${technology.name}') ON CONFLICT (slug) DO NOTHING;`,
    );

    for (const topic of technology.data) {
        const skills = coreSkillsFor(technology.slug, topic.slug).map(({ id, label }) => ({ id, label }));
        console.log(
            `INSERT INTO topics(technology_id,slug,name,description,core_skills) SELECT id,'${topic.slug}','${sql(topic.name)}','${sql(topic.description)}',${json(skills)} FROM technologies WHERE slug='${technology.slug}' ON CONFLICT (technology_id,slug) DO UPDATE SET name=EXCLUDED.name, description=EXCLUDED.description, core_skills=EXCLUDED.core_skills;`,
        );
    }

    console.log(
        `UPDATE questions SET is_active=FALSE WHERE topic_id IN (SELECT topics.id FROM topics JOIN technologies ON technologies.id=topics.technology_id WHERE technologies.slug='${technology.slug}');`,
    );

    const topics = new Map(technology.data.map((topic) => [topic.slug, topic]));
    for (const question of makeBank({ key: technology.slug, data: technology.data })) {
        const authored = topics.get(question.slug)[question.difficulty].find(([prompt]) => prompt === question.prompt);
        const fields = {
            code: optional(question.code),
            options: json(question.options.map((option) => option.text)),
            correct_options: json(question.correctIds.map((id) => question.options.findIndex((option) => option.id === id))),
            explanation: `'${sql(explanation(authored, technology.name))}'`,
            template_id: `'${sql(question.templateId)}'`,
            micro_skill: `'${sql(question.microSkill)}'`,
            context_key: `'${sql(question.context)}'`,
            is_transfer: question.transfer ? 'TRUE' : 'FALSE',
            consistency_group_id: optional(question.consistencyGroupId),
            consistency_claims: json(question.consistencyClaims),
            core_skill_id: optional(question.coreSkillId),
            skill_context: optional(question.skillContext),
            skill_applied: question.skillApplied ? 'TRUE' : 'FALSE',
            option_ids: json(question.options.map((option) => option.id)),
            correct_option_ids: json(question.correctIds),
            is_active: 'TRUE',
        };
        const columns = Object.keys(fields);
        console.log(`INSERT INTO questions(topic_id,difficulty,prompt,${columns.join(',')})
SELECT id,'${question.difficulty}','${sql(question.prompt)}',${Object.values(fields).join(',')}
FROM topics WHERE slug='${sql(question.slug)}' AND technology_id=(SELECT id FROM technologies WHERE slug='${technology.slug}')
ON CONFLICT (topic_id,difficulty,prompt) DO UPDATE SET ${columns.map((column) => `${column}=EXCLUDED.${column}`).join(', ')};`);
    }
}

console.log("COMMIT;");
