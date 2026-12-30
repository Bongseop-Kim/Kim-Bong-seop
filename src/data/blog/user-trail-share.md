---
author: Kim Bongsub
pubDatetime: 2026-10-01T07:00:00Z
title: "앱이 죽지 않는 오류를 고객이 보낸 사용 기록으로 추적하기 — 남길 것, 남기지 않을 것, 500건·3일 상한"
slug: mobile-user-trail-share
featured: false
draft: false
tags:
  - react-native
  - expo
  - architecture
  - logging
ogImage: ../../assets/images/blog/mobile-user-trail-share/cover.png
description: 앱이 죽지 않는 기능 오류를 추적하려고 화면 이동·API·오류를 폰 안에 500건 또는 3일치만 쌓고, 고객이 .txt 파일로 받아 직접 보내게 했다.
---

![고객의 폰에 쌓인 사용 기록을 TXT 파일로 받아 앱 오류를 추적하는 표지 이미지](../../assets/images/blog/mobile-user-trail-share/cover.png)

업무용 SaaS 모바일 앱의 장애 문의는 대부분 "저장이 안 돼요", "결재 버튼이 안 눌려요" 같은 기능 오류였다. 앱이 죽지 않았으니 크래시 수집기에는 아무것도 남지 않았고, 개발자가 재현하지 못하면 거기서 끝났다.

그래서 앱이 기록을 폰 안에 쌓고 고객이 파일로 보내게 했다. 받는 서버는 두지 않았다.

<figure class="diagram">
<ol class="flow">
<li><div class="card"><small>앱이 기록하는 것</small><b>화면 이동 · API 호출 · 오류</b></div><div class="card dash"><small>요청 본문 · 헤더 · 쿼리</small><b>기록하지 않음</b></div></li>
<li><div class="card key"><small>폰 안의 파일</small><b>최근 500건 또는 3일치만</b></div></li>
<li><div class="card"><small>사용 기록 받기</small><b>고객이 눌러 .txt로 받기</b></div></li>
<li><div class="card"><small>카카오톡 · 메일</small><b>고객이 직접 보내기</b></div></li>
</ol>
<figcaption>기록은 폰 안에만 쌓이고, 고객이 파일을 받아 직접 보낼 때만 밖으로 나간다.</figcaption>
</figure>

이 글은 무엇을 남기고 무엇을 남기지 않았는지, 얼마나 보관하고 어떻게 내보냈는지를 다룬다. 기준 환경은 Expo SDK 57, React Native 0.86이다.

## 크래시 수집기에 남지 않는 기능 오류

앱에는 이미 Play Console 지표, App Store Connect 지표, EAS Observe 오류 수집이 붙어 있었다. 세 가지가 보는 것은 크래시, ANR(Application Not Responding), 시작 시간, JS 오류다.

업무 앱의 장애는 모양이 달랐다. 문서 등록 화면에서 저장을 눌렀는데 서버가 업무 오류를 돌려주고, 앱은 그 오류를 보여 주지 못한 채 버튼만 다시 활성화하는 경우가 있었다. 이 사건은 HTTP 200으로 끝나고 JS 예외도 없다. iOS는 사정이 더 나빴다. App Store Connect API는 크래시 건수만 주고 스택은 Xcode에서만 볼 수 있었다. EAS Observe가 모은 오류도 우리 계정에서는 조회할 수 없어서, "뭔가 안 돼요"라는 문의가 들어와도 볼 수 있는 기록이 하나도 없었다.

문의 한 건에 다음 세 가지가 붙으면 대부분의 원인은 재현 없이 좁혀진다고 봤다.

- 문의 직전 몇 분 동안 어떤 화면을 거쳤나
- 어떤 API가 어떤 상태로 끝났고 얼마나 걸렸나
- JS 오류가 있었다면 메시지와 스택 앞부분

