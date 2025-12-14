import { FormEvent, ReactElement, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import NavigationBar from '../navigations';
import { useAuth } from '../../context/AuthContext';
import type { TransactionListItem } from '../../utils/type';
import { filterExamTransactions } from '../../api/tauriClient';

const TRANSACTION_ALLOWED_ROLES = ['exam_coordinator', 'subject_development', 'assistant'];

export default function TransactionAccess(): ReactElement {
  const { session, initializing } = useAuth();
  const navigate = useNavigate();
  const [transactions, setTransactions] = useState<TransactionListItem[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!initializing && (!session || !TRANSACTION_ALLOWED_ROLES.includes(session.user.role))) {
      navigate('/', { replace: true });
    }
  }, [session, initializing, navigate]);

  useEffect(() => {
    if (!session || !TRANSACTION_ALLOWED_ROLES.includes(session.user.role)) {
      return;
    }
    setLoading(true);
    setError(null);
    filterExamTransactions({ date: null, room_number: null, subject_code: null, subject_name: null, status: null, proctor_keyword: null })
      .then(list => setTransactions(list ?? []))
      .catch(err => setError(err instanceof Error ? err.message : 'Unable to load transactions'))
      .finally(() => setLoading(false));
  }, [session]);

  const featured = useMemo(
    () => transactions.filter(item => item.status !== 'finished').slice(0, 20),
    [transactions],
  );

  if (initializing || !session || !TRANSACTION_ALLOWED_ROLES.includes(session.user.role)) {
    return <div className="p-8 text-white">Loading...</div>;
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!input.trim()) {
      return;
    }
    navigate(`/transactions/${input.trim()}`);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <NavigationBar session={session} onProfileClick={() => navigate('/profile')} />
      <main className="mx-auto max-w-5xl px-6 py-10">
        <header className="rounded-3xl border border-white/10 bg-white/5 p-6">
          <h1 className="text-2xl font-semibold text-white">View Exams</h1>
          <p className="mt-2 text-sm text-white/70">Browse all scheduled exams and open their details.</p>
        </header>

        <form className="mt-8 space-y-4 rounded-3xl border border-white/10 bg-white/5 p-6" onSubmit={handleSubmit}>
          <div>
            <label className="text-sm font-semibold text-white">Exam ID</label>
            <input
              type="text"
              value={input}
              onChange={event => setInput(event.target.value)}
              placeholder="TRX-001"
              className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
            />
          </div>
          <button
            type="submit"
            className="w-full rounded-full bg-brand-indigo px-6 py-2 text-sm font-semibold text-white transition hover:bg-brand-indigo/80"
          >
            Jump to Exam
          </button>
        </form>

        <section className="mt-10 rounded-3xl border border-white/10 bg-white/5 p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">Ongoing & Pending Exams</h2>
            <p className="text-xs text-white/50">Legend: Red = unfinished, Teal = ongoing, Green = finished</p>
          </div>
          {loading && <p className="mt-4 text-white/70">Loading...</p>}
          {error && !loading && <p className="mt-4 text-rose-300">{error}</p>}
          {!loading && !error && (
            <div className="mt-4 overflow-hidden rounded-2xl border border-white/10">
              <table className="w-full text-left text-sm text-white/80">
                <thead className="bg-white/5 text-xs uppercase text-white/60">
                  <tr>
                    <th className="px-4 py-3">Exam ID</th>
                    <th className="px-4 py-3">Subject Code</th>
                    <th className="px-4 py-3">Subject Name</th>
                    <th className="px-4 py-3">Assigned Classes</th>
                    <th className="px-4 py-3">Room</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Time</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {featured.length === 0 && (
                    <tr>
                      <td className="px-4 py-6 text-center text-white/60" colSpan={7}>
                        All caught up!
                      </td>
                    </tr>
                  )}
                  {featured.map((item, index) => {
                    const displayId = `EX${String(index + 1).padStart(3, '0')}`;
                    return (
                      <tr
                        key={item.transaction_id}
                        className="cursor-pointer border-t border-white/5 transition hover:bg-white/5"
                        onClick={() => navigate(`/transactions/${item.transaction_id}`)}
                      >
                        <td className="px-4 py-3 text-white/70">{displayId}</td>
                        <td className="px-4 py-3 text-white/70">{item.subject_code}</td>
                        <td className="px-4 py-3 font-semibold text-white">{item.subject_name ?? 'Untitled'}</td>
                        <td className="px-4 py-3 text-white/70">{(item.assigned_classes ?? []).join(', ') || '—'}</td>
                      <td className="px-4 py-3 text-white/70">{item.room_number ?? 'Unassigned'}</td>
                      <td className="px-4 py-3 text-white/70">{item.date}</td>
                      <td className="px-4 py-3 text-white/70">
                        {item.time_start} - {item.time_end}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${item.status === 'finished' ? 'bg-emerald-500/10 text-emerald-200 border border-emerald-500/30' : item.status === 'ongoing' ? 'bg-cyan-500/10 text-cyan-200 border border-cyan-500/30' : 'bg-rose-500/10 text-rose-200 border border-rose-500/30'}`}>
                          {item.status}
                        </span>
                      </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={event => {
                              event.stopPropagation();
                              navigate(`/transactions/${item.transaction_id}`);
                            }}
                            className="rounded-full border border-white/20 px-3 py-1 text-xs font-semibold text-white transition hover:bg-white/10"
                          >
                            Open Exam
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
