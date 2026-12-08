// Reviewed semantic labels: repeated skills deliberately share a label.
// Indexes correspond to the five authored questions of each difficulty.
export const skillCatalog = {
    html: {
        basics: ['doctype structure language nesting void', 'doctype root body id class'],
        text: ['structure importance emphasis fragments quotation', 'paragraph headings importance emphasis preformatted'],
        'lists-tables': ['unordered ordered cells span headers', 'unordered ordered cells span headers'],
        forms: ['submission labels types validation choices', 'submission password labels validation select'],
        semantic: ['landmarks sections meaning header-footer headings', 'main nav article section aside'],
        media: ['image video iframe captions picture', 'image video iframe sources captions'],
        head: ['document-metadata viewport favicon opengraph title', 'title charset favicon viewport description'],
        accessibility: ['alt keyboard native-controls headers accessible-name', 'labels keyboard alt headers accessible-name'],
        seo: ['metadata structure canonical alt opengraph', 'title headings description landmarks links'],
    },
    css: {
        'css-basics': ['rule-components inclusion-methods declaration-syntax error-recovery external-stylesheet-link', 'external-stylesheet declaration-block error-recovery cascade-order comments'],
        selectors: ['compound descendants lists structural attributes', 'compound children descendants structural attributes'],
        cascade: ['specificity inherited-properties important-priority inheritance-resolution functional-specificity', 'specificity inheritance important source-order functional-specificity'],
        'box-model': ['content-box border-box collapse outline centering', 'content-box-total border-box-content auto-margin-centering overflow-clipping border-box-margins'],
        units: ['font-relative viewport percentage relative-layout calculation', 'font-relative percentage viewport font-clamp calculation'],
        'colors-backgrounds-borders': ['background border current-color background-size alpha', 'current-color border background-size rounding gradient'],
        typography: ['font-family line-height spacing decoration text-processing', 'line-height text-transform overflow shorthand font-family'],
        display: ['none inline-block visibility contents flow-root', 'none inline-block visibility flex inline-flex'],
        positioning: ['relative absolute sticky stacking fixed', 'absolute relative stacking fixed sticky'],
        flexbox: ['direction wrap gap growth item-controls', 'growth direction distribution wrap order'],
        grid: ['fractions implicit minmax alignment areas', 'repeat lines fractions areas auto-fit'],
        responsive: ['mobile-first ranges fluid-layout media responsive-images', 'background-breakpoint grid-breakpoint fluid-type display-breakpoint compound-media'],
        'transitions-animations': ['transition fill-mode repetition timing reduced-motion', 'duration repetition fill-mode delay direction'],
        'functions-variables': ['variables fallback calculation math-functions scope', 'variables fallback calculation clamp scope'],
    },
    git: {
        'git-basics': ['worktree-index commit-snapshot distributed file-states head', 'distributed index references object-identity head'],
        'git-commands': ['staging status diff commit inspection', 'staging diff commit log unstage'],
        'git-branches': ['references switch fast-forward merge delete', 'branch-pointers merge-result fast-forward safe-delete merge-commit'],
        'git-remotes': ['fetch pull remote tracking push', 'remote fetch pull push clone'],
        'github-workflow': ['flow review protection revisions integration', 'flow drafts protection revisions review'],
        'merge-conflicts': ['conflict-causes resolution-workflow markers complete-or-abort unmerged-state', 'same-line-conflict resolved-status abort independent-files markers-cleanup'],
        'git-undo-history': ['unstage revert soft-reset amend reflog', 'restore unstage soft-reset hard-reset revert'],
        gitignore: ['extension-pattern pattern-syntax untrack-existing path-matches nested-scope', 'tracking precedence local-excludes globstar anchored-patterns'],
        'git-rebase': ['replay interactive resolution published-history control', 'replay resolution abort interactive published-history'],
    },
    react: {
        'react-basics': ['render-commit purity data-flow rerender react-elements', 'render-commit-tree component-tree immutability component-identity declarative-update'],
        components: ['component-contract reuse import-export children-composition component-purity', 'props-output nested-count children-placement nested-definition jsx-component-case'],
        jsx: ['jsx-rules expressions inline-styles comments attributes', 'expression-result fragment-root style-object boolean-prop multiple-expressions'],
        props: ['props-flow children defaults callbacks spread', 'numeric-prop default-value callback-invocation children-rendering spread-values'],
        state: ['state-snapshot updater-queue immutable-array lifted-state state-identity', 'snapshot-updates updater-sequence object-replacement keyed-reset lazy-initializer'],
        events: ['handler-reference propagation prevent-default handler-arguments custom-events', 'bubble-order stop-propagation form-submit deferred-callback eager-call'],
        'conditional-rendering': ['conditional-syntax logical-and null-render zero-guard branch-extraction', 'ternary-result zero-render null-branch element-variable state-position'],
        'lists-keys': ['key-requirements index-risk keyed-fragment list-pipeline identity-reset', 'filtered-count key-placement index-identity key-not-prop fragment-key'],
        forms: ['controlled-input controlled-uncontrolled form-data select-control form-state', 'controlled-output readonly-input checkbox-value submit-behavior formdata-fields'],
        'use-effect': ['effect-dependencies cleanup-lifecycle strict-mode dependency-reduction event-vs-effect', 'cleanup-transition object-dependency listener-cleanup interval-updater effect-loop'],
        'data-fetching': ['response-handling race-prevention async-effect request-state loader-cache', 'http-error stale-response abort-signal loading-timing empty-state'],
        'component-architecture': ['component-boundary single-source composition-context derived-data lift-signals', 'shared-state derived-state controlled-component separation local-state'],
        'context-api': ['provider-scope default-context context-update context-performance context-usecase', 'provider-value nested-provider value-identity context-setter fallback-value'],
        'custom-hooks': ['logic-reuse hook-rules hook-parameters hook-api extraction-signal', 'isolated-state conditional-hook effect-cleanup reactive-dependency public-api'],
        routing: ['route-declaration link-navigation nested-routes route-params programmatic-navigation', 'path-match params-read outlet-placement navigate-call relative-link'],
        performance: ['memo-calculation memo-component measure-first callback-stability lazy-suspense', 'object-prop memo-dependencies function-prop suspense-fallback updater-dependency'],
        'error-handling-architecture': ['boundary-methods uncaught-errors recovery-ui boundary-placement safe-logging', 'render-boundary event-error async-catch retry-action reducer-contract'],
    },
};

