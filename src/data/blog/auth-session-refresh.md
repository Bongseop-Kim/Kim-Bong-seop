---
author: Kim Bongsub
pubDatetime: 2026-10-01T00:00:00Z
title: "앱이 가끔 로그아웃될 때 — 토큰 갱신을 single-flight와 epoch로 다시 짜기"
slug: mobile-auth-session-refresh
featured: true
draft: false
tags:
  - react-native
  - expo
  - architecture
  - auth
description: 앱이 가끔 로그아웃되던 가장 큰 원인은 늘 실패하던 토큰 갱신이었다. 갱신을 고치면서 뒤이어 드러날 경합까지 single-flight와 epoch로 함께 막았다.
ogImage: ../../assets/images/blog/mobile-auth-session-refresh/cover.png
---

![session 모듈이 토큰 읽기, 갱신, 쓰기, 응답 판정을 관리하는 표지 이미지](../../assets/images/blog/mobile-auth-session-refresh/cover.png)

업무용 SaaS 모바일 앱에서 "앱이 가끔 로그아웃된다"는 문의가 이어졌다. 조사해 보니 가장 큰 원인은 토큰 갱신 요청이 서버 방식과 맞지 않아 **늘 실패한 것**이었다.

그런데 갱신만 고치면 그동안 가려져 있던 문제가 이어서 드러날 상황이었다. 갱신이 겹치거나 사업장을 바꾸는 중에 응답이 늦게 오면 멀쩡한 세션이 끊길 수 있었다. 그래서 갱신을 고치면서 앱의 세션 처리도 다시 짰다. 서버 규칙은 바꾸지 않았다.

<figure class="diagram">
<ul class="stats">
<li><b>0회</b><small>네트워크가 끊긴 채 토큰이 만료됐을 때의 로그아웃</small></li>
<li><b>3건 → 1회</b><small>동시에 온 만료 응답 수와 보낸 갱신 수</small></li>
<li><b>4건 → 1회</b><small>동시에 온 토큰 교체 응답 수와 띄운 안내 수</small></li>
</ul>
<figcaption>로컬 백엔드의 access token 만료 시간을 60초로 줄이고, 고친 앱을 Android 실기기에서 확인한 값이다.</figcaption>
</figure>

## 계정당 유효한 토큰 하나: 서버의 인증 방식

앱은 유효기간이 짧은 access token과 훨씬 긴 refresh token으로 인증했다. access token에는 사용자와 현재 사업장 정보가 들어 있다. 서버는 계정마다 Redis 슬롯을 하나씩 두고 지금 유효한 access token을 기록했다. 인증 필터는 요청마다 세 가지를 차례로 검사했다.

<figure class="diagram">
<ol class="flow">
<li><div class="card"><small>검사 1</small><b>기한이 남았나</b></div><div class="card dash"><small>지났으면</small><b>만료</b></div></li>
<li><div class="card"><small>검사 2</small><b>계정의 슬롯이 있나</b></div><div class="card dash"><small>없으면</small><b>세션 없음</b></div></li>
<li><div class="card key"><small>검사 3</small><b>슬롯의 토큰과 같나</b></div><div class="card dash"><small>다르면</small><b>다른 토큰으로 교체됨</b></div></li>
<li><div class="card"><small>모두 맞으면</small><b>요청 처리</b></div></li>
</ol>
<figcaption>새 토큰이 발급되는 순간 이전 토큰은 기한이 남아 있어도 세 번째 검사에서 걸린다.</figcaption>
</figure>

설계 전체를 좌우한 건 세 번째 검사였다. 앱은 "다른 토큰으로 교체됨"을 다른 기기에서 로그인한 것으로 해석해 로그아웃시켰다. 사업장을 바꿀 때도 서버가 새 사업장 정보를 담은 토큰을 발급해 슬롯을 교체하므로, 이전 사업장의 토큰은 그 순간 무효가 됐다.

## 늘 실패하던 갱신과 그 뒤에 가려진 문제

서버에는 별도의 갱신 엔드포인트가 없었다. 만료된 access token과 refresh token을 함께 보내면 인증 필터가 그 자리에서 새 access token을 발급하는 방식이었다. 앱의 갱신 요청을 이 방식에 맞췄다.

그동안은 갱신이 항상 실패해서 그다음 단계로 갈 일이 없었다. 갱신이 성공하기 시작하면 이어서 드러날 문제를 코드에서 찾아 정리했다.

