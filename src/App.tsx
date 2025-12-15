import { Routes, Route } from "react-router-dom";
import LoginPage from "./pages/login";
import StudentDashboard from "./pages/student/studentDashboard";
import AssistantDashboard from './pages/assistant/assistantDashboard';
import TransactionListPage from './pages/transactions/transactionList';
import TransactionDetailPage from './pages/transactions/transactionDetail';
import CoordinatorDashboard from './pages/coordinator/coordinatorDashboard';
import TransactionAccess from './pages/coordinator/transactionAccess';
import ScheduleViewer from './pages/coordinator/scheduleViewer';
import ExamScheduler from './pages/coordinator/examScheduler';
import ExamCreator from './pages/coordinator/examCreator';
import ClassDirectory from './pages/coordinator/classDirectory';
import SubjectManagement from './pages/coordinator/subjectManagement';
import StudentManagement from './pages/coordinator/studentManagement';
import AssistantManagement from './pages/coordinator/assistantManagement';
import RoomManagement from './pages/coordinator/roomManagement';
import ProfilePage from './pages/profile';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LoginPage />} />
      <Route path="/StudentDashboard" element={<StudentDashboard />} />
      <Route path="/AssistantDashboard" element={<AssistantDashboard />} />
      <Route path="/subject-development" element={<AssistantDashboard />} />
      <Route path="/exam-coordinator" element={<CoordinatorDashboard />} />
      <Route path="/coordinator/transaction-access" element={<TransactionAccess />} />
      <Route path="/coordinator/schedules" element={<ScheduleViewer />} />
      <Route path="/coordinator/exam-scheduler" element={<ExamScheduler />} />
      <Route path="/coordinator/exam-creator" element={<ExamCreator />} />
      <Route path="/coordinator/classrooms" element={<ClassDirectory />} />
      <Route path="/subject-management" element={<SubjectManagement />} />
      <Route path="/student-management" element={<StudentManagement />} />
      <Route path="/assistant-management" element={<AssistantManagement />} />
      <Route path="/room-management" element={<RoomManagement />} />
      <Route path="/transactions" element={<TransactionListPage />} />
      <Route path="/transactions/:transactionId" element={<TransactionDetailPage />} />
      <Route path="/profile" element={<ProfilePage />} />
    </Routes>
  );
}
