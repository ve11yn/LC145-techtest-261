import { ReactElement, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import NavigationBar from '../navigations';
import { useAuth } from '../../context/AuthContext';
import type { ApiSubject } from '../../utils/type';
import { getClassroomReferenceData } from '../../api/tauriClient';
import { hasExamCoordinatorAccess } from '../../utils/permission';

export default function SubjectManagement(): ReactElement {
  const { session, initializing } = useAuth();
  const navigate = useNavigate();
  const [subjects, setSubjects] = useState<ApiSubject[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canView = session && (session.user.role === 'subject_development' || hasExamCoordinatorAccess(session.user));

  useEffect(() => {
    if (!session || !canView) {
      return;
    }
    setLoading(true);
    getClassroomReferenceData()
      .then(snapshot => {
        const list = (snapshot.subjects ?? []).sort((a, b) => a.subject_code.localeCompare(b.subject_code));
        setSubjects(list);
        setError(null);
      })
      .catch(err => setError(err instanceof Error ? err.message : 'Unable to load subjects'))
      .finally(() => setLoading(false));
  }, [session, canView]);

  const filtered = useMemo(() => {
    if (!search.trim()) {
      return subjects;
    }
    const needle = search.trim().toLowerCase();
    return subjects.filter(subject => subject.subject_name?.toLowerCase().includes(needle) || subject.subject_code.toLowerCase().includes(needle));
  }, [subjects, search]);

  if (initializing || !session) {
    return <div className="p-8 text-white">Loading...</div>;
  }

  if (!canView) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100">
        <NavigationBar session={session} onProfileClick={() => navigate('/profile')} />
        <main className="mx-auto max-w-5xl px-6 py-10">
          <header className="rounded-3xl border border-white/10 bg-white/5 p-6">
            <h1 className="text-2xl font-semibold text-white">Subject Management</h1>
            <p className="mt-2 text-sm text-white/70">You do not have permission to view subjects.</p>
          </header>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <NavigationBar session={session} onProfileClick={() => navigate('/profile')} />
      <main className="mx-auto max-w-5xl px-6 py-10">
        <header className="rounded-3xl border border-white/10 bg-white/5 p-6">
          <h1 className="text-2xl font-semibold text-white">Subject Management</h1>
          <p className="mt-2 text-sm text-white/70">Search or browse all registered subjects. Blue rows indicate matches.</p>
        </header>

        <section className="mt-8 rounded-3xl border border-white/10 bg-white/5 p-6">
          <input
            type="search"
            placeholder="Search by subject code or name"
            value={search}
            onChange={event => setSearch(event.target.value)}
            className="w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
          />

          {loading && <p className="mt-4 text-white/70">Loading subjects...</p>}
          {error && !loading && <p className="mt-4 text-rose-300">{error}</p>}

          {!loading && !error && (
            <div className="mt-4 overflow-hidden rounded-2xl border border-white/10">
              <table className="w-full text-left text-sm text-white/80">
                <thead className="bg-white/5 text-xs uppercase text-white/60">
                  <tr>
                    <th className="px-4 py-3">Subject Code</th>
                    <th className="px-4 py-3">Subject Name</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.length === 0 && (
                    <tr>
                      <td className="px-4 py-6 text-center text-white/60" colSpan={2}>
                        No subjects found.
                      </td>
                    </tr>
                  )}
                  {filtered.map(subject => (
                    <tr key={subject.subject_code} className={`border-t border-white/5 ${search && (subject.subject_name?.toLowerCase().includes(search.toLowerCase()) || subject.subject_code.toLowerCase().includes(search.toLowerCase())) ? 'bg-brand-indigo/10' : ''}`}>
                      <td className="px-4 py-3 font-semibold text-white">{subject.subject_code}</td>
                      <td className="px-4 py-3 text-white/70">{subject.subject_name ?? 'Untitled'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
