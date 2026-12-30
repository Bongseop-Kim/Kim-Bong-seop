---
author: Kim Bongsub
pubDatetime: 2026-10-01T00:00:00Z
title: "로그인 전에 누른 링크가 사라지지 않게 — 딥링크·푸시·QR 진입을 한 파이프라인으로"
slug: mobile-entry-navigation-design
featured: false
draft: false
tags:
  - react-native
  - expo
  - deep-link
  - push-notification
  - architecture
description: 웹 링크, 카카오톡 shortcut, 푸시, QR, 알림 목록의 화면 이동을 한 파이프라인으로 모으고, 로그인 전에 누른 링크가 사라지던 문제를 대기 목적지로 풀었다.
ogImage: ../../assets/images/blog/mobile-entry-navigation-design/cover.png
---

![다섯 진입 경로가 openEntry 함수로 합쳐지는 표지 이미지](../../assets/images/blog/mobile-entry-navigation-design/cover.png)

업무용 SaaS 모바일 앱에서 **로그인 전에 누른 링크가 사업장(협업 도구의 워크스페이스에 해당)을 고른 직후 사라졌다.** Expo Router로 만든 이 앱에는 특정 화면을 바로 여는 진입점이 웹 링크, 카카오톡 shortcut 링크, 푸시 알림 탭, QR 스캔, 홈의 알림 목록까지 다섯 개 있었고, 처리 코드가 진입점마다 따로 있었다.

이 진입점들을 "받기 → 해석 → 판정 → 이동" 네 단계로 모았다. 로그인 전이거나 다른 사업장이라 바로 열 수 없는 링크는 대기 목적지로 보관하고, 사업장 진입이 끝나는 한 지점에서만 꺼냈다.

<figure class="diagram">
<ol class="flow">
<li><div class="card"><small>웹 링크, shortcut, 푸시, QR, 알림 목록</small><b>URL 하나로 받기</b></div></li>
<li><div class="card"><small>해석 함수</small><b>목적지 데이터로 해석</b></div></li>
<li><div class="card key"><small>openEntry</small><b>이동할 수 있는지 판정</b></div><div class="card dash"><small>로그인 전, 다른 사업장</small><b>보관했다가 진입 뒤 열기</b></div></li>
<li><div class="card"><small>openEntry</small><b>목적지 화면으로 이동</b></div></li>
</ol>
<figcaption>다섯 진입점이 같은 네 단계를 지나고, 로그인 전이거나 소속된 다른 사업장의 목적지는 보관했다가 연다.</figcaption>
</figure>

이 앱에서 목적지를 열려면 로그인, 사업장 선택, 약관 동의까지 세 단계를 지나야 했다.

## 문제 10건과 조치

코드를 대조하고 백엔드 코드까지 확인하니 고칠 문제가 10건이었다. 표에는 문제마다 어떻게 풀었는지를 적었고, 뒤에서는 로그인 전 링크, 다른 사업장 링크, 푸시를 중심으로 다룬다.

| # | 문제 | 조치 |
|---|---|---|
| 1 | 로그인 전에 보관한 링크가 사업장 선택 직후 사라짐 | 사업장 진입이 끝나는 지점에서만 꺼냄 |
| 2 | 앱을 보는 중에 알림을 받기만 해도 화면 이동 | 받으면 목록만 갱신, 탭할 때만 이동 |
| 3 | 마지막 알림 응답을 JS 시작 때마다 다시 처리 | 처리한 응답을 비우고 알림 ID를 기록 |
| 4 | 푸시를 탭해도 이동하지 않음 | 서버가 보내는 `data.url`을 읽음 |
| 5 | 로그인 전에 연 shortcut 링크가 로그인 후 이어지지 않음 | 대기 목적지로 보관 |
| 6 | QR 서버 조회 중 로딩 표시가 없음 | 카메라를 연 채로 로딩 표시 |
| 7 | 로그아웃해도 보관한 링크를 비우지 않음 | 로그아웃과 세션 만료 때 비움 |
| 8 | 다른 사업장 링크는 안내만 하고 목적지를 버림 | 확인을 받고 그 사업장으로 들어가 열기 |
| 9 | 목록에 보이는 사업장인데 진입하면 안내 없이 실패 | 들어갈 수 없다고 안내 |
| 10 | 경로 없는 `myapp://`로 열면 "지원하지 않는 링크" 화면이 뜸 | 실행 중이면 화면 유지, 콜드 스타트면 홈 |

1번부터 8번까지는 원인이 두 가지로 모였다. 하나는 진입점마다 해석과 이동을 따로 한 것이다. 해석 함수 `resolveMobilePath`가 있었지만 푸시와 QR은 쓰지 않았고, 이동도 진입점마다 `router.push`를 직접 불렀다.

