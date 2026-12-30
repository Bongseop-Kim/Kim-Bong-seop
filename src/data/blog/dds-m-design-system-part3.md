---
author: Kim Bongsub
pubDatetime: 2026-10-07T01:01:00Z
title: "디자인 시스템을 어디까지 재사용할까 — 합치지 않은 문서 폼, brand prop, 웹뷰 토큰"
slug: dds-m-reuse-boundary
featured: false
draft: false
ogImage: ../../assets/images/blog/dds-m-reuse-boundary/cover.png
tags:
  - react-native
  - design-system
  - architecture
description: 문서 4종에 858줄이 겹쳤지만 합치지 않고, 똑같이 반복된 필터 코드만 합쳤다. 앱 안의 화면, 고객사별 프로젝트, 웹뷰에서 디자인 시스템을 어디까지 재사용할지 정한 기준을 적었다.
---

![어디까지 재사용할까: widgets와 model, shared/ui, @dds-m 세 층과, 합치지 않은 문서 폼 A와 B](../../assets/images/blog/dds-m-reuse-boundary/cover.png)

업무용 SaaS 모바일 앱의 디자인 시스템 dds-m을 어디까지 재사용할지 정했다. 앱 안에는 비슷한 문서 화면이 반복됐고, 앱 밖에서는 고객사별 프로젝트가 가져다 쓸 경우와 웹뷰를 함께 생각해야 했다.

앱 안에서는 줄이 많이 겹친다는 이유만으로 합치지 않았다. 고객사별 프로젝트를 위해서는 브랜드 색을 prop으로 바꿀 수 있게 준비했고, 웹뷰와는 컴포넌트를 빼고 토큰과 문구 규칙만 같이 쓰기로 했다.

<figure class="diagram">
<div class="cols">
<section><strong>문서 폼: 합치지 않았다</strong>
<ol>
<li><div class="card"><small>문서 4종 사이에 겹친 코드</small><b>53블록, 858줄</b></div></li>
<li><div class="card"><small>가장 비슷한 두 문서를 비교하면</small><b>골격만 같고 내용이 다르다</b></div></li>
<li><div class="card key"><small>합치면</small><b>문서 종류 분기가 생긴다</b></div></li>
</ol>
</section>
<section><strong>필터 시트: 합쳤다</strong>
<ol>
<li><div class="card"><small>필터 5개에 겹친 코드</small><b>10줄씩</b></div></li>
<li><div class="card"><small>비교하면</small><b>같은 조합의 반복이다</b></div></li>
<li><div class="card"><small>합치면</small><b>컴포넌트 하나가 된다</b></div></li>
</ol>
</section>
</div>
<figcaption>많이 겹쳐도 합쳤을 때 분기가 생기는 코드는 두고, 똑같이 반복된 코드만 합쳤다.</figcaption>
</figure>

dds-m은 React Native(RN)용 토큰과 컴포넌트를 담은 패키지다. 색 토큰은 `bg.brandSolid`처럼 색의 쓰임에 붙인 이름이고, 화면은 실제 색 대신 이 이름을 쓴다. 이 문법을 정한 이유는 [1부: 디자인 시스템을 다시 만든 이유](/posts/dds-m-token-grammar-package-boundary)에, 화면 코드가 규칙을 지키게 만든 과정은 [2부: 규칙 위반 308건을 0건으로](/posts/dds-m-rules-lint-agents)에 있다.

## 코드를 둘 자리는 그 코드가 아는 것으로

재사용하는 코드를 어디에 둘지는 그 코드가 무엇을 아는지로 정했다.

<figure class="diagram">
<ol class="stack">
<li><div class="card"><b>src/widgets · model</b><small>문서 종류와 업무 규칙</small></div></li>
<li><div class="card"><b>src/shared/ui</b><small>앱 문구 · apiClient · DTO</small></div></li>
<li><div class="card key"><b>@dds-m</b><small>토큰과 RN만</small></div></li>
</ol>
<figcaption>위층만 아래층을 import하고, 맨 아래 @dds-m은 토큰과 RN만 안다.</figcaption>
</figure>