// Only reviewed tasks requiring application/transfer qualify; plain recall does not.
const transferTasks = new Set([
    'html/forms/hard/0', 'html/forms/hard/3', 'html/seo/hard/0',
    'html/lists-tables/hard/3', 'html/semantic/hard/4', 'html/media/hard/3',
    'html/head/hard/0', 'html/accessibility/hard/4',
    'css/box-model/hard/1', 'css/box-model/hard/4', 'css/units/hard/3',
    'css/typography/hard/0', 'css/positioning/hard/0', 'css/flexbox/hard/0',
    'css/grid/hard/4', 'css/functions-variables/hard/4', 'css/responsive/hard/2',
    'css/selectors/hard/4', 'css/cascade/hard/2', 'css/colors-backgrounds-borders/hard/0',
    'css/display/hard/1', 'css/transitions-animations/hard/4',
    'git/git-commands/hard/2', 'git/git-branches/hard/0',
    'git/git-remotes/hard/2', 'git/merge-conflicts/hard/3',
    'git/git-undo-history/hard/2', 'git/git-rebase/hard/4',
    'react/components/hard/3', 'react/jsx/hard/4', 'react/props/hard/2',
    'react/events/hard/4', 'react/conditional-rendering/hard/4',
    'react/lists-keys/hard/2', 'react/context-api/hard/3',
    'react/state/hard/1', 'react/state/hard/3', 'react/forms/hard/3', 'react/use-effect/hard/3',
    'react/data-fetching/hard/1', 'react/component-architecture/hard/3',
    'react/custom-hooks/hard/2', 'react/routing/hard/2', 'react/performance/hard/4',
    'react/error-handling-architecture/hard/3',
]);

// Explicit semantic claims, not an assumption that any wrong answer contradicts a right one.
const claims = {
    'html/head/easy/1': { group: 'title-names-tab', options: { 0: true, 1: false, 2: false, 3: false } },
    'html/head/medium/4': { group: 'title-names-tab', options: { 1: true, 2: false, 3: false, 4: false } },
    'html/head/hard/0': { group: 'title-names-tab', options: { 0: true, 1: false, 2: false, 3: false } },
    'css/box-model/medium/1': { group: 'border-box-includes-padding', options: { 0: true, 1: true, 2: false, 3: false, 4: false } },
    'css/box-model/hard/1': { group: 'border-box-includes-padding', options: { 0: true, 1: false, 2: false, 3: false } },
    'css/box-model/hard/4': { group: 'border-box-includes-padding', options: { 0: true, 1: false, 2: false, 3: false } },
    'git/git-commands/medium/0': { group: 'staging-is-not-commit', options: { 0: true, 1: true, 2: false } },
    'git/git-commands/hard/0': { group: 'staging-is-not-commit', options: { 0: true, 1: false } },
    'git/git-commands/hard/2': { group: 'staging-is-not-commit', options: { 0: true, 1: false, 2: false } },
    'react/use-effect/medium/1': { group: 'effect-cleanup', options: { 0: true, 1: true, 2: false, 3: false, 4: false } },
    'react/use-effect/hard/0': { group: 'effect-cleanup', options: { 0: true, 1: false, 2: false, 3: false } },
    'react/use-effect/hard/2': { group: 'effect-cleanup', options: { 0: true, 1: false, 2: false, 3: false } },
};

