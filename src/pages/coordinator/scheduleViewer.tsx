import { FormEvent, ReactElement, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import NavigationBar from '../navigations';
import { useAuth } from '../../context/AuthContext';
import type { ExamTransaction, ProctorScheduleView } from '../../utils/type';
import { fetchUserByInitial, getAllExamTransactions, getProctorSchedule } from '../../api/tauriClient';
import { hasExamCoordinatorAccess } from '../../utils/permission';

const colorLegend = 'Legend: red = unfinished, teal = ongoing, green = finished';

export default function ScheduleViewer(): ReactElement {
  const { session, initializing } = useAuth();
  const navigate = useNavigate();
  const [assistantInput, setAssistantInput] = useState('');
  const [assistantSchedule, setAssistantSchedule] = useState<ProctorScheduleView[]>([]);
  const [assistantError, setAssistantError] = useState<string | null>(null);
  const [assistantLoading, setAssistantLoading] = useState(false);

  const [classInput, setClassInput] = useState('');
  const [classSubjectInput, setClassSubjectInput] = useState('');
  const [classResults, setClassResults] = useState<ExamTransaction[]>([]);
  const [allTransactions, setAllTransactions] = useState<ExamTransaction[]>([]);
  const [transactionsLoading, setTransactionsLoading] = useState(false);
  const [transactionsError, setTransactionsError] = useState<string | null>(null);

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
    setTransactionsLoading(true);
    getAllExamTransactions()
      .then(list => setAllTransactions(list ?? []))
      .catch(err => setTransactionsError(err instanceof Error ? err.message : 'Unable to load schedules'))
      .finally(() => setTransactionsLoading(false));
  }, [session, hasAccess]);

  const handleAssistantSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAssistantError(null);
    setAssistantSchedule([]);
    if (!assistantInput.trim()) {
      setAssistantError('Initial is required');
      return;
    }
    setAssistantLoading(true);
    try {
      const user = await fetchUserByInitial(assistantInput.trim());
      if (!user) {
        setAssistantError('No assistant found with that initial.');
        return;
      }
      const schedule = await getProctorSchedule(user.id);
      setAssistantSchedule(schedule ?? []);
    } catch (err) {
      setAssistantError(err instanceof Error ? err.message : 'Failed to load schedule');
    } finally {
      setAssistantLoading(false);
    }
  };

  const handleClassSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTransactionsError(null);
    if (!classInput.trim()) {
      setTransactionsError('Class code is required.');
      return;
    }
    const filtered = allTransactions.filter(txn => {
      const matchesClass = (txn.assigned_classes ?? []).some(cls => cls.toLowerCase() === classInput.trim().toLowerCase());
      if (!matchesClass) {
        return false;
      }
      if (classSubjectInput.trim()) {
        return txn.subject_code.toLowerCase().includes(classSubjectInput.trim().toLowerCase());
      }
      return true;
    });
    setClassResults(filtered);
  };

  const assistantLegend = (
    <p className="text-xs text-white/60">
      Status colours: <span className="text-rose-300">Red</span> unfinished, <span className="text-cyan-300">Teal</span> ongoing,
      <span className="text-emerald-300"> Green</span> finished.
    </p>
  );

  const classLegend = 'Colour legend: red = exam scheduled, white = available';

  const classDisplay = useMemo(() => classResults.sort((a, b) => a.time_start.localeCompare(b.time_start)), [classResults]);

  if (initializing || !session || !hasAccess) {
    return <div className="p-8 text-white">Loading...</div>;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <NavigationBar session={session} onProfileClick={() => navigate('/profile')} />
      <main className="mx-auto max-w-6xl px-6 py-10">
        <header className="rounded-3xl border border-white/10 bg-white/5 p-6">
          <h1 className="text-2xl font-semibold text-white">Schedule Viewer</h1>
          <p className="mt-2 text-sm text-white/70">
            Lookup assistant schedules by initial and inspect class schedules by class name.
          </p>
        </header>

        <section className="mt-8 grid gap-6 lg:grid-cols-2">
          <div className="rounded-3xl border border-white/10 bg-white/5 p-6">
            <h2 className="text-lg font-semibold text-white">Assistant Schedule</h2>
            <p className="text-sm text-white/60">Search by initial to see all assigned proctoring duties. {colorLegend}</p>
            <form className="mt-4 space-y-3" onSubmit={handleAssistantSubmit}>
              <input
                type="text"
                placeholder="Enter assistant initial (e.g., JB20)"
                value={assistantInput}
                onChange={event => setAssistantInput(event.target.value)}
                className="w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
              />
              <button
                type="submit"
                className="w-full rounded-full bg-brand-indigo px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-indigo/80"
              >
                Search
              </button>
            </form>
            {assistantLoading && <p className="mt-4 text-white/70">Loading schedule...</p>}
            {assistantError && <p className="mt-4 text-rose-300">{assistantError}</p>}
            {!assistantLoading && assistantSchedule.length > 0 && (
              <div className="mt-4 overflow-hidden rounded-2xl border border-white/10">
                {assistantLegend}
                <table className="mt-2 w-full text-left text-sm text-white/80">
                  <thead className="bg-white/5 text-xs uppercase text-white/60">
                    <tr>
                      <th className="px-4 py-3">Subject</th>
                      <th className="px-4 py-3">Room</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Time</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {assistantSchedule.map(item => (
                      <tr key={item.transaction_id} className="border-t border-white/5">
                        <td className="px-4 py-3">{item.subject_name ?? item.subject_code}</td>
                        <td className="px-4 py-3">{item.room_number}</td>
                        <td className="px-4 py-3">{item.date}</td>
                        <td className="px-4 py-3">
                          {item.time_start} - {item.time_end}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${item.status === 'finished' ? 'bg-emerald-500/10 text-emerald-200 border border-emerald-500/30' : item.status === 'ongoing' ? 'bg-cyan-500/10 text-cyan-200 border border-cyan-500/30' : 'bg-rose-500/10 text-rose-200 border border-rose-500/30'}`}>
                            {item.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-3xl border border-white/10 bg-white/5 p-6">
            <h2 className="text-lg font-semibold text-white">Class Schedule</h2>
            <p className="text-sm text-white/60">Inspect exams mapped to a specific class. {classLegend}</p>
            <form className="mt-4 space-y-3" onSubmit={handleClassSubmit}>
              <input
                type="text"
                placeholder="Class code"
                value={classInput}
                onChange={event => setClassInput(event.target.value)}
                className="w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
              />
              <input
                type="text"
                placeholder="Subject code (optional)"
                value={classSubjectInput}
                onChange={event => setClassSubjectInput(event.target.value)}
                className="w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
              />
              <button
                type="submit"
                className="w-full rounded-full bg-brand-indigo px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-indigo/80"
              >
                Search
              </button>
            </form>
            {transactionsLoading && <p className="mt-4 text-white/70">Loading transaction data...</p>}
            {transactionsError && <p className="mt-4 text-rose-300">{transactionsError}</p>}
            {!transactionsLoading && classDisplay.length > 0 && (
              <div className="mt-4 overflow-hidden rounded-2xl border border-white/10">
                <table className="w-full text-left text-sm text-white/80">
                  <thead className="bg-white/5 text-xs uppercase text-white/60">
                    <tr>
                      <th className="px-4 py-3">Subject</th>
                      <th className="px-4 py-3">Room</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Time</th>
                      <th className="px-4 py-3">Classes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {classDisplay.map(item => (
                      <tr key={item.id} className="border-t border-white/5">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-white">{item.subject_name ?? item.subject_code}</p>
                          <p className="text-xs text-white/60">{item.subject_code}</p>
                        </td>
                        <td className="px-4 py-3 text-white/70">{item.room_number ?? 'Unassigned'}</td>
                        <td className="px-4 py-3 text-white/70">{item.date}</td>
                        <td className="px-4 py-3 text-white/70">
                          {item.time_start} - {item.time_end}
                        </td>
                        <td className="px-4 py-3 text-white/70">{(item.assigned_classes ?? []).join(', ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
