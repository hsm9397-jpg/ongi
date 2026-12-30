// 지점·베드·담당자 설정. 지점이나 선생님이 바뀌면 이 파일만 고치면 됩니다.
// 캘린더 ID와 노션 DB ID는 비밀값이 아니지만 개인 이메일이 들어가므로 환경변수로 넣습니다.

export type Trainer = {
  id: string;
  name: string;
  /** 구글 캘린더 ID를 담은 환경변수 이름 */
  calendarEnv: string;
  /** 선생님이 직접 일정을 잡음: 사이트 예약을 받지 않고 '직접 문의' 안내만 띄운다 */
  selfBook?: boolean;
  /** 선생님별 근무 요일·시간: 요일(0=일 ~ 6=토) → [첫 타임, 마지막 타임 시작]. 적힌 요일만 근무. 없으면 지점 시간대 */
  week?: Partial<Record<number, [number, number]>>;
  /** 30이면 30분 단위로 예약을 받음 (10:00, 10:30, …). 시간은 10.5 = 10:30 처럼 소수로 다룸 (2026-12-02 대표: 송효재) */
  stepMinutes?: 30 | 60;
  /** 공휴일 휴무 (HOLIDAYS 날짜에는 예약을 받지 않음) */
  holidaysOff?: boolean;
  /** 회원 예약 일정 제목 뒤에 붙일 말 (예: " 근막" → "김온기 근막") */
  memberSuffix?: string;
  /** 회원 예약 일정 색 (구글 캘린더 colorId: 5=노랑(바나나)) */
  memberColor?: string;
  /** PT 회원(매출 현황 최근 등록이 PT)일 때 제목 뒤 말·색. 없으면 memberSuffix/memberColor */
  ptSuffix?: string;
  ptColor?: string;
  /** 여성 고객만 받는 선생님 (2026-12-30 대표: 황사라·김나영·이정민). 네이버 "남성" 첫 방문은 이 선생님에게 배정 안 함 */
  femaleOnly?: boolean;
};

export type Branch = {
  id: string;
  name: string;
  short: string;
  beds: number;
  womenOnly?: boolean;
  /** 고객 예약 화면에 노출할지 (오픈 예정 지점은 false) */
  open: boolean;
  /** 지점 목록 칩에서는 숨김 (PT 상담처럼 별도 버튼으로 들어가는 예약) */
  hidden?: boolean;
  /** 이 '지점'으로 받는 예약 종류. 기본은 체험·회원, PT 상담 전용이면 "pt" */
  only?: "pt";
  /** 온라인 예약을 받을지 (false면 지점 안내만 보이고 날짜 선택이 막힘) */
  bookable?: boolean;
  /** 신규 체험만 막기 (기존 회원 예약은 그대로 받음) */
  trialClosed?: boolean;
  /** 지점을 눌렀을 때 보이는 소개 문구 */
  desc: string;
  /** 지점 아래 안내 한 줄 (예: 예약 불가 사유) */
  notice?: string;
  /** 주소. 비워 두면 위치 보기 버튼이 숨겨집니다 */
  address?: string;
  /** 지도 검색용 주소 (층·호수 제외한 도로명) */
  mapQuery?: string;
  /** 첫 방문 체험은 네이버 예약으로 받는다 (플레이스 순위 유지, 2026-11-06 결정) */
  naverTrial?: string;
  /** PT 상담·평가 네이버 예약 링크 */
  naverPt?: string;
  /** 예약 화면 장소 칸에 바로 보여줄 사진 */
  photos?: string[];
  /** 지도 핀 위치 (구글 지도 plus code에서 변환) */
  lat?: number;
  lng?: number;
  trainers: Trainer[];
  /** 노션 회원 DB ID를 담은 환경변수 이름 (쉼표로 여러 개 가능) */
  memberDbEnv: string;
  /** 첫 타임 시작 시각, 마지막 타임 시작 시각 (24시간제) */
  firstHour: number;
  lastHour: number;
  /** 정해진 시간만 열 때 (예: PT 상담 9~12시, 17~20시) */
  hours?: number[];
  /** 대기 예약만 받는 지점 (체험 누르면 안내 팝업) */
  waitlist?: boolean;
  /** 네이버 스마트플레이스 알림 제목에 들어가는 업체 이름 (일부만 적어도 됨). 네이버 예약 자동 등록에서 지점 구분용 */
  naverStore?: string[];
};

