---
author: Kim Bongsub
pubDatetime: 2026-11-09T12:00:00Z
title: "토큰을 화면 JS에서 떼어 내기 — Next.js proxy 헤더 주입과 CSRF, 10MB 본문 잘림"
slug: nextjs-token-cookie-httponly-proxy
featured: false
draft: true
tags:
  - security
  - nextjs
  - auth
  - architecture
ogImage: ../../assets/images/blog/nextjs-token-cookie-httponly-proxy/cover.png
description: 백엔드는 그대로 두고 토큰을 HttpOnly 쿠키로 옮겨 Next.js proxy가 인증 헤더를 붙이게 했다. 이 구조에서 새로 생기는 CSRF와 10MB 본문 잘림도 함께 막았다.
---

![브라우저의 HttpOnly 쿠키가 proxy를 거쳐 API로 가는 흐름을 세 카드로 보여 주는 토큰을 화면 JS에서 떼어 내기 표지 이미지](../../assets/images/blog/nextjs-token-cookie-httponly-proxy/cover.png)

업무용 SaaS의 출시 전 검수에서 토큰 쿠키에 HttpOnly·Secure·SameSite가 없다는 결함이 나왔다. 웹앱은 Next.js 16과 next-auth, 백엔드는 Spring이고, access 토큰과 refresh 토큰을 화면 JS가 `document.cookie`로 읽을 수 있었다.

쿠키 옵션 한 줄로 끝나는 일이 아니었다. 화면 코드가 그 토큰을 읽어 인증 헤더에 붙이고 있었기 때문이다. 그래서 **백엔드는 그대로 두고, 헤더 붙이는 일을 화면 JS에서 Next 서버의 `proxy.ts`로 옮겼다.**

<figure class="diagram">
<div class="cols">
<section><strong>이전: 화면 JS가 붙인다</strong>
<ol>
<li><div class="card"><small>토큰 쿠키</small><b>JS가 읽을 수 있음</b></div></li>
<li><div class="card"><small>화면 JS</small><b>토큰을 읽어 헤더에 붙임</b></div></li>
<li><div class="card"><small>Next 서버</small><b>요청을 그대로 넘김</b></div></li>
<li><div class="card"><small>Spring</small><b>Authorization 헤더로 인증</b></div></li>
</ol>
</section>
<section><strong>이후: proxy가 붙인다</strong>
<ol>
<li><div class="card"><small>토큰 쿠키(HttpOnly)</small><b>JS가 읽을 수 없음</b></div></li>
<li><div class="card"><small>화면 JS</small><b>헤더 없이 요청만 보냄</b></div></li>
<li><div class="card key"><small>Next 서버의 proxy</small><b>쿠키에서 꺼내 헤더에 붙임</b></div></li>
<li><div class="card"><small>Spring</small><b>Authorization 헤더로 인증</b></div></li>
</ol>
</section>
</div>
<figcaption>토큰을 헤더에 붙이는 곳이 화면 JS에서 Next 서버로 바뀌었고, Spring은 전과 같은 헤더로 인증한다.</figcaption>
</figure>

이 구조는 새 문제를 두 가지 만든다. 헤더가 자동으로 붙어 CSRF를 따로 막아야 하고, proxy를 지나는 요청 본문은 기본값으로 10MB에서 잘린다. 구조와 상관없이 원래부터 있던 토큰 누출은 마지막에 따로 적었다.

## HttpOnly만 붙이면 깨지는 곳

