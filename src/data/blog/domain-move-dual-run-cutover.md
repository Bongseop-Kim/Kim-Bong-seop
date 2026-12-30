---
author: Kim Bongsub
pubDatetime: 2026-11-20T09:00:00Z
title: "결제가 붙은 쇼핑몰 도메인 옮기기 — 두 도메인 동시 운영과 전환 순서"
slug: domain-move-dual-run-cutover
featured: false
draft: false
tags:
  - architecture
  - auth
  - cloudflare
ogImage: ../../assets/images/blog/domain-move-dual-run-cutover/cover.png
description: 결제와 소셜 로그인이 붙은 쇼핑몰의 도메인을 .shop에서 .com으로 옮기면서, 두 도메인을 함께 운영하다가 전환한 순서와 이유를 정리했다.
---

![파란 배경에 쇼핑몰 도메인을 .shop에서 .com으로 제목과, essesion.shop과 essesion.com 주소창이 같은 서버 하나로 이어지고 .shop에서 .com으로 301 화살표가 내려가는 표지 이미지](../../assets/images/blog/domain-move-dual-run-cutover/cover.png)

넥타이 맞춤 제작 커머스 essesion의 주소를 `essesion.shop`에서 `essesion.com`으로 옮겼다. 코드는 문자열 치환에 가까웠고 어려운 쪽은 순서였다. 결제사와 소셜 로그인 콘솔이 주소를 등록받고 있어서, 무엇을 먼저 바꾸느냐에 따라 결제나 로그인이 막히는 구간이 생긴다.

그래서 `.com`을 먼저 띄워 `.shop`과 함께 운영했다. 결제사인 토스페이먼츠에는 전환에 필요한 변경을 모두 준비한 다음 주소 변경을 신청했다. 승인과 `.com` 실결제를 확인한 뒤 11월 19일에 전환했다.

<figure class="diagram">
<div class="scroll">
<div class="board" role="img" aria-label="세 시기로 나눈 전환 시간표. 11월 12일부터 준비하고 신청하는 동안 .shop은 계속 운영하고, .com은 함께 운영하며 소셜 로그인을 시험하고, 결제는 .shop에서 한다. 토스가 승인한 뒤에는 .com에서 실결제 1건을 하고, 이때 .shop 결제가 막힐 수 있다. 11월 19일 전환한 뒤에는 .shop을 302로, 하루 뒤 301로 .com에 넘기고 결제는 .com에서 한다." style="--h: 720">
<div class="zone" style="--x: 130; --y: 30; --w: 410; --h: 660">11월 12일부터 준비, 신청</div>
<div class="zone" style="--x: 552; --y: 30; --w: 420; --h: 660">토스 승인 뒤</div>
<div class="zone" style="--x: 984; --y: 30; --w: 586; --h: 660">11월 19일 전환 뒤</div>
<span class="note" style="--x: 30; --y: 180">.shop</span>
<span class="note" style="--x: 30; --y: 370">.com</span>
<span class="note" style="--x: 30; --y: 560">결제</span>
<div class="card" style="--x: 150; --y: 115; --w: 802; --h: 170"><small>기존 주소</small><b>계속 운영</b></div>
<div class="card" style="--x: 1004; --y: 115; --w: 546; --h: 170"><small>302, 하루 뒤 301</small><b>.com으로 리다이렉트</b></div>
<div class="card" style="--x: 150; --y: 305; --w: 370; --h: 170"><small>함께 운영</small><b>소셜 로그인 시험</b></div>
<div class="card" style="--x: 572; --y: 305; --w: 380; --h: 170"><small>승인 직후</small><b>실결제 1건</b></div>
<div class="card" style="--x: 1004; --y: 305; --w: 546; --h: 170"><small>301로 바꾸기 전 확인</small><b>소셜 로그인 4종, 결제와 취소</b></div>
<div class="card" style="--x: 150; --y: 495; --w: 370; --h: 170"><small>등록 주소 .shop</small><b>.shop에서 결제</b></div>
<div class="card key" style="--x: 572; --y: 495; --w: 380; --h: 170"><small>줄이려는 구간</small><b>.shop 결제가<br />막힐 수 있다</b></div>
<div class="card" style="--x: 1004; --y: 495; --w: 546; --h: 170"><small>등록 주소 .com</small><b>.com에서 결제</b></div>
</div>
</div>
<figcaption>토스가 등록 주소를 검사한다고 가정하면 승인부터 리다이렉트까지가 결제가 막힐 수 있는 구간이다. 칸의 너비는 실제 기간과 관계없다.</figcaption>
</figure>

