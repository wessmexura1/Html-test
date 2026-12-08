import { ALGORITHM_VERSION, SKILL_REPORT_VERSION, TEST_TIMES, formatScore } from "./soupEngine.mjs";
import { attemptState, claimAttempt, saveAttempt, savedKey } from "./attemptPolicy.mjs";
import { renderHighlightedCode } from "./syntaxHighlight.mjs";
import { canRecordReview, createSubmission, freezePrediction, MAX_SOLUTION_LENGTH, practiceDecision, validPrediction, validatePracticeCatalog, validSubmission } from "./practiceAssessment.mjs";
import { PRACTICE_REVISION, practiceTasks } from "./practiceTasks.mjs";

const technologies = {
    html: {
        key: "html",
        name: "HTML",
        description: "Структура документа, семантика, форми, медіа, доступність і SEO.",
        load: () => import("./questionData.mjs"),
    },
    css: {
        key: "css",
        name: "CSS",
        description: "Селектори, каскад, моделі розкладки, адаптивність та анімації.",
        load: () => import("./cssQuestionData.mjs"),
    },
    javascript: { key: "javascript", name: "JavaScript", description: "Типи, функції, об’єкти, DOM, події, модулі, асинхронність і робота з API.", load: () => import("./jsQuestionData.mjs") },
    react: {
        key: "react",
        name: "React",
        description: "Компоненти, JSX, state, effects, маршрутизація, продуктивність та архітектура.",
        load: () => import("./reactQuestionData.mjs"),
    },
    git: {
        key: "git",
        name: "Git",
        description: "Коміти, гілки, віддалені репозиторії, GitHub workflow та зміна історії.",
        load: () => import("./gitQuestionData.mjs"),
    },
};
const cssTopicPhotos = [

    "/assets/css-topic-01.webp",
    "/assets/css-selectors.webp",
    "/assets/css-topic-03.webp",
    "/assets/css-topic-04.webp",
    "/assets/css-topic-05.webp",
    "/assets/css-topic-06.webp",
];
let selectedTechnology = null;
let session = null;
let followup = null;
let coverageCatalog = null;
let coverageTools;
let DiagnosticSession;
let practiceView = null;
const pilotAssignment = new URLSearchParams(location.search).get("pilot");
let storageWarning = "";
const app = document.querySelector("#app");
const headerBack = document.querySelector("#header-back");
let backTarget = null;
let routeReturn = null;
const storageKey = (kind, tech) => {
    if (kind === "practice" || kind === "pilot" || kind === "practice-draft") return `${PRACTICE_REVISION}-${kind}-${tech}`;
    return savedKey(kind, tech, ["followup", "rechecks"].includes(kind) ? coverageTools.FOLLOWUP_VERSION : ALGORITHM_VERSION);
};
function currentAttempt(tech) {
    try {
        return attemptState(localStorage, tech, ALGORITHM_VERSION);
    } catch {
        storageWarning = "Не вдалося перевірити попередню спробу. Нову діагностику поки заблоковано.";
        return { kind: "blocked", session: null, result: null };
    }
}
function setBack(target) {
    backTarget = target;
    headerBack.hidden = !target;
}
function readSaved(kind, tech, fallback) {
    try {
        const raw = localStorage.getItem(storageKey(kind, tech)) ??
            (kind === "followup" ? localStorage.getItem(savedKey(kind, tech, 1)) : null);
        return JSON.parse(raw) ?? fallback;
    } catch {
        storageWarning = "Не вдалося прочитати збереження. Поточну діагностику можна пройти в цій вкладці.";
        return fallback;
    }
}
function writeSaved(kind, tech, value) {
    try {
        localStorage.setItem(storageKey(kind, tech), JSON.stringify(value));
        return true;
    } catch {
        storageWarning = "Не вдалося зберегти прогрес на пристрої. Не закривай вкладку до завершення.";
        return false;
    }
}
function persist() {
    const { key } = session.technology;
    try {
        if (saveAttempt(localStorage, key, ALGORITHM_VERSION, session.state)) return true;
    } catch {
        showStorageWarning("Не вдалося зберегти прогрес на пристрої. Не закривай вкладку до завершення.");
        return true;
    }
    storageWarning = "Цю спробу змінено в іншій вкладці. Відкрий актуальний стан діагностики.";
    session = null;
    topicScreen(key);
    return false;
}
function showStorageWarning(message) {
    storageWarning = message;
    const target = app.firstElementChild;
    if (!target) return;
    let status = target.querySelector(':scope > [data-storage-warning]');
    if (!status) {
        status = document.createElement("p");
        status.className = "session-notice";
        status.dataset.storageWarning = "";
        status.setAttribute("role", "status");
        target.prepend(status);
    }
    status.textContent = message;
}
function withAttemptLock(key, run) {
    const screen = app.firstElementChild;
    const apply = () => { if (app.firstElementChild === screen) run(); };
    if (!navigator.locks) return apply();
    return navigator.locks.request(`soup-attempt-${key}`, apply).catch(() => {
        showStorageWarning("Не вдалося отримати доступ до спроби. Онови сторінку й спробуй ще раз.");
    });
}
async function loadBank(technology) {
    if (!technology.data) technology.data = (await technology.load()).default;
}
async function loadDiagnostic() {
    ({ DiagnosticSession } = await import("./diagnosticSession.mjs"));
}
async function prepareCoverage() {
    if (!coverageCatalog) {
        [coverageTools] = await Promise.all([import("./coverageRoute.mjs"), ...Object.values(technologies).map(loadBank)]);
        const catalog = coverageTools.createCoverageCatalog(technologies);
        validatePracticeCatalog(catalog);
        coverageCatalog = catalog;
    }
}
function currentCoverage(override = null) {
    const attempts = Object.fromEntries(Object.keys(technologies).map((key) => [key, currentAttempt(key)]));
    return coverageTools.coverageRoute(coverageCatalog, attempts, (id) => readSaved("followup", id, null),
        (id) => override?.id === id ? override.rounds : readSaved("rechecks", id, []));
}
async function loadScreen(load, show, retry, technology = "") {
    layout('<div class="test-wrap"><p class="session-notice" role="status">Завантажуємо дані діагностики…</p></div>');
    const screen = app.firstElementChild;
    try {
        await load();
    } catch {
        if (app.firstElementChild === screen) {
            layout(`<div class="test-wrap"><p class="session-notice" role="alert">Не вдалося завантажити дані діагностики. Перевір з’єднання та спробуй ще раз.</p>
                <button class="btn" data-action="${retry}" data-tech="${technology}">Повторити завантаження</button></div>`);
        }
        return;
    }
    if (app.firstElementChild === screen) show();
}
const esc = (value) =>
    String(value).replace(/[&<>]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[character]);

const htmlAttributes = [
    "aria-labelledby",
    "aria-label",
    "autocomplete",
    "cellpadding",
    "charset",
    "colspan",
    "controls",
    "loading",
    "maxlength",
    "required",
    "rowspan",
    "srclang",
    "tabindex",
    "target",
    "action",
    "class",
    "content",
    "for",
    "href",
    "id",
    "lang",
    "media",
    "method",
    "name",
    "pattern",
    "property",
    "rel",
    "scope",
    "src",
    "type",
    "value",
    "width",
    "alt",
];

