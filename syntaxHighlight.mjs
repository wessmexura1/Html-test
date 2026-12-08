const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character]);

const keywords = /^(?:async|await|break|case|catch|class|const|continue|default|delete|do|else|export|extends|finally|for|from|function|if|import|in|instanceof|let|new|of|return|switch|throw|try|typeof|var|void|while|yield|true|false|null|undefined|git)(?![\w$-])/;
const tokenRules = [
    [/^\/\/.*|^#\s.+/, "comment"],
    [/^"(?:\\.|[^"\\])*"|^'(?:\\.|[^'\\])*'|^`(?:\\.|[^`\\])*`/, "string"],
    [/^<\/?[A-Za-z][\w:-]*/, "tag"],
    [/^[A-Za-z_:][\w:-]*(?==)/, "attribute"],
    [/^[.#][\w-]+/, "selector"],
    [keywords, "keyword"],
    [/^--[\w-]+|^@[\w-]+/, "keyword"],
    [/^[A-Za-z_-][\w-]*(?=\s*[:{])/, "attribute"],
    [/^(?:black|white|red|blue|green|gray|grey|transparent|solid|block|flex|grid|none|auto|center)(?![\w-])/, "string"],
    [/^\d+(?:\.\d+)?(?:px|rem|em|vh|vw|%)?(?![\w])/, "number"],
    [/^[{}()[\];:,=<>/+*-]/, "punctuation"],
];

function highlightLine(line, state) {
    let result = "";
    let plain = "";
    let rest = line;
    const flush = () => { result += escapeHtml(plain); plain = ""; };
    const token = (value, type) => {
        flush();
        result += `<span class="code-token-${type}">${escapeHtml(value)}</span>`;
        rest = rest.slice(value.length);
    };
    while (rest) {
        if (state.blockComment) {
            const end = rest.indexOf("*/");
            token(end < 0 ? rest : rest.slice(0, end + 2), "comment");
            if (end < 0) break;
            state.blockComment = false;
            continue;
        }
        if (rest.startsWith("/*")) {
            const end = rest.indexOf("*/", 2);
            token(end < 0 ? rest : rest.slice(0, end + 2), "comment");
            state.blockComment = end < 0;
            continue;
        }
        if (rest.startsWith("<!--")) {
            const end = rest.indexOf("-->", 4);
            token(end < 0 ? rest : rest.slice(0, end + 3), "comment");
            continue;
        }
        const rule = tokenRules.find(([pattern]) => pattern.test(rest));
        if (rule) {
            token(rest.match(rule[0])[0], rule[1]);
        } else {
            plain += rest[0];
            rest = rest.slice(1);
        }
    }
    flush();
    return result || "&nbsp;";
}

export function renderHighlightedCode(source) {
    const state = { blockComment: false };
    return String(source).replace(/\r\n?/g, "\n").split("\n").map((line, index) =>
        `<span class="code-line"><span class="code-line-number" aria-hidden="true">${index + 1}</span><span class="code-line-text">${highlightLine(line, state)}</span></span>`,
    ).join("");
}
