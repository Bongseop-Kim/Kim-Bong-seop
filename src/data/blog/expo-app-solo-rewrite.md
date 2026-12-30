---
author: Kim Bongsub
pubDatetime: 2026-11-10T00:00:00Z
title: "혼자 맡던 Expo 앱을 26일 만에 다시 짓기 — 혼자라서 세운 품질 기준"
slug: expo-app-solo-rewrite
featured: false
draft: false
tags:
  - react-native
  - expo
  - architecture
  - design-system
  - claude-code
ogImage: ../../assets/images/blog/expo-app-solo-rewrite/cover.png
description: 새 저장소의 첫 커밋부터 26일 만에 2.0.0을 냈다. 코드 리뷰는 lint와 검사 명령으로 대신했지만, 서버와 맞물린 결함 두 개가 5개월 동안 남았다.
---

![로열 블루 배경에 혼자 맡던 Expo 앱을 새 저장소에서 다시 짓기 제목과 v1, v2, lint·CI 세 카드가 화살표로 이어진 표지 이미지](../../assets/images/blog/expo-app-solo-rewrite/cover.png)

2025년 1월부터 혼자 유지한 업무용 SaaS 모바일 앱이 있다. 직접 작성한 코드만 약 87,500줄인 Expo 앱인데 ESLint도 테스트도 CI도 없었다. 2026년 3월 회사가 디자인 개편을 결정해 거의 모든 화면을 고쳐야 했고, 나는 새 저장소에서 처음부터 다시 지었다.

코드 리뷰를 해 줄 사람이 없어서 검사 명령으로 대신했다. 출시 뒤에는 **서버와 맞물린 결함 두 개가 5개월 동안 남아 있었다.**

<figure class="diagram">
<ul class="stats">
<li><b>26일</b><small>새 저장소의 첫 커밋부터 2.0.0까지</small></li>
<li><b>8개</b><small>지금 코드 리뷰를 대신하는 검사 명령</small></li>
<li class="bad"><b>5개월</b><small>출시 뒤 결함 두 개가 남아 있던 기간</small></li>
</ul>
<figcaption>검사 명령은 코드가 규칙을 지키는지 판정했고, 푸시 토큰이 서버에 저장되는지는 판정하지 못했다.</figcaption>
</figure>

이 글은 화면을 옮긴 순서, 첫날 켠 규칙, 출시할 때 없던 장치를 차례로 다룬다. 스토어 앱은 그대로 두고 버전만 올려서 사용자에게는 업데이트 후 디자인이 바뀐 것으로 보였다. 일 사용자는 40명에서 100명이다.

## 화면마다 파싱과 알림을 따로 처리하던 v1

v1은 2023년 11월 Expo 49로 시작해 2024년까지 여러 명이 개발했다. 화면 파일이 API 응답 파싱, 알림, 화면 이동을 전부 맡았다. 자체 훅 `useFetch`를 210개 파일에서 301번 불렀고, 응답은 각 화면의 `useEffect([data])`에서 처리했다. 코드 전체의 `useEffect`가 826개였다.

```tsx
// v1의 전형적인 화면 (단순화한 예)
const { data, fetch } = useFetch<DetailRes>("/document/detail");

useEffect(() => {
  if (!data) return;
  if (data.code !== 200) {
    AlertManager.show(data.message);
    return;
  }
  setForm(data.result);
}, [data]);
```

복사해 붙인 화면도 많았다. 1,600줄이 넘는 상세 화면 두 개는 서로 9줄만 달랐고, 각각 약 610줄인 등록 화면과 수정 화면도 9줄 차이였다. 지금의 v2와 비교하면 이렇다.

| 항목               | v1                                            | 지금의 v2                                                  |
| ------------------ | --------------------------------------------- | ---------------------------------------------------------- |
| 품질 검사          | main에 ESLint·CI 없음                         | 검사 명령 8개                                              |
| 테스트             | 없음                                          | jest 1,028개                                               |
| `any` 표기         | 427회                                         | 16회                                                       |
| 알림 방식          | 자체 `AlertManager` 587회, `Alert.alert` 92회 | `ui.toast`, `ui.alert`, `ui.confirm`. RN Alert는 lint로 금지 |
| 인라인 `style={{`  | 2,078회                                       | 디자인 토큰 prop, 하드코딩한 색·간격은 lint로 금지         |
| 요청마다 강제 로딩 | 최소 1,000ms                                  | 없음                                                       |
| 토큰 재발급 로직   | 두 곳에 따로                                  | 세션 모듈 한 곳                                            |
| 다국어             | 한국어                                        | 11개 언어                                                  |
| Expo SDK           | 54                                            | 55로 시작해 57                                             |

