import type { ApiEnrollment, UserPublic } from './type';

export interface ClassStudentInfo {
  nim: string;
  name: string;
  major: string;
  batch: string;
  subjectCode: string;
  classCode: string;
}

export interface ClassroomRoster {
  id: string;
  subjectCode: string;
  classCode: string;
  batchLabel: string;
  students: ClassStudentInfo[];
}

const makeRosterKey = (subjectCode: string, classCode: string): string => {
  return `${subjectCode.toLowerCase()}|${classCode}`;
};

const normalizeClassCode = (value?: string | null): string | null => {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

export function buildClassroomRosters(
  enrollments: ApiEnrollment[] | undefined,
  users: UserPublic[] | undefined,
): Map<string, ClassroomRoster> {
  const rosterMap = new Map<string, ClassroomRoster>();
  if (!enrollments || enrollments.length === 0) {
    return rosterMap;
  }

  const userByNim = new Map<string, UserPublic>();
  (users ?? []).forEach(user => {
    if (user.nim) {
      userByNim.set(user.nim, user);
    }
  });

  enrollments.forEach(enrollment => {
    const subjectCode = enrollment.subject_code?.trim();
    const nim = enrollment.nim?.trim();
    const classCode = normalizeClassCode(enrollment.class_code);
    if (!subjectCode || !nim || !classCode) {
      return;
    }

    const user = userByNim.get(nim);
    const name = user?.name ?? 'Unknown';
    const major = user?.major ?? 'Unknown Major';
    const batch = (user?.nim ?? nim).slice(0, 2) || '—';
    const key = makeRosterKey(subjectCode, classCode);

    const existing = rosterMap.get(key);
    if (!existing) {
      rosterMap.set(key, {
        id: key,
        subjectCode,
        classCode,
        batchLabel: `Batch ${batch}`,
        students: [{ nim, name, major, batch, subjectCode, classCode }],
      });
      return;
    }

    if (existing.students.some(student => student.nim === nim)) {
      return;
    }

    existing.students.push({ nim, name, major, batch, subjectCode, classCode });
  });

  rosterMap.forEach(roster => {
    roster.students.sort((a, b) => a.nim.localeCompare(b.nim));
  });

  return rosterMap;
}

export function getRosterKey(subjectCode: string, classCode: string): string {
  return makeRosterKey(subjectCode, classCode);
}

export function summarizeMajors(students: ClassStudentInfo[]): string {
  const counts = new Map<string, number>();
  students.forEach(student => {
    counts.set(student.major, (counts.get(student.major) ?? 0) + 1);
  });
  const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  return sorted
    .map(([major, count]) => `${major} (${count})`)
    .join(', ');
}
