import { ReactElement, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import NavigationBar from '../navigations';
import { useAuth } from '../../context/AuthContext';
import type { ApiEnrollment, UserPublic } from '../../utils/type';
import { getClassroomReferenceData, getLocalUsers } from '../../api/tauriClient';
import { hasExamCoordinatorAccess } from '../../utils/permission';

const nimBatchOrder = ['23', '24', '25', '26', '27'] as const;
const filterLabelMap = {
  class: 'Class',
  major: 'Major',
  batch: 'NIM prefix',
} as const;

type ActiveFilter = keyof typeof filterLabelMap | null;

type ClassMap = Record<string, string>;

const deriveStudentClassMap = (enrollments: ApiEnrollment[] | undefined): ClassMap => {
  if (!enrollments || enrollments.length === 0) {
    return {};
  }
  const counts = new Map<string, Map<string, number>>();
  enrollments.forEach(item => {
    const nim = item.nim?.trim();
    const classCode = item.class_code?.trim();
    if (!nim || !classCode) {
      return;
    }
    const nimCounts = counts.get(nim) ?? new Map<string, number>();
    nimCounts.set(classCode, (nimCounts.get(classCode) ?? 0) + 1);
    counts.set(nim, nimCounts);
  });
  const result: ClassMap = {};
  counts.forEach((classCounts, nim) => {
    const [top] = Array.from(classCounts.entries()).sort((a, b) => {
      if (a[1] === b[1]) {
        return a[0].localeCompare(b[0]);
      }
      return b[1] - a[1];
    });
    if (top) {
      result[nim] = top[0];
    }
  });
  return result;
};

const getNimGroup = (nim?: string | null) => {
  const prefix = nim?.slice(0, 2) ?? '';
  const isTargeted = nimBatchOrder.some(batch => batch === prefix);
  const normalized = isTargeted ? prefix : 'other';
  const label = normalized === 'other' ? 'Other Batches' : `Batch ${normalized}`;
  const sortIndex = isTargeted ? nimBatchOrder.findIndex(batch => batch === prefix) : nimBatchOrder.length;
  return { key: normalized, label, sortIndex };
};

export default function StudentManagement(): ReactElement {
  const { session, initializing } = useAuth();
  const navigate = useNavigate();
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [studentClassMap, setStudentClassMap] = useState<ClassMap>({});
  const [classLoading, setClassLoading] = useState(false);
  const [classError, setClassError] = useState<string | null>(null);
  const [studentClassFilter, setStudentClassFilter] = useState<'all' | string>('all');
  const [studentMajorFilter, setStudentMajorFilter] = useState<'all' | string>('all');
  const [studentBatchFilter, setStudentBatchFilter] = useState<'all' | string>('all');
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>(null);

  const hasAccess = hasExamCoordinatorAccess(session?.user);

  useEffect(() => {
    if (!initializing && (!session || !hasAccess)) {
      navigate('/', { replace: true });
    }
  }, [session, initializing, navigate, hasAccess]);

  useEffect(() => {
    if (!session || !hasAccess) {
      return;
    }
    setLoading(true);
    getLocalUsers()
      .then(list => setUsers(list ?? []))
      .catch(err => setError(err instanceof Error ? err.message : 'Unable to load users'))
      .finally(() => setLoading(false));
  }, [session, hasAccess]);

  useEffect(() => {
    if (!session || !hasAccess) {
      return;
    }
    setClassLoading(true);
    getClassroomReferenceData()
      .then(snapshot => {
        setStudentClassMap(deriveStudentClassMap(snapshot.enrollments));
        setClassError(null);
      })
      .catch(() => {
        setClassError('Unable to map student classes. Filters may be incomplete.');
        setStudentClassMap({});
      })
      .finally(() => setClassLoading(false));
  }, [session, hasAccess]);

  const normalizedSearch = search.trim().toLowerCase();

  const allStudents = useMemo(() => users.filter(user => user.role === 'student'), [users]);

  const studentClassOptions = useMemo(() => {
    const unique = new Set<string>();
    allStudents.forEach(student => {
      const classLabel = studentClassMap[student.nim ?? ''] ?? 'Unassigned';
      unique.add(classLabel);
    });
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [allStudents, studentClassMap]);

  const studentMajorOptions = useMemo(() => {
    const unique = new Set<string>();
    allStudents.forEach(student => unique.add(student.major ?? 'Unknown Major'));
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [allStudents]);

  const studentBatchOptions = useMemo(() => {
    const map = new Map<string, { label: string; sortIndex: number }>();
    allStudents.forEach(student => {
      const { key, label, sortIndex } = getNimGroup(student.nim);
      if (!map.has(key)) {
        map.set(key, { label, sortIndex });
      }
    });
    return Array.from(map.entries())
      .map(([key, detail]) => ({ key, label: detail.label, sortIndex: detail.sortIndex }))
      .sort((a, b) => {
        if (a.sortIndex === b.sortIndex) {
          return a.label.localeCompare(b.label);
        }
        return a.sortIndex - b.sortIndex;
      });
  }, [allStudents]);

  const filteredStudents = useMemo(() => {
    return allStudents
      .filter(user => {
        if (!normalizedSearch) {
          return true;
        }
        const haystack = `${user.name} ${user.nim ?? ''}`.toLowerCase();
        return haystack.includes(normalizedSearch);
      })
      .filter(user => {
        const classLabel = studentClassMap[user.nim ?? ''] ?? 'Unassigned';
        if (studentClassFilter !== 'all' && classLabel !== studentClassFilter) {
          return false;
        }
        const majorLabel = user.major ?? 'Unknown Major';
        if (studentMajorFilter !== 'all' && majorLabel !== studentMajorFilter) {
          return false;
        }
        const nimGroup = getNimGroup(user.nim);
        if (studentBatchFilter !== 'all' && nimGroup.key !== studentBatchFilter) {
          return false;
        }
        return true;
      });
  }, [allStudents, normalizedSearch, studentClassFilter, studentMajorFilter, studentBatchFilter, studentClassMap]);

  const resetStudentFilters = () => {
    setStudentClassFilter('all');
    setStudentMajorFilter('all');
    setStudentBatchFilter('all');
    setActiveFilter(null);
  };

  const updateClassFilter = (value: 'all' | string) => {
    setStudentClassFilter(value);
    if (value === 'all') {
      setActiveFilter(null);
      return;
    }
    setStudentMajorFilter('all');
    setStudentBatchFilter('all');
    setActiveFilter('class');
  };

  const updateMajorFilter = (value: 'all' | string) => {
    setStudentMajorFilter(value);
    if (value === 'all') {
      setActiveFilter(null);
      return;
    }
    setStudentClassFilter('all');
    setStudentBatchFilter('all');
    setActiveFilter('major');
  };

  const updateBatchFilter = (value: 'all' | string) => {
    setStudentBatchFilter(value);
    if (value === 'all') {
      setActiveFilter(null);
      return;
    }
    setStudentClassFilter('all');
    setStudentMajorFilter('all');
    setActiveFilter('batch');
  };

  if (initializing || !session || !hasAccess) {
    return <div className="p-8 text-white">Loading...</div>;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <NavigationBar session={session} onProfileClick={() => navigate('/profile')} />
      <main className="mx-auto max-w-6xl px-6 py-10">
        <header className="rounded-3xl border border-white/10 bg-white/5 p-6">
          <p className="text-xs uppercase tracking-wide text-white/60">User Directory</p>
          <h1 className="text-2xl font-semibold text-white">Student Management</h1>
          <p className="mt-2 text-sm text-white/70">Filter students by class, major, or NIM before assigning them to exams.</p>
        </header>

        <section className="mt-8 rounded-3xl border border-white/10 bg-white/5 p-6">
          <input
            type="search"
            placeholder="Search student name or NIM"
            value={search}
            onChange={event => setSearch(event.target.value)}
            className="w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
          />

          {loading && <p className="mt-4 text-white/70">Loading users...</p>}
          {error && !loading && <p className="mt-4 text-rose-300">{error}</p>}

          {!loading && !error && (
            <>
              {allStudents.length > 0 && (
                <section className="mt-4 rounded-3xl border border-white/10 bg-white/5 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-white/60">Student filters</p>
                      <h2 className="text-xl font-semibold text-white">Class, major & NIM</h2>
                      {classLoading && <p className="text-xs text-white/60">Loading class data...</p>}
                      {classError && <p className="text-xs text-rose-300">{classError}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={resetStudentFilters}
                      className="rounded-full border border-white/20 px-3 py-1 text-xs font-semibold text-white transition hover:bg-white/10"
                    >
                      Reset filters
                    </button>
                  </div>
                  <div className="mt-2 text-xs text-white/60">
                    {activeFilter ? `Filtering by ${filterLabelMap[activeFilter]}.` : 'Select one filter at a time.'}
                  </div>
                  <div className="mt-4 space-y-4">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-white/60">Class</p>
                      <select
                        value={studentClassFilter}
                        onChange={event => updateClassFilter(event.target.value as 'all' | string)}
                        className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/60 px-4 py-2 text-sm text-white"
                      >
                        <option value="all">All classes</option>
                        {studentClassOptions.map(option => (
                          <option key={option} value={option}>
                            {option === 'Unassigned' ? 'Unassigned' : `Class ${option}`}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid gap-4 md:grid-cols-2">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-white/60">Major</p>
                        <select
                          value={studentMajorFilter}
                          onChange={event => updateMajorFilter(event.target.value as 'all' | string)}
                          className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/60 px-4 py-2 text-sm text-white"
                        >
                          <option value="all">All majors</option>
                          {studentMajorOptions.map(option => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-white/60">NIM Prefix</p>
                        <select
                          value={studentBatchFilter}
                          onChange={event => updateBatchFilter(event.target.value as 'all' | string)}
                          className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/60 px-4 py-2 text-sm text-white"
                        >
                          <option value="all">All NIM</option>
                          {studentBatchOptions.map(option => (
                            <option key={option.key} value={option.key}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                </section>
              )}

              <div className="mt-4 overflow-hidden rounded-2xl border border-white/10">
                <table className="w-full text-left text-sm text-white/80">
                  <thead className="bg-white/5 text-xs uppercase text-white/60">
                    <tr>
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">Class</th>
                      <th className="px-4 py-3">Major</th>
                      <th className="px-4 py-3">NIM</th>
                      <th className="px-4 py-3">BN</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredStudents.length === 0 && (
                      <tr>
                        <td className="px-4 py-6 text-center text-white/60" colSpan={5}>
                          No students match the current filters.
                        </td>
                      </tr>
                    )}
                    {filteredStudents.map(user => (
                      <tr key={user.bn_number} className="border-t border-white/5 bg-rose-500/5">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-white">{user.name}</p>
                        </td>
                        <td className="px-4 py-3 text-white/70">{studentClassMap[user.nim ?? ''] ?? 'Unassigned'}</td>
                        <td className="px-4 py-3 text-white/70">{user.major ?? 'Unknown Major'}</td>
                        <td className="px-4 py-3 text-white/70">{user.nim ?? '—'}</td>
                        <td className="px-4 py-3 text-white/70">{user.bn_number}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
