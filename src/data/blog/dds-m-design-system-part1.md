---
author: Kim Bongsub
pubDatetime: 2026-10-07T00:00:00Z
title: "React Native 디자인 시스템을 다시 만든 이유 — 토큰 이름과 prop을 같은 문법으로"
slug: dds-m-token-grammar-package-boundary
featured: false
draft: false
ogImage: ../../assets/images/blog/dds-m-token-grammar-package-boundary/cover.png
tags:
  - react-native
  - design-system
  - architecture
description: 평면 토큰에는 역할 규칙을 얹을 수 없어 React Native 디자인 시스템을 새로 만들었다. 토큰 이름과 prop을 한 문법으로 묶고, 레거시를 동결한 채 277개 파일을 화면 단위로 옮겼다.
---

![디자인 시스템을 다시 만든 이유: 팔레트에서 시맨틱 토큰 bg.brandSolid를 거쳐 Box로 이어지는 흐름](../../assets/images/blog/dds-m-token-grammar-package-boundary/cover.png)

업무용 SaaS 모바일 앱의 디자인 시스템을 2026년 7월에 처음부터 다시 만들었다. 새 패키지의 이름은 dds-m이다. 색은 역할로, 간격은 정해진 단계로만 고르게 하고 싶었는데, 이 규칙은 **토큰 이름과 컴포넌트 prop이 같은 문법을 따를 때만** 강제할 수 있다. 레거시 토큰은 `textPrimary` 같은 평면 이름이었고, 스타일은 토큰을 꺼내 따로 만들었다.

<figure class="diagram">
<ul class="stats">
<li><b>277 → 0</b><small>레거시 UI 패키지를 import하던 파일 수</small></li>
<li><b>5일</b><small>7월 10일 첫 커밋부터 7월 15일 레거시 삭제까지</small></li>
<li><b>17,924줄</b><small>이때 지운 레거시 코드, 222개 파일</small></li>
</ul>
<figcaption>레거시에는 버그 수정만 허용하고, 화면 단위로 새 패키지에 옮겼다.</figcaption>
</figure>

이 글은 왜 고쳐 쓰지 않고 새로 만들었는지, 이름의 문법을 어떻게 정했는지, 레거시를 어떤 순서로 걷어 냈는지를 다룬다. 이 규칙이 화면 코드에서 얼마나 지켜졌고 lint와 AI 에이전트 hook으로 어떻게 강제했는지는 [2부](/posts/dds-m-rules-lint-agents)에 썼다.

## 평면 토큰에는 왜 역할 규칙을 얹을 수 없었나

레거시 `@dds-m/ui`의 색 토큰은 `textPrimary`, `surfaceDefault`, `actionPrimary`, `badge*`, `homeQr*` 같은 60여 개 키가 한 객체에 나란히 있었다. 간격은 `spacing[4]`로 꺼냈고, 스타일은 `createThemedStyles`로 `StyleSheet`를 만들었다.

