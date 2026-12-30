---
author: Kim Bongsub
pubDatetime: 2026-12-16T05:00:00Z
title: "브라우저가 만든 결재 문서를 서버가 검증하는 법 — 엔진 없이 HWPX를 원본과 대조하기"
slug: hwpx-server-integrity-verification
featured: false
draft: false
tags:
  - architecture
  - security
  - spring
  - hwpx
ogImage: ../../assets/images/blog/hwpx-server-integrity-verification/cover.png
description: 브라우저가 조립해 올린 결재 완료 문서를 서버가 렌더링 엔진 없이 열어, 글자·구조·이미지 픽셀을 상신본과 결재 기록에 대조한 방법을 정리했다.
---

![로열 블루 배경에 '클라이언트 HWPX 서버 무결성 검증' 제목과 XML 전수 대조·ARGB 픽셀 해시 카드, 서명 정규화·1회 보관 라벨, 결재선 서명과 사진이 담긴 문서 위에 방패 체크 표시가 있는 표지 이미지](../../assets/images/blog/hwpx-server-integrity-verification/cover.png)

업무용 SaaS의 전자결재에서 승인이 끝난 문서 파일은 서버가 아니라 브라우저가 조립했다. 브라우저가 올린 파일을 권한만 보고 저장하면, 승인된 본문이나 서명이 바뀌거나 숨은 글자와 스크립트가 끼어 있어도 서버는 알 수 없다. 그래서 서버는 보관하기 전에 파일을 열어 **이미 가지고 있는 원본과 결재 기록에 대조했다.**

