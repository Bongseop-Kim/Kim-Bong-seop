---
author: Kim Bongsub
pubDatetime: 2026-10-07T01:00:00Z
title: "디자인 시스템 규칙 위반 308건을 0건으로 — 문서 규칙을 lint와 hook으로"
slug: dds-m-rules-lint-agents
featured: false
draft: false
ogImage: ../../assets/images/blog/dds-m-rules-lint-agents/cover.png
tags:
  - react-native
  - design-system
  - claude-code
  - architecture
description: AI 에이전트가 쓰는 화면 코드에서 문서로만 둔 디자인 시스템 규칙이 샜다. 기계로 판정할 수 있는 규칙을 lint와 hook으로 옮겨, 동결한 위반 308건을 0건으로 줄였다.
---

![문서의 규칙을 lint와 hook으로: AGENTS.md의 규칙이 lint와 hook을 거쳐 화면 코드 검사로 이어지는 흐름](../../assets/images/blog/dds-m-rules-lint-agents/cover.png)

업무용 SaaS 모바일 앱의 화면 코드는 상당 부분 AI 에이전트가 쓴다. 색과 간격은 디자인 시스템 컴포넌트의 prop에 토큰으로 넘기고 `style`은 예외로만 쓴다는 규칙이 문서에 있었다. 2026년 10월 2일에 측정해 보니 화면 코드에는 이 규칙을 벗어난 스타일 객체가 많았다.

이런 코드를 잡는 lint 규칙을 만들어 켜고, 이미 있던 위반은 동결한 뒤 모양별로 줄였다.

<figure class="diagram">
<ol class="bars">
<li style="--w:100"><span>처음 동결</span><b>308건</b></li>
<li style="--w:35.4"><span>간격·색</span><b>109건</b></li>
<li style="--w:18.2"><span>카드</span><b>56건</b></li>
<li style="--w:0"><span>나머지</span><b>0건</b></li>
</ol>
<figcaption>모양이 같은 것부터 세 단계로 정리했다. 이 0건에는 고친 코드만이 아니라 규칙에서 뺀 19건과 예외로 남긴 코드도 들어 있다.</figcaption>
</figure>

디자인 시스템의 이름은 dds-m이다. 색은 `fg.*`(글자), `bg.*`(면), `stroke.*`(선) 역할 토큰으로, 간격은 `x4` 같은 `x` 스케일로 쓴다. 레이아웃은 `Box`, `VStack` 같은 프리미티브에 토큰 이름을 prop으로 넘겨 조립한다. 토큰 문법을 이렇게 정한 이유는 [1부: 디자인 시스템을 다시 만든 이유](/posts/dds-m-token-grammar-package-boundary)에, 코드를 어디까지 재사용했는지는 [3부: 재사용의 경계](/posts/dds-m-reuse-boundary)에 있다.

## 규칙이 샌 곳: 프리미티브 밖의 스타일 객체

dds-m의 컴포넌트 폴더에는 raw hex(`#2A4CDF`처럼 직접 쓴 색)와 숫자 padding이 한 건도 없었다. 앱의 `src/`를 재니 결과가 달랐다.

| `src/`에서 찾은 것 | 측정값 |
|---|---|
| `theme` 값으로 스타일 객체를 만드는 코드 | 65개 파일, 387줄 |
| 스타일 객체를 돌려주는 `useXxxStyles()` | 14개 파일 |
| raw hex | 7개 파일, 31건 |
| 숫자 간격 prop(`p={16}`) | 0건 |

숫자 간격 prop이 0건이라는 것은 프리미티브를 쓰는 곳에서는 규칙이 지켜졌다는 뜻이었다. 새는 곳은 그 밖이었다. 가장 많았던 모양은 이렇다.

```tsx
// 단순화한 예: 토큰 값을 쓰지만 프리미티브를 거치지 않는다
function useStyles() {
  const { theme } = useDds();
  return {
    card: {
      borderColor: theme.color.stroke.neutral,
      paddingHorizontal: theme.dimension.x.x4,
    },
  };
}
```

