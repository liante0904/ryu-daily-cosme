# AGENTS.md

## 프로젝트 개요

- `ryu-daily-cosme`는 React 19, TypeScript, Vite 기반의 브라우저 프런트엔드다.
- 화면은 Work Hub(개인·회사 업무 대시보드)와 Mafia 키워드 도구로 구성된다. 진입점은 `src/App.tsx`이며, 각 기능은 `src/components/`, 상태 로직은 `src/hooks/`, 서버 통신은 `src/api/`에 둔다.
- Mafia 키워드와 테마 설정은 브라우저 `localStorage`에 저장된다. Work Hub 기본 저장소는 API이며, 인증 토큰은 `sessionStorage`에 저장된다.
- 기본 API 주소는 `src/utils.ts`의 `VITE_API_BASE_URL`이며, 미설정 시 운영 API 주소로 돌아간다. 환경별 주소는 Netlify 빌드 환경 변수로 지정한다.
- Work Hub의 테스트 로그인/브라우저 로컬 저장 동작은 `VITE_TEST_LOGIN_BYPASS=true`로 활성화한다. 테스트용으로 생성한 Work Hub 항목은 해당 브라우저의 `localStorage`에만 저장되며 테스트 API DB에 기록되는 것이 아니다.
- Apple SNS 캘린더 자격증명은 백엔드 환경의 `WORK_HUB_APPLE_ID`, `WORK_HUB_APPLE_APP_PASSWORD`에서 읽는다. 이 값은 `VITE_*`로 만들거나 프런트에 넣지 않는다. Apple 연동 API는 Work Hub 세션 인증이 필요하며, “로그인 없이 입장” 일정은 현재 브라우저에만 저장된다.
- 백엔드는 별도 저장소 `../ryu-thesaem-fastapi`에서 관리한다. 프런트 변경만으로 백엔드 배포가 필요한 것은 아니며, API 계약을 바꿀 때는 양쪽 저장소를 함께 확인한다.

## LLM 시작점

- 새 작업을 시작하는 에이전트는 이 파일의 규칙을 먼저 읽고 [`LLM_MAP.md`](LLM_MAP.md)에서 화면·데이터 흐름·담당 모듈을 찾는다.
- 구조 설명과 현재 소스가 다르면 소스를 기준으로 판단하고, 반복적으로 유효한 구조 변경은 맵 문서에도 반영한다.

## 브랜치와 배포

OCI2 테스트 서버의 `ryu-daily-cosme` checkout에서 작업한다. 배포 대상은 다음과 같다.