// Contexts are evidence about the situation, not aliases for a micro-skill.
// Unreviewed questions deliberately share one context and cannot unlock the
// 95–100% band merely by having different skill labels.
const reviewedHardContexts = {
    'html/forms': ['form-submission', 'form-controls', 'label-interaction', 'required-field', 'select-options'],
    'html/lists-tables': ['unordered-list', 'ordered-list', 'table-cells', 'column-span', 'column-header'],
    'html/semantic': ['document-main', 'primary-navigation', 'standalone-article', 'contact-section', 'article-aside'],
    'html/media': ['missing-image-alternative', 'video-controls', 'iframe-title', 'video-source-fallback', 'subtitle-track'],
    'html/head': ['visible-heading-vs-title', 'character-encoding', 'stylesheet-link', 'viewport-meta', 'visible-copy-vs-meta'],
    'html/accessibility': ['labelled-input', 'keyboard-button', 'image-alternative', 'table-column-header', 'named-section'],
    'html/seo': ['cross-page-title', 'heading-hierarchy', 'search-snippet', 'main-landmark', 'descriptive-link'],
    'css/box-model': ['outer-width', 'content-width', 'auto-margins', 'overflow', 'total-width'],
    'css/units': ['card-padding', 'item-width', 'viewport-hero', 'fluid-heading', 'content-width'],
    'css/typography': ['nested-line-height', 'button-case', 'long-text', 'font-shorthand', 'font-fallback'],
    'css/positioning': ['absolute-badge', 'relative-note', 'stacking-order', 'fixed-button', 'sticky-heading'],
    'css/flexbox': ['item-growth', 'row-direction', 'axis-distribution', 'flex-wrap', 'visual-order'],
    'css/grid': ['grid-columns', 'line-span', 'fraction-width', 'named-area', 'responsive-tracks'],
    'css/functions-variables': ['button-color', 'note-fallback', 'panel-calculation', 'fluid-font', 'card-scope'],
    'css/responsive': ['overlapping-background-rules', 'overlapping-grid-rules', 'fluid-type', 'overlapping-display-rules', 'compound-media-scenario'],
    'css/selectors': ['compound-classes', 'direct-child', 'attribute-suffix', 'first-child', 'negated-attribute'],
    'css/cascade': ['id-specificity', 'direct-vs-inherited', 'important-vs-id', 'later-equal-rule', 'inline-vs-id'],
    'css/colors-backgrounds-borders': ['border-current-color', 'border-sides', 'background-repeat-axis', 'border-radius', 'gradient-direction'],
    'css/display': ['hidden-descendants', 'inline-width', 'reserved-hidden-space', 'contents-box', 'inline-block-size'],
    'css/transitions-animations': ['hover-opacity-transition', 'animation-iterations', 'fill-mode', 'transition-delay', 'alternate-direction'],
    'git/git-commands': ['staged-notes', 'working-tree-diff', 'new-commit', 'recent-history', 'unstaged-index'],
    'git/git-branches': ['branch-pointers', 'merge-result', 'fast-forward', 'branch-deletion', 'diverged-merge'],
    'git/git-remotes': ['registered-origin', 'fetched-tracking-branch', 'fast-forward-only-pull', 'published-upstream', 'cloned-origin'],
    'git/merge-conflicts': ['same-line-change', 'staged-resolution', 'aborted-merge', 'independent-files', 'removed-markers'],
    'git/git-undo-history': ['restore-worktree', 'unstage-file', 'reset-head-index', 'revert-commit', 'amend-history'],
    'git/git-rebase': ['replayed-feature', 'conflict-resolution', 'abort-rebase', 'interactive-todo', 'remote-update'],
    'react/components': ['prop-greeting', 'menu-reuse', 'slot-content', 'nested-state-reset', 'component-tag-case'],
    'react/jsx': ['arithmetic-expression', 'adjacent-root-repair', 'inline-style-units', 'boolean-prop', 'object-child-repair'],
    'react/props': ['numeric-prop', 'default-name', 'parent-status-callback', 'card-children', 'spread-user-data'],
    'react/state': ['counter-button', 'counter-button', 'object-replacement', 'keyed-counter', 'lazy-initializer'],
    'react/events': ['bubbling-order', 'stopped-bubbling', 'form-default-prevention', 'deferred-save', 'eager-handler-call'],
    'react/conditional-rendering': ['role-display', 'zero-count-guard', 'idle-notice', 'editor-branch', 'counter-identity'],
    'react/lists-keys': ['active-user-filter', 'row-key-placement', 'inserted-row-state', 'key-vs-id-prop', 'keyed-fragment'],
    'react/forms': ['controlled-text', 'readonly-input', 'checkbox-event', 'form-submit', 'form-data'],
    'react/context-api': ['theme-provider', 'nested-provider', 'value-reference', 'theme-update', 'fallback-user'],
    'react/use-effect': ['connection-cleanup', 'object-dependency', 'listener-cleanup', 'interval-updater', 'effect-loop'],
    'react/data-fetching': ['http-error', 'stale-response', 'abort-request', 'loading-state', 'empty-results'],
    'react/component-architecture': ['shared-selection', 'derived-state', 'controlled-accordion', 'fetch-render-separation', 'local-item-state'],
    'react/custom-hooks': ['separate-counters', 'conditional-hook', 'resize-listener', 'effect-dependency', 'toggle-api'],
    'react/routing': ['about-route', 'post-parameter', 'nested-settings', 'success-navigation', 'relative-user-link'],
    'react/performance': ['object-prop', 'filtered-products', 'callback-prop', 'lazy-chart', 'todo-updater'],
    'react/error-handling-architecture': ['render-fallback', 'event-error', 'async-rejection', 'request-retry', 'unknown-action'],
    'javascript/js-operators': ['operator-precedence', 'coercion-expression', 'pagination-default', 'parenthesized-expression', 'boolean-expression'],
    'javascript/js-conditions': ['score-category', 'switch-case', 'checkout-validation', 'branch-values', 'switch-fallback'],
    'javascript/js-loops': ['accumulated-sum', 'filtered-values', 'iteration-count', 'loop-final-value', 'first-invalid-measurement'],
    'javascript/js-functions': ['function-calls', 'function-result', 'returned-value', 'measurement-transform', 'changed-price'],
    'javascript/js-scope': ['scope-logs', 'next-closure', 'independent-widget-counters', 'saved-functions', 'nested-run'],
    'javascript/js-arrays': ['array-copy', 'splice-result', 'sorted-order', 'cart-total', 'mutated-copy'],
    'javascript/js-objects': ['deleted-property', 'object-setting', 'saved-method', 'page-settings', 'result-object'],
    'javascript/js-string-number': ['list-conversion', 'string-slice', 'replace-result', 'formatted-sum', 'unicode-length'],
    'javascript/js-dom': ['live-and-static-lists', 'child-elements', 'text-content', 'quantity-dataset', 'cloned-node'],
    'javascript/js-events': ['listener-order', 'handler-count', 'event-flags', 'delegated-menu', 'stopped-propagation'],
    'javascript/js-modules': ['shared-binding', 'default-import', 'module-namespace', 'lazy-discount', 'module-cache'],
    'javascript/js-async': ['microtask-order', 'promise-chain', 'async-order', 'ordered-user-results', 'handled-rejection'],
    'javascript/js-api': ['mock-response', 'parsed-json-response', 'search-url', 'constructed-request', 'cloned-response'],
    'javascript/js-errors': ['handled-result', 'nested-error-handlers', 'corrupt-settings', 'async-error-order', 'custom-error'],
    'javascript/js-modern': ['optional-index', 'set-duplicates', 'map-key', 'price-sorting-view', 'nullish-assignment'],
};