옮긴 데 기술적 이유는 없었다. 가장 흔한 주소로 가고 싶었고, 사업용 메일 주소를 새로 만드는 시점이라 도메인도 같이 정리했다. `.shop` 1년 연장은 등록 업체 기준 약 7만 원이고 `.com`은 Cloudflare에서 연 1만 원 안팎이라 `.shop`은 연장하지 않기로 했다. 만료일은 2026년 12월 12일이었고 11월 12일에 시작했으니 기한은 한 달이었다.

essesion은 Supabase로 만들었던 서비스를 GCP에서 다시 구현한 것이다. 그 과정은 [Supabase에서 GCP로 옮긴 기록](/posts/supabase-to-gcp-migration)에 썼다. 스토어와 관리자 화면은 Cloudflare Workers에, API는 Cloud Run에 있고, API와 이미지는 Cloudflare Worker 프록시(`api.`, `assets.`)를 거친다. 혼자 운영하고 AI 코딩 에이전트와 함께 작업했다.

## 도메인에 묶여 있던 것

바꿀 곳을 먼저 셌다. 코드 안보다 밖이 많았다.

| 위치 | 도메인이 들어간 곳 |
|---|---|
| 프론트 | 빌드 시점의 API 주소, 검색 정본 주소, 사이트맵, 구조화 데이터, CSP |
| API | 프론트 주소, OAuth `redirect_uri`, CORS 허용 목록, 알림 문구의 링크 |
| DB | 상품 이미지 등 저장된 절대 URL |
| 인프라 | Worker 커스텀 도메인, 버킷 CORS, 이미지 변환 허용 소스, 가동 감시 |
| 결제 | 토스 등록 홈페이지 주소, 웹훅 주소 |
| 소셜 로그인 | 카카오·네이버·구글·애플 콘솔의 콜백 주소 |
| 알림톡 | 템플릿 버튼 링크 |
| 검색·분석 | Search Console, 네이버 서치어드바이저, GA4 |

이 가운데 결제사 등록 주소와 알림톡 템플릿은 신청하고 승인을 기다려야 했다. 전환 방식은 이 두 가지에 맞춰 정했다.

## 한 번에 바꾸지 않고 동시 운영을 택한 이유

가장 가벼운 방법은 날을 잡아 한 번에 바꾸는 것이다. 인증 코드를 건드릴 필요가 없다. 하지만 토스와 네이버는 새 주소에 사이트가 떠 있어야 주소 변경을 처리한다. 한 번에 바꾸면 등록 주소가 맞지 않는 상태로 전환부터 하고 그다음에 결제를 시험하게 된다. 돈이 오가는 경로에서 그 순서는 받아들일 수 없었다.

서버를 하나 더 띄운 것은 아니다. Cloudflare Worker 하나가 서로 다른 두 존의 커스텀 도메인을 동시에 가질 수 있어서, 같은 스토어와 API에 주소만 하나 더 붙였다. 관리자 화면은 사용자가 나 하나라 동시 운영하지 않고 전환하는 날 한 번에 옮겼다.

토스가 결제 시점에 등록 주소를 검사하는지는 공개 문서에서 찾지 못했다. 그래서 불리한 쪽으로 가정했다. 승인 전에는 `.com`에서 결제가 안 되고, 승인된 뒤에는 `.shop`에서 결제가 안 될 수 있다고 봤다.

승인과 리다이렉트 사이를 줄이려고 전환용 변경을 전부 PR로 만들어 CI까지 통과시켜 둔 다음에 신청했다. 승인 직후 `.com`에서 실결제 1건을 하고, 결제가 되면 리다이렉트하는 순서였다.

## 접속한 도메인을 따라가는 로그인: 허용 쌍 목록

