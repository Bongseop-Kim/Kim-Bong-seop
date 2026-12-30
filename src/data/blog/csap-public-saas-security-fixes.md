---
author: Kim Bongsub
pubDatetime: 2026-11-09T00:00:00Z
title: "가린 이름이 그대로 저장될 때 — 공공 SaaS 출시 전 보안 조치 네 가지"
slug: csap-public-saas-security-fixes
featured: false
draft: true
tags:
  - security
  - postgresql
  - architecture
  - logging
ogImage: ../../assets/images/blog/csap-public-saas-security-fixes/cover.png
description: 수정 폼에 채운 가린 이름이 DB의 원래 이름을 덮어쓰는 결함을 막았다. 같은 검수에서 조치한 RLS 빈 화면, 본문까지 저장하게 되어 있던 요청 로그, AI로 가는 사진의 GPS도 함께 정리했다.
---

![RLS, 마스킹, 요청 로그, AI 사진 위치정보를 네 카드로 보여 주는 공공 SaaS 출시 전 보안 결함 조치 표지 이미지](../../assets/images/blog/csap-public-saas-security-fixes/cover.png)

공공기관용으로 만든 업무용 SaaS를 출시 전에 검수하면서 보안 결함을 조치했다. 그중 하나는 개인정보를 가리는 기능에서 나왔다. "홍길동"을 "홍\*동"으로 가려서 내려보낸 수정 화면에서 그대로 저장하면, **가린 이름이 DB의 원래 이름을 덮어썼다.**

이 글은 조치 방법을 따로 정해야 했던 네 건을 다룬다. 가린 이름 문제를 먼저 자세히 쓰고, 나머지 세 건은 문제와 조치를 짧게 적는다. RLS 절에서는 같은 원리로 막혔던 초기 구성 문제도 함께 다룬다.

<figure class="diagram">
<ul class="pairs">
<li class="head"><span>조치 전</span><span>조치 후</span></li>
<li><div class="card bad"><small>가린 이름이 든 수정 폼</small><b>홍*동이 원래 이름을 덮어씀</b></div><div class="card key"><b>원래 이름 홍길동 유지</b></div></li>
<li><div class="card bad"><small>메일 바로가기 링크</small><b>조회 0건, 빈&nbsp;화면</b></div><div class="card"><b>조회하는 동안만 테넌트 설정</b></div></li>
<li><div class="card"><small>API 요청 로그</small><b>평문이 쌓일 설계</b></div><div class="card"><b>본문과 쿼리스트링 제외</b></div></li>
<li><div class="card bad"><small>외부 AI로 보내는 사진</small><b>GPS 위치가 함께 나감</b></div><div class="card"><b>메타데이터를 지운 뒤 전송</b></div></li>
</ul>
<figcaption>가린 이름은 저장 전에 걸렀고, RLS는 켜 둔 채 테넌트 값을 맞췄다.</figcaption>
</figure>

이 서비스는 CSAP(클라우드서비스 보안인증) SaaS 표준등급 대상이다. 그래서 PostgreSQL RLS(Row-Level Security)로 테넌트를 나누고, 개인정보 칸 암호화, 응답 마스킹, 세션 기반 사업장 확인을 필수 규칙으로 두었다. 이 장치들은 동료 개발자가 만들었고, 나는 기능에 적용하면서 검수에서 나온 결함을 고쳤다. 같은 검수에서 나온 토큰 쿠키 결함은 [토큰을 화면 JS에서 떼어 내기](/posts/nextjs-token-cookie-httponly-proxy)에서 따로 다룬다.

## 가린 이름이 수정 폼을 거쳐 DB로 돌아오면

개인정보취급자가 아닌 사용자는 이름과 연락처를 가린 값으로 받는다. 수정 화면은 이 값을 폼에 채우고, 저장할 때 폼 값을 그대로 보낸다. 사용자가 이름 칸을 건드리지 않아도 "홍\*동"이 저장 요청에 실린다. 서버가 받은 요청만 보면 이름을 "홍\*동"으로 고친 것과 구별되지 않는다.

그래서 저장하기 전에 DB의 원래 값을 응답과 같은 규칙으로 가려 보고, 그 결과가 요청 값과 같으면 원래 값을 유지하게 했다.

