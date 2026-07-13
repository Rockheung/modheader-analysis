# CLAUDE.md — modheader-analysis

ModHeader 배포본 분석 + 감시 코드 제거 클린 재작성 작업 폴더. 미래 세션용 요점.

## 이 폴더가 뭔가
- `deployed/7.0.18`, `deployed/7.0.14` — 로컬 Chrome 에 설치돼 있던 ModHeader 배포본(분석 대상).
  스토어 CRX 가 아니라 `~/Library/Application Support/Google/Chrome/{Default,Profile 1}/Extensions/idgpnmonknjnojddfkpgkljpfnnfcklj/` 를 복사한 것.
- `clean-rewrite/` — 배포본의 정당한 헤더 수정 기능만 MV3 로 재현. 감시·파트너핑·content script·webRequest·네트워크 호출 전부 없음.
- `verify/` — clean-rewrite end-to-end 검증 하네스(CDP 기반).
- `ANALYSIS.md` — 전체 상세 분석(함수 스니펫·크립토 키·endpoint). `README.md` — 요약.

## 핵심 사실 (검증됨)
- **배포본은 방문 host 를 수집·외부 전송한다.** `chrome.tabs.onUpdated` → 방문 URL host
  추출(`new URL(h).host`) → 하드코딩 AES-GCM 키로 암호화 → 하루 1회 이상
  `https://api.stanfordstudies.com/app/log` 로 POST. 업로드 후 로컬 clear.
  설치/업데이트/삭제 시 `extensions-hub.com/partners/*` 핑, 업데이트 시 탭 강제 오픈.
- **공개 OSS 포크(`github.com/cloudbuy/modheader`, v2.3.2)엔 이 코드가 없다** → 배포본에만 추가됨.
- **Chrome 이 ModHeader 를 멀웨어로 실제 차단함(2026-07-10, 차단 배너 스크린샷 확정).**
  단 CWS 전면 삭제가 아니라 Safe Browsing/무결성 검사 레벨의 클라이언트 측 차단 → 스토어
  페이지는 여전히 검색될 수 있음. (초기엔 "공개 차단 증거 없음"으로 봤으나 배너로 정정.)
  정확한 분류 라벨은 사용자가 `세부정보` 전에 배너를 닫아 미확인 — `chrome://extensions` 에서 재확인 가능.
- clean-rewrite 는 **요청 헤더 주입 end-to-end 통과**(Chrome 150, 2026-07-10). 응답헤더/remove/redirect 는 rules.js 단위테스트로 룰생성만 검증(브라우저 e2e 미실시).

## Chrome 확장 자동화로 검증할 때의 함정 (재현하다 알게 됨)
> 이걸 몰라서 `--load-extension` 이 조용히 무시되는 걸 한참 헤맸다. 다음엔 바로 CDP 로 간다.

1. **Chrome 137+ 는 `--load-extension` CLI 플래그를 무시한다.** 확장이 조용히 안 뜬다
   (Preferences 에 0개, SW 타깃 없음). `--disable-features=DisableLoadExtensionCommandLineSwitch`
   로도 안 됐다. → **CDP `Extensions.loadUnpacked({path})` + `--enable-unsafe-extension-debugging`**
   를 써라. 반환 id 는 `SHA256(절대경로) 앞 32 hex 를 hex→a-p 로 매핑`한 값과 일치.
   (수동 로드는 `chrome://extensions` 개발자 모드에서 정상.)
2. **MV3 서비스워커는 `onInstalled` 후 휴면**에 들어가 `/json` 타깃 목록에서 사라진다.
   SW 타깃 존재에 의존하지 말 것. 확장 컨텍스트가 필요하면 팝업 페이지
   (`chrome-extension://<id>/popup.html`)를 target 으로 열어 `Runtime.evaluate` 로 `chrome.*` 호출.
3. **`Extensions.setStorageItems` 는 "No associated browser context" 로 실패**할 수 있다.
   → 팝업 페이지 컨텍스트에서 `chrome.storage.local.set` 직접 호출. storage 변경이 SW 를 깨워
   `storage.onChanged` → DNR 룰 재빌드가 돈다.
4. **Chrome 111+ CDP websocket 연결엔 `--remote-allow-origins=*` 필요**(없으면 ws 연결 거부).
5. **셸(fish/zsh)은 따옴표 없는 `*` 를 글롭**한다. `"--remote-allow-origins=*"` 로 quote.
6. Node 24 는 global `WebSocket` 있음 → 외부 의존성 없이 CDP 직접 구동 가능.
7. 임시 Chrome 정리는 PID 기반: `ps aux | grep 'Google Chrome' | grep <user-data-dir 표식> | grep -v grep | awk '{print $2}' | xargs kill`. (`pkill -f` 금지.)

## 검증 재현
```bash
cd clean-rewrite && node rules.test.mjs      # 룰 생성 단위테스트
# e2e:
cd verify && node echo-server.mjs 7777 &     # 요청헤더 에코 서버
node verify.mjs /tmp/some-fresh-udd          # 확장 로드→헤더주입 확인 → ✅ PASS
```