const htmlTags = [
    "blockquote",
    "textarea",
    "section",
    "article",
    "header",
    "footer",
    "source",
    "strong",
    "video",
    "audio",
    "aside",
    "button",
    "caption",
    "iframe",
    "label",
    "main",
    "meta",
    "nav",
    "style",
    "title",
    "track",
    "body",
    "code",
    "form",
    "head",
    "html",
    "link",
    "table",
    "tbody",
    "thead",
    "tfoot",
    "script",
    "input",
    "select",
    "option",
    "span",
    "div",
    "img",
    "ol",
    "ul",
    "li",
    "th",
    "td",
    "tr",
    "pre",
    "em",
    "p",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
];

function displayHtmlText(value) {
    let text = esc(value);
    const protectedFragments = [];
    const protect = (token) => `\u0000${protectedFragments.push(token) - 1}\u0000`;
    text = text.replace(/&lt;[^&]*?&gt;/g, protect);
    text = text.replace(
        new RegExp(`\\b(${htmlAttributes.join("|")})=([\"'])?([^\\s\"']+)(?:\\2)?`, "g"),
        (_, attribute, __, attributeValue) => protect(`'${attribute}'='${attributeValue}'`),
    );
    text = text.replace(new RegExp(`(^|[^'\\w-])(${htmlAttributes.join("|")})(?!['\\w-])`, "g"), "$1'$2'");
    text = text.replace(new RegExp(`\\b(${htmlTags.join("|")})\\b`, "g"), "&lt;$1&gt;");
    return text.replace(/\u0000(\d+)\u0000/g, (_, index) => protectedFragments[Number(index)]);
}

function displayText(value, technology = selectedTechnology?.key) {
    return technology === "html" ? displayHtmlText(value) : esc(value);
}

