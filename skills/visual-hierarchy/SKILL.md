---
name: visual-hierarchy
description: 블로그 글에 다이어그램·표·목록을 넣거나 고치거나 검토할 때 사용. 무엇으로 보여 줄지 고르는 기준, 시각적 계층, 부품, 접근성, 검수 절차를 정한다. "그림으로", "표로", "구조도", "한눈에", "읽기 어렵다" 요청이면 트리거.
---

# 시각 자료 가이드

목표는 하나다. **독자가 그림만 보고 5초 안에 요지를 말할 수 있어야 한다.** 예쁜 그림보다 덜 찾고, 덜 기억하고, 덜 추측하게 하는 그림이 좋은 그림이다.

규칙 끝의 [숫자]는 맨 아래 근거 번호다. 번호가 없으면 이 블로그에서 정한 기준이다.

## 1. 그리기 전에: 결론 한 문장

1. 그림이 말할 결론을 한 문장으로 쓴다. 이 문장이 `<figcaption>`이 된다. [6]
2. 문장이 안 나오거나 두 개가 나오면 그리지 않는다. 글로 쓰거나 그림을 나눈다.
3. 그림을 지워도 글이 똑같이 이해되면 넣지 않는다.

- 나쁜 캡션: "시스템 구성도"
- 좋은 캡션: "브라우저 요청은 모두 프록시를 거치고, API 주소로 직접 온 요청은 403으로 막힌다."

## 2. 무엇으로 보여 줄까

독자가 답을 얻으려는 질문으로 고른다.

| 독자의 질문 | 형식 | 부품 |
|---|---|---|
| 어떤 순서로 일어나나 | 흐름도 | `.flow` |
| 무엇이 무엇으로 바뀌었나 | 대응도 | `.pairs` |
| 무엇이 무엇 위에 있나 | 층 | `.stack` |
| 두 경우가 어디서 갈리나 | 나란히 비교 | `.cols` |
| 무엇이 어디에 연결되나, 기간이 어떻게 겹치나 | 구조도·시간표 | `.board` |
| 크기가 얼마나 다른가, 어디서 갈리나 | 막대 | `.bars` |
| 이 글의 결과가 무엇인가 | 큰 숫자 | `.stats` (첫 화면에 한 번) |
| 항목마다 값이 얼마인가 | 표 | 마크다운 표 |
| 무엇무엇이 있나 | 목록 | 마크다운 목록 |

- 항목마다 붙는 정보가 셋 이상이면 표, 하나면 목록이다. [7]
- 정확한 값을 찾아보게 하려면 표, 관계나 순서를 보게 하려면 그림이다.
- 위에서부터 고른다. `.board`는 연결이 갈라지고 합쳐지거나 기간의 길이를 보여 줘야 해서 다른 부품으로 안 될 때만 쓴다. 좌표로 그려서 휴대폰에서 세로로 바뀌지 않기 때문이다.
- 같은 내용을 표와 그림으로 두 번 보여 주지 않는다.

## 3. 다이어그램의 계층

### 눈이 가는 순서를 정한다

1. **핵심 하나**: `.card.key`(파란 카드). 그림에 하나만 둔다. 모두 강조하면 아무것도 강조되지 않는다. [5]
2. **나머지 대상**: `.card`
3. **실패한 지점**: `.card.bad`(빨간 테두리). 실제로 실패하거나 끊긴 곳에만 쓰고, 카드 글에도 실패라고 적는다.
4. **예외·차단**: `.card.dash`(점선). 다른 뜻으로 쓰지 않는다. 모양 하나에 뜻 하나만 준다. [2]

강조할 것이 없으면 `.key`를 쓰지 않는다.

### 글자는 두 단계

- `<small>` 14px: 이것이 무엇인가(역할, 위치)
- `<b>` 16px 굵게: 무엇을 하는가(그림의 내용)
- 굵은 글만 이어 읽어도 이야기가 통해야 한다.
- 카드 하나에 굵은 글 두 줄까지. 설명 문장은 본문에 쓴다.

### 묶기: 가까이 두기가 먼저, 상자는 나중

- 함께 쓰는 정보는 붙여 놓는다. 떨어져 있으면 독자가 이름을 대조하며 찾아야 한다. [1]
- 간격은 관계를 말한다. 카드 안 < 카드 사이 < 묶음 사이 순으로 넓힌다.
- `.zone`은 클라우드·네트워크·권한·기간처럼 실제 경계에만 쓴다. 상자 안에 상자는 두 겹까지.

### 선

- 왼쪽에서 오른쪽, 위에서 아래로 흐르게 한다.
- 선끼리 교차시키지 않는다. 그래프 이해 실험에서 교차가 가장 크게 방해했고, 꺾임과 대칭은 영향이 그보다 작았다. [3]
- 선 하나는 한 방향이다. 양방향 화살표 대신 요청과 응답을 나누거나 중요한 쪽만 그린다. [4]
- `.board`의 선에는 무엇이 오가는지 적는다. "사용", "호출" 대신 "서명 URL", "OIDC"처럼 쓴다. [4] `.flow`처럼 순서가 곧 뜻이면 생략한다.