/** 공휴일(대체공휴일 포함). 매년 말에 다음 해를 추가해 주세요. */
export const HOLIDAYS = new Set([
  // 2026
  "2026-12-25",
  // 2027
  "2027-01-01", "2027-02-06", "2027-02-07", "2027-02-08", "2027-02-09", "2027-03-01", "2027-05-05", "2027-05-13",
  "2027-06-06", "2027-08-15", "2027-08-16", "2027-09-14", "2027-09-15", "2027-09-16", "2027-10-03", "2027-10-04",
  "2027-10-09", "2027-10-11", "2027-12-25", "2027-12-27",
]);

/** 이 선생님이 그날('YYYY-MM-DD') 예약을 받는 시작 시각들 */
export function trainerHoursOn(b: Branch, t: Trainer, date: string): number[] {
  // 2026-12-17 대표: 공휴일은 전 지점·전 선생님 기본 휴무 (오픈 일정으로만 예외)
  if (HOLIDAYS.has(date)) return [];
  // 2026-12-17 대표: 일요일도 전 지점 기본 휴무 (오픈 일정으로만 예외)
  if (new Date(`${date}T00:00:00Z`).getUTCDay() === 0) return [];
  const base = !t.week ? hoursOf(b) : (() => {
    const w = t.week[new Date(`${date}T00:00:00Z`).getUTCDay()];
    return w ? Array.from({ length: w[1] - w[0] + 1 }, (_, i) => w[0] + i) : [];
  })();
  if (t.stepMinutes !== 30 || !base.length) return base;
  const last = base[base.length - 1];
  return base.flatMap((h) => (h < last ? [h, h + 0.5] : [h]));
}

