import type { Metadata } from "next";
import p from "./privacy.module.css";

export const metadata: Metadata = { title: "개인정보 처리방침 — SCOUT.AI", description: "ARENA 로그인과 게임 기록에 쓰는 개인정보" };
const ROWS: [string, string, string][] = [["로그인 정보", "Google: 이메일, 이름, 프로필 사진 주소, 계정 번호 / 카카오: 닉네임, 계정 번호", "본인 확인, 기록 보관"], ["닉네임", "가입할 때 직접 정한 이름", "다른 이용자에게 표시"], ["게임 기록", "보유 카드, 코인, 경기 결과, TONIGHT PACK 선택과 결과, 이용한 날짜", "기록 유지, 서비스 운영 통계"]];
/** 연락처(PRIVACY_CONTACT)가 없으면 로그인 기능도 켜지지 않는다(lib/account/types config). */
export default function Page() {
  return (
    <main className={p.doc}><a href="/arena">‹ ARENA</a><h1>개인정보 처리방침</h1><p>SCOUT.AI의 ARENA에 로그인한 이용자에게 적용. 로그인하지 않으면 기록은 이용자의 브라우저에만 남으며 서버로 보내지 않음</p>
      <h2>수집 항목과 목적</h2><table><thead><tr><th>구분</th><th>항목</th><th>목적</th></tr></thead><tbody>{ROWS.map((r) => <tr key={r[0]}>{r.map((x, i) => (i ? <td key={i}>{x}</td> : <th key={i} scope="row">{x}</th>))}</tr>)}</tbody></table><p>비밀번호, 전화번호, 결제 정보는 받지 않음</p>
      <h2>보관 기간</h2><p>탈퇴할 때까지. ARENA의 계정 창에서 삭제하면 로그인 정보와 게임 기록을 바로 삭제</p>
      <h2>처리를 맡긴 곳</h2><ul><li>Supabase — 로그인과 기록 저장</li><li>Vercel — 웹사이트와 요청 처리</li></ul><p>두 회사 모두 해외 사업자. 그 밖의 제3자에게 제공하지 않으며 광고에 쓰지 않음</p>
      <h2>만 14세 미만</h2><p>가입을 받지 않음. 로그인 없이 이용 가능</p>
      <h2>이용자의 권리</h2><p>자신의 정보 확인·수정·삭제·처리 정지를 언제든 요청 가능. 닉네임 변경과 계정 삭제는 계정 창에서 직접 가능</p>
      <h2>브라우저 저장소</h2><p>로그인 유지와 비로그인 기록 보관에 사용. 브라우저 설정에서 삭제 가능</p>
      <h2>문의</h2><p>{process.env.PRIVACY_CONTACT || "로그인 기능 준비 중"}</p><small>시행일 {process.env.PRIVACY_DATE || "로그인 공개일"}</small></main>
  );
}
