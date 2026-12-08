import assert from "node:assert/strict";
import test from "node:test";
import { renderHighlightedCode } from "../syntaxHighlight.mjs";

test("code highlighting escapes source markup and preserves every line", () => {
    const rendered = renderHighlightedCode('<img src="x" onerror="alert(1)">\n\nconst value = 2;');
    assert.equal((rendered.match(/class="code-line"/g) || []).length, 3);
    assert.ok(rendered.includes("&lt;img"));
    assert.ok(!rendered.includes("<img"));
    assert.ok(rendered.includes('class="code-token-tag"'));
    assert.ok(rendered.includes('class="code-token-string"'));
    assert.ok(rendered.includes('class="code-token-keyword"'));
});

test("CSS declarations and multiline comments have distinct tokens", () => {
    const rendered = renderHighlightedCode("/* note\ncontinued */\n.card { color: red; }");
    assert.ok(rendered.includes('class="code-token-comment"'));
    assert.ok(rendered.includes('class="code-token-selector"'));
    assert.ok(rendered.includes('class="code-token-attribute"'));
});
