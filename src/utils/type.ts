export type ISODate = string; // YYYY-MM-DD
export type ISOTime = string; // HH:mm
export type ISODateTime = string; // ISO timestamp

export type TransactionStatus = 'ongoing' | 'finished' | 'unfinished';
export type AssistantScope = 'proctor' | 'subject_development' | 'exam_coordinator';
export type SubmissionStatus = 'Finalized' | 'No Uploads' | 'Uploaded';
export type UserRole =
  | 'student'
  | 'assistant'
  | 'subject_development'
  | 'exam_coordinator';

export interface UserPublic {
  id: string;
  name: string;
  initial?: string | null;
  generation?: string | null;
  nim?: string | null;
  major?: string | null;
  role: UserRole;
  bn_number: string;
  last_login?: ISODateTime | null;
  credits?: number | null;
  assistant_scopes?: AssistantScope[];
}

export interface LoginResponse {
  token: string;
  user: UserPublic;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface AuthSession extends LoginResponse {}

export interface TransactionNote {
  id: string;
  transaction_id: string;
  note_text: string;
  note_type?: string | null;
  created_by?: string | null;
  created_by_name?: string | null;
  related_student_nim?: string | null;
  related_student_name?: string | null;
  created_at: ISODateTime;
}

export interface TimeExtension {
  id: string;
  transaction_id: string;
  student_nim?: string | null;
  student_name?: string | null;
  minutes_added: number;
  reason: string;
  granted_by?: string | null;
  granted_by_name?: string | null;
  created_at: ISODateTime;
}

export interface CheatingReport {
  id: string;
  transaction_id: string;
  student_nim: string;
  student_name?: string | null;
  seat_number?: number | null;
  description: string;
  evidence_images: string[];
  reported_by?: string | null;
  reported_by_name?: string | null;
  created_at: ISODateTime;
}

export interface StudentSeatAssignment {
  id: string;
  transaction_id: string;
  student_nim: string;
  student_name?: string | null;
  seat_number: number;
  submission_status: SubmissionStatus;
  answer_file_url?: string | null;
  finalized_at?: ISODateTime | null;
}

export interface ExamTransaction {
  id: string;
  subject_code: string;
  subject_name?: string | null;
  room_id: string;
  room_number?: string | null;
  assigned_classes: string[];
  date: ISODate;
  time_start: ISOTime;
  time_end: ISOTime;
  proctoring_assistant_id: string;
  proctoring_assistant_initial?: string | null;
  proctoring_assistant_name?: string | null;
  duration_hours: number;
  status: TransactionStatus;
  case_file_url?: string | null;
  case_file_name?: string | null;
  case_file_uploaded_by?: string | null;
  case_file_uploaded_at?: ISODateTime | null;
  is_verified: boolean;
  verified_by?: string | null;
  verified_at?: ISODateTime | null;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

export interface Subject {
  code: string;
  name?: string | null;
  synced_at?: ISODateTime | null;
}

export interface Room {
  id: string;
  room_number: string;
  capacity?: number | null;
  campus?: string | null;
  available: boolean;
  synced_at?: ISODateTime | null;
}

export interface Enrollment {
  id: string;
  student_nim: string;
  student_name?: string | null;
  subject_code: string;
  subject_name?: string | null;
  class_name: string;
  synced_at?: ISODateTime | null;
}

export interface StudentExamTransactionView {
  transaction_id: string;
  subject_code: string;
  subject_name: string;
  room_number: string;
  campus: string;
  date: ISODate;
  time_start: ISOTime;
  time_end: ISOTime;
  seat_number: number;
  submission_status: SubmissionStatus;
  answer_file_url?: string | null;
  case_file_url?: string | null;
  finalized_at?: ISODateTime | null;
}

export interface ProctorScheduleView {
  transaction_id: string;
  subject_code: string;
  subject_name: string;
  assigned_classes: string[];
  room_number: string;
  date: ISODate;
  time_start: ISOTime;
  time_end: ISOTime;
  status: TransactionStatus;
}

export interface StudentDetailRow {
  student_nim: string;
  student_name: string;
  seat_number: number;
  submission_status: SubmissionStatus;
  answer_file_url?: string | null;
  finalized_at?: ISODateTime | null;
  total_time_extension_minutes: number;
  has_offense: boolean;
  offense_count: number;
}

export interface EnhancedTransactionDetailResponse {
  transaction: ExamTransaction;
  subject: Subject;
  room: Room;
  assistant: UserPublic;
  students: StudentDetailRow[];
  notes: TransactionNote[];
  time_extensions: TimeExtension[];
  cheating_reports: CheatingReport[];
}

export interface TransactionListItem {
  transaction_id: string;
  subject_code: string;
  subject_name?: string | null;
  room_id: string;
  room_number?: string | null;
  room_campus?: string | null;
  date: ISODate;
  time_start: ISOTime;
  time_end: ISOTime;
  proctor_id: string;
  proctor_initial?: string | null;
  proctor_name?: string | null;
  status: TransactionStatus;
  assigned_classes?: string[];
}

export interface ReportTransactionRow {
  transaction_id: string;
  subject_code: string;
  subject_name?: string | null;
  room_number?: string | null;
  room_campus?: string | null;
  date: ISODate;
  time_start: ISOTime;
  time_end: ISOTime;
  proctor_initial?: string | null;
  proctor_name?: string | null;
  report_count: number;
}

export interface TransactionFilterInput {
  date?: string | null;
  room_number?: string | null;
  subject_code?: string | null;
  subject_name?: string | null;
  status?: TransactionStatus | null;
  proctor_keyword?: string | null;
}

export interface ReportFilterInput {
  date?: string | null;
  room_number?: string | null;
  subject_keyword?: string | null;
  proctor_keyword?: string | null;
}

export interface ApiUser {
  bn_number: string;
  nim?: string | null;
  name: string;
  major?: string | null;
  initial?: string | null;
  role?: string | null;
}

export interface ApiEnrollment {
  class_code?: string | null;
  subject_code?: string | null;
  nim?: string | null;
  typename?: string | null;
}

export interface ApiSubject {
  subject_code: string;
  subject_name?: string | null;
}

export interface ApiRoom {
  room_number: string;
  room_capacity?: number | null;
  campus?: string | null;
}
