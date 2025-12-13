import { FormEvent, ReactElement, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import NavigationBar from '../navigations';
import { useAuth } from '../../context/AuthContext';
import type { ApiSubject, ApiRoom, ApiEnrollment, UserPublic } from '../../utils/type';
import { createExamTransaction, fetchEnrollment, fetchRooms, fetchSubjects, getLocalUsers } from '../../api/tauriClient';
import { hasExamCoordinatorAccess } from '../../utils/permission';

interface FormState {
  subject: string;
  classes: Set<string>;
  room: string;
  date: string;
  timeStart: string;
  timeEnd: string;
  assistant: string;
}

const initialForm: FormState = {
  subject: '',
  classes: new Set(),
  room: '',
  date: '',
  timeStart: '',
  timeEnd: '',
  assistant: '',
};

export default function ExamCreator(): ReactElement {
  const { session, initializing } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState<FormState>(initialForm);
  const [subjects, setSubjects] = useState<ApiSubject[]>([]);
  const [rooms, setRooms] = useState<ApiRoom[]>([]);
  const [enrollments, setEnrollments] = useState<ApiEnrollment[]>([]);
  const [assistants, setAssistants] = useState<UserPublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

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
    Promise.all([fetchSubjects(), fetchRooms(), fetchEnrollment(), getLocalUsers()])
      .then(([subjectList, roomList, enrollmentList, userList]) => {
        setSubjects(subjectList ?? []);
        setRooms(roomList ?? []);
        setEnrollments(enrollmentList ?? []);
        setAssistants((userList ?? []).filter(user => user.role === 'assistant'));
      })
      .catch(err => setError(err instanceof Error ? err.message : 'Failed to load reference data'))
      .finally(() => setLoading(false));
  }, [session, hasAccess]);

  const classesForSubject = useMemo(() => {
    if (!form.subject) {
      return [];
    }
    return Array.from(
      new Set(
        (enrollments ?? [])
          .filter(item => (item.subject_code ?? '').toLowerCase() === form.subject.toLowerCase())
          .map(item => item.class_code ?? '')
          .filter(Boolean),
      ),
    );
  }, [form.subject, enrollments]);

  const toggleClass = (className: string) => {
    setForm(prev => {
      const next = new Set(prev.classes);
      if (next.has(className)) {
        next.delete(className);
      } else {
        next.add(className);
      }
      return { ...prev, classes: next };
    });
  };

  const handleInputChange = (field: keyof Omit<FormState, 'classes'>, value: string) => {
    setForm(prev => ({ ...prev, [field]: value }));
  };

  const validateForm = (): string | null => {
    if (!form.subject || form.classes.size === 0 || !form.room || !form.date || !form.timeStart || !form.timeEnd || !form.assistant) {
      return 'All fields must be filled.';
    }
    const start = new Date(`${form.date}T${form.timeStart}`);
    const end = new Date(`${form.date}T${form.timeEnd}`);
    if (start <= new Date()) {
      return 'Exam must be scheduled in the future.';
    }
    if (end <= start) {
      return 'End time must be after start time.';
    }
    return null;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        subjectCode: form.subject,
        roomId: form.room,
        assignedClasses: Array.from(form.classes),
        date: form.date,
        timeStart: form.timeStart,
        timeEnd: form.timeEnd,
        proctoringAssistantId: form.assistant,
      };
      const response = await createExamTransaction(payload);
      setSuccess(`Transaction created with id ${response.id ?? 'n/a'}.`);
      setForm(initialForm);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create transaction.');
    } finally {
      setSubmitting(false);
    }
  };

  if (initializing || !session || !hasAccess) {
    return <div className="p-8 text-white">Loading...</div>;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <NavigationBar session={session} onProfileClick={() => navigate('/profile')} />
      <main className="mx-auto max-w-4xl px-6 py-10">
        <header className="rounded-3xl border border-white/10 bg-white/5 p-6">
          <h1 className="text-2xl font-semibold text-white">Create Exam Transaction</h1>
          <p className="mt-2 text-sm text-white/70">Fill out subject, classes, room, schedule, and assistant. Red = missing data.</p>
        </header>

        {loading && <p className="mt-4 text-white/70">Loading reference data...</p>}
        {error && !loading && <p className="mt-4 text-rose-300">{error}</p>}
        {success && <p className="mt-4 text-emerald-300">{success}</p>}

        {!loading && (
          <form className="mt-6 space-y-5 rounded-3xl border border-white/10 bg-white/5 p-6" onSubmit={handleSubmit}>
            <div>
              <label className="text-sm font-semibold text-white">Subject</label>
              <select
                value={form.subject}
                onChange={event => handleInputChange('subject', event.target.value)}
                className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
              >
                <option value="">Select subject</option>
                {subjects.map(subject => (
                  <option key={subject.subject_code} value={subject.subject_code}>
                    {subject.subject_code} – {subject.subject_name ?? 'Untitled'}
                  </option>
                ))}
              </select>
            </div>

            {classesForSubject.length > 0 && (
              <div>
                <label className="text-sm font-semibold text-white">Classes</label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {classesForSubject.map(className => (
                    <button
                      key={className}
                      type="button"
                      onClick={() => toggleClass(className)}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                        form.classes.has(className) ? 'border-brand-indigo bg-brand-indigo/20 text-white' : 'border-white/20 text-white/70'
                      }`}
                    >
                      {className}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="text-sm font-semibold text-white">Room</label>
              <select
                value={form.room}
                onChange={event => handleInputChange('room', event.target.value)}
                className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
              >
                <option value="">Select room</option>
                {rooms.map(room => (
                  <option key={room.room_number} value={room.room_number}>
                    {room.room_number} (capacity: {room.room_capacity ?? 'N/A'})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="text-sm font-semibold text-white">Date</label>
                <input
                  type="date"
                  value={form.date}
                  onChange={event => handleInputChange('date', event.target.value)}
                  className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
                />
              </div>
              <div className="grid gap-2 md:grid-cols-2">
                <div>
                  <label className="text-sm font-semibold text-white">Start Time</label>
                  <input
                    type="time"
                    value={form.timeStart}
                    onChange={event => handleInputChange('timeStart', event.target.value)}
                    className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-sm font-semibold text-white">End Time</label>
                  <input
                    type="time"
                    value={form.timeEnd}
                    onChange={event => handleInputChange('timeEnd', event.target.value)}
                    className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="text-sm font-semibold text-white">Proctoring Assistant</label>
              <select
                value={form.assistant}
                onChange={event => handleInputChange('assistant', event.target.value)}
                className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
              >
                <option value="">Select assistant</option>
                {assistants.map(assistant => (
                  <option key={assistant.id} value={assistant.id}>
                    {assistant.name} ({assistant.initial ?? assistant.bn_number})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-full bg-brand-indigo px-6 py-2 text-sm font-semibold text-white transition hover:bg-brand-indigo/80 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {submitting ? 'Creating...' : 'Create Transaction'}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
