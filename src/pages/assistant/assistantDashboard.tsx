import { ReactElement, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import type { ProctorScheduleView, TransactionStatus, UserRole } from '../../utils/type';
import { getProctorSchedule } from '../../api/tauriClient';
import NavigationBar from '../navigations';

const DASHBOARD_ALLOWED_ROLES: UserRole[] = ['assistant', 'subject_development', 'exam_coordinator'];

export default function AssistantDashboard(): ReactElement {
  const { session, initializing } = useAuth();
  const navigate = useNavigate();
  const [schedule, setSchedule] = useState<ProctorScheduleView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'current' | 'history'>('current');

  useEffect(() => {
    if (!initializing && (!session || !DASHBOARD_ALLOWED_ROLES.includes(session.user.role))) {
      navigate('/', { replace: true });
    }
  }, [session, initializing, navigate]);

  useEffect(() => {
    if (!session || !DASHBOARD_ALLOWED_ROLES.includes(session.user.role)) {
      return;
    }
    setLoading(true);
    getProctorSchedule(session.user.id)
      .then(rows => setSchedule(rows ?? []))
      .catch(err => setError(err instanceof Error ? err.message : 'Failed to load schedule'))
      .finally(() => setLoading(false));
  }, [session]);

  const currentSchedules = useMemo(
    () => schedule.filter(item => item.status !== 'finished'),
    [schedule],
  );
  const previousSchedules = useMemo(
    () => schedule.filter(item => item.status === 'finished'),
    [schedule],
  );

  const visibleSchedule = viewMode === 'current' ? currentSchedules : previousSchedules;

  const getStatusTone = (status: TransactionStatus) => {
    if (status === 'finished') {
      return 'bg-emerald-500/10 text-emerald-200 border-emerald-500/30';
    }
    return 'bg-rose-500/10 text-rose-200 border-rose-500/30';
  };

  const noDataMessage = viewMode === 'current' ? 'No unfinished proctoring schedule.' : 'No previous proctoring schedule.';

  const titleByRole: Record<UserRole, string> = {
    assistant: 'Proctoring Home',
    subject_development: 'Subject Development Home',
    exam_coordinator: 'Exam Coordinator Home',
    student: 'Dashboard',
  };

  if (initializing || !session || !DASHBOARD_ALLOWED_ROLES.includes(session.user.role)) {
    return <div className="p-8 text-white">Loading...</div>;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <NavigationBar session={session} onProfileClick={() => navigate('/profile')} />
      <main className="mx-auto max-w-5xl px-6 py-10">
        <section className="rounded-3xl border border-white/10 bg-white/5 p-6 shadow-card">
          <p className="text-sm uppercase tracking-wide text-white/70">{titleByRole[session.user.role]}</p>
          <h2 className="mt-2 text-2xl font-semibold text-white">Welcome, {session.user.name}</h2>
          <p className="mt-1 text-sm text-white/70">
            Initial: {session.user.initial}
          </p>
        </section>

        <section className="mt-10">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <h3 className="text-lg font-semibold text-white">Proctoring Schedule</h3>
            </div>
            <div className="flex rounded-full border border-white/20 bg-slate-900/60 p-1 text-sm text-white">
              <button
                type="button"
                className={`flex-1 rounded-full px-4 py-2 transition ${
                  viewMode === 'current' ? 'bg-white text-slate-900' : 'text-white/70'
                }`}
                onClick={() => setViewMode('current')}
              >
                Unfinished
              </button>
              <button
                type="button"
                className={`flex-1 rounded-full px-4 py-2 transition ${
                  viewMode === 'history' ? 'bg-white text-slate-900' : 'text-white/70'
                }`}
                onClick={() => setViewMode('history')}
              >
                Previous
              </button>
            </div>
          </div>

          {loading && <p className="mt-6 text-slate-300">Loading schedule...</p>}
          {error && !loading && <p className="mt-6 text-rose-300">{error}</p>}

          {!loading && !error && (
            <div className="mt-6 overflow-hidden rounded-3xl border border-white/10 bg-slate-900/40">
              <table className="w-full text-left text-sm text-white/80">
                <thead className="bg-white/5 text-xs uppercase text-white/60">
                  <tr>
                    <th className="px-4 py-3">Subject</th>
                    <th className="px-4 py-3">Classes</th>
                    <th className="px-4 py-3">Room</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Time</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleSchedule.length === 0 && (
                    <tr>
                      <td className="px-4 py-6 text-center text-white/60" colSpan={6}>
                        {noDataMessage}
                      </td>
                    </tr>
                  )}
                  {visibleSchedule.map(item => (
                    <tr
                      key={item.transaction_id}
                      className="cursor-pointer border-t border-white/5 transition hover:bg-white/5"
                      onClick={() => navigate(`/transactions/${item.transaction_id}`)}
                    >
                      <td className="px-4 py-3">
                        <p className="font-semibold text-white">{item.subject_name ?? item.subject_code}</p>
                        <p className="text-xs uppercase tracking-wide text-white/50">{item.subject_code}</p>
                      </td>
                      <td className="px-4 py-3 text-white/70">{item.assigned_classes.join(', ')}</td>
                      <td className="px-4 py-3 text-white/70">{item.room_number}</td>
                      <td className="px-4 py-3 text-white/70">{item.date}</td>
                      <td className="px-4 py-3 text-white/70">
                        {item.time_start} - {item.time_end}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${getStatusTone(item.status)}`}>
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
      </main>
    </div>
  );
}