### 양

- 한 그림에 대상 7개 이하를 목표로 하고 9개를 넘기지 않는다. [2] `.pairs`는 한 줄을 하나로 센다.
- 넘으면 전체 그림 하나와 부분 그림으로 나눈다.
- 한 그림의 정보는 한 문단 분량까지다. [6]

### 하지 않는 것

- 뜻 없는 아이콘·그림자·배경 무늬
- 색만으로 구분하기. 단어, 테두리, 위치가 함께 달라야 한다. [8]
- 범례를 따로 두고 대조하게 하기. 대상 옆에 바로 쓴다.
- 그림에만 있는 내부 이름과 약어

### 큰 숫자 (`.stats`)

이목을 끄는 역할이라 "그림을 지워도 글이 똑같이 이해되면 넣지 않는다"의 예외다. 대신 조건을 지킨다.

- 글마다 한 번, 표지 아래 두 문단 안에만 둔다.
- 셋까지. 숫자나 짧은 말은 `<b>`, 무엇의 값인지는 `<small>`에 쓴다. 측정 조건이 있으면 함께 적는다.
- 위 문단과 캡션에서 같은 숫자를 되풀이하지 않는다. 겹치면 문단을 줄인다.
- 실패나 문제의 값은 `class="bad"`, 결과나 해결은 그대로 둔다.
- 글에 결과 숫자가 없으면 쓰지 않는다. 억지로 만들지 않는다.

### 막대 (`.bars`)

- 길이는 가장 큰 값을 100으로 한 비율이다. 0에서 시작하고 중간을 자르지 않는다.
- 왼쪽 `<span>`에 이름, 오른쪽 `<b>`에 값이나 결과를 적는다. 실패한 막대나 고치기 전의 문제 값은 `class="bad"`다.
- 갈리는 지점이 요지이면 `<li class="cut">`로 경계선을 넣는다. 그림당 하나다.
- 막대로 보여 준 값을 표로 다시 싣지 않는다.

## 4. 표의 계층

- **첫 열은 찾는 열쇠**다. 독자가 찾을 이름을 둔다. 번호만 있는 열은 본문에서 번호로 부를 때만 둔다.
- **행 순서에 뜻**을 준다. 중요도, 시간, 크기 순이고, 없으면 가나다순이다. [7]
- **열은 4개까지**, 칸은 두 줄(약 40자)까지. 휴대폰에서는 글이 긴 열이 두 개만 들어가기도 한다. [10] 넘으면 문장을 본문으로 빼거나 표를 나눈다.
- 글은 왼쪽, 숫자는 오른쪽 정렬(`---:`)이다. 제목 칸은 자기 열과 맞춘다. 가운데 정렬은 쓰지 않는다. [9]
- 단위는 제목 칸에 한 번만 쓴다. 한 열의 소수 자릿수를 맞춘다.
- 모든 행의 값이 같은 열은 지우고 본문에 한 문장으로 쓴다.
- 굵은 글씨는 표 하나에 한 칸까지.
- 표 앞에 무엇을 보라는 표인지 한 문장으로 소개한다. [7]
- 빈칸은 두지 않는다. "없음", "해당 없음"처럼 이유가 드러나게 쓴다.

세로선은 없애고 가로선만 둔다. 줄무늬 배경은 한 실험에서 차이가 거의 없었고, 더 큰 후속 실험에서는 8문항 중 3문항의 정확도가 올랐다. 후속 연구자는 줄무늬를 못 쓰면 행 사이 선을 권했다. [11] 이 블로그의 표는 대부분 짧아서 가로선을 쓴다.

## 5. 접근성: WCAG AAA 대비

| 항목 | 기준 |
|---|---|
| 글자 대비 | 7:1 이상. 큰 글자도 예외로 치지 않는다 [8] |
| 뜻이 있는 선·테두리 | 3:1 이상 [8] |
| 글자 크기 | 14px 이상, `.board`만 13px |
| 휴대폰 | 세로로 다시 배치. `.board`만 가로로 밀기 [8] |

- `.flow` `.pairs` `.stack` `.cols` `.stats` `.bars`는 실제 목록이라 화면 낭독기가 순서대로 읽는다. `role="img"`를 붙이지 않는다.
- `.board`는 좌표 그림이라 `role="img"`와 `aria-label`을 붙인다. `aria-label`에는 연결 관계를 문장으로 풀어 쓴다.
- 색은 `src/styles/diagram.css`의 변수만 쓴다. 밝은 화면과 다크 모드 값이 함께 정해져 있다.

## 6. 부품

포스트 `.md` 안에 그대로 쓴다. **블록 안에 빈 줄을 넣으면 안 된다.** 마크다운이 HTML을 끊는다.

```html
<figure class="diagram">
<ol class="flow">
<li><div class="card"><small>브라우저</small><b>canvas 다시 그리기</b></div><div class="card dash"><small>변환 실패</small><b>전송 중단</b></div></li>
<li><div class="card key"><small>서버</small><b>픽셀만 다시 그리기</b></div></li>
</ol>
<figcaption>결론 한 문장.</figcaption>
</figure>
```

