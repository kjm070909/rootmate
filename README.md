# 오늘 한바퀴 (Walking Route Planner)

React + Vite 기반으로 만든 카카오맵 동선 최적화 웹앱입니다. 사용자가 여러 장소를 추가하면 현재 위치를 기준으로 추천 방문 순서를 계산하고, 각 구간별 카카오맵 길안내 링크를 열 수 있습니다.

## 핵심 기능

- 키워드 검색으로 장소 추가
- 지도 클릭으로 커스텀 장소 추가
- 직접 정한 출발지 기준 방문 순서 최적화 (검색 결과, 담은 장소, 현재 위치 중 선택)
- 총 예상 이동 거리와 도보 시간 표시
- 각 구간별 카카오맵 길안내 링크 제공
- 방문 완료 체크 시 남은 장소만으로 경로 재계산
- 장소 목록 자동 저장 (브라우저 `localStorage`)
- 링크로 코스 공유: 받은 사람이 같은 순서로 걷거나, 장소를 빼고 더해 내 코스로 수정
- 카카오 로그인과 닉네임 설정 (Supabase 설정 필요)
- 코스에 이름을 붙여 저장하고 나중에 다시 열기 (로그인하면 계정, 아니면 브라우저 `localStorage`)
- 코스 게시판: 저장한 코스를 공개하고, 다른 사람이 올린 코스를 찾아 가져오기 (Supabase 설정 필요)

## 실행 방법

1. 프로젝트 루트에 `.env` 파일을 만들고 아래 값을 넣습니다.

```bash
VITE_KAKAO_MAP_APP_KEY=YOUR_KAKAO_JAVASCRIPT_KEY
```

2. 개발 서버를 실행합니다.

```bash
npm run dev
```

## 카카오 로그인과 코스 게시판 설정 (선택)

설정하지 않아도 나머지 기능은 그대로 동작하고, 배포된 화면에는 로그인과 게시판이 나오지 않습니다.

### 1. Supabase 프로젝트

1. [Supabase](https://supabase.com)에서 프로젝트를 만듭니다.
2. SQL Editor에 `supabase/schema.sql` 전체를 붙여넣고 한 번 실행합니다.
3. Authentication의 URL Configuration에서 Redirect URLs에 아래 두 주소를 추가하고, Site URL은 배포 주소로 바꿉니다.
   - `http://localhost:5173/rootmate/`
   - `https://kjm070909.github.io/rootmate/`

### 2. 카카오 디벨로퍼스

지도에 쓰는 앱을 그대로 사용합니다. 메뉴 위치는 콘솔 개편에 따라 다를 수 있습니다.

1. 카카오 로그인을 활성화합니다.
2. 카카오 로그인 Redirect URI에 `https://YOUR_PROJECT.supabase.co/auth/v1/callback`을 등록합니다.
3. 동의항목에서 닉네임(`profile_nickname`)을 사용하도록 설정합니다. 이메일과 프로필 사진은 필요 없습니다.
4. REST API 키를 확인하고, 카카오 로그인용 클라이언트 시크릿을 발급해 활성화합니다.

### 3. Supabase에 카카오 연결

1. Authentication의 로그인 제공자 목록에서 Kakao를 켭니다.
2. REST API 키와 클라이언트 시크릿을 입력합니다. 시크릿은 여기에만 넣고 `.env`나 코드에는 넣지 마세요.
3. 이메일 없는 사용자를 허용하는 옵션(Allow users without an email)을 켭니다. 켜지 않으면 로그인이 실패합니다.
4. Email 로그인은 쓰지 않으므로 끕니다.

### 4. 앱 환경 변수

Supabase 프로젝트 설정에서 Project URL과 공개용 키(`anon` 또는 `publishable`)를 확인해 `.env`에 추가합니다. `service_role`이나 `secret` 키는 절대 넣지 마세요.

```bash
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_KEY
```

개발 서버를 다시 시작합니다. 배포할 때는 `.env`를 채운 뒤 `npm run deploy`를 실행합니다.

부적절한 코스는 Supabase Table Editor의 `courses` 테이블에서 지웁니다. 사용자는 앱에서 직접 회원 탈퇴할 수 있고, 관리자가 Authentication의 Users에서 지워도 닉네임과 코스가 함께 삭제됩니다. 이전 버전의 `schema.sql`을 이미 실행했다면 파일 끝의 회원 탈퇴 부분만 추가로 실행합니다.

## 구현 메모

- 경로 최적화는 프런트엔드에서 `nearest neighbor + 2-opt` 방식으로 계산합니다.
- 추천 순서는 실제 도보 이동시간 기준입니다. 도보 시간과 경로는 [FOSSGIS OSRM](https://routing.openstreetmap.de/about.html) 도보 서버(OpenStreetMap 데이터)에서 받습니다.
- 실제 도로 길안내는 카카오맵 링크로 연결합니다.

## 다음 확장 아이디어

- 카카오 Mobility 길찾기 API를 붙여 실제 도로 기준 시간 최적화
- 드래그로 방문 순서 수동 조정
