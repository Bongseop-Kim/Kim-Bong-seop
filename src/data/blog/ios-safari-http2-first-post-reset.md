---
author: Kim Bongsub
pubDatetime: 2026-11-16T04:00:00Z
title: "iPhone Safari에서 26KB 이상인 첫 POST만 끊길 때 — rvictl 패킷 캡처와 콘솔 재현"
slug: ios-safari-http2-first-post-reset
featured: true
draft: false
tags:
  - nextjs
  - http2
  - ios-safari
  - debugging
ogImage: ../../assets/images/blog/ios-safari-http2-first-post-reset/cover.png
description: iPhone Safari에서 큰 POST만 0.1초 만에 끊기는 문제를 패킷 캡처와 콘솔 재현으로 "새 HTTP/2 연결의 첫 요청, 본문 26KB 이상"까지 좁히고 우회했다.
---

![케이블로 연결한 아이폰 옆 터미널 창에 rvictl과 tcpdump 명령, 69,847 B, RST가 찍힌 iPhone Safari POST 연결 유실 디버깅 표지 이미지](../../assets/images/blog/ios-safari-http2-first-post-reset/cover.png)

Next.js로 만든 모바일 웹 화면에서 사진을 첨부해 보내는 POST가 iPhone Safari에서만 실패했다. 응답 없이 "네트워크 연결이 유실되었습니다"로 끝났다. 데스크톱 브라우저에서는 같은 기능이 문제없이 동작했다.

추적해 보니 카메라나 사진과는 무관했다. **새 HTTP/2 연결의 첫 요청이 큰 POST이면 끊겼다.**

<figure class="diagram">
<ul class="stats">
<li class="bad"><b>0.1초</b><small>요청이 끊기기까지 걸린 시간</small></li>
<li class="bad"><b>26,000 B</b><small>새 연결의 첫 POST가 실패하기 시작한 본문 크기</small></li>
<li><b>GET 하나</b><small>먼저 보내면 300,000 B도 도착</small></li>
</ul>
<figcaption>사진을 보내는 POST 직전에 GET을 하나 넣었고, 배포한 뒤 앱에서는 실패가 재현되지 않았다.</figcaption>
</figure>

대상은 고객사 인프라에 있는 개발 서버였고, 서버와 앞단 장비는 내가 설정을 보거나 고칠 수 없는 영역이었다. 이 글에서 "서버"는 아이폰과 HTTP/2 연결을 맺는 상대편을 가리킨다. 응답 헤더는 `server: Apache`였지만 그것이 Apache인지 그 앞의 장비인지는 바깥에서 구분할 수 없었다.

그래서 이 글은 클라이언트 쪽에서 실패 조건을 어디까지 좁혔는지와, 그 조건에 맞춘 우회를 다룬다. 그 조건에서 왜 끊기는지는 확정하지 못했다. 측정은 iPhone 한 대(iOS 26의 Safari)와 이 서버 하나에서 했고, 추적에는 Safari Web Inspector, `rvictl`, `tcpdump`, Claude Code를 썼다.

## 상태도 프로토콜도 없는 요청: Web Inspector에서 보인 것

iPhone을 Mac에 연결하고 Safari Web Inspector의 네트워크 탭에서 실패한 요청을 봤다. 성공한 POST는 h2로 7.87초가 걸렸는데, 실패한 POST는 프로토콜 칸이 빈 채 135ms 만에 끝났다. 서버가 거절했다면 4xx나 5xx 응답이 있어야 하고, 타임아웃이면 긴 대기가 있어야 한다. 둘 다 아니었다.

