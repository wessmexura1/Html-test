import { additionalOutcomes, coreFollowups, optionalOutcomes, prerequisites, recheckItems } from './coverageProfiles.mjs';

// Each slot refers to the permanent key on an authored item. A trailing * denotes application.
// Unmarked slots share one rule-check context and do not corroborate each other.
const profiles = {
    html: {
        basics: [['doctype', 'Стандартний режим документа', 'm0 e0 h0*'], ['structure', 'Структура HTML-документа', 'm1 e2 h2*']],
        text: [['importance', 'Семантична важливість і візуальне виділення', 'm1 e3 h2*'], ['emphasis', 'Смисловий наголос та альтернативний голос', 'm2 h3*']],
        'lists-tables': [['ordered-list', 'Розмітка впорядкованих списків', 'm1 e1 h1*'], ['table-cells', 'Рядки та комірки таблиці', 'm2 e3 h2*']],
        forms: [['form-submission', 'Адреса й метод надсилання форми', 'm0 h0*'], ['field-label', 'Зв’язок підпису з полем', 'm1 e2 h2*']],
        semantic: [['landmarks', 'Основний вміст і навігація', 'm0 e0 h0* h1*'], ['sections', 'Самостійний матеріал і тематичний розділ', 'm1 e2 h2* h3*']],
        media: [['image-alt', 'Джерело й текстова альтернатива зображення', 'm0 e1 h0*'], ['captions', 'Підключення субтитрів', 'm3 e4 h4*']],
        head: [['document-title', 'Назва документа та видимий заголовок', 'm4 e1 h0*'], ['encoding', 'Оголошення кодування документа', 'm1 e2 h1*']],
        accessibility: [['keyboard-button', 'Клавіатурна активація нативної кнопки', 'm1 e1 h1*'], ['accessible-name', 'Назва елемента через aria-labelledby', 'm4 e4 h4*']],
        seo: [['heading-hierarchy', 'Ієрархія заголовків сторінки', 'm1 e1 h1*'], ['description', 'Назва документа й метаопис у пошуку', 'm0 e2 h2*']],
    },
    css: {
        'css-basics': [['stylesheet-link', 'Підключення зовнішніх стилів', 'm4* e1 h0'], ['error-recovery', 'Обробка некоректного оголошення', 'm3 h2*']],
        selectors: [['compound-class', 'Збіг кількох класів в одному селекторі', 'm0 h0*'], ['structural-selectors', 'Вибір елемента за позицією серед сусідів', 'm3* h3*']],
        cascade: [['specificity', 'Порівняння специфічності', 'm0 e1 e4 h0* h4*'], ['inheritance', 'Успадкування та задане значення', 'm3 e0 h1*']],
        'box-model': [['border-box', 'Розміри блока з border-box', 'm1 e2 h1* h4*'], ['auto-margins', 'Горизонтальне центрування через auto margin', 'm4 h2*']],
        units: [['font-units', 'Розрахунок відступу в em', 'm0 e4 h0*'], ['percentage-width', 'Відсоткова ширина', 'm2* e3 h1*']],
        'colors-backgrounds-borders': [['border-shorthand', 'Товщина й стиль рамки', 'm1 e2 h3*'], ['current-color', 'Використання currentColor', 'm2 h0*']],
        typography: [['line-height', 'Безрозмірна висота рядка', 'm1 e2 h0*'], ['font-fallback', 'Порядок резервних шрифтів', 'm0 e0 h4*']],
        display: [['display-none', 'Приховування через display: none', 'm0 e0 h0*'], ['inline-block', 'Розмір inline-block порівняно з inline', 'm1 e2 h1*']],
        positioning: [['absolute', 'Containing block для absolute', 'm1 e1 h0*'], ['stacking', 'Порядок накладання через z-index', 'm3 e3 h2*']],
        flexbox: [['flex-grow', 'Розподіл вільного місця через flex-grow', 'm3 h0*'], ['flex-wrap', 'Перенесення flex-елементів', 'm1 e4 h3*']],
        grid: [['fractions', 'Частки вільного простору у Grid', 'm0 e2 h2*'], ['areas', 'Розміщення в іменованих областях Grid', 'm4 h3*']],
        responsive: [['breakpoint', 'Межі спрацювання медіа-запиту', 'm1* e1 h4*'], ['mobile-first', 'Базові стилі й перевизначення для ширших екранів', 'm0 e2 h1* h3*']],
        'transitions-animations': [['transition-duration', 'Тривалість зміни властивості', 'm0 e0 h0*'], ['fill-mode', 'Стилі після завершення анімації', 'm1 h2*']],
        'functions-variables': [['var-fallback', 'Запасне значення var()', 'm1 e0 h1*'], ['calculation', 'Розрахунок довжин через calc()', 'm2* e2 h2*']],
    },
    git: {
        'git-basics': [['index-worktree', 'Робоче дерево та індекс', 'm3 e4 h1*'], ['head', 'HEAD і поточна гілка', 'm4 h4*']],
        'git-commands': [['staged-commit', 'Яка версія файла потрапляє в коміт', 'm0 e2 h0* h2*'], ['diff', 'Перегляд підготовлених і непідготовлених змін', 'm2 h1*']],
        'git-branches': [['branch-pointers', 'Гілки як посилання на коміти', 'm0 e4 h0*'], ['fast-forward', 'Умови й результат fast-forward', 'm2 h2*']],
        'git-remotes': [['fetch', 'Оновлення remote-tracking посилань', 'm0 e2 h1*'], ['upstream', 'Публікація гілки та налаштування upstream', 'm4 e4 h3*']],
        'github-workflow': [['pull-request', 'Публікація змін для review', 'm0 e1 h0*'], ['protected-branch', 'Умови злиття в захищену гілку', 'm2 h2*']],
        'merge-conflicts': [['conflict-detection', 'Коли зміни призводять до конфлікту', 'm0 e0 h0* h3*'], ['resolution', 'Позначення й завершення розв’язання конфлікту', 'm1 e3 h1* h4*']],
        'git-undo-history': [['unstage', 'Відновлення індексу зі збереженням робочої копії', 'm0 e1 h1*'], ['soft-reset', 'Вплив reset --soft на HEAD, індекс і файли', 'm2 h2*']],
        gitignore: [['patterns', 'Збіг файлів із шаблонами ігнорування', 'm0* e1 e2 m3* h3 h4'], ['tracked-file', 'Ігнорування та припинення відстеження', 'm2* e4 h0']],
        'git-rebase': [['replay', 'Перенесення комітів на нову базу', 'm0 e0 h0*'], ['rebase-conflict', 'Продовження rebase після конфлікту', 'm2 e2 h1*']],
    },
    react: {
        'react-basics': [['render-commit', 'Розрахунок інтерфейсу та оновлення DOM', 'm0 h0*'], ['purity', 'Чистота рендера', 'm1 h2*']],
        components: [['component-case', 'Розпізнавання власного компонента в JSX', 'm0 e0 e1 h4*'], ['composition', 'Композиція компонентів через children', 'm3 h2*']],
        jsx: [['root', 'Повернення сусідніх JSX-елементів', 'm0 e3 h1*'], ['style', 'Об’єкт style у JSX', 'm2 h2*']],
        props: [['children', 'Передача вкладеного вмісту через children', 'm1 e2 h3*'], ['callback', 'Зв’язок із батьківським компонентом через callback', 'm3 e4 h2*']],
        state: [['state-snapshot', 'Оновлення state на основі попереднього значення', 'm1 h1*'], ['state-identity', 'Збереження state та вплив key', 'm4 e2 h3*']],
        events: [['handler-reference', 'Передача обробника без виклику під час рендера', 'm0 e1 h3* h4*'], ['event-bubbling', 'Спливання події та його зупинка', 'm1 e4 h0* h1*']],
        'conditional-rendering': [['render-zero', 'Умовний рендеринг і числовий нуль', 'm3* e2 h1*'], ['render-null', 'Гілка без видимого вмісту', 'm2 e1 h2*']],
        'lists-keys': [['stable-key', 'Стабільні ключі та ідентичність елементів', 'm1 e1 e2 h2*'], ['key-prop', 'Передача id окремо від key', 'm2 e4 h3*']],
        forms: [['controlled-input', 'Кероване текстове поле', 'm0 e0 h0* h1*'], ['form-data', 'Поля, які потрапляють до FormData', 'm2 h4*']],
        'use-effect': [['effect-cleanup', 'Очищення ресурсу в useEffect', 'm1 e2 h0* h2*'], ['effect-dependencies', 'Реактивні залежності effect', 'm0 h1*']],
        'data-fetching': [['stale-response', 'Захист від застарілої відповіді', 'm1 h1*'], ['request-state', 'Стан запиту під час завантаження й після нього', 'm3 e3 h3* h4*']],
        'component-architecture': [['lifted-state', 'Єдине джерело спільного стану', 'm1 e1 h0*'], ['derived-state', 'Обчислення похідних даних', 'm3 e4 h1*']],
        'context-api': [['provider-scope', 'Значення найближчого provider', 'm0 e2 h0* h1*'], ['default-context', 'Резервне значення без provider', 'm1 e4 h4*']],
        'custom-hooks': [['hook-rules', 'Виклик Hook без умов і циклів', 'm1 e2 h1*'], ['hook-reuse', 'Повторне використання логіки й окремий state', 'm0 e1 h0*']],
        routing: [['route-params', 'Читання параметра маршруту в React Router', 'm3 e3 h1*'], ['nested-routes', 'Вкладені маршрути та Outlet', 'm2 e4 h2*']],
        performance: [['memo-props', 'Вплив посилальної рівності props на memo', 'm1 e2 h0* h2*'], ['memo-value', 'Кешування обчислення через useMemo', 'm0 e0 h1*']],
        'error-handling-architecture': [['render-errors', 'Обробка помилок рендера через Error Boundary', 'm0 e0 h0*'], ['handler-errors', 'Обробка помилок в асинхронних обробниках', 'm1 e2 h2*']],
    },
    javascript: {
        'js-basics': [['declarations', 'Оголошення й ініціалізація змінних', 'm3* e0 e4 h0*'], ['execution', 'Послідовне виконання та синтаксичні помилки', 'm4 h1*']],
        'js-types': [['primitive-values', 'Незмінність примітивних значень', 'm0 h0*'], ['nullish', 'Різниця між null та undefined у typeof', 'm3 h4*']],
        'js-operators': [['short-circuit', 'Скорочене обчислення логічних виразів', 'm0 h1*'], ['nullish-coalescing', 'Запасне значення через ??', 'm2 h2*']],
        'js-conditions': [['branch-selection', 'Вибір гілки if / else if / else', 'm0 e0 e1 h0*'], ['switch-match', 'Зіставлення case та гілка default', 'm1 h4*']],
        'js-loops': [['loop-control', 'Керування ітерацією через continue і break', 'm0 e2 h1* h4*'], ['loop-condition', 'Перевірка умови й зупинка циклу', 'm3 e1 e3 h3*']],
        'js-functions': [['default-argument', 'Параметри за замовчуванням', 'm0* h0*'], ['callback', 'Передача функції як значення', 'm3 e3 h3*']],
        'js-scope': [['shadowing', 'Лексична область і затінення імен', 'm3 e2 h0*'], ['closure', 'Збереження стану в замиканні', 'm1 e1 m2* h1* h2*']],
        'js-arrays': [['filter', 'Відбір елементів через filter()', 'm1 h1*'], ['shallow-copy', 'Поведінка поверхневої копії масиву', 'm2 h4*']],
        'js-objects': [['object-spread', 'Копіювання й перевизначення властивостей', 'm1 h1*'], ['method-this', 'Прив’язка this під час виклику методу', 'm2 e4 h2*']],
        'js-string-number': [['string-indexing', 'Довжина та перебір Unicode-рядка', 'm3 h4*'], ['number-conversion', 'Перетворення рядків на числа', 'm1* e2 h3*']],
        'js-dom': [['dom-collections', 'Живі та статичні DOM-колекції', 'm0 h0*'], ['dom-clone', 'Копіювання DOM-піддерева', 'm3 h4*']],
        'js-events': [['propagation', 'Поширення події між ціллю та предками', 'm0 h0*'], ['delegation', 'Визначення цільового елемента в делегованому обробнику', 'm2 h3*']],
        'js-modules': [['live-binding', 'Іменований імпорт і живе зв’язування', 'm1 e0 h0*'], ['dynamic-import', 'Завантаження через динамічний import()', 'm3 e4 h3*']],
        'js-async': [['promise-chain', 'Передача результатів між then', 'm0 e1 h1*'], ['promise-all', 'Результати паралельних операцій через Promise.all', 'm1 h3*']],
        'js-api': [['http-error', 'Обробка HTTP-помилки у fetch', 'm0 h0*'], ['response-body', 'Одноразове читання тіла відповіді', 'm3 e1 h4*']],
        'js-errors': [['rethrow', 'Обробка та повторне кидання винятку', 'm2 h1*'], ['finally', 'Вплив finally на повернене значення', 'm3 e4 h0*']],
        'js-modern': [['optional-chaining', 'Умовне читання властивості через ?.', 'm0 e0 h0*'], ['map-keys', 'Ключі різних типів у Map', 'm2 e2 h2*']],
    },
};