function layout(content, shellClass = "") {
    app.innerHTML = `<div class="shell ${shellClass}">${storageWarning ? `<p class="session-notice" role="status" data-storage-warning>${esc(storageWarning)}</p>` : ""}${content}</div>`;
    app.focus({ preventScroll: true });
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
}
function home() {
    setBack(null);
    selectedTechnology = null;
    const sample = ["Яким буде колір тексту кнопки?", `.notice { color: navy; }\n.notice button { color: inherit; }`];
    layout(`<section class="hero">
        <div class="eyebrow">Тестік по алгоритму соуп</div>
        <h1>Тестік<span>Діагностика знань із frontend.</span></h1>
        <p class="hero-description">HTML, CSS, JavaScript, React і Git.<br>Обери технологію та перевір знання за темами.</p>
        <div class="actions"><button class="btn" data-action="technologies">Обрати технологію</button><a class="text-action" href="#how-it-works">Як це працює</a></div>
    </section>
    <figure class="diagnostic-preview" aria-labelledby="preview-caption">
        <figcaption id="preview-caption">Приклад діагностичного питання</figcaption>
        <div class="preview-workspace">
            <div class="code-panel preview-code"><div class="code-toolbar">CSS</div><pre class="code" tabindex="0" role="region" aria-label="Приклад коду"><code>${renderHighlightedCode(sample[1])}</code></pre></div>
            <div class="preview-question"><h2>${esc(sample[0])}</h2><p>Кнопка розміщена всередині .notice. Інших правил для її кольору немає.</p></div>
        </div>
    </figure>
    <section class="home-catalog" aria-labelledby="catalog-title"><div class="section-head"><div><div class="eyebrow">Предмет перевірки</div><h2 id="catalog-title">З чого почнемо?</h2></div><p class="muted">Результат кожної технології зберігається окремо.</p></div>
        <div class="module-index">${Object.values(technologies).map((t, i) => `<button class="index-link" data-action="select-technology" data-tech="${t.key}"><span class="index-number">0${i + 1}</span><span>${t.name}</span><small>${TEST_TIMES[t.key]} хв</small></button>`).join("")}</div>
    </section>
    <section class="process-section" id="how-it-works" aria-labelledby="process-title"><div><div class="eyebrow">Принцип СОУП</div><h2 id="process-title">Кожна відповідь<br>визначає наступний крок.</h2><p>Це діагностика поточного рівня знань. Підсумок показує результати за темами та повноту перевірки.</p></div>
        <ol class="process-list"><li><h3>Обери модуль</h3><p>Переглянь теми та орієнтовний час перед початком.</p></li><li><h3>Пройди діагностику</h3><p>Складність наступних питань залежить від попередніх відповідей.</p></li><li><h3>Переглянь результат</h3><p>Побачиш оцінки тем і позначки, де даних для висновку недостатньо.</p></li></ol>
    </section>
    <aside class="attempt-note"><span class="eyebrow">Перед початком</span><p>Одна спроба для кожної технології в цьому браузері. Незавершену діагностику можна продовжити.</p></aside>
    <footer class="site-footer"><div><strong>SOUP / Тестік</strong><p>Тестік тестік тестік тестік))))</p></div><div><button class="text-action" data-action="later">Навчальний маршрут</button><p>Прогрес і результати зберігаються у браузері на цьому пристрої.</p></div></footer>`, "home-shell");
}
function technologiesScreen() {
    setBack("home");
    selectedTechnology = null;
    layout(`<div class="eyebrow">Діагностичні модулі</div>
        <div class="section-head"><h1 class="screen-title">Обери технологію</h1><p class="muted">Спочатку — теми й умови. Потім — діагностика.</p></div>
        <div class="tech-grid">${Object.values(technologies)
            .map(
                (t, i) => {
                    const state = currentAttempt(t.key).kind;
                    return `
            <button class="tech-card" data-action="select-technology" data-tech="${t.key}">
                <span class="index-number">0${i + 1}</span><span class="tech-name">${t.name}</span><span class="tech-description">${t.description}</span>
                <span class="test-duration">${TEST_TIMES[t.key]} хв<span class="duration-label">Орієнтовний час</span></span>
                <span class="tech-state">${state === "completed" ? "Завершено · перегляд результату" : state === "active" ? "Спробу розпочато · можна продовжити" : state === "blocked" ? "Спроба недоступна" : "Одна спроба"}</span>
            </button>`;
                },
            )
            .join("")}</div><p class="attempt-hint">Прогрес зберігається в цьому браузері. Обери розпочатий модуль, щоб продовжити.</p>`, "catalog-shell");
}
function topicScreen(key) {
    const t = technologies[key];
    if (!t) return;
    setBack("technologies");
    selectedTechnology = t;
    if (!t.data) return loadScreen(() => loadBank(t), () => topicScreen(key), "select-technology", key);
    const attempt = currentAttempt(key);
    const controls = attempt.kind === "blocked"
        ? `<p class="session-notice" role="status">Спробу вже зареєстровано, але її дані недоступні. Повторне проходження заблоковано.</p>`
        : `<div class="actions"><button class="btn" data-action="${attempt.kind === "completed" ? "last-result" : attempt.kind === "active" ? "resume" : "begin-test"}">${attempt.kind === "completed" ? "Переглянути результат" : attempt.kind === "active" ? "Продовжити діагностику" : "Почати діагностику"}</button></div>`;
    layout(`<div class="eyebrow">Модуль / ${t.name}</div>
        <div class="section-head"><h1 class="screen-title">Тестык ${t.name}</h1><span class="module-label">${t.data.length} тем</span></div>
        <p class="test-duration">Орієнтовний час проходження: ${TEST_TIMES[key]} хвилин.</p>
        <div class="module-summary"><div><strong>${t.data.reduce((count, topic) => count + topic.easy.length + topic.medium.length + topic.hard.length, 0)}</strong><span>питань трьох рівнів у базі</span></div>
        ${controls}</div>
        <p class="attempt-hint">${attempt.kind === "completed" ? "Діагностику завершено. Окремі навички можна перевірити повторно в карті знань." : attempt.kind === "active" ? "Незавершену спробу можна продовжити, але не почати заново." : attempt.kind === "blocked" ? "Дані спроби недоступні в цьому браузері." : "Для кожної технології доступна одна основна спроба в цьому браузері."}</p>
        <div class="section-head topic-title"><h2>Теми перевірки</h2></div>
        <div class="topic-grid">${t.data.map((topic, i) => t.key === "css" && cssTopicPhotos[i]
            ? `<div class="topic topic-image"><div class="topic-photo" style="--topic-photo: url('${cssTopicPhotos[i]}')"><img src="${cssTopicPhotos[i]}" alt="" width="480" height="280" loading="lazy"></div><h3>${esc(topic.name)}</h3></div>`
            : `<div class="topic"><small>${String(i + 1).padStart(2, "0")}</small><h3>${topic.name}</h3><p>${topic.description}</p></div>`).join("")}</div>`, "module-shell");
}
function startTest(resume = false) {
    if (!selectedTechnology?.data) return;
    if (!DiagnosticSession) return loadScreen(loadDiagnostic, () => startTest(resume), resume ? "resume" : "begin-test");
    const key = selectedTechnology.key;
    return withAttemptLock(key, () => openAttempt(key, resume));
}
function openAttempt(key, resume) {
    storageWarning = "";
    const attempt = currentAttempt(key);
    if (attempt.kind === "completed") return showStoredResult();
    if (attempt.kind === "blocked") return topicScreen(key);
    if (attempt.kind === "active") {
        try {
            session = new DiagnosticSession(selectedTechnology, { saved: attempt.session });
        } catch {
            storageWarning = "Не вдалося відновити дані цієї спроби.";
            return topicScreen(key);
        }
        if (session.state.version !== attempt.session.version && !persist()) return;
    } else {
        if (resume) return topicScreen(key);
        if (typeof globalThis.crypto?.randomUUID !== "function") {
            storageWarning = "Для початку діагностики відкрий сайт через HTTPS у браузері з підтримкою Web Crypto.";
            return topicScreen(key);
        }
        const candidate = new DiagnosticSession(selectedTechnology);
        try {
            if (!claimAttempt(localStorage, key, ALGORITHM_VERSION, candidate.state)) return topicScreen(key);
        } catch {
            storageWarning = "Не вдалося зберегти єдину спробу. Дозвольте збереження даних сайту та спробуйте ще раз.";
            return topicScreen(key);
        }
        session = candidate;
    }
    renderQuestion();
}
function renderOptions(question, selected, technology) {
    const multiple = question.correctIds.length > 1;
    return question.options.map((option) => `<label class="option">
        <input type="${multiple ? "checkbox" : "radio"}" name="answer" value="${esc(option.id)}" ${selected.includes(option.id) ? "checked" : ""}>
        <span>${displayText(option.text, technology)}</span></label>`).join("");
}
function questionForm(question, { selected = [], technology, tag, number, backLabel, followup = false, recorded = false }) {
    const prompt = displayText(question.prompt, technology);
    const max = question.correctIds.length;
    const heading = followup ? `<h1 class="followup-heading">${prompt}</h1>` : `<h2>${prompt}</h2>`;
    return `<form class="question-layout ${question.code ? "question-layout-code" : ""}" data-answer-form="${followup ? "followup" : "main"}">
        <div class="question-heading"><div class="q-tag"><b>${esc(tag)}</b>${number ? `<span>Питання ${number}</span>` : ""}</div>${heading}</div>
        ${question.code ? `<div class="code-panel"><div class="code-toolbar">${technologies[technology].name}</div><pre class="code" tabindex="0" role="region" aria-label="Фрагмент коду"><code>${renderHighlightedCode(question.code)}</code></pre></div>` : ""}
        <div class="question-card">
            <fieldset class="options" ${recorded ? "disabled" : ""} ${max > 1 ? 'aria-describedby="answer-selection"' : ""}>
                <legend class="sr-only">${prompt}</legend>
                ${max > 1 ? `<p class="answer-selection" id="answer-selection" data-selection-status role="status">Обрано ${selected.length} із ${max}</p>` : ""}
                ${renderOptions(question, selected, technology)}
            </fieldset>
            <div class="test-actions">
                <button type="button" class="btn secondary" data-action="${followup ? "followup-result" : "back"}">${backLabel}</button>
                ${recorded ? "" : `<button type="button" class="text-action" data-action="${followup ? "skip-followup" : "skip"}">Пропустити</button>`}
                <button type="submit" class="btn" data-action="${followup ? "answer-followup" : "answer"}" ${selected.length || recorded ? "" : "disabled"}>${recorded ? "Далі" : "Відповісти"}</button>
            </div>
        </div></form>`;
}
function renderQuestion() {
    const question = session?.current;
    if (!question) return result();
    const state = session.state;
    setBack("question-back");
    const saved = state.answers.find((a) => a.id === question.id);
    const selected = saved?.selected ?? state.drafts[question.id] ?? [];
    const visitedTopics = new Set([...state.answers.map((a) => a.slug), question.slug]).size;
    layout(`<div class="test-wrap ${question.code ? "has-code" : ""}">
        <h1 class="sr-only">Діагностика ${selectedTechnology.name}</h1>
        <div class="progress-row"><span>${esc(question.topic)}</span><span>Питання ${state.questionIndex + 1} · розпочато тем: ${visitedTopics} / ${selectedTechnology.data.length}</span></div>
        ${saved ? `<p class="session-notice">${saved.skipped ? "Завдання пропущено." : "Відповідь зафіксовано."}</p>` : ""}
        ${questionForm(question, { selected, technology: selectedTechnology.key, tag: String(question.difficulty).toUpperCase(), recorded: Boolean(saved),
            number: state.questionIndex + 1, backLabel: state.questionIndex === 0 ? "До модуля" : "Назад" })}</div>`);
}
function answer(skipped = false) {
    const question = session?.current;
    if (!question) return;
    const selected = [...app.querySelectorAll('input[name="answer"]:checked')].map((i) => i.value);
    return withAttemptLock(session.technology.key, () => {
        const saved = session.state.answers.find((item) => item.id === question.id);
        if (!session.submit(saved?.selected ?? selected, saved?.skipped ?? skipped)) return;
        if (persist()) renderQuestion();
    });
}
function back() {
    if (!session) return;
    return withAttemptLock(session.technology.key, () => {
        if (session.state.questionIndex === 0) return topicScreen(session.technology.key);
        session.state.questionIndex--;
        if (persist()) renderQuestion();
    });
}
function result() {
    if (!session) return home();
    const report = session.result();
    writeSaved("result", selectedTechnology.key, report);
    showResult(report);
}
function showStoredResult() {
    if (!selectedTechnology) return technologiesScreen();
    const attempt = currentAttempt(selectedTechnology.key);
    if (attempt.kind !== "completed") return topicScreen(selectedTechnology.key);
    if (!attempt.result && !DiagnosticSession) return loadScreen(loadDiagnostic, showStoredResult, "last-result");
    const report = completedReport(selectedTechnology, attempt);
    if (!report) return topicScreen(selectedTechnology.key);
    showResult(report);
}

