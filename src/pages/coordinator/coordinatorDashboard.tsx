import { ReactElement, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import NavigationBar from '../navigations';
import { useAuth } from '../../context/AuthContext';
import type { TransactionListItem, TransactionStatus } from '../../utils/type';
import { filterExamTransactions } from '../../api/tauriClient';
import { hasExamCoordinatorAccess } from '../../utils/permission';

const emptyFilter = { date: null, room_number: null, subject_code: null, subject_name: null, status: null, proctor_keyword: null };

const statusTone = (status: TransactionStatus): string => {
  switch (status) {
    case 'finished':
      return 'bg-emerald-500/10 text-emerald-200 border border-emerald-500/30';
    case 'ongoing':
      return 'bg-cyan-500/10 text-cyan-200 border border-cyan-500/30';
    default:
      return 'bg-rose-500/10 text-rose-200 border border-rose-500/30';
  }
};

export default function CoordinatorDashboard(): ReactElement {
  const { session, initializing } = useAuth();
  const navigate = useNavigate();
  const [transactions, setTransactions] = useState<TransactionListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    filterExamTransactions(emptyFilter)
      .then(list => setTransactions(list ?? []))
      .catch(err => setError(err instanceof Error ? err.message : 'Unable to load transactions'))
      .finally(() => setLoading(false));
  }, [session, hasAccess]);

  const stats = useMemo(() => {
    const total = transactions.length;
    const ongoing = transactions.filter(item => item.status === 'ongoing').length;
    const finished = transactions.filter(item => item.status === 'finished').length;
    const unfinished = transactions.filter(item => item.status === 'unfinished').length;
    return { total, ongoing, finished, unfinished };
  }, [transactions]);

  const upcoming = useMemo(() => transactions.filter(item => item.status !== 'finished').slice(0, 5), [transactions]);

  if (initializing || !session || !hasAccess) {
    return <div className="p-8 text-white">Loading...</div>;
  }

  const quickActions = [
    { label: 'View Exams', path: '/coordinator/transaction-access' },
    { label: 'Exam Scheduler', path: '/coordinator/exam-scheduler' },
    { label: 'Create Exam', path: '/coordinator/exam-creator' },
    { label: 'Subject Management', path: '/subject-management' },
    { label: 'Student Management', path: '/student-management' },
    { label: 'Assistant Management', path: '/assistant-management' },
    { label: 'Room Management', path: '/room-management' },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <NavigationBar session={session} onProfileClick={() => navigate('/profile')} />
      <main className="mx-auto max-w-6xl px-6 py-10">
        <header className="rounded-3xl border border-white/10 bg-white/5 p-6 shadow-card">
          <p className="text-sm uppercase tracking-wide text-white/60">Exam Coordinator</p>
          <h1 className="mt-1 text-2xl font-semibold text-white">Welcome back, {session.user.name}</h1>
          <p className="mt-2 text-sm text-white/70">Monitor schedules, manage stakeholders, and coordinate upcoming sessions.</p>
        </header>

        <section className="mt-8 grid gap-4 md:grid-cols-4">
          <StatCard title="All Transactions" value={stats.total} description="Lifetime" />
          <StatCard title="Ongoing" value={stats.ongoing} description="Happening now" tone="cyan" />
          <StatCard title="Finished" value={stats.finished} description="Completed" tone="emerald" />
          <StatCard title="Unfinished" value={stats.unfinished} description="Needs attention" tone="rose" />
        </section>

        <section className="mt-10 rounded-3xl border border-white/10 bg-white/5 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-white">Upcoming & Unfinished</h2>
              <p className="text-sm text-white/60">Tap a row to inspect the exam.</p>
            </div>
            <div className="text-xs text-white/60">Legend: <span className="text-rose-300">Red</span> unfinished, <span className="text-cyan-300">Teal</span> ongoing, <span className="text-emerald-300">Green</span> finished.</div>
          </div>
          {loading && <p className="mt-4 text-white/70">Loading dashboard...</p>}
          {error && !loading && <p className="mt-4 text-rose-300">{error}</p>}
          {!loading && !error && (
            <div className="mt-4 overflow-hidden rounded-2xl border border-white/10">
              <table className="w-full text-left text-sm text-white/80">
                <thead className="bg-white/5 text-xs uppercase text-white/60">
                  <tr>
                    <th className="px-4 py-3">Subject</th>
                    <th className="px-4 py-3">Room</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Time</th>
                    <th className="px-4 py-3">Proctor</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {upcoming.length === 0 && (
                    <tr>
                      <td className="px-4 py-6 text-center text-white/60" colSpan={6}>
                        No unfinished or upcoming schedules.
                      </td>
                    </tr>
                  )}
                  {upcoming.map(item => (
                    <tr
                      key={item.transaction_id}
                      className="cursor-pointer border-t border-white/5 transition hover:bg-white/5"
                      onClick={() => navigate(`/transactions/${item.transaction_id}`)}
                    >
                      <td className="px-4 py-3">
                        <p className="font-semibold text-white">{item.subject_name ?? item.subject_code}</p>
                        <p className="text-xs text-white/60">{item.subject_code}</p>
                      </td>
                      <td className="px-4 py-3 text-white/70">{item.room_number ?? 'Unassigned'}</td>
                      <td className="px-4 py-3 text-white/70">{item.date}</td>
                      <td className="px-4 py-3 text-white/70">
                        {item.time_start} - {item.time_end}
                      </td>
                      <td className="px-4 py-3 text-white/70">{item.proctor_name ?? item.proctor_initial ?? '—'}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${statusTone(item.status)}`}>
                          {item.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="mt-10 rounded-3xl border border-dashed border-white/20 bg-white/5 p-6">
          <h2 className="text-lg font-semibold text-white">Quick Actions</h2>
          <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {quickActions.map(action => (
              <button
                key={action.path}
                type="button"
                onClick={() => navigate(action.path)}
                className="rounded-2xl border border-white/10 bg-slate-900/40 px-4 py-3 text-left text-sm font-semibold text-white transition hover:bg-white/5"
              >
                {action.label}
              </button>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

function StatCard({ title, value, description, tone }: { title: string; value: number; description: string; tone?: 'rose' | 'emerald' | 'cyan' }): ReactElement {
  const toneStyles: Record<string, string> = {
    rose: 'border-rose-400/30 text-rose-200 bg-rose-500/5',
    emerald: 'border-emerald-400/30 text-emerald-200 bg-emerald-500/5',
    cyan: 'border-cyan-400/30 text-cyan-200 bg-cyan-500/5',
  };
  return (
    <div className={`rounded-2xl border border-white/10 bg-slate-900/40 p-4 ${tone ? toneStyles[tone] : ''}`}>
      <p className="text-xs uppercase tracking-wide text-white/60">{title}</p>
      <p className="mt-2 text-3xl font-bold text-white">{value}</p>
      <p className="text-xs text-white/60">{description}</p>
    </div>
  );
}
