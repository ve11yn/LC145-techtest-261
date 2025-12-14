// data structures
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::fmt;
use std::str::FromStr;

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ExamTransaction {
    pub id: String,
    pub subject_code: String, // API
    pub subject_name: Option<String>,
    pub room_id: String, // API
    pub room_number: Option<String>,
    pub assigned_classes: Vec<String>, // multiple classes can be assigned
    pub date: String,                  // YYYY-MM-DD
    pub time_start: String,            // HH:mm
    pub time_end: String,              // HH:mm
    pub proctoring_assistant_id: String, // API user
    pub proctoring_assistant_initial: Option<String>,
    pub proctoring_assistant_name: Option<String>,
    pub duration_hours: f32,
    pub status: TransactionStatus,
    pub case_file_url: Option<String>, // Exam case file storage URL
    pub case_file_name: Option<String>,
    pub case_file_uploaded_by: Option<String>,
    pub case_file_uploaded_at: Option<DateTime<Utc>>,
    pub is_verified: bool,
    pub verified_by: Option<String>,
    pub verified_at: Option<DateTime<Utc>>,
    #[serde(default = "default_timestamp")]
    pub created_at: DateTime<Utc>,
    #[serde(default = "default_timestamp")]
    pub updated_at: DateTime<Utc>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub enum TransactionStatus {
    #[serde(rename = "ongoing")]
    Ongoing,
    #[serde(rename = "finished")]
    Finished,
    #[serde(rename = "unfinished")]
    Unfinished,
}

impl TransactionStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            TransactionStatus::Ongoing => "ongoing",
            TransactionStatus::Finished => "finished",
            TransactionStatus::Unfinished => "unfinished",
        }
    }

    pub fn from_str(value: &str) -> Option<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "ongoing" => Some(TransactionStatus::Ongoing),
            "finished" => Some(TransactionStatus::Finished),
            "unfinished" => Some(TransactionStatus::Unfinished),
            _ => None,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct StudentSeatAssignment {
    pub id: String,
    pub transaction_id: String,
    pub student_nim: String,
    pub student_name: Option<String>,
    pub seat_number: i32,
    pub submission_status: SubmissionStatus,
    pub answer_file_url: Option<String>, // Firebase storage URL
    pub finalized_at: Option<DateTime<Utc>>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub enum SubmissionStatus {
    #[serde(rename = "Finalized")]
    Finalized,
    #[serde(rename = "No Uploads")]
    NoUploads,
    #[serde(rename = "Uploaded")]
    Uploaded,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct TransactionNote {
    pub id: String,
    pub transaction_id: String,
    pub note_text: String,
    pub note_type: Option<String>,
    pub created_by: Option<String>,
    pub created_by_name: Option<String>,
    pub related_student_nim: Option<String>,
    pub related_student_name: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct TimeExtension {
    pub id: String,
    pub transaction_id: String,
    pub student_nim: Option<String>, // Kalo None: for whole class
    pub student_name: Option<String>,
    pub minutes_added: i32,
    pub reason: String,
    pub granted_by: Option<String>,
    pub granted_by_name: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct CheatingReport {
    pub id: String,
    pub transaction_id: String,
    pub student_nim: String,
    pub student_name: Option<String>,
    pub seat_number: Option<i32>,
    pub description: String,
    pub evidence_images: Vec<String>,
    pub reported_by: Option<String>,
    pub reported_by_name: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct UserInternal {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub name: String,
    pub initial: Option<String>,
    pub generation: Option<String>, // For filtering/grouping assistants by generation
    pub nim: Option<String>,
    pub major: Option<String>,
    #[serde(default = "default_user_role")]
    pub role: UserRole,
    #[serde(default)]
    pub bn_number: String,
    #[serde(default)]
    pub password_hash: String,
    #[serde(default)]
    pub password_salt: String,
    pub last_login: Option<DateTime<Utc>>,
    #[serde(default = "default_timestamp")]
    pub created_at: DateTime<Utc>,
    pub credits: Option<i32>,
    pub synced_at: Option<DateTime<Utc>>,
    #[serde(default)]
    pub assistant_scopes: Vec<AssistantScope>,
}

fn default_user_role() -> UserRole {
    UserRole::Assistant
}

fn default_timestamp() -> DateTime<Utc> {
    Utc::now()
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub enum UserRole {
    #[serde(rename = "student")]
    Student,
    #[serde(rename = "assistant")]
    Assistant,
    #[serde(rename = "subject_development")]
    SubjectDevelopment,
    #[serde(rename = "exam_coordinator")]
    ExamCoordinator,
}

impl UserRole {
    pub fn as_str(&self) -> &'static str {
        match self {
            UserRole::Student => "student",
            UserRole::Assistant => "assistant",
            UserRole::SubjectDevelopment => "subject_development",
            UserRole::ExamCoordinator => "exam_coordinator",
        }
    }
}

impl FromStr for UserRole {
    type Err = String;

    fn from_str(value: &str) -> Result<Self, Self::Err> {
        match value.trim().to_ascii_lowercase().as_str() {
            "student" => Ok(UserRole::Student),
            "assistant" => Ok(UserRole::Assistant),
            "subject_development" | "subjectdevelopment" => Ok(UserRole::SubjectDevelopment),
            "exam_coordinator" | "examcoordinator" => Ok(UserRole::ExamCoordinator),
            other => Err(format!("Unknown user role: {}", other)),
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum AssistantScope {
    Proctor,
    SubjectDevelopment,
    ExamCoordinator,
}

impl AssistantScope {
    pub fn as_str(&self) -> &'static str {
        match self {
            AssistantScope::Proctor => "proctor",
            AssistantScope::SubjectDevelopment => "subject_development",
            AssistantScope::ExamCoordinator => "exam_coordinator",
        }
    }
}

impl fmt::Display for AssistantScope {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.as_str())
    }
}

impl FromStr for AssistantScope {
    type Err = String;

    fn from_str(value: &str) -> Result<Self, Self::Err> {
        match value.trim().to_ascii_lowercase().as_str() {
            "proctor" => Ok(AssistantScope::Proctor),
            "subject_development" | "subjectdevelopment" => Ok(AssistantScope::SubjectDevelopment),
            "exam_coordinator" | "examcoordinator" => Ok(AssistantScope::ExamCoordinator),
            other => Err(format!("Unknown assistant scope: {}", other)),
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Subject {
    pub code: String,
    pub name: Option<String>,
    pub synced_at: Option<DateTime<Utc>>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Room {
    pub id: String,
    pub room_number: String,
    pub capacity: Option<i32>,
    pub campus: Option<String>,
    pub available: bool,
    pub synced_at: Option<DateTime<Utc>>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Enrollment {
    pub id: String,
    pub student_nim: String,
    pub student_name: Option<String>,
    pub subject_code: String,
    pub subject_name: Option<String>,
    pub class_name: String,
    pub synced_at: Option<DateTime<Utc>>,
}

#[derive(Serialize, Deserialize)]
pub struct LoginRequest {
    pub username: String, // NIM for students, initial for others
    pub password: String,
}

#[derive(Serialize, Deserialize)]
pub struct LoginResponse {
    pub user: UserPublic,
    pub token: String,
}

#[derive(Serialize, Deserialize)]
pub struct CreateExamTransactionRequest {
    pub subject_code: String,
    pub classes: Vec<String>,
    pub room_id: String,
    pub date: String,
    pub time_start: String,
    pub time_end: String,
}

#[derive(Serialize, Deserialize)]
pub struct TransactionDetailResponse {
    pub transaction: ExamTransaction,
    pub subject: Subject,
    pub room: Room,
    pub assistant: UserPublic,
    pub students: Vec<StudentWithDetails>,
}

#[derive(Serialize, Deserialize)]
pub struct StudentWithDetails {
    pub student: StudentSeatAssignment,
    pub user_info: UserPublic,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct UserPublic {
    pub id: String,
    pub name: String,
    pub initial: Option<String>,
    pub generation: Option<String>,
    pub nim: Option<String>,
    pub major: Option<String>,
    pub role: UserRole,
    pub bn_number: String,
    pub last_login: Option<DateTime<Utc>>,
    pub credits: Option<i32>,
    #[serde(default)]
    pub assistant_scopes: Vec<AssistantScope>,
}

impl From<&UserInternal> for UserPublic {
    fn from(user: &UserInternal) -> Self {
        Self {
            id: user.id.clone(),
            name: user.name.clone(),
            initial: user.initial.clone(),
            generation: user.generation.clone(),
            nim: user.nim.clone(),
            major: user.major.clone(),
            role: user.role.clone(),
            bn_number: user.bn_number.clone(),
            last_login: user.last_login,
            credits: user.credits,
            assistant_scopes: user.assistant_scopes.clone(),
        }
    }
}

impl From<UserInternal> for UserPublic {
    fn from(user: UserInternal) -> Self {
        Self {
            id: user.id,
            name: user.name,
            initial: user.initial,
            generation: user.generation,
            nim: user.nim,
            major: user.major,
            role: user.role,
            bn_number: user.bn_number,
            last_login: user.last_login,
            credits: user.credits,
            assistant_scopes: user.assistant_scopes,
        }
    }
}

/// Student's home page - shows all their exam transactions with complete details
/// Used to display exam list with subject name, room name, seat number
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct StudentExamTransactionView {
    pub transaction_id: String,
    pub subject_code: String,
    pub subject_name: String, // From Subject API
    pub room_number: String,  // From Room API
    pub campus: String,       // From Room API
    pub date: String,         // YYYY-MM-DD
    pub time_start: String,   // HH:mm
    pub time_end: String,     // HH:mm
    pub seat_number: i32,     // From StudentSeatAssignment
    pub submission_status: SubmissionStatus,
    pub answer_file_url: Option<String>,
    pub case_file_url: Option<String>,
    pub finalized_at: Option<DateTime<Utc>>,
}

/// Proctor's home page - shows their proctoring schedule with complete details
/// Used to display schedule table with subject name, room name, classes
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ProctorScheduleView {
    pub transaction_id: String,
    pub subject_code: String,
    pub subject_name: String, // From Subject API
    pub assigned_classes: Vec<String>,
    pub room_number: String, // From Room API
    pub date: String,        // YYYY-MM-DD
    pub time_start: String,  // HH:mm
    pub time_end: String,    // HH:mm
    pub status: TransactionStatus,
}

/// Student details row for transaction detail page
/// Includes aggregated data for time extensions and offense tracking
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct StudentDetailRow {
    pub student_nim: String,
    pub student_name: String, // From UserPublic
    pub seat_number: i32,
    pub submission_status: SubmissionStatus,
    pub answer_file_url: Option<String>,
    pub finalized_at: Option<DateTime<Utc>>,

    // Aggregated fields
    pub total_time_extension_minutes: i32, // Sum of all TimeExtension.minutes_added for this student
    pub has_offense: bool,                 // True if any CheatingReport exists for this student
    pub offense_count: i32,                // Count of CheatingReports for this student
}

/// Enhanced transaction detail response with aggregated data
/// Includes all related entities and aggregated information
#[derive(Serialize, Deserialize)]
pub struct EnhancedTransactionDetailResponse {
    pub transaction: ExamTransaction,
    pub subject: Subject,
    pub room: Room,
    pub assistant: UserPublic,
    pub students: Vec<StudentDetailRow>, // Enhanced with aggregated data
    pub notes: Vec<TransactionNote>,     // All transaction notes
    pub time_extensions: Vec<TimeExtension>, // All time extensions
    pub cheating_reports: Vec<CheatingReport>, // All cheating reports
}

/// Seat mapping grid item - for displaying seat layout
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct SeatMapItem {
    pub seat_number: i32,
    pub student_nim: Option<String>,  // None if seat is empty
    pub student_name: Option<String>, // None if seat is empty
    pub submission_status: Option<SubmissionStatus>, // None if seat is empty
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct TransactionListItem {
    pub transaction_id: String,
    pub subject_code: String,
    pub subject_name: Option<String>,
    pub room_id: String,
    pub room_number: Option<String>,
    pub room_campus: Option<String>,
    pub date: String,
    pub time_start: String,
    pub time_end: String,
    pub proctor_id: String,
    pub proctor_initial: Option<String>,
    pub proctor_name: Option<String>,
    pub status: TransactionStatus,
    #[serde(default)]
    pub assigned_classes: Option<Vec<String>>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ReportTransactionRow {
    pub transaction_id: String,
    pub subject_code: String,
    pub subject_name: Option<String>,
    pub room_number: Option<String>,
    pub room_campus: Option<String>,
    pub date: String,
    pub time_start: String,
    pub time_end: String,
    pub proctor_initial: Option<String>,
    pub proctor_name: Option<String>,
    pub report_count: usize,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct TransactionFilterInput {
    pub date: Option<String>,
    pub room_number: Option<String>,
    pub subject_code: Option<String>,
    pub subject_name: Option<String>,
    pub status: Option<TransactionStatus>,
    pub proctor_keyword: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct ReportFilterInput {
    pub date: Option<String>,
    pub room_number: Option<String>,
    pub subject_keyword: Option<String>,
    pub proctor_keyword: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ApiUser {
    pub bn_number: String,
    pub nim: Option<String>,
    pub name: String,
    pub major: Option<String>,
    pub initial: Option<String>,
    pub role: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ApiEnrollment {
    pub class_code: Option<String>,
    pub subject_code: Option<String>,
    pub nim: Option<String>,
    #[serde(rename = "__typename")]
    pub typename: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ApiSubject {
    pub subject_code: String,
    pub subject_name: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ApiRoom {
    pub room_number: String,
    pub room_capacity: Option<i32>,
    pub campus: Option<String>,
}

impl ApiUser {
    pub fn to_internal_user(&self) -> UserInternal {
        let role = match self.role.as_deref().unwrap_or("Student") {
            "Student" => UserRole::Student,
            "Assistant" => UserRole::Assistant,
            "SubjectDevelopment" => UserRole::SubjectDevelopment,
            "ExamCoordinator" => UserRole::ExamCoordinator,
            _ => UserRole::Student,
        };
        UserInternal {
            id: self.bn_number.clone(),
            name: self.name.clone(),
            initial: self
                .initial
                .as_ref()
                .map(|value| value.trim().to_ascii_uppercase()),
            generation: None,
            nim: self.nim.clone(),
            major: self.major.clone(),
            role: role.clone(),
            bn_number: self.bn_number.clone(),
            password_hash: String::new(),
            password_salt: String::new(),
            last_login: None,
            created_at: Utc::now(),
            credits: None,
            synced_at: Some(Utc::now()),
            assistant_scopes: if role == UserRole::Assistant {
                vec![AssistantScope::Proctor]
            } else {
                Vec::new()
            },
        }
    }
}

impl ApiEnrollment {
    pub fn to_enrollment(&self) -> Enrollment {
        Enrollment {
            id: format!(
                "{}-{}-{}",
                self.nim.as_deref().unwrap_or_default(),
                self.subject_code.as_deref().unwrap_or_default(),
                self.class_code.as_deref().unwrap_or_default()
            ),
            student_nim: self.nim.clone().unwrap_or_default(),
            student_name: None,
            subject_code: self.subject_code.clone().unwrap_or_default(),
            subject_name: None,
            class_name: self.class_code.clone().unwrap_or_default(),
            synced_at: Some(Utc::now()),
        }
    }
}

impl ApiSubject {
    pub fn to_subject(&self) -> Subject {
        Subject {
            code: self.subject_code.clone(),
            name: self.subject_name.clone(),
            synced_at: Some(Utc::now()),
        }
    }
}

impl ApiRoom {
    pub fn to_room(&self) -> Room {
        Room {
            id: self.room_number.clone(),
            room_number: self.room_number.clone(),
            capacity: self.room_capacity,
            campus: self.campus.clone(),
            available: true,
            synced_at: Some(Utc::now()),
        }
    }
}
