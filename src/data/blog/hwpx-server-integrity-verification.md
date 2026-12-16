---
author: Kim Bong-seop
pubDatetime: 2026-12-16T05:00:00Z
title: "클라이언트가 만든 HWPX를 서버가 믿지 않고 검증하기 — XML 전수 대조, ARGB 픽셀 해시, 서명 정규화"
slug: hwpx-server-integrity-verification
featured: false
draft: false
tags:
  - architecture
  - security
  - spring
  - hwpx
ogImage: ../../assets/images/blog/hwpx-server-integrity-verification/cover.png
description: 서버에 HWPX 엔진을 띄우지 않고, 브라우저가 조립해 올린 결재 완료 문서의 위변조를 XML 전수 대조와 ARGB 픽셀 해시로 막은 과정을 정리했다.
---

![로열 블루 배경에 '클라이언트 HWPX 서버 무결성 검증' 제목과 XML 전수 대조·ARGB 픽셀 해시 카드, 서명 정규화·1회 보관 라벨, 결재선 서명과 사진이 담긴 문서 위에 방패 체크 표시가 있는 표지 이미지](../../assets/images/blog/hwpx-server-integrity-verification/cover.png)

업무용 SaaS의 문서 에디터를 오픈소스 HWPX 엔진인 [rhwp](https://github.com/edwardkim/rhwp)로 옮겼다. 모바일 앱에 Rust 엔진을 직접 붙인 과정은 [CKEditor를 오픈소스 HWPX 엔진으로 교체하기](/posts/rhwp-native-expo-module-upstream)에서 다뤘다. 이 글은 그 뒷단인 Spring 백엔드에서 브라우저가 만들어 올린 HWPX 파일을 어떻게 검증하고 보관했는지 정리한다.

전자결재 문서는 상신 시점에 본문을 HWPX 확정본으로 한 번 저장한다. 승인이 끝나면 상신본 위에 제목, 결재선, 자필 서명, 결재 의견, 첨부 목록을 머리말로 얹은 "완료 문서" HWPX가 필요하다. 완료 문서 조립은 브라우저의 rhwp가 맡았고, 서버에는 HWPX 렌더링·편집 엔진을 띄우지 않았다.

여기서 신뢰 경계가 생긴다. 브라우저가 올려 준 완료 HWPX를 권한만 보고 그대로 보관하면, 사용자가 승인된 본문이나 결재선을 바꾸거나 숨은 글자·스크립트·다른 사진을 끼워 넣어도 서버가 알 수 없다. 서버는 HWPX를 그리거나 실행하지 않고, Java 표준 ZIP·XML 파서와 `ImageIO`만으로 내부를 읽어 상신본과 결재 기록을 기준으로 대조했다.

## 문서 성격에 따라 나눈 서버 처리 방식

서비스 안에는 성격이 다른 세 종류의 문서가 있었고, 서버가 HWPX를 다루는 방식도 셋으로 나눴다.

| 문서 종류 | 서버 보관 방식 | 검증·처리 기준 |
| --- | --- | --- |
| 자유형 본문(게시판·공지 등) | 호환 HTML과 HWPX 두 벌 보관 | 본문 사진은 HWPX `BinData/`에 같은 SHA-256이 있을 때만 URL 발급, HTML만 수정되면 기존 HWPX 폐기 |
| 정형 양식(고정 표 입력) | HWPX 파일은 보관하지 않음 | `Contents/section0.xml` 표의 고정 칸 변조를 검사한 뒤 편집 가능 칸 값만 추출해 기존 DB 컬럼에 반영 |
| 결재 완료 문서 | 상신본과 별개로 완료 HWPX 1회 보관 | 서버 기록·상신본과 텍스트·구조·스타일·이미지 픽셀을 전수 대조 |

이 중 가장 까다로운 쪽은 마지막 결재 완료 문서였다. 상신본과 결재 기록이라는 원본이 서버에 따로 있는 상태에서, 브라우저가 합쳐 보낸 바이너리 파일이 원본과 한 글자, 한 픽셀도 다르지 않은지 확인해야 했다.

## 확인값과 행 잠금으로 저장 시점을 고정했다

완료 문서를 만들기 전에 클라이언트는 먼저 서버에서 완료 문서 컨텍스트를 받아 간다. 서버는 승인 상태와 열람 권한을 확인한 뒤 결재 기록으로 머리말 JSON을 만들고, 그 재료 전체를 묶은 SHA-256 `contextFingerprint`를 함께 돌려준다.

`contextFingerprint`에는 버전 식별자, 결재 번호·사업장·문서 유형·상태, 상신본 파일 번호와 SHA-256, 본문 HTML의 SHA-256, 머리말의 모든 필드, 결재선 서명의 픽셀 해시 목록이 들어간다. 단순 문자열 연결은 경계가 겹칠 수 있어 길이 접두(`길이:값;`, 빈 값은 `-1:;`)로 이어 붙여 해시했다.

저장 요청이 들어오면 서버는 현재 결재 기록으로 `contextFingerprint`를 다시 계산해 요청 값과 상수 시간(`MessageDigest.isEqual`)으로 비교한다. 문서를 만드는 사이 결재 정보가 바뀌었다면 409 응답으로 거절한다.

내용 검증을 통과한 뒤에는 동시 저장을 막아야 했다. 두 요청이 같은 결재의 완료 문서를 동시에 저장하려 들면 파일 행이 둘 이상 생길 수 있다. 저장 직전에 `SELECT ... FOR UPDATE`로 결재 행을 잠그고, 승인 상태와 기존 완료 문서 유무를 다시 확인했다. 이미 보관된 파일이 있으면 새로 쓰지 않고 기존 메타데이터를 돌려준다.

```java
// 단순화한 예
verify(prepared, submitted);

String status = snapshotMapper.lockApproval(detail.getSeq(), detail.getCompanySeq());
if (!"A".equals(status)) {
    throw error(NOT_APPROVED, "승인 완료된 결재만 완료 문서를 저장할 수 있습니다.");
}
FileVO existing = snapshotMapper.findFinal(detail.getSeq());
if (existing != null) {
    return new FinalizeResult(FinalMetadata.of(existing), false);
}
return new FinalizeResult(FinalMetadata.of(store(detail, bytes)), true);
```

스토리지에 파일을 쓴 직후에는 `TransactionSynchronization.afterCompletion`을 등록해, DB 트랜잭션이 커밋되지 않으면 기록한 파일을 삭제하게 했다. 저장 파일 이름에는 내용의 SHA-256을 함께 넣었다(`final-<UUID>-<SHA256>.hwpx`). 조회할 때는 DB 행의 경로와 버킷을 그대로 믿지 않고 서버가 계산한 저장 경로와 대조하며, 읽어 들인 바이트의 SHA-256도 파일명의 해시와 다시 맞춘다.

완료 문서는 내려받아 외부로 나가는 파일이므로, 문서에 들어가는 사람 이름은 조회자의 개인정보 열람 권한과 무관하게 항상 마스킹했다.

## 렌더링 엔진 없이 HWPX 내부를 어떻게 대조했나

HWPX는 표준 ZIP 패키지 안에 `Contents/header.xml`, `Contents/section0.xml`, `Contents/content.hpf`, `BinData/`를 담은 구조다. 서버에 렌더링 엔진을 올리면 네이티브 바이너리 배포와 격리 부담이 따라오고, 검증에는 화면 조판 없이 문서 내용의 동일성만 확인하면 충분했다. 그래서 표준 라이브러리로 ZIP과 XML을 직접 읽는 검증기를 작성했다.

### ZIP과 XML 파서에서 먼저 막은 것

내용 대조보다 앞서 악성 압축 파일과 XML 파서 공격을 차단했다. Base64 디코딩 전에 문자열 길이로 먼저 거르고, 파일 크기와 압축 해제량에 상한을 뒀다(HWPX 본체 20MB, ZIP 해제 총량 80MB, 항목 512개, XML 항목 4MB). 중복 항목 이름이나 `..`, 앞선 `/`, `\`, `:`가 든 경로는 허용하지 않는다. `mimetype`이 `application/hwp+zip`인지, `Contents/section0.xml`·`Contents/header.xml`·`Contents/content.hpf`가 모두 있는지도 확인한다.

XML 파싱에는 `DocumentBuilderFactory`에서 DOCTYPE 선언(`disallow-doctype-decl`), 외부 일반·파라미터 엔티티, XInclude, 엔티티 참조 확장을 끄고 외부 DTD·스키마 접근을 빈 문자열로 막았다. 요소 깊이는 128, 총 방문 요소 수는 2,000,000으로 상한을 뒀다.

### 본문·개체·글자색까지 전수 대조

상신본과 제출된 완료 문서에 똑같은 읽기를 적용해, 아래 조건이 하나라도 어긋나면 422 응답으로 거부했다.

| 막으려는 변조 | 서버 대조 규칙 |
| --- | --- |
| 본문·머리말 글자 바꾸기 | 모든 구역의 `hp:t` 글자에서 공백을 뺀 값이 `머리말 + 상신본 본문`(제목이 머리말로 이동한 경우 `머리말 + 제목 제외 본문`)과 정확히 일치해야 한다 |
| 숨은 태그·스크립트·링크 삽입 | 구역에 등장한 `(네임스페이스\|요소명)` 집합은 상신본 요소와 머리말 표·서명 그림 요소만 허용. `script`가 든 ZIP 항목 차단. 도형·양식·주석·필드 등 35종 개체 수와 `fieldBegin` 파라미터 값 일치 |
| 흰 글씨·초소형 글자로 문구 숨기기 | `Contents/header.xml`의 모든 `charPr`에서 `textColor`가 상신본과 머리말 5개 색상 안에 있어야 하고, `height`가 상신본 최솟값과 9pt(HWPX 단위 900) 중 작은 쪽보다 작으면 거부 |

텍스트 비교에서는 공백 규칙을 브라우저와 똑같이 맞춰야 했다. Java 기본 공백 판정만 쓰면 비분리 공백(`\u00A0`), 전각 공백(`\u3000`), BOM(`\uFEFF`) 처리가 브라우저의 정규식 `\s`와 달라질 수 있다. JavaScript `\s`와 같은 코드 포인트 집합을 서버에 그대로 구현해 공백을 뺀 뒤 정확 일치만 허용했다.

예외도 하나 뒀다. rhwp는 그림마다 끝에 빈 `<hp:effects/>` 요소를 붙인다. 속성과 자식 요소가 모두 비어 있는 `pic` 직속 `effects`만 요소 목록에서 빼고, 속성이나 내용이 하나라도 있는 `effects`는 그대로 비교 대상에 남겼다.

## PNG로 다시 담긴 사진은 픽셀 해시로

이미지는 파일 바이트 해시로 비교할 수 없었다. 브라우저가 완료 문서를 조립할 때 상신본의 사진과 결재 서명을 PNG로 다시 인코딩해 넣기 때문이다. 같은 그림이라도 압축 결과나 청크 구성이 달라지므로 파일 바이트와 SHA-256 해시는 원본과 다르다.

그래서 `BinData/` 항목은 파일 바이트 대신 풀어낸 픽셀의 해시로 대조했다.

```java
// 단순화한 예
static String pixelHash(byte[] data) throws Exception {
    try (ImageInputStream input = ImageIO.createImageInputStream(new ByteArrayInputStream(data))) {
        Iterator<ImageReader> readers = ImageIO.getImageReaders(input);
        if (!readers.hasNext()) return null;
        ImageReader reader = readers.next();
        try {
            reader.setInput(input, true, true);
            int width = reader.getWidth(0);
            int height = reader.getHeight(0);
            if (width < 1 || height < 1 || width > 8192 || height > 8192
                    || (long) width * height > 20_000_000L) {
                throw new Unreadable("image size");
            }
            BufferedImage image = reader.read(0);
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            digest.update(ByteBuffer.allocate(8).putInt(width).putInt(height).array());
            int[] row = new int[width];
            ByteBuffer bytes = ByteBuffer.allocate(width * 4);
            for (int y = 0; y < height; y++) {
                image.getRGB(0, y, width, 1, row, 0, width);
                bytes.clear();
                for (int pixel : row) {
                    bytes.putInt((pixel >>> 24) == 0 ? 0 : pixel);
                }
                digest.update(bytes.array(), 0, bytes.position());
            }
            return HexFormat.of().formatHex(digest.digest());
        } finally {
            reader.dispose();
        }
    }
}
```

픽셀 배열을 메모리에 올리기 전에 `ImageReader`로 헤더의 가로·세로만 먼저 읽어 변 길이 8,192px 초과나 20,000,000픽셀 초과(압축 폭탄)를 차단했다. 알파 채널이 `0`인 완전 투명 픽셀은 보이지 않는 RGB 값이 인코더마다 달라질 수 있어 모두 `0`으로 정규화했다.

이미지 대조는 두 겹으로 걸었다. 먼저 본문에 배치된 그림 목록이 `결재선 서명(머리말 칸 순서) + 상신본 사진(원래 순서)`과 순서·픽셀 해시(`px:`) 모두 일치해야 한다. 이어 `BinData/`에 담긴 전체 바이너리의 정렬 해시 목록까지 대조해, 본문에 참조되지 않은 숨은 바이너리를 패키지에 끼워 넣는 경우를 막았다. 이미지로 풀 수 없는 내장 바이너리만 `raw:` 바이트 해시로 비교한다.

## 서명 정규화와 이름 보호 결재 분기

결재 완료 문서의 머리말에는 결재선 자필 서명이 들어간다. 서명 그림 자체가 오염되어 있으면 완료 문서 검증의 기준점이 흔들리므로, 서명을 처음 받는 시점에 정규화를 거쳤다.

먼저 Base64 문자열 길이(원본 512KB 상한)로 거르고, `http:`나 `javascript:` 같은 외부 스킴과 SVG·GIF·WebP를 차단해 PNG와 JPEG만 받는다. 매직 바이트(PNG 8바이트, JPEG 3바이트)를 직접 읽어 선언된 MIME과 다르면 거부하고, 디코딩 전에 헤더 크기(최소 16×8, 최대 1,600×800)를 확인했다.

디코딩한 이미지의 모든 픽셀이 첫 픽셀과 같으면 빈 서명으로 간주한다. 통과한 그림은 새 `BufferedImage`(PNG는 `TYPE_INT_ARGB`, JPEG는 `TYPE_INT_RGB`)에 다시 그린 뒤 PNG로 재인코딩해 EXIF와 텍스트 청크를 모두 제거했다. 저장은 결재선 행을 `FOR UPDATE`로 잠그고 1회만 허용하며, 일반 첨부파일 경로에서는 전용 상태값과 카테고리로 숨겨 결재 상세 권한 없이는 읽을 수 없게 격리했다.

요청자나 작성자 이름을 보호해야 하는 결재 유형에서는 정책을 따로 뒀다. 이름을 볼 수 없는 역할이 결재 화면을 열면 본문의 실명이 이미 `***`로 가려져 내려간다. 이 역할이 상신 확정본 HWPX를 만들면 가려진 본문이 원문 스냅샷으로 굳어지고, 반대로 원문 스냅샷이나 완료 문서를 내려받으면 실명이 그대로 새어 나간다.

그래서 이름 보호 대상 유형에서는 이름을 볼 수 있는 역할만 원문 HWPX 스냅샷과 완료 문서를 생성·열람하게 제한했다. 그 밖의 역할은 기존 HTML 경로로 상신·열람하도록 분기해, 가린 본문이 확정본으로 고정되는 문제와 실명 노출을 함께 막았다.

## 정리: 서버에 엔진을 올리지 않을 때의 검증 경계

브라우저의 오픈소스 문서 엔진을 쓰면 서버에 무거운 조판 프로세스를 두지 않아도 된다. 대신 클라이언트가 조립해 보낸 파일은 권한만 보고 신뢰할 수 없다. 문서를 생성하는 쪽과 검증하는 쪽을 분리하되, 서버는 원본과 결재 기록을 기준으로 텍스트·구조·픽셀의 동일성을 직접 확인했다. 이 경계만 세워 두면 서버에 엔진이 없어도 완료 문서의 무결성을 유지할 수 있다.
