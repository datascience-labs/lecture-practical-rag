# 주택금융 RAG 실습 — 강의·퀴즈 웹

한국주택금융공사 8시간 RAG 실습 과정의 강의 자료 겸 실습 웹사이트입니다 (정적 파일, 서버 코드 없음).
문서는 강의용 가상 데이터입니다. 화면의 검색 결과와 답변은 미리 실행한 결과입니다.

## 수업 자료

- [공개 강의 웹](https://hf-rag-lecture.datasciencel-8875.chatgpt.site/)
- [가로형 강의 PDF](quiz/hf-rag-course-landscape.pdf)
- [Colab 통합 노트북](../course/colab_upload/hf_rag.ipynb)
- [Colab 실습용 코드와 데이터](../course/colab_upload/hf-rag-course.zip)
- [강의 표지 원본](assets/표지.png)

## 실행

`course.json`을 읽어야 하므로 `index.html`을 더블클릭하지 말고 로컬 서버로 엽니다 (Python 필요).

- Windows: `실행.bat` 더블클릭
- 그 외: 이 폴더에서 `python -m http.server 8765 --bind 127.0.0.1` 후 http://127.0.0.1:8765/quiz/index.html

## 구성

| 파일 | 내용 |
|---|---|
| `quiz/index.html`, `app.js`, `core.mjs`, `labs.mjs`, `style.css` | 화면 · 슬라이드 넘김 · 채점 · 실습 |
| `quiz/course.json` | 8단계 강의 본문 · 퀴즈 · 실측 결과 (빌드 산출물) |
| `quiz/images/`, `quiz/img/` | 강의 그림 |

진도는 각 브라우저에 저장됩니다. 수업 안내의 **Colab 열기**에서 공유 노트북을 열고 **파일 → Drive에 사본 저장 → 사본에서 모두 실행** 순서로 진행하세요. 실습 안내가 나오면 사본의 목차에서 해당 Part와 소제목을 찾으면 됩니다.