빈 프로토콜 칸은 단서가 되지 못했다. [WebKit 인스펙터 프로토콜 정의](https://raw.githubusercontent.com/WebKit/WebKit/main/Source/JavaScriptCore/inspector/protocol/Network.json)를 보면 프로토콜과 원격 주소는 `loadingFinished` 이벤트의 `metrics`로만 전달되고, `loadingFailed` 이벤트에서 실패에 관한 정보는 `errorText`와 `canceled`뿐이다. 응답 전에 끝난 요청은 어떤 이유로 끝났든 이렇게 보인다. 어느 쪽이 연결을 닫았는지는 Web Inspector로 알 수 없었다.

## 같은 조건이 아니었던 비교 두 개

처음 받은 증상 보고에는 "로컬에서는 촬영해도 정상", "사진첩에서 고르면 정상"이 있었다. 두 비교 모두 조건이 달랐다.

로컬 개발 서버는 http였고, 개발 서버는 https였다. 촬영 버튼은 보안 컨텍스트 여부로 다른 코드를 탔다.

```ts
export const canUseCamera = () =>
  typeof window !== 'undefined' &&
  window.isSecureContext &&
  !!navigator.mediaDevices?.getUserMedia;
```

로컬 http에서는 `<input capture>`로 iOS 기본 카메라 앱을 불렀고, 개발 서버에서는 `getUserMedia`로 앱 내 카메라를 띄웠다. 로컬에서는 실패하는 경로를 한 번도 타지 않은 것이다. 자체 서명 인증서로 로컬을 https로 띄워 조건을 맞추자, 앱 내 카메라로 찍어 바로 보내도 성공했다. 카메라 코드만으로는 실패하지 않았고, 개발 서버와 겹칠 때만 실패했다.

"사진첩은 정상"은 Chrome에서 본 결과였다. Safari에서는 사진 보관함, 사진 찍기, 파일 선택 모두 실패했다.

## 가설 여섯 개와 그것을 거른 실험

원인 후보는 여러 개가 나왔다. 후보마다 "이 가설이 맞다면 무엇이 관찰돼야 하는가"를 적고, 그 관찰이 나오는지 실험했다.

| 가설 | 맞다면 | 실제 |
|---|---|---|
| 닫힌 keep-alive 연결을 재사용했다 | 다시 누르면 성공 | 페이지를 벗어나지 않고 다시 눌러도 실패 |
| 세션 쿠키가 갱신돼야 한다 | 쿠키를 바꾸지 않는 GET은 효과 없음 | `/api/auth/csrf` GET 뒤 성공 |
| 연결이 오래 쉬어서 실패한다 | 카메라 없이 오래 쉬어도 실패 | 약 1분 쉬고 사진 없이 보내니 성공 |
| 사내 와이파이 망 문제다 | LTE에서는 성공 | LTE에서도 실패 |
| 앱 내 카메라가 원인이다 | 앨범·파일 선택은 성공 | Safari에서 세 경로 모두 실패 |
| HTTP/3 시도가 실패를 만든다 | QUIC 위에서 실패 | QUIC 무응답 0.1초 뒤 TCP로 전환, 실패는 TCP 위 |

QUIC은 HTTP/3가 쓰는 UDP 기반 전송이고, 마지막 줄은 뒤에 나오는 패킷 캡처로 확인했다.

첫 번째 가설은 순서가 거꾸로였다. POST를 한 번 더 보내는 수정을 먼저 만들었고, 그 뒤에 수동 재요청이 똑같이 실패하는 것을 보고 되돌렸다. 세 번째 실험은 변수 두 개가 같이 바뀐 실험이었다는 것이 뒤에서 드러난다.

실험에서 남은 사실은 하나였다. 네트워크 목록에서 실패와 성공 사이에는 늘 GET이 있었다.

<figure class="diagram">
<ol class="flow">
<li><div class="card bad"><small>POST 세 번</small><b>모두 실패</b></div></li>
<li><div class="card key"><small>세션 조회</small><b>GET 하나</b></div></li>
<li><div class="card"><small>POST 두 번</small><b>모두 성공</b></div></li>
</ol>
<figcaption>계속 실패하던 POST가 GET 하나가 지나간 뒤부터 성공했다.</figcaption>
</figure>

이 GET은 next-auth가 화면에 포커스가 돌아올 때 보내는 세션 조회다. "다른 창에 갔다 오면 된다"는 보고와 같은 현상이었다. 콘솔에서 쿠키를 건드리지 않는 GET을 보내도 풀렸으니, 세션이 아니라 GET 하나가 지나가는 것 자체가 조건이었다. 왜 그런지는 HTTP 층에서 더 볼 수 없었다.

## rvictl로 아이폰 패킷을 캡처하면

아이폰이 실제로 무엇을 내보내는지 보려고 패킷을 캡처했다. iOS는 기기에서 직접 패킷을 기록할 수 없고, USB로 연결한 Mac에서 원격 가상 인터페이스를 만들어 기록한다. [Apple 문서 Recording a Packet Trace](https://developer.apple.com/documentation/network/recording-a-packet-trace)가 안내하는 방법이다.

```sh
rvictl -s <기기 UDID>                      # rvi0 인터페이스 생성
sudo tcpdump -i rvi0 -n -s 0 -w trace.pcap 'host <서버 IP> or port 53'
```

내용은 TLS로 암호화돼 있어 HTTP 메시지는 보이지 않는다. 보이는 것은 크기, 순서, 방향, 연결의 시작과 종료다. 아이폰에서 동작을 하나씩 하면서 시각을 적어 두고 캡처의 연결과 맞췄다. 표의 RST는 TCP 연결을 즉시 끊는 패킷이다.

| 동작 | 연결의 첫 요청 | 아이폰이 보낸 양 | 결과 |
|---|---|---|---|
| 앱 내 카메라로 촬영 후 전송 (2회) | POST | 69,847 B, 69,841 B | 약 0.1초 뒤 아이폰이 RST |
| 앨범의 세 경로에서 전송 (각 1회) | POST | 세 번 모두 69,846 B | 0.1초 뒤 아이폰이 RST |
| 홈 화면에 갔다 와서 전송 | GET, 약 1초 뒤 POST | 293,032 B | 성공 |

캡처에서 읽은 사실은 네 가지였다.

1. 실패한 요청은 모두 새로 맺은 TCP 연결의 첫 요청이었다. TLS 핸드셰이크는 정상이었다.
2. 사진 출처가 달라도 아이폰은 매번 약 69,840바이트를 보내고 멈췄다. TLS 핸드셰이크까지 합친 연결 전체의 양이다.
3. 연결을 끊은 쪽은 아이폰이었다. 서버가 35바이트를 보낸 직후 아이폰이 RST를 보냈다.
4. 서버는 마지막 통신 5초 뒤에 연결을 닫았다. [Apache `KeepAliveTimeout`의 기본값](https://httpd.apache.org/docs/2.4/mod/core.html#keepalivetimeout)과 같은 값이다.

4번이 카메라와 앨범을 설명했다. 촬영이나 사진 선택은 5초가 넘게 걸린다. 그 사이 서버가 연결을 닫고, 뒤이은 POST는 새 연결의 첫 요청이 됐다. 다시 눌러도 실패한 것도 같은 이유였다. 재요청 역시 매번 새 연결의 첫 요청이었다.

서버 접근 로그에는 실패 시각의 요청이 없었고, 그래서 요청이 서버에 닿지 않았다고 판단하고 있었다. 캡처에서는 요청 약 68KB가 상대편에 전달됐고 TCP 수신 확인까지 돌아왔다. 접근 로그에 없다는 것이 도달하지 못했다는 뜻은 아니었다.

Web Inspector만 보고 오래 추측했는데, 캡처를 시작한 지 30분 만에 이 조건까지 좁혔다.

## 앱 코드 없이 콘솔 fetch로 재현: 문턱은 24,000 B와 26,000 B 사이

이 시점에는 다음 절의 GET 우회가 개발 서버에 배포돼 앱에서는 실패가 재현되지 않았다. 앱 코드를 거치지 않고 서버 동작만 보려고 Web Inspector 콘솔에서 `fetch`로 직접 보냈다. 경로는 존재하지 않는 주소로 했다. 요청이 서버에 도착하면 앱의 오류 응답이 돌아오고, 연결이 끊기면 `fetch`가 예외를 던진다.

```js
(async () => {
  for (const n of [24000, 26000, 30000]) {
    // 서버가 5초 유휴 뒤 연결을 닫으므로 10초를 쉬어 새 연결을 만든다
    await new Promise(r => setTimeout(r, 10000));
    const res = await fetch('/api/__probe__', {
      method: 'POST',
      body: new Uint8Array(n),
    }).then(r => r.status).catch(() => 'FAIL');
    console.log(n, res);
  }
})();
```

본문은 0으로 채운 n바이트다. 바뀌는 변수는 본문 크기 하나였다.

<figure class="diagram">
<ol class="bars">
<li style="--w:27"><span>8,000 B</span><b>도착</b></li>
<li style="--w:55"><span>16,385 B</span><b>도착</b></li>
<li style="--w:80"><span>24,000 B</span><b>도착 2회</b></li>
<li class="cut">여기부터 끊긴다</li>
<li class="bad" style="--w:87"><span>26,000 B</span><b>실패</b></li>
<li class="bad" style="--w:93"><span>28,000 B</span><b>실패</b></li>
<li class="bad" style="--w:100"><span>30,000 B</span><b>실패 3회</b></li>
</ol>
<figcaption>새 연결의 첫 POST는 본문 24,000 B까지 도착했고, 26,000 B부터 실패했다.</figcaption>
</figure>

1,000바이트부터 16,384바이트까지 보낸 다른 네 크기는 모두 도착했고, 300,000바이트는 실패했다. 같은 300,000바이트도 GET 직후에 보내면 도착했다. 루프 방식이 실패를 재현하는지 확인하려고, 손으로 보냈을 때 실패한 30,000바이트를 대조군으로 넣었고, 루프에서도 실패했다.

이 측정으로 가정 두 개를 버렸다. 캡처에서 아이폰이 약 69,840바이트에서 멈췄기 때문에 문턱을 64KB로 보고 있었는데, 30,000바이트도 실패했다. 다음으로 HTTP/2가 데이터를 나눠 싣는 단위인 프레임의 기본 최대 크기, 16,384바이트가 경계일 것으로 봤지만 16,385바이트가 도착했다. 문턱이 24,000바이트와 26,000바이트 사이인 이유는 찾지 못했다.

가설 표의 세 번째 실험은 여기서 다시 읽혔다. 카메라 없이 1분을 쉰 뒤 보낸 요청이 성공해서 유휴 시간을 원인에서 뺐는데, 그 요청에는 사진이 없었다. 유휴 시간과 본문 크기가 같이 바뀐 실험이었다.

조건은 앱 코드, 카메라, 사진과 무관했다. 콘솔에서 보낸 빈 바이트로 재현됐다.

## 우회: 큰 POST 직전의 GET 하나

처음 넣은 우회는 앱 내 카메라의 셔터 직후에 GET을 보내는 것이었다. 하지만 서버가 5초 뒤 연결을 닫으므로, 촬영 후 설명을 입력하느라 5초가 넘으면 효과가 없는 구조였다. 앨범 경로에는 적용되지도 않았다. 그래서 GET의 위치를 사진을 보내는 POST 바로 직전으로 옮겼다.

```ts
// 단순화한 예
const warmUpConnection = () =>
  fetch('/api/auth/csrf').catch(() => undefined);

async function uploadPhoto(form: FormData) {
  await warmUpConnection();
  return fetch('/api/upload', { method: 'POST', body: form });
}
```

GET 응답을 받자마자 POST가 나가므로 둘 사이 간격은 GET 응답 시간인 약 0.1초뿐이다. 업로드마다 그만큼 늦어진다. `/api/auth/csrf`를 고른 것은 Next 서버 안에서 끝나고 백엔드나 세션 쿠키를 건드리지 않는 가벼운 GET이기 때문이다. GET이 실패해도 무시하고 POST를 보낸다.

이 GET은 사진을 보내는 POST 세 곳에 넣었고, 배포한 뒤 앱에서는 실패가 재현되지 않았다. 다만 GET과 POST가 같은 연결을 탄다는 것은 페이지 코드로 보장할 수 없다. 연결은 브라우저가 고른다.

POST 재시도를 쓰지 않은 이유는 실험에 있었다. 재시도한 POST도 새 연결의 첫 요청이 되어 똑같이 실패했다. 이 실패에서 Safari가 POST를 알아서 다시 보내지도 않았다. [RFC 9110 9.2.2절](https://www.rfc-editor.org/rfc/rfc9110.html#section-9.2.2)은 멱등이 아닌 요청을 클라이언트가 자동으로 재시도하지 않도록 권고한다.

이 GET은 임시 처리다. GET을 넣지 않은 큰 POST는 새 연결의 첫 요청이 되면 같은 방식으로 실패한다.

## 서버가 보낸 35바이트: RST_STREAM 아니면 WINDOW_UPDATE

캡처를 복호화하지는 못했다. iOS Safari에서 TLS 키를 받아 낼 방법을 찾지 못했고, 디버깅 프록시를 끼우면 연결이 둘로 나뉘어 시험하려는 조건이 바뀐다. 대신 크기로 좁혔다. 캡처의 ServerHello에는 TLS 1.3 버전 표시가 있었다. [TLS 1.3 레코드](https://www.rfc-editor.org/rfc/rfc8446.html#section-5.2)는 평문보다 22바이트 길고, [HTTP/2 프레임](https://www.rfc-editor.org/rfc/rfc9113.html#section-4.1)은 9바이트 헤더로 시작한다. 캡처 크기에서 22바이트를 빼 평문 크기를 구하고, 같은 크기의 프레임을 찾았다. 레코드 하나에 프레임이 여러 개 실릴 수 있어서 이 표는 후보다.

| 캡처에서 본 크기 | 평문 크기 | 같은 크기의 HTTP/2 프레임 |
|---|---|---|
| 31 B | 9 B | SETTINGS 확인 응답 |
| 35 B | 13 B | WINDOW_UPDATE 또는 RST_STREAM |
| 58 B | 36 B | SETTINGS(설정 3개, 27 B)와 SETTINGS 확인 응답(9 B) |

SETTINGS는 연결을 시작할 때 양쪽이 주고받는 설정 프레임이다. 58바이트 행은 Mac에서 같은 서버에 연결을 열어 서버가 처음 보내는 프레임을 읽고 확인했다. 이 표를 들고 성공한 연결과 실패한 연결의 순서를 나란히 놓았다.

<figure class="diagram">
<div class="cols">
<section><strong>성공한 연결: GET이 먼저</strong>
<ol>
<li><div class="card"><small>아이폰 → 서버</small><b>GET</b></div></li>
<li><div class="card key"><small>서버 → 아이폰</small><b>58 B, 설정과 같은 크기</b></div></li>
<li><div class="card"><small>아이폰 → 서버</small><b>31 B, 설정 확인과 같은 크기</b></div></li>
<li><div class="card"><small>서버 → 아이폰</small><b>GET 응답</b></div></li>
<li><div class="card"><small>아이폰 → 서버</small><b>POST 290 KB 성공</b></div></li>
</ol>
</section>
<section><strong>실패한 연결: POST가 먼저</strong>
<ol>
<li><div class="card"><small>아이폰 → 서버</small><b>POST 68 KB</b></div></li>
<li><div class="card"><small>서버 → 아이폰</small><b>35 B, 정체 미확정</b></div></li>
<li><div class="card bad"><small>아이폰 → 서버</small><b>RST로 연결 끊음</b></div></li>
<li><div class="card"><small>서버 → 아이폰</small><b>58 B는 끊긴 뒤 도착</b></div></li>
</ol>
</section>
</div>
<figcaption>성공한 연결은 서버의 58 B를 받고 나서 POST를 보냈고, 실패한 연결은 58 B가 오기 전에 POST를 다 보냈다.</figcaption>
</figure>

두 연결에 공통인 TLS 핸드셰이크와, 정체를 알아내지 못한 서버의 255바이트 두 개는 그림에서 뺐다.

Mac에서 읽은 서버의 SETTINGS를 보면, 서버가 허락하는 수신 창(INITIAL_WINDOW_SIZE)은 16,384바이트였다. 수신 창은 받는 쪽이 "여기까지 보내도 된다"고 허락한 양이고, SETTINGS를 받기 전의 클라이언트는 기본값 65,535바이트로 알고 있다. 실패한 연결에서 아이폰이 보낸 요청 68,155바이트는 이 기본값에 헤더와 TLS 비용을 더한 크기와 맞는다. 크기로 보면 아이폰은 기본 창을 다 채워 보냈고, 서버가 허락하려던 창은 그 4분의 1이었다.

[RFC 9113 6.9.2절](https://www.rfc-editor.org/rfc/rfc9113.html#section-6.9.2)이 드는 예도 같은 모양이다. 클라이언트가 연결 직후 60KB를 보내고 서버가 창을 16KB로 정하는 경우다. [6.9.3절](https://www.rfc-editor.org/rfc/rfc9113.html#section-6.9.3)에 따르면 이때 서버는 넘어온 스트림을 계속 처리해도 되고, RST_STREAM을 보내 그 스트림을 끊어도 된다. RST_STREAM은 요청 하나를 취소하는 13바이트 프레임이고, 실패한 연결에서 서버가 보낸 35바이트와 크기가 같다.

측정과 규격으로 말할 수 있는 범위는 여기까지다. 세 가지는 끝내 확정하지 못했다.

- 13바이트 프레임은 RST_STREAM과 창을 늘려 주는 WINDOW_UPDATE 두 가지라서, 35바이트가 어느 쪽인지는 복호화 없이 알 수 없다. 성공한 연결의 POST 도중에도 서버의 35바이트가 두 번 왔다.
- 규격은 서버가 보내는 첫 프레임이 SETTINGS여야 한다고 정하는데, 실패한 연결에서는 35바이트가 58바이트보다 먼저 왔다.
- 아이폰이 요청 하나가 아니라 연결 전체를 끊은 이유는 캡처로 알 수 없었다.

Mac의 curl로 같은 서버에 첫 요청으로 30KB와 300KB를 보냈을 때는 둘 다 도착했으므로, 서버가 모든 클라이언트의 큰 첫 요청을 막는 것도 아니었다.

## 조건이 비슷한 공개 사례: nginx 1.9.15와 F5 BIG-IP

찾아본 범위에서 조건이 전부 겹치는 사례는 없었고, 비슷한 사례가 두 개 있었다.

[nginx 티켓 959번](https://trac.nginx.org/nginx/ticket/959)에는 "iOS 9 Safari에서 연결의 첫 요청이 POST이면 실패한다"는 댓글이 있다. nginx 1.9.15는 SETTINGS 확인 전에 온, 본문 있는 요청을 거절했고, 1.11.0에서 `http2_body_preread_size`를 넣어 고쳤다. 기본값 64k만큼은 확인 전에 온 본문도 받아 두는 설정이다.

[F5 버그 914061번](https://cdn.f5.com/product/bugtracker/ID914061.html)은 제목이 "POST 요청이 첫 요청이고 초기 창 크기를 넘으면 거절할 수 있다"이다. 장비의 수신 창이 64K보다 작을 때 생기고, 16.1.0에서 고쳐졌다.

두 사례 모두 서버나 장비를 고쳐서 끝났다. 이번과 다른 점은 크기 문턱이다. nginx 사례에는 문턱이 없고, F5의 문턱은 수신 창 설정값이다. 이번 서버의 창 16,384바이트는 측정한 문턱과 맞지 않는다. 두 사례에서는 서버가 스트림을 거절했지만, 이번에 연결을 끊은 것은 아이폰이었다.

## 정리: HTTP 층에서 안 보이면 패킷부터

비교는 조건을 맞춘 뒤에 근거로 썼어야 했다. "로컬은 된다"는 다른 코드 경로였고 "사진첩은 된다"는 다른 브라우저였다.

연결이 끊기는 문제는 연결을 볼 수 있는 도구로 봐야 했다. Web Inspector에서는 실패한 요청의 상태와 프로토콜이 비어 있었고, 그 빈칸을 해석하는 데 시간을 썼다. 패킷 캡처는 누가 끊었는지, 몇 바이트에서 멈췄는지, 새 연결인지를 바로 보여 줬다. 그 뒤로는 조건을 숫자로 고정했다. 35바이트가 무엇인지는 접근 로그로는 알 수 없고, 연결을 다루는 서버 쪽 로그가 있어야 확정된다.
