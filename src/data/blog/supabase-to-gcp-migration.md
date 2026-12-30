---
author: Kim Bongsub
pubDatetime: 2026-11-09T13:00:00Z
title: "Supabase에서 GCP로 혼자 옮긴 기록 — RLS 정책 105개를 규칙 3개로"
slug: supabase-to-gcp-migration
featured: false
draft: false
tags:
  - architecture
  - postgresql
  - auth
  - gcp
  - supabase
ogImage: ../../assets/images/blog/supabase-to-gcp-migration/cover.png
description: 실사용자가 거의 없던 커머스를 Supabase에서 FastAPI·Cloud SQL·Cloud Run으로 혼자 다시 짰다. 인가와 DB 함수를 API로 옮긴 방법과 운영 전환에서 막힌 곳을 정리했다.
---

![연한 녹색 배경에 Supabase에서 GCP로 제목과 Supabase, FastAPI, Cloud SQL 세 카드가 화살표로 이어진 표지 이미지](../../assets/images/blog/supabase-to-gcp-migration/cover.png)

넥타이 맞춤 제작 커머스 YeongSeon은 React 프론트가 Supabase에 직접 붙는 서비스였다. 서비스의 규칙은 RLS(Row Level Security), DB 함수, Edge Functions, 프론트 코드에 나뉘어 있었다. 2026년 7월에 이 서비스를 GCP 위에서 처음부터 다시 구현하면서 규칙을 FastAPI 서버 한곳으로 모았다.

옮긴 이유는 두 가지였다. Node.js 기반으로 사진을 편집하는 것 같은 서버 작업을 Edge Functions에서 하기 어려웠다. 그리고 토스페이먼츠 결제를 다루는 서비스라, 돈이 오가는 경로의 규칙을 서버 한곳에 모으고 경계를 먼저 세우고 싶었다.

<figure class="diagram">
<ul class="stats">
<li><b>105 → 3</b><small>RLS 정책 수에서 API 인가 규칙 수로</small></li>
<li><b>74 → 0</b><small>스키마에 둔 DB 함수 수(트리거 함수 포함)</small></li>
<li><b>빈 DB</b><small>기존 데이터를 옮기지 않고 운영 시작</small></li>
</ul>
<figcaption>빈 DB와 새 스키마는 실사용자가 거의 없어서 가능했다. 데이터가 많은 서비스의 무중단 이전과는 조건이 다르다.</figcaption>
</figure>

혼자 AI 코딩 에이전트와 함께 작업했다. 이미지 생성 서비스 seamless-tile도 이때 합쳤고, 새 저장소 이름은 essesion이다. [쇼핑몰 도메인을 옮긴 글](/posts/domain-move-dual-run-cutover)의 essesion이 이 서비스다. 이 글은 Supabase를 걷어 낸 부분만 다루고 이미지 엔진은 다루지 않는다. 옮긴 뒤의 구조는 이렇다.

<figure class="diagram">
<div class="scroll">
<div class="board" role="img" aria-label="Cloudflare의 스토어와 관리자 화면이 API 프록시로 요청하고, 프록시가 edge secret을 붙여 Cloud Run의 API로 전달한다. API는 OIDC로 이미지 생성 worker를 부르고, Cloud SQL에 접속하고, GCS 서명 URL을 발급한다. Cloud Scheduler는 OIDC로 API의 주기 작업을 부른다. Cloud Run 주소로 직접 온 요청은 403이 된다." style="--h: 900">
<div class="zone" style="--x: 40; --y: 40; --w: 440; --h: 590">Cloudflare</div>
<div class="zone" style="--x: 570; --y: 40; --w: 990; --h: 820">GCP</div>
<svg viewBox="0 0 1600 900">
  <path d="M260 290V400" />
  <path d="M450 490H610" />
  <path class="dash" d="M450 760H525V580H610" />
  <path d="M800 700V610" />
  <path d="M990 400H1070V195H1150" />
  <path d="M990 470H1150" />
  <path d="M990 540H1070V745H1150" />
