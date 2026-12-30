---
author: Kim Bongsub
pubDatetime: 2026-10-01T03:00:00Z
title: "28분 걸리던 EAS Android 빌드 — 캐시로 13분, 캐시 없이 C++ 컴파일을 줄여 18분"
slug: eas-android-build-time
featured: true
draft: false
tags:
  - react-native
  - expo
  - android
  - build
description: EAS Android 빌드의 Gradle 단계 28분 20초를 두 방법으로 줄였다. 캐시가 맞은 dev 빌드는 13분, 캐시 없이 ABI 2종과 precompiled headers를 적용한 빌드는 18분이다.
ogImage: ../../assets/images/blog/eas-android-build-time/cover.png
---

![Android 빌드 시간이 28분에서 13분으로 줄어든 결과를 보여 주는 표지 이미지](../../assets/images/blog/eas-android-build-time/cover.png)

업무용 SaaS 모바일 앱은 EAS(Expo Application Services) 빌드 서버에서 스토어용 바이너리를 만든다. iOS 빌드는 7분대에 끝났지만 Android 빌드는 중앙값 28분 55초가 걸렸고, 대부분이 Gradle 단계였다. 빌드마다 1,192개 태스크를 캐시 없이 처음부터 실행했고, C++ 코드는 ABI(Application Binary Interface) 4종마다 다시 컴파일했다.

두 원인을 따로 줄이고 따로 쟀다. 하나는 캐시를 켜는 것, 다른 하나는 캐시가 없어도 드는 C++ 컴파일을 줄이는 것이다.

<figure class="diagram">
<ul class="stats">
<li class="bad"><b>28분 20초</b><small>기준 빌드. 캐시 없음, ABI 4종</small></li>
<li><b>13분 0초</b><small>캐시만 켜고, 캐시가 맞은 dev 빌드</small></li>
<li><b>18분 1초</b><small>캐시 없이 ABI 2종과 precompiled headers를 적용한 dev 빌드</small></li>
</ul>
<figcaption>모두 EAS의 Gradle 단계 시간이고, 두 개선은 따로 쟀다.</figcaption>
</figure>

변경은 전부 `eas.json`의 환경 변수였고, 앱 코드와 네이티브 코드는 한 줄도 바꾸지 않았다. 캐시는 dev 프로필에만 켰으므로 13분은 production 프로필의 시간이 아니다.

## 빌드마다 처음부터 실행한 태스크 1,192개

EAS 빌드 서버는 빌드마다 빈 가상 머신을 할당하고, 빌드가 끝나면 폐기한다. 캐시는 따로 켜야 하는데 우리는 켜지 않았고, 로그에 `FROM-CACHE`가 찍힌 태스크는 0개였다.

