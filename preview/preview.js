// 결과 화면 미리보기: 21일 가상 예측 기록(examples/forecast_21d.js)을 개인 결과 페이지처럼 그린다.
// 목표 제출 폼은 확인 코드가 없어 나오지 않는다(미리보기에서 실제로 제출되지 않게).
import { renderResults } from "../assets/recap.js";
import classRef from "../assets/class_ref.js";
import records, { FEEDBACK_DATE } from "../examples/forecast_21d.js";

renderResults(document.getElementById("out"), {
  records,
  survey: { selfRegularity: "3", expectedWeekendDelayH: 1 },
  classRef, feedbackText: null, storageKey: null, goalUntil: "12월 6일", feedbackDate: FEEDBACK_DATE, note: "가상 기록으로 만든 화면",
});