</svg>
<div class="card" style="--x: 70; --y: 110; --w: 380; --h: 180"><small>스토어 · 관리자 화면</small><b>Workers Static Assets</b></div>
<div class="card" style="--x: 70; --y: 400; --w: 380; --h: 180"><small>API 프록시 · Worker</small><b>edge secret을<br />덮어써서 전달</b></div>
<div class="card dash" style="--x: 70; --y: 680; --w: 380; --h: 160"><small>Cloud Run 직접 요청</small><b>*.run.app → 403</b></div>
<div class="card key" style="--x: 610; --y: 340; --w: 380; --h: 270"><small>API · Cloud Run</small><b>FastAPI<br />인증 · 인가 · 주문 · 결제<br />edge secret 검사</b></div>
<div class="card" style="--x: 610; --y: 700; --w: 380; --h: 130"><small>Cloud Scheduler</small><b>주기 작업 호출</b></div>
<div class="card" style="--x: 1150; --y: 110; --w: 380; --h: 170"><small>이미지 생성 worker</small><b>IAM private<br />API만 호출 가능</b></div>
<div class="card" style="--x: 1150; --y: 385; --w: 380; --h: 170"><small>Cloud SQL</small><b>PostgreSQL 17<br />Alembic 리비전</b></div>
<div class="card" style="--x: 1150; --y: 660; --w: 380; --h: 170"><small>GCS</small><b>공개 assets<br />비공개 uploads</b></div>
<span class="note" style="--x: 280; --y: 325">API 요청</span>
<span class="note" style="--x: 490; --y: 412">edge<br />secret</span>
<span class="note" style="--x: 820; --y: 640">OIDC</span>
<span class="note" style="--x: 1085; --y: 280">OIDC</span>
<span class="note" style="--x: 1085; --y: 610">서명 URL</span>
</div>
</div>
<figcaption>브라우저 요청은 프록시가 붙인 비밀값(edge secret)이 있어야 API에 들어오고, Cloud Run 주소로 직접 보내면 403으로 막힌다. 주기 작업은 OIDC로 따로 검증한다.</figcaption>
</figure>

## 프론트가 DB에 직접 붙어 있던 구조

기존 스토어와 관리자 화면은 `supabase-js`로 DB, Auth, Storage에 직접 접근했다. 프론트 코드에서 센 호출 위치는 DB 함수 40곳, Auth 25곳, Edge Functions 8곳, 테이블 직접 조회 8곳이었다. 서버 쪽 규칙은 RLS, DB 함수, Edge Functions 13개에 흩어져 있었고 마이그레이션 파일은 170개였다.

그래서 원칙을 둘 세웠다. 프론트는 DB를 모르고 API 클라이언트로만 통신한다. 기존 코드는 옮기지 않고 새로 쓰되, 각 기능이 "무엇을 하는가"는 보존한다. 보존할 동작의 기준은 매핑 표였다. 기존 테이블, DB 함수, 트리거, Edge Function마다 새 소유자나 "제거"를 한 줄씩 적었다. 역할로 묶으면 이렇다.

<figure class="diagram">
<ul class="pairs">
<li class="head"><span>Supabase</span><span>GCP · FastAPI</span></li>
<li><div class="card"><small>인증</small><b>Supabase Auth</b></div><div class="card"><b>FastAPI JWT · 소셜 로그인 4종</b></div></li>
<li><div class="card"><small>인가</small><b>RLS 정책</b></div><div class="card"><b>API의 인가 규칙 · 실DB 테스트</b></div></li>
<li><div class="card"><small>비즈니스 로직</small><b>DB 함수 · Edge Functions</b></div><div class="card"><b>API의 트랜잭션</b></div></li>
<li><div class="card"><small>파일</small><b>Storage + ImageKit</b></div><div class="card"><b>GCS 버킷 2개 · 서명 URL</b></div></li>
<li><div class="card"><small>프론트 통신</small><b>supabase-js 직접 호출</b></div><div class="card"><b>OpenAPI로 생성한 클라이언트</b></div></li>
<li><div class="card"><small>DB</small><b>Supabase Postgres</b></div><div class="card"><b>Cloud SQL · Alembic</b></div></li>
</ul>
<figcaption>Supabase가 맡던 여섯 가지 역할을 FastAPI와 GCP 서비스로 하나씩 옮겼다.</figcaption>
</figure>