`ActionButton`과 `BottomSheet`는 `@dds-m`에 있다. 앱의 API와 문구를 아는 `MemberPicker`와 `FilePicker`는 `src/shared/ui`에, 문서 상세 섹션과 폼 스키마 조각은 맨 위층인 `src/widgets`와 화면별 `model/` 폴더에 뒀다. [카카오스타일의 디자인 시스템 글](https://devblog.kakaostyle.com/ko/2024-12-13-1-rebuilding-frontend-design-system/)이 상품 카드를 UI 컴포넌트, 비즈니스 로직을 더한 서비스 컴포넌트, 지면별 로직으로 나눈 것과 같은 구분이다.

## 858줄이 겹쳐도 합치지 않은 문서 4종

중복 검사 도구 jscpd로 재니 중복 줄은 대부분 구조가 비슷한 문서 4종에 몰려 있었다. 4종 사이에서 겹치는 코드는 53블록, 858줄이었다.

횟수만으로 추출을 정하지는 않았다. [Sandi Metz의 The Wrong Abstraction](https://sandimetz.com/blog/2016/1/20/the-wrong-abstraction)은 "거의 맞는" 새 요구가 올 때마다 공통 코드에 파라미터와 조건문이 붙어 잘못된 추상화가 되는 과정을 설명한다. [Kent C. Dodds의 AHA Programming](https://kentcdodds.com/blog/aha-programming)은 같은 코드를 세 번은 쓰지 말라는 규칙도 교조적이라고 본다.

우리가 쓴 기준은 하나였다. **추출한 코드에 문서 종류 분기나 문서 하나를 위한 boolean prop이 생기면 호출부로 되돌린다.** 이 기준에 걸리는지 보려고 가장 비슷한 두 문서를 이름만 맞춘 뒤 계층별로 diff했다.

| 계층 | 같은 점 | 다른 점 |
|---|---|---|
| 작성 폼 훅 | 훅 골격, 제출 흐름 | 필드 구성, 검증 문구, 2단계와 3단계, 제출 코드 |
| 수정 폼 훅 | 골격, 업데이트 흐름 | 스키마, 필드 순서, 복원 매핑, 제출 코드 |
| 작성 폼 UI | 위저드 골격 | 스텝 수, 다음 단계 조건, 라벨 키 전부, 사진 필드 위치 |
| 상세 화면 | 조회·번역 훅, 승인 영역 | 문서 종류, 파생 요청 처리, 헤더 액션, 본문 렌더 |

네 계층 모두 골격은 같고 내용이 달랐다. 합치면 이런 분기가 생기는 모양이라 추출하지 않았다.

```tsx
// 합쳤다면: 문서가 늘 때마다 분기와 prop이 붙는다 (가정한 예)
<DocumentCreateForm kind="a" withReportType />

const steps = kind === "a" ? STEPS_A : STEPS_B; // 2단계와 3단계
const schema = withReportType ? schemaWithType : baseSchema;
```

dds-m의 컴포넌트로 올리는 방법도 맞지 않았다. 문서 종류를 아는 코드가 들어가면 패키지를 따로 배포할 수 있는 경계가 깨진다.

대신 새 중복을 막았다. 기존 중복 279건은 baseline으로 커밋하고, 여기에 없는 중복이 생기면 검사가 실패하게 했다.

## 필터 시트: 다섯 곳에 복사된 같은 10줄

필터 시트에는 같은 조합이 그대로 반복돼 있었다. 필터 5개가 10줄씩 복사해 쓰던 선택 행을 컴포넌트 하나로 옮겼다. 시트가 열릴 때 편집할 초깃값(draft)을 채우는 effect는 `useFilterDraft` 훅으로 옮겼다.

훅은 값이 없으면 빈 값을 채우는 `filters[key] ?? EMPTY[key]`와 똑같이 동작하는 필터 9개에만 적용했다. 이름이 다르거나 변환이 필요한 3개는 그대로 뒀다. 전체 중복률은 4.05%에서 3.89%로 내려갔다.

## 고객사별 프로젝트를 위해 준비한 것

고객사마다 따로 구축하는 프로젝트가 dds-m을 쓰는 방식은 세 가지로 봤다. 패키지는 아직 배포하지 않았고 파일을 복사해 쓰는 프로젝트도 없다. 이 절은 방식마다 미리 준비한 것을 다룬다.

<figure class="diagram">
<ul class="pairs">
<li class="head"><span>가져가는 방식</span><span>준비한 것</span></li>
<li><div class="card"><small>컴포넌트는 그대로, 브랜드만 바꾼다</small><b>패키지 설치</b></div><div class="card key"><b>brand prop과 앱 코드 import 금지</b></div></li>
<li><div class="card"><small>원본의 이후 변경을 따라간다</small><b>저장소 포크</b></div><div class="card"><b>변경 이력</b></div></li>
<li><div class="card"><small>함께 가져갈 파일을 알아야 한다</small><b>파일 복사</b></div><div class="card"><b>컴포넌트별 의존 목록</b></div></li>
</ul>
<figcaption>아직 배포하기 전이지만, 가져가는 방식마다 필요한 조건을 미리 갖췄다.</figcaption>
</figure>

고객사마다 바뀌는 것은 대개 브랜드 색과 폰트다. 화면은 `bg.brandSolid` 같은 이름만 쓰므로 그 이름이 가리키는 팔레트만 바꾸면 된다. 그래서 앱 루트에서 테마를 주입하는 `DdsProvider`가 `brand`를 받아 light와 dark의 색을 그 팔레트로 다시 만들게 했다. 폰트는 이미 객체 하나에 모여 있어 주입점을 따로 만들지 않았다.

```tsx
// 단순화한 예: 화면 코드는 그대로 두고 팔레트만 넘긴다
<DdsProvider mode={mode} brand={customerPalette}>
  <Box bg="bg.brandSolid">{children}</Box>
</DdsProvider>
```

브랜드 색 하나로 단계 색을 자동 생성하지는 않았다. 고객사 브랜드의 단계 값은 디자이너가 정하고, 우리가 보장할 것은 바꾼 팔레트에서도 글자가 읽히는지였다. 테스트는 다른 브랜드를 넘겼을 때 brand 역할의 색만 바뀌고 나머지는 그대로인지, `bg.brandSolid` 위 글자의 대비가 light 4.5, dark 3.0 이상인지 확인한다. dark 기준은 3.0으로 더 낮게 잡았다. 기본 브랜드의 dark 대비가 3.75였고, 다크 모드에는 light만큼 높은 대비를 요구하지 않기로 했기 때문이다. 3.0은 [WCAG AA](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)가 큰 글자에 요구하는 값이고, 일반 글자 기준인 4.5보다는 낮다.

파일 복사는 [shadcn/ui](https://ui.shadcn.com/docs/registry/registry-item-json)가 퍼뜨린 방식이다. shadcn의 registry는 항목마다 npm 의존성과 함께 복사할 다른 항목을 적는다. 우리는 복사용 CLI를 만들지 않고, 컴포넌트 52개가 내부에서 import하는 파일과 외부 패키지를 표로 생성했다. 복사해 쓰는 프로젝트가 아직 없고, 이 표가 같은 정보를 주기 때문이다.

파일을 복사하려면 의존성 선언도 정확해야 한다. 그런데 `npx expo install --check`와 expo-doctor는 앱 루트의 `package.json`만 본다. 그래서 dds-m이 선언하지 않은 의존성을 쓰면 실패하는 규칙을 더했다. 켜자마자 `react-native-keyboard-controller`가 dds-m의 peerDependencies에 빠진 것이 잡혔다.

## 웹뷰에는 컴포넌트 대신 토큰과 문구 규칙만

웹뷰 프론트는 Next.js와 antd로 만든다. RN 컴포넌트는 웹에서 돌지 않으므로 같이 쓸 수 있는 것은 토큰 값과 UX 라이팅 규칙이었다.

<figure class="diagram">
<ul class="pairs">
<li class="head"><span>함께 쓰는 것</span><span>받는 쪽</span></li>
<li><div class="card"><small>TS 토큰 원본 그대로</small><b>토큰 + dds-m 컴포넌트</b></div><div class="card"><b>RN 앱</b></div></li>
<li><div class="card key"><small>TS 토큰 원본에서 생성</small><b>CSS 변수 · antd theme</b></div><div class="card"><small>RN 컴포넌트는 쓰지 않음</small><b>웹뷰 (Next.js · antd)</b></div></li>
</ul>
<figcaption>RN 앱은 토큰과 컴포넌트를 함께 쓰고, 웹뷰 쪽에는 같은 토큰에서 만든 CSS 변수와 antd theme만 내보낸다.</figcaption>
</figure>

토큰 원본 파일은 RN을 import하지 않는다. 이 상태를 의존성 검사 규칙으로 고정해서 node 스크립트가 원본을 읽어 웹 형식으로 낼 수 있게 했다. TS 원본을 읽는 생성기가 이미 있었으므로 원본을 DTCG(Design Tokens Community Group) 형식의 JSON으로 바꾸지는 않았다.

CSS 변수는 `--dds-bg-brand-solid` 같은 이름으로 나온다. 다크 모드 값은 `prefers-color-scheme`과 `data-dds-mode` 속성 두 가지로 냈다. 시스템 설정을 따르는 경우와 앱에서 다른 모드를 고른 경우를 모두 받기 위해서다. antd 쪽에는 Seed 토큰 9개만 낸다. [antd는 `colorPrimary` 같은 Seed 토큰에서 나머지를 계산하므로](https://ant.design/docs/react/customize-theme) 역할 이름을 Seed에 잇는 표 하나로 충분했다. 토큰을 바꾸고 다시 생성하지 않으면 테스트가 실패한다.

UX 라이팅 규칙은 해요체, 능동형, 다이얼로그 왼쪽 버튼 `닫기`처럼 플랫폼과 무관하다. 웹뷰 저장소의 `AGENTS.md`가 dds-m의 문구 규칙 문서를 가리키면 사람과 에이전트가 같은 규칙을 읽는다.

## 정리: 코드가 무엇을 아는지, 합치면 분기가 생기는지

앱 안에서는 합친 코드에 문서 종류 분기가 생기는지를 봤다. 분기가 생기는 문서 폼은 두고, 같은 코드가 반복된 필터만 합쳤다. 앱 밖으로 나가는 dds-m에는 토큰과 RN만 아는 코드를 남겼고, 웹뷰처럼 RN도 쓸 수 없는 곳과는 토큰 값과 문구 규칙만 같이 쓴다.