| 브랜치 반영 | 프런트엔드 대상 |
| --- | --- |
| `test` 브랜치 푸시 | [테스트 사이트](https://test--ryu-cosme.netlify.app/) |
| `test`를 `main`에 병합하고 `main` 푸시 | [운영 사이트](https://ryu-cosme.netlify.app/) |

이 매핑은 Netlify가 해당 브랜치 배포를 연결해 둔다는 운영 규칙이다. 저장소 안에는 Netlify 설정 파일이 없으므로, 브랜치별 빌드 설정이나 환경 변수 변경이 필요하면 Netlify 사이트 설정을 확인한다. Git에 없는 환경변수 값, 토큰, 비밀번호를 소스나 문서에 넣지 않는다.

### 작업 및 반영 절차

1. 작업 전에 `git status -sb`와 현재 브랜치를 확인하고, 다른 사람의 변경사항을 보존한다. 이 checkout에서 불필요한 worktree나 clone을 만들지 않는다.
2. 테스트 반영은 변경사항을 커밋한 뒤 `test`에 푸시한다. 테스트 사이트에서 화면과 관련 기능을 확인한다.
3. 운영 반영은 확인된 `test` 변경을 `main`에 병합한 뒤 `main`을 푸시한다. `main`에 직접 작업하거나 강제 푸시하지 않는다. 병합 전 최신 원격 브랜치를 확인하고 충돌과 포함 커밋을 검토한다.
4. 테스트/운영 프런트엔드 배포는 Netlify 브랜치 배포로 처리한다. 수동 Netlify 배포는 요청받았거나 자동 배포가 작동하지 않는 경우에만 검토하고, 배포 성공 여부를 사이트 반영 확인과 구분해 보고한다.
5. 프런트엔드와 백엔드 배포는 별개다. 상위 디렉터리의 `deploy.sh`는 백엔드 빌드·재기동 및 프런트 브랜치 푸시를 함께 다룰 수 있으므로 내용을 확인하지 않고 실행하지 않는다. 특히 `prod` 경로는 운영 백엔드 배포가 포함된다.

## 환경 설정과 안전 사항

- `VITE_*` 변수는 빌드 결과물에 포함되어 브라우저에 공개된다. 비밀정보를 넣지 않는다.
- 테스트 사이트는 테스트 API 주소와 테스트 전용 로그인 설정을 사용해야 한다. 테스트 배포물에 운영 API 주소가 들어가면 안 된다. 기본 API fallback에 기대지 말고 Netlify의 브랜치별 환경 설정을 확인한다.
- `VITE_TEST_LOGIN_BYPASS`를 운영 빌드에서 켜지 않는다. 테스트 우회 로그인은 접근 제어를 제공하지 않는다.
- 테스트용 API 주소, DB 및 인증 설정은 `ryu-thesaem-fastapi`와 OCI2 테스트 런타임 설정을 기준으로 다룬다. 운영 DB나 운영 API를 테스트 목적으로 수정하지 않는다.
- `.env*`, 자격증명, 사용자 데이터, 생성된 `dist/`를 검토 없이 커밋하거나 출력하지 않는다. 로컬 `.env` 파일은 저장소에 추가하지 않는다.

## 개발 명령

- 의존성 설치: `npm ci`
- 개발 서버: `npm run dev`
- TypeScript 검사 및 프로덕션 번들 생성: `npm run build`
- ESLint 검사: `npm run lint`
- 로컬 빌드 미리보기: `npm run preview`

### OCI2 실시간 테스트 화면

- OCI2에는 사용자 systemd 서비스 `ryu-cosme-vite.service`가 현재 `test` checkout을 감시하는 Vite 개발 서버를 띄운다.
- Tailscale Serve의 `/ryu-cosme/` 경로가 `127.0.0.1:5175`로 연결되므로, 파일을 저장하면 [OCI2 미리보기](http://oci2-infra.tailb32978.ts.net/ryu-cosme/)에 바로 반영된다. 같은 tailnet에 연결한 브라우저에서 열어야 한다.
- 이 미리보기는 `VITE_TEST_LOGIN_BYPASS=true`인 테스트 모드이며, Work Hub 테스트 항목은 해당 브라우저의 로컬 저장소에 저장한다. 코드가 화면에 즉시 반영되는 것과 Git 커밋·Netlify 배포는 별도 작업이다.
- 서비스 점검/재시작: `systemctl --user status ryu-cosme-vite.service` / `systemctl --user restart ryu-cosme-vite.service`.

코드 변경 후에는 변경 범위에 맞는 빌드 또는 린트 명령을 실행한다. 사용자 요청이 없는 한 검증 명령을 추가하거나 운영 배포를 수행하지 않는다. 결과를 보고할 때 로컬 빌드, 원격 푸시, Netlify 배포 완료, 실제 URL 확인을 서로 다른 사실로 구분한다.

## 변경 원칙

- 기존 컴포넌트와 훅의 역할을 유지하며, 요청된 기능에 필요한 범위만 수정한다.
- 화면 변경은 기존 CSS 구조와 라이트/다크 테마 동작을 함께 고려한다.
- API 경로·요청/응답 형식을 바꾸기 전에 `src/api/`와 백엔드 구현을 확인한다.
- Work Hub 테스트 저장소(`src/api/testWorkHubRepository.ts`)와 API 저장소(`src/api/workHubRepository.ts`)의 동작을 혼동하지 않는다.
- 관련 문서가 코드와 다르면 코드 및 실제 배포 설정을 확인해 문서를 갱신한다. 추정한 배포 상태를 확인 사실처럼 쓰지 않는다.