Supabase를 DB와 Auth로 남기고 앞에 백엔드만 세우는 방법도 있다([Paralect가 권하는 방식](https://www.paralect.com/stack/dont-use-rls-in-supabase)). 이전 비용은 가장 적지만 Supabase 의존과 Edge Functions의 한계가 남는다. 이 프로젝트는 그 한계가 옮긴 이유였다. 조금씩 옮기는 방식도 맞지 않았다. 프론트, API, 스키마를 전부 새로 쓰느라 기존 시스템과 섞어 운영할 수 없어서, 따로 구축한 뒤 한 번에 전환했다.

API 클라이언트는 FastAPI가 내는 OpenAPI 스펙에서 Hey API로 생성했다. CI가 다시 생성해 보고 커밋된 생성물과 차이가 있으면 막는다. 손으로 쓴 타입과 hook이 서버와 어긋나는 일을 없애려는 장치였다.

## RLS 정책 105개를 인가 규칙 세 개로

RLS 정책은 대부분 같은 모양이었다. 주문 테이블을 보면 이렇다.

```sql
CREATE POLICY "Users can view their own orders"
  ON public.orders FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "Admins can view all orders"
  ON public.orders FOR SELECT
  TO authenticated
  USING (public.is_admin());
```

그래서 정책을 하나씩 옮기지 않고 인가 모델을 먼저 확정했다.

1. 상품·옵션과 좋아요 수는 누구나 조회한다.
2. 그 밖의 리소스(주문, 클레임, 배송지, 문의, 견적, 장바구니 등)는 소유자 본인만 접근한다.
3. 관리자는 별도 로그인과 역할로 전체에 접근한다.

소유자 검사는 함수 하나로 모았다. 행이 없으면 404, 남의 것이면 403이다.

```python
def ensure_owner(row: Any, user: User) -> None:
    if row is None:
        raise NotFoundError()
    if user.role not in ADMIN_ROLES and row.user_id != user.id:
        raise ForbiddenError()
```

RLS는 DB가 강제하지만 서비스 계층 인가는 코드가 빠뜨리면 그만이다. 그래서 엔드포인트를 케이스로 등록하면 같은 검사를 한꺼번에 돌리는 테스트를 만들었다. 아래는 요청 부분을 줄인 단순화한 예다.

```python
OWNER_CASES = [
    OwnerCase("orders_detail", "GET", _order_detail),
    OwnerCase("claims_delete", "DELETE", _claim_delete),
    # ...
]

@pytest.mark.parametrize("case", OWNER_CASES, ids=lambda c: c.name)
async def test_owner_only_resource(case, client, db_session, settings):
    # owner, other, admin 사용자와 owner의 실제 행을 만든다
    # url과 body는 케이스가 만들고, req(사용자)는 그 사용자로 같은 요청을 보낸다
    # ...
    assert (await client.request(case.method, url, json=body)).status_code == 401
    assert (await req(other)).status_code == 403
    assert (await req(owner)).status_code not in (401, 403)
    assert (await req(admin)).status_code == 401  # 관리자 세션은 스토어 경로와 분리
```

소유자 전용 케이스 12개와 관리자 전용 케이스 15개를 등록했다. 관리자 전용 쪽은 익명이 401, 일반 고객이 403인지 검사한다. 인가는 mock으로 검증하면 안 되는 영역이라고 판단해, testcontainers로 띄운 실제 PostgreSQL에서 돌렸다.

## DB 함수와 트리거는 API 트랜잭션으로

새 스키마에는 DB 함수, 비즈니스 트리거, 애플리케이션 뷰를 두지 않았다. 스키마의 정본은 SQLAlchemy 모델이고 변경은 Alembic 리비전으로만 한다. 둘이 어긋나는지는 CI에서 `alembic check`로 검사한다.

주문 번호 채번이 예다. 기존 plpgsql 함수는 날짜별 advisory lock을 잡고 그날의 최댓값에 1을 더했다. 동작 보존이 원칙이라 API에서도 같은 방식을 재현했고, 날짜도 DB의 `now()`를 기준으로 했다.

```python
async def generate_number(session, column, prefix: str) -> str:
    date_str = await session.scalar(select(func.to_char(func.now(), "YYYYMMDD")))
    await advisory_xact_lock(session, f"num:{prefix}:{date_str}")
    max_seq = await session.scalar(
        select(func.max(func.split_part(column, "-", 3).cast(Integer)))
        .where(column.like(f"{prefix}-{date_str}-%"))
    )
    return f"{prefix}-{date_str}-{(max_seq or 0) + 1:03d}"
```

API는 사용자 리소스를 바꾸기 전에 사용자 단위 advisory lock도 잡는다. 잠금이 둘이라 잡는 순서를 정했다.

<figure class="diagram">
<ol class="flow">
<li><div class="card key"><small>먼저</small><b>사용자 잠금</b></div></li>
<li><div class="card"><small>나중</small><b>채번 잠금</b></div></li>
<li><div class="card"><small>그날의 번호</small><b>최댓값 + 1</b></div></li>
<li><div class="card dash"><small>경합이 남으면</small><b>unique 제약이 차단</b></div></li>
</ol>
<figcaption>두 잠금을 늘 같은 순서로 잡아 데드락을 피하고, 그래도 겹친 번호는 DB의 unique 제약이 막는다.</figcaption>
</figure>

옮기면서 없앤 것도 있다. `updated_at` 트리거 17종은 모든 쓰기가 API를 거친다는 전제로 SQLAlchemy `onupdate`로 바꿨다. 찜 수를 세던 집계 테이블과 트리거는 사용자 수가 적어 필요 없었고, 목록 쿼리의 `COUNT`로 대신했다. 뷰 19개도 API 조회 쿼리로 옮겼다.

## Auth: 비밀번호 해시 없이 전원 재로그인

기존 사용자는 전원 소셜 로그인이었고 수도 아주 적었다. 그래서 비밀번호 해시와 세션을 옮기지 않고, 운영 전환 때 전원 재로그인하기로 했다.

새 인증은 FastAPI가 직접 발급하는 JWT다. refresh 토큰은 난수로 만들어 DB에는 SHA-256 해시만 저장하고, 쓸 때마다 회전한다. 이미 쓴 토큰이 다시 오면 같은 사용자의 같은 세션 종류 토큰을 모두 폐기한다.

소셜 로그인은 Authlib으로 구글, 카카오, 네이버, 애플 4종을 붙였다. 이 가운데 애플과 카카오는 따로 맞춰야 했다. 애플은 콜백이 `response_mode=form_post`라 다른 사이트에서 POST로 들어온다. 그래서 OAuth state를 담는 세션 쿠키만 비로컬 환경에서 `SameSite=None`으로 두고, 로그인 쿠키는 `SameSite=Lax`로 뒀다. 카카오는 이메일 제공에 동의하지 않아도 로그인할 수 있어서, `users.email`을 nullable에 부분 unique로 만들었다.

## Storage와 ImageKit 자리에 GCS 버킷 두 개

업로드는 API가 발급하는 GCS 서명 URL로 바꿔 ImageKit 의존을 없앴다. 기존 이미지는 양이 적어서 자동으로 옮기지 않고 운영자가 다시 등록하기로 했다.

처음 계획은 assets 버킷 하나였다. 그런데 고객 업로드가 공개 버킷에 섞여 URL만 알면 열렸다. 구현 3일째에 비공개 uploads 버킷을 따로 만들고 IAM을 나눴다.

<figure class="diagram">
<ol class="flow">
<li><div class="card"><small>API</small><b>짧은 서명 URL 발급</b></div></li>
<li><div class="card key"><small>비공개 uploads 버킷</small><b>고객 첨부 저장</b></div></li>
<li><div class="card"><small>API · 업로드 뒤</small><b>크기 · 형식 · 소유권 · 실제 객체 검증</b></div></li>
</ol>
<figcaption>고객 첨부는 공개 조회 권한이 없는 버킷에 따로 올리고, 업로드가 끝나면 API가 검증한다.</figcaption>
</figure>

## Cloud Run 앞의 프록시와 서비스 사이의 OIDC

Supabase가 한 프로젝트 안에서 알아서 해 주던 경계를 하나씩 직접 세워야 했다. API를 Cloudflare 뒤에 둔 것은 WAF와 봇 차단을 코드 없이 얻고 도메인과 인증서를 한곳에서 관리하기 위해서였다.

문제는 Cloud Run이 `run.app` 주소를 기본으로 열어 둔다는 점이었다. 그 주소로 직접 오면 Cloudflare를 건너뛴다. 그래서 프록시가 요청마다 edge secret을 덮어쓰고, API 미들웨어가 값을 검사해 맞지 않으면 403을 돌려준다. 배치 호출은 이 값 대신 OIDC로 검증한다.

pg_cron과 Edge Function으로 돌던 주기 작업은 Cloud Scheduler가 OIDC 토큰과 함께 API를 부르는 방식으로 바꿨다. audience 값이 어긋나면 배치 전체가 조용히 401로 실패하기 때문에, 개통 때 audience를 반드시 대조하라고 운영 문서에 적었다. GitHub Actions는 장기 key 없이 Workload Identity Federation으로 GCP에 접근하고, 비밀값은 서비스별 Secret Manager IAM으로 나눴다.

계획보다 단순하게 바꾼 것도 있다. DB 연결은 `cloud-sql-python-connector` 대신 Cloud Run에 마운트한 Cloud SQL 볼륨과 Unix 소켓을 썼다. 별도 staging 프로젝트는 운영과 비용 부담이 얻는 것보다 커서 두지 않았다.

프론트는 Workers Static Assets로 배포했다. Cloudflare가 [새 프로젝트에는 Pages 대신 Workers를 쓰라고 권하기](https://developers.cloudflare.com/workers/best-practices/workers-best-practices/) 때문이다.

## 빈 DB로 시작하면서 빠진 가격 초기값

처음 계획은 변환 이관이었다. 상품, 옵션, 쿠폰, 단가처럼 사용자와 무관한 데이터를 새 스키마로 바꿔 옮기는 스크립트를 짰다. 7월 23일에 개발 중 쌓인 Alembic 리비전을 베이스라인 하나로 합치면서 이 경로를 접고 스크립트도 지웠다. 실사용자가 거의 없어 기존 데이터를 옮기지 않아도 됐기 때문이다. 운영 DB는 빈 Cloud SQL에 베이스라인을 적용하고 디자인 예시 같은 기본 데이터를 시드로 넣는 방식으로 바꿨다.

스키마까지 다시 설계한 것은 옮길 데이터가 거의 없어서 가능했다. [Val Town이 Supabase를 떠날 때](https://blog.val.town/migrating-from-supabase)는 DB가 40GB였고 데이터를 옮기는 데 1주가 걸렸다. 데이터가 많은 서비스라면 스키마를 유지한 채 호스트부터 옮기는 편이 현실적이다.

운영 DB를 부트스트랩하고 보니 설정과 가격 테이블이 둘 다 0행이었다. 로컬 시드 스크립트는 운영 환경에서 실행을 막아 뒀고, 마이그레이션에도 초기 행을 넣는 부분이 없었다.

<figure class="diagram">
<ol class="flow">
<li><div class="card"><small>빈 운영 DB</small><b>설정 · 가격 0행</b></div></li>
<li><div class="card"><small>관리자 화면</small><b>기존 행만 수정 가능</b></div></li>
<li><div class="card"><small>가격 키 40개</small><b>채울 수단 없음</b></div></li>
<li><div class="card bad"><small>하나라도 비면</small><b>가격 계산 실패</b></div></li>
</ol>
<figcaption>관리자 화면은 있는 행만 고칠 수 있어서, 빈 DB에서는 가격을 넣을 방법이 없었다.</figcaption>
</figure>

운영자용 부트스트랩 스크립트에 `seed-config` 서브커맨드를 더해 해결했다. 기본값은 로컬 시드와 같은 파일 하나에서 가져오고 덮어쓰기 동작만 나눴다. 로컬은 일부 값만 옛것으로 남지 않게 덮어쓴다. 운영은 빠진 행만 채워서, 다시 실행해도 운영자가 화면에서 조정한 값을 되돌리지 않는다.

## 운영 전환에서 걸린 콘솔 등록과 환경변수

외부 콘솔에 등록한 값은 DNS를 되돌려도 원래대로 돌아오지 않는다. 전환 체크리스트를 대조하다 OAuth와 토스 웹훅을 문서마다 한 문장에 묶어 다루고 있는 것을 발견했다. 둘은 성격이 달랐다. OAuth redirect URI는 새 주소를 추가해도 기존 등록과 함께 쓸 수 있다. 토스 웹훅은 [상점아이디별로 설정](https://docs.tosspayments.com/guides/v2/webhook)하므로, 기존 등록을 지우고 새 주소로 바꾸면 같은 상점을 쓰는 다른 서비스가 통지를 받지 못한다. 이번에는 기존 서비스에 실사용이 없어 그 위험이 없었다.

OAuth는 등록 시점도 문서끼리 어긋나 있었다. 공개 회원가입이 없어 소셜 로그인이 유일한 가입 경로였다. redirect URI를 등록하기 전에는 새 스토어에 아무도 로그인할 수 없으므로, 컷오버가 아니라 배포 직후에 등록해야 했다.

환경변수에서도 빠진 것이 있었다. 비로컬 환경에서는 외부 연동 설정이 없으면 준비 상태 검사가 503을 내거나 해당 요청을 막게 해 뒀다. 그런데 문자 발송 업체의 템플릿 ID 두 개는 이 검사 대상이 아니었고, Cloud Run 환경변수에도 없었다. 상태 검사는 정상인데 인증번호는 알림톡 대신 평문 SMS로 나가고, 결제 완료 알림톡은 로그도 없이 발송되지 않았다. 두 키를 OpenTofu 변수 예시에 경고와 함께 추가했다.

## 정리: 기능마다 새 소유자를 적은 매핑 표

Supabase를 걷어 내고 나니 인가, 채번, 주기 작업, 업로드 인증, 서비스 간 접근 제어가 하나씩 직접 정하고 테스트할 경계가 됐다. 이 작업의 기준은 처음에 만든 매핑 표였다. 데이터 이관은 접었지만, 재설계가 기능 개편으로 번지지 않게 막는 역할은 끝까지 그 표가 했다.
