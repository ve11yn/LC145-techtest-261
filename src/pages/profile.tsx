import { ReactElement, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import NavigationBar from './navigations';

export default function ProfilePage(): ReactElement {
  const { session, initializing } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!initializing && !session) {
      navigate('/', { replace: true });
    }
  }, [initializing, session, navigate]);

  if (initializing || !session) {
    return <div className="p-8 text-white">Loading...</div>;
  }

  const user = session.user;
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <NavigationBar session={session} onProfileClick={() => undefined} />
      <main className="mx-auto max-w-3xl px-6 py-10">
        <section className="rounded-3xl border border-white/10 bg-white/5 p-6 shadow-card">
          <h2 className="text-2xl font-semibold text-white">Profile</h2>
          <dl className="mt-6 space-y-4 text-white/80">
            <div>
              <dt className="text-xs uppercase tracking-wide text-white/60">Name</dt>
              <dd className="text-lg font-semibold text-white">{user.name}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-white/60">Role</dt>
              <dd className="text-lg font-semibold text-white">{user.role}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-white/60">Identifier</dt>
              <dd className="text-lg font-semibold text-white">
                {user.nim ?? user.initial ?? user.bn_number}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-white/60">Major</dt>
              <dd className="text-lg font-semibold text-white">{user.major ?? 'Not specified'}</dd>
            </div>
          </dl>
        </section>
      </main>
    </div>
  );
}
