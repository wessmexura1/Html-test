// Each listed outcome needs independent evidence before the topic is ready
// for a practical check. A bank slot without * checks the rule; * applies it.
// Named items come from followupItems.mjs and are reserved for follow-up.
export const additionalOutcomes = {
    html: {
        basics: [['void-elements', 'Розмітка елементів без кінцевого тега', 'm4 void']],
        text: [['fragment-link', 'Посилання на частину документа', 'm3 fragment']],
        'lists-tables': [['table-span', 'Об’єднання комірок за стовпцями й рядками', 'm3 h3*']],
        forms: [['native-validation', 'Перевірка полів перед надсиланням', 'm3 h3*']],
        semantic: [['aside', 'Семантика побічного вмісту', 'h4* aside']],
        media: [['frame-title', 'Доступна назва вбудованої сторінки', 'm2 h2*']],
        head: [['favicon', 'Підключення іконки документа', 'm2 favicon']],
        accessibility: [['table-headers', 'Зв’язок заголовкових комірок із даними', 'm3 h3*']],
        seo: [['canonical', 'Канонічна адреса для дубльованого вмісту', 'm2 canonical']],
    },
    css: {
        'css-basics': [['declaration-block', 'Синтаксис блоку оголошень', 'm2 declarations']],
        selectors: [['descendant', 'Розрізнення нащадка й прямого дочірнього елемента', 'm1 h1*']],
        cascade: [['important', 'Пріоритет важливих оголошень автора', 'm2 h2*']],
        'box-model': [
            ['content-box', 'Розміри блока з content-box', 'm0 h0* content'],
            ['outer-margin', 'Горизонтальний розмір блока разом із margin', 'margin-space margin-fit'],
        ],
        units: [['viewport-width', 'Ширина відносно viewport', 'm1 h2*']],
        'colors-backgrounds-borders': [['background-size', 'Масштабування фонового зображення', 'm3 background-size']],
        typography: [['white-space', 'Пробіли та перенесення рядка', 'm4 h2*']],
        display: [['visibility', 'Приховування зі збереженням місця', 'm2 h2*']],
        positioning: [['sticky', 'Прилипання в області прокручування', 'm2 h4*']],
        flexbox: [['axis', 'Головна вісь flex-контейнера', 'm0 h1*']],
        grid: [['min-track', 'Мінімальна ширина треку Grid', 'm2 min-track']],
        responsive: [['fluid-media', 'Медіавміст у гнучкому контейнері', 'm4 fluid']],
        'transitions-animations': [['iteration', 'Кількість ітерацій анімації', 'm2 h1*']],
        'functions-variables': [['custom-property-scope', 'Область дії CSS-змінної', 'm4 h4*']],
    },
    git: {
        'git-basics': [['local-history', 'Історія в локальному Git-репозиторії', 'm2 local-history']],
        'git-commands': [['status', 'Розрізнення staged і unstaged у git status', 'm1 status status-separate']],
        'git-branches': [['merge-commit', 'Об’єднання розбіжних гілок', 'h4* merge-parents']],
        'git-remotes': [['pull', 'Отримання й інтеграція змін через git pull', 'm1 h2*']],
        'github-workflow': [['review-update', 'Оновлення pull request після review', 'm3 pr-update']],
        'merge-conflicts': [['merge-abort', 'Скасування незавершеного merge', 'm3 h2*']],
        'git-undo-history': [['revert', 'Скасування змін новим комітом', 'm1 revert']],
        gitignore: [['ignore-scope', 'Область дії вкладеного .gitignore', 'm4 ignore-scope']],
        'git-rebase': [['interactive', 'Зміна серії комітів через interactive rebase', 'm1 h3*']],
    },
    react: {
        'react-basics': [['data-flow', 'Передача даних від батьківського компонента', 'm2 data-flow']],
        components: [['component-definition', 'Стабільність типу компонента між рендерами', 'h3* component-definition']],
        jsx: [['expression', 'Значення виразів усередині JSX', 'm1 h4*']],
        props: [['prop-default', 'Значення prop за замовчуванням', 'm2 h1*']],
        state: [['array-state', 'Оновлення масиву в state без мутації', 'm2 array-state']],
        events: [['prevent-default', 'Скасування стандартної дії в обробнику React', 'm2 h2*']],
        'conditional-rendering': [['branch-ui', 'Вибір JSX для взаємовиключних умов', 'h0* h3*']],
        'lists-keys': [['fragment-key', 'Ключ для групи елементів списку', 'h4* fragment-key']],
        forms: [['checkbox-state', 'Керування станом checkbox', 'h2* checkbox']],
        'use-effect': [
            ['effect-trigger', 'Коли дія належить обробнику події або effect', 'm4 effect-trigger'],
            ['interval-application', 'Поєднання функціонального оновлення з ефектом інтервалу', 'interval-delay interval-ticks'],
        ],
        'data-fetching': [['abort-request', 'Скасування запиту під час очищення effect', 'h2* abort-request']],
        'component-architecture': [['controlled-component', 'Передача керування компонентом до батьківського', 'h2* controlled']],
        'context-api': [['update-context', 'Передача можливості оновлення context', 'm2 h3*']],
        'custom-hooks': [['hook-api', 'API custom Hook із прихованою реалізацією', 'm3 h4*']],
        routing: [['navigate', 'Програмна навігація в React Router', 'm4 h3*']],
        performance: [['lazy-loading', 'Відкладене завантаження компонента через lazy і Suspense', 'm4 h3*']],
        'error-handling-architecture': [['retry', 'Відновлення після помилки запиту', 'm2 h3*']],
    },
    javascript: {
        'js-basics': [['module-mode', 'Область видимості й строгий режим ES-модуля', 'module-mode module-write h4']],
        'js-types': [['truthiness', 'Булеве перетворення значень', 'm1 truthiness']],
        'js-operators': [['precedence', 'Пріоритет операторів в арифметичному виразі', 'm4 h3*']],
        'js-conditions': [['early-return', 'Ранній вихід із функції', 'm2 h2*']],
        'js-loops': [['iteration-target', 'Перебір значень колекції через for…of', 'm1 for-of']],
        'js-functions': [['rest', 'Збір решти аргументів у rest-параметр', 'm1 h1*']],
        'js-scope': [['invocation-capture', 'Захоплення параметрів окремого виклику функції', 'capture-instances capture-snapshot capture-handler']],
        'js-arrays': [
            ['map', 'Перетворення елементів через map()', 'h0* map-callback map-objects'],
            ['mutation', 'Зміна масиву на місці та спільні посилання', 'mutation-alias mutation-sort'],
            ['numeric-sort', 'Числовий порядок у компараторі', 'sort-sign sort-descending'],
        ],
        'js-objects': [['destructuring-default', 'Значення за замовчуванням у деструктуризації', 'm4 h3*']],
        'js-string-number': [['string-replace', 'Заміна частини рядка без зміни оригіналу', 'h2* string-replace']],
        'js-dom': [['dataset', 'Читання значень data-атрибутів', 'm2 h3*']],
        'js-events': [['remove-listener', 'Зняття конкретного слухача DOM-події', 'm1 h1*']],
        'js-modules': [['module-cache', 'Повторне завантаження того самого ES-модуля', 'm4 h4*']],
        'js-async': [['microtasks', 'Порядок синхронного коду та обробників Promise', 'm3 h0* h2*']],
        'js-api': [['post-json', 'Формування JSON-запиту через fetch', 'm1 h3*']],
        'js-errors': [['async-catch', 'Перехоплення відхилення Promise в async-функції', 'm1 h3*']],
        'js-modern': [['set', 'Унікальність і порядок значень у Set', 'm1 h1*']],
    },
};

