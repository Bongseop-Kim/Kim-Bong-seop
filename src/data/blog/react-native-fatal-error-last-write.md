---
author: Kim Bongsub
pubDatetime: 2026-10-01T07:01:00Z
modDatetime: 2026-12-28T00:00:00Z
title: "React Native 앱이 죽기 직전 기록 남기기 — 이전 처리기를 부르기 전에 동기로 쓰기"
slug: react-native-fatal-error-last-write
featured: false
draft: false
tags:
  - react-native
  - expo
  - logging
ogImage: ../../assets/images/blog/react-native-fatal-error-last-write/cover.png
description: 치명적 JS 오류가 나면 종료 처리가 네이티브로 넘어가고, 그 뒤의 파일 쓰기는 끝난다는 보장이 없다. 이전 처리기를 부르기 전에 동기로 써서 마지막 기록을 남겼다.
---

![JS 치명 오류가 나면 처리기가 실행되고, 동기로 파일에 쓴 다음 앱 종료로 넘기는 순서를 그린 표지 이미지](../../assets/images/blog/react-native-fatal-error-last-write/cover.png)

업무용 SaaS 모바일 앱에 화면 이동, API 호출, 오류를 폰 안의 파일에 쌓는 [사용 기록](/posts/mobile-user-trail-share)을 넣었다. 기록이 가장 필요한 순간은 치명적 JS 오류로 앱이 내려가기 직전인데, 그때 파일 쓰기가 끝난다는 보장이 있는지가 가장 큰 기술 위험이었다.

React Native 소스를 따라가 보니 이전 처리기를 불러 기본 처리기까지 이어진 뒤에는 보장이 없었다. 그래서 **처리기 안에서 동기로 파일을 쓰고, 그다음에 이전 처리기를 불렀다.**

<figure class="diagram">
<div class="cols">
<section><strong>비동기로 쓰면</strong>
<ol>
<li><div class="card"><small>오류 처리기</small><b>쓰기를 요청만 함</b></div></li>
<li><div class="card"><small>이전 처리기를 부르면</small><b>네이티브가 종료 처리 시작</b></div></li>
<li><div class="card"><small>파일 쓰기</small><b>끝난다는 보장 없음</b></div></li>
</ol>
</section>
<section><strong>동기로 쓰면</strong>
<ol>
<li><div class="card key"><small>오류 처리기</small><b>파일 쓰기를 끝냄</b></div></li>
<li><div class="card"><small>이전 처리기를 부르면</small><b>네이티브가 종료 처리 시작</b></div></li>
<li><div class="card"><small>앱이 내려간 뒤에도</small><b>마지막 기록이 파일에 남음</b></div></li>
</ol>
</section>
</div>
<figcaption>이전 처리기를 부르면 네이티브가 다른 스레드에서 종료를 시작하므로, 그 전에 끝난 쓰기만 믿을 수 있다.</figcaption>
</figure>

기준 환경은 Expo SDK 57, React Native 0.86, Hermes다. 버전에 따라 달라지는 동작은 따로 적었다.

## 이전 처리기를 부르면 종료는 네이티브로 넘어간다

