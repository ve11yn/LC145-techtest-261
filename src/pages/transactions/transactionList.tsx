import { FormEvent, ReactElement, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import NavigationBar from '../navigations';
import { useAuth } from '../../context/AuthContext';
import type { TransactionFilterInput, TransactionListItem, TransactionStatus } from '../../utils/type';
import { filterExamTransactions } from '../../api/tauriClient';

const statusOptions: TransactionStatus[] = ['ongoing', 'finished', 'unfinished'];

const emptyFilters: TransactionFilterInput = {
  date: null,
  room_number: null,
  subject_code: null,
  subject_name: null,
  status: null,
  proctor_keyword: null,
};

export default function TransactionListPage(): ReactElement {
  const { session, initializing } = useAuth();
  const navigate = useNavigate();
  const [filters, setFilters] = useState<TransactionFilterInput>({ ...emptyFilters });
  const [appliedFilters, setAppliedFilters] = useState<TransactionFilterInput>({ ...emptyFilters });
  const [transactions, setTransactions] = useState<TransactionListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const allowed = useMemo(() => {
    if (!session) {
      return false;
    }
    return session.user.role === 'exam_coordinator' || session.user.role === 'subject_development';
  }, [session]);

  useEffect(() => {
    if (!initializing && (!session || !allowed)) {
      navigate('/', { replace: true });
    }
  }, [session, initializing, allowed, navigate]);

  useEffect(() => {
    if (!session || !allowed) {
      return;
    }
    setLoading(true);
    setError(null);
    filterExamTransactions(appliedFilters)
      .then(rows => setTransactions(rows ?? []))
      .catch(err => setError(err instanceof Error ? err.message : 'Failed to load transactions'))
      .finally(() => setLoading(false));
  }, [session, allowed, appliedFilters]);

  if (initializing || !session || !allowed) {
    return <div className="p-8 text-white">Loading...</div>;
  }

  const handleInputChange = (field: keyof TransactionFilterInput, value: string) => {
    setFilters(prev => ({ ...prev, [field]: value ? value : null }));
  };

  const handleStatusChange = (value: string) => {
    if (!value) {
      setFilters(prev => ({ ...prev, status: null }));
      return;
    }
    setFilters(prev => ({ ...prev, status: value as TransactionStatus }));
  };

  const handleApplyFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAppliedFilters({ ...filters });
  };

  const handleClearFilters = () => {
    setFilters({ ...emptyFilters });
    setAppliedFilters({ ...emptyFilters });
  };

  const statusBadge = (status: TransactionStatus) => {
    switch (status) {
      case 'finished':
        return 'bg-emerald-500/10 text-emerald-200 border-emerald-500/30';
      case 'ongoing':
        return 'bg-cyan-500/10 text-cyan-200 border-cyan-500/30';
      default:
        return 'bg-rose-500/10 text-rose-200 border-rose-500/30';
    }
  };

  const hasActiveFilters = Object.values(appliedFilters).some(value => value && value.toString().trim() !== '');

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <NavigationBar session={session} onProfileClick={() => navigate('/profile')} />
      <main className="mx-auto max-w-6xl px-6 py-10">
        <div className="rounded-3xl border border-white/10 bg-white/5 p-6 shadow-card">
          <h1 className="text-2xl font-semibold text-white">Transactions</h1>
          <p className="mt-2 text-sm text-white/70">
            Filter and review all exam transactions. Click a row to inspect the full transaction details.
          </p>
        </div>

        <section className="mt-8 rounded-3xl border border-white/10 bg-white/5 p-6">
          <form onSubmit={handleApplyFilters} className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="text-sm font-semibold text-white">Date</label>
              <input
                type="date"
                value={filters.date ?? ''}
                onChange={event => handleInputChange('date', event.target.value)}
                className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-sm font-semibold text-white">Room</label>
              <input
                type="text"
                placeholder="Room number"
                value={filters.room_number ?? ''}
                onChange={event => handleInputChange('room_number', event.target.value)}
                className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-sm font-semibold text-white">Subject Code</label>
              <input
                type="text"
                placeholder="Enter subject code"
                value={filters.subject_code ?? ''}
                onChange={event => handleInputChange('subject_code', event.target.value)}
                className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-sm font-semibold text-white">Subject Name</label>
              <input
                type="text"
                placeholder="Enter subject name"
                value={filters.subject_name ?? ''}
                onChange={event => handleInputChange('subject_name', event.target.value)}
                className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-sm font-semibold text-white">Status</label>
              <select
                value={filters.status ?? ''}
                onChange={event => handleStatusChange(event.target.value)}
                className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
              >
                <option value="">All</option>
                {statusOptions.map(option => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-sm font-semibold text-white">Proctor</label>
              <input
                type="text"
                placeholder="Name or initial"
                value={filters.proctor_keyword ?? ''}
                onChange={event => handleInputChange('proctor_keyword', event.target.value)}
                className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/50 px-4 py-2 text-sm text-white"
              />
            </div>
            <div className="md:col-span-2 lg:col-span-3">
              <div className="flex flex-wrap gap-3">
                <button
                  type="submit"
                  className="rounded-full bg-brand-indigo px-6 py-2 text-sm font-semibold text-white transition hover:bg-brand-indigo/80"
                >
                  Apply Filters
                </button>
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="rounded-full border border-white/20 px-6 py-2 text-sm font-semibold text-white/80 transition hover:bg-white/10"
                >
                  Clear Filters
                </button>
                {hasActiveFilters && (
                  <span className="rounded-full border border-white/20 px-4 py-1 text-xs uppercase tracking-wide text-white/60">
                    {transactions.length} match(es)
                  </span>
                )}
              </div>
            </div>
          </form>
        </section>

        <section className="mt-8 rounded-3xl border border-white/10 bg-white/5">
          {loading && <p className="px-6 py-6 text-slate-300">Loading transactions...</p>}
          {error && !loading && <p className="px-6 py-6 text-rose-300">{error}</p>}
          {!loading && !error && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-max text-left text-sm text-white/80">
                <thead className="bg-white/5 text-xs uppercase text-white/60">
                  <tr>
                    <th className="px-4 py-3">Subject</th>
                    <th className="px-4 py-3">Room</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Time</th>
                    <th className="px-4 py-3">Proctor</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.length === 0 && (
                    <tr>
                      <td className="px-4 py-6 text-center text-white/60" colSpan={6}>
                        No transactions match the current filters.
                      </td>
                    </tr>
                  )}
                  {transactions.map(item => (
                    <tr
                      key={item.transaction_id}
                      className="cursor-pointer border-t border-white/5 transition hover:bg-white/5"
                      onClick={() => navigate(`/transactions/${item.transaction_id}`)}
                    >
                      <td className="px-4 py-3">
                        <p className="font-semibold text-white">{item.subject_name ?? item.subject_code}</p>
                        <p className="text-xs uppercase tracking-wide text-white/50">{item.subject_code}</p>
                      </td>
                      <td className="px-4 py-3 text-white/70">
                        {item.room_number ?? 'Unassigned'}
                        {item.room_campus && <span className="text-xs text-white/50"> • {item.room_campus}</span>}
                      </td>
                      <td className="px-4 py-3 text-white/70">{item.date}</td>
                      <td className="px-4 py-3 text-white/70">
                        {item.time_start} - {item.time_end}
                      </td>
                      <td className="px-4 py-3 text-white/70">
                        {item.proctor_name ?? item.proctor_initial ?? '—'}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${statusBadge(item.status)}`}>
                          {item.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
