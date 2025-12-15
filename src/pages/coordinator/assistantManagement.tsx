import { ReactElement, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import NavigationBar from '../navigations';
import { useAuth } from '../../context/AuthContext';
import type { AssistantScope, UserPublic, UserRole } from '../../utils/type';
import { getLocalUsers, updateAssistantScopes, updateUserRole } from '../../api/tauriClient';
import { hasExamCoordinatorAccess } from '../../utils/permission';

const roleOptions: UserRole[] = ['assistant', 'subject_development', 'exam_coordinator'];
const defaultAssistantScopes: AssistantScope[] = ['proctor'];
const scopeOptions: { value: AssistantScope; label: string; description: string }[] = [
  { value: 'proctor', label: 'Proctor', description: 'Can proctor exams and view their schedule' },
  { value: 'subject_development', label: 'Subject Development', description: 'Can manage exam cases' },
  { value: 'exam_coordinator', label: 'Exam Coordinator', description: 'Can assign roles & schedules' },
];

const summarizeScopes = (scopes: AssistantScope[] | undefined) => {
  const list = scopes && scopes.length > 0 ? scopes : defaultAssistantScopes;
  return list
    .map(scope => scopeOptions.find(option => option.value === scope)?.label ?? scope)
    .join(', ');
};

const parseAssistantGeneration = (user: UserPublic): string => {
  if (user.generation && user.generation.trim().length > 0) {
    return user.generation.trim();
  }
  const source = (user.initial ?? user.bn_number ?? '').trim();
  if (!source) {
    return 'Unknown';
  }
  const match = source.match(/(\d{2}(?:-\d+)?)/);
  if (match) {
    return match[1];
  }
  const fallback = user.nim?.slice(0, 2);
  return fallback ?? 'Unknown';
};

const generationSortValue = (value: string): number => {
  const match = value.match(/^(\d{2})(?:-(\d+))?$/);
  if (!match) {
    return Number.MAX_SAFE_INTEGER;
  }
  const year = parseInt(match[1], 10);
  const group = match[2] ? parseInt(match[2], 10) : 0;
  return year * 100 + group;
};

export default function AssistantManagement(): ReactElement {
  const { session, initializing } = useAuth();
  const navigate = useNavigate();
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generationFilter, setGenerationFilter] = useState<'all' | string>('all');
  const [editingUser, setEditingUser] = useState<UserPublic | null>(null);
  const [pendingRole, setPendingRole] = useState<UserRole>('assistant');
  const [selectedScopes, setSelectedScopes] = useState<Set<AssistantScope>>(new Set(defaultAssistantScopes));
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

  const normalizedSearch = search.trim().toLowerCase();

  const assistants = useMemo(() => users.filter(user => user.role === 'assistant'), [users]);

  const generationOptions = useMemo(() => {
    const map = new Map<string, number>();
    assistants.forEach(assistant => {
      const generation = parseAssistantGeneration(assistant);
      if (!map.has(generation)) {
        map.set(generation, generationSortValue(generation));
      }
    });
    return Array.from(map.entries())
      .map(([generation, sort]) => ({ generation, sort }))
      .sort((a, b) => a.sort - b.sort)
      .map(item => item.generation);
  }, [assistants]);

  const filteredAssistants = useMemo(() => {
    return assistants
      .filter(user => {
        if (!normalizedSearch) {
          return true;
        }
        const haystack = `${user.name} ${user.initial ?? ''}`.toLowerCase();
        return haystack.includes(normalizedSearch);
      })
      .filter(user => {
        if (generationFilter === 'all') {
          return true;
        }
        return parseAssistantGeneration(user) === generationFilter;
      });
  }, [assistants, normalizedSearch, generationFilter]);

  if (initializing || !session || !hasAccess) {
    return <div className="p-8 text-white">Loading...</div>;
  }

  const openEditor = (user: UserPublic) => {
    setEditingUser(user);
    setPendingRole(user.role);
    const scopes = user.assistant_scopes && user.assistant_scopes.length > 0 ? user.assistant_scopes : defaultAssistantScopes;
    setSelectedScopes(new Set(scopes));
    setFeedback(null);
  };

  const toggleScope = (scope: AssistantScope) => {
    setSelectedScopes(prev => {
      const updated = new Set(prev);
      if (updated.has(scope)) {
        updated.delete(scope);
      } else {
        updated.add(scope);
      }
      return updated;
    });
  };

  const scopesChanged = (user: UserPublic, next: Set<AssistantScope>) => {
    const current = new Set(user.assistant_scopes && user.assistant_scopes.length > 0 ? user.assistant_scopes : defaultAssistantScopes);
    if (current.size !== next.size) {
      return true;
    }
    let changed = false;
    next.forEach(value => {
      if (!current.has(value)) {
        changed = true;
      }
    });
    if (changed) {
      return true;
    }
    return false;
  };

  const handleSave = async () => {
    if (!editingUser) {
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      let current = editingUser;
      if (pendingRole !== editingUser.role) {
        current = await updateUserRole(editingUser.bn_number, pendingRole);
      }
      if (scopesChanged(editingUser, selectedScopes)) {
        current = await updateAssistantScopes(editingUser.bn_number, Array.from(selectedScopes));
      }
      setUsers(prev => prev.map(user => (user.bn_number === current.bn_number ? current : user)));
      setEditingUser(current);
      setFeedback('Assistant updated successfully.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to update assistant.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <NavigationBar session={session} onProfileClick={() => navigate('/profile')} />
      <main className="mx-auto max-w-6xl px-6 py-10">
        <header className="rounded-3xl border border-white/10 bg-white/5 p-6">
          <p className="text-xs uppercase tracking-wide text-white/60">User Directory</p>
          <h1 className="text-2xl font-semibold text-white">Assistant Management</h1>
          <p className="mt-2 text-sm text-white/70">Group assistants by generation to reassign roles or scopes.</p>
        </header>

        <section className="mt-8 rounded-3xl border border-white/10 bg-white/5 p-6">
          <input
            type="search"
            placeholder="Search assistant name or initial"
            value={search}
            onChange={event => setSearch(event.target.value)}
            className="w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
          />

          {loading && <p className="mt-4 text-white/70">Loading users...</p>}
          {error && !loading && <p className="mt-4 text-rose-300">{error}</p>}

          {!loading && !error && (
            <>
              {assistants.length > 0 && (
                <section className="mt-4 rounded-3xl border border-white/10 bg-white/5 p-4">
                  <div className="flex flex-wrap items-center gap-4">
                    <div className="flex-1">
                      <p className="text-xs font-semibold uppercase tracking-wide text-white/60">Generation</p>
                      <select
                        value={generationFilter}
                        onChange={event => setGenerationFilter(event.target.value as 'all' | string)}
                        className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/60 px-4 py-2 text-sm text-white"
                      >
                        <option value="all">All generations</option>
                        {generationOptions.map(option => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-semibold uppercase tracking-wide text-white/60">Bulk scopes</label>
                      <button
                        type="button"
                        onClick={() => setGenerationFilter('all')}
                        className="mt-2 rounded-full border border-white/20 px-3 py-1 text-xs font-semibold text-white transition hover:bg-white/10"
                      >
                        Clear filter
                      </button>
                    </div>
                  </div>
                </section>
              )}

              <div className="mt-4 overflow-hidden rounded-2xl border border-white/10">
                <table className="w-full text-left text-sm text-white/80">
                  <thead className="bg-white/5 text-xs uppercase text-white/60">
                    <tr>
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">Initial</th>
                      <th className="px-4 py-3">Generation</th>
                      <th className="px-4 py-3">NIM</th>
                      <th className="px-4 py-3">BN</th>
                      <th className="px-4 py-3">Scopes</th>
                      <th className="px-4 py-3">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAssistants.length === 0 && (
                      <tr>
                        <td className="px-4 py-6 text-center text-white/60" colSpan={6}>
                          No assistants match the current filters.
                        </td>
                      </tr>
                    )}
                    {filteredAssistants.map(user => (
                      <tr key={user.bn_number} className="border-t border-white/5">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-white">{user.name}</p>
                        </td>
                        <td className="px-4 py-3 text-white/70">{user.initial ?? '—'}</td>
                        <td className="px-4 py-3 text-white/70">{parseAssistantGeneration(user)}</td>
                        <td className="px-4 py-3 text-white/70">{user.nim ?? '—'}</td>
                        <td className="px-4 py-3 text-white/70">{user.bn_number}</td>
                        <td className="px-4 py-3 text-white/70">{summarizeScopes(user.assistant_scopes)}</td>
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
            </>
          )}
        </section>

        {editingUser && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 px-4 py-8">
            <div className="w-full max-w-xl rounded-3xl border border-white/10 bg-slate-900/95 p-6 shadow-2xl">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs uppercase tracking-wide text-white/60">Editing assistant</p>
                  <h2 className="text-lg font-semibold text-white">{editingUser.name}</h2>
                  <p className="text-xs text-white/60">BN {editingUser.bn_number} • {editingUser.initial ?? 'No initial'}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="rounded-full border border-white/20 px-3 py-1 text-xs font-semibold text-white transition hover:bg-white/10"
                >
                  Close
                </button>
              </div>
              <div className="mt-4 space-y-5">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-white/60">Role</p>
                  <select
                    value={pendingRole}
                    onChange={event => setPendingRole(event.target.value as UserRole)}
                    className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-2 text-sm text-white"
                  >
                    {roleOptions.map(option => (
                      <option key={option} value={option}>
                        {option.replace('_', ' ')}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-white/60">Assistant scopes</p>
                  <div className="mt-2 space-y-3">
                    {scopeOptions.map(option => {
                      const checked = selectedScopes.has(option.value);
                      return (
                        <label
                          key={option.value}
                          className={`flex cursor-pointer items-start gap-3 rounded-2xl border px-4 py-3 text-sm ${
                            checked ? 'border-brand-indigo bg-brand-indigo/15 text-white' : 'border-white/20 text-white/70 hover:text-white'
                          }`}
                        >
                          <input
                            type="checkbox"
                            className="mt-1 h-4 w-4 rounded border-white/30 bg-transparent"
                            checked={checked}
                            onChange={() => toggleScope(option.value)}
                          />
                          <span>
                            <span className="block font-semibold text-white">{option.label}</span>
                            <span className="text-xs text-white/60">{option.description}</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
              <div className="mt-6 flex items-center justify-between gap-2">
                {feedback && <p className="text-sm text-white/70">{feedback}</p>}
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSave}
                  className="rounded-full bg-brand-indigo px-6 py-2 text-sm font-semibold text-white transition hover:bg-brand-indigo/80 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