<figure class="diagram">
<div class="cols">
<section><strong>조치 전</strong>
<ol>
<li><div class="card"><small>DB</small><b>홍길동</b></div></li>
<li><div class="card"><small>응답 · 수정 폼 · 저장 요청</small><b>홍*동</b></div></li>
<li><div class="card bad"><small>DB</small><b>홍*동, 원래 이름 사라짐</b></div></li>
</ol>
</section>
<section><strong>조치 후</strong>
<ol>
<li><div class="card"><small>DB</small><b>홍길동</b></div></li>
<li><div class="card"><small>응답 · 수정 폼 · 저장 요청</small><b>홍*동</b></div></li>
<li><div class="card key"><small>저장 전 비교</small><b>홍길동을 가린 값 = 요청 값</b></div></li>
<li><div class="card"><small>DB</small><b>홍길동 유지</b></div></li>
</ol>
</section>
</div>
<figcaption>가린 이름이 저장 요청으로 돌아와도, 원래 값을 가린 결과와 같으면 DB의 원래 이름을 유지한다.</figcaption>
</figure>

```java
// 단순화한 예
if (masking.mask(saved.getName()).equals(request.getName())) {
    request.setName(saved.getName());
}
```

저장 권한도 서버에서 확인해서, 개인정보취급자가 아니면 수정 요청을 거부하게 했다.

두 조치는 보는 것이 다르다. 권한 검사는 누가 보냈는지를, 비교는 무엇을 보냈는지를 본다.

## 메일 링크가 빈 화면이던 이유: 테넌트 값 없는 RLS 조회

서비스가 보내는 메일의 문서 바로가기 링크를 열면 빈 화면이 나왔다.