동시 운영에서 손이 간 곳은 소셜 로그인이었다. OAuth `redirect_uri`와 로그인 뒤 돌아갈 프론트 주소가 설정값 한 쌍으로 고정돼 있어서, `.com`으로 들어온 사용자가 로그인하면 `.shop`으로 돌아가게 된다.

<figure class="diagram">
<ol class="flow">
<li><div class="card"><small>브라우저</small><b>essesion.shop<br />essesion.com</b></div></li>
<li><div class="card"><small>프록시 Worker 하나</small><b>api.essesion.shop<br />api.essesion.com</b></div></li>
<li><div class="card key"><small>API · 허용 쌍 목록</small><b>접속 호스트와 짝인<br />프론트 주소 선택</b></div><div class="card dash"><small>목록 밖 호스트</small><b>기본 쌍</b></div></li>
</ol>
<figcaption>두 도메인은 각자 자기 API 주소를 부르고, API는 접속한 호스트와 짝인 프론트로 돌려보낸다.</figcaption>
</figure>

프론트는 접속한 도메인과 같은 도메인의 API를 부르게 했다. 로그인 유지 쿠키가 `SameSite=Lax`라서, `essesion.com` 화면이 `api.essesion.shop`을 부르면 교차 사이트 요청이 되어 쿠키가 실리지 않는다. API 앞의 프록시 Worker는 접속 호스트를 전용 헤더에 덮어써서 넘기고, API는 그 값으로 "API 주소와 프론트 주소" 쌍을 고른다.

```python
# 단순화한 예
def site_pair(self, forwarded_host: str | None) -> tuple[str, str]:
    api_origin = f"https://{forwarded_host}" if forwarded_host else ""
    frontend = self.alt_site_origins.get(api_origin)
    if frontend is not None:
        return api_origin, frontend
    return self.public_api_origin, self.frontend_origin
```

요청의 호스트 값으로 리다이렉트 주소를 직접 조립하지는 않았다. 그렇게 하면 로그인한 사용자를 임의의 도메인으로 보내는 통로가 된다. 허용 목록에 있는 호스트만 자기 쌍을 받고, 나머지는 기본 쌍으로 처리한다. 전환하는 날에는 기본 쌍과 추가 쌍을 맞바꾸기만 했다. 각 소셜 로그인 콘솔에는 `.com` 콜백을 추가로 등록했다.