| 코드에서 보인 문제 | 그대로 두면 |
|---|---|
| 늦게 온 만료 응답이 갱신을 또 보낸다 | 다른 요청이 받아 둔 토큰이 무효가 된다 |
| 만료 응답이 올 때마다 갱신하고 재시도한다 | 재시도가 끝나지 않는다 |
| 사업장 전환 전에 보낸 요청이 늦게 끝난다 | 로그아웃되거나 이전 사업장 데이터가 섞인다 |
| 본문으로 온 오류가 오류 인터셉터에 닿지 않는다 | 토큰이 교체돼도 로그아웃 처리 없이 오류 안내만 뜬다 |
| 토큰을 저장소에서 직접 읽는 파일이 일곱 개다 | 옛 토큰을 쓰거나 갱신하지 못하고 실패한다 |

## 동시 갱신은 공유 Promise 하나로

홈 화면을 열면 위젯 다섯 개가 동시에 요청을 보냈다. access token이 막 만료됐다면 다섯 요청이 모두 만료 응답을 받는다. 저마다 갱신을 보내면 서버는 새 토큰을 발급할 때마다 슬롯을 덮어쓰고, 마지막 토큰만 유효하게 남는다. 먼저 받은 토큰으로 재시도한 요청은 "다른 토큰으로 교체됨"을 받고, 앱은 로그아웃된다.

기존 코드에는 이를 막으려는 대기 큐가 이미 있었다. 첫 요청만 갱신을 보내고 나머지는 콜백을 큐에 넣고 기다렸다. 문제는 갱신이 실패했을 때였다. 큐를 비우기만 해서 대기하던 요청은 실패 통보를 받지 못했고, 화면에서는 로딩 스피너가 끝나지 않았다.

그래서 큐를 공유 Promise(single-flight)로 바꿨다. 진행 중인 갱신의 Promise를 모듈 변수에 하나 두고 모두가 그것을 기다린다.

```ts
let refreshing: Promise<string> | null = null;

function refresh() {
  // 비어 있을 때만 갱신을 시작하고, 나머지는 같은 Promise를 받는다
  refreshing ??= doRefresh().finally(() => {
    refreshing = null;
  });
  return refreshing;
}
```

<figure class="diagram">
<ol class="flow">
<li><div class="card"><small>다섯 요청</small><b>동시에 만료 응답</b></div></li>
<li><div class="card key"><small>첫 요청</small><b>갱신 한 번 전송</b></div></li>
<li><div class="card"><small>나머지 네 요청</small><b>같은 Promise 대기</b></div><div class="card dash"><small>갱신이 실패하면</small><b>모두 실패를 받음</b></div></li>
<li><div class="card"><small>다섯 요청</small><b>새 토큰으로 재시도</b></div></li>
</ol>
<figcaption>만료 응답이 다섯 개여도 갱신은 한 번만 나가고, 성공이든 실패든 모두 같은 결과를 받는다.</figcaption>
</figure>