function completedReport(technology, attempt) {
    if (attempt.result?.technology === technology.key && Array.isArray(attempt.result.topics)) return attempt.result;
    if (attempt.session?.completedAt) return new DiagnosticSession(technology, { saved: attempt.session }).result();
    return null;
}
function showResult(report) {
    setBack("module");
    if (Array.isArray(report.topics) && report.topics.some((topic) => Array.isArray(topic.skills))) {
        if (!coverageCatalog) return loadScreen(prepareCoverage, () => showSkillResult(report), "last-result");
        return showSkillResult(report);
    }
    const complete = report.status === "Complete";
    const provisionalScore = report.provisionalScore ?? report.technologyScore;
    layout(`<div class="test-wrap result-wrap"><div class="eyebrow">Результат / ${technologies[report.technology].name}</div><h1 class="screen-title">Підсумок діагностики</h1>
        <div class="result-card">
            <p class="result-status">${complete ? "Діагностику завершено" : "Неповна діагностика"}</p>
            <div class="result-score">${formatScore(report.technologyScore)}</div>
            <p>${complete ? "Загальний результат технології." : `Оцінку всієї технології не визначено. Попередній середній бал оцінених тем: ${formatScore(provisionalScore)}.`}</p>
            ${report.version < ALGORITHM_VERSION ? '<p>Цей результат збережено за попередньою версією алгоритму.</p>' : ""}
            <p class="coverage">Повнота діагностики: ${formatScore(report.technologyCoverage)} · ${report.evaluatedTopics} із ${report.totalTopics} тем оцінено.</p>
            <p>Перевірка узгодженості пов’язаних відповідей відбулася у ${report.topics.filter((row) => row.consistencyChecked).length} із ${report.totalTopics} тем; в інших темах відсутність суперечності не є її підтвердженням.</p>
            <p>Пропуски не знижують відсоток правильності, але не підтверджують знання.</p>
            <div class="result-list">${report.topics
                .map(
                    (row) => `<div class="result-topic"><div>
                <strong>${row.name}</strong>
                <small>Easy ${formatScore(row.easyRate)} · Medium ${formatScore(row.mediumRate)} · Hard ${formatScore(row.hardRate)}</small>
                <small>Повні підтвердження: Medium ${row.mediumConfirmed} · Hard ${row.hardConfirmed}</small>
                <small>${row.answeredCount} відповідей · ${row.skippedCount} пропусків</small>
                <small>${row.dataStatus === "Evaluated" ? "Оцінено" : row.dataStatus === "NotEvaluated" ? "Тема не оцінена" : "Недостатньо даних"}</small>
                ${row.bankEvidenceCeiling < 100 ? `<small>Банк цієї теми дозволяє підтвердити щонайбільше ${formatScore(row.bankEvidenceCeiling)}. Це обмеження завдань, а не помилка у відповідях.</small>` : ""}
                ${row.consistencyStatus === "Unresolved" ? '<small>Є нерозв’язана суперечність у пов’язаних відповідях.</small>' : ""}
                ${row.consistencyStatus === "NotChecked" ? '<small>Узгодженість відповідей у цій темі не перевірено.</small>' : ""}
            </div><div class="result-value">${formatScore(row.topicScore)}<span class="route">${row.levelLabel}</span><span class="route">${row.learningRoute}</span></div></div>`,
                )
                .join("")}</div>
        </div>${resultActions()}</div>`);
}

function resultActions() {
    return `<div class="actions">
        <button class="btn" data-action="technologies">Обрати технологію</button>
        <button class="btn secondary" data-action="module">До модуля</button>
        <button class="text-action" data-action="route-from-result">До навчального маршруту</button></div>`;
}

const skillLabels = {
    confirmed: "Підтверджено", provisional: "Попередньо підтверджено", review: "Потрібна переперевірка",
    gap: "Потрібно опрацювати", unseen: "Не перевірено",
};
const coverageRecommendations = {
    study: "Опрацювати навички з підтвердженими прогалинами",
    check: "Доперевірити обов’язкові навички",
    practice: "Обов’язкові навички підтверджено. Перед пропуском теми перевір їх на практиці.",
};

function practiceSummary(topic, assessment) {
    const { task, review, failed, decision } = assessment;
    if (!task) return "";
    const passed = review && Object.values(review.ratings).every(({ state }) => state === "pass");
    const summary = decision === "skip" ? "Можна пропустити тему. Підтверджено знання й самостійне виконання."
        : failed.length ? "Практика виявила навички для опрацювання."
            : passed ? "Практику підтверджено. Карта знань ще потребує уточнення."
                : review ? "Деякі критерії потребують додаткових даних."
                    : assessment.submission ? "Рішення очікує на перевірку." : "Завдання з відкритою відповіддю";
    return `<details class="skill-detail practice-detail" data-practice-topic="${topic.id}">
        <summary><span>Самостійна практика</span><b>${summary}</b></summary>
        ${failed.length ? `<ul>${failed.map(({ id, note }) =>
            `<li><strong>${esc(topic.skills.find((skill) => skill.id === id)?.label ?? id)}</strong> · ${esc(note)}</li>`).join("")}</ul>` : ""}
        <button class="btn secondary followup-trigger" data-action="open-practice" data-topic="${topic.id}">${assessment.submission ? "Відкрити рішення" : "Виконати завдання"}</button>
        ${pilotAssignment === topic.id ? '<button class="btn secondary followup-trigger" data-action="open-pilot">Незалежне завдання пілоту</button>' : ""}
    </details>`;
}

const recheckLabels = {
    "after-study": "Перевірка після навчання",
    retention: "Перевірка збереження знань",
    conflict: "Перевірка розбіжності",
};
const practiceLabels = { pass: "підтверджено", fail: "є помилка", unscorable: "потрібні додаткові дані" };

