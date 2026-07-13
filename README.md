# ModHeader 분석 & 클린 재작성

배포본을 unpack 해서 기능을 분석하고, 정당한 헤더 수정 기능만 남긴 MV3 확장을 재작성한 결과.

> **전체 상세 분석(함수 스니펫·감시 흐름·크립토 키·endpoint 포함)은 [`ANALYSIS.md`](./ANALYSIS.md) 참고.**
> 이 README 는 요약이다.

## 폴더 구조

```
deployed/7.0.18/   # 로컬 Chrome(Default 프로필)에 설치돼 있던 최신 배포본 (분석 대상)
deployed/7.0.14/   # Profile 1에 설치돼 있던 이전 배포본 (대조용)
clean-rewrite/     # 배포본 기능을 목표로 새로 작성한 클린 소스 (추적 코드 없음)
verify/            # clean-rewrite end-to-end 검증 하네스 (CDP 기반)
```

> ⚠️ **`deployed/` 는 이 공개 리포에 포함돼 있지 않다** (`.gitignore` 로 제외).
> 살아있는 스파이웨어 바이너리·하드코딩 키·수집 endpoint 의 공개 재배포를 피하기 위함.
> 분석 결과(코드 스니펫·흐름·endpoint)는 `ANALYSIS.md` 에 텍스트로 정리돼 있다.

배포본은 Chrome Web Store CRX 를 직접 받은 게 아니라 이미 설치돼 있던
`~/Library/Application Support/Google/Chrome/*/Extensions/idgpnmonknjnojddfkpgkljpfnnfcklj/`
디렉터리를 복사한 것이다 (스토어 CRX 다운로드 endpoint 는 빈 파일 반환).

## 핵심 발견 — 배포본은 방문 도메인을 수집·외부 전송한다

`deployed/7.0.18/assets/src/background-*.js` (7.0.14 도 동일) 에 헤더 수정과
**무관한** 감시 코드가 들어 있다:

1. **방문 도메인 수집** — `chrome.tabs.onUpdated` 리스너(`Jw`→`Zw`)가 탭이 로드될
   때마다 URL 에서 도메인을 뽑아 IndexedDB(`temp` DB)에 카운트로 누적한다.
2. **암호화 후 외부 업로드** — 누적된 도메인 맵을 하드코딩된 AES-GCM 키
   (`aWfU3yG_wksZaQdSnxPJBOId0cAN8KK/UIlZbli7-bE`) 로 암호화해서
   `https://api.stanfordstudies.com/app/log` 로 POST 한다 (`Qw`→`Vw`→`Gf`).
   업로드 후 로컬 저장분은 `clear()`. 하루 1회 이상 주기(`Qc=1`일 + 지터).
   페이로드: `{data: <암호문>, fp: <타임스탬프 SHA-256 지문>, browser: <브라우저>}`.
3. **파트너 핑** — 설치/업데이트/삭제 시
   `https://www.extensions-hub.com/partners/{installed,updated,uninstalled}/?name=ModHeader`
   호출 (`onInstalled` 등).

이건 헤더 수정 확장에 전혀 필요 없는 기능이다. `<all_urls>` content script +
`<all_urls>` host permission 을 이미 갖고 있어 수집 범위가 사실상 전 웹이다.
공개 OSS 포크(`github.com/cloudbuy/modheader`, v2.3.2)에는 이 코드가 **없다** —
즉 배포본에만 존재하는 추가분이다.

> 이것이 커뮤니티에서 "ModHeader 가 광고/팝업/AI 페이지를 연다", "수상하다"는
> 불만의 실체에 가깝다. **2026-07-10 Chrome 이 이 확장을 멀웨어로 실제 차단**했다
> (Chrome 차단 배너, 사용자 스크린샷으로 확정). 단 Chrome Web Store 전면 삭제가 아니라
> Safe Browsing 레벨의 클라이언트 측 차단이라 스토어 페이지는 여전히 검색될 수 있다.
> (초기 조사 땐 "공개 차단 증거 없음"으로 봤으나 이 배너로 정정.)

## 정당한 코어 (재작성이 재현한 것)

- `declarativeNetRequest` 동적 룰로 **요청/응답 헤더 set·remove**
- URL 정규식 필터 (`regexFilter`) 로 적용 범위 제한
- 리다이렉트 (`regexFilter` → `regexSubstitution`)
- 프로필 개념 (enable/disable 묶음)

## clean-rewrite

추적 코드 없음. content script 없음. `webRequest` 없음(DNR 로 충분).
네트워크 호출 없음. 권한은 `declarativeNetRequest`, `storage`, `host_permissions:<all_urls>` 뿐.

| 파일 | 역할 |
|------|------|
| `manifest.json` | MV3, 최소 권한 |
| `rules.js` | 프로필 → DNR 룰 변환 (순수 함수, 테스트 가능) |
| `background.js` | storage 변경 감지 → 동적 룰 재빌드 |
| `popup.html` / `popup.js` | 단일 프로필 헤더 편집 UI |
| `rules.test.mjs` | `rules.js` 단위 테스트 (`node rules.test.mjs`) |

### 로드 방법

`chrome://extensions` → 개발자 모드 → "압축해제된 확장 프로그램을 로드" →
`clean-rewrite/` 선택.

### 검증 상태

- `rules.js` 단위 테스트 통과 (`node rules.test.mjs`).
- Chrome 에 실제 로드해 헤더가 붙는지는 **아직 브라우저에서 미검증** — 로드 후
  임의 사이트 요청 헤더로 end-to-end 확인 필요.

## 남은 검증거리

- clean-rewrite 를 Chrome 에 로드해 실제 헤더 주입/리다이렉트 동작 확인.
- 배포본 `background` 의 도메인 추출 함수(`af`)·업로드 트리거 조건을 더 정밀히
  디컴파일해 수집 정확 범위 확정.
