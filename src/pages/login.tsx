import { ChangeEvent, FormEvent, ReactElement, useCallback, useEffect, useState } from 'react';
import { login, logout } from '../api/tauriClient';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

type LoginForm = {
  username: string;
  password: string;
};

const initialFormState: LoginForm = { username: '', password: '' };

export default function LoginPage(): ReactElement {
  const [form, setForm] = useState<LoginForm>(initialFormState);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const navigate = useNavigate();
  const { session, setSession } = useAuth();

  useEffect(() => {
    if (session) {
      setStatusMessage(`Welcome back, ${session.user.name}`);
    } else {
      setStatusMessage(null);
    }
  }, [session]);

  const validateForm = useCallback((): string | null => {
    if (!form.username.trim() || !form.password.trim()) {
      return 'All fields must be filled.';
    }
    return null;
  }, [form.username, form.password]);

  const handleChange = useCallback((evt: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = evt.target;
    setForm(prev => ({ ...prev, [name]: value }));
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setError(null);
    setStatusMessage(null);

    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsLoading(true);
    try {
      const response = await login(form.username.trim(), form.password);
      setSession(response);
      const roleRouteMap: Record<string, string> = {
        student: '/StudentDashboard',
        assistant: '/AssistantDashboard',
        subject_development: '/subject-development',
        exam_coordinator: '/exam-coordinator',
      };
      const target = roleRouteMap[response.user.role] ?? '/';
      navigate(target, { replace: true });
      setForm(initialFormState);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogout = async (): Promise<void> => {
    setIsLoading(true);
    setError(null);
    try {
      await logout();
      setSession(null);
      setStatusMessage('You have been logged out.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Logout failed.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen px-4 text-slate-100">
      <div className="mx-auto flex min-h-[calc(100vh)] max-w-5xl items-center justify-center">
        <div
          className="w-full max-w-xl rounded-xl border border-white/10 bg-white/5 p-8 text-slate-50 shadow-card backdrop-blur-2xl sm:p-10"
          role="main"
        >
          <header className="mb-8 flex flex-col items-center text-center">
            <h1 className="mt-4 text-2xl font-semibold leading-snug text-white sm:text-3xl">SR Exam</h1>
          </header>

          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            <div>
              <label className="block text-sm font-semibold text-slate-100" htmlFor="username">Username</label>
              <div className="mt-2 flex flex-col gap-2">
                <input
                  id="username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  placeholder="Username"
                  value={form.username}
                  onChange={handleChange}
                  disabled={isLoading}
                  aria-required={true}
                  className="w-full rounded-xl border border-white/20 bg-slate-900/60 px-4 py-3 text-base text-white placeholder:text-slate-400 transition focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/60 disabled:cursor-not-allowed disabled:opacity-60"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-100" htmlFor="password">Password</label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                placeholder="Enter password"
                value={form.password}
                onChange={handleChange}
                disabled={isLoading}
                aria-required={true}
                className="mt-2 w-full rounded-xl border border-white/20 bg-slate-900/60 px-4 py-3 text-base text-white placeholder:text-slate-400 transition focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/60 disabled:cursor-not-allowed disabled:opacity-60"
              />
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full rounded-xl bg-gradient-to-r from-brand-indigo to-brand-cyan px-4 py-3 text-lg font-semibold text-white shadow-lg transition focus:outline-none focus:ring-2 focus:ring-cyan-200 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isLoading ? 'Authenticating…' : 'Login'}
            </button>
          </form>

          {error && (
            <p className="mt-6 text-center text-sm font-medium text-rose-300" role="alert">
              {error}
            </p>
          )}

          {statusMessage && !error && (
            <p className="mt-6 text-center text-sm font-medium text-emerald-300">{statusMessage}</p>
          )}

          {session && (
            <div className="mt-8 rounded-2xl border border-white/10 bg-slate-900/60 p-5 text-sm text-slate-100" aria-live="polite">
              <dl className="grid grid-cols-2 gap-4">
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-400">User</dt>
                  <dd className="mt-1 text-base font-semibold text-white">{session.user.name}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-400">Role</dt>
                  <dd className="mt-1 text-base font-semibold text-white">{session.user.role}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-400">Identifier</dt>
                  <dd className="mt-1 text-base font-semibold text-white">
                    {session.user.nim ?? session.user.initial ?? session.user.bn_number}
                  </dd>
                </div>
              </dl>
              <div className="mt-6 flex justify-end">
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={isLoading}
                  className="rounded-full border border-white/40 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Logout
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