function followupAction(skill, report, disagreement = false) {
    const mode = skill.recheck.active?.mode ?? (disagreement ? "conflict" : skill.status === "confirmed" ? "retention" : "after-study");
    if (skill.recheck.active || (skill.recheck.first && (!skill.next || disagreement) && !skill.pending)) {
        const label = skill.recheck.active ? "Продовжити перевірку" :
            { conflict: "Перевірити розбіжність", retention: "Перевірити повторно", "after-study": "Перевірити після навчання" }[mode];
        return `<button class="btn secondary followup-trigger" data-action="check-skill" data-mode="${mode}" data-tech="${report.technology}" data-skill="${esc(skill.id)}">${label}</button>`;
    }
    if (skill.next) {
        return `<button class="btn secondary followup-trigger" data-action="check-skill" data-tech="${report.technology}" data-skill="${esc(skill.id)}">${skill.pending ? "Продовжити доперевірку" : "Доперевірити"}</button>`;
    }
    if (disagreement) return '<p class="followup-limit">Для розбіжності поки бракує нових завдань із цієї навички.</p>';
    if (skill.status === "gap") return '<p class="followup-limit">Для повторної перевірки цієї навички поки бракує нових завдань.</p>';
    if (skill.status === "confirmed") return "";
    return `<p class="followup-limit">${skill.issued >= coverageTools.MAX_FOLLOWUPS ? "Ліміт доперевірки цієї навички вичерпано." : "У цій карті немає доступних завдань з новим контекстом для цієї навички."}</p>`;
}

function dependencyNote(dependency, report) {
    return `<li data-related-outcome="${dependency.id}"><strong>${technologies[dependency.technology].name} · ${esc(dependency.label)}</strong>
        <span>${skillLabels[dependency.status]}</span>${followupAction(dependency, report)}
        ${!dependency.next && dependency.status === "unseen" && dependency.technology !== report.technology
            ? `<button class="btn secondary followup-trigger" data-action="select-technology" data-tech="${dependency.technology}">До модуля ${technologies[dependency.technology].name}</button>`
            : ""}</li>`;
}

function evidenceSummary(skill, practical) {
    const { assessedContexts, supportingContexts, appliedContexts, lastCheckedAt, misconceptions } = skill.assessment;
    const date = Number.isFinite(lastCheckedAt) && lastCheckedAt > 0 ? new Intl.DateTimeFormat("uk-UA").format(lastCheckedAt) : null;
    return `<p>Перевірено контекстів: ${assessedContexts}. Повні підтвердження: ${supportingContexts}, із них застосування: ${appliedContexts}.${date ? ` Остання відповідь ${date}.` : ""}</p>
        ${practical ? `<p>Самостійна практика — ${practiceLabels[practical.state]}.${practical.note ? " " + esc(practical.note) : ""}</p>` : ""}
        ${misconceptions.length ? `<ul>${misconceptions.map(({ id, contexts }) =>
            `<li>${contexts > 1 ? "Повторювана помилка" : "Можлива причина помилки"} — ${esc(coverageTools.misconceptionLabels[id])}.</li>`).join("")}</ul>` : ""}`;
}

function showSkillResult(report) {
    followup = null;
    const coverage = currentCoverage();
    const observation = (item) => {
        if (item.skipped) return "Пропущено";
        if (item.score === 1) return "Повна відповідь";
        if (item.evidenceType === "mixed" || (item.score > 0 && item.score < 0.5)) return "Часткова відповідь із помилкою";
        return item.score === 0.5 ? "Часткова відповідь" : "Помилка";
    };
    const evidenceList = (items) => items.length ? `<ul>${items.map((item) =>
        `<li>${esc(item.prompt)} <strong>${observation(item)}</strong>${item.origin === "followup" ? " · Доперевірка" : ""}</li>`).join("")}</ul>` : "";
    const topics = report.topics.map((topic) => ({ topic, row: coverage.topics.get(report.technology + "/" + topic.slug) })).filter(({ row }) => row);
    const total = topics.reduce((sum, { row }) => sum + row.requiredCount, 0);
    const confirmed = topics.reduce((sum, { row }) => sum + row.confirmedCount, 0);
    const core = topics.flatMap(({ row }) => row.skills.filter((skill) => skill.core));
    const coreSummary = report.version < ALGORITHM_VERSION
        ? [report.confirmedSkills, report.totalSkills]
        : [core.filter((skill) => skill.primaryStatus === "confirmed").length, core.length];
    layout(`<div class="test-wrap result-wrap"><div class="eyebrow">Результат / ${technologies[report.technology].name}</div>
        <h1 class="screen-title">Карта знань</h1>
        <div class="result-card skill-report">
            <p class="result-status">Базові навички в основній діагностиці</p>
            <div class="result-score">${esc(coreSummary[0])} / ${esc(coreSummary[1])}</div>
            <p class="coverage">Обов’язкові навички для маршруту: ${confirmed} із ${total} підтверджено.</p>
            <p>Доперевірка уточнює окремі навички та зберігається в цій карті. Пропущені завдання не дають підтвердження.</p>
            ${report.version < ALGORITHM_VERSION ? `<p>Основний звіт збережено за правилами СОУП v${esc(report.version)}. Для поточного маршруту враховано свідчення, які вдалося звірити з банком.</p>` : ""}
            <div class="result-list">${topics.map(({ topic, row }) => {
                const unclassified = (topic.supplementalEvidence ?? []).filter((item) => !coverage.classified.has(item.templateId));
                const practice = practiceDecision(row, readSaved("practice", row.id, null), report.attemptId);
                return `<section class="result-topic skill-topic" data-coverage-topic="${row.id}">
                <div><h2>${esc(topic.name)}</h2><small>${row.confirmedCount} із ${row.requiredCount} обов’язкових навичок підтверджено</small>
                    <small>Основна спроба: ${esc(topic.answeredCount)} відповідей · ${esc(topic.skippedCount)} пропусків</small></div>
                <div class="skill-topic-body"><p class="skill-recommendation">${practice.decision === "skip" ?
                    "Тему можна пропустити" : practice.failed.length ? "Опрацювати навички з помилками у практиці" :
                        practice.decision === "defer" && row.status === "study" ? "Звірити результати діагностики та практики" :
                            row.status === "practice" && !practice.task ? "Обов’язкові навички підтверджено. Практичне завдання для цієї теми поки недоступне." :
                                coverageRecommendations[row.status]}</p>
                ${row.skills.map((skill) => {
                    const needed = row.blockedBy[skill.id];
                    const disagreement = practice.disagreements.includes(skill.id);
                    const historic = report.version < ALGORITHM_VERSION && !skill.baseline.length
                        ? topic.skills?.find((item) => row.id + "/" + item.id === skill.id) : null;
                    return `<details class="skill-detail" data-outcome="${skill.id}">
                        <summary><span>${esc(skill.label)}${skill.required ? "" : " · додаткова"}</span><b>${skillLabels[skill.status]}</b></summary>
                        ${evidenceSummary(skill, practice.practical[skill.id])}
                        ${disagreement ? '<p>Діагностика й самостійна практика дали різні сигнали для цієї навички.</p>' : ""}
                        ${evidenceList(skill.evidence) || '<p>Відповідей про цю навичку немає.</p>'}
                        ${historic?.evidence?.length ? `<details><summary>Свідчення з попереднього звіту · ${skillLabels[historic.status] ?? ""}</summary>${evidenceList(historic.evidence)}</details>` : ""}
                        ${skill.recheck.rounds.length ? `<details class="recheck-history"><summary>Історія перевірок</summary>
                            ${evidenceList(skill.baseline)}
                            <ul>${skill.recheck.rounds.map((round) => `<li>${recheckLabels[round.mode]} · ${skillLabels[round.assessment.status]}
                                ${evidenceList(round.evidence)}</li>`).join("")}</ul></details>` : ""}
                        ${needed.length ? `<p>Перевір ці передумови, щоб уточнити причину труднощів.</p><ul class="skill-dependencies">${needed.map((dependency) => dependencyNote(dependency, report)).join("")}</ul>` : ""}
                        ${followupAction(skill, report, disagreement)}
                    </details>`;
                }).join("")}
                ${row.checks.map((check) => `<details class="skill-detail" data-mixed-check="${check.question.templateId}">
                    <summary><span>${esc(check.label)}</span><b>${check.skipped ? "Завдання пропущено" : "Помилка в комбінованому завданні"}</b></summary>
                    <p>Це завдання поєднує кілька навичок. Нижче їхні окремі результати.</p>
                    <ul class="skill-dependencies">${(check.targets.length ? check.targets : check.outcomes).map((skill) => dependencyNote(skill, report)).join("")}</ul>
                    ${check.outcomes.every((skill) => skill.status === "confirmed") ? `<p>${esc(check.application)}</p>
                        ${check.integration ? `<div data-related-outcome="${check.integration.id}"><strong>${skillLabels[check.integration.status]}</strong>
                        ${evidenceList(check.integration.evidence)}${followupAction(check.integration, report)}</div>` : ""}` : ""}
                </details>`).join("")}
                ${unclassified.length ? `<details class="skill-detail"><summary>Інші спостереження з теми</summary>${evidenceList(unclassified)}</details>` : ""}
                ${practiceSummary(row, practice)}</div>
            </section>`;
            }).join("")}</div>
        </div>${resultActions()}</div>`);
}

