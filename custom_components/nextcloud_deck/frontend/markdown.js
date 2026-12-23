// Generated with esbuild from nextcloud-deck-desktop-app/ui/src/markdown.ts (same author).
// HTML is escaped first, so the output never carries markup the card author typed.
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const safeUrl = (u) => {
  const url = u.trim().replace(/&amp;/g, "&");
  return /^(https?:\/\/|mailto:)[^\s<>"]+$/i.test(url) ? url : null;
};
function inline(src) {
  const codes = [];
  let t = src.replace(/`([^`\n]+)`/g, (_, c) => {
    codes.push(`<code>${c}</code>`);
    return `\0${codes.length - 1}\0`;
  });
  const link = (text, url) => {
    const ok = safeUrl(url);
    return ok ? `<a href="${esc(ok)}" rel="noopener noreferrer" data-md-link>${text}</a>` : text;
  };
  t = t.replace(/!\[([^\]\n]*)\]\(([^)\s]+)\)/g, (_, alt, url) => link(alt || url, url));
  t = t.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (_, text, url) => link(text, url));
  t = t.replace(/(^|[\s(])(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)'"])/g, (_, pre, url) => `${pre}${link(url, url)}`);
  t = t.replace(/\*\*([^*\n]+)\*\*|__([^_\n]+)__/g, (_, a, b) => `<strong>${a ?? b}</strong>`);
  t = t.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\*)/g, (_, pre, a) => `${pre}<em>${a}</em>`);
  t = t.replace(/(^|[^_\w])_([^_\n]+)_(?![_\w])/g, (_, pre, a) => `${pre}<em>${a}</em>`);
  t = t.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => codes[Number(i)]);
}
const LIST = /^(\s*)([-*+]|\d+[.)])\s+(?:\[([ xX])\]\s+)?(.*)$/;
function renderList(items) {
  let html = "";
  const stack = [];
  for (const it of items) {
    const tag = it.ordered ? "ol" : "ul";
    while (stack.length && it.indent < stack[stack.length - 1].indent) html += `</li></${stack.pop().tag}>`;
    const top = stack[stack.length - 1];
    if (!top || it.indent > top.indent) {
      html += `<${tag}>`;
      stack.push({ indent: it.indent, tag });
    } else {
      html += "</li>";
    }
    const box = it.task === null ? "" : `<input type="checkbox" data-md-line="${it.line}"${it.task ? " checked" : ""}> `;
    html += `<li${it.task === null ? "" : ' class="task"'}>${box}${inline(it.text)}`;
  }
  while (stack.length) html += `</li></${stack.pop().tag}>`;
  return html;
}
function renderMarkdown(source) {
  const lines = esc(source.replace(/\r\n?/g, "\n")).split("\n");
  let out = "";
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const fence = line.match(/^```\s*([\w+-]*)\s*$/);
    if (fence) {
      const body = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) body.push(lines[i++]);
      i++;
      out += `<pre><code>${body.join("\n")}</code></pre>`;
      continue;
    }
    if (!line.trim()) {
      i++;
      continue;
    }
    const h = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (h) {
      out += `<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`;
      i++;
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      out += "<hr>";
      i++;
      continue;
    }
    if (/^&gt;\s?/.test(line)) {
      const body = [];
      while (i < lines.length && /^&gt;\s?/.test(lines[i])) body.push(lines[i++].replace(/^&gt;\s?/, ""));
      out += `<blockquote>${inline(body.join("<br>"))}</blockquote>`;
      continue;
    }
    if (LIST.test(line)) {
      const items = [];
      while (i < lines.length) {
        const m = lines[i].match(LIST);
        if (!m) break;
        items.push({ indent: m[1].replace(/\t/g, "    ").length, ordered: /\d/.test(m[2]), task: m[3] === void 0 ? null : m[3] !== " ", line: i, text: m[4] });
        i++;
      }
      out += renderList(items);
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|&gt;|\s*([-*+]|\d+[.)])\s)/.test(lines[i])) para.push(lines[i++]);
    if (!para.length) para.push(lines[i++]);
    out += `<p>${inline(para.join("<br>"))}</p>`;
  }
  return out;
}
function toggleTask(source, line) {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const m = lines[line]?.match(/^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\].*)$/);
  if (!m) return source;
  lines[line] = `${m[1]}${m[2] === " " ? "x" : " "}${m[3]}`;
  return lines.join("\n");
}
function wrapSelection(text, start, end, before, after = before, placeholder = "text") {
  const sel = text.slice(start, end);
  if (text.slice(start - before.length, start) === before && text.slice(end, end + after.length) === after && start >= before.length) {
    return { text: text.slice(0, start - before.length) + sel + text.slice(end + after.length), start: start - before.length, end: end - before.length };
  }
  const mid = sel || placeholder;
  return { text: text.slice(0, start) + before + mid + after + text.slice(end), start: start + before.length, end: start + before.length + mid.length };
}
function prefixLines(text, start, end, prefix) {
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const nl = text.indexOf("\n", end);
  const to = nl === -1 ? text.length : nl;
  const lines = text.slice(from, to).split("\n");
  const pre = (n) => typeof prefix === "string" ? prefix : prefix(n);
  const has = lines.every((l, n) => l.startsWith(pre(n)));
  const next = lines.map((l, n) => has ? l.slice(pre(n).length) : pre(n) + l).join("\n");
  return { text: text.slice(0, from) + next + text.slice(to), start: from, end: from + next.length };
}
function continueList(text, caret) {
  const from = text.lastIndexOf("\n", caret - 1) + 1;
  const line = text.slice(from, caret);
  const m = line.match(/^(\s*)([-*+]|(\d+)[.)])\s+(\[[ xX]\]\s+)?(.*)$/);
  if (!m || text.slice(caret).split("\n")[0] !== "") return null;
  if (m[5] === "") {
    return { text: text.slice(0, from) + text.slice(caret), start: from, end: from };
  }
  const marker = m[3] ? `${Number(m[3]) + 1}${m[2].slice(-1)}` : m[2];
  const ins = `
${m[1]}${marker} ${m[4] ? "[ ] " : ""}`;
  return { text: text.slice(0, caret) + ins + text.slice(caret), start: caret + ins.length, end: caret + ins.length };
}
export {
  continueList,
  prefixLines,
  renderMarkdown,
  toggleTask,
  wrapSelection
};