토큰을 썼으니 색이 틀리지는 않는다. 성능 문제도 아니다. [RN 0.86.3의 `StyleSheet.create`](https://github.com/facebook/react-native/blob/v0.86.3/packages/react-native/Libraries/StyleSheet/StyleSheetExports.js)는 개발 모드에서 객체를 freeze한 뒤 그대로 돌려주고, React Compiler는 `use*` 훅 안의 계산도 메모한다. [Ignite의 스타일 문서](https://github.com/infinitered/ignite/blob/master/docs/concept/Styling.md)는 theme을 받는 함수로 스타일을 만드는 방식을 권장한다.

문제는 두 가지였다. 같은 카드 모양이 화면마다 따로 정의돼서, 그 모양이 dds-m에 빠진 컴포넌트인지 알 수 없었다. 그리고 이 코드가 다음 화면을 쓰는 에이전트의 예시가 됐다.

문서에는 "시각값은 토큰만", "`style`은 네이티브 상호운용 탈출구"라는 규칙이 있었지만 이 경로를 막지 못했다. 예전 디자인 시스템을 쓸 때는 `StyleSheet.create`를 금지하는 lint 규칙이 있었다. 그 시스템을 지우면서 규칙도 함께 지웠고, 대신할 규칙을 두지 않았다.

## 에이전트에게 규칙이 닿는 두 경로: 문서와 검사

에이전트는 작업 전에 `AGENTS.md`를 읽고, 작업 후에 `typecheck`, `lint`, `test`의 출력을 읽고 고친다. 두 경로에 맞는 규칙이 다르다.

<figure class="diagram">
<div class="cols">
<section><strong>문서: 판단이 필요한 규칙</strong>
<ol>
<li><div class="card"><small>어떤 컴포넌트를 쓸까</small><b>ChipSelect vs SinglePicker</b></div></li>
<li><div class="card"><small>어떤 색 역할을 쓸까</small><b>fg.neutralMuted vs 새 역할</b></div></li>
</ol>
</section>
<section><strong>검사: 기계로 판정하는 규칙</strong>
<ol>
<li><div class="card"><small>색을 직접 썼나</small><b>hex 금지</b></div></li>
<li><div class="card"><small>토큰을 prop으로 넘겼나</small><b>스타일 객체에 theme 값 금지</b></div></li>
</ol>
</section>
</div>
<figcaption>고르는 일은 문서로, 맞고 틀림이 분명한 규칙은 검사로 에이전트에게 전달한다.</figcaption>
</figure>

기계로 판정할 수 있는 규칙을 문서에만 두면, 에이전트는 문서를 읽고도 주변 코드의 `useStyles()`를 따라 쓴다. 주변 코드가 문서보다 가까운 예시이기 때문이다.

문서가 읽힌다는 보장도 없었다. 이 저장소에서 Claude Code가 자동으로 읽는 파일은 루트 `CLAUDE.md`와 그 안에서 불러오는 `AGENTS.md`뿐이었다. dds-m의 규칙 문서는 "UI 작업 전 읽는다"는 루트 문서의 지시를 에이전트가 따를 때만 읽혔다. Claude Code 문서도 [지침 파일은 강제 설정이 아니라 맥락](https://code.claude.com/docs/en/memory)이라고 설명하고, 모델의 선택에 맡기지 않고 항상 실행할 일에는 [hook](https://code.claude.com/docs/en/hooks-guide)을 쓰라고 안내한다.

그래서 화면 파일을 읽을 때와 고친 직후에 장치를 하나씩 뒀다.

<figure class="diagram">
<ol class="flow">
<li><div class="card"><small>화면 파일을 읽을 때</small><b>rule이 dds-m 규칙을 불러온다</b></div></li>
<li><div class="card key"><small>화면 파일을 고친 직후</small><b>hook이 그 파일만 lint한다</b></div></li>
<li><div class="card"><small>lint가 실패하면</small><b>에이전트가 결과를 받는다</b></div></li>
</ol>
<figcaption>규칙은 화면 파일을 읽을 때 함께 들어오고, 어기면 고친 직후에 lint 결과가 돌아온다.</figcaption>
</figure>

rule은 `.claude/rules/dds-m-ui.md` 파일이다. [`paths`에 경로를 지정하면](https://code.claude.com/docs/en/memory#path-specific-rules) 그 경로의 파일을 다룰 때만 불러온다. 우리는 `src/**/*.tsx`와 `packages/dds-m/**`를 지정했다. 여기에 dds-m 규칙과 정답으로 삼을 예시 파일을 적었다. hook은 Edit와 Write 도구가 끝난 뒤 실행되는 [PostToolUse hook](https://code.claude.com/docs/en/hooks#posttooluse)이다.

```sh
#!/bin/sh
# 단순화한 예: 방금 고친 .tsx 파일만 검사한다
file=$(jq -r '.tool_input.file_path // empty')
case "$file" in *.tsx) ;; *) exit 0 ;; esac

# exit 2로 끝내면 stderr가 에이전트에게 전달된다
npx eslint "$file" >&2 || exit 2
```

에이전트는 이 출력을 보고 코드를 고치므로 lint 메시지에 고치는 방법을 적었다. "hex 금지"보다 "시맨틱 토큰(fg/bg/stroke)을 쓰고, 맞는 역할이 없으면 토큰 추가를 제안한다"가 다음 행동을 정한다.

## 기존 위반은 동결하고 새 위반만 막는 lint 규칙

스타일 객체에 `theme` 값을 바로 넣는 코드는 로컬 규칙 `dds/prefer-style-props`로 잡았다. `useStyles()`라는 패턴 자체는 금지하지 않았다. 성능 근거가 없고 Ignite도 권장하는 방식이기 때문이다. 대신 값이 토큰 접근 그 자체인 속성만 잡았다.

```js
// 단순화한 예
const GROUPS = new Set(["dimension", "color", "radius"]);

export default {
  meta: { messages: { useProp: "Box, VStack의 prop에 토큰 이름을 넘긴다" } },
  create: context => ({
    "Property > MemberExpression.value"(node) {
      let base = node; // theme.color.stroke.neutral → theme.color
      while (base.object.type === "MemberExpression") base = base.object;
      if (base.object.name === "theme" && GROUPS.has(base.property.name))
        context.report({ node, messageId: "useProp" });
    },
  }),
};
```

`insets.bottom + theme...`처럼 계산이 섞인 값과 SVG `fill` 같은 JSX 속성은 대상이 아니다. 규칙은 `src/pages`, `src/widgets`, `src/features`에 켰고, 43개 파일에서 308건이 나왔다. 앞의 표에 있는 65개 파일, 387줄은 `src/` 전체에서 `theme`을 쓴 줄을 센 값이라 범위와 세는 기준이 모두 다르다.

규칙은 처음부터 `error`로 켜고 308건은 [ESLint bulk suppressions](https://eslint.org/docs/latest/use/suppressions)로 동결했다. 기존 위반을 파일과 규칙별 개수로 `eslint-suppressions.json`에 적어 두는 기능이다. 적힌 개수보다 늘면 lint가 실패한다. [Notion의 ratchet](https://www.notion.com/blog/how-we-evolved-our-code-notions-ratcheting-system-using-custom-eslint-rules)과 같은 방식이다. 경고로 시작하지 않은 것은 이 기능이 `error` 규칙에만 적용되고, 경고 기간에는 새 위반이 막히지 않기 때문이다.

```sh
npx eslint . --suppress-rule dds/prefer-style-props   # 지금 있는 위반을 동결
npx eslint . --prune-suppressions                     # 고친 만큼 개수를 줄임
```

raw hex는 다른 규칙으로 막았고 308건에 들어 있지 않다. 남아 있던 hex는 대부분 이유가 있었다. 결재 문서의 HTML 템플릿, 표준 규격이 정한 도표 색, 테마를 주입하는 `DdsProvider` 바깥에서 그리는 오류 화면이 그 예다. 이런 파일에는 사유를 적고 `eslint-disable`을 달았다. HTML 템플릿은 hex가 많아 파일 단위로 껐고, 그 대가로 새 hex가 들어와도 규칙이 막지 못한다.

## 0건에 들어 있는 것: 고친 코드, 규칙에서 뺀 19건, 예외

동결한 308건을 모양별로 나눴다. 카드만 컴포넌트 API를 사람이 정해야 했고, 나머지는 기계적으로 옮길 수 있는 모양이었다.

| 모양 | 건수 | 옮길 곳 |
|---|---:|---|
| 패딩·`gap` 조합 | 98 | `VStack`, `HStack`, `Box`의 `p*`, `gap` |
| 카드·패널 | 71 | `ItemCard`로 덮이는지 사람이 확인 |
| `gap` 단독 | 58 | `VStack`의 `gap` |
| 배경·라운드 단독 | 32 | `Box`의 `bg`, `borderRadius` |
| 구분선·테두리 | 22 | `Box`의 `borderBottomWidth`, `borderColor` |
| `margin` 단독 | 15 | 부모의 `gap`이나 `mt`, `mb` |
| 텍스트 색 단독 | 12 | `Text`의 `color` |

기계적으로 옮길 수 있는 모양부터 옮기고, 하나를 끝낼 때마다 동결 개수를 줄였다. 옮기는 김에 쓰지 않는 스타일도 지웠다. 여기까지 199건이 줄어 109건이 남았다. 카드 71건 말고 다른 모양도 남아 있었다.

```tsx
// 단순화한 예: 고치기 전
<View style={{ gap: theme.dimension.x.x4 }}>{children}</View>

// 고친 뒤
<VStack gap="x4">{children}</VStack>
```

다음은 카드였다. 문서 편집 화면의 카드 두 종류를 dds-m의 `ItemCard`로 바꿨다. 정보 패널처럼 제목과 본문 구조가 아니고 테두리 색도 다른 곳은 `ItemCard`에 맞추지 않고 prop으로 옮겼다. `ItemCard`로 바꾼 카드는 화면이 달라졌다. 헤더에 회색 배경이 생기고 테두리가 옅어졌다. 여기까지 56건이 남았고, 이 56건은 세 갈래로 처리했다.

<figure class="diagram">
<ul class="pairs">
<li class="head"><span>마지막 56건</span><span>0건이 된 방법</span></li>
<li><div class="card"><small>19건</small><b>스크롤 내용 컨테이너 스타일</b></div><div class="card dash"><small>고치지 않음</small><b>규칙 대상에서 뺐다</b></div></li>
<li><div class="card"><small>나머지 37건 중</small><b>옮길 수 있는 스타일</b></div><div class="card key"><small>고침</small><b>prop으로 옮겼다</b></div></li>
<li><div class="card"><small>나머지 37건 중</small><b>스크롤·이미지·웹뷰의 style</b></div><div class="card dash"><small>고치지 않음</small><b>사유를 적고 예외로 남겼다</b></div></li>
</ul>
<figcaption>마지막 56건 중 19건은 규칙에서 뺐고, 나머지 37건은 prop으로 옮기거나 예외로 남겼다.</figcaption>
</figure>

19건은 인라인 `contentContainerStyle`과 `columnWrapperStyle`이었다. 스크롤 컴포넌트가 안쪽 컨테이너에 넘기는 네이티브 prop이라 `Box`나 `VStack`의 prop으로 옮길 수 없다. 그래서 규칙이 이 두 속성 안을 잡지 않게 했다. ScrollView, ExpoImage, WebView의 `style`처럼 옮길 수 없는 곳에는 사유를 단 `eslint-disable-next-line`을 남겼다.

`eslint-suppressions.json`은 `{}`가 됐다. 동결된 위반이 없다는 뜻이고, 스타일 객체에 `theme` 값을 쓰는 코드가 하나도 없다는 뜻은 아니다. 동결 장치는 그대로 두고, 새 규칙을 켤 때 `--suppress-rule`로 다시 쓴다.

## 문서에 남긴 판단: 테스트는 목록 누락만

컴포넌트를 고르는 판단은 여전히 문서에 있다. dds-m의 `AGENTS.md`에는 컴포넌트마다 쓰는 상황과 피할 상황을 적은 색인 표가 있다. 색인에 없는 컴포넌트는 에이전트가 찾지 못하고, 찾지 못한 컴포넌트는 앱 쪽에서 다시 구현된다.

쓰는 상황은 사람이 정하는 판단이라 코드에서 생성할 수 없다. 그래서 누락만 검사한다. `agents-index.test.ts`가 패키지의 공개 export와 색인 표의 첫 열을 양방향으로 대조한다. `DdsProvider`처럼 앱이 직접 고르지 않는 export는 테스트 안의 목록으로 뺐다. 토큰에는 쓰지 않는 시맨틱 색이 있으면 실패하는 `check:tokens`를 만들었다.

색인을 조회하는 MCP 서버는 두지 않았다. [Atlassian이 로그인 화면 만들기로 비교한 결과](https://www.atlassian.com/blog/how-we-build/atlassians-design-md-is-here-what-we-learned-testing-portable-design-context-in-practice)에서 에이전트가 쓸 수 있던 디자인 시스템 맥락은 MCP 서버와 Skill이 각각 약 80%, 요약을 파일 하나에 담은 DESIGN.md가 약 30%였다. DESIGN.md를 쓴 쪽은 기존 컴포넌트 대신 새로 만드는 경향이 있었다. Atlassian은 이 수치를 결론으로 보지 말라고 덧붙였다. 쓸 수 있던 맥락의 비율은 MCP 서버와 Skill이 같았고, 우리가 둔 rule도 화면 파일을 다룰 때만 규칙을 불러오므로 조회 서버를 따로 만들지 않았다.

## 정리: 판정할 수 있는 규칙만 lint로

프리미티브의 prop은 토큰 이름을 자동완성으로 보여 줬고, 프리미티브 밖의 스타일 객체에는 문서만 있었다. 측정 결과는 그 차이를 그대로 보여 줬다. 그래서 기계로 판정할 수 있는 규칙은 lint로 옮기고, 판단이 필요한 규칙만 문서에 남겼다.

규칙이 lint와 타입에 있으면 dds-m을 다른 프로젝트로 가져갈 때 규칙도 함께 간다. 무엇을 가져가게 하고 무엇을 앱에 남겼는지는 [3부](/posts/dds-m-reuse-boundary)에서 다룬다.
