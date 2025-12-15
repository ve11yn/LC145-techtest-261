import { ChangeEvent, ReactElement, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import NavigationBar from '../navigations';
import { useAuth } from '../../context/AuthContext';
import type { ExamTransaction, ApiRoom } from '../../utils/type';
import { fetchRooms, getAllExamTransactions } from '../../api/tauriClient';
import { hasExamCoordinatorAccess } from '../../utils/permission';

const toMinutes = (time: string): number => {
  const [hours, minutes] = time.split(':');
  return Number(hours) * 60 + Number(minutes);
};

const findConflicts = (schedule: ExamTransaction[]): Set<string> => {
  const conflicts = new Set<string>();
  for (let i = 0; i < schedule.length; i += 1) {
    for (let j = i + 1; j < schedule.length; j += 1) {
      const first = schedule[i];
      const second = schedule[j];
      const firstStart = toMinutes(first.time_start);
      const firstEnd = toMinutes(first.time_end);
      const secondStart = toMinutes(second.time_start);
      const secondEnd = toMinutes(second.time_end);
      if (firstStart < secondEnd && secondStart < firstEnd) {
        conflicts.add(first.id);
        conflicts.add(second.id);
      }
    }
  }
  return conflicts;
};

export default function RoomManagement(): ReactElement {
  const { session, initializing } = useAuth();
  const navigate = useNavigate();
  const [rooms, setRooms] = useState<ApiRoom[]>([]);
  const [transactions, setTransactions] = useState<ExamTransaction[]>([]);
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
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
    Promise.all([fetchRooms(), getAllExamTransactions()])
      .then(([roomList, txnList]) => {
        setRooms(roomList ?? []);
        setTransactions(txnList ?? []);
      })
      .catch(err => setError(err instanceof Error ? err.message : 'Unable to load room schedules'))
      .finally(() => setLoading(false));
  }, [session, hasAccess]);

  const filteredRooms = rooms;

  const scheduleForRoom = (roomNumber: string) =>
    transactions.filter(txn => txn.room_number === roomNumber && txn.date === selectedDate);

  if (initializing || !session || !hasAccess) {
    return <div className="p-8 text-white">Loading...</div>;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <NavigationBar session={session} onProfileClick={() => navigate('/profile')} />
      <main className="mx-auto max-w-6xl px-6 py-10">
        <header className="rounded-3xl border border-white/10 bg-white/5 p-6">
          <h1 className="text-2xl font-semibold text-white">Room Management</h1>
          <p className="mt-2 text-sm text-white/70">Select a date and rooms to view all schedules. Red = exam, white = available.</p>
        </header>

        <section className="mt-8 rounded-3xl border border-white/10 bg-white/5 p-6">
          <label className="text-sm font-semibold text-white">Date</label>
          <input
            type="date"
            value={selectedDate}
            onChange={(event: ChangeEvent<HTMLInputElement>) => setSelectedDate(event.target.value)}
            className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
          />
        </section>

        {loading && <p className="mt-4 text-white/70">Loading room schedules...</p>}
        {error && !loading && <p className="mt-4 text-rose-300">{error}</p>}

        {!loading && !error && (
          <section className="mt-6">
            {filteredRooms.length === 0 ? (
              <p className="rounded-3xl border border-dashed border-white/10 bg-white/5 p-6 text-center text-sm text-white/70">
                No rooms available.
              </p>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {filteredRooms.map(room => {
                  const schedule = scheduleForRoom(room.room_number);
                  const conflictIds = findConflicts(schedule);
                  const hasConflict = conflictIds.size > 0;
                  const available = schedule.length === 0;
                  return (
                    <article
                      key={room.room_number}
                      className={`rounded-3xl border p-5 transition ${
                        available
                          ? 'border-emerald-400/20 bg-emerald-500/5'
                          : hasConflict
                            ? 'border-rose-400/50 bg-rose-600/10'
                            : 'border-rose-400/30 bg-rose-500/5'
                      }`}
                    >
                      <header className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-xs uppercase tracking-wide text-white/60">Room</p>
                          <h2 className="text-xl font-semibold text-white">{room.room_number}</h2>
                          <p className="text-xs text-white/60">Capacity {room.room_capacity ?? 'N/A'} • {selectedDate}</p>
                        </div>
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-semibold ${
                            available
                              ? 'bg-emerald-500/20 text-emerald-200'
                              : hasConflict
                                ? 'bg-rose-600/40 text-rose-50'
                                : 'bg-rose-500/30 text-rose-100'
                          }`}
                        >
                          {available ? 'Available' : hasConflict ? 'Conflict' : 'Occupied'}
                        </span>
                      </header>
                      <div className="mt-4 space-y-3">
                        {available && (
                          <p className="rounded-2xl border border-emerald-400/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100">
                            Room is free for the entire day.
                          </p>
                        )}
                        {!available &&
                          schedule.map(txn => (
                            <div
                              key={txn.id}
                              className={`rounded-2xl border p-4 text-sm ${
                                conflictIds.has(txn.id)
                                  ? 'border-rose-400/40 bg-rose-500/20'
                                  : 'border-white/10 bg-slate-900/60'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="font-semibold text-white">
                                  {txn.time_start} – {txn.time_end}
                                </p>
                                <span className="rounded-full bg-rose-500/20 px-3 py-1 text-xs font-semibold text-rose-200">
                                  Subject {txn.subject_code}
                                </span>
                              </div>
                              <p className="mt-1 text-xs text-white/60">
                                {txn.assigned_classes && txn.assigned_classes.length > 0 ? 'Classes' : 'No classes assigned'}
                              </p>
                              <div className="mt-2 flex flex-wrap gap-2">
                                {(txn.assigned_classes ?? ['Unassigned']).map(item => (
                                  <span
                                    key={item}
                                    className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white"
                                  >
                                    {item}
                                  </span>
                                ))}
                              </div>
                            </div>
                          ))}
                        {hasConflict && (
                          <p className="rounded-2xl border border-rose-400/40 bg-rose-600/20 px-4 py-3 text-sm text-rose-100">
                            Conflict detected: multiple exams overlap at the same time. Please adjust the schedule for this room.
                          </p>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
