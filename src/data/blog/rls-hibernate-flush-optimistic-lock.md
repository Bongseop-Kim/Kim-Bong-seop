---
author: Kim Bongsub
pubDatetime: 2026-12-29T01:00:00Z
modDatetime: 2026-12-30T20:00:00Z
title: "@Version이 없는데 왜 OptimisticLockException이 날까 — PostgreSQL RLS, Hibernate flush, HikariCP 커넥션 반납"
slug: rls-hibernate-flush-optimistic-lock
featured: false
draft: false
tags:
  - postgresql
  - jpa
  - debugging
ogImage: ../../assets/images/blog/rls-hibernate-flush-optimistic-lock/cover.png
description: "커넥션 풀에 테넌트 값이 남지 않도록 넣은 RESET이 Hibernate의 커밋 시점 flush보다 먼저 실행돼, RLS가 UPDATE를 0건으로 만든 문제와 해결 방법."
---

![RESET이 UPDATE보다 먼저 실행돼 수정된 행이 0건이 되는 순서를 그린 표지 이미지](../../assets/images/blog/rls-hibernate-flush-optimistic-lock/cover.png)

여러 고객이 한 데이터베이스를 함께 쓰는 멀티테넌트 서비스에서 새 고객의 초기 데이터를 만드는 작업이 항상 실패했다. Spring Boot와 JPA로 만든 서버이고, 고객별 데이터는 PostgreSQL의 행 수준 보안(Row-Level Security, RLS)으로 나눈다.

실패 지점은 분류 데이터의 상위 항목을 연결하는 UPDATE였다. 바로 앞에서 INSERT한 행인데 UPDATE 결과는 0건이었다. 같은 구조를 작은 예제로 만들면 이런 예외가 나온다.

```text
jakarta.persistence.OptimisticLockException:
  Unexpected row count (expected row count 1 but was 0)
  [update category set name=?,parent_id=? where id=?]
```

엔티티에는 `@Version`이 없고, 같은 행을 동시에 고친 트랜잭션도 없다. 원인은 며칠 전에 넣은 `RESET` 한 줄이었다. 커넥션 풀에 이전 고객의 설정값이 남지 않게 하려던 코드인데, **Hibernate가 미뤄 둔 마지막 UPDATE보다 먼저 실행됐다.**

<figure class="diagram">
<div class="cols">
<section><strong>flush를 커밋에 맡긴 경우</strong>
<ol>
<li><div class="card"><small>애플리케이션</small><b>parentId 변경</b></div></li>
<li><div class="card"><small>JDBC</small><b>RESET</b></div></li>
<li><div class="card bad"><small>커밋 시점 flush</small><b>UPDATE 0건</b></div></li>
<li><div class="card dash"><small>트랜잭션</small><b>롤백</b></div></li>
</ol>
</section>
<section><strong>RESET 전에 flush한 경우</strong>
<ol>
<li><div class="card"><small>애플리케이션</small><b>parentId 변경</b></div></li>
<li><div class="card key"><small>명시적 flush</small><b>UPDATE 1건</b></div></li>
<li><div class="card"><small>JDBC</small><b>RESET</b></div></li>
<li><div class="card"><small>트랜잭션</small><b>커밋</b></div></li>
</ol>
</section>
</div>
<figcaption>같은 UPDATE라도 RESET 뒤에 전송되면 RLS 조건에 맞는 행이 없어 0건이 된다.</figcaption>
</figure>

먼저 `RESET` 앞에서 flush하도록 순서를 바로잡았고, 그다음 테넌트 값을 트랜잭션 범위로 설정해 `RESET` 자체를 없앴다.

이 한 줄이 왜 UPDATE를 0건으로 만드는지 알려면 RLS, PostgreSQL 설정값의 적용 범위, HikariCP의 커넥션 반납, Hibernate의 flush 시점을 함께 봐야 한다.

## RLS는 정책에 맞지 않는 행을 오류 없이 제외한다

RLS를 켠 테이블에는 정책(policy)을 만든다. 우리 서비스의 정책을 줄이면 이렇다.

```sql
ALTER TABLE category ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON category
  USING (tenant_id = current_setting('app.current_tenant'));
```

서버는 쿼리를 실행하기 전에 `app.current_tenant`에 현재 테넌트 ID를 넣는다. PostgreSQL은 `USING` 조건이 참인 행만 조회하고 수정하게 한다.

