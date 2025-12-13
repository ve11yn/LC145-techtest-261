import { ChangeEvent, ReactElement, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import NavigationBar from '../navigations';
import { useAuth } from '../../context/AuthContext';
import type { ExamTransaction, ApiRoom } from '../../utils/type';
import { fetchRooms, getAllExamTransactions } from '../../api/tauriClient';
import { hasExamCoordinatorAccess } from '../../utils/permission';

export default function RoomManagement(): ReactElement {
  const { session, initializing } = useAuth();
  const navigate = useNavigate();
  const [rooms, setRooms] = useState<ApiRoom[]>([]);
  const [transactions, setTransactions] = useState<ExamTransaction[]>([]);
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [selectedRooms, setSelectedRooms] = useState<Set<string>>(new Set());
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

  const toggleRoom = (roomNumber: string) => {
    setSelectedRooms(prev => {
      const next = new Set(prev);
      if (next.has(roomNumber)) {
        next.delete(roomNumber);
      } else {
        next.add(roomNumber);
      }
      return next;
    });
  };

  const filteredRooms = useMemo(() => {
    if (selectedRooms.size === 0) {
      return rooms;
    }
    return rooms.filter(room => selectedRooms.has(room.room_number));
  }, [rooms, selectedRooms]);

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
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="text-sm font-semibold text-white">Date</label>
              <input
                type="date"
                value={selectedDate}
                onChange={(event: ChangeEvent<HTMLInputElement>) => setSelectedDate(event.target.value)}
                className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-sm font-semibold text-white">Filter by room</label>
              <div className="mt-2 flex flex-wrap gap-2">
                {rooms.map(room => (
                  <button
                    key={room.room_number}
                    type="button"
                    onClick={() => toggleRoom(room.room_number)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                      selectedRooms.has(room.room_number)
                        ? 'border-brand-indigo bg-brand-indigo/20 text-white'
                        : 'border-white/20 text-white/70'
                    }`}
                  >
                    {room.room_number}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {loading && <p className="mt-4 text-white/70">Loading room schedules...</p>}
        {error && !loading && <p className="mt-4 text-rose-300">{error}</p>}

        {!loading && !error && (
          <section className="mt-6 rounded-3xl border border-white/10 bg-white/5">
            <div className="overflow-hidden rounded-3xl">
              <table className="w-full text-left text-sm text-white/80">
                <thead className="bg-white/5 text-xs uppercase text-white/60">
                  <tr>
                    <th className="px-4 py-3">Room</th>
                    <th className="px-4 py-3">Capacity</th>
                    <th className="px-4 py-3">Schedule</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRooms.length === 0 && (
                    <tr>
                      <td className="px-4 py-6 text-center text-white/60" colSpan={3}>
                        Select rooms to view their availability.
                      </td>
                    </tr>
                  )}
                  {filteredRooms.map(room => {
                    const schedule = scheduleForRoom(room.room_number);
                    return (
                      <tr key={room.room_number} className="border-t border-white/5">
                        <td className="px-4 py-3 font-semibold text-white">{room.room_number}</td>
                        <td className="px-4 py-3 text-white/70">{room.room_capacity ?? 'N/A'}</td>
                        <td className="px-4 py-3">
                          {schedule.length === 0 ? (
                            <span className="rounded-full border border-white/20 px-3 py-1 text-xs text-white" title="Available">
                              Available all day
                            </span>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              {schedule.map(txn => (
                                <span
                                  key={txn.id}
                                  className="rounded-full bg-rose-500/20 px-3 py-1 text-xs font-semibold text-rose-200"
                                  title={`Subject: ${txn.subject_code}\nTime: ${txn.time_start} - ${txn.time_end}\nClasses: ${(txn.assigned_classes ?? []).join(', ')}`}
                                >
                                  {txn.time_start}-{txn.time_end}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
