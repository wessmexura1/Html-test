// Read-only candidate finder for editorial review; flags are not factual verdicts.
import html from "../questionData.mjs";
import css from "../cssQuestionData.mjs";
import git from "../gitQuestionData.mjs";
import react from "../reactQuestionData.mjs";
import javascript from "../jsQuestionData.mjs";

const banks = { HTML: html, CSS: css, Git: git, React: react, JavaScript: javascript };
const normalize = (text) => String(text).toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, " ").trim();
const words = (text) => normalize(text).split(" ").filter((word) => word.length >= 4);
const candidates = [];
const counts = {};
const promptIndex = new Map();

for (const [technology, topics] of Object.entries(banks)) {
    const stats = { topics: topics.length, questions: 0, authoredExplanations: 0, codeHard: 0,
        theoreticalHard: 0, shortCodeHard: 0, correctOptionLengthCue: 0,
        correctOptionStemOverlap: 0, optionTextOverlap: 0, repeatedStems: 0,
        uniqueLongestIsCorrect: 0, twoLongestAreCorrect: 0 };
    counts[technology] = stats;
    for (const topic of topics) {
        for (const difficulty of ["easy", "medium", "hard"]) {
            topic[difficulty].forEach(([prompt, options, correct, code = "", meta], index) => {
                stats.questions++;
                const id = `${technology}/${topic.slug}/${difficulty}/${index + 1}`;
                if (meta?.explanation?.trim()) stats.authoredExplanations++;
                if (difficulty === "hard") {
                    if (code) {
                        stats.codeHard++;
                        if (code.split(/\r?\n/).filter((line) => line.trim()).length < 3) {
                            stats.shortCodeHard++;
                            candidates.push({ id, flag: "short-code", prompt });
                        }
                    } else stats.theoreticalHard++;
                }
                const key = `${technology}/${normalize(prompt)}`;
                if (promptIndex.has(key)) {
                    stats.repeatedStems++;
                    candidates.push({ id, flag: "repeated-stem", matches: promptIndex.get(key), prompt });
                } else promptIndex.set(key, id);
                const right = correct.map((position) => String(options[position]));
                const wrong = options.filter((_, position) => !correct.includes(position)).map(String);
                const ranked = options.map((option, position) => ({ position, length: option.length }))
                    .sort((a, b) => b.length - a.length);
                if (correct.length === 1 && ranked[0].length > ranked[1].length && correct.includes(ranked[0].position)) {
                    stats.uniqueLongestIsCorrect++;
                }
                if (correct.length === 2 && ranked[1].length > ranked[2].length &&
                    correct.includes(ranked[0].position) && correct.includes(ranked[1].position)) {
                    stats.twoLongestAreCorrect++;
                }
                const avg = (items) => items.reduce((sum, item) => sum + item.length, 0) / items.length;
                if (avg(right) > avg(wrong) * 1.6 && avg(right) - avg(wrong) >= 18) {
                    stats.correctOptionLengthCue++;
                    candidates.push({ id, flag: "length-cue", prompt, right, wrong });
                }
                const stemWords = new Set(words(prompt));
                if (right.some((answer) => {
                    const tokens = words(answer);
                    return tokens.length >= 3 && tokens.filter((word) => stemWords.has(word)).length / tokens.length >= 0.75;
                })) {
                    stats.correctOptionStemOverlap++;
                    candidates.push({ id, flag: "stem-overlap", prompt, right });
                }
                for (let a = 0; a < options.length; a++) {
                    for (let b = a + 1; b < options.length; b++) {
                        const first = normalize(options[a]);
                        const second = normalize(options[b]);
                        if (first.length >= 18 && second.length >= 18 &&
                            (first.includes(second) || second.includes(first))) {
                            stats.optionTextOverlap++;
                            candidates.push({ id, flag: "option-overlap", prompt,
                                options: [options[a], options[b]], correct });
                        }
                    }
                }
            });
        }
    }
}

console.log(JSON.stringify({ counts, candidates }, null, 2));