import jsData from './jsQuestionData.mjs';
const jsTopics = new Map(jsData.map(topic => [topic.slug, topic]));

export function metadataFor(technology, topic, difficulty, index) {
    const key = `${technology}/${topic}/${difficulty}/${index}`;
    if (technology === 'javascript') {
        const meta = jsTopics.get(topic)?.[difficulty]?.[index]?.[4];
        if (!meta?.skill || !meta.explanation) throw new Error(`Missing reviewed JS metadata: ${key}`);
        const claim = claims[key];
        return {
            microSkill: `${topic}/${meta.skill}`,
            context: `${topic}/${meta.context || (difficulty === 'hard' ? reviewedHardContexts[`${technology}/${topic}`]?.[index] : null) || 'unreviewed'}`,
            transfer: meta.transfer === true,
            consistencyGroupId: claim ? `${topic}/${claim.group}` : null,
            consistencyClaims: claim?.options || {},
        };
    }
    const list = skillCatalog[technology]?.[topic];
    const skill = difficulty === 'easy' ? 'foundation' : list?.[difficulty === 'medium' ? 0 : 1]?.split(' ')[index];
    if (!skill) throw new Error(`Missing reviewed MicroSkill: ${key}`);
    const claim = claims[key];
    return {
        microSkill: `${topic}/${skill}`,
        context: `${topic}/${difficulty === 'hard' ? reviewedHardContexts[`${technology}/${topic}`]?.[index] || 'unreviewed' : 'unreviewed'}`,
        transfer: transferTasks.has(key),
        consistencyGroupId: claim ? `${topic}/${claim.group}` : null,
        consistencyClaims: claim?.options || {},
    };
}
