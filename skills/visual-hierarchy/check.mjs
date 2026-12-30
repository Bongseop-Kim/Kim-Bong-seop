// 본문 다이어그램과 글 규칙 검사. 사용: node skills/visual-hierarchy/check.mjs
import { existsSync, readFileSync, readdirSync } from "node:fs";

const root = new URL("../../", import.meta.url);
const read = p => readFileSync(new URL(p, root), "utf8");
const errors = [];

const parts = ["diagram", "flow", "pairs", "stack", "cols", "head", "scroll", "board", "zone", "card", "note", "key", "dash", "bad", "stats", "bars", "cut"];
// 공개 저장소에 적을 수 없는 이름은 커밋하지 않는 파일에서 읽는다. 한 줄에 하나
const names = existsSync(new URL("notes/private-names.txt", root)) ? read("notes/private-names.txt").split("\n").filter(Boolean) : [];
let count = 0;
for (const name of readdirSync(new URL("src/data/blog/", root)).filter(f => f.endsWith(".md"))) {
  const md = read(`src/data/blog/${name}`);
  const post = msg => errors.push(`${name} ${msg}`);
  for (const n of names) if (md.toLowerCase().includes(n.toLowerCase())) post(`공개하지 않는 이름: ${n}`);
  if ((md.match(/^description: (.*)$/m)?.[1].length ?? 0) > 120) post("description이 120자를 넘는다");
  const text = md.replace(/^---[\s\S]*?^---$/m, "").replace(/^```[\s\S]*?^```$/gm, "");
  const heads = [...text.matchAll(/^(#{2,3}) (.*)$/gm)];
  if (heads.some(h => /택하지 않은|선택하지 않은/.test(h[2]))) post("\"택하지 않은 방식\" 절은 두지 않는다");
  if (/1{3}/.test(heads.filter(h => h[1] === "##").map(h => +/다$/.test(h[2])).join(""))) post("\"~다\"로 끝나는 H2가 세 개 이어진다");
  const gap = Math.max(...text.replace(/^\|.*$/gm, "").split(/<figure[\s\S]*?<\/figure>|!\[[^\]]*\]\([^)]*\)/).map(t => t.replace(/\]\([^)]*\)|\s/g, "").length));
  if (gap > 1500) post(`그림 없이 글이 ${gap}자 이어진다. 1,500자를 넘기지 않는다`);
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
    if (html.includes('class="stats"')) {
      if (md.indexOf('class="stats"') !== md.lastIndexOf('class="stats"')) fail("큰 숫자(.stats)는 글마다 한 번");
      if ((html.match(/<li/g) ?? []).length > 3) fail("큰 숫자(.stats)는 셋까지");
    }
    if (html.includes('class="bars"') && (html.match(/<li(?! class="cut")/g) ?? []).length !== (html.match(/--w:/g) ?? []).length) fail("막대(.bars)마다 --w가 필요하다");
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
    ["on-key", "key", 7], ["on-key-mute", "key", 7], ["key", "bg", 7], ["bad", "bg", 7], ["bad", "card", 7], ["line", "bg", 3], ["line", "zone", 3],
  ];
  for (const [f, b, min] of need) {
    const r = ratio(t[f], t[b]);
    if (!(r >= min)) errors.push(`${i ? "다크" : "밝은"} 화면 ${f}/${b} 대비 ${r.toFixed(2)} < ${min}`);
  }
});

if (errors.length) { process.stderr.write(errors.join("\n") + "\n"); process.exit(1); }
process.stdout.write(`다이어그램 ${count}개, 색 대비 통과\n`);