[HttpOnly 쿠키](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie#httponly)는 JS가 읽지 못하지만 `fetch`로 보내는 요청에는 그대로 실린다. 옵션만 켜면 쿠키는 계속 서버로 가고, 토큰을 직접 다루던 화면 코드가 깨진다.

| 화면 JS가 하던 일 | HttpOnly만 붙이면 |
|---|---|
| 토큰을 읽어 `Authorization` 헤더에 붙인다(15곳) | 붙일 토큰을 읽지 못한다 |
| 토큰 쿠키가 있는지로 로그인 여부를 판단한다(5곳) | 늘 "로그인 안 됨"이 된다 |
| 토큰 갱신이나 사업장 전환 때 새 토큰을 쿠키에 쓴다 | 읽지도 쓰지도 못한다 |
| 로그아웃할 때 쿠키를 지운다(38곳) | 지우지 못한다 |

## 요청이 모이는 길목에서 헤더 붙이기

화면에서 백엔드로 가는 요청은 업로드와 에디터까지 모두 Next의 rewrite 경로 하나를 거쳤다. 이 글에서는 `/backend`로 줄여 쓴다. `next.config.js`의 rewrites가 이 경로를 Spring으로 넘긴다.

Next.js 16에서 middleware의 이름이 proxy로 바뀌었다. proxy는 [rewrites보다 먼저 실행되고, rewrite 대상에 보낼 요청 헤더를 바꿀 수 있다](https://nextjs.org/docs/app/api-reference/file-conventions/proxy). 그래서 `/backend` 요청마다 proxy가 HttpOnly 쿠키에서 토큰을 꺼내 `Authorization`에 넣게 했다. 화면 코드 15곳은 헤더를 붙이던 줄만 지우면 됐다.

```ts
// proxy.ts, 단순화한 예
export default async function proxy(req: NextRequest) {
  if (!req.nextUrl.pathname.startsWith('/backend/')) {
    return pageAuth(req); // 화면 경로는 기존 withAuth
  }
  if (req.method !== 'GET' && !isSameOrigin(req)) {
    return new NextResponse(null, { status: 403 }); // CSRF 절에서 설명
  }
  const headers = new Headers(req.headers);
  if (req.cookies.has('loggedin')) { // 로그인 표시 쿠키
    const token = req.cookies.get('access_token')?.value;
    if (token) headers.set('Authorization', token);
  }
  return NextResponse.next({ request: { headers } });
}
```

마지막 줄의 `request`를 빠뜨리면 안 된다. `NextResponse.next({ headers })`는 [헤더를 브라우저로 보내는 응답에 싣는다](https://nextjs.org/docs/app/api-reference/functions/next-response#next). next-auth의 `withAuth`는 화면 경로에만 남겼다. `/backend`에도 적용하면 로그인하지 않은 API 호출이 로그인 페이지로 튕긴다.

요청이 이미 한 길목으로 모여 있어 새 프록시는 필요 없었다. 다른 방법은 이런 이유로 고르지 않았다.

- **Route Handler로 프록시를 새로 만들기:** rewrite가 하는 일을 코드로 다시 짜야 한다.
- **access 토큰을 화면 메모리에 두기:** 서버 렌더링도 토큰을 써야 하는데, 서버는 화면의 메모리를 볼 수 없다.
- **백엔드가 HttpOnly 쿠키를 직접 내려 주기:** 헤더로 인증하는 모바일 앱까지 두 방식을 다 받아야 하고, 인증 필터와 갱신, 로그아웃을 다시 짜야 한다.
- **next-auth 세션 쿠키에 토큰을 넣고 `getToken()`으로 꺼내기:** jwt 콜백에 무한 재귀를 경고하는 주석이 이미 있어, 출시 전에 손대기엔 위험했다.

이 구조가 막는 것은 스크립트가 토큰 값을 읽어 가는 일까지다. 악성 스크립트가 화면에서 실행되면 토큰을 몰라도 [사용자 대신 요청을 보낼 수 있다](https://www.rfc-editor.org/rfc/rfc10017.html#section-5.1.4). 스크립트 실행 자체를 막는 일은 CSP(Content Security Policy) 같은 다른 방어선의 몫으로 남겼다.

## 갱신과 로그아웃은 Next 서버 API로

갱신은 proxy에서 처리할 수 없었다. proxy는 rewrite한 요청의 응답을 보지 못해 만료 응답이 왔는지 알 수 없다. 갱신 요청을 proxy에 태우기만 하면 백엔드가 새 토큰을 응답 본문으로 주므로 토큰이 다시 JS에 노출된다. 그래서 갱신을 맡는 Next 서버 API를 따로 뒀다.

<figure class="diagram">
<ol class="flow">
<li><div class="card"><small>화면 JS</small><b>만료 응답 받음</b></div></li>
<li><div class="card"><small>화면 JS</small><b>갱신 API 호출</b></div></li>
<li><div class="card key"><small>Next 서버 API</small><b>쿠키의 토큰으로 갱신</b></div></li>
<li><div class="card"><small>새 토큰</small><b>HttpOnly 쿠키로 저장</b></div></li>
</ol>
<figcaption>새 토큰은 HttpOnly 쿠키로만 저장되고, 화면 JS는 갱신이 성공했는지만 돌려받는다.</figcaption>
</figure>

사업장 전환도 같은 API에서 처리했다. 토큰을 직접 들고 갱신하는 모바일 앱 쪽은 [앱의 토큰 갱신을 single-flight와 epoch로 다시 짠 글](/posts/mobile-auth-session-refresh)에서 다뤘다.

로그인 여부는 토큰이 들어 있지 않은 표시 쿠키(`loggedin=1`)로 판단하게 했다. 화면마다 확인 API를 부르면 요청이 하나씩 늘어난다. 표시 쿠키는 토큰과 함께 저장하고 함께 지우며, proxy는 이 쿠키가 있을 때만 헤더를 붙인다. 기존 로그아웃 38곳은 JS로 표시 쿠키를 지우므로 그대로 로그아웃이 된다. 서버의 로그아웃 API는 토큰 쿠키도 만료시킨다. 로그아웃한 토큰은 백엔드에서 이미 무효 처리된다.

이전 쿠키를 HttpOnly로 옮겨 심는 코드는 만들지 않았다. 출시 전이라 한 번 다시 로그인하는 것으로 감수했다.

## 헤더가 자동으로 붙으면 다시 열리는 CSRF

CSRF(Cross-Site Request Forgery)는 다른 사이트가 사용자의 로그인 상태를 이용해 요청을 보내는 공격이다. 이전에는 화면 JS가 토큰을 헤더에 직접 붙였다. 다른 사이트는 이 헤더를 붙일 수 없으니 사실상 CSRF가 막혀 있었다. proxy가 쿠키를 보고 헤더를 자동으로 붙이면 이 방어가 사라진다.

백엔드에는 로그인 사용자의 쓰기 요청에 서버가 발급한 일회용 토큰을 요구하는 검사가 이미 있었다. 이 검사에만 기대지 않고, proxy가 헤더를 붙이기 전에 요청의 출처(origin)를 확인하게 했다. 대상은 proxy가 헤더를 붙이는 요청 중 GET이 아닌 전부다.

<figure class="diagram">
<ol class="flow">
<li><div class="card"><small>브라우저</small><b>SameSite=Lax 쿠키</b></div><div class="card dash"><small>다른 사이트의 POST</small><b>쿠키가 빠짐</b></div></li>
<li><div class="card key"><small>Next proxy</small><b>출처 확인 뒤 헤더 붙임</b></div><div class="card dash"><small>다른 출처의 쓰기 요청</small><b>403으로 거절</b></div></li>
<li><div class="card"><small>Spring</small><b>일회용 토큰 확인</b></div><div class="card dash"><small>토큰이 없으면</small><b>거절</b></div></li>
</ol>
<figcaption>SameSite가 거르지 못한 다른 출처의 쓰기 요청도 proxy에서 403으로 끝난다.</figcaption>
</figure>

```ts
// 단순화한 예
function isSameOrigin(req: NextRequest) {
  const site = req.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  // 헤더가 없으면 Origin을 허용 목록과 대조한다
  const origin = req.headers.get('origin');
  return origin !== null && ALLOWED_ORIGINS.includes(origin); // 둘 다 없으면 거절
}
```

[`Sec-Fetch-Site`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Sec-Fetch-Site)는 브라우저가 붙이고 JS가 바꿀 수 없는 헤더다. https처럼 신뢰할 수 있는 주소로 보낼 때만 붙기 때문에 없는 경우도 처리해야 한다. [OWASP의 CSRF 방어 문서](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)는 이때 `Origin` 같은 표준 헤더로 대신 확인하는 것을 필수로 본다.

쿠키의 SameSite는 Lax로 정했다. Strict로 하면 QR이나 메일 링크로 들어오는 첫 이동에서 쿠키가 빠지고, None은 CSRF 위험이 커진다. Lax가 있어도 출처 검사는 필요하다. [SameSite는 하위 도메인이 다른 주소도 같은 사이트로 보고](https://developer.mozilla.org/en-US/docs/Web/Security/Attacks/CSRF), OWASP도 이를 보조 수단으로만 본다.

Secure 속성은 서비스 주소(`NEXTAUTH_URL`)가 https일 때만 붙였다. [http 주소는 localhost가 아니면 Secure 쿠키를 저장할 수 없어](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie#secure), 항상 붙이면 사내 IP로 개발 서버에 접속할 때 로그인이 깨진다.

이 검사는 GET을 그대로 통과시킨다. 같은 구조를 쓰려면 GET으로 데이터를 바꾸는 API가 없어야 하고, [OWASP도 상태를 바꾸는 일에 GET을 쓰지 말라고 한다](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).

## 기본값 10MB에서 잘리는 업로드 본문

proxy를 쓰면 [Next.js가 요청 본문을 메모리에 복사해 둔다](https://nextjs.org/docs/app/api-reference/config/next-config-js/proxyClientMaxBodySize). proxy와 그 뒤의 처리가 본문을 각각 읽을 수 있게 하기 위해서다. 이 복사본의 한도가 `proxyClientMaxBodySize`이고, 사용 중인 16.2.1의 기본값은 10MB다. 백엔드의 업로드 한도는 50MB였다.

<figure class="diagram">
<ol class="bars">
<li style="--w:20"><span>10MB</span><b>전달</b></li>
<li class="cut">proxy 기본 한도</li>
<li class="bad" style="--w:100"><span>50MB</span><b>잘림</b></li>
</ol>
<figcaption>백엔드는 50MB까지 받지만, 기본값을 그대로 두면 10MB를 넘는 본문은 앞 10MB만 넘어간다.</figcaption>
</figure>

한도를 넘어도 Next는 요청을 거절하지 않고 앞 10MB만 넘긴다. 잘렸다는 사실은 Next 서버 콘솔의 경고에만 남아서, 브라우저가 받은 오류만 보고는 원인을 알기 어렵다.

```text
Request body exceeded 10MB for /backend/<경로>. Only the first 10MB will be available unless configured. ...
```

그래서 한도를 백엔드에 맞춰 올렸다.

```js
// next.config.js, 단순화한 예
experimental: {
  proxyClientMaxBodySize: 50 * 1024 * 1024, // 백엔드 업로드 한도 이상
},
```

업로드 경로만 proxy의 matcher에서 뺄 수는 없었다. 그러면 업로드 요청에 인증 헤더를 붙일 수 없다. 한도를 올릴 때는 서버 메모리도 함께 본다. 파일을 멀티파트로 올리면 본문에 파일 말고 다른 내용도 붙으므로, 백엔드 한도가 파일 기준이라면 조금 더 크게 잡아야 한다. 이 설정은 아직 `experimental`이고, [15.5.5](https://github.com/vercel/next.js/releases/tag/v15.5.5) 이후의 15.5 버전에서는 이름이 `middlewareClientMaxBodySize`다.

## 원래부터 있던 누출: next-auth 세션 응답

CSRF와 본문 잘림은 구조를 바꾸면서 생긴 문제지만, 이 누출은 그 전부터 있었다. next-auth의 `session` 콜백이 JWT 전체를 `session.user`에 넣고 있었다. 화면 JS가 `getSession()`을 부르면 access 토큰과 refresh 토큰을 그대로 받을 수 있었다. 쿠키를 HttpOnly로 바꿔도 남는 길이었다.

next-auth는 [기본으로 토큰의 일부만 세션에 넣고](https://next-auth.js.org/configuration/callbacks#session-callback), 더 넣을 값은 콜백에서 직접 정하게 한다. 화면에서 세션의 토큰을 쓰는 곳은 없었으므로 콜백에서 두 토큰을 뺐다.

```ts
// 단순화한 예
session({ session, token }) {
  const { accessToken, refreshToken, ...user } = token;
  session.user = user;
  return session;
}
```

토큰 원문을 돌려주는 API도 있었는데, 호출하는 곳이 없어 지웠다. 서버가 HttpOnly 쿠키를 읽어 응답으로 돌려주면 HttpOnly로 바꾼 의미가 없다.

## 정리: 헤더 붙이는 곳을 옮길 때 확인할 것

요청이 이미 rewrite 경로 하나로 모여 있어서 헤더 주입과 CSRF 검사를 `proxy.ts` 한 곳에 둘 수 있었다. 그 대가로 CSRF와 본문 한도를 직접 챙겨야 했다. 같은 구조로 옮긴다면 다섯 가지를 확인한다.

1. 백엔드로 가는 요청이 모두 proxy를 지나는가
2. GET이 아닌 요청은 헤더를 붙이기 전에 출처를 확인하는가
3. GET으로 데이터를 바꾸는 API가 없는가
4. proxy의 본문 한도가 백엔드의 업로드 한도보다 조금 큰가
5. 세션 응답이나 다른 API가 토큰을 화면에 돌려주지 않는가
