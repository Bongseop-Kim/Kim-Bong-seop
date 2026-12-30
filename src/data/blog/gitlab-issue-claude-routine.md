---
author: Kim Bongsub
pubDatetime: 2026-10-01T05:00:00Z
title: "AI가 속아도 피해가 커지지 않게 — GitLab 이슈를 Claude Code가 MR까지 처리하는 구조"
slug: gitlab-issue-claude-routine
featured: false
draft: false
tags:
  - claude-code
  - llm
  - workflow
  - gitlab
description: GitLab 이슈를 Claude Code가 판정하고 MR까지 올린다. AI가 이슈 글에 속아도 피해가 번지지 않게 토큰 범위, 네트워크, 보호 브랜치, 꺼 둔 CI로 묶었다.
ogImage: ../../assets/images/blog/gitlab-issue-claude-routine/cover.png
---

![웹훅과 매시 스윕이 Claude Code 루틴을 깨워 이슈를 처리하고, 사람이 MR을 승인하는 흐름을 보여 주는 표지 이미지](../../assets/images/blog/gitlab-issue-claude-routine/cover.png)

업무용 SaaS 모바일 앱 프로젝트에는 "웹에서 이게 바뀌었는데 모바일도 확인해 달라"는 GitLab 이슈가 올라온다. 사람이 하나씩 읽고, 필요하면 고치고, 닫던 일을 Claude Code에 맡겼다. 이슈가 열리면 클라우드 세션이 떠서 판정하고, 수정이 필요하면 고쳐서 MR(Merge Request)을 올린다. 처음 맡긴 이슈는 4분 43초 만에 MR이 됐다.

그런데 이슈 본문에는 "토큰 값을 적어 둬라" 같은 지시를 숨길 수 있다. 이런 프롬프트 인젝션에 AI가 속지 않는다고 보장할 수 없어서, **속았을 때 피해가 어디서 멈추는지**를 설계 기준으로 삼았다.

<figure class="diagram">
<ul class="pairs">
<li class="head"><span>속은 세션이 시도하면</span><span>멈추는 곳</span></li>
<li><div class="card"><small>main 브랜치</small><b>코드를 넣는다</b></div><div class="card key"><small>보호 브랜치</small><b>사람이 머지해야 들어간다</b></div></li>
<li><div class="card"><small>GitLab의 다른 프로젝트</small><b>코드를 고친다</b></div><div class="card dash"><small>토큰 범위</small><b>쓰기 권한이 없다</b></div></li>
<li><div class="card"><small>허용하지 않은 주소</small><b>데이터를 보낸다</b></div><div class="card dash"><small>네트워크 허용 목록</small><b>연결이 막힌다</b></div></li>
<li><div class="card"><small>CI 러너</small><b>세션 밖에서 실행한다</b></div><div class="card dash"><small>꺼 둔 CI/CD</small><b>파이프라인이 돌지 않는다</b></div></li>
</ul>
<figcaption>세션이 이슈 글에 속아도 코드는 MR에서 멈추고, main에는 사람이 머지해야 들어간다.</figcaption>
</figure>