| 부품 | 구조 |
|---|---|
| `.flow` | `ol > li > .card`. 4단계까지. 같은 `li`에 카드를 하나 더하면 그 단계의 곁가지이고, 예외면 `.card.dash` |
| `.pairs` | `ul > li > .card` 두 개. 양쪽 `<small>` 라벨이 같으면 왼쪽에만 쓴다. 첫 `li`는 `class="head"`에 `<span>` 두 개 |
| `.stack` | `ol > li > .card`. `<b>` 이름, `<small>` 설명. 위에서 아래로 의존 |
| `.cols` | `div > section` 두 개. `<strong>` 제목 + `ol > li > .card` |
| `.stats` | `ul > li`에 `<b>`와 `<small>`. 셋까지. 문제의 값은 `li.bad` |
| `.bars` | `ol > li`에 `<span>`과 `<b>`. `style`에는 `--w`(0부터 100)만. 실패나 문제의 값은 `li.bad`, 경계는 `li.cut` |
| `.board` | 폭 1600 좌표. `style`에는 `--x` `--y` `--w` `--h`만. `.zone` `.card` `.note` `svg > path` |

실제 예: [흐름](../../src/data/blog/csap-public-saas-security-fixes.md) · [대응과 구조도](../../src/data/blog/supabase-to-gcp-migration.md) · [층](../../src/data/blog/dds-m-design-system-part2.md) · [비교, 큰 숫자, 막대](../../src/data/blog/ios-safari-http2-first-post-reset.md)

목록에 없는 부품이 필요하면 먼저 사용자에게 묻고, 승인되면 `diagram.css`와 이 표에 함께 추가한다.

## 7. 검수

1. `node skills/visual-hierarchy/check.mjs`를 돌린다. 빈 줄, 캡션 누락, 강조 남용, 대상 수, 없는 부품, 색 대비를 검사한다.
2. PC와 휴대폰 폭, 밝은 화면과 다크 모드에서 눈으로 본다. 글 넘침, 선과 글 겹침, 화살표 방향을 확인한다.
3. 다음에 모두 "예"여야 한다.
   - 5초 보고 캡션과 같은 요지를 말할 수 있나
   - 굵은 글만 읽어도 이야기가 통하나
   - 가장 먼저 눈이 가는 곳이 가장 중요한 것인가
   - 흑백으로 봐도 뜻이 같은가
   - 숫자와 이름이 본문과 같은가
   - 지워도 되는 상자, 선, 단어가 없는가

## 근거

2026년 12월 27일에 확인했다. "간접"은 원문 대신 요약이나 발표 자료로 확인한 것이다.

1. Larkin & Simon(1987), [Why a Diagram is (Sometimes) Worth Ten Thousand Words](https://mechanism.ucsd.edu/bill/teaching/F12/cs200/Readings/larkin.whyadiagramissometimesworth.1987.pdf). 그림의 이점은 함께 쓰는 정보를 모으고 이름 대조를 줄이는 데서 나오며, 아무 그림이나 그런 것은 아니다.
2. Moody(2009), The "Physics" of Notations. 기호와 개념의 일대일 대응, 한 그림에 7±2개. 간접: [워털루대 수업 발표 자료](https://cs.uwaterloo.ca/~jmatlee/Teaching/CS846/Schedule/Jan30/Kevin.pdf)
3. Purchase(1997), [Which Aesthetic Has the Greatest Effect on Human Understanding?](https://link.springer.com/chapter/10.1007/3-540-63938-1_67) 간접: 검색 요약. 추상 그래프 실험이라 구조도에는 참고로 적용한다.
4. C4 model, [Notation](https://c4model.com/diagrams/notation). 실무 지침.
5. Nielsen Norman Group, [Visual Hierarchy in UX](https://www.nngroup.com/articles/visual-hierarchy-ux-definition/). 크기와 대비는 각각 3단계까지. 전문가 지침.
6. Google, [Illustrating](https://developers.google.com/tech-writing/two/illustrations). 캡션 먼저 쓰기, 한 그림에 한 문단 분량. 실무 지침.
7. Google, [Tables](https://developers.google.com/style/tables). 실무 지침.
8. W3C WCAG 2.2: [글자 대비](https://www.w3.org/WAI/WCAG22/Understanding/contrast-enhanced.html) · [그래픽 대비](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html) · [색 사용](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html) · [리플로](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html). 표준.
9. Rutter, [Web Typography: Designing Tables to be Read, Not Looked At](https://alistapart.com/article/web-typography-tables/). 전문가 지침.
10. Nielsen Norman Group, [Mobile Tables](https://www.nngroup.com/articles/mobile-tables/). 전문가 지침.
11. Enders(2008), [첫 실험](https://alistapart.com/article/zebrastripingdoesithelp/) · [후속 실험](https://alistapart.com/article/zebrastripingmoredataforthecase/). 통제 실험.
