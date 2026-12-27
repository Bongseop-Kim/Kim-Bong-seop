// 본문 다이어그램 검사. 사용: node skills/visual-hierarchy/check.mjs
import { readFileSync, readdirSync } from "node:fs";

const root = new URL("../../", import.meta.url);
const read = p => readFileSync(new URL(p, root), "utf8");
const errors = [];

const parts = ["diagram", "flow", "pairs", "stack", "cols", "head", "scroll", "board", "zone", "card", "note", "key", "dash"];
let count = 0;
for (const name of readdirSync(new URL("src/data/blog/", root)).filter(f => f.endsWith(".md"))) {
  const md = read(`src/data/blog/${name}`);
  for (const m of md.matchAll(/^<(\w+) class="diagram">[\s\S]*?(?:^<\/\1>|(?![\s\S]))/gm)) {
    count++;
    const [html, tag] = m;
    const fail = msg => errors.push(`${name}:${md.slice(0, m.index).split("\n").length} ${msg}`);
    if (tag !== "figure" || !html.endsWith("</figure>")) { fail("<figure class=\"diagram\">로 열고 닫아야 한다"); continue; }
    if (/\n\s*\n/.test(html)) fail("블록 안에 빈 줄이 있다");
    if (!/<figcaption>[^<]{10,}/.test(html)) fail("결론을 쓴 figcaption이 없다");
    for (const [, c] of html.matchAll(/class="([^"]*)"/g))
      for (const x of c.split(/\s+/)) if (!parts.includes(x)) fail(`없는 부품: ${x}`);
    for (const [, s] of html.matchAll(/style="([^"]*)"/g))
      if (!/^(\s*--[xywh]:\s*[\d.]+;?)+\s*$/.test(s)) fail(`style에는 --x --y --w --h만: ${s}`);
    if ((html.match(/class="card key"/g) ?? []).length > 1) fail("강조(.key)는 그림당 하나");
    const cards = (html.match(/class="card/g) ?? []).length;
    const items = html.includes('class="pairs"') ? cards / 2 : cards;
    if (items > 9) fail(`대상이 ${items}개다. 9개를 넘으면 나눈다`);
    if (html.includes('class="board"') && !/role="img" aria-label="[^"]{20,}"/.test(html)) fail(".board에 role=\"img\"와 aria-label이 필요하다");
  }
}

const lum = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255)
  .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const themes = [...read("src/styles/diagram.css").matchAll(/\{([^{}]*--d-ink:[^{}]*)\}/g)]
  .map(m => Object.fromEntries([...m[1].matchAll(/--d-([\w-]+):\s*(#[0-9a-f]{6})/gi)].map(x => [x[1], x[2]])));
if (themes.length !== 2) errors.push("diagram.css에서 밝은 화면·다크 모드 색을 찾지 못했다");
themes.forEach((t, i) => {
  const need = [
    ...["bg", "zone", "card"].flatMap(b => [["ink", b, 7], ["mute", b, 7]]),
    ["on-ink", "ink", 7], ["on-ink-mute", "ink", 7], ["line", "bg", 3], ["line", "zone", 3],
  ];
  for (const [f, b, min] of need) {
    const r = ratio(t[f], t[b]);
    if (!(r >= min)) errors.push(`${i ? "다크" : "밝은"} 화면 ${f}/${b} 대비 ${r.toFixed(2)} < ${min}`);
  }
});

if (errors.length) { process.stderr.write(errors.join("\n") + "\n"); process.exit(1); }
process.stdout.write(`다이어그램 ${count}개, 색 대비 통과\n`);