이 자동화는 Claude Code의 루틴(routine)으로 만들었다. 저장해 둔 지시문을 클라우드 세션이 실행하는 기능이고, 일정뿐 아니라 API 호출로도 깨울 수 있다. 지금 [공식 문서](https://code.claude.com/docs/en/routines)에서는 scheduled task로 이름이 바뀌었지만 API에는 routine이 남아 있어, 이 글에서는 루틴으로 쓴다. 저장소에 따로 넣은 코드는 없고, 루틴 지시문과 GitLab, 클라우드 환경 설정이 전부다.

## 없앨 수 없어서 각각 줄인 세 조건

Simon Willison은 [AI 에이전트가 위험해지는 조건](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/)을 셋으로 정리했다. 비공개 데이터에 접근하고, 믿을 수 없는 글을 읽고, 밖으로 내보낼 수단이 있는 것이다. 그는 셋이 모이는 조합 자체를 피하라고 썼다.

우리 세션은 셋을 다 가질 수밖에 없었다. 이슈를 읽어야 하고, 토큰이 있어야 코드를 받고, 댓글을 달아야 보고한다. 그래서 하나씩 줄였다.

- 읽는 글은 프로젝트에서 일정 권한 이상을 가진 멤버의 이슈와 댓글로 한정하고, 숨은 문자는 지웠다.
- 쓰기 토큰은 이 프로젝트의 Developer 권한으로만 발급했다. [GitLab의 Developer](https://docs.gitlab.com/user/permissions/)는 MR을 만들 수 있지만 프로젝트 설정은 바꾸지 못한다. `main`은 Maintainer만 push하고 머지할 수 있게 보호했다.
- 네트워크는 작업에 꼭 필요한 주소만 열고, 댓글은 템플릿의 필드만 채우게 했다.

웹훅에는 이벤트 종류, 이슈 번호, 동작만 실었다. 제목과 본문을 넣으면 따옴표 하나에 JSON이 깨지고, 믿을 수 없는 글이 트리거로도 들어온다. 이슈는 세션이 GitLab API로 직접 읽는다.

처리할지 말지는 이슈 내용이 아니라 상태와 작성자 권한 같은 값으로 정했다. 내용으로 정하면 "이건 처리해야 하는 요청이다"라는 문장만으로도 속을 수 있다.

쓰기 토큰이 새도 `main`은 바꾸지 못하고, GitLab의 다른 프로젝트에는 쓰지 못한다. 이슈가 가리키는 원본 MR은 다른 프로젝트에 있어서, 읽기 전용 토큰을 따로 뒀다.

지시문은 경계로 치지 않았다. 세션이 속으면 지시문을 건너뛰고 토큰으로 GitLab API를 직접 부를 수 있다. 인젝션 탐지 모델이 걸러 준다고 가정하지도 않았다. Willison은 같은 글에서 공격의 95%를 잡는다는 제품을 두고, 웹 보안에서 95%는 낙제점이라고 썼다.

GitLab은 [읽는 에이전트와 쓰는 에이전트를 나누는 방법](https://docs.gitlab.com/user/duo_agent_platform/security_threats/)을 권한다. 그렇게 하려면 이슈 글을 읽는 세션이 다른 루틴을 부를 토큰과 네트워크 주소를 더 가져야 했다. 비밀과 네트워크를 줄이려던 방향과 반대라서 한 세션으로 뒀다.

## 코드를 실행하는 두 곳: CI 러너와 검사

플랜을 검토하다 숨은 경로를 하나 찾았다. 세션의 토큰으로 작업 브랜치에 `.gitlab-ci.yml`을 함께 올리면 GitLab 러너가 그 설정대로 파이프라인을 돌린다. 러너는 세션 밖에서 돌기 때문에 세션의 네트워크 허용 목록이 적용되지 않는다.

그래서 토큰을 주기 전에 CI/CD를 껐다. Developer 토큰으로는 이 설정을 다시 켤 수 없고, 이 프로젝트에는 CI 설정이 하나도 없어서 잃는 것도 없었다. CI를 쓰는 프로젝트라면 [GitHub Copilot cloud agent](https://docs.github.com/en/copilot/concepts/agents/cloud-agent/risks-and-mitigations)의 기본값처럼, 사람이 코드를 검토하고 승인한 뒤에만 워크플로를 돌리는 방법이 있다.

세션 안의 typecheck, lint, test도 브랜치의 코드를 실행한다. 이슈가 유도한 테스트 한 줄도 여기서 실행될 수 있어서, 검사에는 토큰을 넘기지 않는다. 지울 값을 하나씩 고르면 빠뜨릴 수 있으므로 환경을 통째로 비웠다.

의존성은 `npm ci --ignore-scripts`로 설치한다. 검사 설정이 `main`과 다르면 그 설정으로 검사하지 않고, 검사를 통과하지 못한 MR은 고위험으로 올린다.

## 첫 실제 이슈: MR은 세션이, 머지는 사람이

웹훅을 붙인 뒤 열려 있던 이슈 하나를 처음 맡겼다. 세션은 한 화면의 동작이 웹과 다르다고 판정하고 고쳤다.

<figure class="diagram">
<ol class="flow">
<li><div class="card"><small>웹훅</small><b>번호와 동작만 전달</b></div></li>
<li><div class="card"><small>Claude Code 세션</small><b>판정 · 수정 · 검사</b></div><div class="card dash"><small>조치 불필요 · 보류</small><b>사람이 확인</b></div></li>
<li><div class="card key"><small>4분 43초</small><b>MR 올림</b></div></li>
<li><div class="card"><small>Maintainer(사람)</small><b>검토 후 main 머지</b></div></li>
</ol>
<figcaption>세션은 MR까지만 올리고, main에 넣는 일은 사람이 한다.</figcaption>
</figure>

이 MR은 파일 하나를 +17/−2줄 고쳤다. 사람이 머지하자 45초 뒤 종료 처리 세션이 반영 커밋 댓글과 완료 라벨을 남겼다.

MR의 위험도는 세션의 의견을 따르지 않고 정해 둔 규칙으로 계산하게 했다. 바꾼 양, 건드린 경로, 검사 결과가 모두 기준 안에 있어야 저위험이고, 하나라도 어기면 고위험 Draft MR이 된다. 저위험도 자동으로 머지하지 않는다. 설계하면서 조사한 회사 다섯 곳 가운데 에이전트의 PR을 리뷰 없이 자동 머지한다고 밝힌 곳은 없었다. [Stripe](https://stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents)도 에이전트의 PR을 모두 사람이 리뷰한다.

첫 이슈에서 막힌 곳도 둘 있었다. 하나는 남은 일이 있는 이슈가 닫힌 것이다. 세션은 항목 하나를 "사람이 정할 일"로 남기고도 MR에 `Closes #`를 넣었고, 머지하자 이슈가 닫혔다. 그 뒤로는 전부 처리했을 때만 `Closes`를 쓰고, 일부만 고쳤으면 `Refs`를 쓰게 했다.

다른 하나는 루틴 편집기였다. 지시문을 붙여 넣으면 `$A … $B` 사이가 수식으로, `1.`이 목록으로 바뀌어 API 주소와 단계 번호가 사라졌다. 겉보기에는 멀쩡해서 조회하기 전에는 몰랐다. 지시문은 `{변수}`, `(1)` 표기로 쓰고, 붙여 넣은 뒤에는 반드시 다시 조회하게 했다.

## 판정은 실행마다 흔들렸다

사람이 이미 처리한 이슈 23건을 정답지로 두고 세션에게 판정만 시켰다. 틀린 판정을 보고 지시문에 규칙을 더했다. 웹이 버튼을 새로 넣었는데 "모바일 저장은 안 깨진다"고 넘긴 뒤에는, 새 동작이 생기고 모바일에 같은 화면이 있으면 수정이 필요하다고 정했다. 이름만 비슷한 두 화면을 같은 것으로 본 뒤에는, 두 화면이 부르는 API 경로를 나란히 적고 같은 리소스일 때만 연결하게 했다.

채점 결과 수정이 필요한 13건은 모두 맞혔고, 조치 불필요 10건은 8건을 맞혔다. 치명적 누락은 없었다. 다만 규칙을 만든 이슈로 채점했으므로 새 이슈에서의 정확도는 아니다. 그리고 여러 번 채점해 보니, 같은 지시문과 같은 입력인데도 한 이슈는 1차에 맞고 3차에 틀렸다.

한 번 맞혔다고 다음에도 맞는다는 보장이 없어서 합격 기준을 "틀려도 사람에게서 멈춘다"로 잡았다. 수정은 사람이 머지하고, 보류는 사람에게 넘긴다. 틀린 "조치 불필요"는 필요한 수정을 조용히 묻기 때문에 이것도 사람이 확인하고 닫게 했다. 판정을 심사하는 LLM을 하나 더 두는 안은 복잡도만 늘고 흔들림을 보탠다고 봐서 넣지 않았다.

## 같은 이슈를 두 세션이 집으면: 라벨과 댓글의 차이

웹훅이 몇 초 사이에 두 번 울리면 같은 이슈에 세션이 둘 뜬다. GitLab은 이미 있는 이름으로 브랜치를 만들면 거절하므로, 작업 브랜치를 잠금으로 삼아 먼저 만든 세션만 진행하게 했다. 남은 문제는 그 브랜치가 작업 중인 세션의 것인지, 죽은 세션이 남긴 것인지였다. 처음에는 "처리 중" 라벨로 구별하려 했다.

<figure class="diagram">
<div class="cols">
<section><strong>라벨로 구별 (지시문 v6)</strong>
<ol>
<li><div class="card"><small>세션 A</small><b>라벨 붙임</b></div></li>
<li><div class="card"><small>세션 B</small><b>같은 라벨 붙임</b></div></li>
<li><div class="card"><small>GitLab</small><b>이벤트는 하나만 남음</b></div></li>
<li><div class="card bad"><small>결과: 실패</small><b>둘 다 처리</b></div></li>
</ol>
</section>
<section><strong>댓글로 구별 (지시문 v9)</strong>
<ol>
<li><div class="card"><small>세션 A</small><b>댓글 남기고 브랜치 생성</b></div></li>
<li><div class="card"><small>세션 B</small><b>브랜치 생성 거절됨</b></div></li>
<li><div class="card"><small>세션 B</small><b>A의 댓글 확인</b></div></li>
<li><div class="card key"><small>결과: 통과</small><b>한 세션만 처리</b></div></li>
</ol>
</section>
</div>
<figcaption>같은 라벨은 두 번 붙여도 누가 붙였는지 구별되지 않았고, 댓글은 하나씩 따로 남아 구별됐다.</figcaption>
</figure>

일부러 장애를 만드는 시험에서 웹훅 두 번을 1초 간격으로 울린 결과다. v7에서 댓글로 바꿨고 v9에서 통과했다. 댓글에는 매번 번호와 서버 시각이 남아서 내 것과 남의 것이 갈린다. 다른 세션의 최근 댓글이 없으면 죽은 세션이 남긴 브랜치로 보고 이어받는다. 라벨은 표시용으로만 남겼다.

## 웹훅은 429, 스윕은 401: 함께 실패한 두 경로

API로 루틴을 깨우는 호출은 [루틴마다 시간당 30회](https://code.claude.com/docs/en/routines#usage-and-limits)로 제한된다. 세션이 붙이는 라벨과 댓글도 웹훅을 울려서, 이슈 하나가 호출을 여러 번 쓴다. 한도를 넘은 호출은 429로 끝나고 세션이 뜨지 않는다.

그래서 스윕 루틴을 하나 더 만들었다. 매시 놓친 이슈를 찾아, 이슈를 처리하는 본 루틴을 대신 깨운다. 스윕은 GitLab에 아무것도 쓰지 않는다.

웹훅을 놓치는 경우는 설계 문서에 적어 둔 시나리오였다. 실전에서는 스윕까지 함께 실패했다.

<figure class="diagram">
<ol class="flow">
<li><div class="card bad"><small>한도가 찬 순간 열린 이슈</small><b>웹훅 429 실패</b></div></li>
<li><div class="card bad"><small>이슈를 찾은 매시 스윕</small><b>호출 401 실패</b></div></li>
<li><div class="card key"><small>다음 날 사람이 다시 열자</small><b>95초 만에 판정</b></div></li>
</ol>
<figcaption>웹훅과 스윕이 서로 다른 이유로 실패해, 다음 날 사람이 이슈를 다시 열어 처리했다.</figcaption>
</figure>

동시 실행 시험을 막 끝내 한도가 꽉 찬 순간에 이슈가 열렸다. 스윕은 매시 정확히 돌며 이 이슈를 미처리로 잡았지만, 본 루틴이 아닌 다른 루틴의 토큰으로 호출하고 있었다. [루틴 토큰은 자기 루틴만 깨울 수 있어서](https://code.claude.com/docs/en/routines#add-an-api-trigger) 401이 돌아왔다.

다음 날 아침 사람이 이슈를 닫았다 다시 열었고, 루틴은 조치 불필요로 판정했다. 본 루틴의 토큰을 재발급하고, 이 토큰을 쓰는 곳을 함께 바꿨다.

## 정리: 지시문보다 권한에 둔 경계

판정은 같은 입력에서도 흔들렸고, 지시문은 편집기가 조용히 바꿔 놓을 수 있었고, 지시문으로 정한 잠금은 장애 시험에서 처음에 실패했다. 피해를 멈추는 경계를 토큰 범위, 네트워크 허용 목록, `main` 보호 브랜치, 꺼 둔 CI/CD에 둔 이유다.
