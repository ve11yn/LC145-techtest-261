import { ReactElement, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import type { AssistantScope, UserPublic } from '../../utils/type';
import { getLocalUsers, updateAssistantScopes } from '../../api/tauriClient';
import NavigationBar from '../navigations';

const defaultAssistantScopes: AssistantScope[] = ['proctor'];

const scopeOptions: { value: AssistantScope; label: string; description: string }[] = [
  { value: 'proctor', label: 'Proctor', description: 'Can proctor exams and view their schedule' },
  { value: 'subject_development', label: 'Subject Development', description: 'Can manage exam cases' },
  { value: 'exam_coordinator', label: 'Exam Coordinator', description: 'Can assign roles & schedules' },
];

const describeScopes = (scopes: AssistantScope[] | undefined): string => {
  const list = scopes && scopes.length > 0 ? scopes : defaultAssistantScopes;
  return list
    .map(scope => scopeOptions.find(option => option.value === scope)?.label ?? scope)
    .join(', ');
};

function canManageAssistantAccess(userScopes: AssistantScope[] | undefined, role: string | undefined): boolean {
  if (!role) {
    return false;
  }
  if (role === 'exam_coordinator') {
    return true;
  }
  if (role === 'assistant') {
    return (userScopes ?? []).includes('exam_coordinator');
  }
  return false;
}

export default function AssistantRoleManager(): ReactElement {
  const { session, initializing } = useAuth();
  const navigate = useNavigate();
  const [assistants, setAssistants] = useState<UserPublic[]>([]);
  const [selectedAssistant, setSelectedAssistant] = useState<UserPublic | null>(null);
  const [selectedScopes, setSelectedScopes] = useState<Set<AssistantScope>>(new Set());
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const authorized = useMemo(
    () =>
      session ? canManageAssistantAccess(session.user.assistant_scopes, session.user.role) : false,
    [session],
  );

  useEffect(() => {
    if (!initializing && (!session || !authorized)) {
      navigate('/', { replace: true });
    }
  }, [initializing, session, authorized, navigate]);

  useEffect(() => {
    if (!session || !authorized) {
      return;
    }

    setLoading(true);
    getLocalUsers()
      .then(users => {
        const onlyAssistants = (users ?? []).filter(user => user.role === 'assistant');
        setAssistants(onlyAssistants);
        if (onlyAssistants.length > 0) {
          setSelectedAssistant(prev => prev ?? onlyAssistants[0]);
        }
      })
      .catch(err => setError(err instanceof Error ? err.message : 'Unable to load assistants'))
      .finally(() => setLoading(false));
  }, [session, authorized]);

  useEffect(() => {
    if (!selectedAssistant) {
      setSelectedScopes(new Set());
      return;
    }
    const scopes = selectedAssistant.assistant_scopes ?? defaultAssistantScopes;
    setSelectedScopes(new Set(scopes));
  }, [selectedAssistant]);

  const filteredAssistants = useMemo(() => {
    if (!search.trim()) {
      return assistants;
    }
    const keyword = search.trim().toLowerCase();
    return assistants.filter(assistant => {
      const haystack = `${assistant.name} ${assistant.initial ?? ''} ${assistant.bn_number}`.toLowerCase();
      return haystack.includes(keyword);
    });
  }, [assistants, search]);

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

  const handleSave = async () => {
    if (!selectedAssistant) {
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const scopes = Array.from(selectedScopes);
      const updated = await updateAssistantScopes(selectedAssistant.bn_number, scopes);
      setAssistants(prev =>
        prev.map(user => (user.bn_number === updated.bn_number ? { ...user, assistant_scopes: updated.assistant_scopes } : user)),
      );
      setSelectedAssistant(prev =>
        prev && prev.bn_number === updated.bn_number
          ? { ...prev, assistant_scopes: updated.assistant_scopes }
          : prev,
      );
      setSuccess('Assistant access updated successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update assistant');
    } finally {
      setSaving(false);
    }
  };

  if (initializing || !session || !authorized) {
    return <div className="p-8 text-white">Loading...</div>;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <NavigationBar session={session} onProfileClick={() => navigate('/profile')} />
      <main className="mx-auto max-w-6xl px-6 py-10">
        <header className="mb-8 flex flex-col gap-3 rounded-3xl border border-white/10 bg-white/5 p-6 shadow-card md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-white">Assistant Access Manager</h1>
            <p className="text-sm text-white/70">
              Assign assistant duties such as Proctor, Subject Development, or Exam Coordinator. JB20-1 is pre-set as
              an Exam Coordinator.
            </p>
          </div>
          <div>
            <input
              type="search"
              placeholder="Search assistant by name, initial, or BN number"
              value={search}
              onChange={event => setSearch(event.target.value)}
              className="w-full rounded-full border border-white/20 bg-slate-900/60 px-4 py-2 text-sm text-white placeholder:text-white/40 focus:border-brand-indigo focus:outline-none"
            />
          </div>
        </header>

        <section className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-3xl border border-white/10 bg-white/5 p-4">
            <h2 className="text-lg font-semibold text-white">Assistants</h2>
            {loading && <p className="mt-4 text-slate-300">Loading assistants...</p>}
            {error && !loading && <p className="mt-4 text-rose-300">{error}</p>}
            {!loading && filteredAssistants.length === 0 && (
              <p className="mt-4 text-slate-400">No assistants match the current filter.</p>
            )}
            <ul className="mt-4 space-y-2">
              {filteredAssistants.map(user => {
                const isSelected = user.bn_number === selectedAssistant?.bn_number;
                return (
                  <li key={user.bn_number}>
                    <button
                      type="button"
                      onClick={() => setSelectedAssistant(user)}
                      className={`w-full rounded-2xl border px-4 py-3 text-left transition hover:bg-white/5 ${
                        isSelected ? 'border-brand-indigo bg-brand-indigo/10' : 'border-white/10 bg-slate-900/40'
                      }`}
                    >
                      <p className="text-base font-semibold text-white">{user.name}</p>
                      <p className="text-sm text-white/70">
                        {user.initial ?? 'N/A'} • BN {user.bn_number}
                      </p>
                      <p className="text-xs text-white/50">Duties: {describeScopes(user.assistant_scopes)}</p>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="rounded-3xl border border-white/10 bg-white/5 p-6">
            <h2 className="text-lg font-semibold text-white">Configure Access</h2>
            {!selectedAssistant && <p className="mt-4 text-slate-400">Select an assistant to edit their duties.</p>}
            {selectedAssistant && (
              <div className="mt-4 space-y-4">
                <div>
                  <p className="text-base font-semibold text-white">{selectedAssistant.name}</p>
                  <p className="text-sm text-white/70">
                    {selectedAssistant.initial ?? 'N/A'} • BN {selectedAssistant.bn_number}
                  </p>
                </div>
                <div className="space-y-3">
                  {scopeOptions.map(option => (
                    <label key={option.value} className="flex cursor-pointer items-start gap-3 rounded-2xl border border-white/10 bg-slate-900/50 p-3 text-sm text-white">
                      <input
                        type="checkbox"
                        className="mt-1 h-4 w-4 rounded border-white/30 bg-transparent"
                        checked={selectedScopes.has(option.value)}
                        onChange={() => toggleScope(option.value)}
                      />
                      <span>
                        <span className="block font-semibold">{option.label}</span>
                        <span className="text-white/60">{option.description}</span>
                      </span>
                    </label>
                  ))}
                </div>
                {success && <p className="text-sm text-emerald-300">{success}</p>}
                {error && <p className="text-sm text-rose-300">{error}</p>}
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSave}
                  className="w-full rounded-full bg-brand-indigo px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-indigo/80 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