조건에 맞지 않는 행을 UPDATE하면 권한 오류가 날 것 같지만 그렇지 않다. [CREATE POLICY 문서](https://www.postgresql.org/docs/current/sql-createpolicy.html)는 이런 행이 보통 조용히 제외되고 오류는 보고되지 않는다고 설명한다. 데이터베이스에서는 정상으로 끝난 UPDATE이고, 수정된 행만 0건이다.

설정값의 상태에 따라서도 결과가 다르다. PostgreSQL 17에서 같은 정책을 만들어 실행한 결과다.

| `app.current_tenant`의 상태 | 쿼리 결과 |
| --- | --- |
| 세션에서 한 번도 설정하지 않음 | `unrecognized configuration parameter` 오류 |
| 설정한 뒤 `RESET` | 빈 문자열이 되어 0건, 오류 없음 |

한 번이라도 값을 넣었던 커넥션에서는 설정이 빠져도 오류가 나지 않는다. 커넥션을 재사용하는 서버에서 이 문제를 찾기 어려운 이유다.

## SET의 적용 범위와 커넥션 풀

[`set_config`](https://www.postgresql.org/docs/current/functions-admin.html#FUNCTIONS-ADMIN-SET) 함수의 세 번째 인자 `is_local`은 설정값의 적용 범위를 정한다.

| 호출 | 적용 범위 | 커밋한 뒤 |
| --- | --- | --- |
| `set_config(이름, 값, true)` | 현재 트랜잭션 | 사라짐 |
| `set_config(이름, 값, false)` | 현재 세션 | 남음 |

초기 데이터 생성은 `false`로 값을 넣고 있었다. 커넥션 풀은 데이터베이스 세션을 끊지 않고 다음 요청에 다시 빌려준다. 세션 범위로 넣은 값을 커밋하면 그 커넥션을 다음에 빌린 코드에서도 이전 테넌트 ID가 보인다.

그래서 작업이 끝날 때 값을 초기화하는 코드를 넣었다.

```java
} finally {
    statement.execute("RESET app.current_tenant");
    DataSourceUtils.releaseConnection(connection, dataSource);
}
```

### RESET도 롤백된다

비동기 작업용 스레드 풀에도 같은 처리가 필요했다. 여기서는 Spring 트랜잭션 없이 커넥션을 직접 빌리므로 `RESET`만으로는 부족했다.

[RESET 문서](https://www.postgresql.org/docs/current/sql-reset.html)에 따르면 `RESET`의 효과는 트랜잭션을 롤백하면 취소된다. HikariCP는 `autoCommit`이 `false`이고 커밋하지 않은 작업이 있으면 커넥션을 반납할 때 롤백한다. [HikariCP 7.0.2의 `ProxyConnection.close()`](https://github.com/brettwooldridge/HikariCP/blob/HikariCP-7.0.2/src/main/java/com/zaxxer/hikari/pool/ProxyConnection.java)에 있는 코드다.

```java
if (isCommitStateDirty && !isAutoCommit) {
   delegate.rollback();
}
```

두 동작이 만나면 지운 값이 되살아난다. 세션 범위로 테넌트 `A`를 넣고 커밋한 커넥션으로 두 경우를 실행했다.

<figure class="diagram">
<div class="cols">
<section><strong>커밋하지 않고 반납</strong>
<ol>
<li><div class="card"><small>RESET 직후</small><b>빈 문자열</b></div></li>
<li><div class="card"><small>HikariCP가 반납 처리</small><b>롤백으로 RESET 취소</b></div></li>
<li><div class="card bad"><small>다시 빌린 커넥션</small><b>테넌트 A가 남음</b></div></li>
</ol>
</section>
<section><strong>커밋하고 반납</strong>
<ol>
<li><div class="card"><small>RESET 직후</small><b>빈 문자열</b></div></li>
<li><div class="card key"><small>반납하기 전</small><b>커밋으로 RESET 확정</b></div></li>
<li><div class="card"><small>다시 빌린 커넥션</small><b>빈 문자열</b></div></li>
</ol>
</section>
</div>
<figcaption>RESET한 뒤 커밋하지 않고 반납하면 롤백되면서 이전 테넌트 값이 되살아난다.</figcaption>
</figure>

스레드 풀 쪽은 `rollback()`, `RESET`, `commit()` 순서로 바꿨다. 먼저 롤백하는 이유는 커밋하지 않은 다른 작업이 `RESET`과 함께 커밋되는 것을 막기 위해서다.

## Hibernate는 UPDATE를 언제 보내나

초기 데이터 생성은 Spring이 관리하는 트랜잭션 안에서 실행된다. `finally`의 `RESET`도 같은 트랜잭션에 포함되므로 커밋하면 함께 반영된다. 값은 남지 않게 됐지만 이번에는 UPDATE가 실패했다.

[Hibernate 문서](https://docs.hibernate.org/orm/7.2/userguide/html_single/#flushing)는 영속성 컨텍스트(persistence context)를 트랜잭션 단위의 쓰기 지연(transactional write-behind) 캐시로 설명한다. 엔티티의 필드를 바꿔도 SQL은 바로 나가지 않고, flush할 때 INSERT, UPDATE, DELETE로 바뀌어 전송된다.

기본값인 `AUTO` 모드에서 flush가 일어나는 시점은 세 가지다.

- 트랜잭션을 커밋하기 직전
- 대기 중인 변경과 겹치는 테이블을 조회하는 JPQL·HQL 쿼리를 실행하기 직전
- 동기화 대상을 지정하지 않은 네이티브 SQL을 Hibernate로 실행하기 직전

JDBC 커넥션으로 직접 실행한 `RESET`은 여기에 없다. Hibernate는 이 구문이 실행되는지 알 수 없으므로 대기 중인 변경을 먼저 보내지 않는다.

### 반복문의 마지막 UPDATE만 남은 이유

분류 데이터를 만드는 코드는 이런 구조였다.

```java
for (CategoryTemplate template : templates) {
    Category category = repository.save(new Category(template));

    if (template.hasParent()) {
        Category parent = repository.findByName(template.parentName());
        category.setParentId(parent.getId());
    }
}
```

`findByName`은 `category` 테이블을 조회하므로 flush를 일으킨다. 이때 앞 반복에서 바꾼 `parentId`가 UPDATE로 나간다. 마지막 항목의 `parentId`를 바꾼 뒤에는 이 테이블을 조회하는 코드가 없다. 그 UPDATE는 커밋할 때까지 영속성 컨텍스트에 남는다.

항목 3개로 줄인 예제에서 Hibernate가 보낸 SQL의 마지막 부분이다.

```text
insert into category (name,parent_id,id) values (?,?,?)
update category set name=?,parent_id=? where id=?      -- 두 번째 항목
select ... from category where name=?
RESET app.current_tenant
commit()
update category set name=?,parent_id=? where id=?      -- 세 번째 항목, 0건
```

앞의 UPDATE는 테넌트 값이 있을 때 실행돼 성공했고, 마지막 UPDATE만 `RESET` 뒤에 실행됐다.

## 0건이 낙관적 락 예외로 바뀌는 과정

Hibernate는 기본 키로 엔티티 하나를 UPDATE하면 1건이 수정될 것으로 기대한다. 결과가 다르면 `StaleStateException` 계열의 예외를 던진다.

[`StaleStateException` 문서](https://docs.hibernate.org/orm/7.2/javadocs/org/hibernate/StaleStateException.html)에는 두 가지 발생 조건이 있다. 하나는 버전 번호나 타임스탬프 검사에 실패한 경우이고, 다른 하나는 존재하지 않는 행을 수정하거나 삭제하려는 경우다. 두 번째 조건에는 `@Version`이 필요 없다. JPA API에서는 이 예외가 `OptimisticLockException`으로 바뀌어 전달된다.

<figure class="diagram">
<ol class="flow">
<li><div class="card"><small>PostgreSQL</small><b>RLS가 행을 제외, 오류 없이 0건</b></div></li>
<li><div class="card key"><small>Hibernate</small><b>1건을 기대했는데 0건</b></div></li>
<li><div class="card"><small>Hibernate 예외</small><b>StaleState<wbr />Exception</b></div></li>
<li><div class="card bad"><small>JPA로 전달된 실패</small><b>Optimistic<wbr />LockException</b></div></li>
</ol>
<figcaption>PostgreSQL은 오류를 내지 않았고, 기대한 행 수와 다르다는 Hibernate의 판단이 락 예외로 전달됐다.</figcaption>
</figure>

RLS가 제외한 행과 삭제된 행은 Hibernate에서 구분되지 않는다. 둘 다 수정된 행이 0건이라는 결과만 돌아온다. RLS를 쓰는 서비스에서 이 예외를 만나면 동시 수정과 함께 UPDATE가 실행된 순간의 테넌트 값도 봐야 한다.

## 적용: RESET보다 먼저 flush

테넌트 값이 있는 동안 대기 중인 변경을 모두 보내도록 `flush()`를 넣었다.

```java
try {
    setTenant(connection, tenantId);
    createDefaultData(customer);

    repository.flush();           // 테넌트 값이 있을 때 UPDATE 전송
    markInitialized(customer);
} catch (Exception e) {
    log.error("초기화 실패", e);
    TransactionAspectSupport.currentTransactionStatus().setRollbackOnly();
} finally {
    resetTenant(connection);
}
```

[`JpaRepository.flush()`](https://docs.spring.io/spring-data/jpa/docs/current/api/org/springframework/data/jpa/repository/JpaRepository.html)는 대기 중인 모든 변경을 보낸다. 특정 리포지토리의 엔티티만 보내는 메서드가 아니어서 한 번만 호출하면 된다.

위치도 `markInitialized` 앞이어야 했다. [선언적 트랜잭션](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/tx-decl-explained.html)은 메서드를 감싼 프록시에서 커밋하므로, 커밋 시점의 flush에서 난 예외는 메서드 안의 `catch`로 잡을 수 없다. 명시적으로 flush하면 실패를 메서드 안에서 처리하고 완료 상태를 기록하기 전에 멈출 수 있다.

## 세션 범위를 트랜잭션 범위로

`flush()`는 순서를 바로잡지만 `RESET`에 기대는 구조는 그대로다. `RESET`이 실패하면 테넌트 값이 풀에 반납된 커넥션에 남을 수 있다. 초기 데이터 생성은 전체가 한 트랜잭션 안에서 실행되므로 테넌트 값을 트랜잭션 범위로 설정하도록 바꿨다.

```sql
SELECT set_config('app.current_tenant', :tenantId, true);
```

커밋 시점의 flush는 트랜잭션이 끝나기 전에 실행되므로 이때도 테넌트 값이 남아 있다. 커밋이나 롤백이 끝나면 값이 사라져서 `finally`의 `RESET`도 지웠다. 앞의 예제에서 `is_local`을 `true`로 바꾸고 `RESET`과 명시적 `flush()`를 모두 빼도 마지막 UPDATE는 성공했다. 다음에 빌린 커넥션의 값은 빈 문자열이었다.

<figure class="diagram">
<ul class="pairs">
<li class="head"><span>세션 범위와 RESET</span><span>트랜잭션 범위</span></li>
<li><div class="card"><small>커밋 시점 flush</small><b>테넌트 값이 이미 지워짐</b></div><div class="card key"><b>테넌트 값이 남아 있음</b></div></li>
<li><div class="card"><small>값을 지우는 방법</small><b>finally에서 RESET</b></div><div class="card"><b>트랜잭션이 끝나면 사라짐</b></div></li>
<li><div class="card"><small>풀에 반납한 커넥션</small><b>RESET 실패 시 남을 수 있음</b></div><div class="card"><b>값이 남지 않음</b></div></li>
</ul>
<figcaption>테넌트 값의 수명을 트랜잭션에 맞추면 값을 지우는 코드와 flush의 순서를 맞출 필요가 없다.</figcaption>
</figure>

서비스 코드의 `flush()`는 남겼다. 이제 `RESET`과의 순서 때문이 아니라, 완료 상태를 기록하기 전에 실패를 확인하기 위해서다.

트랜잭션 범위의 값은 다음 트랜잭션으로 이어지지 않는다. `REQUIRES_NEW`처럼 새 트랜잭션을 시작하는 코드에서는 테넌트 값을 다시 설정해야 한다.

## 정리: RLS와 JPA를 함께 쓸 때

- 작업이 한 트랜잭션 안에서 끝난다면 `set_config`의 `is_local`을 `true`로 두는 편이 안전하다. 값을 지우는 코드와 순서를 맞출 필요가 없다.
- 세션 범위 설정이 필요하면 `RESET`한 뒤 커밋까지 하고 커넥션을 반납한다.
- 트랜잭션 중간에 테넌트 값을 바꾸거나 지우기 전에는 `flush()`를 호출한다.
- `@Version`이 없는 엔티티에서 `OptimisticLockException`이 나면 RLS 정책과 UPDATE 실행 시점을 먼저 본다.
