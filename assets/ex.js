// 예시 결과 페이지(/ex/). 기록과 다른 참가자 값은 모두 가상이다. 실제 학생 기록은 쓰지 않는다.
import { renderResults } from "./recap.js";
import classRef from "./class_ref.js";

const records = [
  {"date":"2026-11-10","bed":"00:34","wake":"06:56"},
  {"date":"2026-11-11","bed":"00:21","wake":"07:11"},
  {"date":"2026-11-12","bed":"00:20","wake":"06:44"},
  {"date":"2026-11-13","bed":"23:35","wake":"06:57"},
  {"date":"2026-11-14","bed":"01:33","wake":"08:17"},
  {"date":"2026-11-15","bed":"00:35","wake":"07:18"},
  {"date":"2026-11-16","bed":"00:19","wake":"06:29"},
  {"date":"2026-11-17","bed":"00:23","wake":"06:44"},
  {"date":"2026-11-18","bed":"00:35","wake":"06:42"},
  {"date":"2026-11-19","bed":"23:29","wake":"06:51"},
  {"date":"2026-11-20","bed":"23:59","wake":"06:51"},
  {"date":"2026-11-21","bed":"02:20","wake":"08:43"},
  {"date":"2026-11-22","bed":"01:20","wake":"08:40"},
  {"date":"2026-11-23","bed":"01:45","wake":"06:40"},
  {"date":"2026-11-24","bed":"00:35","wake":"06:41"},
  {"date":"2026-11-25","bed":"01:11","wake":"06:37"},
  {"date":"2026-11-26","bed":"00:39","wake":"07:15"},
  {"date":"2026-11-27","bed":"00:24","wake":"06:45"},
  {"date":"2026-11-28","bed":"01:22","wake":"07:43"},
  {"date":"2026-11-29","bed":"01:20","wake":"08:40"},
  {"date":"2026-11-30","bed":"00:05","wake":"06:38"},
];

renderResults(document.getElementById("out"), {
  records, survey: { selfRegularity: "3", expectedWeekendDelayH: 1 }, classRef,
  feedbackText: null, storageKey: null, goalUntil: null, feedbackDate: "2026-11-23", note: "가상 기록으로 만든 화면",
});