/** 10 → "10:00", 10.5 → "10:30" */
export const fmtHour = (h: number) => `${Math.floor(h)}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;
/** 예약 시각으로 쓸 수 있는 값인지: 0~23시, 정시 또는 30분 */
export const validHour = (h: number) => Number.isFinite(h) && h >= 0 && h <= 23.5 && Number.isInteger(h * 2);

/** 이 지점이 예약을 받는 시작 시각들 */
export const hoursOf = (b: Branch): number[] =>
  b.hours ?? Array.from({ length: b.lastHour - b.firstHour + 1 }, (_, i) => b.firstHour + i);

export const BRANCHES: Branch[] = [
  {
    naverStore: ["온기PT&근막이완", "온기 PT&근막이완"], // 스마트플레이스 업체명 (2026-12-30 대표)
    id: "main",
    waitlist: true,
    desc: "잠원동 1호점으로 PT 진행 및 1인용 근막이완 공간이 구비되어 있습니다.",
    trialClosed: true,
    notice: "현재 신규 예약은 불가합니다.",
    address: "서울시 서초구 신반포로33길 62 한신로얄상가 2층",
    mapQuery: "서울 서초구 신반포로33길 62",
    lat: 37.513587,
    lng: 127.009328,
    naverTrial: "https://m.booking.naver.com/booking/13/bizes/1538431/items/7200334",
    name: "온기 PT&근막이완 (잠원동 1호점)",
    short: "온기 PT&근막이완 (잠원동 1호점)",
    beds: 1,
    open: true,
    trainers: [
      {
        id: "hsm",
        name: "현승민",
        calendarEnv: "CAL_HYUNSEUNGMIN",
        // 평일 7~20시 타임(시작 기준), 토·일·공휴일 휴무 (2026-11-09 대표, 토요일은 사이트 예약 닫음)
        week: { 1: [7, 20], 2: [7, 20], 3: [7, 20], 4: [7, 20], 5: [7, 20] },
        holidaysOff: true,
        // 회원 예약은 "이름 근막", 노란색(바나나) 일정으로 (2026-11-10 대표)
        memberSuffix: " 근막",
        memberColor: "5",
        // PT 회원은 "이름 PT", 파란색(블루베리)
        ptSuffix: " PT",
        ptColor: "9",
      },
    ],
    memberDbEnv: "NOTION_MEMBER_DB_MAIN",
    firstHour: 10,
    lastHour: 20,
  },
  {
    naverStore: ["온기 근막이완"], // 스마트플레이스 업체명 (2026-12-30 대표)
    id: "priv",
    waitlist: true,
    desc: "오로지 1인을 위한 프라이빗룸으로 가장 아늑한 지점입니다.",
    address: "서울시 서초구 신반포로33길 62 한신로얄상가 지하 1층",
    mapQuery: "서울 서초구 신반포로33길 62",
    lat: 37.513587,
    lng: 127.009328,
    naverTrial: "https://m.booking.naver.com/booking/13/bizes/1646425/items/7655040",
    name: "온기 근막이완 (잠원동 2호점)",
    short: "온기 근막이완 (잠원동 2호점)",
    beds: 1,
    open: true,
    // 배태성 (2026-11-10 대표, 시작 기준): 평일 8~20시, 토 8~17시 타임, 일 휴무
    trainers: [{ id: "bts", name: "배태성", calendarEnv: "CAL_BAETAESEONG", week: { 1: [8, 20], 2: [8, 20], 3: [8, 20], 4: [8, 20], 5: [8, 20], 6: [8, 17] } }],
    memberDbEnv: "NOTION_MEMBER_DB_PRIV",
    firstHour: 10,
    lastHour: 20,
  },
  {
    naverStore: ["온기 근막이완 신반포스퀘어점", "신반포스퀘어"], // 스마트플레이스 업체명 (2026-12-30 대표)
    id: "sbp",
    // 2026-12-12 대표: 신반포스퀘어 대기 예약 해제
    desc: "여성 전용 지점으로 분리된 2룸으로 룸 간의 독립성을 유지하였습니다.",
    address: "서울시 서초구 잠원로8길 25 신반포스퀘어 2층 213-1호",
    mapQuery: "서울 서초구 잠원로8길 25",
    lat: 37.514363,
    lng: 127.011641,
    naverTrial: "https://m.booking.naver.com/booking/13/bizes/1727252/items/8012950",
    name: "신반포스퀘어점",
    short: "신반포스퀘어점",
    beds: 2,
    womenOnly: true,
    open: true,
    trainers: [
      // 황사라 (2026-11-10 대표, 시작 기준): 평일 10~21시, 토 8~15시 타임, 일 휴무
      { femaleOnly: true, id: "hsr", name: "황사라", calendarEnv: "CAL_HWANGSARA", week: { 1: [10, 20], 2: [10, 20], 3: [10, 20], 4: [10, 20], 5: [10, 20], 6: [8, 15] } },
      {
        femaleOnly: true, id: "kny",
        name: "김나영",
        calendarEnv: "CAL_KIMNAYOUNG",
        // 월~금 10~21시(마지막 타임 20시), 토 9~15시(마지막 타임 14시), 일 휴무 (2026-11-09 대표)
        week: { 1: [10, 20], 2: [10, 20], 3: [10, 20], 4: [10, 20], 5: [10, 20], 6: [9, 14] },
      },
    ],
    memberDbEnv: "NOTION_MEMBER_DB_SBP",
    firstHour: 10,
    lastHour: 20,
  },
  {
    naverStore: ["온기 근막이완 선릉점", "선릉점"], // 스마트플레이스 업체명 (2026-12-30 대표)
    id: "sl",
    desc: "가장 큰 지점으로 독립적으로 분리된 3룸을 갖췄으며, 각 룸은 분리되어 독립성을 가집니다. 여러 명이 동시 진행 가능합니다.",
    address: "서울시 강남구 선릉로86길 31 롯데골드로즈2차 4층 403호",
    mapQuery: "서울 강남구 선릉로86길 31",
    lat: 37.504162,
    lng: 127.052109,
    naverTrial: "https://booking.naver.com/booking/5/bizes/1804650", // 2026-12-18 대표: 날짜선택형 새 예약 (이전 bizes/1759220/items/8143892)
    name: "선릉점",
    short: "선릉점",
    beds: 3,
    open: true,
    trainers: [
      // 송효재 (2026-11-10 대표, 시작 기준): 월화수금 10~20시, 목 10~12시, 토 10~15시 타임, 일 휴무
      { id: "shj", name: "송효재", calendarEnv: "CAL_SONGHYOJAE", stepMinutes: 30, week: { 1: [10, 20], 2: [10, 20], 3: [10, 20], 4: [10, 12], 5: [10, 20], 6: [10, 15] } },
      { femaleOnly: true, id: "ljm", name: "이정민", calendarEnv: "CAL_LEEJUNGMIN", week: { 1: [10, 20], 2: [10, 20], 3: [10, 20], 4: [10, 20], 5: [10, 20], 6: [9, 15] } }, // 2026-12-19 대표: 직접 예약(selfBook) 해제, 평일 10~20시·토 9~15시 시작
      { id: "hjs", name: "허재성", calendarEnv: "CAL_HEOJAESEONG", week: { 1: [10, 21], 2: [10, 21], 3: [10, 21], 4: [10, 21], 5: [10, 21], 6: [10, 20] } },
    ],
    memberDbEnv: "NOTION_MEMBER_DB_SL",
    firstHour: 10,
    lastHour: 20,
  },
  {
    id: "pt",
    desc: "운동 목적이나 몸 상태에 따라 필요한 체성분, 근력, 가동성, 기능 테스트를 진행하고 운동의 방향을 설정하는 시간입니다. 여성 트레이너가 진행합니다.",
    address: "서울시 서초구 신반포로33길 62 한신로얄상가 2층",
    mapQuery: "서울 서초구 신반포로33길 62",
    lat: 37.513587,
    lng: 127.009328,
    name: "온기 PT&근막이완 · PT 상담·평가",
    short: "온기 PT&근막이완 (잠원동 1호점)",
    beds: 1,
    open: true,
    hidden: true,
    only: "pt",
    naverPt: "https://m.booking.naver.com/booking/13/bizes/1538431/items/7200124",
    photos: ["/branches/pt/1.webp", "/branches/pt/2.webp", "/branches/pt/3.webp", "/branches/pt/4.webp"],
    trainers: [{ id: "kjh", name: "김정화", calendarEnv: "CAL_KIMJUNGHWA" }],
    memberDbEnv: "NOTION_MEMBER_DB_PT",
    firstHour: 9,
    lastHour: 20,
    hours: [9, 10, 11, 12, 17, 18, 19, 20],
  },
  {
    id: "cd",
    desc: "오픈 예정입니다.",
    name: "청담점",
    short: "청담점",
    beds: 2,
    open: false,
    trainers: [],
    memberDbEnv: "NOTION_MEMBER_DB_CD",
    firstHour: 10,
    lastHour: 20,
  },
];

export const BOOKING = {
  /** 한 타임 진행 시간(분) */
  sessionMinutes: 50,
  /** 캘린더에 잡히는 길이(분): 정시 1시간 한 칸 */
  calendarMinutes: 60,
  /** 오늘부터 며칠 앞까지 예약을 열지 */
  daysAhead: 30,
  /** 기존 회원은 2주 앞까지만 예약 (2026-11-06 대표 요청) */
  memberDaysAhead: 15, // 오늘 + 내일부터 2주 (2026-11-16 대표 요청)
  /** 지금부터 최소 몇 시간 뒤 타임부터 예약 가능 */
  minLeadHours: 3,
  /** 예약 시작 몇 시간 전까지 고객이 직접 변경·취소할 수 있는지 */
  changeCutoffHours: 24,
  /** 기존 회원 시간 변경 규칙 (2026-11-09 대표 요청): 예약 2시간 전부터 변경 불가, 2시간 이내 타임으로 변경 불가, 같은 날 변경은 1번만 */
  memberChangeCutoffHours: 2,
  memberChangeLeadHours: 2,
  /** 체험 안내 문구 */
  trialPriceText: "7.7만원 (30% 할인 · 부가세 포함)",
  /** 이 단어가 들어간 종일 일정은 그날 전체를 막습니다 */
  dayOffKeywords: ["휴무", "휴가", "OFF", "off", "오프"],
};

export function getBranch(id: string): Branch | undefined {
  return BRANCHES.find((b) => b.id === id);
}

export function calendarIdOf(t: Trainer): string | undefined {
  if (process.env.DEMO_MODE === "1") return `demo-${t.id}`;
  const v = process.env[t.calendarEnv];
  return v && v.trim() ? v.trim() : undefined;
}

/** 알림 문자를 받을 선생님 번호 (환경변수 PHONE_이름, 예: PHONE_HYUNSEUNGMIN) */
export function phoneOf(t: Trainer): string | undefined {
  const v = process.env[t.calendarEnv.replace(/^CAL_/, "PHONE_")];
  return v && v.replace(/\D/g, "").length >= 10 ? v.replace(/\D/g, "") : undefined;
}

export function memberDbIdsOf(b: Branch): string[] {
  if (process.env.DEMO_MODE === "1") return b.id === "sbp" ? ["demo"] : [];
  return (process.env[b.memberDbEnv] || "")
    .split(",")
    .map((s) => s.trim().replace(/-/g, ""))
    .filter(Boolean);
}

/** 브라우저로 보내도 되는 공개 정보만 */
export function publicBranches() {
  return BRANCHES.filter((b) => b.open).map((b) => ({
    id: b.id,
    name: b.name,
    short: b.short,
    womenOnly: !!b.womenOnly,
    hidden: !!b.hidden,
    only: b.only,
    bookable: b.bookable !== false,
    trialClosed: !!b.trialClosed,
    desc: b.desc,
    notice: b.notice ?? "",
    address: b.address ?? "",
    mapQuery: b.mapQuery ?? b.address ?? "",
    naverTrial: b.naverTrial ?? "",
    naverPt: b.naverPt ?? "",
    photos: b.photos ?? [],
    waitlist: !!b.waitlist,
    lat: b.lat ?? 0,
    lng: b.lng ?? 0,
    trainers: b.trainers.map((t) => ({ id: t.id, name: t.name, selfBook: !!t.selfBook })),
  }));
}
