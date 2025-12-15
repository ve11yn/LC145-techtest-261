import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import type { LoginResponse } from '../utils/type';
import UserProfileImg from '../components/userProfileImg';
import { logout } from '../api/tauriClient';
import { useAuth } from '../context/AuthContext';
import { hasExamCoordinatorAccess } from '../utils/permission';

interface NavLinkItem {
  to: string;
  label: string;
}

interface Props {
  session: LoginResponse;
  onProfileClick: () => void;
}

export default function NavigationBar({ session, onProfileClick }: Props) {
  const { setSession } = useAuth();
  const navigate = useNavigate();
  const [isProfileVisible, setIsProfileVisible] = useState(false);
  const hideTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navRef = useRef<HTMLElement | null>(null);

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
  const coordinatorAccess = hasExamCoordinatorAccess(user);
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  const toggleMenu = (id: string) => {
    setOpenMenu(prev => (prev === id ? null : id));
  };

  useEffect(() => {
    if (!openMenu) {
      return undefined;
    }

    const handleInteraction = (event: MouseEvent | TouchEvent) => {
      if (navRef.current && !navRef.current.contains(event.target as Node)) {
        setOpenMenu(null);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenMenu(null);
      }
    };

    document.addEventListener('mousedown', handleInteraction);
    document.addEventListener('touchstart', handleInteraction);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleInteraction);
      document.removeEventListener('touchstart', handleInteraction);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenu]);

  const baseTabs: NavLinkItem[] = useMemo(() => {
    if (user.role === 'student') {
      return [{ to: '/StudentDashboard', label: 'Dashboard' }];
    }
    if (user.role === 'assistant') {
      return [{ to: '/AssistantDashboard', label: 'Dashboard' }];
    }
    if (user.role === 'subject_development') {
      return [{ to: '/subject-development', label: 'Dashboard' }];
    }
    if (user.role === 'exam_coordinator') {
      return [{ to: '/exam-coordinator', label: 'Dashboard' }];
    }
    return [{ to: '/', label: 'Home' }];
  }, [user.role]);

  const transactionLinks = useMemo<NavLinkItem[]>(() => {
    const links: NavLinkItem[] = [];
    const canViewExams =
      user.role === 'assistant' || user.role === 'subject_development' || coordinatorAccess;
    if (canViewExams) {
      links.push({ to: '/coordinator/transaction-access', label: 'View Exams' });
    }
    return links;
  }, [coordinatorAccess, user.role]);

  const schedulingLinks = useMemo<NavLinkItem[]>(() => {
    if (!coordinatorAccess) {
      return [];
    }
    return [
      { to: '/coordinator/exam-scheduler', label: 'Exam Scheduler' },
      { to: '/coordinator/exam-creator', label: 'Create Exam' },
    ];
  }, [coordinatorAccess]);

  const managementLinks = useMemo<NavLinkItem[]>(() => {
    const links: NavLinkItem[] = [];
    if (user.role === 'subject_development' || coordinatorAccess) {
      links.push({ to: '/subject-management', label: 'Subject Management' });
    }
    if (coordinatorAccess) {
      links.push({ to: '/student-management', label: 'Student Management' });
      links.push({ to: '/assistant-management', label: 'Assistant Management' });
      links.push({ to: '/room-management', label: 'Room Management' });
      links.push({ to: '/coordinator/classrooms', label: 'Classrooms' });
    }
    return links;
  }, [coordinatorAccess, user.role]);

  const identifier = user.nim ?? user.initial ?? user.bn_number;
  const nimDisplay = user.nim ?? identifier ?? 'Not available';

  const nameDisplay = user.role === 'student'
    ? `${user.nim ?? 'Unknown'} – ${user.name}`
    : `${user.initial ?? user.bn_number} – ${user.name}`;

  const renderMenu = (id: string, label: string, links: NavLinkItem[]) => {
    if (links.length === 0) {
      return null;
    }
    const isOpen = openMenu === id;
    const menuId = `${id}-menu`;
    return (
      <li key={id} className="relative">
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={menuId}
          aria-haspopup="true"
          onClick={() => toggleMenu(id)}
          className="flex items-center gap-1 rounded-full px-3 py-2 text-sm font-semibold text-white/80 transition hover:bg-white/10"
        >
          {label}
          <span className="text-xs">▾</span>
        </button>
        {isOpen && (
          <div
            id={menuId}
            className="absolute left-0 top-full z-30 mt-2 min-w-[220px] rounded-2xl border border-white/10 bg-slate-900/95 p-3 shadow-2xl"
          >
            <ul className="space-y-1 text-sm text-white/80">
              {links.map(link => (
                <li key={link.to}>
                  <NavLink
                    to={link.to}
                    onClick={() => setOpenMenu(null)}
                    className={({ isActive }) =>
                      `flex rounded-xl px-3 py-2 transition ${isActive ? 'bg-white/10 text-white' : 'hover:bg-white/5'}`
                    }
                  >
                    {link.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        )}
      </li>
    );
  };

  return (
    <nav ref={navRef} className="flex items-center justify-between border-b border-white/10 bg-white/10 px-6 py-3 backdrop-blur-xl">
      <ul className="flex flex-wrap items-center gap-2">
        {baseTabs.map(tab => (
          <li key={tab.to}>
            <NavLink
              className="text-sm font-semibold text-white/80 hover:text-white"
              to={tab.to}
              onClick={() => setOpenMenu(null)}
            >
              {tab.label}
            </NavLink>
          </li>
        ))}
        {renderMenu('transactions', 'View Exams', transactionLinks)}
        {renderMenu('scheduling', 'Scheduling', schedulingLinks)}
        {renderMenu('management', 'Management', managementLinks)}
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