`ErrorUtils.setGlobalHandler`로 등록한 처리기는 `(error, isFatal)`을 받는다. React Native의 기본 처리기는 [`ExceptionsManager.handleException`](https://github.com/react/react-native/blob/0.86-stable/packages/react-native/Libraries/Core/ExceptionsManager.js)이고, release 빌드에서 치명적 오류이면 네이티브 모듈의 `reportException`을 부른다. 반환값이 없는 이 호출은 [Android](https://github.com/react/react-native/blob/0.86-stable/packages/react-native/ReactCommon/react/nativemodule/core/platform/android/ReactCommon/JavaTurboModule.cpp)와 [iOS](https://github.com/react/react-native/blob/0.86-stable/packages/react-native/ReactCommon/react/nativemodule/core/platform/ios/ReactCommon/RCTTurboModule.mm) 모두 비동기로 다른 스레드에 넘어간다. 그 뒤 Android의 `ExceptionsManagerModule`은 `JavascriptException`을 던지고, iOS의 `RCTExceptionsManager`는 `RCTFatal`을 거쳐 `NSException`을 던진다.

이전 처리기를 부른 뒤 네이티브가 예외를 던지기까지 JS 이벤트 루프가 몇 밀리초 더 도는지는 어디에도 정해져 있지 않다. 처리기 안에서 `await`나 `setTimeout` 뒤로 미룬 쓰기는 실행될 수도 있고 안 될 수도 있어서 쓰지 않았다. 앱의 다른 코드가 쓰던 `expo-file-system/legacy`의 `writeAsStringAsync`도 비동기라서 제외했다.

예외가 난 뒤 앱이 실제로 종료되는지는 구성에 따라 다르다. SDK 57에서 `expo-updates`를 쓰는 Android release 빌드는 첫 화면이 뜨고 10초가 지나면 이 예외를 다시 던지는 곳이 없다. 앱이 죽지 않고 React만 내려가 빈 화면이 남는다. [expo/expo 이슈 #41543](https://github.com/expo/expo/issues/41543)에 보고됐고 [SDK 59](https://github.com/expo/expo/pull/53500)에서 고쳐졌다. 빈 화면이 남을 때도 JS는 함께 내려가므로, 처리기 안에서 쓰기를 끝내야 하는 것은 같다.

## 리턴하면 끝나 있는 쓰기: SDK 57의 `File.write`

SDK 57의 `expo-file-system`에서 [`File.write`](https://docs.expo.dev/versions/v57.0.0/sdk/filesystem/)는 `void`를 돌려주는 동기 함수다. 정말 동기인지는 네이티브 소스로 확인했다. [Android](https://github.com/expo/expo/blob/sdk-57/packages/expo-file-system/android/src/main/java/expo/modules/filesystem/FileSystemModule.kt)와 [iOS](https://github.com/expo/expo/blob/sdk-57/packages/expo-file-system/ios/FileSystemModule.swift) 모두 `write`를 `AsyncFunction`이 아닌 `Function`으로 선언한다. JS 스레드는 네이티브 본체가 리턴할 때까지 멈춘다.

리턴한 시점에 데이터는 커널의 페이지 캐시에 있다. 프로세스가 SIGABRT로 죽어도 이 캐시는 지워지지 않는다. [`fsync`](https://man7.org/linux/man-pages/man2/fsync.2.html)가 필요한 상황은 전원 차단이나 시스템 중단이지 프로세스 종료가 아니다. 다만 두 플랫폼 모두 쓰기가 원자적이지 않다. Android는 파일을 비운 뒤 다시 쓰고 iOS는 `atomically: false`로 써서, 쓰는 도중 종료되면 반쪽 파일이 남을 수 있다. 시작할 때 파일이 깨져 있으면 버리고 빈 버퍼로 시작하게 했다.

`write()`가 동기인 것은 SDK 57까지다. [SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/filesystem/)에서 `write()`는 Promise를 돌려주는 비동기 함수가 됐고, 동기 함수는 `writeSync()`다.

<figure class="diagram">
<ul class="pairs">
<li class="head"><span>SDK 57</span><span>SDK 58부터</span></li>
<li><div class="card"><small>write()</small><b>동기, 리턴하면 끝</b></div><div class="card"><b>비동기, Promise 반환</b></div></li>
<li><div class="card"><small>동기로 쓰려면</small><b>write()</b></div><div class="card key"><b>writeSync()</b></div></li>
</ul>
<figcaption>처리기 안의 write()를 그대로 두고 SDK 58로 올리면, 보장이 없는 비동기 쓰기로 바뀐다.</figcaption>
</figure>

로그 라이브러리는 새로 넣지 않았다. `react-native-logs`의 파일 저장은 치명적 오류 시점의 동기 쓰기를 지원하지 않았고, `react-native-file-logger`는 네이티브 모듈이라 이미 설치된 앱에 OTA로 넣을 수 없었다. 앱에 있던 `expo-file-system`만 쓰면 JS 변경으로 끝났다.

## 이전 처리기까지 이어지는 순서

처리기에서는 기록 줄을 붙이고 파일 전체를 덮어쓴 다음 이전 처리기를 불렀다. 흐름만 줄이면 다음과 같다.

```ts
const prev = ErrorUtils.getGlobalHandler();
ErrorUtils.setGlobalHandler((error, isFatal) => {
  // 기록 줄을 더하고 file.write()로 파일 전체를 덮어쓴다
  flush();
  prev(error, isFatal);
});
```

이전 처리기를 부를 의무는 API에 없다. 그러나 부르지 않으면 release에서 `reportException`이 호출되지 않아 앱이 죽지 않고 깨진 상태로 계속 돈다. 이 앱에서 오류를 모으던 `expo-observe`도 [같은 구조](https://github.com/expo/expo/blob/sdk-57/packages/expo-app-metrics/src/installErrorHandler.ts)다. 이전 처리기를 보관해 두었다가 `finally`에서 부른다. 오류를 기록하다가 예외가 나도 React Native의 기본 동작이 이어지게 하려는 것이다. 위 예시를 옮겨 쓴다면 `flush()`도 `try`와 `finally`로 감싸야 같은 효과가 난다.

처리기는 나중에 설치한 쪽이 먼저 실행된다. `expo-observe`의 처리기는 모듈을 import하는 시점에 설치된다. 그래서 사용 기록의 처리기는 `expo-observe` import 뒤, `_layout.tsx` 모듈 최상위에서 설치했다.

<figure class="diagram">
<ol class="flow">
<li><div class="card key"><small>사용 기록 처리기</small><b>파일에 동기로 쓰기</b></div></li>
<li><div class="card"><small>Observe 처리기</small><b>오류 보고</b></div></li>
<li><div class="card"><small>기본 처리기</small><b>네이티브에 종료 넘기기</b></div></li>
</ol>
<figcaption>가장 나중에 설치한 처리기가 먼저 실행되어, 기록이 보고와 종료보다 먼저 파일에 쓰인다.</figcaption>
</figure>

갤럭시 A34(Android 16)의 debug 빌드에서 이벤트 핸들러에 오류를 내 앱이 종료되게 한 뒤 파일을 열어 보니 `[치명]` 줄과 스택이 남아 있었다. 렌더 오류도 `[렌더]` 한 줄로 중복 없이 남았다. debug의 기본 처리기는 release와 달리 `reportException`까지 가지 않으므로, 이 시험이 보여 주는 것은 처리기 안의 쓰기가 남는다는 데까지다. release의 종료 경로와 iOS는 위에 링크한 소스를 근거로 했다.

## release에서 꺼져 있는 promise rejection 추적

처리기를 이어도 잡히지 않는 오류가 있었다. 관측 도구를 시험할 때 unhandled promise rejection은 어디에도 남지 않았다. 이유는 React Native의 [`polyfillPromise.js`](https://github.com/react/react-native/blob/0.86-stable/packages/react-native/Libraries/Core/polyfillPromise.js)에 있었다. Hermes의 `enablePromiseRejectionTracker`를 `__DEV__` 블록 안에서만 부르므로 release에서는 추적기가 켜지지 않는다.

그래서 release일 때만 앱이 직접 켰다.

```ts
// 단순화한 예
if (!__DEV__) {
  HermesInternal.enablePromiseRejectionTracker({
    allRejections: true,
    onUnhandled,
    onHandled,
  });
}
```

추적기는 하나만 활성화되므로 dev에서 덮어쓰면 LogBox의 경고가 사라진다. 앱에는 Sentry 같은 다른 추적기가 없어 충돌할 상대도 없었다.

## 평소에는 1초마다, 백그라운드로 갈 때는 즉시

모든 기록을 즉시 쓰면 API 호출 하나마다 디스크 쓰기가 생긴다. 그래서 평소에는 1초 throttle로 묶어서 썼다. debounce는 API가 연속으로 오면 쓰기를 끝없이 미루므로 쓰지 않았다. 파일이 50KB 안팎이라 덧붙이지 않고 전체를 덮어썼다. 보관 상한을 넘겨 버퍼에서 밀려난 줄이 파일에 남는 일이 없다. 앱이 시작하면 `File.textSync()`로 읽어 버퍼를 복원했다.

묶어 쓰기를 기다릴 수 없는 순간은 치명적 오류 말고 하나 더 있었다. iOS는 앱이 백그라운드로 들어갈 때 [약 5초](https://developer.apple.com/documentation/uikit/uiapplicationdelegate/applicationdidenterbackground%28_:%29)를 주고, React Native는 시간을 더 달라는 `beginBackgroundTask`를 기본으로 부르지 않는다. React Native 0.59.2의 [이슈 #25083](https://github.com/react/react-native/issues/25083)은 TestFlight 빌드에서 네이티브로 4.7초짜리 백그라운드 태스크를 열어도 `setTimeout` 2초 뒤의 fetch가 실행되지 않았다고 보고한다. 그래서 AppState가 `background`로 바뀌는 콜백에서도 타이머에 미루지 않고 그 자리에서 `File.write`를 불렀다. 같은 기기에서 백그라운드로 보낸 직후 강제 종료해도 "백그라운드" 줄이 남았다.

## 정리: 이전 처리기를 부르기 전에 끝나는 쓰기

앱이 내려가는 순간에 실행할 코드는 이전 처리기를 부르기 전에 끝나는지로 골랐다. 파일 쓰기가 동기인지는 네이티브 선언까지 내려가 확인했고, 이전 처리기를 끝까지 이어 React Native의 기본 처리로 넘겼다.
