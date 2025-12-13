import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import type { LoginResponse } from '../utils/type';
import UserProfileImg from '../components/userProfileImg';
import { logout } from '../api/tauriClient';
import { useAuth } from '../context/AuthContext';
import { hasExamCoordinatorAccess } from '../utils/permission';

interface Props {
  session: LoginResponse;
  onProfileClick: () => void;
}

export default function NavigationBar({ session, onProfileClick }: Props) {
  const { setSession } = useAuth();
  const navigate = useNavigate();
  const [isProfileVisible, setIsProfileVisible] = useState(false);
  const hideTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleLogout = async () => {
    await logout();
    setSession(null);
    navigate('/', { replace: true });
  };
  const clearHideTimeout = () => {
    if (hideTimeoutRef.current) {
      clearTimeout(hideTimeoutRef.current);
      hideTimeoutRef.current = null;
    }
  };

  const scheduleHide = () => {
    clearHideTimeout();
    hideTimeoutRef.current = setTimeout(() => {
      setIsProfileVisible(false);
      hideTimeoutRef.current = null;
    }, 5000);
  };

  const handleProfileMouseEnter = () => {
    setIsProfileVisible(true);
    scheduleHide();
  };

  const handleProfileMouseLeave = () => {
    setIsProfileVisible(false);
    clearHideTimeout();
  };

  useEffect(() => {
    return () => clearHideTimeout();
  }, []);
  const { user } = session;
  const assistantScopes = useMemo(() => user.assistant_scopes ?? [], [user.assistant_scopes]);
  const coordinatorAccess = hasExamCoordinatorAccess(user);
  const tabs = useMemo(() => {
    if (user.role === 'student') {
      return [{ to: '/StudentDashboard', label: 'Dashboard' }];
    }

    if (user.role === 'assistant') {
      const baseTabs = [{ to: '/AssistantDashboard', label: 'Dashboard' }];
      if (assistantScopes.includes('exam_coordinator')) {
        baseTabs.push({ to: '/assistant/role-manager', label: 'Assistant Access' });
      }
      if (coordinatorAccess) {
        baseTabs.push(
          { to: '/coordinator/transaction-access', label: 'Transaction Detail' },
          { to: '/transactions', label: 'View Transactions' },
          { to: '/coordinator/schedules', label: 'View Schedules' },
          { to: '/coordinator/exam-scheduler', label: 'Exam Scheduler' },
          { to: '/coordinator/exam-creator', label: 'Create Exam' },
          { to: '/subject-management', label: 'Subject Mgmt' },
          { to: '/user-management', label: 'User Mgmt' },
          { to: '/room-management', label: 'Room Mgmt' },
        );
      }
      return baseTabs;
    }

    if (user.role === 'subject_development') {
      return [
        { to: '/subject-development', label: 'Dashboard' },
        { to: '/coordinator/transaction-access', label: 'Transaction Detail' },
        { to: '/transactions', label: 'View Transactions' },
        { to: '/subject-management', label: 'Subject Management' },
      ];
    }

    if (user.role === 'exam_coordinator') {
      return [
        { to: '/exam-coordinator', label: 'Dashboard' },
        { to: '/coordinator/transaction-access', label: 'Transaction Detail' },
        { to: '/transactions', label: 'View Transactions' },
        { to: '/coordinator/schedules', label: 'View Schedules' },
        { to: '/coordinator/exam-scheduler', label: 'Exam Scheduler' },
        { to: '/coordinator/exam-creator', label: 'Create Exam' },
        { to: '/subject-management', label: 'Subject Mgmt' },
        { to: '/user-management', label: 'User Mgmt' },
        { to: '/room-management', label: 'Room Mgmt' },
      ];
    }

    return [{ to: '/', label: 'Home' }];
  }, [assistantScopes, coordinatorAccess, user.role]);

  const identifier = user.nim ?? user.initial ?? user.bn_number;
  const nimDisplay = user.nim ?? identifier ?? 'Not available';

  const nameDisplay = user.role === 'student'
    ? `${user.nim ?? 'Unknown'} – ${user.name}`
    : `${user.initial ?? user.bn_number} – ${user.name}`;

  return (
    <nav className="flex items-center justify-between border-b border-white/10 bg-white/10 px-6 py-3 backdrop-blur-xl">
      <ul className="flex gap-4">
        {tabs.map(tab => (
          <li key={tab.to}>
            <NavLink className="text-sm font-semibold text-white/80 hover:text-white" to={tab.to}>
              {tab.label}
            </NavLink>
          </li>
        ))}
      </ul>
      <div className="relative" onMouseEnter={handleProfileMouseEnter} onMouseLeave={handleProfileMouseLeave}>
        <button
          type="button"
          onClick={onProfileClick}
          className="group flex items-center gap-3 rounded-full px-3 py-2 transition hover:bg-white/5"
          aria-label="Go to profile"
        >
          <UserProfileImg name={user.name} />
          <div className="text-left">
            <p className="text-xs uppercase tracking-wide text-white/60">
              {user.role === 'student' ? 'NIM' : 'Initial'}
            </p>
            <p className="text-sm font-semibold text-white">{nameDisplay}</p>
          </div>
        </button>
        {isProfileVisible && (
          <div className="absolute right-0 top-14 flex w-64 flex-col items-center gap-3 rounded-2xl border border-white/10 bg-slate-900/95 p-5 text-sm text-white shadow-2xl">
            <UserProfileImg name={user.name} size="lg" />
            <p className="text-base font-semibold text-white">{user.name}</p>
            <p className="text-sm text-white/80">Major: {user.major ?? 'Not specified'}</p>
            <p className="text-sm text-white/80">NIM: {nimDisplay}</p>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full rounded-full border border-white/30 px-3 py-2 text-xs font-semibold text-white transition hover:bg-white/10"
            >
              Logout
            </button>
          </div>
        )}
      </div>
    </nav>
  );
}