// Reserved probes can also clarify an existing core outcome across modules.
export const coreFollowups = {
    'html/forms/field-label': 'label-wrapped label-collision',
    'git/git-commands/staged-commit': 'git-readd git-select-path',
    'git/git-commands/diff': 'diff-staged',
    'react/use-effect/effect-cleanup': 'effect-disabled',
    'react/use-effect/effect-dependencies': 'effect-dep-primitive',
    'javascript/js-api/http-error': 'fetch-status fetch-promise',
    'react/state/state-snapshot': 'state-queue state-event state-sequence',
};

export const recheckItems = {
    'css/box-model/border-box': 'border-fit-container border-padding-invariant',
    'javascript/js-arrays/filter': 'filter-predicate filter-empty',
    'javascript/js-arrays/shallow-copy': 'copy-shared-field copy-replace-element',
    'react/use-effect/effect-dependencies': 'effect-read-props effect-rerender-only',
};

export const optionalOutcomes = new Set([
    'css/box-model/auto-margins', 'javascript/js-arrays/numeric-sort', 'react/use-effect/interval-application',
]);

export const prerequisites = {
    'css/box-model/outer-margin': ['css/box-model/content-box', 'css/box-model/border-box'],
    'git/git-commands/staged-commit': ['git/git-basics/index-worktree'],
    'git/git-undo-history/unstage': ['git/git-basics/index-worktree'],
    'react/state/array-state': ['javascript/js-arrays/mutation'],
    'react/data-fetching/request-state': ['javascript/js-api/http-error'],
};

// A missed mixed item suggests what to check. It is never scored for these outcomes.
export const mixedChecks = {
    'react-use-effect-hard-3': {
        label: 'Оновлення лічильника з інтервалу',
        outcomes: ['javascript/js-scope/invocation-capture', 'react/state/state-snapshot'],
        application: 'Перевірити ці навички разом у нових сценаріях з інтервалом.',
        applicationOutcome: 'react/use-effect/interval-application',
    },
    'javascript-js-arrays-hard-2': {
        label: 'Результат числового сортування на місці',
        outcomes: ['javascript/js-arrays/mutation', 'javascript/js-arrays/numeric-sort'],
        application: 'Перевірити числовий компаратор при сортуванні на місці.',
    },
};
