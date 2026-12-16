// 개인정보처리방침 — 원문 docs/개인정보처리방침-초안-v2.md(215). 상호·대표·연락처·시행일은 siteInfo 단일 소스
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import SITE_INFO from '../config/siteInfo';

const H2 = ({ children }) => <h2 className="text-lg font-bold text-ink-black dark:text-white pt-2">{children}</h2>;
const H3 = ({ children }) => <p className="font-bold text-ink-black dark:text-white">{children}</p>;

function Table({ head, rows }) {
  return (
    <div className="overflow-x-auto -mx-1">
      <table className="min-w-[560px] w-full text-sm">
        <thead>
          <tr className="border-b-2 border-border dark:border-zinc-700">
            {head.map(h => <th key={h} className="text-left py-2 pr-3 font-bold align-bottom">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-border dark:border-zinc-800 align-top">
              {r.map((c, j) => <td key={j} className="py-2 pr-3 break-keep">{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Ext = ({ href, children }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="underline break-all hover:text-comic-orange">{children}</a>
);

export default function PrivacyPage() {
  const company = SITE_INFO.companyName || '(준비 중)';
  const effective = SITE_INFO.policy_effective_date || '(시행일 미정)';
  return (
    <div className="min-h-screen bg-transparent">
      <div className="max-w-3xl mx-auto px-4 py-10">
        <Link to="/" className="inline-flex items-center gap-1 text-sm font-bold text-gray-400 hover:text-comic-orange transition-colors mb-6 no-underline">
          <ArrowLeft size={16} /> 돌아가기
        </Link>
        <h1 className="text-3xl font-bold font-serif text-ink-black dark:text-white mb-8">개인정보처리방침</h1>
        <div className="prose prose-sm dark:prose-invert max-w-none space-y-5 text-gray-700 dark:text-gray-300 leading-relaxed" data-testid="privacy-body">

          <p>{company}(이하 &quot;회사&quot;)는 EziToon(ssagda.com/WEBTOON, 이하 &quot;서비스&quot;)을 운영하며, 「개인정보 보호법」 등 관련 법령에 따라 이용자의 개인정보를 보호하고 다음과 같이 처리합니다.</p>

          <H2>1. 수집하는 개인정보와 수집 방법</H2>
          <H3>가. 회원 가입·로그인 (소셜 로그인)</H3>
          <p>서비스는 이메일·비밀번호 가입 없이 네이버·카카오·구글 계정으로만 가입합니다. 로그인 시 각 서비스로부터 다음을 받습니다.</p>
          <ul>
            <li>필수: 소셜 계정 고유 식별자(provider ID), 이름 또는 별명(구글은 구글 계정 이름)</li>
            <li>선택(각 서비스에서 제공에 동의한 경우): 이메일 주소</li>
            <li>소셜 계정의 비밀번호와 로그인 토큰은 저장하지 않습니다.</li>
          </ul>
          <H3>나. 서비스 이용 중 이용자가 직접 입력·업로드하는 정보</H3>
          <ul>
            <li>작품 제작: 광고 브리프(제품·가게 이름, 설명, 전달 내용), 참고 광고 캡처 이미지, 제품 사진, 장소 사진, <strong>캐릭터 사진(얼굴이 포함될 수 있음)</strong>, 상세페이지 주소</li>
            <li>내 마케팅: 가게·제품 설명, 손님 후기 텍스트와 후기 화면 캡처, 상세페이지 주소와 그 본문, 홍보 채널 선택
              <ul><li>손님 후기에 포함된 이름·아이디는 저장 전에 자동으로 가립니다(아이디는 &quot;(아이디)&quot;, 이름은 &quot;○○님&quot;으로 바꿉니다). 가려지지 않은 부분은 이용자가 지워 주셔야 합니다.</li></ul>
            </li>
            <li>작가 프로필: 작가명, 소개, 프로필 사진(직접 올린 경우)</li>
            <li>댓글·문의: 작성 내용, 첨부 파일</li>
          </ul>
          <H3>다. 결제</H3>
          <ul>
            <li>결제는 토스페이먼츠가 처리하며, 회사는 카드번호·계좌번호를 받지 않습니다.</li>
            <li>회사가 보관하는 것: 주문번호, 결제 수단 종류, 금액, 결제 승인 키, 결제·취소 일시</li>
          </ul>
          <H3>라. 자동으로 생성·수집되는 정보</H3>
          <ul>
            <li>접속 기록: IP 주소, 접속 일시, 요청 주소(서버 로그)</li>
            <li>서비스 이용 기록: 생성 요청 내역(어떤 기능을 언제 썼는지, 사용한 패킷), AI 호출 기록(용도·모델·비용 — 입력 내용 원문은 아님)</li>
            <li>푸시 알림 구독 정보(브라우저가 발급한 구독 주소, 브라우저 정보), 알림 수신 기록</li>
            <li>로그인 유지 토큰(브라우저 저장소)</li>
          </ul>
          <H3>마. 만 14세 미만</H3>
          <p>가입 시 만 14세 이상임을 확인받으며, 14세 미만은 가입할 수 없습니다.</p>

          <H2>2. 이용 목적</H2>
          <ol>
            <li>회원 식별·로그인 유지·부정 가입 방지(탈퇴 계정 재가입 시 환영 패킷 중복 지급 방지)</li>
            <li>AI 웹툰·광고 이미지·영상·대본 생성, 마케팅 리포트 생성 (이용자가 입력한 내용을 AI 모델에 전달)</li>
            <li>패킷 충전·결제·환불·취소 처리와 그 기록 보관</li>
            <li>공개 작품(갤러리·작가 페이지·공유 링크) 표시, 댓글·구독 기능</li>
            <li>알림(브라우저 푸시, 서비스 내 알림) 전송 — 푸시는 이용자가 켠 경우에만</li>
            <li>문의 응대, 분쟁 처리</li>
            <li>서비스 품질 개선·원가 관리를 위한 통계(개인 식별이 되지 않는 형태)</li>
            <li>법령상 의무 이행</li>
          </ol>

          <H2>3. 보유·이용 기간</H2>
          <p>원칙: <strong>탈퇴 시 즉시 파기</strong>합니다. 다만 아래는 예외입니다.</p>
          <Table head={['항목', '기간', '근거']} rows={[
            ['결제·주문·패킷 충전/사용 기록', '5년', '전자상거래법(계약·대금 결제·재화 공급 기록)'],
            ['소비자 불만·분쟁 처리 기록(문의 내역·첨부)', '3년', '전자상거래법'],
            ['접속 기록(IP·일시)', '3개월', '통신비밀보호법'],
            ['탈퇴 계정의 소셜 식별자 해시값', '1년', '재가입 부정 방지 — 회사 내부 방침(복원 불가한 해시만 보관)'],
            ['백업본', '데이터베이스 최대 15일, 파일 최대 14일 후 자동 삭제', '회사 내부 방침'],
          ]} />
          <ul>
            <li>작품·입력 내용·업로드 이미지는 이용자가 삭제하면 서비스에서 즉시 보이지 않으며, 탈퇴 시 파일까지 파기합니다.</li>
            <li>마케팅 리포트는 이용자가 삭제하면 후기·설명·사진·분석 결과를 즉시 파기하고, 생성 횟수·비용 기록만 통계 목적으로 남깁니다.</li>
          </ul>

          <H2>4. 제3자 제공</H2>
          <p>회사는 이용자의 개인정보를 제3자에게 제공하지 않습니다. 다만 이용자가 <strong>작품을 공개</strong>로 설정하면 그 작품(이미지·카피·&quot;이렇게 만들었어요&quot; 요약·작가명)은 누구나 볼 수 있으며, 공개를 내리면 더 이상 보이지 않습니다. 법령에 따른 요청이 있는 경우는 예외입니다.</p>

          <H2>5. 처리 위탁</H2>
          <Table head={['수탁자', '위탁 업무', '위탁하는 정보']} rows={[
            ['토스페이먼츠', '결제 처리', '주문·결제 정보(카드 정보는 수탁자가 직접 수집)'],
            ['Amazon Web Services(서울 리전)', '서버·저장소 운영', '서비스에 저장되는 모든 정보'],
            ['네이버·카카오·구글', '소셜 로그인 인증', '로그인 요청 시 식별 정보'],
            ['브라우저 푸시 서버(Google FCM·Apple·Mozilla)', '브라우저 푸시 알림 전달', '알림 제목·본문(작가명·작품 제목 포함 가능)'],
          ]} />

          <H2>6. 국외 이전 (AI 처리·알림)</H2>
          <p>AI 생성 기능은 해외 사업자의 API를 사용합니다. 이용자가 생성을 요청할 때 아래 정보가 전송됩니다.</p>
          <Table head={['이전받는 자', '국가', '이전 항목', '목적', '이전 시점·방법', '보유 기간']} rows={[
            ['Google LLC (Gemini)', '미국',
              '브리프·대본·콘티·카피 텍스트, 제품 정보, 캐릭터 사진(얼굴이 포함될 수 있음)·제품·장소·참고 이미지, 생성 중인 컷 이미지',
              '텍스트·이미지·영상 생성, 사진 분석(캐릭터 외모·제품), 생성 이미지 검사, 웹 검색 보완',
              '생성 요청 시 API 전송', '처리 완료 후 수탁자 정책에 따름(웹 검색 보완 기능은 30일 보관)'],
            ['OpenAI, L.L.C.', '미국',
              '컷 이미지 지시문, 캐릭터 시트·제품 사진·참고 이미지, 부분 다시 그리기 시 기존 컷 이미지',
              '제품 컷·실사 캐릭터 컷·상세페이지 이미지 생성, 부분 다시 그리기',
              '생성 요청 시 API 전송', '처리 완료 후 수탁자 정책에 따름(남용 감시 최대 30일)'],
            ['Anthropic, PBC (Claude)', '미국',
              '참고 광고 캡처 이미지, 가게·제품 설명과 사진, 손님 후기 텍스트·후기 캡처 이미지, 상세페이지 본문',
              '참고 광고 브리프 읽기, 마케팅 리포트·후기 웹툰 대본 생성',
              '생성 요청 시 API 전송', '처리 완료 후 수탁자 정책에 따름'],
            ['Google LLC (Firebase Cloud Messaging)', '미국',
              '알림 제목·본문(작가명·작품 제목 포함 가능), 브라우저 구독 주소',
              '브라우저 푸시 알림 전달', '알림 발송 시', '전달 후 수탁자 정책에 따름'],
          ]} />
          <ul>
            <li>회사는 모델 학습에 이용자 데이터가 쓰이지 않는 API 약관(유료 API)을 적용하는 사업자만 사용합니다.
              <ul>
                <li>Google: <Ext href="https://aistudio.google.com/docs/terms">aistudio.google.com/docs/terms</Ext></li>
                <li>OpenAI: <Ext href="https://openai.com/enterprise-privacy/">openai.com/enterprise-privacy</Ext></li>
                <li>Anthropic: <Ext href="https://www.anthropic.com/legal/commercial-terms">anthropic.com/legal/commercial-terms</Ext></li>
              </ul>
            </li>
            <li>이용자는 국외 이전을 원하지 않을 경우 생성 기능을 사용하지 않을 수 있으나, 그 경우 서비스의 핵심 기능을 이용할 수 없습니다.</li>
          </ul>

          <H2>7. 파기 절차와 방법</H2>
          <ul>
            <li>보유 기간이 끝나거나 목적이 달성되면 지체 없이 파기합니다.</li>
            <li>전자 파일은 복구할 수 없는 방법으로 삭제하고, 데이터베이스 기록은 식별 정보를 지우거나 익명 처리합니다.</li>
            <li>탈퇴 시: 작품·입력 내용·업로드 파일·마케팅 리포트·프로필·푸시 구독·알림·구독/차단 관계를 즉시 파기하고, 회원 정보는 식별할 수 없게 익명 처리합니다. 댓글은 내용만 남고 작성자는 &quot;탈퇴한 사용자&quot;로 표시됩니다(원치 않으면 탈퇴 전에 직접 삭제).</li>
            <li>남은 패킷은 탈퇴와 함께 소멸합니다. 유료 충전분 환불은 탈퇴 전 문의로 처리합니다(<Link to="/terms" className="underline hover:text-comic-orange">이용약관</Link> 제11조).</li>
          </ul>

          <H2>8. 이용자의 권리</H2>
          <ul>
            <li>언제든지 자신의 개인정보를 열람·정정·삭제할 수 있고, 처리 정지를 요구할 수 있습니다.</li>
            <li>회원 탈퇴: <strong>설정 → 회원 탈퇴</strong> 메뉴에서 직접 할 수 있습니다. 소셜 계정 쪽 연결 해제는 네이버·카카오·구글 각 서비스의 연결 관리에서 할 수 있습니다.</li>
            <li>만 14세 미만 아동의 법정대리인은 아동의 개인정보에 대해 위 권리를 행사할 수 있습니다.</li>
            <li>요청은 아래 책임자 연락처로 하실 수 있으며, 회사는 지체 없이 조치합니다.</li>
            <li>권리를 침해하는 공개 작품은 로그인하지 않아도 페이지 하단 연락처(이메일·전화)로 신고할 수 있습니다.</li>
          </ul>

          <H2>9. 안전성 확보 조치</H2>
          <ul>
            <li>전송 구간 암호화(HTTPS), 서버 접근 통제(키 기반 접속, 최소 인원), 비밀번호를 저장하지 않는 소셜 로그인 구조</li>
            <li>손님 후기 등 타인 정보가 섞일 수 있는 입력은 저장 전 자동 마스킹</li>
            <li>정기 백업과 백업 자동 삭제, 접근 기록 보관</li>
            <li>결제 정보는 결제대행사가 처리하며 회사 서버에 카드 정보를 두지 않음</li>
          </ul>

          <H2>10. 쿠키·브라우저 저장소</H2>
          <ul>
            <li>로그인 유지를 위해 브라우저 저장소에 로그인 토큰을 저장합니다(유효 7일). 로그아웃하면 삭제됩니다.</li>
            <li>푸시 알림을 켜면 브라우저가 발급한 구독 정보를 저장하며, 알림을 끄거나 로그아웃하면 삭제됩니다.</li>
            <li>화면 설정값(테마 등)을 브라우저 저장소에 저장합니다.</li>
            <li>광고·추적 목적의 쿠키와 분석 도구는 사용하지 않습니다.</li>
          </ul>

          <H2>11. 개인정보 보호책임자</H2>
          <ul data-testid="privacy-officer">
            <li>책임자: {SITE_INFO.ceo || '(준비 중)'} (대표)</li>
            <li>이메일: {SITE_INFO.email || '(준비 중)'}</li>
            <li>전화: {SITE_INFO.phone || '(준비 중)'}</li>
            <li>기타 신고·상담: 개인정보침해신고센터(118), 개인정보분쟁조정위원회(1833-6972), 경찰청 사이버수사국(182)</li>
          </ul>

          <H2>12. 고지</H2>
          <ul>
            <li>이 방침은 <span data-testid="privacy-effective">{effective}</span>부터 적용됩니다. 내용이 바뀌면 시행 7일 전(이용자 권리에 중요한 변경은 30일 전)부터 서비스 공지로 알립니다.</li>
            <li>이전 버전: 없음(최초)</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