`any`는 생성한 DTO와 테스트를 빼고 센 값이다.

## 새 저장소를 고른 이유: 디자인 개편과 1인 유지보수

첫째 이유는 디자인 개편이었다. 어차피 거의 모든 화면에 손을 댄다면 구조 문제와 새 도구 세팅을 그때 같이 하는 편이 나았다.

둘째 이유는 혼자라는 조건이었다. lint 규칙이나 경계 검사 같은 도구는 혼자일 때 들이기 좋다고 판단했다. 새 저장소는 기존 위반 0에서 시작하므로 규칙을 처음부터 error로 켤 수 있었다.

## 26일의 순서: 기반 이틀, 그다음 인증과 화면

3월에는 v1 저장소 안에서 먼저 손을 댔다. 폴더를 옮기고 ESLint를 들여 에러 463개를 고친 브랜치가 있고, 3월 23일에는 빈 이력에서 시작하는 orphan 브랜치에 새 아키텍처 문서를 썼다. 두 브랜치 모두 main에 머지하지 않고 3월 30일 새 저장소를 만들었다. 이 아키텍처 문서는 v2의 첫 아키텍처 문서와 상당 부분 겹친다. 26일은 이 준비를 빼고 새 저장소의 첫 커밋부터 센 기간이다.

새 저장소에서는 프로젝트 설정과 lint, 폴더 구조를 먼저 만들었다. 인증은 3월 31일, 화면 포팅은 4월 1일에 시작해 두 작업을 겹쳐 진행했다. 그동안 v1에도 결재 기능과 버그 수정을 넣었다.

<figure class="diagram">
<div class="scroll">
<div class="board" role="img" aria-label="3월 30일과 31일에 프로젝트, EAS 채널, lint, 에이전트 규칙 문서, 폴더 구조를 만들었다. 3월 31일부터 4월 8일까지 로그인, 사업장 선택, 인증 이벤트 버스, 탭, 라우트 상수, 중복 로그인 처리를 만들었다. 4월 1일부터 홈, 결재서명, 문서함, 문서 상세 14종, 등록·수정 폼, 결재 상신, QR, 회원가입을 옮겼다. 4월 24일 2.0.0을 냈다. v1은 4월 16일 1.4.26까지 함께 고쳤다." style="--h: 760">
<div class="zone" style="--x: 60; --y: 40; --w: 395; --h: 680">3/30부터</div>
<div class="zone" style="--x: 461; --y: 40; --w: 393; --h: 680">4/6부터</div>
<div class="zone" style="--x: 860; --y: 40; --w: 392; --h: 680">4/13부터</div>
<div class="zone" style="--x: 1258; --y: 40; --w: 282; --h: 680">4/20부터</div>
<div class="card" style="--x: 60; --y: 135; --w: 114; --h: 60"></div>
<span class="note" style="--x: 200; --y: 122"><b>기반</b> 3/30, 3/31<br />프로젝트 설정 · lint · 폴더 구조</span>
<div class="card" style="--x: 117; --y: 273; --w: 512; --h: 60"></div>
<span class="note" style="--x: 655; --y: 260"><b>인증과 이동</b> 3/31부터 4/8<br />로그인 · 사업장 선택 · 탭</span>
<div class="card" style="--x: 174; --y: 400; --w: 1366; --h: 155"><small>화면 포팅 · 4/1부터</small><b>홈, 결재서명, 문서함, 문서 상세 14종, 등록·수정 폼, 결재 상신, QR, 회원가입</b></div>
<div class="card" style="--x: 60; --y: 580; --w: 1025; --h: 115"><small>v1 유지보수 · 4/16 1.4.26까지</small><b>결재 기능과 버그 수정</b></div>
<span class="note" style="--x: 1275; --y: 603"><b>2.0.0 출시</b><br />4/24</span>
<div class="card key" style="--x: 1483; --y: 580; --w: 57; --h: 115"></div>
</div>
</div>
<figcaption>기반을 이틀 동안 세우고 인증과 화면을 겹쳐 옮겨 26일째에 2.0.0을 냈다. 화면 포팅 막대는 시작한 날부터 출시일까지다.</figcaption>
</figure>