지키고 싶었던 규칙은 당근의 디자인 시스템 [SEED](https://seed-design.io/updates/how-seed-evolved)를 참고했다. 색은 역할(`fg.*`, `bg.*`, `stroke.*`)로 고르고, 간격은 `x`, 라운드는 `r` 스케일에서 고른다. 텍스트는 미리 정한 글자 스타일인 `textStyle`로만 지정한다. 맞는 토큰이 없으면 임의 값을 쓰지 않고 멈춘다.

<figure class="diagram">
<ul class="pairs">
<li class="head"><span>레거시</span><span>dds-m</span></li>
<li><div class="card"><small>글자색</small><b>textPrimary</b></div><div class="card"><small>color prop의 값</small><b>fg.neutral</b></div></li>
<li><div class="card"><small>간격</small><b>spacing[4]</b></div><div class="card"><small>gap prop의 값</small><b>x4</b></div></li>
<li><div class="card"><small>토큰을 쓰는 곳</small><b>따로 만든 스타일</b></div><div class="card key"><b>컴포넌트의 prop</b></div></li>
</ul>
<figcaption>레거시에서는 토큰을 꺼내 스타일을 따로 만들었고, dds-m에서는 토큰 이름을 prop에 바로 적는다.</figcaption>
</figure>

`textPrimary`에 별칭을 붙이거나 `createThemedStyles` 안에서 새 이름을 쓰게 하는 방법으로는 부족했다. 같은 화면에 옛 문법이 계속 남기 때문이다.

레거시 패키지의 이름을 바꿔 합치는 계획도 검토했다. 하지만 레거시를 import하던 277개 파일은 어차피 새 문법으로 다시 써야 했고, 이름을 바꾸는 작업은 그대로 버려질 상황이었다. 그래서 합치지 않고 새 패키지 `@dds-m`을 만들었다. 외부 UI 킷을 쓰지 않은 건 토큰 이름과 문구 규칙까지 사내 기준으로 강제해야 했기 때문이다.

## 토큰을 팔레트와 시맨틱 두 계층으로

팔레트는 `#2A4CDF` 같은 색 값에 이름만 붙인 재료다. 시맨틱 색은 팔레트를 쓰임에 연결한다. 컴포넌트와 화면은 시맨틱 색만 쓴다.

시맨틱 색의 이름은 `{property}.{role}{VariantOrState}` 문법을 따른다. SEED가 색을 [Property, Role, Variant, State](https://seed-design.io/foundations/color/color-role)로 나누는 것과 같은 체계다.

| 부분     | 값                                                                | 예                     |
| -------- | ----------------------------------------------------------------- | ---------------------- |
| property | `fg`(텍스트·아이콘), `bg`(면), `stroke`(선)                       | `fg.neutral`           |
| role     | `neutral`, `brand`, `critical`, `positive`, `warning`, `layer` 등 | `bg.layerDefault`      |
| variant  | `Solid`, `Weak`, `Muted`, `Subtle`, `Strong`                      | `fg.neutralMuted`      |
| state    | 필요한 역할에만 `Pressed`                                         | `bg.brandSolidPressed` |

<figure class="diagram">
<ol class="flow">
<li><div class="card"><small>팔레트</small><b>blue500<br />blue400</b></div></li>
<li><div class="card key"><small>시맨틱 토큰</small><b>bg.brandSolid</b><small>light → blue500<br />dark → blue400</small></div></li>
<li><div class="card"><small>Box의 bg prop</small><b>bg.brandSolid</b></div></li>
</ol>
<figcaption>화면은 토큰 이름 하나만 prop에 적고, light와 dark의 실제 색은 시맨틱 토큰에서 갈린다.</figcaption>
</figure>

light와 dark는 이 계층에서만 갈리게 했다. 색과 그림자는 모드별로 연결하고, 간격·라운드·타이포·모션은 두 모드가 같은 값을 쓴다. 모드 전환은 앱 루트의 `DdsProvider`가 맡는다.

## 토큰 이름을 그대로 받는 prop

레이아웃은 `Box`, `HStack`, `VStack` 같은 프리미티브로 조립하고, 토큰 이름을 prop에 그대로 적는다.

```tsx
<VStack bg="bg.layerDefault" gap="x4" p="x6">
  <Text textStyle="title2">결재 문서</Text>
  <Text color="fg.neutralMuted" textStyle="bodySm">
    내용을 확인하고 다음 단계로 이동해요.
  </Text>
</VStack>

<VStack p={16} /> // 타입 오류: 간격은 토큰 이름만 받는다
```

규칙은 prop의 타입에 넣었다. `padding`·`margin`·`gap`은 `x0`을 포함한 간격 토큰의 이름만 받고, 편집기는 그 이름을 자동완성으로 보여 준다. 크기와 위치, `flex` 같은 구조값은 숫자가 필요해서 숫자도 받게 했다. 프리미티브 안의 resolver가 현재 테마에서 값을 꺼내 RN 스타일로 바꾼다. 패키지 소스에는 `StyleSheet.create`가 한 건도 없다.

어떤 컴포넌트를 고를지, 색의 역할을 새로 만들지처럼 타입으로 정할 수 없는 판단은 패키지의 `AGENTS.md`에 표로 적었다. 공용 컴포넌트를 먼저 찾고, 없으면 프리미티브와 토큰으로 조합하고, 그래도 표현할 수 없으면 멈추고 토큰이나 컴포넌트 추가를 제안하는 순서다.

## 한쪽만 고치면 실패하는 테스트

토큰 이름의 원본은 `foundation/tokens.ts`의 `const` 배열이다. `fgRoles`, `bgRoles` 같은 배열에서 타입을 만들고, `semantic.ts`의 light와 dark 객체가 그 이름을 전부 채운다.

<figure class="diagram">
<ol class="flow">
<li><div class="card key"><small>이름의 원본</small><b>tokens.ts</b></div></li>
<li><div class="card"><small>light와 dark의 값</small><b>semantic.ts</b></div><div class="card dash"><small>이름이 서로 다르면</small><b>테스트 실패</b></div></li>
<li><div class="card"><small>스크립트가 생성</small><b>토큰 사전과 쇼케이스</b></div></li>
</ol>
<figcaption>이름은 한 곳에서 정하고, 값이 빠지면 테스트가 막고, 문서는 코드에서 만든다.</figcaption>
</figure>

배열에 토큰을 추가하고 dark 값을 빠뜨리거나 시맨틱 객체에만 키를 추가하면 테스트가 실패한다. 문서에 싣는 값도 손으로 쓰지 않았다. `npm run gen:tokens`가 `src/foundation/`을 읽어 전체 토큰 사전과 쇼케이스의 CSS 변수, 섹션 데이터를 만든다. 코드와 문서가 다르면 코드가 맞다.

## 패키지에서 앱 코드로 가는 import는 차단

그동안은 프로젝트마다 같은 화면과 규칙을 다시 만들었다. 그래서 dds-m은 다른 프로젝트가 가져다 쓰는 것을 전제로 만들었다. 그대로 설치하든, 포크하든, 파일을 복사해 고치든 패키지 안에 이 저장소에서만 도는 코드가 있으면 가져갈 수 없다. `packages/dds-m/`에서 `src/`로 향하는 import를 [dependency-cruiser](https://github.com/sverweij/dependency-cruiser) 규칙으로 막았다.

```js
// .dependency-cruiser.js의 forbidden 배열, 단순화한 예
{
  name: "dds-m-no-app-import",
  severity: "error",
  from: { path: "^packages/dds-m/" },
  to: { path: "^src/" },
}
```

레거시에서는 다국어 처리 때문에 패키지가 앱에 묶였다. 2026년 5월 레거시 패키지에 번역 hook을 내장하고 컴포넌트 25개의 문자열을 그 호출로 바꿨더니, 패키지가 앱의 번역 네임스페이스를 전제하게 됐다. dds-m은 버튼 라벨, 접근성 라벨, 빈 상태 문구를 전부 prop으로 받고, 기본값으로 한국어 문자열만 둔다.

<figure class="diagram">
<ol class="flow">
<li><div class="card"><small>앱이 prop으로 전달</small><b>문구 · 아이콘 · 테마 모드</b></div></li>
<li><div class="card key"><small>@dds-m</small><b>토큰과 RN만 사용</b></div><div class="card dash"><small>앱 코드를 import하면</small><b>의존성 규칙이 차단</b></div></li>
</ol>
<figcaption>앱은 필요한 것을 prop으로 넘기고, dds-m은 앱 코드를 import하지 못한다.</figcaption>
</figure>

API와 DTO를 아는 `MemberPicker`, `FilePicker`, `DocumentFormLayout` 같은 컴포넌트는 앱 쪽 `src/shared/ui/`에 두고, 그리기만 dds-m 컴포넌트로 한다. 앱은 `@dds-m` 하나만 import하게 해서 공개 API와 내부 파일 import 금지가 같은 경계가 되게 했다. 어떤 코드를 패키지에 올리고 어떤 코드를 앱에 남겼는지는 [3부](/posts/dds-m-reuse-boundary)에 썼다.

## 레거시 동결부터 삭제까지: 277개 파일의 화면 단위 이전

옮기는 동안의 규칙은 세 가지였다.

- 레거시는 이름, 위치, 코드를 그대로 두고 버그 수정만 허용했다.
- dds-m과 레거시는 서로 import하지 않게 했다.
- 한 화면에 두 시스템이 섞이는 것은 허용했다.

<figure class="diagram">
<ol class="flow">
<li><div class="card"><small>새 패키지</small><b>토큰과 프리미티브</b></div></li>
<li><div class="card"><small>인터랙티브 컴포넌트</small><b>파일럿 화면</b></div></li>
<li><div class="card key"><small>홈부터 인증 화면까지</small><b>화면별 이전</b></div></li>
<li><div class="card"><small>레거시</small><b>패키지와 alias 삭제</b></div></li>
</ol>
<figcaption>파일럿 화면으로 시작해 화면별로 옮기고, 레거시는 마지막에 지웠다.</figcaption>
</figure>

파일럿 화면 다음에는 홈, 문서 목록, 결재서명, 내정보, 문서 상세, 문서 폼, 인증 화면 순으로 옮겼다. `AlertDialog`와 `Toast` 같은 피드백 오버레이는 그 뒤에 바꿨다. 진행 지표는 레거시를 import하는 파일 수 하나였다.

```sh
grep -rl "@dds-m/ui" src | wc -l   # 시작점 277
```

토큰의 값은 레거시 그대로 옮겼다. 재설계는 문법을 바꾼 작업이었고 시각 리디자인이 아니었다. 타이포 수치와 그림자 값이 바뀌지 않았는지는 테스트로 확인한다.

이름을 옮기는 일은 둘로 갈렸다. 간격은 레거시도 같은 4px 그리드라 `spacing[1]`부터 `spacing[12]`를 `x1`부터 `x12`로 기계적으로 옮겼다. 반면 색은 레거시 이름과 새 역할이 1:1로 대응하지 않았다. `textPrimary`는 `fg.neutral`로, `actionPrimary`는 `bg.brandSolid`로 옮겼지만 `badge*`, `homeQr*` 같은 도메인 토큰은 하나씩 판단해야 했다. 코드모드로 한 번에 바꾸지 않은 이유다.

alias를 추가할 때는 함정이 하나 있었다. 새 패키지도 레거시처럼 빌드 단계 없이 alias로 소스를 직접 참조했는데, Babel의 [module-resolver](https://github.com/tleunen/babel-plugin-module-resolver/blob/master/DOCS.md#alias)는 문자열 alias를 하위 경로까지 적용한다. `'@dds-m'`으로 적으면 레거시인 `@dds-m/ui`까지 걸린다. Babel과 Jest 설정에는 정규식 `'^@dds-m$'`를 써서 이름이 정확히 같을 때만 걸리게 했다.

BottomSheet처럼 레거시에 플랫폼 노하우가 쌓인 컴포넌트는 코드를 참고하되 새 토큰과 프리미티브 위에 다시 세웠다. Android 시트를 순수 RN `Modal`로 다시 쓴 구현이 그런 노하우였다. 지금은 앱 화면 259개 파일이 `@dds-m`을 import한다.

## 정리: 이름은 한 문법으로, 이전은 화면 단위로

dds-m의 규칙은 대부분 이름에 실려 있다. `fg.neutralMuted`, `x4`, `textStyle="bodySm"`은 토큰 이름이면서 prop의 값이다. 맞는 이름이 없으면 숫자나 hex를 쓰지 않고 이름을 새로 정하는 것이 규칙이었다. 다만 이런 규칙은 이름을 쓰는 자리가 정해져 있을 때만 유지된다. 프리미티브 밖에서 어떻게 샜는지는 [2부](/posts/dds-m-rules-lint-agents)에서 다룬다.

레거시를 import하는 파일을 어차피 다시 써야 한다면 새로 만드는 편이 낫다고 봤다. 그 뒤에는 레거시를 동결하고, 두 패키지가 서로 import하지 않게 하고, 레거시를 쓰는 파일 수를 세면서 화면 단위로 옮겼다.