function withFollowupLock(skill, run) {
    return navigator.locks?.request("soup-followup-" + skill, run) ?? run();
}

function startFollowup(technology, skillId, mode) {
    return withFollowupLock(skillId, () => {
        if (selectedTechnology?.key !== technology || currentAttempt(technology).kind !== "completed") return;
        const skill = currentCoverage().outcomes.get(skillId);
        if (mode) {
            if (!Object.hasOwn(recheckLabels, mode) || !skill) return;
            const active = skill.recheck.active;
            const question = active?.next ?? skill.recheck.first;
            if (!question || skill.pending) return showStoredResult();
            const stored = readSaved("rechecks", skillId, []);
            const rounds = Array.isArray(stored) ? [...stored] : [];
            const round = active ? { ...rounds.at(-1) } : { startedAt: Date.now(), mode, items: [] };
            const record = active?.pending ? round.items.find((item) => item.question.templateId === question.templateId)
                : coverageTools.issueFollowup(question);
            if (!record) return showStoredResult();
            if (!active?.pending) {
                round.items = [...round.items, record];
                if (active) rounds[rounds.length - 1] = round;
                else rounds.push(round);
                if (!writeSaved("rechecks", skillId, rounds)) return showStoredResult();
            }
            followup = { technology, skillId, label: skill.label, question: record.question, round: round.startedAt, mode: round.mode };
            return renderFollowup();
        }
        if (!skill?.next) return showStoredResult();
        const record = skill.pending ? readSaved("followup", skill.next.templateId, null) : coverageTools.issueFollowup(skill.next);
        if (!record || (!skill.pending && !writeSaved("followup", skill.next.templateId, record))) return showStoredResult();
        followup = { technology, skillId, label: skill.label, question: record.question };
        renderFollowup();
    });
}

function renderFollowup() {
    const { question, label, mode } = followup;
    const name = technologies[question.technology].name;
    setBack("followup-result");
    layout(`<div class="test-wrap ${question.code ? "has-code" : ""}">
        <div class="progress-row"><span>${name} · ${esc(question.topic)}</span><span>${mode ? recheckLabels[mode] : "Доперевірка навички"}</span></div>
        ${questionForm(question, { technology: question.technology, tag: label, backLabel: "До карти", followup: true })}</div>`);
}

function finishFollowupView(skillId) {
    followup = null;
    showStoredResult();
    const targets = [...app.querySelectorAll("[data-outcome], [data-mixed-check]")];
    const detail = targets.find((node) => node.dataset.outcome === skillId) ??
        targets.find((node) => [...node.querySelectorAll("[data-related-outcome]")].some((item) => item.dataset.relatedOutcome === skillId));
    if (detail) {
        detail.open = true;
        detail.querySelector("summary").focus();
    }
}

function submitFollowup(skipped) {
    const active = followup;
    if (!active) return;
    const selected = [...app.querySelectorAll('input[name="answer"]:checked')].map((input) => input.value);
    return withFollowupLock(active.skillId, () => {
        if (followup !== active) return;
        const id = active.question.templateId;
        if (active.mode) {
            const rounds = readSaved("rechecks", active.skillId, []);
            const round = Array.isArray(rounds) && rounds.at(-1);
            if (round?.startedAt !== active.round || round.completedAt || round.items.at(-1)?.question.templateId !== id) {
                return finishFollowupView(active.skillId);
            }
            const record = round.items.at(-1);
            const next = coverageTools.finishFollowup(record, selected, skipped);
            if (!next) {
                if (record.response) finishFollowupView(active.skillId);
                return;
            }
            round.items[round.items.length - 1] = next;
            if (!currentCoverage({ id: active.skillId, rounds }).outcomes.get(active.skillId)?.recheck.active) {
                round.completedAt = next.response.answeredAt;
            }
            if (!writeSaved("rechecks", active.skillId, rounds)) {
                return showStorageWarning("Не вдалося зберегти відповідь. Спробуй ще раз.");
            }
            return finishFollowupView(active.skillId);
        }
        const record = readSaved("followup", id, null);
        const next = coverageTools.finishFollowup(record, selected, skipped);
        if (!next && !record?.response) return;
        if (next && !writeSaved("followup", id, next)) return showStorageWarning("Не вдалося зберегти відповідь. Спробуй ще раз.");
        finishFollowupView(active.skillId);
    });
}

function returnFromPractice() {
    const id = practiceView?.topicId;
    practiceView = null;
    showStoredResult();
    const detail = [...app.querySelectorAll("[data-practice-topic]")].find((node) => node.dataset.practiceTopic === id);
    if (detail) {
        detail.open = true;
        detail.querySelector("summary").focus();
    }
}