패키지와 스토어 리스팅은 그대로 두고 2.0.0부터 v2 코드를 내보냈다. Meta도 다시 쓴 iOS Messenger를 [같은 앱의 업데이트로 냈지만 수 주에 걸쳐 단계적으로 배포했다](https://engineering.fb.com/2020/03/02/data-infrastructure/messenger/). 나는 플랫폼을 나눠 내지 않았고, 단계 배포와 롤백 체계도 출시 뒤에 만들었다.

## 서버 상태와 폼을 나눈 스택, 한 방향으로만 흐르는 폴더

v1의 `useFetch`와 `useState`가 하던 일을 성격별로 나눴다.

| 역할         | 선택                   | 이유와 결과                                            |
| ------------ | ---------------------- | ------------------------------------------------------ |
| 서버 상태    | TanStack Query         | 캐시·재시도·무효화를 화면에서 걷어 냈다                |
| 폼           | react-hook-form + zod  | 필드마다 `useState`를 두던 방식을 없앴다               |
| 세션         | Context API            | 값이 적고 드물게 바뀌어 외부 라이브러리가 필요 없었다  |
| UI 피드백    | zustand                | Context로는 리렌더 범위를 막기 어려웠다                |
| API 타입     | openapi-typescript     | DTO를 손으로 고치지 않고 명령 하나로 다시 만들었다     |
| 라우팅       | expo-router 단일 Stack | 딥링크 복원과 뒤로 가기가 단순해졌다                   |
| 메모이제이션 | React Compiler         | 수동 `useMemo`·`useCallback`을 95개 파일에서 걷어 냈다 |

폴더 구조는 FSD(Feature-Sliced Design)를 따랐다. 코드를 여섯 레이어로 나누고, 가운데 네 레이어는 다시 도메인별 폴더인 슬라이스로 나눴다.

<figure class="diagram">
<ol class="stack">
<li><div class="card"><b>app/</b><small>라우트 파일 · 화면 컴포넌트 하나만 렌더링</small></div></li>
<li><div class="card"><b>pages/</b><small>15개 · 화면 단위 조립</small></div></li>
<li><div class="card"><b>widgets/</b><small>8개 · 여러 화면이 쓰는 큰 블록</small></div></li>
<li><div class="card"><b>features/</b><small>18개 · 로그인, 결재, 문서 작성</small></div></li>
<li><div class="card"><b>entities/</b><small>26개 · 도메인 모델, API, queryKey</small></div></li>
<li><div class="card"><b>shared/</b><small>API 클라이언트, 공용 UI, 설정</small></div></li>
</ol>
<figcaption>위에서 아래로만 import한다. 거꾸로 import하면 dependency-cruiser가 error로 막는다.</figcaption>
</figure>

```js
// .dependency-cruiser.js (일부)
{
  name: "fsd-entities-no-upper-import",
  comment: "entities → features/widgets/pages 참조 금지",
  severity: "error",
  from: { path: "^src/entities/" },
  to: { path: "^src/(features|widgets|pages)/" },
},
```

같은 레이어의 다른 슬라이스를 import하거나, 슬라이스의 `index.ts`를 거치지 않고 내부 폴더를 직접 import하는 것도 error다.

## 코드 리뷰를 대신한 검사 명령 8개

아키텍처 문서에는 "코드 리뷰는 별도 운영하지 않으며, 컨벤션 강제는 lint rule과 CI 게이트로 대체한다"고 적었다. 명령마다 막는 것은 다음과 같다.

| 명령                      | 막는 것                   |
| ------------------------- | ------------------------- |
| `npm run typecheck`       | 타입 오류                 |
| `npm run lint`            | 컨벤션, 디자인 토큰 규칙  |
| `npm run check:depcruise` | FSD 레이어 위반           |
| `npm run check:knip`      | 쓰지 않는 export와 의존성 |
| `npm run check:cpd`       | 새로 생긴 중복 코드       |
| `npm run check:i18n`      | 번역 키 누락              |
| `npm run check:tokens`    | 쓰지 않는 디자인 토큰     |
| `npm run generate:types`  | 서버 DTO와 어긋난 타입    |

레이어 경계 규칙은 첫날부터 켰다. lastminute.com은 대형 React Native 앱에 같은 도구를 들이면서, 한 번에 강제하면 위반과 팀 반발이 쌓인다고 보고 [모듈 단위로 원하는 팀부터 켰다](https://technology.lastminute.com/how-we-enforce-architecture-boundaries-at-scale-on-our-app/). 새 저장소에는 기존 위반도 설득할 팀원도 없어서 이 단계가 필요 없었다.

테스트는 커버리지 목표 없이 "쓰지 않음"을 기본값으로 두었다. 아래 다섯 조건을 모두 통과할 때만 썼고, 통과하지 못한 테스트가 코드 수정으로 깨지면 고치지 않고 지웠다. 그렇게 남은 테스트가 지금 1,028개다.

- 버그 시나리오가 있다
- 정적 검사와 겹치지 않는다
- 구현 세부를 묻지 않는다
- 로직이 있다
- mock이 3개 이하다

AI 에이전트에게도 검사를 붙였다. 3월 31일부터 `AGENTS.md`에 규칙을 적어 뒀는데, 10월에 디자인 시스템을 점검하면서 에이전트가 문서를 읽고도 주변 코드의 `useStyles()`를 따라 쓴다는 걸 알게 됐다. 그래서 기계로 판정할 수 있는 규칙은 lint로 옮기고, `.tsx`를 편집할 때마다 ESLint를 돌리는 hook을 붙였다. 웹 변경 이슈는 9월 30일부터 [Claude Code 루틴이 받아 MR까지 열고](/posts/gitlab-issue-claude-routine), 머지는 사람이 한다.

## 디자인 시스템을 다시 만들 때 빠진 규칙 하나

첫 디자인 시스템(레거시)은 화면 포팅과 함께 자랐는데, 토큰이 `textPrimary` 같은 평면 이름이라 "색은 역할로 고른다"는 규칙을 얹을 수 없었다. 7월 10일 새 패키지를 만들기 시작해, 레거시를 import하던 277개 파일을 화면 단위로 바꾸고 7월 15일 레거시를 지웠다. 두 시스템이 함께 있던 기간은 짧았지만, 레거시에 있던 `StyleSheet.create` 금지 규칙도 함께 지워졌다. 10월에 대신할 규칙을 켰을 때는 위반이 이미 308건 쌓여 있어서, 동결해 두고 줄여야 했다. 새 토큰 문법은 [디자인 시스템 1부](/posts/dds-m-token-grammar-package-boundary)에, 위반을 줄인 과정은 [2부](/posts/dds-m-rules-lint-agents)에 정리했다.

## 5개월 동안 남은 결함: 푸시 토큰과 토큰 갱신

출시할 때 v2에는 크래시 수집 장치가 없었고, 결함을 알아챌 경로는 고객센터 하나였다. 그 사이 서버와 맞물린 결함 두 개가 남아 있었다.

<figure class="diagram">
<div class="scroll">
<div class="board" role="img" aria-label="2026년 3월 30일부터 4월 24일까지 26일 만에 2.0.0을 냈고, 7월 10일부터 15일까지 디자인 시스템을 다시 만들었고, 9월 29일부터 10월 8일까지 운영 체계를 만들었다. 4월 말부터 9월 말까지 5개월 동안 푸시 토큰 미저장과 토큰 갱신 실패가 남아 있었다." style="--h: 560">
<div class="zone" style="--x: 60; --y: 40; --w: 221; --h: 480">4월</div>
<div class="zone" style="--x: 287; --y: 40; --w: 208; --h: 480">5월</div>
<div class="zone" style="--x: 501; --y: 40; --w: 201; --h: 480">6월</div>
<div class="zone" style="--x: 708; --y: 40; --w: 208; --h: 480">7월</div>
<div class="zone" style="--x: 922; --y: 40; --w: 208; --h: 480">8월</div>
<div class="zone" style="--x: 1136; --y: 40; --w: 201; --h: 480">9월</div>
<div class="zone" style="--x: 1343; --y: 40; --w: 191; --h: 480">10월</div>
<div class="card" style="--x: 66; --y: 120; --w: 173; --h: 50"></div>
<span class="note" style="--x: 260; --y: 115"><b>26일 만에 2.0.0</b><br />3/30부터 4/24</span>
<div class="card bad" style="--x: 266; --y: 210; --w: 1056; --h: 110"><small>4월 말부터 9월 말 · 5개월</small><b>푸시 토큰 미저장 · 토큰 갱신 실패</b></div>
<div class="card" style="--x: 763; --y: 355; --w: 42; --h: 50"></div>
<span class="note" style="--x: 835; --y: 350"><b>디자인 시스템 재구축</b><br />7/10부터 7/15</span>
<div class="card" style="--x: 1322; --y: 440; --w: 69; --h: 50"></div>
<span class="note" style="--x: 1060; --y: 435"><b>운영 체계</b><br />9/29부터 10/8</span>
</div>
</div>
<figcaption>26일 만에 출시했지만, 결함 두 개는 운영 체계를 만들 무렵까지 5개월 동안 남아 있었다.</figcaption>
</figure>

4월 말부터 푸시 토큰이 서버에 저장되지 않았고, 등록 실패는 catch에 묻혔다. 이 결함은 9월 말 진입 경로 버그를 정리하며 백엔드 코드와 대조하다가 드러났다. 토큰 갱신 요청은 서버 방식과 맞지 않아 한 번도 성공하지 않았고, "가끔 로그아웃된다"는 증상을 추적하다가 드러났다. 진입 경로를 정리한 과정은 [딥링크·푸시·QR 진입을 한 파이프라인으로](/posts/mobile-entry-navigation-design)에, 토큰 갱신을 고친 과정은 [앱이 가끔 로그아웃될 때](/posts/mobile-auth-session-refresh)에 적었다.

둘 다 앱이 죽지 않는 결함이라 크래시 수집 도구가 있었어도 자동으로 잡히지 않았을 유형이다. lint와 타입 검사로도 "푸시 토큰이 서버에 저장되는가"는 판정할 수 없었다. Bun은 Zig에서 Rust로 옮긴 코드를 [기존 테스트 스위트가 100% 통과한 뒤에 병합했다](https://claude.com/blog/ai-code-migration). 옛 코드의 테스트가 새 코드도 같은 일을 하는지 판정하는 기준선이었다. v1에는 그런 테스트가 없었다.

결함이 큰 장애로 번지지 않은 건 사용자 수가 적어서였다.

## 출시 뒤에 만든 관측, 롤백, 사용 기록

운영 체계는 9월 29일부터 10월 8일 사이에 만들었다.

| 영역      | 한 일                                                                                                   |
| --------- | ------------------------------------------------------------------------------------------------------- |
| 관측      | 스토어 지표, EAS Observe, 소스맵 자체 보관, 포스트모템 양식                                             |
| 롤백      | 점진 롤아웃과 롤백 스크립트, 홈을 일부러 깨뜨린 OTA로 리허설(복구 1분 48초)                             |
| 사용 기록 | 폰 안에 쌓은 기록을 사용자가 `.txt`로 보내는 [사용 기록 기능](/posts/mobile-user-trail-share)           |
| 빌드      | [28분 걸리던 EAS Android 빌드](/posts/eas-android-build-time)의 Gradle 단계를 캐시로 13분까지(dev 빌드) |

만드는 동안 결함을 두 개 더 찾았다. 하나는 계속 실패하던 소스맵 업로드다. Expo의 한도는 5MiB인데 맵이 21.17MiB였다. 다른 하나는 롤백 리허설에서 나왔다. 첫 화면에서 렌더 오류가 나면 앱이 스플래시에서 멈췄고, 폴백 화면이 스플래시를 직접 내리게 고쳤다.

[Expo의 OTA 운영 가이드](https://expo.dev/blog/the-production-playbook-for-ota-updates)는 낮은 비율로 시작하는 롤아웃과 외부 크래시 모니터링을 권하지만 리허설은 다루지 않는다. 스플래시 결함은 롤백을 실제로 한 번 돌려 본 덕분에 찾았다.

## 정리: 먼저 세운 것과 나중에 세운 것

혼자라서 규칙은 첫날부터 켤 수 있었다. 같은 이유로 위험을 나눠 질 장치도 없었다. 장치마다 언제 세웠고 그 결과가 어땠는지 모으면 이렇다.

| 장치                              | 세운 때       | 결과                                         |
| --------------------------------- | ------------- | -------------------------------------------- |
| lint와 레이어 경계 검사           | 첫날          | 기존 위반 없이 error로 시작했다              |
| 지워진 스타일 규칙을 대신할 lint  | 10월          | 쌓인 위반 308건을 동결하고 줄여야 했다       |
| 관측과 사용 기록                  | 출시 5개월 뒤 | 출시 때 결함을 알 경로는 고객센터 하나였다   |
| 점진 롤아웃과 롤백                | 출시 5개월 뒤 | 2.0.0을 단계 배포 없이 냈다                  |
| 옛 앱과 같은 동작인지 보는 기준선 | 없었다        | 서버와 맞물린 결함 두 개가 5개월 동안 남았다 |

아래 세 줄은 2.0.0을 낼 때 비어 있던 자리다. lint는 혼자서도 첫날부터 켤 수 있었지만, 새 앱이 옛 앱과 같은 일을 하는지는 알려 주지 않았다.
