import { ReactElement, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import NavigationBar from '../navigations';
import { useAuth } from '../../context/AuthContext';
import type { UserPublic, UserRole } from '../../utils/type';
import { getLocalUsers, updateUserRole } from '../../api/tauriClient';
import { hasExamCoordinatorAccess } from '../../utils/permission';

const roleOptions: UserRole[] = ['student', 'assistant', 'subject_development', 'exam_coordinator'];

export default function UserManagement(): ReactElement {
  const { session, initializing } = useAuth();
  const navigate = useNavigate();
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<UserRole | 'all'>('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingUser, setEditingUser] = useState<UserPublic | null>(null);
  const [pendingRole, setPendingRole] = useState<UserRole>('assistant');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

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
    getLocalUsers()
      .then(list => setUsers(list ?? []))
      .catch(err => setError(err instanceof Error ? err.message : 'Unable to load users'))
      .finally(() => setLoading(false));
  }, [session, hasAccess]);

  const filteredUsers = useMemo(() => {
    return users.filter(user => {
      const matchesRole = roleFilter === 'all' || user.role === roleFilter;
      if (!matchesRole) {
        return false;
      }
      if (!search.trim()) {
        return true;
      }
      const haystack = `${user.name} ${user.initial ?? ''} ${user.nim ?? ''}`.toLowerCase();
      return haystack.includes(search.trim().toLowerCase());
    });
  }, [users, search, roleFilter]);

  if (initializing || !session || !hasAccess) {
    return <div className="p-8 text-white">Loading...</div>;
  }

  const openEditor = (user: UserPublic) => {
    setEditingUser(user);
    setPendingRole(user.role);
    setFeedback(null);
  };

  const handleSave = async () => {
    if (!editingUser) {
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await updateUserRole(editingUser.bn_number, pendingRole);
      setUsers(prev => prev.map(user => (user.bn_number === updated.bn_number ? updated : user)));
      setFeedback('Role updated successfully.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to update role.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <NavigationBar session={session} onProfileClick={() => navigate('/profile')} />
      <main className="mx-auto max-w-6xl px-6 py-10">
        <header className="rounded-3xl border border-white/10 bg-white/5 p-6">
          <h1 className="text-2xl font-semibold text-white">User Management</h1>
          <p className="mt-2 text-sm text-white/70">View and update registered users. White rows = assistants, pink = students.</p>
        </header>

        <section className="mt-8 rounded-3xl border border-white/10 bg-white/5 p-6">
          <div className="grid gap-4 md:grid-cols-2">
            <input
              type="search"
              placeholder="Search name, initial, or NIM"
              value={search}
              onChange={event => setSearch(event.target.value)}
              className="rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
            />
            <select
              value={roleFilter}
              onChange={event => setRoleFilter((event.target.value as UserRole) || 'all')}
              className="rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
            >
              <option value="all">All roles</option>
              {roleOptions.map(option => (
                <option key={option} value={option}>
                  {option.replace('_', ' ')}
                </option>
              ))}
            </select>
          </div>

          {loading && <p className="mt-4 text-white/70">Loading users...</p>}
          {error && !loading && <p className="mt-4 text-rose-300">{error}</p>}

          {!loading && !error && (
            <div className="mt-4 overflow-hidden rounded-2xl border border-white/10">
              <table className="w-full text-left text-sm text-white/80">
                <thead className="bg-white/5 text-xs uppercase text-white/60">
                  <tr>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Identifier</th>
                    <th className="px-4 py-3">BN</th>
                    <th className="px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.length === 0 && (
                    <tr>
                      <td className="px-4 py-6 text-center text-white/60" colSpan={5}>
                        No users match the current filters.
                      </td>
                    </tr>
                  )}
                  {filteredUsers.map(user => (
                    <tr key={user.bn_number} className={`border-t border-white/5 ${user.role === 'student' ? 'bg-rose-500/5' : 'bg-transparent'}`}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-white">{user.name}</p>
                        <p className="text-xs text-white/60">{user.initial ?? user.nim ?? '—'}</p>
                      </td>
                      <td className="px-4 py-3 text-white/70">{user.role.replace('_', ' ')}</td>
                      <td className="px-4 py-3 text-white/70">{user.nim ?? user.initial ?? '—'}</td>
                      <td className="px-4 py-3 text-white/70">{user.bn_number}</td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => openEditor(user)}
                          className="rounded-full border border-white/20 px-3 py-1 text-xs font-semibold text-white transition hover:bg-white/10"
                        >
                          Edit Role
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {editingUser && (
          <div className="mt-6 rounded-3xl border border-white/10 bg-white/5 p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">Update Role – {editingUser.name}</h2>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="rounded-full border border-white/20 px-3 py-1 text-xs text-white"
              >
                Close
              </button>
            </div>
            <select
              value={pendingRole}
              onChange={event => setPendingRole(event.target.value as UserRole)}
              className="mt-4 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
            >
              {roleOptions.map(option => (
                <option key={option} value={option}>
                  {option.replace('_', ' ')}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="mt-4 rounded-full bg-brand-indigo px-6 py-2 text-sm font-semibold text-white transition hover:bg-brand-indigo/80 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {saving ? 'Saving...' : 'Save Role'}
            </button>
            {feedback && <p className="mt-3 text-sm text-white/70">{feedback}</p>}
          </div>
        )}
      </main>
    </div>
  );
}