[WorkOS의 글](https://workos.com/blog/oauth-refresh-token-race-condition)도 프로세스 안의 중복 갱신을 같은 방식으로 합친다. [iO의 사례](https://techhub.iodigital.com/articles/fixing-oauth-race-conditions-ios-mobile-app)는 iOS 위젯이 앱과 다른 프로세스에서 토큰을 갱신해 파일 락을 썼다. 우리 앱에는 별도 프로세스가 없어 메모리의 Promise 하나로 충분했다.

갱신이 확정 실패했을 때 세션을 끊는 판단은 `doRefresh` 안에 뒀다. 처음에는 인터셉터에 두려고 했지만, 파일 다운로드처럼 인터셉터 밖에서 갱신을 부르는 경로에도 같은 판단이 필요했다.

### 늦게 온 만료 응답과 재시도 제한

공유 Promise에도 빈틈이 하나 있었다. 갱신이 끝나면 변수가 `null`로 돌아가므로, 그 뒤에 만료 응답을 받은 요청은 진행 중인 갱신이 없다고 보고 갱신을 또 보낸다. 그래서 요청마다 들고 나간 토큰을 `_sentToken`으로 기록하고, 갱신하기 전에 지금 메모리의 토큰과 비교하게 했다.

<figure class="diagram">
<div class="cols">
<section><strong>비교하지 않으면</strong>
<ol>
<li><div class="card"><small>1번부터 5번 요청</small><b>갱신 끝, 새 토큰 받음</b></div></li>
<li><div class="card"><small>6번 요청</small><b>늦게 만료 응답 받음</b></div></li>
<li><div class="card"><small>6번 요청</small><b>갱신을 또 보냄</b></div></li>
<li><div class="card bad"><small>1번부터 5번의 새 토큰</small><b>교체되어 무효</b></div></li>
</ol>
</section>
<section><strong>보낸 토큰과 비교하면</strong>
<ol>
<li><div class="card"><small>1번부터 5번 요청</small><b>갱신 끝, 새 토큰 받음</b></div></li>
<li><div class="card"><small>6번 요청</small><b>늦게 만료 응답 받음</b></div></li>
<li><div class="card key"><small>보낸 토큰과 지금 토큰이 다름</small><b>갱신 없이 재시도만</b></div></li>
<li><div class="card"><small>1번부터 5번의 새 토큰</small><b>그대로 유효</b></div></li>
</ol>
</section>
</div>
<figcaption>보낸 토큰이 지금 토큰과 다르면 이미 누군가 갱신을 끝낸 것이므로 다시 갱신하지 않는다.</figcaption>
</figure>

새 토큰으로 재시도했는데 또 만료 응답이 오는 경우도 막아야 했다. 서버 시계가 틀렸거나 서버가 비정상적으로 짧은 토큰을 준 경우다. 기존 코드는 만료 응답마다 갱신을 다시 보내서 멈출 조건이 없었다. 재시도한 요청에 `_retried` 플래그를 세우고, 그 요청이 또 만료 응답을 받으면 로그아웃으로 정리하게 했다. [OkHttp 인증 레시피](https://github.com/square/okhttp/blob/master/docs/recipes.md)도 시도 횟수에 상한을 두는 예를 보여 준다.

## 사업장 전환 중 늦게 도착한 응답: epoch

A 사업장에서 문서 목록을 스크롤하다가 B 사업장으로 바꾸는 경우가 있다. 전환 직전에 목록이 다음 페이지를 A 토큰으로 요청했다면, 그 요청은 슬롯이 B 토큰으로 바뀐 뒤에 서버에 닿을 수 있다. 그래서 요청마다 세대 번호(epoch)를 적어 두고, 사업장을 바꿀 때 번호를 올려 이전 번호의 응답을 버리게 했다. 다른 사업장의 링크로 들어와 전환하는 흐름은 [딥링크·푸시·QR 진입을 한 파이프라인으로](/posts/mobile-entry-navigation-design)에 적었다.

<figure class="diagram">
<div class="cols">
<section><strong>epoch가 없으면</strong>
<ol>
<li><div class="card"><small>목록 화면</small><b>A 토큰으로 요청</b></div></li>
<li><div class="card"><small>전환 요청을 받은 서버</small><b>슬롯을 B 토큰으로 교체</b></div></li>
<li><div class="card bad"><small>늦게 닿은 A 요청</small><b>다른 토큰으로 교체됨</b></div></li>
<li><div class="card bad"><small>앱</small><b>로그아웃</b></div></li>
</ol>
</section>
<section><strong>epoch가 있으면</strong>
<ol>
<li><div class="card"><small>목록 화면, epoch 7</small><b>A 토큰으로 요청</b></div></li>
<li><div class="card key"><small>전환 요청을 보내기 직전</small><b>epoch를 8로 올림</b></div></li>
<li><div class="card"><small>epoch 7의 응답</small><b>결과와 상관없이 버림</b></div></li>
<li><div class="card"><small>앱, epoch 8</small><b>B 토큰 저장</b></div></li>
</ol>
</section>
</div>
<figcaption>전환 전에 보낸 요청의 응답을 버리면 사업장만 바꾼 사용자가 로그아웃되지 않는다.</figcaption>
</figure>

반대로 A 토큰 요청이 제때 성공하면 A 사업장 권한으로 받은 데이터가 B 사업장 화면에 섞일 수 있었다. 이 응답도 epoch가 다르므로 함께 버려진다. epoch는 사업장 전환, 로그인, 로그아웃 때 하나씩 올린다.

```ts
// 단순화한 예
let epoch = 0;
const begin = () => ++epoch; // 사업장 전환은 요청을 보내기 직전에 부른다

// 요청을 보낼 때
config._epoch = epoch;

// 응답이 오면 판정하기 전에
if (config._epoch !== epoch) throw new CanceledError();

// 새 토큰은 같은 세대일 때만 저장한다
const commit = (from: number, tokens: Tokens) => {
  if (from === epoch) save(tokens);
};
```

가장 신경 쓴 건 epoch를 올리는 시점이었다. B 토큰을 받은 뒤에 올리면 늦다. A 요청의 응답이 B 토큰보다 먼저 올 수 있기 때문이다. 그래서 전환 요청을 보내기 직전에 올렸다. 웹은 이미 같은 방식을 쓰고 있었다.

로그인도 처음에는 요청 전에 epoch를 올리려고 했지만, 토큰을 저장할 때 함께 올리는 쪽으로 바꿨다. 로그인 화면에는 경쟁할 세션이 없고, 이전 세션은 로그아웃이나 세션 무효 처리에서 이미 끝났기 때문이다. 덕분에 로그인을 호출하는 세 곳은 고치지 않았다.

epoch 하나로 다음 경우도 함께 막았다.

- 계정 X에서 로그아웃하고 Y로 로그인했는데, X 때 보낸 요청이 늦게 "세션 없음"을 받아 Y를 로그아웃시키는 경우
- X 때 시작한 갱신이 Y 로그인 뒤에 끝나 X 토큰을 Y 세션에 저장하는 경우
- "다른 토큰으로 교체됨"이 동시에 여러 건 와서 안내가 여러 번 뜨는 경우. 첫 번째가 epoch를 올려 나머지는 버려진다

저장 직전의 확인은 WorkOS의 글이 말하는 조건부 쓰기와 같은 역할을 한다. 락은 유효시간이 지나면 풀려서 둘이 동시에 들어갈 수 있으므로, 저장할 때 버전을 확인하고 이미 바뀌었으면 쓰지 말라는 내용이다.

전환 요청 자체가 만료 응답을 받으면 갱신한 뒤 한 번 재시도한다. 이 요청은 본문에도 access token을 싣기 때문에, 재시도할 때 본문의 토큰도 새 값으로 바꾸게 했다.

## 번호는 같은데 뜻이 다른 오류 응답

서버가 오류를 알리는 경로는 두 가지였다. 인증 필터는 오류 번호를 HTTP status에 실었고, 컨트롤러는 HTTP status를 200으로 두고 본문에 실었다. 그중 한 번호는 어느 경로로 오느냐에 따라 뜻이 달랐다.

<figure class="diagram">
<div class="cols">
<section><strong>HTTP status로 오면</strong>
<ol>
<li><div class="card"><small>보낸 곳</small><b>인증 필터</b></div></li>
<li><div class="card"><small>뜻</small><b>토큰 위조</b></div></li>
<li><div class="card"><small>앱이 할 일</small><b>로그아웃</b></div></li>
</ol>
</section>
<section><strong>200 응답의 본문으로 오면</strong>
<ol>
<li><div class="card"><small>보낸 곳</small><b>컨트롤러</b></div></li>
<li><div class="card"><small>뜻</small><b>이 사업장에 접근 권한 없음</b></div></li>
<li><div class="card key"><small>앱이 할 일</small><b>세션 유지</b></div></li>
</ol>
</section>
</div>
<figcaption>번호만 보고 로그아웃시키면 권한 없는 사업장을 누른 사용자까지 로그아웃된다.</figcaption>
</figure>

본문으로 온 오류는 처리되는 곳도 달랐다. 성공 인터셉터가 본문을 열어 보고 reject했는데, 이 reject는 오류 인터셉터로 가지 않고 호출자에게 바로 갔다. [axios가 인터셉터 쌍을 `then(fulfilled, rejected)`로 연결](https://github.com/axios/axios/blob/v1.x/lib/core/Axios.js)하기 때문이다. 그래서 "다른 토큰으로 교체됨"이 본문으로 오면 로그아웃 처리 없이 "오류가 발생했습니다"만 떴다.

두 인터셉터가 같은 함수로 판정하게 했다. 전달 경로를 함께 넣고, 새 번호가 생기면 판정표에 한 줄만 더한다. "다른 토큰으로 교체됨"과 "세션 없음"은 본문으로 와도 세션 무효로 처리한다.

```ts
// 단순화한 예. 번호 대신 이름으로 적었고, 메시지를 함께 보는 부분은 뺐다
// REJECTED가 경로에 따라 뜻이 다른 번호다
type Verdict = 'expired' | 'replaced' | 'ended' | 'siteDenied' | 'transient';

const RULES: Record<'status' | 'body', Record<string, Verdict>> = {
  status: { EXPIRED: 'expired', REPLACED: 'replaced', REJECTED: 'ended' /* ... */ },
  body: { REJECTED: 'siteDenied' /* ... */ },
};

const classifyAuthResponse = (via: 'status' | 'body', code: string): Verdict =>
  RULES[via][code] ?? 'transient';
```

### 일시 오류로는 로그아웃하지 않기

판정표에 없는 응답은 일시 오류로 보고 세션을 유지했다. 네트워크가 끊겨 갱신에 실패한 건 토큰 문제가 아니다. 갱신이 실패하면 서버가 refresh token이 무효라고 명확히 응답했을 때만 로그아웃하게 했다. 네트워크가 끊기는 곳에서도 쓰는 앱이라 이 구분이 특히 중요했다.

[AWS Amplify의 `TokenOrchestrator`](https://github.com/aws-amplify/amplify-js/blob/main/packages/auth/src/providers/cognito/tokenProvider/TokenOrchestrator.ts)도 토큰을 지워도 되는 오류를 허용 목록으로 고정하고, 서비스 장애나 요청 제한에는 토큰을 지우지 않는다. [CerberAuth의 글](https://www.cerberauth.com/blog/refresh-token-rotation-integration-challenges/)은 갱신 실패를 모두 토큰 무효로 다루는 것을 불필요한 로그아웃의 가장 큰 원인으로 꼽았다.

## 토큰 읽기는 메모리 한 곳에서

기존 앱은 토큰을 SecureStore에 넣어 두고 필요할 때마다 꺼냈다. SecureStore 읽기와 쓰기는 비동기라서, 로그인 중에 읽으면 새 access token과 옛 refresh token이 섞일 수 있었다. 파일 다운로드와 이미지 쪽은 갱신 규칙을 몰라 토큰이 만료되면 그냥 실패했다. 이미지 뷰어는 화면을 처음 열 때 읽은 토큰을 계속 들고 있어서 갱신 뒤에도 옛 토큰을 쓰는 구조였다.

그래서 SecureStore의 토큰은 `session` 모듈만 읽고 쓰게 했다.

<figure class="diagram">
<ol class="stack">
<li><div class="card"><b>API 요청, 파일, 이미지, React 화면</b><small>메모리의 토큰을 읽는다</small></div></li>
<li><div class="card key"><b>session 모듈</b><small>토큰과 epoch를 메모리에 둔다</small></div></li>
<li><div class="card"><b>SecureStore</b><small>앱을 시작할 때 한 번 읽고, 쓰기는 차례로 한다</small></div></li>
</ol>
<figcaption>SecureStore의 토큰을 다루는 곳은 session 모듈 하나이고, 나머지는 모두 메모리에서 읽는다.</figcaption>
</figure>

React 컴포넌트는 `useSyncExternalStore`로 토큰을 구독하게 했다. 파일 다운로드와 이미지는 `session.withFreshToken`으로 감쌌다. 만료 응답을 받으면 같은 갱신을 공유하고 한 번만 재시도한다. [AppAuth의 `performActionWithFreshTokens`](https://github.com/openid/AppAuth-Android/blob/master/library/java/net/openid/appauth/AuthState.java)와 같은 발상이다.

규칙이 다시 흐트러지지 않게 ESLint로도 막았다. `session` 모듈과 테스트 밖에서 토큰 저장 키를 쓰면 `no-restricted-syntax` 에러가 난다.

## 정리: 규칙 네 개

로그아웃의 가장 큰 원인은 갱신 요청이었다. 그것만 고치고 뒤따라 드러날 증상을 하나씩 고치는 대신, 규칙 네 개로 함께 막는 쪽을 택했다.

1. 토큰은 메모리 한 곳에서 읽는다.
2. 토큰을 저장하기 직전에 아직 같은 epoch인지 확인한다.
3. 갱신은 한 번에 하나만 보내고, 재시도는 한 번만 한다.
4. 응답은 전달 경로까지 보고 함수 한 곳에서 판정한다.