서버는 기본 사양인 medium(4 vCPU / 16GB)이었다. large(8 vCPU / 32GB)는 빌드마다 비용이 늘고, 얼마나 빨라지는지 보여 주는 공개 실측이 없어 쓰지 않았다. Gradle 데몬의 힙도 늘릴 필요가 없었다. [EAS가 넣는 `-Xmx4g`가 프로젝트 설정보다 우선해](https://docs.expo.dev/build-reference/infrastructure/#gradle-jvm-args) 이미 4GB로 돌고 있었다.

EAS 화면은 상위 144개 태스크만 보여 준다. 전체 분포는 지난 빌드의 로그에서 뽑았다. `eas build:list --json`이 돌려주는 `logFiles`가 brotli로 압축한 JSONL이라, 추가 빌드 없이 4건을 내려받아 태스크별 시간을 계산할 수 있었다. 변경 전후 비교는 비용이 들지 않는 로컬(Apple Silicon, 10코어)에서 같은 명령을 2회씩 돌려 쟀고, EAS 빌드는 확인용으로 dev 프로필에서 3회만 썼다.

## 캐시는 Gradle 빌드 캐시와 ccache를 함께

[Gradle 빌드 캐시](https://expo.dev/changelog/gradle-cache)는 태스크 결과를 입력 해시로 보관해 두었다가 입력이 같으면 다시 실행하지 않고 꺼내 쓴다. EAS에는 2026년 4월에 들어왔다. 하지만 이것만으로는 부족했다. [Bitrise의 React Native 빌드 캐시 설명](https://bitrise.io/blog/post/how-build-cache-for-react-native-works-caching-the-cpp-your-ci-keeps-recompiling)에 따르면 React Native Gradle 플러그인의 C++(CMake) 태스크는 이 캐시에 들어가지 않는다. 그래서 컴파일러 호출 단위로 결과를 보관하는 [ccache](https://docs.expo.dev/build-reference/caching/)를 같이 켰다.

<figure class="diagram">
<ul class="pairs">
<li class="head"><span>실행하는 일</span><span>결과를 보관하는 곳</span></li>
<li><div class="card"><small>입력이 같으면 생략</small><b>캐시할 수 있는 Gradle 태스크</b></div><div class="card"><small>태스크 단위로 보관</small><b>Gradle 빌드 캐시</b></div></li>
<li><div class="card"><small>Gradle 캐시에 안 들어감</small><b>C++(CMake) 컴파일</b></div><div class="card key"><small>컴파일러 호출 단위로 보관</small><b>ccache</b></div></li>
</ul>
<figcaption>Gradle 빌드 캐시가 다루지 못하는 C++ 컴파일을 ccache가 맡는다.</figcaption>
</figure>

```json
// eas.json, dev 프로필
"env": {
  "EAS_GRADLE_CACHE": "1",
  "EAS_USE_CACHE": "1"
}
```

공개된 사례도 같은 방향이었다. 두 캐시를 함께 쓴 [ava-labs의 core-mobile](https://github.com/ava-labs/core-mobile/pull/4060)은 캐시가 맞은 릴리즈 AAB 빌드가 20.7분에서 16.1분으로 줄었다. [reown의 React Native 예제](https://github.com/reown-com/react-native-examples/pull/630)에서는 `.cxx` 폴더를 통째로 캐시해도 CMake 시간이 약 1분 50초로 같았다.

production 프로필에는 캐시를 켜지 않았다. Expo 문서는 여러 사람이 함께 쓰는 계정으로 production 빌드를 할 때 캐시를 복원하지 말고 저장만 하라고 권한다. 의도하지 않은 산출물이 섞일 수 있기 때문이다.

캐시 키는 lockfile의 해시다. 의존성을 바꾸면 키가 달라져서 꼭 맞는 캐시가 없다. 캐시가 맞은 빌드만 보면 착시가 생기므로 목표를 둘로 나눴다. 캐시가 맞으면 14분 이하, 맞는 캐시가 없으면 20분 이하다. 뒤의 목표는 캐시가 아니라 빌드 자체를 줄여야 닿는다.

## 캐시 없이 줄인 시간: ABI와 C++ 헤더

C++ 컴파일은 두 가지로 줄였다. 컴파일할 ABI를 줄이고, 같은 헤더를 다시 처리하지 않게 했다.

### ABI 4종 중 2종만

C++ 코드는 ABI마다 한 번씩 컴파일된다. 최근 Android 폰 거의 전부가 쓰는 arm64-v8a와, 저사양 기기에 필요한 32비트용 armeabi-v7a는 남겼다. 에뮬레이터와 일부 크롬북이 쓰는 x86_64와 x86은 뺐다. 빼면 그 기기에는 앱을 설치할 수 없으므로 Play Console의 기기 카탈로그 CSV를 먼저 확인했다. x86 계열 설치는 0건이었다.

### 같은 헤더를 한 번만 컴파일하는 precompiled headers

C++ 파일을 컴파일할 때마다 같은 codegen 헤더를 새로 처리한다. precompiled headers(PCH)는 이 헤더를 한 번만 컴파일해 재사용한다. [Expo SDK 56](https://expo.dev/changelog/sdk-56)에 `expo-build-properties` 플러그인의 실험 기능으로 들어왔고, Expo의 벤치마크에서는 debug 빌드의 CMake 태스크(`:app:buildCMakeDebug`)가 17분 10초에서 6분 6초로 줄었다. 빌드 전체의 시간은 아니다.

모든 네이티브 라이브러리에서 동작하지는 않을 수 있다는 단서가 붙어 있어 빌드 성공만으로 판단하지 않았다. 빌드된 AAB를 bundletool로 APK로 바꿔 실기기에 설치해 확인했다.

ABI와 PCH 설정은 dev와 production 프로필 모두에 넣었다.

```json
"env": {
  "ORG_GRADLE_PROJECT_reactNativeArchitectures": "armeabi-v7a,arm64-v8a",
  "EXPO_USE_ANDROID_PRECOMPILED_HEADERS": "1"
}
```

## 로컬에서 -7%였던 변경을 왜 EAS에서 확인했나

처음 계획에는 "로컬에서 10% 이상 줄어든 변경만 EAS에서 확인한다"는 규칙이 있었다. 로컬 전체 시간으로 재 보니 ABI 축소는 -7%, PCH는 -5%라 둘 다 기준에 못 미쳤다. 그런데 이 규칙은 로컬 비율이 EAS에서도 비슷하게 나온다는 전제 위에 있었고, 그 전제가 틀렸다.

<figure class="diagram">
<div class="cols">
<section><strong>로컬 10코어</strong>
<ol>
<li><div class="card"><small>ABI별 CMake 태스크 4개</small><b>병렬로 실행</b></div></li>
<li><div class="card"><small>전체 시간에서는</small><b>다른 태스크 뒤에 숨음</b></div></li>
</ol>
</section>
<section><strong>EAS 4 vCPU</strong>
<ol>
<li><div class="card"><small>ABI별 CMake 태스크 4개</small><b>직렬로 이어짐</b></div></li>
<li><div class="card key"><small>전체 시간에서는</small><b>빌드 끝을 약 10분 차지</b></div></li>
</ol>
</section>
</div>
<figcaption>같은 CMake 태스크가 10코어에서는 가려지고, 4 vCPU에서는 빌드 끝을 약 10분 붙잡았다.</figcaption>
</figure>

그래서 전체 시간의 비율 대신 두 숫자로 판단했다. 로컬에서는 앱 CMake의 ABI당 시간을 봤고, PCH를 켜자 54초에서 28초로 줄었다. EAS 로그에서는 태스크 사이의 공백으로 CMake가 빌드 끝을 붙잡고 있는 구간을 찾았다. 이 근거로 ABI 축소와 PCH를 묶어 EAS에서 1회 확인했다.

태스크 단위로 봐도 로컬과 EAS의 비율은 달랐다. PCH를 켠 앱 CMake는 EAS에서 ABI당 140초가 128초로 줄어, 로컬에서 54초가 28초가 된 것에는 못 미쳤다.

lint는 반대였다. 릴리즈 빌드에서 도는 lint(lintVital)를 끄면 로컬에서는 19%p가 줄었지만, EAS에서 lint는 빌드 끝에 거의 걸려 있지 않았다. 누락된 번역이나 잘못된 API 사용처럼 릴리즈를 망칠 실수를 잡는 검사라, 줄어드는 시간에 비해 대가가 커서 끄지 않았다.

## 결과: 캐시로 13분, ABI 2종과 PCH로 18분

막대 하나가 빌드 한 번이다. 기준은 R8(코드 축소)을 처음 켠 빌드다. 전체 30분으로 평소 범위였고, R8은 시간이 늘어난 원인이 아니었다. 나머지 셋은 dev 프로필에서 쟀다.

<figure class="diagram">
<ol class="bars">
<li class="bad" style="--w:100"><span>기준 빌드</span><b>28분 20초</b></li>
<li style="--w:94.6"><span>캐시 비어 있음</span><b>26분 48초</b></li>
<li style="--w:45.9"><span>캐시 맞음</span><b>13분 0초</b></li>
<li class="cut">아래는 캐시 대신 C++ 컴파일을 줄인 빌드</li>
<li style="--w:63.6"><span>ABI 2종과 PCH</span><b>18분 1초</b></li>
</ol>
<figcaption>캐시는 맞았을 때만 시간을 크게 줄였고, ABI 2종과 PCH는 캐시 없이도 18분 1초까지 줄였다.</figcaption>
</figure>

캐시가 맞으면 14분, 맞는 캐시가 없으면 20분이라는 두 목표를 모두 맞췄다. 캐시를 복원하고 저장하는 데는 합쳐 1분이 안 걸렸다. 비어 있는 캐시로 잰 빌드에도 약 150개 태스크에 `FROM-CACHE`가 찍혔는데, EAS 이미지에 미리 들어 있던 캐시에서 나온 것이고 전부 사소한 작업이었다.

dev 프로필에는 두 개선이 모두 들어 있다. 다만 함께 켠 빌드의 시간은 여기 없으므로, 13분에서 더 줄어든다고 말할 수는 없다.

ABI와 PCH를 적용한 뒤의 임계 경로는 R8(`minifyReleaseWithR8`, 507초)이었다. 이전에는 CMake 뒤에 겹쳐 있어서 보이지 않았다.

## 정리: 로컬 비율보다 EAS의 임계 경로

이번 작업에서 가장 크게 어긋난 것은 측정 방식이었다. 로컬 10코어에서 -7%, -5%로 보인 두 변경을 4 vCPU EAS에 묶어 적용하자, 캐시 없는 빌드가 기준보다 10분 넘게 짧아졌다. 코어 수가 다르면 병렬로 숨는 작업과 직렬로 드러나는 작업이 달라진다. 로컬 실험은 변경 하나가 태스크를 줄이는지 재는 데 쓰고, 로컬 전체 시간의 비율로 EAS 결과를 예측하지 않는 편이 맞았다.
