import { ReactElement, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import NavigationBar from '../navigations';
import { useAuth } from '../../context/AuthContext';
import type { ApiEnrollment, ApiSubject, UserPublic } from '../../utils/type';
import { getClassroomReferenceData } from '../../api/tauriClient';
import { hasExamCoordinatorAccess } from '../../utils/permission';
import { buildClassroomRosters, summarizeMajors } from '../../utils/classrooms';

interface Filters {
  subject: string;
  batch: string;
  major: string;
  search: string;
}

const initialFilters: Filters = {
  subject: '',
  batch: 'all',
  major: 'all',
  search: '',
};

export default function ClassDirectory(): ReactElement {
  const { session, initializing } = useAuth();
  const navigate = useNavigate();
  const [enrollments, setEnrollments] = useState<ApiEnrollment[]>([]);
  const [subjects, setSubjects] = useState<ApiSubject[]>([]);
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [expanded, setExpanded] = useState<string | null>(null);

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
    getClassroomReferenceData()
      .then(snapshot => {
        setEnrollments(snapshot.enrollments ?? []);
        setSubjects(snapshot.subjects ?? []);
        setUsers(snapshot.users ?? []);
      })
      .catch(err => setError(err instanceof Error ? err.message : 'Unable to load classrooms'))
      .finally(() => setLoading(false));
  }, [session, hasAccess]);

  const rosterMap = useMemo(() => buildClassroomRosters(enrollments, users), [enrollments, users]);
  const rosterList = useMemo(() => Array.from(rosterMap.values()), [rosterMap]);
  const sortedSubjects = useMemo(
    () => [...subjects].sort((a, b) => a.subject_code.localeCompare(b.subject_code)),
    [subjects],
  );

  const batchOptions = useMemo(() => {
    const unique = new Set<string>();
    rosterList.forEach(item => unique.add(item.batchLabel));
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [rosterList]);

  const majorOptions = useMemo(() => {
    const unique = new Set<string>();
    rosterList.forEach(item => item.students.forEach(student => unique.add(student.major)));
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [rosterList]);

  const filteredRosters = useMemo(() => {
    return rosterList
      .filter(roster => (filters.subject ? roster.subjectCode === filters.subject : true))
      .filter(roster => (filters.batch === 'all' ? true : roster.batchLabel === filters.batch))
      .filter(roster =>
        filters.major === 'all' ? true : roster.students.some(student => student.major === filters.major),
      )
      .filter(roster => {
        if (!filters.search.trim()) {
          return true;
        }
        const term = filters.search.trim().toLowerCase();
        if (
          roster.classCode.toLowerCase().includes(term) ||
          roster.subjectCode.toLowerCase().includes(term) ||
          roster.batchLabel.toLowerCase().includes(term)
        ) {
          return true;
        }
        return roster.students.some(
          student =>
            student.name.toLowerCase().includes(term) ||
            student.nim.toLowerCase().includes(term) ||
            student.major.toLowerCase().includes(term),
        );
      })
      .sort((a, b) => {
        if (a.subjectCode === b.subjectCode) {
          return a.classCode.localeCompare(b.classCode);
        }
        return a.subjectCode.localeCompare(b.subjectCode);
      });
  }, [rosterList, filters]);

  const handleFilterChange = (name: keyof Filters, value: string) => {
    setFilters(prev => ({ ...prev, [name]: value }));
  };

  if (initializing || !session || !hasAccess) {
    return <div className="p-8 text-white">Loading...</div>;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <NavigationBar session={session} onProfileClick={() => navigate('/profile')} />
      <main className="mx-auto max-w-6xl px-6 py-10">
        <header className="rounded-3xl border border-white/10 bg-white/5 p-6 shadow-card">
          <p className="text-sm uppercase tracking-wide text-white/60">Classrooms</p>
          <h1 className="mt-2 text-2xl font-semibold text-white">Student roster per class</h1>
          <p className="mt-2 text-sm text-white/70">
            Grouped by NIM batch, major, and class code. Use filters to locate classes before assigning them to exams.
          </p>
        </header>

        <section className="mt-6 rounded-3xl border border-white/10 bg-white/5 p-6">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="text-xs font-semibold uppercase tracking-wide text-white/60">Subject</label>
              <select
                value={filters.subject}
                onChange={event => handleFilterChange('subject', event.target.value)}
                className="mt-1 w-full rounded-2xl border border-white/10 bg-slate-900/60 px-4 py-2 text-sm text-white"
              >
                <option value="">All subjects</option>
                {sortedSubjects.map(subject => (
                  <option key={subject.subject_code} value={subject.subject_code}>
                    {subject.subject_code} – {subject.subject_name ?? 'Untitled'}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold uppercase tracking-wide text-white/60">Batch</label>
              <select
                value={filters.batch}
                onChange={event => handleFilterChange('batch', event.target.value)}
                className="mt-1 w-full rounded-2xl border border-white/10 bg-slate-900/60 px-4 py-2 text-sm text-white"
              >
                <option value="all">All batches</option>
                {batchOptions.map(batch => (
                  <option key={batch} value={batch}>
                    {batch}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold uppercase tracking-wide text-white/60">Major</label>
              <select
                value={filters.major}
                onChange={event => handleFilterChange('major', event.target.value)}
                className="mt-1 w-full rounded-2xl border border-white/10 bg-slate-900/60 px-4 py-2 text-sm text-white"
              >
                <option value="all">All majors</option>
                {majorOptions.map(major => (
                  <option key={major} value={major}>
                    {major}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold uppercase tracking-wide text-white/60">Search</label>
              <input
                type="search"
                value={filters.search}
                onChange={event => handleFilterChange('search', event.target.value)}
                placeholder="Search class, subject, student"
                className="mt-1 w-full rounded-2xl border border-white/10 bg-slate-900/60 px-4 py-2 text-sm text-white"
              />
            </div>
          </div>
        </section>

        {loading && <p className="mt-6 text-white/70">Loading classrooms...</p>}
        {error && !loading && <p className="mt-6 text-rose-300">{error}</p>}

        {!loading && filteredRosters.length === 0 && (
          <p className="mt-6 rounded-2xl border border-dashed border-white/10 bg-white/5 p-6 text-sm text-white/70">
            No classes match the current filters.
          </p>
        )}

        <div className="mt-6 space-y-4">
          {filteredRosters.map(roster => {
            const isExpanded = expanded === roster.id;
            const majorSummary = summarizeMajors(roster.students) || 'Unknown';
            return (
              <article key={roster.id} className="rounded-3xl border border-white/10 bg-white/5 p-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-wide text-white/60">{roster.subjectCode}</p>
                    <h3 className="text-xl font-semibold text-white">Class {roster.classCode}</h3>
                    <p className="text-sm text-white/70">{roster.batchLabel} • {roster.students.length} students</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs uppercase tracking-wide text-white/60">Majors</p>
                    <p className="text-sm text-white">{majorSummary}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setExpanded(isExpanded ? null : roster.id)}
                  className="mt-4 rounded-full border border-white/20 px-4 py-2 text-sm font-semibold text-white/80 transition hover:bg-white/10"
                >
                  {isExpanded ? 'Hide students' : 'View students'}
                </button>
                {isExpanded && (
                  <div className="mt-4 overflow-x-auto">
                    <table className="min-w-full text-left text-sm text-white/80">
                      <thead>
                        <tr className="text-white/60">
                          <th className="px-3 py-2 font-semibold">NIM</th>
                          <th className="px-3 py-2 font-semibold">Name</th>
                          <th className="px-3 py-2 font-semibold">Major</th>
                          <th className="px-3 py-2 font-semibold">Batch</th>
                        </tr>
                      </thead>
                      <tbody>
                        {roster.students.map(student => (
                          <tr key={student.nim} className="border-t border-white/5">
                            <td className="px-3 py-2 font-mono text-white">{student.nim}</td>
                            <td className="px-3 py-2 text-white">{student.name}</td>
                            <td className="px-3 py-2">{student.major}</td>
                            <td className="px-3 py-2">Batch {student.batch}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </main>
    </div>
  );
}
