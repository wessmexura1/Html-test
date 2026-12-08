# JavaScript: джерела та перевірки банку

255 авторських питань: 17 тем × 5 Easy, 5 Medium, 5 Hard. Мова — українська.
У «Основи JavaScript» й «Типи даних» Hard теоретичний: шість варіантів, два правильних.
В інших 15 темах усі 75 Hard містять необхідний для відповіді код: чотири варіанти, один правильний.

## Офіційні джерела

Використано прийняті можливості ECMAScript і стандарти вебплатформи, не сторонні вікторини чи експериментальні пропозиції. Поточна редакція ECMA-262 є живим документом; банк не потребує експериментальних можливостей його майбутніх видань.

| Тема | Нормативне джерело |
| --- | --- |
| Основи JavaScript | [ECMA-262: declarations and statements](https://tc39.es/ecma262/multipage/ecmascript-language-statements-and-declarations.html), [HTML: scripting](https://html.spec.whatwg.org/multipage/scripting.html#the-script-element) |
| Типи даних | [ECMA-262: types and values](https://tc39.es/ecma262/multipage/ecmascript-data-types-and-values.html) |
| Оператори | [ECMA-262: expressions](https://tc39.es/ecma262/multipage/ecmascript-language-expressions.html) |
| Умови | [ECMA-262: statements](https://tc39.es/ecma262/multipage/ecmascript-language-statements-and-declarations.html) |
| Цикли | [ECMA-262: iteration statements](https://tc39.es/ecma262/multipage/ecmascript-language-statements-and-declarations.html#sec-iteration-statements) |
| Functions | [ECMA-262: functions and classes](https://tc39.es/ecma262/multipage/ecmascript-language-functions-and-classes.html) |
| Scope і closures | [ECMA-262: executable code and execution contexts](https://tc39.es/ecma262/multipage/executable-code-and-execution-contexts.html) |
| Arrays | [ECMA-262: indexed collections](https://tc39.es/ecma262/multipage/indexed-collections.html) |
| Objects | [ECMA-262: fundamental objects](https://tc39.es/ecma262/multipage/fundamental-objects.html) |
| String і Number | [ECMA-262: text processing](https://tc39.es/ecma262/multipage/text-processing.html), [numbers and dates](https://tc39.es/ecma262/multipage/numbers-and-dates.html) |
| DOM | [WHATWG DOM](https://dom.spec.whatwg.org/), [HTML: dataset](https://html.spec.whatwg.org/multipage/dom.html#dom-dataset) |
| Events | [WHATWG DOM: events](https://dom.spec.whatwg.org/#events) |
| Modules | [ECMA-262: scripts and modules](https://tc39.es/ecma262/multipage/ecmascript-language-scripts-and-modules.html) |
| Асинхронний JavaScript | [ECMA-262: Promise](https://tc39.es/ecma262/multipage/control-abstraction-objects.html#sec-promise-objects), [HTML: event loops](https://html.spec.whatwg.org/multipage/webappapis.html#event-loops) |
| Робота з API | [WHATWG Fetch](https://fetch.spec.whatwg.org/), [WHATWG URL](https://url.spec.whatwg.org/) |
| Error handling | [ECMA-262: try statement](https://tc39.es/ecma262/multipage/ecmascript-language-statements-and-declarations.html#sec-try-statement), [Error objects](https://tc39.es/ecma262/multipage/fundamental-objects.html#sec-error-objects) |
| Сучасний JavaScript | [ECMA-262: keyed collections](https://tc39.es/ecma262/multipage/keyed-collections.html), [indexed collections](https://tc39.es/ecma262/multipage/indexed-collections.html), [structured clone](https://html.spec.whatwg.org/multipage/structured-data.html#structured-clone) |

## Середовище та метод перевірки

- Результати Hard визначаються наведеним кодом. Для модульних прикладів показано вміст усіх файлів і точку входу `main.mjs`.
- DOM-приклади працюють з окремими створеними вузлами: початкова розмітка сторінки не впливає на відповідь.
- API-приклади створюють `Response`, `Request` або `URLSearchParams` локально: запити до зовнішнього сервера не виконуються.
- Приклади сучасного JS передбачають підтримку стандартних `at`, `toSorted`, `toReversed` та `structuredClone`. Для Node-перевірок рекомендовано Node.js 22+; UI не виконує код питань як користувацький скрипт.
- `npm.cmd run validate:questions` перевіряє структуру, кількість, метадані та наявність пояснень.
- `npm.cmd test` перевіряє СОУП, JS-відновлення та виконує 67 небраузерних прикладів Hard, порівнюючи вивід із ключами.
- `node scripts/check-js-browser.mjs` виконує решту 8 DOM/event Hard у Chromium та перевіряє вхід у JS-тест, відповіді, відновлення й завершення до результату на ширинах 1280 і 390 px. Знімки коду й результатів зберігаються в окремій тимчасовій папці. Потрібен Playwright; можна задати `PLAYWRIGHT_MODULE` абсолютним шляхом до його `index.mjs`, а `BROWSER_CHANNEL=msedge` — для встановленого Edge. Це інструмент перевірки, не залежність сайту.
- Генератор `db/seed.js` включає JavaScript та змістовні пояснення з п’ятого поля питання. Згенерований `db/seed.sql` треба застосовувати до PostgreSQL окремо, після схеми.

Виконання коду перевіряє ключі Hard, але не замінює редакторську перевірку формулювань, дистракторів і рівня складності. Структурний валідатор сам по собі не доводить змістовну правильність питань.