다른 하나는 보관한 목적지를 관리하는 주체가 없던 것이다. 딥링크 처리기는 링크를 보관했지만 shortcut은 보관하지 않았다. 언제 꺼내고 언제 비우는지도 정해져 있지 않았다.

## 판정 단계: Slack의 세 갈래를 참고한 구조

해석은 이미 있던 `resolveMobilePath`에 맡겼다. URL을 받아 목적지 데이터만 돌려주는 순수 함수다. 판정과 바로 열 수 있는 링크의 이동은 `openEntry(url, source)`가 맡았고, 진입점에서 `router.push`를 직접 부르는 코드는 모두 없앴다.

판정은 [Slack iOS 앱의 딥링크 처리](https://slack.engineering/into-the-clouds/)를 참고했다. Slack은 링크를 열기 직전에 `isReadyForPresentingURL()`을 불러 로딩 중이면 기다리고, 현재 팀이면 바로 열고, 다른 팀이면 팀을 바꾼 뒤 연다. 우리 앱도 로그인 전이면 보관하고, 같은 사업장이면 바로 열고, 다른 사업장이면 확인을 받게 했다. 앱이 지원하지 않는 링크와 외부 웹 링크는 기존 처리를 그대로 따랐다.

링크가 거칠 단계를 사슬로 잇는 [Uber의 Workflow](https://github.com/uber/RIBs/wiki/Android-Tutorial-4)는 조건이 세 단계뿐인 우리 앱에는 과했다.

## 로그인 전에 누른 링크는 왜 사라졌나

사업장을 고르면 상태가 `selected`로 바뀐다. 딥링크 처리기는 이 변화를 감지해 보관한 링크로 `push`했다. 같은 시점에 사업장 선택 화면도 약관 동의 여부를 조회한 뒤 자기 규칙대로 `replace`나 `back`을 했다. 서로를 모르는 두 곳이 각자 이동했으니 순서가 보장되지 않았다.

<figure class="diagram">
<div class="cols">
<section><strong>고치기 전: 두 곳이 각자 이동</strong>
<ol>
<li><div class="card"><small>사용자</small><b>사업장 선택</b></div></li>
<li><div class="card"><small>딥링크 처리기</small><b>보관한 링크로 push</b></div></li>
<li><div class="card"><small>같은 시점, 사업장 선택 화면</small><b>동의 여부 조회 뒤 replace나 back</b></div></li>
<li><div class="card bad"><small>늦게 실행된 이동만 남음</small><b>링크가 사라짐</b></div></li>
</ol>
</section>
<section><strong>고친 뒤: 한 곳에서 꺼내 이동</strong>
<ol>
<li><div class="card"><small>사용자</small><b>사업장 선택</b></div></li>
<li><div class="card"><small>사업장 선택 화면</small><b>약관 동의 확인</b></div></li>
<li><div class="card key"><small>사업장 선택 화면</small><b>대기 목적지를 꺼내 갈 곳 결정</b></div></li>
<li><div class="card"><small>약관 동의가 필요하면 마친 뒤</small><b>목적지로 이동</b></div></li>
</ol>
</section>
</div>
<figcaption>보관한 목적지를 꺼내는 곳을 사업장 선택 화면 하나로 모아 링크를 덮어쓸 상대를 없앴다.</figcaption>
</figure>

## 대기 목적지: 한 칸, 꺼내는 지점 하나

대기 목적지에는 네 가지를 담았다.

```ts
type PendingEntry = {
  url: string; // 해석이 끝난 최종 URL
  targetCompanyId: string | null; // 대상 사업장
  userId: string | null; // 넣을 때의 로그인 사용자, 로그인 전이면 null
  expiresAt: number; // 넣은 시각 + 10분
};
```

칸은 하나만 두고 새 링크가 오면 덮어썼다. 마지막으로 누른 링크를 사용자 의도로 봤기 때문이다.

저장 위치는 메모리로 충분했다. 앱이 종료된 상태에서 링크로 실행하면 OS가 링크를 다시 전달한다. 디스크에 남기면 다른 사용자에게 이전 사용자의 링크가 열릴 수 있었다.

보관한 목적지는 다음 경우에 버렸다.

- 넣은 지 10분이 지났을 때
- 로그인한 상태에서 넣었는데, 꺼낼 때 사용자가 바뀌어 있을 때
- 사업장 선택 화면에서 뒤로 나갔을 때
- 로그아웃하거나 세션이 만료됐을 때(7번)

대상 사업장이 있는 목적지는 그 사업장에 들어갈 때만 꺼냈다. 사업장 선택에서 나갔다가 나중에 프로필에서 직접 사업장을 바꿨을 때, 엉뚱한 문서가 열리지 않게 하기 위해서였다.

꺼내는 곳은 사업장 진입이 끝나는 지점 하나로 정했다. 로그인 전 링크, 다른 사업장 링크, 사용자가 직접 한 사업장 전환이 모두 이 지점을 지난다. 로그인 전에 보관한 링크도 여기서 이어서 열려 1번과 5번이 풀렸다.

앱 루트에서 로그인 상태 변화를 감지해 링크를 꺼내는 방식도 있었다. 하지만 우리 앱은 사업장 선택 뒤에 약관 동의 단계가 있어서, 그렇게 하면 약관 동의를 건너뛰거나 약관 동의 화면이 목적지를 덮어쓸 상황이었다. 약관 동의 화면까지 목적지를 넘기는 `returnTo`가 이미 있었으므로 그 시작점에서 꺼내는 쪽이 변경도 가장 적었다.

예외가 하나 있었다. 로그인한 상태로 종료한 앱을 링크로 다시 실행하면 세션이 복원되면서 사업장 선택 화면을 거치지 않는다. 대기 목적지에 넣으면 꺼낼 곳이 없었다.

그래서 인증을 복원하는 동안 들어온 요청은 들고 있다가 상태가 확정되면 파이프라인에 다시 넣었다. 꺼내는 지점은 늘리지 않았다. 로그인 뒤 목적지를 기존 링크 처리 코드에 넘기는 [Yelp의 방식](https://engineeringblog.yelp.com/2021/03/passwordless-login.html)을 참고했다.

## 다른 사업장 링크는 확인 후 전환으로

다른 사업장 링크를 열면 딥링크, shortcut, QR이 각각 "전환 후 다시 여세요"라는 alert를 띄우고 끝났다(8번). 카카오톡 링크나 QR은 사용자가 다시 찾기 어려워서 목적지를 버리는 비용이 컸다.

<figure class="diagram">
<ol class="flow">
<li><div class="card"><small>사업장 목록을 새로 조회</small><b>소속 여부 확인</b></div><div class="card dash"><small>소속되지 않은 사업장</small><b>안내하고 멈춤</b></div></li>
<li><div class="card key"><small>소속된 사업장</small><b>바꾸고 열지 묻기</b></div><div class="card dash"><small>닫기</small><b>전환하지 않음</b></div></li>
<li><div class="card"><small>수락하면 목적지 보관</small><b>그 사업장으로 진입</b></div></li>
<li><div class="card"><small>진입이 끝나는 지점</small><b>보관한 목적지로 이동</b></div></li>
</ol>
<figcaption>다른 사업장 링크는 소속을 확인하고 사용자가 수락한 뒤에만 사업장을 바꿔 연다.</figcaption>
</figure>

소속된 사업장이면 "A 사업장 문서예요. 사업장을 바꾸고 열까요?"라고 물었다. 소속되지 않은 사업장이면 볼 수 없다고만 안내하고 사업장 이름은 노출하지 않았다.

푸시를 탭하면 묻지 않고 여는 앱도 있다. [카카오워크](https://blog.kakaowork.com/154)는 다른 워크스페이스의 알림을 선택하면 전환 과정 없이 채팅방으로 들어간다. 반대로 [sprintable](https://github.com/moonklabs/sprintable/pull/4797)은 다른 조직의 알림을 열어도 버튼을 눌러야 조직을 바꾼다. 조직을 바꾸면 그 사용자의 토큰이 모든 기기에서 폐기되기 때문이다.

우리 앱의 첫 버전은 푸시와 링크 모두 확인을 받았다. 이유는 네 가지였다.

- 전환하면 작성 중인 폼이 사라지는데, 앱에 폼 변경을 감지하는 장치가 없었다.
- 다른 사업장 QR을 잘못 찍었을 때의 비용이 컸다.
- 링크로 자동 전환하면 외부에서 사용자의 사업장을 강제로 바꿀 수 있었다.
- "확인 → 진입" 경로 하나만 구현하면 됐다.

### 이전 사업장의 응답과 화면 정리

쿼리 캐시는 이미 invalidate가 아니라 `removeQueries`로 지우고 있었다. 여기에 전환 전 `cancelQueries`를 더해, 늦게 도착한 이전 사업장 응답이 캐시에 다시 들어가지 않게 했다.

보관한 목적지로 이동할 때는 `dismissTo(HOME)`으로 스택을 새 사업장 홈까지 정리한 뒤 `push`했다. 이전 사업장의 문서 화면이 스택에 남아 있으면, back을 눌렀을 때 이전 사업장의 문서 ID로 새 사업장 API를 부르기 때문이다.

## 푸시 탭이 동작하지 않은 이유: 서버는 url, 앱은 code

4번은 백엔드 코드를 읽다가 드러났다. 앱은 푸시의 `data.code`를 보고 이동하게 되어 있었는데, 서버가 보내는 데이터에는 `data.url`만 있었다. 앱의 `typeof data?.code === 'string'` 조건이 항상 거짓이라 푸시 탭 이동 전체가 동작하지 않았다.

<figure class="diagram">
<div class="cols">
<section><strong>고치기 전</strong>
<ol>
<li><div class="card"><small>서버</small><b>data.url만 보냄</b></div></li>
<li><div class="card bad"><small>앱</small><b>data.code를 찾지 못함</b></div></li>
<li><div class="card bad"><small>푸시를 탭하면</small><b>이동하지 않음</b></div></li>
</ol>
</section>
<section><strong>고친 뒤</strong>
<ol>
<li><div class="card"><small>서버, 변경 없음</small><b>data.url만 보냄</b></div></li>
<li><div class="card key"><small>앱</small><b>url 안의 code를 꺼냄</b></div></li>
<li><div class="card"><small>푸시를 탭하면</small><b>shortcut과 같은 경로로 이동</b></div></li>
</ol>
</section>
</div>
<figcaption>서버는 그대로 두고, 앱이 url 안의 code를 꺼내 shortcut과 같은 경로로 넘기게 했다.</figcaption>
</figure>

`url`은 카카오톡 shortcut 링크와 형식이 같았다. 그래서 shortcut, QR, 푸시가 같은 경로를 타게 됐고, 푸시 전용 라우터와 라우트 테이블은 삭제했다.

서버는 알림 수신자를 계정의 푸시 토큰으로 찾고 있었다. 앱에서 어느 사업장을 보고 있든 다른 사업장 알림이 이미 오고 있었으니, 앞의 확인 흐름은 푸시에도 필요했다.

중복 처리는 두 단계로 막았다(3번). 처리한 응답은 즉시 비워 JS가 다시 시작돼도 다시 처리되지 않게 했다. [Expo 문서의 예제](https://docs.expo.dev/versions/latest/sdk/notifications/)도 `clearLastNotificationResponse()`로 응답을 비운다. 처리한 알림 ID도 기록해서, 콜드 스타트 때 리스너와 마지막 응답으로 함께 들어오는 같은 알림을 걸러냈다.

## 목록에는 보이는데 들어갈 수 없던 사업장

사업장 목록 API보다 진입 검사의 기준이 더 엄격했다(9번). 그 사이에 걸린 사업장을 누르면 서버가 권한 없음을 돌려줬지만, 앱에서는 카드 로딩만 멈추고 안내가 뜨지 않았다. 이 오류는 HTTP 200에 담겨 와서 axios 응답 인터셉터의 성공 처리 함수가 reject했고, 같은 단계의 에러 처리 함수에 닿지 않아 세션 무효 처리로도 이어지지 않았다. 이런 응답을 한곳에서 판정하게 바꾼 과정은 [앱이 가끔 로그아웃될 때](/posts/mobile-auth-session-refresh)에 적었다.

사업장 선택의 `onError`에서 "이 사업장에 들어갈 수 없어요"라고 안내하게 했다. 이 수정은 다른 작업보다 먼저 했다. 사업장을 직접 고를 때도 이미 생길 수 있었고, 다른 사업장 링크로 진입하는 기능이 들어가면 이 경로를 더 자주 타게 되기 때문이었다.

## 앱을 쓰는 중에 링크를 받으면

Android 실기기에서는 코드 대조로 보이지 않던 문제가 더 나왔다. 앱을 쓰는 중에 링크를 받으면 보던 화면이 홈으로 바뀌었다. `+native-intent`의 [`redirectSystemPath`](https://docs.expo.dev/router/advanced/native-intent/)가 사업장 링크를 항상 `/`로 돌리고 있었다.

앱이 실행 중이면 `null`을 돌려 라우터가 이동하지 않게 하고, 콜드 스타트일 때만 `/`로 보냈다. 그 결과 확인창에서 [닫기]를 누르면 보던 화면이 유지됐고, 같은 사업장 링크는 보던 화면 위에 열려 back으로 돌아올 수 있게 됐다. 경로 없는 `myapp://`에도 같은 규칙을 적용했다(10번).

로그인 전 안내도 보이지 않았다. "로그인하면 이어서 열어 드려요"를 alert로 띄웠는데, 링크를 받는 동시에 라우트가 로그인 화면으로 바뀌면서 오버레이 정리 로직이 alert를 지웠다. toast로 바꿨다.

## 정리: 진입은 openEntry로, 꺼내는 지점은 하나로

진입 경로 문제는 대부분 여러 곳이 각자 이동하고, 보관한 목적지를 관리하는 주체가 없어서 생겼다. 그래서 진입점의 이동은 `openEntry`에 모으고, 대기 목적지는 사업장 진입이 끝나는 지점에서만 꺼냈다. 로그인 직후가 아니라 이 지점을 고른 것은 로그인과 목적지 사이에 사업장 선택과 약관 동의가 있었기 때문이다.