function openPractice(topicId, form = "practice", notice = "") {
    const technology = selectedTechnology;
    if (!technology || !Object.hasOwn(practiceTasks, topicId) || !topicId.startsWith(technology.key + "/") ||
        (form === "benchmark" && topicId !== pilotAssignment)) return;
    const attempt = currentAttempt(technology.key);
    const report = attempt.kind === "completed" && completedReport(technology, attempt);
    const topic = report?.version >= SKILL_REPORT_VERSION && currentCoverage().topics.get(topicId);
    if (!topic || !report.attemptId) return;
    setBack("practice-result");
    practiceView = { topicId, form, attemptId: report.attemptId };
    const task = practiceTasks[topicId];
    const benchmark = form === "benchmark";
    const pilot = readSaved("pilot", "assignment", null);
    const prediction = validPrediction(pilot?.prediction) ? pilot.prediction : null;
    if (benchmark && (!prediction || prediction.topicId !== topicId || pilot.attemptId !== report.attemptId)) {
        layout(`<div class="test-wrap result-wrap"><h1 class="screen-title">Пілот СОУП</h1><div class="result-card">
            ${prediction ? '<p>У цьому браузері вже зафіксовано інше проходження пілоту.</p>' :
                '<p>Після згоди СОУП зафіксує поточний маршрут і відкриє окреме завдання. Експорт міститиме випадковий код, тему та результат маршруту. Рішення зберігається окремим файлом для оцінювача. Запис зберігається в цьому браузері.</p><p>Не додавай персональні дані до рішення.</p><button class="btn" data-action="freeze-pilot">Погоджуюсь і починаю</button>'}
            </div></div>`);
        return;
    }
    const record = benchmark ? pilot : readSaved("practice", topicId, null);
    const assessment = benchmark ? null : practiceDecision(topic, record, report.attemptId);
    const submission = benchmark
        ? (validSubmission(record?.submission) && record.submission.form === "benchmark" && record.submission.topicId === topicId &&
            record.submission.id === prediction.id ? record.submission : null)
        : assessment.submission;
    const template = task[form];
    const draft = submission ? null : readSaved("practice-draft", `${topicId}-${form}`, null);
    const source = draft?.attemptId === report.attemptId && typeof draft.source === "string" ? draft.source : template.starter;
    const awaitingCriteria = !benchmark && (!assessment.review ||
        Object.values(assessment.review.ratings).some(({ state }) => state === "unscorable"));
    layout(`<div class="test-wrap result-wrap"><div class="eyebrow">${technology.name} · ${esc(topic.name)}</div>
        <h1 class="screen-title">${benchmark ? "Незалежне завдання" : esc(task.title)}</h1>
        <div class="result-card"><p>${esc(template.prompt)}</p>
        ${notice ? `<p class="session-notice" role="status">${esc(notice)}</p>` : ""}
        ${submission ? `<p>Рішення зафіксовано. Передай його оцінювачу.</p><pre class="practice-solution"><code>${esc(submission.source)}</code></pre>
            <div class="actions"><button class="btn" data-action="export-solution">Завантажити рішення</button>
            ${awaitingCriteria ? '<label class="practice-import">Імпортувати оцінку<input type="file" accept=".json,application/json" data-practice-review></label>' : ""}
            ${!benchmark && assessment.review ? '<p>Оцінку збережено в карті.</p>' : ""}</div>` :
            `<label for="practice-source">Рішення · ${task.language}</label>
            <textarea id="practice-source" class="practice-editor" rows="12" maxlength="${MAX_SOLUTION_LENGTH}" spellcheck="false" autocomplete="off" autocapitalize="off">\n${esc(source)}</textarea>
            <p>Чернетка зберігається в цьому браузері. Після фіксації рішення можна завантажити й передати на перевірку. Редагування буде недоступне.</p>
            <button class="btn" data-action="submit-practice">Зафіксувати рішення</button>`}
        ${benchmark ? '<div class="actions"><button class="btn secondary" data-action="export-prediction">Завантажити запис маршруту</button></div>' : ""}
        </div><div class="actions"><button class="btn secondary" data-action="practice-back">До карти</button></div></div>`);
}

