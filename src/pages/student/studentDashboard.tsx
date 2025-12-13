import { ReactElement, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import type { StudentExamTransactionView } from '../../utils/type';
import { getStudentExamSchedule } from '../../api/tauriClient';
import NavigationBar from '../navigations';

export default function StudentDashboard(): ReactElement {
  const { session, initializing } = useAuth();
  const navigate = useNavigate();
  const [schedule, setSchedule] = useState<StudentExamTransactionView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  useEffect(() => {
    if (!initializing && (!session || session.user.role !== 'student')) {
      navigate('/', { replace: true });
    }
  }, [session, initializing, navigate]);

  useEffect(() => {
    if (!session || session.user.role !== 'student' || !session.user.nim) {
      return;
    }
    setLoading(true);
    getStudentExamSchedule(session.user.nim)
      .then(entries => setSchedule(entries ?? []))
      .catch(err => setError(err instanceof Error ? err.message : 'Failed to load schedule'))
      .finally(() => setLoading(false));
  }, [session]);

  if (initializing || !session || session.user.role !== 'student') {
    return <div className="p-8 text-white">Loading...</div>;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <NavigationBar session={session} onProfileClick={() => navigate('/profile')} />
      <main className="mx-auto max-w-5xl px-6 py-20">
        <h2 className="text-xl font-semibold text-white">Welcome back, {session.user.name}</h2>

        <section className="mt-8">
          <h3 className="text-lg font-semibold text-white">Upcoming Exams</h3>
          {loading && <p className="mt-4 text-slate-300">Loading schedule...</p>}
          {error && !loading && <p className="mt-4 text-rose-300">{error}</p>}
          {!loading && !error && schedule.length === 0 && (
            <p className="mt-4 text-slate-400">No scheduled exams found.</p>
          )}
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {schedule.map(item => (
              <article
                key={item.transaction_id}
                className="rounded-2xl border border-white/10 bg-slate-900/60 p-4"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-lg font-semibold text-white">{item.subject_name}</h4>
                    <p className="text-sm text-slate-300">{item.subject_code}</p>
                  </div>
                  <span className="rounded-full bg-white/10 px-3 py-1 text-xs uppercase text-white">
                    Seat {item.seat_number}
                  </span>
                </div>
                <p className="mt-3 text-sm text-slate-300">
                  {item.date} • {item.time_start} - {item.time_end}
                </p>
                <p className="text-sm text-slate-400">Room {item.room_number}, {item.campus}</p>
              </article>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
