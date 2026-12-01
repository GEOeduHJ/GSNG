export const EU_ACCESSION_DATA_VERSION = 'EU current 27 members · 2026-11-27 · v1';

// The 2026-11-27 source extract contains present members only. This manifest guards against partial or
// malformed JSON updates and gives accessible labels for every source row.
export const EU_CURRENT_MEMBERS = Object.freeze([
  { iso: 'AUT', name: '오스트리아', year: 1995 },
  { iso: 'BEL', name: '벨기에', year: 1958 },
  { iso: 'BGR', name: '불가리아', year: 2007 },
  { iso: 'CYP', name: '키프로스', year: 2004 },
  { iso: 'CZE', name: '체코', year: 2004 },
  { iso: 'DEU', name: '독일', year: 1958 },
  { iso: 'DNK', name: '덴마크', year: 1973 },
  { iso: 'ESP', name: '스페인', year: 1986 },
  { iso: 'EST', name: '에스토니아', year: 2004 },
  { iso: 'FIN', name: '핀란드', year: 1995 },
  { iso: 'FRA', name: '프랑스', year: 1958 },
  { iso: 'GRC', name: '그리스', year: 1981 },
  { iso: 'HRV', name: '크로아티아', year: 2013 },
  { iso: 'HUN', name: '헝가리', year: 2004 },
  { iso: 'IRL', name: '아일랜드', year: 1973 },
  { iso: 'ITA', name: '이탈리아', year: 1958 },
  { iso: 'LTU', name: '리투아니아', year: 2004 },
  { iso: 'LUX', name: '룩셈부르크', year: 1958 },
  { iso: 'LVA', name: '라트비아', year: 2004 },
  { iso: 'MLT', name: '몰타', year: 2004 },
  { iso: 'NLD', name: '네덜란드', year: 1958 },
  { iso: 'POL', name: '폴란드', year: 2004 },
  { iso: 'PRT', name: '포르투갈', year: 1986 },
  { iso: 'ROU', name: '루마니아', year: 2007 },
  { iso: 'SVK', name: '슬로바키아', year: 2004 },
  { iso: 'SVN', name: '슬로베니아', year: 2004 },
  { iso: 'SWE', name: '스웨덴', year: 1995 },
]);

const expectedByIso = new Map(EU_CURRENT_MEMBERS.map((member) => [member.iso, member]));

export function euAccessionSourceProblem(source) {
  if (!source || !source.values || typeof source.values !== 'object' || Array.isArray(source.values)) return '가입 연도 원자료의 values 필드가 올바르지 않습니다.';
  if (source.year !== 2026 || !Number.isInteger(source.year)) return `원자료 기준 시점 year가 2026년 정수여야 합니다(현재 값: ${String(source.year)}).`;
  const entries = Object.entries(source.values);
  const invalidIso = entries.find(([iso]) => !/^[A-Z]{3}$/.test(iso));
  if (invalidIso) return `ISO 코드가 잘못된 항목이 있습니다: ${invalidIso[0] || '(빈 코드)'}.`;
  const invalidYear = entries.find(([, year]) => !Number.isInteger(year) || year < 1958 || year > 2013);
  if (invalidYear) return `${invalidYear[0]} 가입 연도(${String(invalidYear[1])})가 유효한 정수 연도 범위 1958–2013과 맞지 않습니다.`;
  const missing = EU_CURRENT_MEMBERS.filter(({ iso }) => !Object.hasOwn(source.values, iso));
  const extra = entries.filter(([iso]) => !expectedByIso.has(iso));
  if (missing.length || extra.length || entries.length !== EU_CURRENT_MEMBERS.length) {
    const missingText = missing.length ? `빠진 현재 회원국 ${missing.map(({ name, iso }) => `${name} (${iso})`).join(', ')}` : '';
    const extraText = extra.length ? `명단 밖 코드 ${extra.map(([iso]) => iso).join(', ')}` : '';
    return `현재 EU 27개 회원국 명단 검증 실패: ${[missingText, extraText].filter(Boolean).join('; ') || `원자료 ${entries.length}개 / 기대 27개`}.`;
  }
  const mismatch = EU_CURRENT_MEMBERS.find(({ iso, year }) => source.values[iso] !== year);
  if (mismatch) return `${mismatch.name} (${mismatch.iso})의 가입 연도가 버전 기준(${mismatch.year}년)과 다릅니다.`;
  return '';
}

export function expectedEuMemberCount(year) {
  return EU_CURRENT_MEMBERS.filter((member) => member.year <= year).length;
}

export function verifySavedEuFilter({ year, memberCount, sourceVersion } = {}) {
  if (sourceVersion !== EU_ACCESSION_DATA_VERSION || !Number.isInteger(year) || year < 1958 || year > 2026) return false;
  return memberCount === expectedEuMemberCount(year);
}