// These reviewed variants exercise the same application context.
const equivalentContexts = {
    'git-git-commands-hard-0': 'selective-staging',
    'followup-git-select-path': 'selective-staging',
    'git-git-commands-hard-2': 'index-snapshot',
    'followup-git-readd': 'index-snapshot',
    'react-use-effect-hard-1': 'effect-option-identity',
    'followup-effect-dep-primitive': 'effect-option-identity',
    'react-state-hard-1': 'state-updater-queue',
    'followup-state-queue': 'state-updater-queue',
};

export function contextFor(templateId, fallback) {
    return equivalentContexts[templateId] ?? fallback;
}

export function coreSkillsFor(technology, slug) {
    return (profiles[technology]?.[slug] ?? []).map(([id, label, slots]) => ({
        id, label,
        items: slots.split(' ').map((slot) => bankSlot(technology, slug, slot)),
    }));
}

const difficultyFor = { e: 'easy', m: 'medium', h: 'hard' };

function bankSlot(technology, slug, slot) {
    const difficulty = difficultyFor[slot[0]];
    const applied = slot.endsWith('*');
    const context = applied ? slot.slice(0, -1) : 'rule';
    const key = Number(slot.slice(1, applied ? -1 : undefined));
    const templateId = `${technology}-${slug}-${difficulty}-${key}`;
    return { templateId, difficulty, key, applied, context: contextFor(templateId, context) };
}

export function topicSkillsFor(technology, slug) {
    const core = coreSkillsFor(technology, slug).map((skill) => ({ ...skill, core: true }));
    const extras = (additionalOutcomes[technology]?.[slug] ?? []).map(([id, label, slots]) => ({
        id, label, core: false,
        items: slots.split(' ').filter((slot) => /^[emh]\d+\*?$/.test(slot))
            .map((slot) => bankSlot(technology, slug, slot)),
        reserved: slots.split(' ').filter((slot) => !/^[emh]\d+\*?$/.test(slot)),
    }));
    return core.concat(extras).map(({ reserved = [], ...skill }) => {
        const outcomeId = `${technology}/${slug}/${skill.id}`;
        const checks = coreFollowups[outcomeId];
        return {
            ...skill, outcomeId, required: !optionalOutcomes.has(outcomeId),
            prerequisites: prerequisites[outcomeId] ?? [],
            reserved: checks ? reserved.concat(checks.split(' ')) : reserved,
            rechecks: recheckItems[outcomeId]?.split(' ') ?? [],
        };
    });
}