구 도메인이 짧은 수명의 암호화 토큰을 만들어 [로그인 상태를 새 도메인으로 넘기는 방법](https://www.youssefm.com/posts/transferring-cookies)도 있다. 인증 경로에 임시 코드가 하나 더 생기는 데 비해 얻는 것이 작아서 하지 않았다. 방문자가 적고 전부 소셜 로그인이라 다시 로그인하는 부담이 버튼 한 번이다.

## 전환 순서와 순서를 바꾸면 깨지는 것

토스 승인과 `.com` 실결제를 확인한 뒤 11월 19일에 전환했다. 단계마다 먼저 할 것이 정해져 있었다.

| 먼저 | 나중 | 뒤집으면 |
|---|---|---|
| 허용 쌍·CORS 환경값 | 코드 배포 | `.com` 화면이 API를 부르지 못한다 |
| 새 이미지 호스트와 CSP | DB의 이미지 주소 | DB가 아직 없는 호스트를 가리킨다 |
| CI의 API 주소 변수 | 전환 PR 머지 | 구 주소로 빌드된다 |
| 꺼 둔 리다이렉트 규칙 | 커스텀 도메인 제거 | `.shop`이 응답하지 않는 시간이 길어진다 |
| 302로 열고 실측 | 301 | 브라우저가 301을 캐시해서 되돌릴 수 없다 |
| 도메인 전환 | 네이버 서비스 URL | `.shop` 사용자의 로그인이 제한될 수 있다 |

환경값은 먼저 넣어도 해가 없었다. 실행 중인 API는 모르는 값을 무시한다. 이미지 호스트는 PR을 나눠야 했다. 배포 파이프라인에서 DB 마이그레이션이 Cloudflare 배포보다 먼저 실행되기 때문이다. 네이버 서비스 URL은 사용자가 아직 `.shop`에 있는 동안 바꾸면 로그인이 제한될 수 있다고 콘솔이 안내한다. 로그인 동작에는 콜백 주소만 맞으면 된다. 리다이렉트 규칙은 꺼 둔 채 만들어 두고, 배포가 커스텀 도메인을 떼면 바로 켰다.

그래도 하나를 놓쳤다. 업로드용 버킷 CORS만 챙기고 API의 CORS 허용 목록에 새 관리자 화면 주소를 빠뜨렸다. 넣지 않으면 새 관리자 화면의 API 호출이 전부 막힌다. 전환하는 날 운영 값을 적용하면서 같이 넣었다. 전환 PR을 일주일 열어 둔 대가도 있었다. 그사이 main에 다른 DB 마이그레이션이 같은 부모로 들어와 마이그레이션 헤드가 둘이 됐고, 머지 전에 부모를 옮겼다.

302에서 301로 바꾸는 것은 48시간 뒤로 계획했지만 하루 만인 11월 20일에 바꿨다. `.com`에서 소셜 로그인 4종, 실결제와 취소, 이미지 업로드, 알림톡, 관리자 로그인을 이미 다 확인한 뒤였기 때문이다.

## 리다이렉트는 화면 주소 4개에만

구 도메인의 리다이렉트는 Cloudflare Single Redirect로 호스트마다 하나씩 만들었다. 루트, `www.`, `app.`은 `essesion.com`으로, 관리자 화면은 새 관리자 주소로 보낸다.

<figure class="diagram">
<ul class="pairs">
<li class="head"><span>구 도메인 essesion.shop</span><span>응답</span></li>
<li><div class="card"><small>화면 주소 4개</small><b>스토어 3개<br />관리자 화면 1개</b></div><div class="card"><small>301, 경로와 쿼리 보존</small><b>.com의 스토어와<br />관리자 화면</b></div></li>
<li><div class="card"><small>API · 이미지</small><b>api. · assets.</b></div><div class="card"><small>프록시 Worker</small><b>리다이렉트 없이 200</b></div></li>
</ul>
<figcaption>화면 주소만 새 도메인으로 넘기고, api와 assets는 구 주소에서 그대로 응답한다.</figcaption>
</figure>

존 전체를 와일드카드 한 줄로 넘기지 않은 것은 `api.`와 `assets.` 때문이다. 브라우저나 클라이언트는 301과 302를 따라갈 때 [POST를 GET으로 바꿀 수 있고](https://developers.cloudflare.com/rules/url-forwarding/single-redirects/settings/), 웹훅이나 서버 간 호출이 리다이렉트를 따른다는 보장도 없다.

Worker 커스텀 도메인을 뗀 호스트에는 DNS 레코드가 없어서 리다이렉트 규칙이 걸릴 대상이 없다. 프록시를 켠 자리 표시 레코드(`AAAA 100::`)를 만들어 요청이 Cloudflare까지 오게 했다.

## DB에 저장돼 있던 절대 URL

상품 이미지 주소는 저장할 때 절대 URL로 만들어 컬럼에 넣고 있었다. `.shop`이 만료되면 그 이미지는 전부 깨진다. 그래서 전환 PR에 호스트를 바꾸는 데이터 마이그레이션을 넣었다.

그것으로 끝나지 않았다. 전환 다음 날 운영 DB의 텍스트·JSON 컬럼 173개를 전부 훑었더니 구 주소가 5행 남아 있었다. 그중 4행은 주문 시점의 상품 사본이었고, 이미지의 절대 URL이 함께 복사돼 있었다. 마이그레이션을 하나 더 넣어 0행으로 만들었다.

<figure class="diagram">
<div class="cols">
<section><strong>절대 URL을 DB에 저장</strong>
<ol>
<li><div class="card"><small>전환 PR에서 치환</small><b>상품·상세 이미지, 디자인 템플릿 사진, 팝업 링크</b></div></li>
<li><div class="card"><small>다음 날 발견해 치환</small><b>주문의 상품 사본 4행, 문의 답변 1행</b></div></li>
</ol>
</section>
<section><strong>조회할 때 설정값으로 생성</strong>
<ol>
<li><div class="card key"><small>설정만 바꾸자 따라왔다</small><b>팝업 이미지, 리뷰 이미지</b></div></li>
</ol>
</section>
</div>
<figcaption>DB에 저장된 절대 URL만 마이그레이션 대상이 됐고, 조회할 때 만드는 URL은 손댈 것이 없었다.</figcaption>
</figure>

## 코드 밖에서 바꾼 것: 웹훅, 알림톡, 검색 등록, 블로그

토스 웹훅은 기존에 등록된 것이 없어 새 주소만 등록했고, 11월 20일의 부분 취소에서 첫 통지를 받았다.

알림톡은 템플릿 버튼에 주소가 들어가 있어 템플릿을 새로 등록하고 검수를 받았다. 등록한 시점에는 `.com`이 아직 열리지 않아 버튼 링크가 동작하지 않았다. 그래서 검수 요청은 `.com`을 띄운 뒤에 했고, 전환하는 날 8종이 모두 승인된 것을 보고 템플릿 ID를 바꿨다.

검색 쪽은 301로 바꾼 뒤에 했다. Search Console에 `.com` 속성을 추가하고, `.shop` 속성에서 주소 변경을 제출하고, 새 사이트맵을 냈다. GA4와 Search Console의 연결은 편집할 수 없어서 지우고 다시 만들었다. 네이버 서치어드바이저에는 `.com`을 새로 등록했다. 코드에 없는 곳도 있었다. 네이버 블로그 글 16개 중 12개에 `.shop` 링크가 있어서 고쳐서 다시 발행했다.

## 리다이렉트 3주로 감수한 것

`.shop`을 연장하지 않았으므로 리다이렉트는 전환부터 만료까지 약 3주만 살아 있다. 그 대가는 세 가지다.

- 검색 순위가 `.com`으로 다 넘어오지 않을 수 있다. 구글은 리다이렉트를 [최소 180일 유지하라고 권하고](https://support.google.com/webmasters/answer/9370220?hl=en), 사이트 이전 문서에서는 [보통 1년 이상](https://developers.google.com/search/docs/crawling-indexing/site-move-with-url-changes)을 권한다.
- 만료 전에 보낸 알림톡과 문자의 `.shop` 링크, 손님의 즐겨찾기는 만료 뒤 열리지 않는다.
- 만료된 도메인은 일정 기간 뒤 누구나 등록할 수 있어, 옛 링크가 남의 사이트로 이어질 수 있다. 구글이 옛 도메인 비용을 [적어도 1년은 계속 내라고](https://support.google.com/webmasters/answer/9370220?hl=en) 권하는 이유도 이것이다.

`.shop`을 1년 연장하고 리다이렉트를 길게 유지하면 셋 다 피할 수 있다. 연장비가 `.com` 1년 비용의 약 7배라 내지 않고 한 달 안에 끝내기로 했다. 대신 기한 안에 끝나지 않을 것 같으면 다시 따지지 않고 바로 연장하기로 미리 정해 두었다.

방문자는 새 도메인에서 한 번 로그아웃되고, 비회원 장바구니처럼 브라우저에 저장된 상태를 잃는다. 오리진이 바뀌면 브라우저 저장소는 옮길 수 없다.

## 정리: 임시 분기를 지우는 날짜까지 정해 둔 계획

동시 운영은 임시 코드를 운영에 넣는 방식이다. 접속 도메인을 따라가는 프론트 분기, 허용 쌍 목록, CORS와 CSP의 구 주소, 구 `api.` 호스트가 전환 뒤에도 남는다. 이 분기가 영구히 남거나, 도메인이 만료된 뒤에야 구 호스트에 기대던 것이 드러나면 실패라고 계획에 적었다.

그래서 지우는 날짜를 근거와 함께 정했다. 로그인 유지 토큰의 수명이 14일이고 301 전환 뒤에는 `.shop` 화면에서 새 세션이 생기지 않으므로, 14일이 지나면 구 API 호스트에 묶인 세션이 만료된다고 계산했다. 그보다 먼저 구 호스트를 없애면 탭을 열어 둔 사용자가 조용히 로그아웃된다. 정리는 12월 4일부터 만료 전날 사이로 잡았다.

끝났는지는 저장소에서 구 도메인 문자열을 검색해 아무것도 나오지 않는 것으로 판정하기로 했다.
