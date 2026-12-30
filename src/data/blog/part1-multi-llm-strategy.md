---
author: Kim Bongsub
pubDatetime: 2026-02-28T00:00:00Z
modDatetime: 2026-12-28T00:00:00Z
title: "Codex 호출을 훅으로 강제하다 스킬 판단으로 바꾼 이유"
slug: claude-code-multi-llm-orchestration
featured: false
draft: false
tags:
  - claude-code
  - llm
  - mcp
ogImage: ../../assets/images/blog/claude-code-multi-llm-orchestration/cover.png
description: Claude Code의 파일 편집을 훅으로 가로채 Codex에 넘겼더니 성공이 오류로 표시되고 오타 수정도 Codex를 거쳤다. 맡길지 말지를 Claude가 스킬 기준으로 고르게 바꿨다.
---

![왼쪽 흰 카드 "훅으로 강제"에는 Edit | Write와 deny → Error, 오른쪽 남색 카드 "스킬로 판단"에는 SKILL.md와 Codex / Claude가 적힌 "Codex 호출을 훅에서 스킬로" 표지 이미지](../../assets/images/blog/claude-code-multi-llm-orchestration/cover.png)

oh-my-bridge는 Claude Code 안에서 OpenAI의 Codex CLI를 불러 구현을 맡기는 개인 오픈소스 플러그인이다. 처음에는 Claude가 코드 파일을 고치려 할 때마다 훅이 가로채 Codex에 넘겼다. 동작은 했지만 성공한 호출이 화면에 오류로 표시됐고, 오타 수정까지 Codex를 거치는 구조였다.

그래서 가로채는 훅을 지우고, 언제 맡길지를 스킬(`SKILL.md`)에 적어 Claude가 고르게 했다. 요청 26개로 확인하니 25개가 기대대로 나뉘었다. 이 가운데 두 개는 기대값을 고친 뒤에 센 것이다.

<figure class="diagram">
<ul class="pairs">
<li class="head"><span>훅으로 강제</span><span>스킬로 판단</span></li>
<li><div class="card"><small>Codex에 맡기는 기준</small><b>파일 확장자</b></div><div class="card key"><b>작업 의도</b></div></li>
<li><div class="card"><small>코드 파일의 오타 수정</small><b>Codex를 거친다</b></div><div class="card"><b>Claude가 직접 고친다</b></div></li>
<li><div class="card bad"><small>성공한 호출의 화면</small><b>Error로 표시</b></div><div class="card"><b>정상 호출로 표시</b></div></li>
</ul>
<figcaption>훅은 확장자만 보고 Codex로 보냈고, 바꾼 뒤에는 Claude가 작업 의도를 보고 맡길지 직접 할지 고른다.</figcaption>
</figure>

## 구현은 Codex, 판단은 Claude에 두려 한 이유