파일 형식은 HWPX다. 한컴오피스 한글의 개방형 문서 형식으로, [ZIP 안에 XML과 이미지를 담은 구조](https://tech.hancom.com/hwpxformat/)다. 결재를 올릴 때(상신) 저장한 본문 확정본을 상신본이라고 부른다. 승인 뒤 상신본 위에 제목, 결재선(결재할 사람과 순서), 자필 서명, 결재 의견, 첨부 목록을 머리말로 얹은 파일이 완료 문서다.

<figure class="diagram">
<ol class="flow">
<li><div class="card"><small>서버</small><b>결재 기록과 확인값 전달</b></div></li>
<li><div class="card"><small>브라우저</small><b>완료 문서 조립</b></div></li>
<li><div class="card key"><small>서버</small><b>상신본·결재 기록과 대조</b></div><div class="card dash"><small>하나라도 다르면</small><b>저장 거부</b></div></li>
<li><div class="card"><small>서버</small><b>완료 문서 1회 보관</b></div></li>
</ol>
<figcaption>조립은 브라우저가 하고, 서버는 상신본과 결재 기록에 맞는 완료 문서만 한 번 보관했다.</figcaption>
</figure>

조립에는 오픈소스 HWPX 엔진인 [rhwp](https://github.com/edwardkim/rhwp)를 썼다. 같은 엔진을 앱에 붙인 과정은 [모바일 문서 에디터를 CKEditor에서 Rust HWPX 엔진으로 옮긴 글](/posts/rhwp-native-expo-module-upstream)에서 다뤘다.

서버에는 엔진을 올리지 않았다. 올리면 네이티브 바이너리를 배포하고 격리하는 부담이 따라오는데, 검증에는 화면을 조판하지 않고 내용이 같은지만 확인하면 충분했다. Spring 백엔드에서 Java 표준 ZIP·XML 파서와 이미지 API인 `ImageIO`만으로 검증기를 만들었다.

## 대조할 기준부터 고정: 재료를 묶은 확인값

브라우저는 완료 문서를 만들기 전에 서버에서 재료를 받아 갔다. 서버는 승인 상태와 열람 권한을 확인한 뒤 결재 기록으로 머리말 내용을 만들고, 재료 전체를 묶은 SHA-256 해시를 확인값으로 함께 보냈다. 결재 정보, 상신본 파일과 본문의 해시, 머리말의 모든 필드, 결재선 서명의 해시가 여기에 들어갔다.

저장 요청이 오면 서버는 현재 결재 기록으로 확인값을 다시 계산해 요청에 담긴 값과 비교했다. 문서를 만드는 사이 결재 정보가 바뀌었다면 두 값이 달라지고, 이때는 409 응답으로 거절했다.

여러 값을 그냥 이어 붙여 해시하면 경계가 겹칠 수 있다. `"ab"`와 `"c"`를 이은 결과는 `"a"`와 `"bc"`를 이은 결과와 같다. 그래서 값마다 길이를 앞에 붙인 뒤 이었다.

확인값으로 알 수 있는 것은 재료가 그대로인지까지다. 브라우저가 그 재료로 문서를 제대로 조립했는지는 파일을 열어 봐야 한다.

## 내용을 대조하기 전에: 크기 상한과 XML 파서 설정

사용자가 올린 ZIP과 XML은 푸는 과정부터 공격에 쓰일 수 있어 먼저 걸렀다.

- 파일 크기, 압축을 푼 총량, 항목 수에 상한을 뒀다. Base64 문자열은 디코딩하기 전에 길이부터 확인했다.
- 항목 이름이 중복되거나 경로를 벗어나는 ZIP은 거부하고, HWPX에 있어야 할 파일이 모두 있는지 확인했다.
- XML 파서에서 DOCTYPE 선언과 외부 엔티티를 끄고, 요소의 깊이와 개수에도 상한을 뒀다. 설정 항목은 [OWASP의 XXE 방지 문서](https://cheatsheetseries.owasp.org/cheatsheets/XML_External_Entity_Prevention_Cheat_Sheet.html)에 언어별로 정리되어 있다.

## 완료 문서의 무엇을 무엇과 대조했나

상신본과 완료 문서를 같은 방법으로 읽어 아래처럼 대조하고, 하나라도 어긋나면 422 응답으로 거부했다.

<figure class="diagram">
<ul class="pairs">
<li class="head"><span>막을 변조와 읽은 값</span><span>대조한 기준</span></li>
<li><div class="card"><small>본문·머리말 글자 바꾸기</small><b>모든 구역(section)의 글자</b></div><div class="card"><b>머리말 + 상신본 본문</b></div></li>
<li><div class="card"><small>태그·스크립트·링크 끼워 넣기</small><b>XML 요소의 종류</b></div><div class="card"><b>상신본과 머리말로 만든 허용 목록</b></div></li>
<li><div class="card"><small>안 보이는 글자로 문구 숨기기</small><b>글자색 같은 표시 속성</b></div><div class="card"><b>상신본과 머리말로 만든 허용 범위</b></div></li>
<li><div class="card key"><small>사진·서명 바꾸기</small><b>본문 그림의 순서와 픽셀</b></div><div class="card"><b>결재선 서명 + 상신본 사진</b></div></li>
</ul>
<figcaption>완료 문서에서 읽은 값을 서버에 있는 상신본과 결재 기록으로 만든 기준과 대조했다.</figcaption>
</figure>

글자의 기준은 머리말과 상신본 본문을 이은 값이다. 제목이 머리말로 옮겨 간 문서는 상신본에서 제목을 뺀 본문을 이었다. 요소는 종류뿐 아니라 개체 수와 필드 값도 비교했다.

### JavaScript와 Java의 공백 판정 맞추기

글자는 공백을 빼고 비교했다. 그래서 브라우저와 서버가 같은 문자를 공백으로 봐야 하는데, 두 언어의 기본 판정은 다르다. [JavaScript 정규식의 `\s`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Regular_expressions/Character_classes)는 비분리 공백(`U+00A0`), 전각 공백(`U+3000`), BOM(`U+FEFF`)을 모두 공백으로 본다.

Java의 [`Character.isWhitespace`](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/Character.html#isWhitespace(int))는 셋 중 전각 공백만 공백으로 보고, [Java 정규식의 `\s`](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/regex/Pattern.html)는 기본 설정에서 셋 다 공백으로 보지 않는다. 그래서 JavaScript `\s`와 같은 문자 집합을 서버에 직접 구현했고, 공백을 뺀 글자가 정확히 일치할 때만 통과시켰다.

## 다시 인코딩된 사진은 픽셀 해시로

사진과 서명은 파일 해시로 비교할 수 없었다. 브라우저가 완료 문서를 조립할 때 그림을 PNG로 다시 인코딩하기 때문이다. 같은 그림이라도 압축 결과나 PNG 내부 구성이 달라져 파일 바이트가 원본과 다르다.

<figure class="diagram">
<div class="cols">
<section><strong>파일 해시로 비교하면</strong>
<ol>
<li><div class="card"><small>원본 그림</small><b>파일 바이트의 해시</b></div></li>
<li><div class="card"><small>PNG로 다시 인코딩한 그림</small><b>파일 바이트의 해시</b></div></li>
<li><div class="card bad"><small>결과</small><b>같은 그림인데 불일치</b></div></li>
</ol>
</section>
<section><strong>픽셀 해시로 비교하면</strong>
<ol>
<li><div class="card"><small>원본 그림</small><b>풀어낸 픽셀의 해시</b></div></li>
<li><div class="card"><small>PNG로 다시 인코딩한 그림</small><b>풀어낸 픽셀의 해시</b></div></li>
<li><div class="card key"><small>결과</small><b>픽셀이 같으면 일치</b></div></li>
</ol>
</section>
</div>
<figcaption>다시 인코딩하면 파일 해시는 달라지므로, 그림을 풀어낸 픽셀의 해시로 비교했다.</figcaption>
</figure>

[PNG는 무손실 형식](https://www.w3.org/TR/png-3/)이라 압축 방식이 달라도 담긴 픽셀은 그대로 복원된다. 서버는 그림을 풀어 가로·세로 크기와 픽셀 값을 차례로 해시했다.

```java
// 단순화한 예
static String pixelHash(byte[] data) throws Exception {
    try (ImageInputStream input = ImageIO.createImageInputStream(new ByteArrayInputStream(data))) {
        Iterator<ImageReader> readers = ImageIO.getImageReaders(input);
        if (!readers.hasNext()) return null;   // 파일 바이트의 해시로 비교한다
        ImageReader reader = readers.next();
        try {
            reader.setInput(input, true, true);
            int width = reader.getWidth(0);
            int height = reader.getHeight(0);
            if (width > MAX_SIDE || height > MAX_SIDE || (long) width * height > MAX_PIXELS) {
                throw new IOException("image size");
            }

            BufferedImage image = reader.read(0);
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            digest.update(ByteBuffer.allocate(8).putInt(width).putInt(height).array());
            for (int y = 0; y < height; y++) {
                ByteBuffer row = ByteBuffer.allocate(width * 4);
                for (int argb : image.getRGB(0, y, width, 1, null, 0, width)) {
                    row.putInt((argb >>> 24) == 0 ? 0 : argb);
                }
                digest.update(row.array());
            }
            return HexFormat.of().formatHex(digest.digest());
        } finally {
            reader.dispose();
        }
    }
}
```

작은 파일이 거대한 그림으로 풀릴 수 있어 `read`로 픽셀을 메모리에 올리기 전에 가로·세로부터 확인했다. [`getRGB`](https://docs.oracle.com/en/java/javase/21/docs/api/java.desktop/java/awt/image/BufferedImage.html)는 그림의 색 모델이 달라도 투명도(알파)를 포함한 ARGB 정수로 바꿔 돌려준다. 완전히 투명한 픽셀은 보이지 않는 RGB 값이 인코더마다 달라질 수 있어 0으로 통일했다.

그림은 두 번 대조했다. 놓인 순서와 픽셀을 먼저 보고, 이어서 이미지가 담기는 `BinData/` 폴더 전체를 대조해 본문에 나타나지 않는 파일이 섞이는 것을 막았다. 이미지로 풀 수 없는 항목은 파일 바이트의 해시로 비교했다.

## 대조 기준이 되는 서명은 받을 때 정규화

서명은 완료 문서의 머리말에 들어가므로 대조할 때 기준이 된다. 기준 그림이 오염되어 있으면 대조 결과도 믿을 수 없어, 서명을 처음 받을 때 정규화했다.

PNG와 JPEG만 받고, 외부 주소나 스크립트를 가리키는 값은 차단했다. 형식마다 정해진 파일의 첫 바이트(매직 바이트)를 읽어 선언된 형식과 다르면 거부했다. 데이터 길이와 그림 크기는 디코딩하기 전에, 빈 서명인지는 디코딩한 뒤에 확인했다.

통과한 그림은 새 `BufferedImage`에 다시 그려 PNG로 인코딩했다. 받은 파일을 그대로 저장하지 않으므로 EXIF와 텍스트 청크가 남지 않는다. 저장은 한 번만 허용하고, 결재 상세 권한이 있어야 읽을 수 있게 했다.

## 동시 저장은 행 잠금으로, 남은 파일은 트랜잭션 콜백으로

대조를 통과한 요청 두 개가 같은 결재의 완료 문서를 동시에 저장하면 파일 행이 둘 이상 생길 수 있다. 저장 직전에 결재 행을 잠그고 승인 상태와 기존 완료 문서가 있는지를 다시 확인했다.

```java
// 단순화한 예
verify(prepared, submitted);

lockApproval(approvalId);      // SELECT ... FOR UPDATE
requireApproved(approvalId);

FileVO existing = findFinal(approvalId);
if (existing != null) {
    return FinalMetadata.of(existing);   // 새로 쓰지 않고 기존 정보를 돌려준다
}
return FinalMetadata.of(store(approvalId, bytes));
```

스토리지에 쓴 파일은 DB 트랜잭션에 묶이지 않아 롤백되어도 남는다. 그래서 파일을 쓴 직후 Spring의 [`TransactionSynchronization.afterCompletion`](https://docs.spring.io/spring-framework/docs/current/javadoc-api/org/springframework/transaction/support/TransactionSynchronization.html)을 등록했다. 커밋이나 롤백이 끝난 뒤 결과 상태를 받아 호출되는 콜백이고, 커밋되지 않았으면 여기서 파일을 삭제했다.

보관한 파일은 조회할 때 한 번 더 확인했다. 저장할 때 내용의 SHA-256을 남기고, 읽어 들인 바이트의 해시와 다시 맞췄다. DB에 적힌 저장 위치도 서버가 계산한 경로와 대조했다.

## 정리: 엔진 없이 확인한 범위

브라우저의 문서 엔진을 쓰면 서버에 무거운 조판 프로세스를 두지 않아도 된다. 대신 클라이언트가 조립해 보낸 파일은 권한만 보고 믿을 수 없다.

문서를 만드는 쪽과 검증하는 쪽을 나누고, 서버는 상신본과 결재 기록을 기준으로 글자, 구조, 픽셀을 직접 대조했다. 순서는 기준 고정, 입력 제한, 내용 대조, 1회 보관이다. 정해 둔 항목이 원본과 같은지는 서버에 엔진이 없어도 확인할 수 있었다.