RLS 정책은 DB 세션에 설정된 테넌트 값과 행의 `tenant_id`를 비교한다. 테넌트 값은 공통 장치가 넣는데, 이 링크로 들어온 요청에는 그 값이 없었다. PostgreSQL은 정책 조건이 참이 아닌 행을 [오류 없이 조회 결과에서 뺀다](https://www.postgresql.org/docs/current/sql-createpolicy.html). 이 정책에서는 값이 없으면 조건이 참이 되지 않아 0건이 돌아왔다.

RLS를 끄거나 우회하면 격리가 깨진다. 링크를 만든 사업장의 테넌트를, 그 조회를 하는 읽기 전용 트랜잭션 안에서만 설정했다.

```java
// 단순화한 예
@Transactional(readOnly = true)
public DocumentView openByShortcut(...) {
    // SELECT set_config('app.current_tenant', #{tenantId}, true)
    shortcutMapper.setTenantContext(tenantIdOfLink);
    return documentMapper.findView(documentId);
}
```

[`set_config`](https://www.postgresql.org/docs/current/functions-admin.html#FUNCTIONS-ADMIN-SET)의 세 번째 인자가 `true`이면 설정은 현재 트랜잭션에만 적용되고, 트랜잭션이 끝나면 사라진다.

### 커밋 때 RLS에 막힌 초기 구성

테넌트 값이 없으면 쓰기도 막힌다. 조회와 달리, 정책을 통과하지 못하는 행을 새로 쓰면 오류가 난다. 새 사업장의 초기 구성이 늘 실패하는 결함을 검수 중에 내가 찾았다. 코드는 테넌트를 설정하고 데이터를 저장한 뒤 테넌트를 RESET했다. 그런데 JPA는 변경을 모아 두고 [커밋이나 flush 때까지 쓰기를 미룰 수 있다](https://jakarta.ee/specifications/persistence/3.2/jakarta-persistence-spec-3.2#a1955). 모아 둔 변경이 RESET 뒤에 나가면서 RLS에 막혔고, 테넌트가 설정된 동안 flush하도록 순서를 바꿨다.

<figure class="diagram">
<div class="cols">
<section><strong>조치 전</strong>
<ol>
<li><div class="card"><small>테넌트 설정 뒤 저장</small><b>JPA가 변경을 모아 둠</b></div></li>
<li><div class="card"><small>테넌트 해제</small><b>RESET</b></div></li>
<li><div class="card bad"><small>모아 둔 변경 반영</small><b>RLS에 막혀 실패</b></div></li>
</ol>
</section>
<section><strong>조치 후</strong>
<ol>
<li><div class="card"><small>테넌트 설정 뒤 저장</small><b>JPA가 변경을 모아 둠</b></div></li>
<li><div class="card key"><small>모아 둔 변경 반영</small><b>해제 전에 flush</b></div></li>
<li><div class="card"><small>테넌트 해제</small><b>RESET</b></div></li>
</ol>
</section>
</div>
<figcaption>JPA가 모아 둔 변경을 테넌트를 해제하기 전에 DB로 보내야 RLS를 통과한다.</figcaption>
</figure>

## 버그 덕분에 비어 있던 요청 로그

API 요청 로그 테이블은 요청 본문을 저장하도록 되어 있었다. 비밀번호와 개인정보가 평문으로 남을 수 있었고, 동료의 코드 검토에서 이 점이 지적됐다.

조사해 보니 본문은 버그 때문에 늘 빈 값으로 저장되고 있었다. 버그를 고치면 평문이 그대로 쌓일 상황이었다. 로컬에서 버그를 고쳐 비밀번호가 평문으로 남는 것을 재현했다.

그래서 버그를 고치는 대신 본문 추출 코드와 본문 캐싱 필터를 지우고, 저장 항목에서 요청 본문을 뺐다. 검색 조건이 담긴 쿼리스트링에도 개인정보가 들어갈 수 있어서 함께 뺐다. 요청이 있었다는 기록은 남겼다. 이 조치는 운영 검수를 통과했다.

[OWASP 로깅 지침](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html#data-to-exclude)은 비밀번호, 민감한 개인정보, 민감한 쿼리 값을 로그에 그대로 쓰지 말고 제거하거나 마스킹, 해시, 암호화하라고 한다. [개인정보의 안전성 확보조치 기준](https://www.law.go.kr/%ED%96%89%EC%A0%95%EA%B7%9C%EC%B9%99/%EA%B0%9C%EC%9D%B8%EC%A0%95%EB%B3%B4%EC%9D%98%EC%95%88%EC%A0%84%EC%84%B1%ED%99%95%EB%B3%B4%EC%A1%B0%EC%B9%98%EA%B8%B0%EC%A4%80) 제7조는 비밀번호 같은 인증정보를 저장할 때 암호화하라고 요구한다. 로그에 평문으로 남기면 이 기준을 위반할 소지가 있었다.

## 외부 AI로 가는 사진에서 위치정보 지우기

사진을 외부 AI 서버로 보내 분석하는 기능이 있었다. 보내는 사진에는 GPS 위치와 촬영 기기 정보가 담긴 EXIF 메타데이터가 그대로 있었고, AI 기능을 기능별로 끌 수도 없었다. 이 부분은 공통 장치 없이 처음부터 만들었다.

<figure class="diagram">
<ol class="flow">
<li><div class="card"><small>사진</small><b>EXIF<br />GPS · 기기</b></div></li>
<li><div class="card"><small>브라우저</small><b>canvas<br />다시 그리기</b></div><div class="card dash"><small>변환 실패</small><b>전송 중단</b></div></li>
<li><div class="card key"><small>서버</small><b>ImageIO 판정<br />후 다시 그리기</b></div><div class="card dash"><small>이미지 아님</small><b>거부</b></div></li>
<li><div class="card"><small>외부 AI</small><b>메타데이터 없음</b></div><div class="card dash"><small>스위치 조회 실패</small><b>기능 꺼짐</b></div></li>
</ol>
<figcaption>사진은 브라우저와 서버에서 두 번 다시 그려져 메타데이터 없이 외부 AI로 가고, 중간에 실패하면 전송되지 않는다.</figcaption>
</figure>

서버는 파일이 신고한 타입을 믿지 않는다. `ImageIO`로 실제 내용을 해석해 이미지가 아니면 거부한다. 이미지면 픽셀만 새 이미지에 다시 그려 JPEG로 저장하므로 메타데이터가 따라가지 않는다. AI를 호출하는 경로 7곳에 모두 적용했고, GPS가 든 JPEG를 넣어 결과에서 GPS가 지워졌는지 확인하는 테스트를 썼다.

```java
// 단순화한 예
BufferedImage src = ImageIO.read(input);
if (src == null) throw new NotAnImageException();

BufferedImage clean = new BufferedImage(src.getWidth(), src.getHeight(), BufferedImage.TYPE_INT_RGB);
clean.createGraphics().drawImage(src, 0, 0, null);
ImageIO.write(clean, "jpg", output);
```

브라우저도 사진을 canvas에 다시 그려 EXIF를 지운 뒤 보낸다. 변환에 실패하면 원본을 대신 보내지 않고 전송을 멈춘다. 브라우저 쪽 처리만으로는 보장할 수 없어서 서버 쪽을 최종 방어선으로 뒀다.

AI 기능은 DB 공통코드로 사진, 텍스트, 문서별로 켜고 끌 수 있게 했다. 스위치 값을 읽지 못하면 꺼진 것으로 처리한다.

## 정리: 마스킹과 RLS는 켜 둔 채로

네 건 모두 기존 보안 장치를 끄거나 건너뛰지 않고 조치했다. 마스킹은 그대로 두고 저장 쪽에서 가린 값을 걸렀고, RLS는 유지한 채 테넌트 값을 설정하는 범위와 해제하는 순서를 맞췄다. 마스킹한 값을 수정 폼에 채우는 서비스라면, 저장 전에 원래 값을 같은 규칙으로 가려 요청 값과 비교하면 된다.