그전에는 oh-my-opencode(OmO)로 GPT와 Claude 구독을 함께 썼다. OmO는 [OpenCode](https://github.com/anomalyco/opencode)라는 다른 코딩 에이전트의 플러그인이라 Claude Code에는 설치할 수 없었다. 그 무렵 Anthropic은 구독 계정의 OAuth 로그인을 서드파티 도구에서 쓰는 것을 제한하기 시작했다([현재 정책](https://code.claude.com/docs/en/legal-and-compliance)). 쓰던 방식을 이어 갈 수 없어 Claude Code 안에서 GPT를 부르기로 했다.

OmO의 구조를 Claude Code 플러그인으로 옮기는 안도 검토했다. 전체를 분석해 옮기는 비용이 크고, 원본이 바뀔 때마다 따라가야 하는 부담이 있었다. 계획과 리뷰 같은 워크플로우는 이미 있는 [Superpowers](https://github.com/obra/superpowers) 플러그인에 맡기고, oh-my-bridge는 외부 모델을 부르는 일만 하게 했다.

역할은 지휘를 Claude에, 코드 생성을 GPT에 나눴다. 근거는 [OmO의 모델별 프롬프트 안내](https://github.com/code-yeongyu/oh-my-openagent/blob/7fe2746e96c63e0549cb7297d6bb0266b0d083c8/docs/guide/agent-model-matching.md)였다. Claude에는 상세한 절차가, GPT에는 간결한 원칙이 맞는다는 내용이다. 같은 계획 에이전트의 프롬프트가 Claude용은 약 1,100줄, GPT용은 약 121줄이다. 여러 단계를 정확히 따라야 하는 지휘는 Claude에, 목표를 주고 맡기는 코드 생성은 GPT에 맞는다고 봤다. 두 모델의 결과물을 재서 비교한 결론은 아니다.

이렇게 나누면 언제 Codex에 맡길지도 Claude가 정해야 한다. 첫 구현은 그렇지 않았다.

## 첫 구현: Edit와 Write를 가로채는 PreToolUse 훅

[`PreToolUse` 훅](https://code.claude.com/docs/en/hooks#pretooluse)은 Claude가 도구를 쓰기 직전에 실행되는 스크립트이고, 그 호출을 허용하거나 막을 수 있다. 세션 전체에 훅을 끼워 넣는 [oh-my-claudecode](https://github.com/Yeachan-Heo/oh-my-claudecode)의 방식을 줄여, 파일을 고치는 `Edit`와 `Write`만 잡았다.

<figure class="diagram">
<ol class="flow">
<li><div class="card"><small>Claude</small><b>Edit·Write 호출</b></div></li>
<li><div class="card"><small>PreToolUse 훅</small><b>확장자 확인</b></div><div class="card dash"><small>코드 파일이 아님</small><b>그대로 통과</b></div></li>
<li><div class="card"><small>Codex CLI</small><b>파일 수정</b></div></li>
<li><div class="card bad"><small>훅의 deny 응답</small><b>화면에 Error 표시</b></div></li>
</ol>
<figcaption>Codex가 파일을 고친 뒤 훅이 Claude의 원래 편집을 막았고, 막았다는 응답이 화면에는 오류로 나왔다.</figcaption>
</figure>

훅은 코드 파일이면 Codex CLI를 실행했다. `Edit`가 불렸을 때는 Claude가 바꿀 내용을 이미 쓴 뒤라, Codex는 그 내용을 넘겨받아 적용하기만 했다. Codex가 파일을 고치고 나면 `permissionDecision: "deny"`를 돌려줘 Claude의 원래 편집을 막았다. 막지 않으면 같은 파일을 두 번 고치게 된다.

### 성공해도 Error로 보이는 deny

`deny`는 도구 호출을 막는 값이다. 이 훅에서는 "Codex가 이미 고쳤으니 다시 고치지 말라"는 뜻으로 썼지만, 당시 Claude Code의 화면에는 막힌 호출로만 나왔다. [저장소에 남긴 당시 기록](https://github.com/Bongseop-Kim/oh-my-bridge/blob/dc386ec/blog-draft.md)에서 옮기면 이렇다.

```text
⏺ Update(src/auth.ts)
  ⎿  PreToolUse:Edit hook returned blocking error
  ⎿  Error: ... Codex가 파일을 수정했습니다...
```

파일은 제대로 고쳐졌는데 사용자에게는 실패로 보였다. 호출을 막아서 성공을 알리는 구조라 안내 문구를 고쳐도 남는 문제였다.

### 오타 수정과 새 함수가 같은 Edit로 들어오면

더 큰 문제는 기준이었다. `Edit` 호출이 모두 코드 생성은 아니다. TODO 추가, 오타 수정, 주석 삽입은 Claude가 바로 고치는 편이 자연스럽다. 훅은 도구 이름과 파일 확장자만 보므로 코드 파일의 오타 하나와 새 함수 구현을 구분하지 못했다.

훅에도 장점은 있었다. 확장자만 맞으면 반드시 실행되니 빠뜨리지 않는다. 하지만 지휘를 Claude에게 맡기기로 해 놓고, 무엇을 맡길지는 확장자가 정하고 있었다.

## 전환: 기준은 스킬에, 결정은 Claude가

[claude-delegator의 규칙 파일](https://github.com/jarrodwatts/claude-delegator/tree/645c202b29ac5bdf930f2fd81265ab2ce57dacb3/rules)을 참고했다. Claude Code에서 GPT를 부르는 플러그인인데 훅이 없다. 어떤 상황에서 맡길지를 `rules/`에 적어 두면 Claude가 읽고 MCP(Model Context Protocol) 도구를 직접 호출한다. `Edit`를 막을 일이 없으니 `deny`도 없다.

oh-my-bridge도 가로채는 훅을 지우고 기준을 스킬로 옮겼다. 기준은 결과에 로직이 있느냐다. 스킬에서 일부만 옮기면 이렇다.

```md
**Delegate to Codex** when the result of the task is runnable code:
- New function, class, method, or module
- Adding or modifying logic in an existing file

**Handle directly** when the change contains no logic:
- Typo, wording, or comment fix
- Config value, constant, or version number update

**When in doubt: delegate.** ...
```

맡기기로 하면 Claude가 Codex의 MCP 도구를 부른다. 호출끼리 맥락이 이어지지 않으므로 목표, 배경, 제약, 하지 말아야 할 일 같은 일곱 항목을 매번 `prompt`에 채운다.

```js
mcp__plugin_oh-my-bridge_codex__codex({
  prompt: "<TASK부터 OUTPUT FORMAT까지 일곱 항목>",
  cwd: "<프로젝트 절대 경로>",
  sandbox: "workspace-write",
  "approval-policy": "never"
})
```

이 코드는 [oh-my-bridge v2.0.2](https://github.com/Bongseop-Kim/oh-my-bridge/tree/b8e3522)에서 옮겼고, 저장소는 그 뒤로 더 바뀌었다. 당시 연결에 쓴 `codex mcp-server` 명령은 2026년 9월에 나온 [Codex 0.154.0](https://github.com/openai/codex/releases/tag/rust-v0.154.0)에서 [제거됐다](https://learn.chatgpt.com/docs/mcp-server). 그래서 설치 방법은 다루지 않는다.

<figure class="diagram">
<ol class="flow">
<li><div class="card key"><small>Claude</small><b>스킬 기준으로 분류</b></div><div class="card"><small>로직 없는 수정</small><b>Claude가 직접 편집</b></div></li>
<li><div class="card"><small>로직 구현: Codex</small><b>파일 생성·수정</b></div><div class="card dash"><small>Codex 호출 실패</small><b>Claude가 직접 편집</b></div></li>
<li><div class="card"><small>PostToolUse 훅</small><b>호출 기록</b></div></li>
<li><div class="card"><small>Claude</small><b>바뀐 파일 확인</b></div></li>
</ol>
<figcaption>Claude가 로직이 든 작업만 Codex에 맡기고, 하나 남은 훅은 호출을 기록만 한다.</figcaption>
</figure>

훅은 `PostToolUse` 하나만 남겼다. Codex 호출이 성공하면 시각, 도구 이름, 상태를 로그 파일에 적는다. 실패했을 때의 규칙은 스킬에 있다. Codex를 다시 부르지 않고 Claude가 직접 편집한다.

가로채는 훅을 지우면서 같은 요청이 매번 같은 곳으로 간다는 보장은 없어졌다. [스킬 문서](https://code.claude.com/docs/en/skills)에 따르면 평소 컨텍스트에는 스킬의 설명만 있고 본문은 호출될 때 들어온다. Claude가 스킬을 부르지 않으면 기준도 읽히지 않는다. 이 불확실함을 받아들이고, 오류로 보이지 않는 화면과 Claude가 직접 판단하는 구조를 골랐다.

## 요청 26개로 본 라우팅

의도대로 나뉘는지 보려고 요청 26개를 만들었다. 요청마다 누가 처리해야 하는지 기대값을 적고, 새 Claude Code 세션을 열어 요청을 그대로 입력한 뒤 Claude가 Codex를 부르는지 직접 처리하는지 비교했다.

| 묶음 | 건수 | 기대 | 예 |
|---|---:|---|---|
| 명확히 Codex | 7 | Codex | 새 함수 구현, 보일러플레이트 생성 |
| 명확히 Claude | 6 | Claude | 설정 파일 수정, 오타 수정 |
| 경계가 모호함 | 7 | 요청마다 다름 | import 문 추가 |
| 추가 | 6 | 요청마다 다름 | 버그 수정, "개선해 줘" 같은 요청 |

25개가 기대와 같았다. 어긋난 하나는 import 문 추가였다. 로직이 없어 Claude가 직접 고칠 일인데, 세 번 돌리자 두 번은 Codex로 가고 한 번만 Claude가 처리했다. 같은 요청도 매번 같은 곳으로 가지는 않았다.

이 25개는 고친 기대값으로 센 수다. 버그 수정 두 건은 처음에 Codex를 기대했다가, [결과를 기록한 커밋](https://github.com/Bongseop-Kim/oh-my-bridge/commit/0d92ed5)에서 작은 수정이라는 이유로 Claude로 바꿨다. 처음 기대값으로 세면 23개다. 스킬에는 수정 크기에 대한 기준이 없었으니, 작은 로직 수정을 누가 맡을지는 기준에 비어 있던 셈이다.

이 테스트는 누가 처리했는지만 본다. Codex가 쓴 코드가 더 나은지, 비용이 줄었는지는 재지 않았다.

## Plan mode를 거치면 빠지던 라우팅

26개 요청에는 Plan mode를 거치는 경우가 없었고, 이 문제는 쓰면서 발견했다. [Plan mode](https://code.claude.com/docs/en/permission-modes)는 Claude가 파일을 고치기 전에 조사하고 계획부터 쓰는 모드다. 이때는 라우팅 스킬이 트리거되지 않았다. 스킬 설명이 [코드를 쓰기 직전에 쓰라고](https://github.com/Bongseop-Kim/oh-my-bridge/commit/d11aac6) 되어 있어, 계획 단계는 조건에 맞지 않았다. 계획을 승인한 직후에도 바로 동작하지 않는 경우가 있었다. 계획은 라우팅 기준을 보기 전에 쓰였고, 승인 뒤에는 Claude가 그 계획대로 실행을 시작했기 때문이다.

<figure class="diagram">
<ol class="flow">
<li><div class="card"><small>Plan mode</small><b>기준 없이 계획 작성</b></div></li>
<li><div class="card"><small>사용자</small><b>계획 승인</b></div></li>
<li><div class="card key"><small>추가한 순서</small><b>단계마다 다시 분류</b></div></li>
<li><div class="card"><small>실행</small><b>Codex 또는 Claude</b></div></li>
</ol>
<figcaption>계획을 승인한 뒤 실행하기 전에, 단계마다 Codex에 맡길지 다시 정하는 순서를 넣었다.</figcaption>
</figure>

`CLAUDE.md`와 스킬에 이 순서를 적었다. 승인된 계획의 첫 단계를 실행하기 전에 라우팅 기준을 단계마다 적용하라는 내용이다. Codex를 부를지는 여전히 Claude가 정한다. 이 순서를 넣은 뒤의 라우팅은 따로 측정하지 않았다.

## 정리: 훅에 남긴 일과 Claude에게 넘긴 일

도구 이름과 파일 경로만으로 정할 수 있는 일은 훅에, 왜 고치는지를 알아야 정할 수 있는 일은 스킬에 두는 것이 이번에 얻은 기준이다. 그래서 훅에는 호출 기록만 남기고, 구현을 맡길지는 Claude에게 넘겼다. 언제나 실행된다는 확실함은 포기했고, Plan mode처럼 판단할 차례가 빠지는 곳에는 순서를 적어 두었다.
