import { invoke } from '@tauri-apps/api/core';
import type {
  LoginResponse,
  UserPublic,
  StudentExamTransactionView,
  ProctorScheduleView,
  AssistantScope,
  EnhancedTransactionDetailResponse,
  TransactionFilterInput,
  TransactionListItem,
  ExamTransaction,
  ApiSubject,
  ApiRoom,
  ApiEnrollment,
  UserRole,
} from '../utils/type';

type InvokePayload = Record<string, unknown> | undefined;

type LogoutResponse = { status: string };

type ChangePasswordResponse = { status: string };
type BasicResponse = { status: string; id?: string };
type CreateExamPayload = {
  subjectCode: string;
  roomId: string;
  assignedClasses: string[];
  date: string;
  timeStart: string;
  timeEnd: string;
  proctoringAssistantInitial: string;
};

type ErrorWithMessage = { message: string };

const isErrorWithMessage = (value: unknown): value is ErrorWithMessage => {
  return (
    typeof value === 'object' &&
    value !== null &&
    'message' in value &&
    typeof (value as Record<string, unknown>).message === 'string'
  );
};

function normalizeError(error: unknown): Error {
  if (error instanceof Error) {
    return error;
  }

  if (isErrorWithMessage(error)) {
    return new Error(error.message);
  }

  if (typeof error === 'string') {
    return new Error(error);
  }

  return new Error('Unexpected error');
}

async function call<T>(command: string, payload?: InvokePayload): Promise<T> {
  try {
    return await invoke<T>(command, payload);
  } catch (error) {
    throw normalizeError(error);
  }
}

const parseGraphCollection = <T,>(raw: string, path: string[]): T[] => {
  try {
    const parsed = JSON.parse(raw);
    const data = path.reduce<unknown>((acc, key) => {
      if (acc && typeof acc === 'object' && key in acc) {
        return (acc as Record<string, unknown>)[key];
      }
      return undefined;
    }, parsed);
    return Array.isArray(data) ? (data as T[]) : [];
  } catch (error) {
    console.error('Failed to parse graph response', error);
    return [];
  }
};

export async function login(username: string, password: string): Promise<LoginResponse> {
  return call<LoginResponse>('login', { username, password });
}

export async function logout(): Promise<LogoutResponse> {
  return call<LogoutResponse>('logout');
}

export async function currentSession(): Promise<LoginResponse> {
  return call<LoginResponse>('current_session');
}

export async function changePassword(
  oldPassword: string,
  newPassword: string,
  confirmPassword: string,
): Promise<ChangePasswordResponse> {
  return call<ChangePasswordResponse>('change_password', {
    old_password: oldPassword,
    new_password: newPassword,
    confirm_password: confirmPassword,
  });
}

// users method
export async function fetchUsers(): Promise<UserPublic[]> {
  const raw = await call<string>('fetch_users');
  return JSON.parse(raw).data?.getAllUser as UserPublic[];
}

export async function fetchUserByNim(nim: string): Promise<UserPublic | null> {
  const raw = await call<string>('fetch_user_by_nim', { nim });
  const parsed = JSON.parse(raw);
  return parsed.data?.getUserByNIM ?? null;
}

export async function fetchUserByInitial(initial: string): Promise<UserPublic | null> {
  const raw = await call<string>('fetch_user_by_initial', { initial });
  const parsed = JSON.parse(raw);
  return parsed.data?.getUserByInitial ?? null;
}

export async function fetchUserByRole(role: string): Promise<UserPublic | null> {
  const raw = await call<string>('fetch_user_by_role', { role });
  const parsed = JSON.parse(raw);
  return parsed.data?.getUserByInitial ?? null;
}

export async function getStudentExamSchedule(nim: string): Promise<StudentExamTransactionView[]> {
  if (!nim) {
    return [];
  }
  return call<StudentExamTransactionView[]>('get_student_exam_schedule', { nim });
}

export async function getProctorSchedule(assistantId: string): Promise<ProctorScheduleView[]> {
  if (!assistantId) {
    return [];
  }
  return call<ProctorScheduleView[]>('get_proctor_schedule', { assistantId });
}

export async function getLocalUsers(): Promise<UserPublic[]> {
  return call<UserPublic[]>('get_all_users');
}

export async function updateAssistantScopes(
  bnNumber: string,
  scopes: AssistantScope[],
): Promise<UserPublic> {
  const response = await call<{ user: UserPublic }>('update_assistant_scopes', {
    bn_number: bnNumber,
    bnNumber,
    scopes,
  });
  return response.user;
}

export async function updateUserRole(bnNumber: string, role: UserRole): Promise<UserPublic> {
  const response = await call<{ user: UserPublic }>('update_user_role', {
    bn_number: bnNumber,
    role,
  });
  return response.user;
}

export async function getAllExamTransactions(): Promise<ExamTransaction[]> {
  return call<ExamTransaction[]>('get_all_exam_transactions');
}

export async function fetchSubjects(): Promise<ApiSubject[]> {
  const raw = await call<string>('fetch_subjects');
  return parseGraphCollection<ApiSubject>(raw, ['data', 'getAllSubject']);
}

