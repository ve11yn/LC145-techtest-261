import { ChangeEvent, FormEvent, ReactElement, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import NavigationBar from '../navigations';
import Modal from '../../components/modal';
import { useAuth } from '../../context/AuthContext';
import type {
  EnhancedTransactionDetailResponse,
  StudentDetailRow,
  TransactionStatus,
  UserRole,
} from '../../utils/type';
import {
  addTimeExtension,
  addTransactionNote,
  changeStudentSeat,
  getTransactionDetails,
  reportCheating,
  submitStudentAnswer,
  uploadTransactionCaseFile,
  verifyTransaction,
  fetchUserByNim,
} from '../../api/tauriClient';

const MAX_EXTENSION_MINUTES = 20;
const TRANSACTION_ALLOWED_ROLES: UserRole[] = ['assistant', 'subject_development', 'exam_coordinator'];

interface ToastState {
  type: 'success' | 'error';
  message: string;
}

interface SeatModalState {
  student: StudentDetailRow | null;
  seat: string;
  reason: string;
  submitting: boolean;
}

interface ExtensionModalState {
  student: StudentDetailRow | null;
  minutes: string;
  reason: string;
  submitting: boolean;
}

interface OffenseModalState {
  student: StudentDetailRow | null;
  files: File[];
  description: string;
  submitting: boolean;
}

interface ManualUploadState {
  student: StudentDetailRow | null;
  file: File | null;
  submitting: boolean;
}

export default function TransactionDetailPage(): ReactElement {
  const { transactionId } = useParams<{ transactionId: string }>();
  const { session, initializing } = useAuth();
  const navigate = useNavigate();
  const [detail, setDetail] = useState<EnhancedTransactionDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'seat' | 'students'>('seat');
  const [toast, setToast] = useState<ToastState | null>(null);
  const [seatModal, setSeatModal] = useState<SeatModalState>({ student: null, seat: '', reason: '', submitting: false });
  const [extensionModal, setExtensionModal] = useState<ExtensionModalState>({
    student: null,
    minutes: '',
    reason: '',
    submitting: false,
  });
  const [offenseModal, setOffenseModal] = useState<OffenseModalState>({
    student: null,
    files: [],
    description: '',
    submitting: false,
  });
  const [manualUpload, setManualUpload] = useState<ManualUploadState>({ student: null, file: null, submitting: false });
  const [classExtension, setClassExtension] = useState({ minutes: '', reason: '', submitting: false });
  const [noteForm, setNoteForm] = useState({ note: '', submitting: false });
  const [caseUploading, setCaseUploading] = useState(false);
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [studentMajors, setStudentMajors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!initializing && (!session || !TRANSACTION_ALLOWED_ROLES.includes(session.user.role))) {
      navigate('/', { replace: true });
    }
  }, [session, initializing, navigate]);

  const fetchDetails = async () => {
    if (!transactionId) {
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const response = await getTransactionDetails(transactionId);
      setDetail(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load transaction');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!session || !TRANSACTION_ALLOWED_ROLES.includes(session.user.role)) {
      return;
    }
    fetchDetails();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id, transactionId]);

  useEffect(() => {
    if (!detail) {
      setStudentMajors({});
      return;
    }
    const uniqueNims = Array.from(new Set(detail.students.map(student => student.student_nim)));
    let cancelled = false;
    Promise.all(
      uniqueNims.map(async nim => {
        try {
          const user = await fetchUserByNim(nim);
          return [nim, user?.major ?? 'Unknown'];
        } catch (err) {
          console.error('Failed to fetch student major', err);
          return [nim, 'Unknown'];
        }
      }),
    ).then(entries => {
      if (!cancelled) {
        setStudentMajors(Object.fromEntries(entries));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [detail]);

  const sortedNotes = useMemo(() => {
    if (!detail) {
      return [];
    }
    return [...detail.notes].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [detail]);

  const withinVerifyWindow = useMemo(() => {
    if (!detail) {
      return { allowed: false, message: 'Verification becomes available close to the exam end time.' };
    }
    const endDate = toDate(detail.transaction.date, detail.transaction.time_end);
    if (!endDate) {
      return { allowed: false, message: 'Unable to parse transaction time.' };
    }
    const startWindow = new Date(endDate.getTime() - 30 * 60 * 1000);
    const endWindow = new Date(endDate.getTime() + 30 * 60 * 1000);
    const now = new Date();
    const allowed = now >= startWindow && now <= endWindow;
    const message = `${startWindow.toLocaleString()} - ${endWindow.toLocaleString()}`;
    return { allowed, message };
  }, [detail]);

  const classGroups = useMemo(() => {
    if (!detail) {
      return [];
    }
    return groupStudentsByClass(detail.students, detail.transaction.assigned_classes, studentMajors);
  }, [detail, studentMajors]);

  const userRole = session?.user.role;
  const isAssistant = userRole === 'assistant';
  const isOngoing = detail?.transaction.status === 'ongoing';
  const canModifyStudents = Boolean(isAssistant);
  const canUploadCase = userRole === 'subject_development' || userRole === 'exam_coordinator';
  const canDownloadCase = Boolean(canUploadCase || (isAssistant && isOngoing));

  if (initializing || !session || !TRANSACTION_ALLOWED_ROLES.includes(session.user.role)) {
    return <div className="p-8 text-white">Loading...</div>;
  }

  const setFeedback = (next: ToastState | null) => {
    setToast(next);
    if (next) {
      setTimeout(() => setToast(null), 4000);
    }
  };

  const handleSeatModalOpen = (student: StudentDetailRow) => {
    if (!canModifyStudents || !isOngoing) {
      return;
    }
    setSeatModal({ student, seat: '', reason: '', submitting: false });
  };

  const handleSeatChangeSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!seatModal.student || !detail) {
      return;
    }
    const seatNumber = parseInt(seatModal.seat, 10);
    if (Number.isNaN(seatNumber) || seatNumber <= 0) {
      setFeedback({ type: 'error', message: 'Seat number must be a positive number.' });
      return;
    }
    if (seatNumber === seatModal.student.seat_number) {
      setFeedback({ type: 'error', message: 'Student is already assigned to that seat.' });
      return;
    }
    const seatTaken = detail.students.some(student => student.seat_number === seatNumber);
    if (seatTaken) {
      setFeedback({ type: 'error', message: 'The selected seat is currently occupied.' });
      return;
    }
    if (!seatModal.reason.trim()) {
      setFeedback({ type: 'error', message: 'Reason is required.' });
      return;
    }
    try {
      setSeatModal(prev => ({ ...prev, submitting: true }));
      await changeStudentSeat(transactionId!, seatModal.student.student_nim, seatNumber, seatModal.reason.trim());
      setSeatModal({ student: null, seat: '', reason: '', submitting: false });
      setFeedback({ type: 'success', message: 'Seat updated successfully.' });
      fetchDetails();
    } catch (err) {
      setSeatModal(prev => ({ ...prev, submitting: false }));
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Failed to update seat.' });
    }
  };

  const handleStudentExtensionSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!extensionModal.student) {
      return;
    }
    const minutes = Number(extensionModal.minutes);
    if (!minutes || minutes <= 0 || minutes > MAX_EXTENSION_MINUTES) {
      setFeedback({ type: 'error', message: `Minutes must be between 1 and ${MAX_EXTENSION_MINUTES}.` });
      return;
    }
    if (!extensionModal.reason.trim()) {
      setFeedback({ type: 'error', message: 'Reason is required.' });
      return;
    }
    try {
      setExtensionModal(prev => ({ ...prev, submitting: true }));
      await addTimeExtension(transactionId!, minutes, extensionModal.reason.trim(), extensionModal.student.student_nim);
      setExtensionModal({ student: null, minutes: '', reason: '', submitting: false });
      setFeedback({ type: 'success', message: 'Time extension granted.' });
      fetchDetails();
    } catch (err) {
      setExtensionModal(prev => ({ ...prev, submitting: false }));
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Failed to add time extension.' });
    }
  };

  const handleClassExtensionSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minutes = Number(classExtension.minutes);
    if (!minutes || minutes <= 0 || minutes > MAX_EXTENSION_MINUTES) {
      setFeedback({ type: 'error', message: `Minutes must be between 1 and ${MAX_EXTENSION_MINUTES}.` });
      return;
    }
    if (!classExtension.reason.trim()) {
      setFeedback({ type: 'error', message: 'Reason is required.' });
      return;
    }
    try {
      setClassExtension(prev => ({ ...prev, submitting: true }));
      await addTimeExtension(transactionId!, minutes, classExtension.reason.trim());
      setClassExtension({ minutes: '', reason: '', submitting: false });
      setFeedback({ type: 'success', message: 'Class-wide time extension granted.' });
      fetchDetails();
    } catch (err) {
      setClassExtension(prev => ({ ...prev, submitting: false }));
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Failed to add time extension.' });
    }
  };

  const handleOffenseFilesChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files ? Array.from(event.target.files) : [];
    setOffenseModal(prev => ({ ...prev, files }));
  };

  const handleOffenseSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!offenseModal.student) {
      return;
    }
    if (offenseModal.files.length === 0) {
      setFeedback({ type: 'error', message: 'Please attach at least one image.' });
      return;
    }
    if (!offenseModal.description.trim()) {
      setFeedback({ type: 'error', message: 'Description is required.' });
      return;
    }
    try {
      setOffenseModal(prev => ({ ...prev, submitting: true }));
      const images = await Promise.all(offenseModal.files.map(file => readFileAsDataUrl(file)));
      await reportCheating(transactionId!, offenseModal.student.student_nim, offenseModal.description.trim(), images);
      setOffenseModal({ student: null, files: [], description: '', submitting: false });
      setFeedback({ type: 'success', message: 'Offense recorded.' });
      fetchDetails();
    } catch (err) {
      setOffenseModal(prev => ({ ...prev, submitting: false }));
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Failed to report offense.' });
    }
  };

  const handleManualUploadChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    setManualUpload(prev => ({ ...prev, file }));
  };

  const handleManualUploadSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!manualUpload.student || !manualUpload.file) {
      setFeedback({ type: 'error', message: 'Please choose a .zip file to upload.' });
      return;
    }
    if (!manualUpload.file.name.toLowerCase().endsWith('.zip')) {
      setFeedback({ type: 'error', message: 'Only .zip files are allowed.' });
      return;
    }
    try {
      setManualUpload(prev => ({ ...prev, submitting: true }));
      const dataUrl = await readFileAsDataUrl(manualUpload.file, 'application/zip');
      await submitStudentAnswer(transactionId!, manualUpload.student.student_nim, dataUrl);
      setManualUpload({ student: null, file: null, submitting: false });
      setFeedback({ type: 'success', message: 'Answer uploaded successfully.' });
      fetchDetails();
    } catch (err) {
      setManualUpload(prev => ({ ...prev, submitting: false }));
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Failed to upload answer.' });
    }
  };

  const handleCaseUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    if (!file.name.toLowerCase().endsWith('.zip')) {
      setFeedback({ type: 'error', message: 'Case file must be a .zip archive.' });
      return;
    }
    if (!transactionId) {
      return;
    }
    try {
      setCaseUploading(true);
      const base64 = await readFileAsBase64(file);
      await uploadTransactionCaseFile(transactionId, file.name, base64);
      setFeedback({ type: 'success', message: 'Case file uploaded.' });
      fetchDetails();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Failed to upload case file.' });
    } finally {
      setCaseUploading(false);
    }
  };

  const handleNoteSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!noteForm.note.trim()) {
      setFeedback({ type: 'error', message: 'Note cannot be empty.' });
      return;
    }
    try {
      setNoteForm(prev => ({ ...prev, submitting: true }));
      await addTransactionNote(transactionId!, noteForm.note.trim(), 'manual_note');
      setNoteForm({ note: '', submitting: false });
      setFeedback({ type: 'success', message: 'Note added.' });
      fetchDetails();
    } catch (err) {
      setNoteForm(prev => ({ ...prev, submitting: false }));
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Failed to add note.' });
    }
  };

  const handleVerify = async () => {
    if (!detail || detail.transaction.is_verified) {
      return;
    }
    try {
      setVerifyLoading(true);
      await verifyTransaction(transactionId!);
      setFeedback({ type: 'success', message: 'Exam verified.' });
      fetchDetails();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Failed to verify transaction.' });
    } finally {
      setVerifyLoading(false);
    }
  };

  const canVerify = !detail?.transaction.is_verified && withinVerifyWindow.allowed;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <NavigationBar session={session} onProfileClick={() => navigate('/profile')} />
      <main className="mx-auto max-w-6xl px-6 py-10">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="rounded-full border border-white/20 px-4 py-2 text-sm text-white/80 transition hover:bg-white/10"
        >
          Back
        </button>

        {toast && (
          <div
            className={`mt-4 rounded-2xl px-4 py-3 text-sm font-semibold ${
              toast.type === 'success' ? 'bg-emerald-500/10 text-emerald-200' : 'bg-rose-500/10 text-rose-200'
            }`}
          >
            {toast.message}
          </div>
        )}

        {loading && <p className="mt-6 text-white/70">Loading exam...</p>}
        {error && !loading && <p className="mt-6 text-rose-300">{error}</p>}

        {!loading && !error && detail && (
          <div className="mt-6 space-y-8">
            <section className="rounded-3xl border border-white/10 bg-white/5 p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-sm uppercase tracking-wide text-white/60">{detail.transaction.subject_code}</p>
                  <h1 className="text-2xl font-semibold text-white">Exam Detail – {detail.transaction.subject_name ?? 'Subject'}</h1>
                  <p className="text-sm text-white/70">Classes: {detail.transaction.assigned_classes.join(', ')}</p>
                </div>
                <span className={`rounded-full border px-4 py-2 text-sm font-semibold ${statusBadge(detail.transaction.status)}`}>
                  {detail.transaction.status}
                </span>
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <InfoCard label="Room" value={detail.transaction.room_number ?? detail.room.room_number ?? 'Unassigned'} />
                <InfoCard label="Date" value={detail.transaction.date} />
                <InfoCard label="Time" value={`${detail.transaction.time_start} - ${detail.transaction.time_end}`} />
                <InfoCard
                  label="Proctor"
                  value={detail.transaction.proctoring_assistant_name ?? detail.assistant.name}
                />
              </div>
            </section>

            <section className="rounded-3xl border border-white/10 bg-white/5 p-6">
              <header className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold text-white">Exam Case File</h2>
                  <p className="text-sm text-white/70">
                    {detail.transaction.case_file_name ? `Last upload: ${detail.transaction.case_file_name}` : 'No case file uploaded yet.'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <label className={`inline-flex cursor-pointer items-center justify-center rounded-full border border-white/20 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10 ${!canUploadCase ? 'cursor-not-allowed opacity-40' : ''}`}>
                    {caseUploading ? 'Uploading...' : 'Upload Case'}
                    <input
                      type="file"
                      accept=".zip"
                      className="hidden"
                      disabled={!canUploadCase || caseUploading}
                      onChange={handleCaseUpload}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={!detail.transaction.case_file_url || !canDownloadCase}
                    onClick={() => downloadFile(detail.transaction.case_file_url!, detail.transaction.case_file_name ?? 'case.zip')}
                    className="rounded-full border border-white/20 px-4 py-2 text-sm font-semibold text-white/80 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Download Case
                  </button>
                </div>
              </header>
            </section>

            <section className="rounded-3xl border border-white/10 bg-white/5">
              <div className="flex rounded-full border border-white/20 bg-slate-900/40 p-1 text-sm">
                <button
                  type="button"
                  className={`flex-1 rounded-full px-4 py-2 ${activeTab === 'seat' ? 'bg-white text-slate-900' : 'text-white/70'}`}
                  onClick={() => setActiveTab('seat')}
                >
                  Seat Mapping
                </button>
                <button
                  type="button"
                  className={`flex-1 rounded-full px-4 py-2 ${activeTab === 'students' ? 'bg-white text-slate-900' : 'text-white/70'}`}
                  onClick={() => setActiveTab('students')}
                >
                  Student Details
                </button>
              </div>
              {activeTab === 'seat' ? (
                <div className="px-6 py-6">
                  <p className="text-sm text-white/70">
                    Seat mapping groups students into classes with a maximum of 45 seats. Students whose NIM begins with
                    27 and share the same major are automatically grouped into the same class.
                  </p>
                  <div className="mt-4 space-y-4">
                    {classGroups.length === 0 && (
                      <p className="text-sm text-white/60">No seat assignments available.</p>
                    )}
                    {classGroups.map(group => (
                      <div key={group.className} className="rounded-2xl border border-white/10 bg-slate-900/40 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-white">Class {group.className}</p>
                            <p className="text-xs text-white/60">{group.students.length} students • capacity 45</p>
                          </div>
                        </div>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                          {group.students.map(student => (
                            <button
                              key={student.student_nim}
                              type="button"
                              onClick={() => handleSeatModalOpen(student)}
                              disabled={!canModifyStudents || !isOngoing}
                              className={`rounded-2xl border border-white/10 bg-slate-900/60 p-4 text-left transition ${
                                canModifyStudents && isOngoing ? 'hover:bg-white/5' : 'cursor-default'
                              }`}
                            >
                              <p className="text-xs uppercase tracking-wide text-white/60">Seat {student.seat_number}</p>
                              <p className="text-base font-semibold text-white">{student.student_name}</p>
                              <p className="text-sm text-white/70">{student.student_nim}</p>
                              <p className="text-xs text-white/60">Major: {studentMajors[student.student_nim] ?? 'Unknown'}</p>
                              <p className="mt-1 text-xs text-white/60">{student.submission_status}</p>
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="px-2 py-6 sm:px-6">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-max text-left text-sm text-white/80">
                      <thead className="bg-white/5 text-xs uppercase text-white/60">
                        <tr>
                          <th className="px-3 py-3">No.</th>
                          <th className="px-3 py-3">Student</th>
                          <th className="px-3 py-3">Major</th>
                          <th className="px-3 py-3">Seat</th>
                          <th className="px-3 py-3">Submission</th>
                          <th className="px-3 py-3">Time Extension</th>
                          <th className="px-3 py-3">Offense</th>
                          <th className="px-3 py-3">Manual Upload</th>
                          <th className="px-3 py-3">Download</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detail.students.map((student, index) => (
                          <tr key={student.student_nim} className="border-t border-white/5">
                            <td className="px-3 py-3 text-white/60">{index + 1}</td>
                            <td className="px-3 py-3">
                              <p className="font-semibold text-white">{student.student_name}</p>
                              <p className="text-xs text-white/60">{student.student_nim}</p>
                            </td>
                            <td className="px-3 py-3 text-white/70">{student.seat_number}</td>
                            <td className="px-3 py-3 text-white/70">{student.submission_status}</td>
                            <td className="px-3 py-3">
                              <div className="flex flex-col gap-2">
                                <span className="text-xs text-white/60">{student.total_time_extension_minutes} minutes</span>
                                <button
                                  type="button"
                                  disabled={!canModifyStudents || !isOngoing}
                                  onClick={() =>
                                    setExtensionModal({ student, minutes: '', reason: '', submitting: false })
                                  }
                                  className="rounded-full border border-white/20 px-3 py-1 text-xs font-semibold text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  Give Extension
                                </button>
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              <div className="flex flex-col gap-2">
                                <span className="text-xs text-white/60">{student.offense_count} report(s)</span>
                                <button
                                  type="button"
                                  disabled={!canModifyStudents || !isOngoing}
                                  onClick={() =>
                                    setOffenseModal({ student, files: [], description: '', submitting: false })
                                  }
                                  className="rounded-full border border-white/20 px-3 py-1 text-xs font-semibold text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  Mark Offense
                                </button>
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              <button
                                type="button"
                                disabled={!canModifyStudents || !isOngoing || student.submission_status === 'Finalized'}
                                onClick={() => setManualUpload({ student, file: null, submitting: false })}
                                className="rounded-full border border-white/20 px-3 py-1 text-xs font-semibold text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                Manual Upload
                              </button>
                            </td>
                            <td className="px-3 py-3">
                              <button
                                type="button"
                                disabled={!student.answer_file_url}
                                onClick={() =>
                                  student.answer_file_url &&
                                  downloadFile(student.answer_file_url, `${student.student_nim}-answer.zip`)
                                }
                                className="rounded-full border border-white/20 px-3 py-1 text-xs font-semibold text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                Download
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <form className="mt-6 grid gap-4 sm:grid-cols-2" onSubmit={handleClassExtensionSubmit}>
                    <div>
                      <label className="text-sm font-semibold text-white">Class Extension (minutes)</label>
                      <input
                        type="number"
                        max={MAX_EXTENSION_MINUTES}
                        min={1}
                        value={classExtension.minutes}
                        disabled={!canModifyStudents || !isOngoing}
                        onChange={event => setClassExtension(prev => ({ ...prev, minutes: event.target.value }))}
                        className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="text-sm font-semibold text-white">Reason</label>
                      <input
                        type="text"
                        value={classExtension.reason}
                        disabled={!canModifyStudents || !isOngoing}
                        onChange={event => setClassExtension(prev => ({ ...prev, reason: event.target.value }))}
                        className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <button
                        type="submit"
                        disabled={!canModifyStudents || !isOngoing || classExtension.submitting}
                        className="rounded-full bg-brand-indigo px-6 py-2 text-sm font-semibold text-white transition hover:bg-brand-indigo/80 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {classExtension.submitting ? 'Saving...' : 'Apply Class Extension'}
                      </button>
                    </div>
                  </form>

                  <div className="mt-8">
                    <h3 className="text-lg font-semibold text-white">Transaction Notes</h3>
                    <ul className="mt-4 space-y-3">
                      {sortedNotes.map(note => (
                        <li key={note.id} className="rounded-2xl border border-white/10 bg-slate-900/50 p-4">
                          <p className="text-sm text-white">{note.note_text}</p>
                          <p className="mt-1 text-xs text-white/50">
                            {note.created_by_name ?? 'System'} — {new Date(note.created_at).toLocaleString()}
                          </p>
                        </li>
                      ))}
                      {sortedNotes.length === 0 && (
                        <li className="rounded-2xl border border-white/10 bg-slate-900/50 p-4 text-sm text-white/60">
                          No notes have been recorded yet.
                        </li>
                      )}
                    </ul>
                    <form className="mt-4 space-y-3" onSubmit={handleNoteSubmit}>
                      <textarea
                        placeholder="Add a note"
                        value={noteForm.note}
                        onChange={event => setNoteForm(prev => ({ ...prev, note: event.target.value }))}
                        className="min-h-[120px] w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-3 text-sm text-white"
                      />
                      <button
                        type="submit"
                        disabled={noteForm.submitting}
                        className="rounded-full bg-brand-indigo px-6 py-2 text-sm font-semibold text-white transition hover:bg-brand-indigo/80 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {noteForm.submitting ? 'Saving...' : 'Add Note'}
                      </button>
                    </form>

                    <div className="mt-6 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={!canVerify || verifyLoading}
                        onClick={handleVerify}
                        className="rounded-full border border-white/30 px-6 py-2 text-sm font-semibold text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {detail.transaction.is_verified ? 'Already Verified' : verifyLoading ? 'Verifying...' : 'Verify Exam'}
                      </button>
                      <p className="text-xs text-white/60">Verification window: {withinVerifyWindow.message}</p>
                    </div>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      <Modal
        open={Boolean(seatModal.student)}
        title={`Change Seat – ${seatModal.student?.student_name ?? ''}`}
        onClose={() => setSeatModal({ student: null, seat: '', reason: '', submitting: false })}
      >
        <form className="space-y-4" onSubmit={handleSeatChangeSubmit}>
          <div>
            <label className="text-sm font-semibold text-white">New Seat Number</label>
            <input
              type="number"
              value={seatModal.seat}
              onChange={event => setSeatModal(prev => ({ ...prev, seat: event.target.value }))}
              className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="text-sm font-semibold text-white">Reason</label>
            <textarea
              value={seatModal.reason}
              onChange={event => setSeatModal(prev => ({ ...prev, reason: event.target.value }))}
              className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
            />
          </div>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setSeatModal({ student: null, seat: '', reason: '', submitting: false })}
              className="rounded-full border border-white/20 px-4 py-2 text-sm text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={seatModal.submitting}
              className="rounded-full bg-brand-indigo px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              {seatModal.submitting ? 'Saving...' : 'Submit'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(extensionModal.student)}
        title={`Time Extension – ${extensionModal.student?.student_name ?? ''}`}
        onClose={() => setExtensionModal({ student: null, minutes: '', reason: '', submitting: false })}
      >
        <form className="space-y-4" onSubmit={handleStudentExtensionSubmit}>
          <div>
            <label className="text-sm font-semibold text-white">Minutes</label>
            <input
              type="number"
              max={MAX_EXTENSION_MINUTES}
              min={1}
              value={extensionModal.minutes}
              onChange={event => setExtensionModal(prev => ({ ...prev, minutes: event.target.value }))}
              className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="text-sm font-semibold text-white">Reason</label>
            <textarea
              value={extensionModal.reason}
              onChange={event => setExtensionModal(prev => ({ ...prev, reason: event.target.value }))}
              className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
            />
          </div>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setExtensionModal({ student: null, minutes: '', reason: '', submitting: false })}
              className="rounded-full border border-white/20 px-4 py-2 text-sm text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={extensionModal.submitting}
              className="rounded-full bg-brand-indigo px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              {extensionModal.submitting ? 'Saving...' : 'Submit'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(offenseModal.student)}
        title={`Report Offense – ${offenseModal.student?.student_name ?? ''}`}
        onClose={() => setOffenseModal({ student: null, files: [], description: '', submitting: false })}
      >
        <form className="space-y-4" onSubmit={handleOffenseSubmit}>
          <div>
            <label className="text-sm font-semibold text-white">Evidence (images)</label>
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={handleOffenseFilesChange}
              className="mt-2 w-full rounded-2xl border border-dashed border-white/20 bg-slate-900/30 px-4 py-3 text-sm text-white"
            />
          </div>
          <div>
            <label className="text-sm font-semibold text-white">Description</label>
            <textarea
              value={offenseModal.description}
              onChange={event => setOffenseModal(prev => ({ ...prev, description: event.target.value }))}
              className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
            />
          </div>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setOffenseModal({ student: null, files: [], description: '', submitting: false })}
              className="rounded-full border border-white/20 px-4 py-2 text-sm text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={offenseModal.submitting}
              className="rounded-full bg-brand-indigo px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              {offenseModal.submitting ? 'Saving...' : 'Submit'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(manualUpload.student)}
        title={`Manual Upload – ${manualUpload.student?.student_name ?? ''}`}
        onClose={() => setManualUpload({ student: null, file: null, submitting: false })}
      >
        <form className="space-y-4" onSubmit={handleManualUploadSubmit}>
          <div>
            <label className="text-sm font-semibold text-white">Upload .zip</label>
            <input
              type="file"
              accept=".zip"
              onChange={handleManualUploadChange}
              className="mt-2 w-full rounded-2xl border border-dashed border-white/20 bg-slate-900/30 px-4 py-3 text-sm text-white"
            />
          </div>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setManualUpload({ student: null, file: null, submitting: false })}
              className="rounded-full border border-white/20 px-4 py-2 text-sm text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={manualUpload.submitting}
              className="rounded-full bg-brand-indigo px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              {manualUpload.submitting ? 'Uploading...' : 'Upload'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function InfoCard({ label, value }: { label: string; value: string }): ReactElement {
  return (
    <div className="rounded-2xl border border-white/10 bg-slate-900/40 p-4">
      <p className="text-xs uppercase tracking-wide text-white/60">{label}</p>
      <p className="mt-1 text-lg font-semibold text-white">{value}</p>
    </div>
  );
}

type ClassGroup = { className: string; students: StudentDetailRow[] };

function groupStudentsByClass(
  students: StudentDetailRow[],
  classCodes: string[] | undefined,
  majorsMap: Record<string, string>,
): ClassGroup[] {
  if (!students || students.length === 0) {
    return [];
  }

  const capacity = 45;
  const initialCodes = classCodes && classCodes.length > 0
    ? [...classCodes]
    : Array.from({ length: Math.max(1, Math.ceil(students.length / capacity)) }, (_, idx) => `Class ${idx + 1}`);

  const buckets: ClassGroup[] = initialCodes.map(code => ({ className: code, students: [] }));
  const specialMapping = new Map<string, string>();
  let bucketIndex = 0;

  const getNextBucket = () => {
    while (bucketIndex < buckets.length && buckets[bucketIndex].students.length >= capacity) {
      bucketIndex += 1;
    }
    if (bucketIndex >= buckets.length) {
      const nextCode = `Class ${bucketIndex + 1}`;
      buckets.push({ className: nextCode, students: [] });
    }
    return buckets[bucketIndex];
  };

  const sorted = [...students].sort((a, b) => a.student_nim.localeCompare(b.student_nim));
  sorted.forEach(student => {
    const major = majorsMap[student.student_nim] ?? 'Unknown';
    let bucket: ClassGroup | undefined;

    if (student.student_nim.startsWith('27')) {
      const mappedCode = specialMapping.get(major);
      if (mappedCode) {
        bucket = buckets.find(b => b.className === mappedCode && b.students.length < capacity);
      }
      if (!bucket) {
        bucket = getNextBucket();
        specialMapping.set(major, bucket.className);
      }
    } else {
      bucket = getNextBucket();
    }

    bucket.students.push(student);
  });

  return buckets.filter(bucket => bucket.students.length > 0);
}

function statusBadge(status: TransactionStatus): string {
  switch (status) {
    case 'finished':
      return 'bg-emerald-500/10 text-emerald-200 border border-emerald-500/30';
    case 'ongoing':
      return 'bg-cyan-500/10 text-cyan-200 border border-cyan-500/30';
    default:
      return 'bg-rose-500/10 text-rose-200 border border-rose-500/30';
  }
}

async function readFileAsDataUrl(file: File, mimeTypeOverride?: string): Promise<string> {
  const base64 = await readFileAsBase64(file);
  const prefix = `data:${mimeTypeOverride ?? file.type};base64,`;
  return `${prefix}${base64}`;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result === 'string') {
        const [, data] = result.split(',');
        resolve(data ?? '');
        return;
      }
      reject(new Error('Unable to read file.'));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Unable to read file.'));
    reader.readAsDataURL(file);
  });
}

function downloadFile(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  link.click();
}

function toDate(date: string, time: string): Date | null {
  if (!date || !time) {
    return null;
  }
  const iso = `${date}T${time}:00`;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed;
}
