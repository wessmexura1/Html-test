export const PRACTICE_REVISION = 'soup-practice-1';

// Both forms of a topic use the same criterion IDs and different stimuli.
export const practiceTasks = {
    'html/forms': {
        title: 'Форма з підписом і валідацією',
        language: 'HTML',
        outcomes: { submit: 'form-submission', label: 'field-label', validation: 'native-validation' },
        practice: {
            prompt: "Напиши розмітку форми, яка надсилає POST до '/registration'. Поле nickname має видимий підпис «Псевдонім» і приймає лише три великі латинські літери. Поле обов’язкове. Додай кнопку надсилання. Потрібна лише розмітка форми.",
            starter: '',
            rubric: {
                submit: "У браузері перевірити method=post, шлях action '/registration', ім’я nickname і кнопку submit. Перехопити submit, щоб запит не надсилався.",
                label: "У DOM видимий label з текстом «Псевдонім» має бути пов’язаний саме з полем nickname. Перевірити input.labels або доступну назву.",
                validation: "Через form.checkValidity() перевірити порожнє значення, AbC, ABCD та ABC. Лише ABC з цих значень має бути допустимим. Не враховувати зовнішній JavaScript.",
            },
        },
        benchmark: {
            prompt: "Побудуй HTML-форму для пошуку бронювання. GET на '/booking/search' має містити поле reference з видимим підписом «Номер бронювання». Приймай лише чотири цифри, зокрема з початковим нулем. Без номера надіслати форму не можна. Додай кнопку надсилання.",
            starter: '',
            rubric: {
                submit: "У браузері перевірити GET на '/booking/search', ім’я reference та дієву кнопку submit. Перехопити submit перед навігацією.",
                label: "Перевірити зв’язок видимого label «Номер бронювання» з полем reference.",
                validation: "form.checkValidity() має відхиляти порожнє значення, 12, 01234 та 01x2 і приймати 0123.",
            },
        },
    },
    'css/box-model': {
        title: 'Розміри двох блоків',
        language: 'CSS',
        outcomes: { content: 'content-box', border: 'border-box', margin: 'outer-margin' },
        practice: {
            prompt: "Є звичайний контейнер із блоками .note та .badge. Напиши лише CSS. У .note ширина вмісту 120px, внутрішні відступи по 10px, рамка 2px та box-sizing: content-box. У .badge зовнішня ширина рамки 140px, внутрішні відступи по 8px, рамка 1px та box-sizing: border-box. .badge має займати 164px від краю до краю margin. Обидва горизонтальні margin мають бути однаковими.",
            starter: '',
            rubric: {
                content: "Для <div class='note'></div> виміряти рамку 144px, content-box 120px, padding 10px та рамку 2px. Перевірити обчислене box-sizing.",
                border: "Для <div class='badge'></div> виміряти рамку 140px, padding 8px та рамку 1px. Перевірити border-box.",
                margin: "У контейнерах 300 і 480px перевірити обчислений горизонтальний margin 12px з кожного боку. Якщо рамка має помилкову ширину, для цієї перевірки встановити контрольну ширину рамки 140px, залишивши margin з рішення. Загальний розмір 164px.",
            },
        },
        benchmark: {
            prompt: "Оформи смугу .meter і підказку .tip. Ширина рамки .meter дорівнює 168px, її box-sizing — content-box, padding-inline по 12px, border 2px. Обидва горизонтальні margin смуги однакові, сумарна ширина з ними — 180px. У .tip box-sizing — border-box, ширина вмісту 90px, padding-inline по 5px і border 1px. Напиши лише CSS.",
            starter: '',
            rubric: {
                content: "Перевірити content-box та рамку .meter шириною 168px. Вміст 140px, padding по 12px, рамка 2px.",
                border: "Перевірити border-box .tip шириною 102px. Вміст 90px, padding по 5px, рамка 1px.",
                margin: "У двох контейнерах різної ширини перевірити обидва margin .meter по 6px. Для підсумку 180px використати контрольну рамку 168px, якщо її розмір у рішенні помилковий.",
            },
        },
    },
    'javascript/js-arrays': {
        title: 'Список доступних записів',
        language: 'JavaScript',
        outcomes: { filter: 'filter', map: 'map', mutation: 'mutation', copy: 'shallow-copy' },
        practice: {
            prompt: "Реалізуй available(rows), яка повертає { records, titles }. Залиш записи з stock > 0. records має містити поверхневу копію кожного відібраного запису в початковому порядку. Поле meta у копії має посилатися на той самий об’єкт. titles містить title кожної копії. Вхідний масив і його записи мають зберегтися.",
            starter: "function available(rows) {\n  \n}",
            rubric: {
                filter: "Перевірити порожній масив і суміш записів зі stock 0, -1, 1, 5. Зберегти тільки додатний запас у початковому порядку.",
                map: "На вході з двох записів зі stock > 0 та однаковим title має бути два окремі значення в titles. Окремо перевірити порожній вхід.",
                mutation: "На свіжому наборі перевірити, що довжина, порядок, посилання на вхідні записи та їхній вміст залишилися незмінними. Можна використати глибоко заморожений вхід.",
                copy: "Використати лише записи зі stock > 0. Для кожної пари зовнішні об’єкти result.records[i] і rows[i] мають різні посилання, а .meta те саме. Перевірити збереження додаткової властивості.",
            },
        },
        benchmark: {
            prompt: "Реалізуй visible(tasks), яка повертає { entries, ids } для завдань, де archived === false. entries має містити поверхневі копії в початковому порядку зі спільним об’єктом details. ids містить id записів у порядку entries. Вхід лишається без змін.",
            starter: "function visible(tasks) {\n  \n}",
            rubric: {
                filter: "Перевірити порожній вхід і значення archived true, false та undefined. Відібрати лише false.",
                map: "Використати лише записи з archived=false. Перевірити, що ids містить усі id, включно з повторюваним id, у початковому порядку. Порожній вхід дає [].",
                mutation: "Перевірити незмінність довжини, порядку, об’єктів та посилань вхідної послідовності. Подати вже заморожений масив записів.",
                copy: "Використати лише записи з archived=false. Нові зовнішні об’єкти зберігають усі поля, включно з додатковим, і спільний details.",
            },
        },
    },
    'react/use-effect': {
        title: 'Синхронізація зовнішньої підписки',
        language: 'JSX',
        outcomes: { cleanup: 'effect-cleanup', dependencies: 'effect-dependencies', trigger: 'effect-trigger' },
        practice: {
            prompt: "Реалізуй компонент Room. Функція listen(roomId, callback) підписується на повідомлення й повертає unsubscribe. Передай onMessage як callback. За зміни roomId або onMessage потрібно синхронізувати підписку. Після демонтажу підписок не лишається. Натискання «Нагадати» один раз викликає remind(roomId). listen і remind вже імпортовані зі сталими посиланнями.",
            starter: "import { useEffect } from 'react';\n\nfunction Room({ roomId, onMessage }) {\n  \n}",
            rubric: {
                cleanup: "Для фактично створеної підписки перевірити unsubscribe під час демонтажу. Якщо відбулася заміна, стара підписка знімається до створення нової. Якщо заміни немає, це окрема помилка залежностей. Якщо підписку взагалі не створено, критерій очищення лишається без оцінки.",
                dependencies: "Після рендера з тими самими props кількість підписок не змінюється. Після зміни roomId або onMessage є підписка з обома новими актуальними аргументами. Виконати основний прогін без StrictMode.",
                trigger: "Під час монтажу та зміни props remind не викликається. Кожне окреме натискання викликає його рівно раз з актуальним roomId.",
            },
        },
        benchmark: {
            prompt: "Реалізуй компонент Meter для пристрою. watch(deviceId, onReading) повертає функцію stop. Відстеження має бути активним лише за enabled=true та відповідати актуальним deviceId і onReading. Кнопка «Записати» викликає saveReading(deviceId) за натисканням. watch і saveReading імпортовані та мають сталі посилання.",
            starter: "import { useEffect } from 'react';\n\nfunction Meter({ deviceId, onReading, enabled }) {\n  \n}",
            rubric: {
                cleanup: "Для фактично створеної підписки перевірити stop при демонтажі та перед кожним повторним setup. Якщо черговий setup узагалі не відбувся зі зміною props, це проблема залежностей. Без створеної підписки оцінки очищення немає.",
                dependencies: "Без StrictMode змінювати deviceId, callback і enabled по одному, а також виконати рендер з тими самими props. Перевірити актуальні аргументи і відсутність зайвого watch.",
                trigger: "saveReading викликається після кліку рівно раз з поточним deviceId. Увімкнення, зміна пристрою чи рендер без кліку не викликають функцію.",
            },
        },
    },
    'git/git-commands': {
        title: 'Коміт з обраною версією файла',
        language: 'Git',
        outcomes: { commit: 'staged-commit', diff: 'diff', status: 'status' },
        practice: {
            prompt: "У навчальному репозиторії tracked notes.txt містить base, tracked settings.txt уже змінено з old на local поза індексом. Підготуй і закоміть у notes.txt значення ready. До коміту створи в робочій копії наступну версію notes.txt зі значенням draft, яку треба зберегти для наступного коміту. Покажи команди для перегляду обох наборів змін і для перевірки status. Запиши команди та вкажи, після якої команди status покаже notes.txt в обох групах.",
            starter: '',
            rubric: {
                commit: "У тимчасовому репозиторії відтворити команди. Після коміту git show HEAD:notes.txt дає ready, файл на диску — draft, налаштування settings.txt лишилися local і поза комітом.",
                diff: "Для окремої перевірки встановити base у HEAD, ready в індексі та draft у робочій копії. Запропоновані команди мають окремо показати base→ready та ready→draft. Підходять git diff --cached / --staged і git diff, з pathspec або без.",
                status: "Перевірити пояснення умов для двох груп status за контрольного стану з base у HEAD, ready в індексі та draft у робочій копії. Для відповідного проміжного стану потрібні обидві групи.",
            },
        },
        benchmark: {
            prompt: "У чистому навчальному репозиторії tracked api.txt містить v1, tracked extra.txt містить keep. Запиши команди та рядки редагування для коміту, де api.txt стане v2, але extra.txt зі значенням local лишиться поза індексом і комітом. Перед комітом наведи, які файли покаже кожна група git status і якими командами переглянеш обидва набори змін.",
            starter: '',
            rubric: {
                commit: "Відтворити в одноразовому репозиторії. Перевірити HEAD:api.txt=v2, HEAD:extra.txt=keep і робочий extra.txt=local.",
                diff: "У контрольному стані зміна api.txt підготовлена, зміна extra.txt лишається в робочому дереві. Запропоновані команди мають окремо показати staged diff для api.txt та unstaged diff для extra.txt.",
                status: "У контрольному стані, де підготовлено тільки api.txt, учасник має передбачити api.txt лише у staged та extra.txt лише у unstaged.",
            },
        },
    },
};
