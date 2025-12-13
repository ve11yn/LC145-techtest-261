import { FormEvent, ReactElement, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import NavigationBar from '../navigations';
import Modal from '../../components/modal';
import { useAuth } from '../../context/AuthContext';
import type {
  EnhancedTransactionDetailResponse,
  ExamTransaction,
  ProctorScheduleView,
  ApiSubject,
  ApiRoom,
  ApiEnrollment,
  StudentExamTransactionView,
  UserPublic,
} from '../../utils/type';
import {
  assignProctors,
  fetchEnrollment,
  fetchRooms,
  fetchSubjects,
  getAllExamTransactions,
  getLocalUsers,
  getProctorSchedule,
  getTransactionDetails,
  getStudentExamSchedule,
} from '../../api/tauriClient';
import { hasExamCoordinatorAccess } from '../../utils/permission';

interface AllocationResult {
  transaction: ExamTransaction;
  assistant?: UserPublic;
  reason?: string;
}

interface StudentPreview {
  mapped: Array<{ nim: string; name: string; seat: number }>;
  blocked: Array<{ nim: string; name: string; reason: string }>;
}

export default function ExamScheduler(): ReactElement {
  const { session, initializing } = useAuth();
  const navigate = useNavigate();
  const [transactions, setTransactions] = useState<ExamTransaction[]>([]);
  const [assistants, setAssistants] = useState<UserPublic[]>([]);
  const [subjects, setSubjects] = useState<ApiSubject[]>([]);
  const [rooms, setRooms] = useState<ApiRoom[]>([]);
  const [enrollments, setEnrollments] = useState<ApiEnrollment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedTransactions, setSelectedTransactions] = useState<Set<string>>(new Set());
  const [selectedAssistants, setSelectedAssistants] = useState<Set<string>>(new Set());
  const [allocationResults, setAllocationResults] = useState<AllocationResult[]>([]);
  const [allocationLoading, setAllocationLoading] = useState(false);
  const [assignmentMessage, setAssignmentMessage] = useState<string | null>(null);

  const [studentForm, setStudentForm] = useState({
    subject: '',
    classes: new Set<string>(),
    date: '',
    timeStart: '',
    timeEnd: '',
    room: '',
  });
  const [studentPreview, setStudentPreview] = useState<StudentPreview | null>(null);
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [studentMessage, setStudentMessage] = useState<string | null>(null);
  const [studentLoading, setStudentLoading] = useState(false);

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
    Promise.all([getAllExamTransactions(), getLocalUsers(), fetchSubjects(), fetchRooms(), fetchEnrollment()])
      .then(([txnList, users, subjectList, roomList, enrollmentList]) => {
        setTransactions(txnList ?? []);
        setAssistants((users ?? []).filter(user => user.role === 'assistant'));
        setSubjects(subjectList ?? []);
        setRooms(roomList ?? []);
        setEnrollments(enrollmentList ?? []);
      })
      .catch(err => setError(err instanceof Error ? err.message : 'Unable to load scheduler data'))
      .finally(() => setLoading(false));
  }, [session, hasAccess]);

  const toggleTransaction = (transactionId: string) => {
    setSelectedTransactions(prev => {
      const next = new Set(prev);
      if (next.has(transactionId)) {
        next.delete(transactionId);
      } else {
        next.add(transactionId);
      }
      return next;
    });
  };

  const toggleAssistant = (assistantId: string) => {
    setSelectedAssistants(prev => {
      const next = new Set(prev);
      if (next.has(assistantId)) {
        next.delete(assistantId);
      } else {
        next.add(assistantId);
      }
      return next;
    });
  };

  const runAllocation = async () => {
    if (selectedTransactions.size === 0 || selectedAssistants.size === 0) {
      setAssignmentMessage('Select at least one transaction and assistant.');
      return;
    }
    setAllocationLoading(true);
    setAssignmentMessage(null);
    try {
      const transactionsMap = new Map<string, ExamTransaction>();
      transactions.forEach(txn => transactionsMap.set(txn.id, txn));
      const chosenTransactions = Array.from(selectedTransactions)
        .map(id => transactionsMap.get(id))
        .filter((txn): txn is ExamTransaction => Boolean(txn))
        .sort((a, b) => a.time_start.localeCompare(b.time_start));

      const assistantMap = new Map<string, UserPublic>();
      assistants.forEach(assistant => assistantMap.set(assistant.id, assistant));
      const chosenAssistants = Array.from(selectedAssistants)
        .map(id => assistantMap.get(id))
        .filter((assistant): assistant is UserPublic => Boolean(assistant));

      const scheduleMap = new Map<string, ProctorScheduleView[]>();
      await Promise.all(
        chosenAssistants.map(async assistant => {
          const schedule = await getProctorSchedule(assistant.id);
          scheduleMap.set(assistant.id, schedule ?? []);
        })
      );

      const detailMap = new Map<string, EnhancedTransactionDetailResponse>();
      await Promise.all(
        chosenTransactions.map(async txn => {
          const detail = await getTransactionDetails(txn.id);
          detailMap.set(txn.id, detail);
        })
      );

      const results: AllocationResult[] = [];
      const workload = new Map<string, number>();

      const computeDurationHours = (start: string, end: string) => {
        const [startHour, startMinute] = start.split(':').map(Number);
        const [endHour, endMinute] = end.split(':').map(Number);
        const minutes = endHour * 60 + endMinute - (startHour * 60 + startMinute);
        return Math.max(1, Math.ceil(minutes / 60));
      };

      const getDurationHours = (txn: ExamTransaction) => computeDurationHours(txn.time_start, txn.time_end);

      const overlaps = (txn: ExamTransaction, schedule: ProctorScheduleView | ExamTransaction) => {
        const start = `${txn.date}T${txn.time_start}`;
        const end = `${txn.date}T${txn.time_end}`;
        const otherStart = 'transaction_id' in schedule ? `${schedule.date}T${schedule.time_start}` : `${schedule.date}T${schedule.time_start}`;
        const otherEnd = 'transaction_id' in schedule ? `${schedule.date}T${schedule.time_end}` : `${schedule.date}T${schedule.time_end}`;
        return !(end <= otherStart || start >= otherEnd);
      };

      const subjectPrefix = (code: string) => code.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toLowerCase();

      for (const txn of chosenTransactions) {
        const transactionDetail = detailMap.get(txn.id);
        const studentNims = new Set((transactionDetail?.students ?? []).map(student => student.student_nim));
        const prefix = subjectPrefix(txn.subject_code);
        const duration = getDurationHours(txn);

        const eligible = chosenAssistants.filter(assistant => {
          const schedule = scheduleMap.get(assistant.id) ?? [];
          const hasSubject = schedule.some(entry => subjectPrefix(entry.subject_code) === prefix);
          if (hasSubject) {
            return false;
          }
          const hasClash = schedule.some(entry => overlaps(txn, entry));
          if (hasClash) {
            return false;
          }
          if (assistant.nim && studentNims.has(assistant.nim)) {
            return false;
          }
          return true;
        });

        if (eligible.length === 0) {
          results.push({ transaction: txn, reason: 'No eligible assistant without conflicts' });
          continue;
        }

        eligible.sort((a, b) => {
          const loadA =
            workload.get(a.id) ??
            (scheduleMap.get(a.id)?.reduce((sum, entry) => sum + computeDurationHours(entry.time_start, entry.time_end), 0) ?? 0);
          const loadB =
            workload.get(b.id) ??
            (scheduleMap.get(b.id)?.reduce((sum, entry) => sum + computeDurationHours(entry.time_start, entry.time_end), 0) ?? 0);
          if (loadA === loadB) {
            return a.name.localeCompare(b.name);
          }
          return loadA - loadB;
        });

        const chosenAssistant = eligible[0];
        workload.set(chosenAssistant.id, (workload.get(chosenAssistant.id) ?? 0) + duration);
        scheduleMap.set(chosenAssistant.id, [
          ...(scheduleMap.get(chosenAssistant.id) ?? []),
          {
            transaction_id: txn.id,
            subject_code: txn.subject_code,
            subject_name: txn.subject_name ?? '',
            assigned_classes: txn.assigned_classes,
            room_number: txn.room_number ?? '—',
            date: txn.date,
            time_start: txn.time_start,
            time_end: txn.time_end,
            status: txn.status,
          },
        ]);
        results.push({ transaction: txn, assistant: chosenAssistant });
      }

      setAllocationResults(results);
    } catch (err) {
      setAssignmentMessage(err instanceof Error ? err.message : 'Allocation failed');
    } finally {
      setAllocationLoading(false);
    }
  };

  const applyAssignments = async () => {
    const payload = allocationResults
      .filter(result => result.assistant)
      .map(result => ({ transactionId: result.transaction.id, assistantId: result.assistant!.id }));
    if (payload.length === 0) {
      setAssignmentMessage('No successful assignments to apply.');
      return;
    }
    try {
      const response = await assignProctors(payload);
      setAssignmentMessage(`Applied ${response.updated} assignment${response.updated === 1 ? '' : 's'}.`);
    } catch (err) {
      setAssignmentMessage(err instanceof Error ? err.message : 'Failed to apply assignments');
    }
  };

  const subjectClasses = useMemo(() => {
    if (!studentForm.subject) {
      return [];
    }
    return Array.from(
      new Set(
        (enrollments ?? [])
          .filter(enrollment => (enrollment.subject_code ?? '').toLowerCase() === studentForm.subject.toLowerCase())
          .map(enrollment => enrollment.class_code ?? '')
          .filter(Boolean),
      ),
    );
  }, [studentForm.subject, enrollments]);

  const toggleClass = (className: string) => {
    setStudentForm(prev => {
      const next = new Set(prev.classes);
      if (next.has(className)) {
        next.delete(className);
      } else {
        next.add(className);
      }
      return { ...prev, classes: next };
    });
  };

  const handleStudentSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStudentMessage(null);
    if (!studentForm.subject || studentForm.classes.size === 0 || !studentForm.date || !studentForm.timeStart || !studentForm.timeEnd || !studentForm.room) {
      setStudentMessage('All fields must be filled.');
      return;
    }
    const targetRoom = rooms.find(room => room.room_number === studentForm.room);
    const selectedStudents = enrollments
      .filter(enrollment =>
        (enrollment.subject_code ?? '').toLowerCase() === studentForm.subject.toLowerCase() &&
        studentForm.classes.has(enrollment.class_code ?? ''),
      )
      .map(enrollment => enrollment.nim)
      .filter((nim): nim is string => Boolean(nim));
    if (selectedStudents.length === 0) {
      setStudentMessage('No students found for the chosen classes.');
      return;
    }
    const startDate = new Date(`${studentForm.date}T${studentForm.timeStart}`);
    const endDate = new Date(`${studentForm.date}T${studentForm.timeEnd}`);
    if (startDate <= new Date()) {
      setStudentMessage('The exam must be scheduled in the future.');
      return;
    }
    if (endDate <= startDate) {
      setStudentMessage('End time must be after start time.');
      return;
    }
    setStudentLoading(true);
    try {
      const capacity = targetRoom?.room_capacity ?? selectedStudents.length;
      const preview: StudentPreview = { mapped: [], blocked: [] };
      let seatCounter = 1;
      for (const nim of selectedStudents) {
        const schedules: StudentExamTransactionView[] | undefined = await getStudentExamSchedule(nim);
        const name = schedules?.[0]?.subject_name ? `${nim}` : nim;
        const hasSameSubject = (schedules ?? []).some(schedule => schedule.subject_code === studentForm.subject);
        const clash = (schedules ?? []).some(schedule => {
          const otherStart = new Date(`${schedule.date}T${schedule.time_start}`);
          const otherEnd = new Date(`${schedule.date}T${schedule.time_end}`);
          return !(endDate <= otherStart || startDate >= otherEnd);
        });
        if (hasSameSubject) {
          preview.blocked.push({ nim, name, reason: 'Already scheduled for this subject' });
          continue;
        }
        if (clash) {
          preview.blocked.push({ nim, name, reason: 'Schedule clash' });
          continue;
        }
        if (seatCounter > capacity) {
          preview.blocked.push({ nim, name, reason: 'Room capacity exceeded' });
          continue;
        }
        preview.mapped.push({ nim, name, seat: seatCounter });
        seatCounter += 1;
      }
      setStudentPreview(preview);
      setStudentModalOpen(true);
    } catch (err) {
      setStudentMessage(err instanceof Error ? err.message : 'Failed to evaluate students');
    } finally {
      setStudentLoading(false);
    }
  };

  const confirmStudentMapping = async () => {
    setStudentModalOpen(false);
    setStudentMessage('Preview generated. Integrate with backend creation to persist the schedule.');
  };

  if (initializing || !session || !hasAccess) {
    return <div className="p-8 text-white">Loading...</div>;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <NavigationBar session={session} onProfileClick={() => navigate('/profile')} />
      <main className="mx-auto max-w-6xl px-6 py-10">
        <header className="rounded-3xl border border-white/10 bg-white/5 p-6">
          <h1 className="text-2xl font-semibold text-white">Exam Scheduler</h1>
          <p className="mt-2 text-sm text-white/70">Allocate assistants and preview student seat mapping.</p>
        </header>

        {error && <p className="mt-4 text-rose-300">{error}</p>}
        {loading && <p className="mt-4 text-white/70">Loading scheduler data...</p>}

        {!loading && !error && (
          <>
            <section className="mt-8 rounded-3xl border border-white/10 bg-white/5 p-6">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-white">Assistant Allocation</h2>
                  <p className="text-sm text-white/60">Select transactions and assistants, then run the algorithm.</p>
                </div>
                <button
                  type="button"
                  onClick={runAllocation}
                  className="rounded-full bg-brand-indigo px-6 py-2 text-sm font-semibold text-white transition hover:bg-brand-indigo/80"
                >
                  Run Allocation
                </button>
              </div>
              {allocationLoading && <p className="mt-4 text-white/70">Evaluating constraints...</p>}
              {assignmentMessage && <p className="mt-4 text-white/70">{assignmentMessage}</p>}

              <div className="mt-4 grid gap-4 lg:grid-cols-2">
                <SelectionPanel title="Transactions" legend="Red rows = unfinished" items={transactions} selected={selectedTransactions} onToggle={toggleTransaction} />
                <AssistantPanel assistants={assistants} selected={selectedAssistants} onToggle={toggleAssistant} />
              </div>

              {allocationResults.length > 0 && (
                <div className="mt-6 overflow-hidden rounded-2xl border border-white/10">
                  <table className="w-full text-left text-sm text-white/80">
                    <thead className="bg-white/5 text-xs uppercase text-white/60">
                      <tr>
                        <th className="px-4 py-3">Transaction</th>
                        <th className="px-4 py-3">Time</th>
                        <th className="px-4 py-3">Allocation</th>
                      </tr>
                    </thead>
                    <tbody>
                      {allocationResults.map(result => (
                        <tr key={result.transaction.id} className="border-t border-white/5">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-white">{result.transaction.subject_name ?? result.transaction.subject_code}</p>
                            <p className="text-xs text-white/60">{result.transaction.date}</p>
                          </td>
                          <td className="px-4 py-3 text-white/70">
                            {result.transaction.time_start} - {result.transaction.time_end}
                          </td>
                          <td className="px-4 py-3 text-white/70">
                            {result.assistant ? (
                              <span className="rounded-full border border-emerald-400/40 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-200">
                                {result.assistant.name}
                              </span>
                            ) : (
                              <span className="text-rose-300">{result.reason}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="border-t border-white/10 p-4">
                    <button
                      type="button"
                      onClick={applyAssignments}
                      className="rounded-full border border-white/30 px-5 py-2 text-sm font-semibold text-white transition hover:bg-white/10"
                    >
                      Apply Assignments
                    </button>
                  </div>
                </div>
              )}
            </section>

            <section className="mt-10 rounded-3xl border border-white/10 bg-white/5 p-6">
              <h2 className="text-lg font-semibold text-white">Student Exam Scheduler</h2>
              <p className="text-sm text-white/60">Select a subject, classes, date, time, and room to preview seat mapping. Room legend: red = conflict, white = available.</p>
              <form className="mt-4 space-y-4" onSubmit={handleStudentSubmit}>
                <div>
                  <label className="text-sm font-semibold text-white">Subject</label>
                  <select
                    value={studentForm.subject}
                    onChange={event => setStudentForm(prev => ({ ...prev, subject: event.target.value, classes: new Set() }))}
                    className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
                  >
                    <option value="">Select a subject</option>
                    {subjects.map(subject => (
                      <option key={subject.subject_code} value={subject.subject_code}>
                        {subject.subject_code} – {subject.subject_name ?? 'Untitled'}
                      </option>
                    ))}
                  </select>
                </div>
                {subjectClasses.length > 0 && (
                  <div>
                    <label className="text-sm font-semibold text-white">Classes</label>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {subjectClasses.map(className => (
                        <button
                          key={className}
                          type="button"
                          onClick={() => toggleClass(className)}
                          className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                            studentForm.classes.has(className)
                              ? 'border-brand-indigo bg-brand-indigo/20 text-white'
                              : 'border-white/20 text-white/70'
                          }`}
                        >
                          {className}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label className="text-sm font-semibold text-white">Date</label>
                    <input
                      type="date"
                      value={studentForm.date}
                      onChange={event => setStudentForm(prev => ({ ...prev, date: event.target.value }))}
                      className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
                    />
                  </div>
                  <div className="grid gap-2 md:grid-cols-2">
                    <div>
                      <label className="text-sm font-semibold text-white">Start Time</label>
                      <input
                        type="time"
                        value={studentForm.timeStart}
                        onChange={event => setStudentForm(prev => ({ ...prev, timeStart: event.target.value }))}
                        className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="text-sm font-semibold text-white">End Time</label>
                      <input
                        type="time"
                        value={studentForm.timeEnd}
                        onChange={event => setStudentForm(prev => ({ ...prev, timeEnd: event.target.value }))}
                        className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
                      />
                    </div>
                  </div>
                </div>
                <div>
                  <label className="text-sm font-semibold text-white">Room</label>
                  <select
                    value={studentForm.room}
                    onChange={event => setStudentForm(prev => ({ ...prev, room: event.target.value }))}
                    className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
                  >
                    <option value="">Select a room</option>
                    {rooms.map(room => (
                      <option key={room.room_number} value={room.room_number}>
                        {room.room_number} (capacity: {room.room_capacity ?? 'N/A'})
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={studentLoading}
                  className="rounded-full bg-brand-indigo px-6 py-2 text-sm font-semibold text-white transition hover:bg-brand-indigo/80 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {studentLoading ? 'Evaluating...' : 'Preview Mapping'}
                </button>
                {studentMessage && <p className="text-sm text-white/70">{studentMessage}</p>}
              </form>
            </section>
          </>
        )}
      </main>

      <Modal
        open={studentModalOpen}
        title="Seat Mapping Preview"
        description="Review the proposed allocation before confirming."
        onClose={() => setStudentModalOpen(false)}
      >
        <div className="space-y-3 text-sm text-white/80">
          <p>
            Mapped students: <span className="font-semibold text-emerald-300">{studentPreview?.mapped.length ?? 0}</span>
          </p>
          <p>
            Blocked students: <span className="font-semibold text-rose-300">{studentPreview?.blocked.length ?? 0}</span>
          </p>
          {studentPreview && (
            <>
              <div>
                <h4 className="text-sm font-semibold text-white">Mapped</h4>
                <ul className="mt-1 space-y-1 text-xs">
                  {studentPreview.mapped.slice(0, 5).map(item => (
                    <li key={item.nim}>Seat {item.seat} – {item.nim}</li>
                  ))}
                  {studentPreview.mapped.length > 5 && <li>...and more</li>}
                </ul>
              </div>
              <div>
                <h4 className="text-sm font-semibold text-white">Blocked</h4>
                <ul className="mt-1 space-y-1 text-xs">
                  {studentPreview.blocked.slice(0, 5).map(item => (
                    <li key={item.nim} className="text-rose-300">
                      {item.nim} – {item.reason}
                    </li>
                  ))}
                  {studentPreview.blocked.length > 5 && <li>...and more</li>}
                </ul>
              </div>
            </>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setStudentModalOpen(false)} className="rounded-full border border-white/20 px-4 py-2 text-sm text-white">
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmStudentMapping}
              className="rounded-full bg-brand-indigo px-4 py-2 text-sm font-semibold text-white"
            >
              Confirm Preview
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function SelectionPanel({
  title,
  legend,
  items,
  selected,
  onToggle,
}: {
  title: string;
  legend: string;
  items: ExamTransaction[];
  selected: Set<string>;
  onToggle: (id: string) => void;
}): ReactElement {
  return (
    <div className="rounded-2xl border border-white/10 bg-slate-900/40 p-4">
      <h3 className="text-sm font-semibold text-white">{title}</h3>
      <p className="text-xs text-white/60">{legend}</p>
      <div className="mt-3 max-h-72 overflow-y-auto space-y-2">
        {items.map(item => (
          <label
            key={item.id}
            className={`flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-sm ${
              selected.has(item.id) ? 'border-brand-indigo bg-brand-indigo/20' : 'border-white/10'
            } ${item.status === 'unfinished' ? 'bg-rose-500/10' : ''}`}
          >
            <div>
              <p className="font-semibold text-white">{item.subject_name ?? item.subject_code}</p>
              <p className="text-xs text-white/60">
                {item.date} • {item.time_start}-{item.time_end}
              </p>
            </div>
            <input
              type="checkbox"
              checked={selected.has(item.id)}
              onChange={() => onToggle(item.id)}
              className="h-4 w-4"
            />
          </label>
        ))}
      </div>
    </div>
  );
}

function AssistantPanel({
  assistants,
  selected,
  onToggle,
}: {
  assistants: UserPublic[];
  selected: Set<string>;
  onToggle: (id: string) => void;
}): ReactElement {
  return (
    <div className="rounded-2xl border border-white/10 bg-slate-900/40 p-4">
      <h3 className="text-sm font-semibold text-white">Assistants</h3>
      <p className="text-xs text-white/60">Prioritize assistants with lighter workload.</p>
      <div className="mt-3 max-h-72 overflow-y-auto space-y-2">
        {assistants.map(assistant => (
          <label
            key={assistant.id}
            className={`flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-sm ${
              selected.has(assistant.id) ? 'border-brand-indigo bg-brand-indigo/20' : 'border-white/10'
            }`}
          >
            <div>
              <p className="font-semibold text-white">{assistant.name}</p>
              <p className="text-xs text-white/60">{assistant.initial ?? assistant.bn_number}</p>
            </div>
            <input
              type="checkbox"
              checked={selected.has(assistant.id)}
              onChange={() => onToggle(assistant.id)}
              className="h-4 w-4"
            />
          </label>
        ))}
      </div>
    </div>
  );
}