function exportRecord(record) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(record, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${record.type}-${record.id}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function practiceAction(action) {
    const view = practiceView;
    if (!view) return;
    const { form, topicId, attemptId } = view;
    return withFollowupLock(form === "benchmark" ? "practice-pilot" : "practice-" + topicId, async () => {
        if (practiceView !== view || selectedTechnology?.key !== topicId.split("/")[0]) return;
        const isPilot = form === "benchmark";
        const kind = isPilot ? "pilot" : "practice";
        const key = isPilot ? "assignment" : topicId;
        const record = readSaved(kind, key, null);
        const { submission, prediction } = record ?? {};
        const matches = record?.attemptId === attemptId && (!isPilot ||
            (validPrediction(prediction) && prediction.topicId === topicId));
        if (action === "freeze-pilot" && isPilot && !validPrediction(prediction)) {
            const topic = currentCoverage().topics.get(topicId);
            const current = practiceDecision(topic, readSaved("practice", topicId, null), attemptId);
            const primary = currentAttempt(selectedTechnology.key);
            const state = primary.session;
            const durationMs = Date.parse(state?.completedAt) - Date.parse(state?.startedAt);
            let edition;
            try {
                edition = await coverageTools.instrumentRevisions(coverageCatalog);
            } catch {
                return openPractice(topicId, form, "Не вдалося зафіксувати редакцію діагностики. Спробуй ще раз.");
            }
            if (practiceView !== view) return;
            const frozen = freezePrediction(topicId, current, {}, {
                ...edition, primaryVersion: state?.originalVersion ?? primary.result?.primaryVersion ?? state?.version ?? primary.result?.version,
                answerCount: state?.answers.length ?? null,
                durationMs: Number.isFinite(durationMs) && durationMs >= 0 ? durationMs : null,
                seed: state?.seed ?? primary.result?.seed ?? null,
            });
            if (!frozen || !writeSaved("pilot", key, { attemptId, prediction: frozen })) {
                return openPractice(topicId, form, "Не вдалося зберегти запис маршруту. Спробуй ще раз.");
            }
        } else if (action === "export-solution" && matches && validSubmission(submission)) {
            return exportRecord(submission);
        } else if (action === "export-prediction" && isPilot && matches) {
            return exportRecord(prediction);
        } else if (action === "submit-practice" && (!isPilot || matches) && (!matches || !validSubmission(submission))) {
            const source = app.querySelector("#practice-source")?.value ?? "";
            if (!source.trim() || source.trim() === practiceTasks[topicId][form].starter.trim()) {
                const label = app.querySelector("#practice-source");
                label?.setCustomValidity("Додай власне рішення.");
                label?.reportValidity();
                return;
            }
            const next = createSubmission(topicId, form, source, prediction?.id);
            if (next && !writeSaved(kind, key, { ...(isPilot ? record : { attemptId }), submission: next })) return;
            if (next) {
                try { localStorage.removeItem(storageKey("practice-draft", `${topicId}-${form}`)); }
                catch { /* The submitted solution already supersedes the draft. */ }
            }
        }
        openPractice(topicId, form);
    });
}

async function importPracticeReview(file) {
    const view = practiceView;
    if (!view || view.form !== "practice" || !file) return;
    let review = null;
    try { if (file.size <= 32768) review = JSON.parse(await file.text()); } catch { /* Validate below. */ }
    return withFollowupLock("practice-" + view.topicId, () => {
        if (practiceView !== view) return;
        const record = readSaved("practice", view.topicId, null);
        if (record?.attemptId !== view.attemptId || !canRecordReview(review, record.submission, record.review)) {
            return openPractice(view.topicId, "practice", "Файл оцінки не відповідає цьому рішенню або змінює вже визначений критерій.");
        }
        const history = record.review ? [...(record.history ?? []), record.review] : [];
        writeSaved("practice", view.topicId, { ...record, review, history });
        openPractice(view.topicId, "practice");
    });
}

function navigateBack() {
    if (backTarget === "home") home();
    else if (backTarget === "technologies") technologiesScreen();
    else if (backTarget === "module") topicScreen(selectedTechnology?.key || session?.technology.key);
    else if (backTarget === "question-back") back();
    else if (backTarget === "followup-result") finishFollowupView(followup?.skillId);
    else if (backTarget === "practice-result") returnFromPractice();
    else if (backTarget === "route-return") {
        selectedTechnology = technologies[routeReturn];
        showStoredResult();
    }
}
function learningRouteScreen(returnTechnology = null) {
    routeReturn = returnTechnology;
    setBack(returnTechnology ? "route-return" : "home");
    selectedTechnology = null;
    const snapshots = Object.values(technologies).map((technology) => ({ technology, attempt: currentAttempt(technology.key) }));
    const hasCurrentReport = snapshots.some(({ attempt }) => attempt.kind === "completed" &&
        (attempt.result?.version ?? attempt.session?.version) >= SKILL_REPORT_VERSION);
    const show = () => learningRouteScreen(returnTechnology);
    const retry = returnTechnology ? "route-from-result" : "later";
    if (hasCurrentReport && !coverageCatalog) return loadScreen(prepareCoverage, show, retry, returnTechnology ?? "");
    const pending = snapshots.filter(({ attempt }) => !attempt.result && attempt.session?.completedAt);
    if (pending.some(({ technology }) => !technology.data) || (pending.length && !DiagnosticSession)) {
        return loadScreen(() => Promise.all([loadDiagnostic(), ...pending.map(({ technology }) => loadBank(technology))]), show, retry, returnTechnology ?? "");
    }
    const coverage = hasCurrentReport ? currentCoverage() : null;
    const modules = snapshots.map(({ technology, attempt }) => {
        const report = attempt.kind === "completed" ? completedReport(technology, attempt) : null;
        let summary = "Пройди діагностику, щоб отримати список навичок для опрацювання.";
        if (attempt.kind === "active") summary = "Продовж розпочату діагностику.";
        if (attempt.kind === "blocked") summary = "Дані цієї спроби недоступні.";
        if (report && report.version < SKILL_REPORT_VERSION) summary = "Доступний збережений звіт попередньої версії.";
        if (report && report.version >= SKILL_REPORT_VERSION) {
            const rows = report.topics.map((topic) => coverage.topics.get(technology.key + "/" + topic.slug)).filter(Boolean);
            const decisions = rows.map((row) => practiceDecision(row, readSaved("practice", row.id, null), report.attemptId));
            const study = decisions.filter((item) => item.decision === "study").length;
            const skip = decisions.filter((item) => item.decision === "skip").length;
            summary = `Теми для опрацювання: ${study}. Потребують додаткових даних: ${rows.length - study - skip}. Можна пропустити: ${skip}.`;
        }
        return `<section class="result-topic skill-topic"><div><h2>${technology.name}</h2></div><div class="skill-topic-body"><p>${summary}</p>
            <button class="btn secondary" data-action="${report ? "route-result" : "select-technology"}" data-tech="${technology.key}">${report ? "Переглянути результат" : "До модуля"}</button></div></section>`;
    });
    layout(`<div class="result-wrap test-wrap"><h1 class="screen-title">Навчальний маршрут</h1><div class="result-card">${modules.join("")}</div></div>`);
}
document.addEventListener("change", (event) => {
    if (event.target.matches("[data-practice-review]")) {
        importPracticeReview(event.target.files[0]);
        return;
    }
    if (!event.target.matches('input[name="answer"]')) return;
    const question = followup?.question ?? session?.current;
    if (!question) return;
    const max = question.correctIds.length;
    let checked = [...app.querySelectorAll('input[name="answer"]:checked')];
    const tooMany = checked.length > max;
    if (tooMany) {
        event.target.checked = false;
        checked = checked.filter((input) => input !== event.target);
    }
    const status = app.querySelector('[data-selection-status]');
    if (status) status.textContent = tooMany ? `Обрано ${max} із ${max}. Зніми один із вибраних варіантів.` : `Обрано ${checked.length} із ${max}`;
    const submit = app.querySelector(followup ? '[data-action="answer-followup"]' : '[data-action="answer"]');
    if (submit) submit.disabled = !checked.length;
    if (followup || tooMany) return;
    const selected = checked.map((i) => i.value);
    withAttemptLock(session.technology.key, () => {
        session.state.drafts[question.id] = selected;
        persist();
    });
});
document.addEventListener("submit", (event) => {
    const form = event.target.closest("[data-answer-form]");
    if (!form) return;
    event.preventDefault();
    if (form.dataset.answerForm === "followup") submitFollowup(false);
    else answer();
});
document.addEventListener("input", (event) => {
    if (event.target.id !== "practice-source" || !practiceView) return;
    const { topicId, form, attemptId } = practiceView;
    event.target.setCustomValidity("");
    if (!writeSaved("practice-draft", `${topicId}-${form}`, { attemptId, source: event.target.value })) {
        showStorageWarning("Не вдалося зберегти чернетку в браузері. Збережи копію перед виходом із завдання.");
    }
});
document.addEventListener("copy", (event) => {
    if (event.target.closest?.(".code-panel")) event.preventDefault();
});
document.addEventListener("contextmenu", (event) => {
    if (event.target.closest?.(".code-panel")) event.preventDefault();
});
document.addEventListener("click", (event) => {
    const element = event.target.closest("[data-action]");
    if (!element || element.disabled) return;
    if (element.matches("a")) event.preventDefault();
    const action = element.dataset.action;
    if (action === "home") {
        followup = null;
        practiceView = null;
        home();
    }
    if (action === "nav-back") navigateBack();
    if (action === "technologies") technologiesScreen();
    if (action === "select-technology") topicScreen(element.dataset.tech);
    if (action === "begin-test") startTest();
    if (action === "resume") startTest(true);
    if (action === "last-result") showStoredResult();
    if (action === "module") topicScreen(selectedTechnology.key);
    if (action === "skip") answer(true);
    if (action === "back") back();
    if (action === "later") learningRouteScreen();
    if (action === "route-from-result") learningRouteScreen(element.dataset.tech || selectedTechnology?.key);
    if (action === "check-skill") startFollowup(element.dataset.tech, element.dataset.skill, element.dataset.mode);
    if (action === "skip-followup") submitFollowup(true);
    if (action === "followup-result") finishFollowupView(followup?.skillId);
    if (action === "open-practice") openPractice(element.dataset.topic);
    if (action === "open-pilot") openPractice(pilotAssignment, "benchmark");
    if (action === "practice-back") returnFromPractice();
    if (["submit-practice", "freeze-pilot", "export-solution", "export-prediction"].includes(action)) practiceAction(action);
    if (action === "route-result") {
        selectedTechnology = technologies[element.dataset.tech];
        showStoredResult();
    }
});
document.querySelector(".brand")?.setAttribute("data-action", "home");
home();