export async function fetchRooms(): Promise<ApiRoom[]> {
  const raw = await call<string>('fetch_rooms');
  return parseGraphCollection<ApiRoom>(raw, ['data', 'getAllRoom']);
}

export async function fetchEnrollment(): Promise<ApiEnrollment[]> {
  const raw = await call<string>('fetch_enrollment');
  return parseGraphCollection<ApiEnrollment>(raw, ['data', 'getAllEnrollment']);
}

export interface ClassroomReferencePayload {
  enrollments: ApiEnrollment[];
  subjects: ApiSubject[];
  users: UserPublic[];
}

export async function getClassroomReferenceData(): Promise<ClassroomReferencePayload> {
  return call<ClassroomReferencePayload>('get_classroom_reference_data');
}

type ProctorAssignment = { transactionId: string; assistantId: string };

export async function assignProctors(assignments: ProctorAssignment[]): Promise<{ updated: number }> {
  if (assignments.length === 0) {
    return { updated: 0 };
  }
  const payload = assignments.map(item => ({
    transaction_id: item.transactionId,
    assistant_id: item.assistantId,
  }));
  return call<{ updated: number }>('assign_proctors', { assignments: payload });
}

export async function createExamTransaction(payload: CreateExamPayload): Promise<BasicResponse> {
  return call<BasicResponse>('create_exam_transaction', {
    subject_code: payload.subjectCode,
    subjectCode: payload.subjectCode,
    room_id: payload.roomId,
    roomId: payload.roomId,
    assigned_classes: payload.assignedClasses,
    assignedClasses: payload.assignedClasses,
    date: payload.date,
    time_start: payload.timeStart,
    timeStart: payload.timeStart,
    time_end: payload.timeEnd,
    timeEnd: payload.timeEnd,
    proctoring_assistant_initial: payload.proctoringAssistantInitial,
    proctoringAssistantInitial: payload.proctoringAssistantInitial,
  });
}

export async function getTransactionDetails(
  transactionId: string,
): Promise<EnhancedTransactionDetailResponse> {
  if (!transactionId) {
    throw new Error('transactionId is required');
  }
  return call<EnhancedTransactionDetailResponse>('get_transaction_details', {
    transaction_id: transactionId,
    transactionId,
  });
}

export async function filterExamTransactions(
  filters: TransactionFilterInput,
): Promise<TransactionListItem[]> {
  return call<TransactionListItem[]>('filter_exam_transactions', {
    date: filters.date ?? null,
    room_number: filters.room_number ?? null,
    subject_code: filters.subject_code ?? null,
    subject_name: filters.subject_name ?? null,
    status: filters.status ?? null,
    proctor_keyword: filters.proctor_keyword ?? null,
  });
}

export async function addTransactionNote(
  transactionId: string,
  noteText: string,
  noteType?: string,
  relatedStudentNim?: string,
): Promise<BasicResponse> {
  return call<BasicResponse>('add_transaction_note', {
    transaction_id: transactionId,
    note_text: noteText,
    note_type: noteType ?? null,
    related_student_nim: relatedStudentNim ?? null,
  });
}

export async function addTimeExtension(
  transactionId: string,
  minutes: number,
  reason: string,
  studentNim?: string,
): Promise<BasicResponse> {
  return call<BasicResponse>('add_time_extension', {
    transaction_id: transactionId,
    minutes_added: minutes,
    reason,
    student_nim: studentNim ?? null,
  });
}

export async function changeStudentSeat(
  transactionId: string,
  studentNim: string,
  newSeatNumber: number,
  reason: string,
): Promise<BasicResponse> {
  return call<BasicResponse>('change_student_seat', {
    transaction_id: transactionId,
    student_nim: studentNim,
    new_seat_number: newSeatNumber,
    reason,
  });
}

export async function reportCheating(
  transactionId: string,
  studentNim: string,
  description: string,
  evidenceImages: string[],
): Promise<BasicResponse> {
  return call<BasicResponse>('report_cheating', {
    transaction_id: transactionId,
    student_nim: studentNim,
    description,
    evidence_images: evidenceImages,
  });
}

export async function submitStudentAnswer(
  transactionId: string,
  studentNim: string,
  answerFileUrl: string,
): Promise<BasicResponse> {
  return call<BasicResponse>('submit_student_answer', {
    transaction_id: transactionId,
    student_nim: studentNim,
    answer_file_url: answerFileUrl,
  });
}

export async function finalizeStudentSubmission(
  transactionId: string,
  studentNim: string,
): Promise<BasicResponse> {
  return call<BasicResponse>('finalize_student_submission', {
    transaction_id: transactionId,
    student_nim: studentNim,
  });
}

export async function uploadTransactionCaseFile(
  transactionId: string,
  fileName: string,
  base64Data: string,
): Promise<BasicResponse> {
  return call<BasicResponse>('upload_transaction_case_file', {
    transaction_id: transactionId,
    file_name: fileName,
    file_data_base64: base64Data,
  });
}

export async function verifyTransaction(transactionId: string): Promise<BasicResponse> {
  return call<BasicResponse>('verify_transaction', { transaction_id: transactionId });
}