OS에도 로그는 있지만 고객에게서 받을 수 없었다. Android의 버그 신고는 [개발자 옵션을 켜야](https://developer.android.com/studio/debug/bug-report) 쓸 수 있고, iOS의 sysdiagnose는 버튼 조합으로 수집을 시작한 뒤 설정의 분석 데이터에서 파일을 찾아야 한다. 고객이 보낼 파일은 앱이 직접 만들어야 했다.

## 기록 한 줄에 사건 하나

기록 단위는 Sentry의 breadcrumb을 참고했다. 화면 이동이나 HTTP 호출 같은 작은 사건을 쌓아 두었다가 오류가 나면 함께 보내는 기능이다. HTTP breadcrumb에는 [URL, 메서드, 상태 코드](https://develop.sentry.dev/sdk/data-model/event-payloads/breadcrumbs/) 같은 값이 들어간다. 우리는 여기에 업무 오류 코드와 걸린 시간을 더했다.

아래는 기록하는 항목을 보여 주려고 이 글에서 만든 예시다. 실제 파일이 아니며 값은 지어냈다. `< >`는 값이 들어가는 자리다.

```text
10-01 14:02:11 [화면] /document/123
10-01 14:02:12 [API ] GET /document/123 200 184ms
10-01 14:02:40 [API ] POST /document 200 <업무 오류 코드> 312ms <서버 오류 문구>
10-01 14:05:03 [치명] <오류 메시지>
    index.android.bundle:1:2210345
```

첫 줄은 거쳐 온 화면, 둘째와 셋째 줄은 API의 결과와 걸린 시간, 마지막 두 줄은 JS 오류를 알려 준다. 앞에서 말한 저장 실패라면 셋째 줄처럼 남는다. HTTP 상태는 200이어도 업무 오류 코드가 옆에 있다. 3일치를 담으므로 시각에는 날짜를 넣었다.

파일 머리말에는 앱 버전, runtimeVersion, OTA 업데이트 ID를 넣었다. release 빌드의 스택은 마지막 줄처럼 압축된 번들 위치로 남는다. 이 세 값이 있어야 보관한 소스맵 중 맞는 것을 골라 원본 줄로 풀 수 있다.

## 무엇을 남기고 무엇을 남기지 않았나

종류마다 남길 것과 남기지 않을 것을 먼저 정했다.

| 종류 | 남기는 것 | 남기지 않는 것 |
|---|---|---|
| 화면 이동 | 경로, 경로 안의 문서 번호 | 쿼리 |
| API | 메서드, 경로, HTTP 상태, 업무 오류 코드, 걸린 시간 | 요청·응답 본문, 헤더, 토큰, 쿼리 |
| API 실패 | 위 항목과 서버 오류 문구 앞 100자 | 본문 나머지 |
| 앱 오류 | 메시지 첫 줄 200자와 스택 앞 20줄 | 나머지 |
| 앱 상태 | 포그라운드·백그라운드, 네트워크 연결·끊김 | 없음 |
| 진입 | 딥링크·푸시·QR로 들어온 경로 | 링크의 쿼리 |
| 머리말 | 앱·기기 정보, 사업장 번호, 사용자 번호 | 이름, 연락처, 문서 내용 |

Sentry와 갈린 지점은 쿼리였다. [Sentry React Native 문서](https://docs.sentry.io/platforms/react-native/data-management/data-collected/)는 "The full request query string of outgoing HTTP requests is always sent to Sentry"라고 적는다. 이 앱의 쿼리에는 초대 코드와 돌아갈 경로가 들어간다. 그래서 `?` 뒤를 통째로 잘랐다. 값을 뺀 키 이름은 화면 종류를 말해 주지 않아서 키 이름도 남기지 않았다.

쿼리만 자르면 끝나지 않았다. 초대 코드가 경로 안에 들어가는 링크도 있어서, 경로를 정리하는 함수가 그 자리를 `***`로 바꾸게 했다.

<figure class="diagram">
<ul class="pairs">
<li class="head"><span>앱이 다룬 값</span><span>기록에 남는 값</span></li>
<li><div class="card"><small>쿼리가 붙은 경로</small><b>/경로?키=값</b></div><div class="card"><b>/경로</b></div></li>
<li><div class="card"><small>초대 링크 경로</small><b>/초대/코드</b></div><div class="card"><b>/초대/***</b></div></li>
<li><div class="card"><small>문서 경로</small><b>/문서/123</b></div><div class="card"><b>/문서/123</b></div></li>
</ul>
<figcaption>쿼리와 초대 코드는 지우고 문서 번호는 남겼다.</figcaption>
</figure>

문서 번호는 그 자체로 개인정보가 아니고, 서버 로그와 맞춰 볼 때 필요했다. 사용자 번호는 개인정보지만 넣었다. 서버 로그에서 같은 시각의 요청을 찾을 때 유일한 열쇠였기 때문이다. 오류 문구를 100자에서 자른 것은 한 줄에 사건 하나를 유지하기 위해서였다. 이 서버의 업무 오류 문구는 대부분 한 문장이라 100자를 넘지 않았다.

본문과 헤더를 기록하지 않으므로, [Signal의 Scrubber](https://github.com/signalapp/Signal-Android/blob/main/core/util-jvm/src/main/java/org/signal/core/util/logging/Scrubber.kt)처럼 전화번호나 이메일을 정규식으로 찾아 가리는 마스킹기는 만들지 않았다.

[Home Assistant 앱](https://companion.home-assistant.io/docs/troubleshooting/faqs/)은 로그를 공유하기 전에 민감 정보를 직접 지우라고 안내한다. 우리 고객에게는 맞지 않는 방식이었다. 텍스트 파일을 열어 토큰을 찾아 지우는 일을 고객에게 맡길 수는 없었다. 갤럭시 A34(Android 16)의 debug 빌드에서 받은 파일을 `grep`했을 때 bearer, JWT, `token=`, `?키=`, 계정 ID, 이름은 0건이었다.

## 서버 없이 고객이 직접 보내는 방식

같은 문제를 푼 앱들을 먼저 살펴봤다. Signal은 업로드 서버에 로그를 올리고, 사용자가 그 URL을 복사해 전달한다. [Bitwarden Flight Recorder](https://bitwarden.com/help/flight-recorder/)는 기기에만 저장하고 시작·중지·공유를 전부 사용자가 한다.

우리는 Bitwarden 방식을 따랐다. 서버가 필요 없고, 데이터가 나가는 순간이 사용자 행동 하나로 정해지기 때문이었다. 한 가지는 다르게 했다. Bitwarden의 기록은 기본으로 꺼져 있지만 우리는 켜 두었다. 문의가 온 뒤에 켜면 고객에게 재현을 다시 시켜야 한다.

## 500건 또는 3일: 상한을 정한 근거

500건과 3일 중 먼저 닿는 쪽을 상한으로 삼았다.

건수는 Sentry breadcrumb의 [기본값 100개](https://docs.sentry.io/platforms/react-native/configuration/options/)로 부족했다. Sentry는 오류가 났을 때 그 직전 맥락만 보면 되지만, 우리는 오류 없이 "안 돼요"만 있는 문의도 다뤄야 했다. 문서 목록을 열고 상세로 들어가 등록 화면에서 저장을 누르는 한 흐름이 화면 이동 4건에 API 6건 안팎이다. 500건이면 그런 흐름 수십 개가 들어간다.

3일은 문의가 들어오는 시차다. 월요일에 생긴 문제를 수요일에 문의하는 경우까지 덮는다. 더 길게 두면 고객이 보내는 데이터 범위도 넓어진다.

한 줄 100자 안팎에 500건이면 파일은 약 50KB다. [Crashlytics](https://firebase.google.com/docs/crashlytics/android/customize-crash-reports)가 앱이 느려지지 않도록 로그에 둔 64KB 상한과 같은 급이다. 상한이 없으면 어디까지 가는지는 Element가 보여 준다. 신고 하나에 붙은 로그가 압축 전 550MB, 857만 줄이었다는 [이슈](https://github.com/element-hq/element-android/issues/9096)가 있다.

## Android는 다운로드 폴더, iOS는 공유 시트

파일을 받는 기본 동작이 플랫폼마다 달라서, 앱의 첨부 다운로드와 같은 경로를 따랐다.

<figure class="diagram">
<div class="cols">
<section><strong>Android</strong>
<ol>
<li><div class="card"><small>앱 캐시</small><b>.txt 파일 만들기</b></div></li>
<li><div class="card"><small>공용 다운로드 폴더</small><b>복사하고 토스트로 알림</b></div></li>
<li><div class="card"><small>고객</small><b>메신저나 메일에서 파일 첨부</b></div></li>
</ol>
</section>
<section><strong>iOS</strong>
<ol>
<li><div class="card"><small>앱 캐시</small><b>.txt 파일 만들기</b></div></li>
<li><div class="card"><small>공유 시트</small><b>파일에 저장 · 메일 · 카카오톡</b></div></li>
<li><div class="card"><small>고객</small><b>시트에서 보낼 곳 선택</b></div></li>
</ol>
</section>
</div>
<figcaption>Android 고객은 다운로드 폴더에 저장된 파일을 첨부하고, iOS 고객은 공유 시트에서 보낼 곳을 고른다.</figcaption>
</figure>

Android에서는 `react-native-blob-util`의 `MediaCollection.copyToMediaStore`로 저장했다. 공유 인텐트를 쓰면 카카오톡이 `text/plain`을 파일이 아니라 텍스트로 해석할 수 있다는 우려가 있었는데, 고객이 첨부 버튼으로 파일을 고르면 그 문제가 생기지 않는다. iOS에는 공용 다운로드 폴더가 없어서 [`expo-sharing`](https://docs.expo.dev/versions/v57.0.0/sdk/sharing/)의 `shareAsync`로 공유 시트를 띄웠다.

내보낼 `.txt`는 시스템이 지워도 되는 `Paths.cache`에 만들고, 계속 쌓이는 기록 파일은 시스템이 지우지 않는 `Paths.document`에 뒀다. 새 의존성 없이 JS만 바꿨기 때문에 이미 설치된 앱에 OTA로 내보낼 수 있었다.

받을 창구도 앱에서 정하지 않았다. 문의가 들어오는 경로가 고객사마다 다르고, 안내 문구에 창구 이름을 박으면 창구가 바뀔 때마다 배포해야 한다. 앱은 파일만 만들고 "메일이나 카카오톡으로 보내 주세요"라고 안내했다. 메뉴 이름도 "문제 보내기"가 아니라 "사용 기록 받기"로 했다.

## 앱이 죽는 순간의 기록

기능 오류를 보려고 만든 기록이지만, 치명적 JS 오류가 나면 앱이 내려가기 전에 마지막 줄을 파일에 써야 했다. 그 순간에는 비동기 쓰기가 끝난다는 보장이 없어서 동기로 썼다. 보장이 없는 이유와 오류 처리기를 잇는 순서는 [React Native 앱이 죽기 직전 기록 남기기](/posts/react-native-fatal-error-last-write)에 따로 정리했다.

## 정리: 남기지 않기로 해서 만들지 않은 것

기록을 남기는 코드보다 남기지 않는 결정이 이 작업의 대부분이었다. 본문과 헤더를 남기지 않으니 마스킹기를 만들지 않았고, 받는 서버를 두지 않으니 이 기록은 고객이 보내기 전에는 폰 밖으로 나가지 않았다. 상한은 한 흐름에 쌓이는 기록 수(약 10건)와 문의가 들어오는 시차로 정했고, 파일은 메신저로 보낼 수 있는 크기에 머물렀다.
