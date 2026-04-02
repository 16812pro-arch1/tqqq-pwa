# TQQQ 설치형 PWA + 장중가 프록시 구조

이 패키지는 아래 구조로 구성되어 있습니다.

- `index.html`: 설치형 PWA 프런트엔드
- `manifest.webmanifest`: 앱 아이콘/이름/테마 설정
- `sw.js`: 오프라인 캐시 및 런타임 캐시
- `api/quote.js`: 장중가 프록시
- `api/history.js`: 최근 1년 일봉 프록시
- `api/health.js`: 환경설정 점검용
- `vercel.json`: Vercel 배포 설정

## 핵심 동작

- 차트는 최근 1년 일봉 유지
- 상단 현재가 / 평가금액 / 평가손익은 장중가 우선 반영
- 장중가 실패 시 최근 종가로 자동 fallback
- 기본 포지션은 `2025-10-01 / $33.4 / 2,970주`
- 매매내역과 환율은 `localStorage`에 저장

## 권장 배포 방식: Vercel

1. Finnhub API 키 발급
   - `FINNHUB_API_KEY` 환경변수에 저장
2. 이 폴더를 GitHub에 올리거나 Vercel에 업로드
3. Vercel 프로젝트에서 환경변수 추가
4. 배포 후 HTTPS 주소 접속
5. 모바일 브라우저에서 "홈 화면에 추가" 또는 "앱 설치"

## 환경변수

- `FINNHUB_API_KEY`: 장중가 + 1년 일봉 1차 소스

Finnhub 키가 없거나 호출이 실패하면:
- `api/history.js`는 Stooq 일봉 CSV로 fallback
- `api/quote.js`는 Stooq quote로 fallback 시도
- 프런트는 그래도 실패하면 내장 데이터/종가 기준으로 fallback

## 로컬 테스트

정적 파일만 여는 `file://`, `content://` 방식이 아니라 HTTP 서버로 열어야 설치성/서비스워커 동작을 확인할 수 있습니다.

간단한 테스트 예시:

```bash
python -m http.server 8080
```

단, 로컬 정적 서버만으로는 `/api/*`가 없기 때문에 장중가/일봉 프록시는 동작하지 않습니다.
실제 확인은 `vercel dev` 또는 Vercel 배포 주소에서 하는 것이 좋습니다.

## 확인용 엔드포인트

- `/api/health`
- `/api/quote?symbol=TQQQ`
- `/api/history?symbol=TQQQ&range=1y`

## 참고

서비스워커가 켜져 있으면 브라우저 캐시 때문에 이전 버전이 남을 수 있습니다.
이 경우 앱 삭제 후 재설치하거나, 브라우저 사이트 데이터 삭제 후 다시 열면 됩니다.
