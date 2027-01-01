import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Search,
  RefreshCw,
  Eye,
  CheckCircle2,
  Reply,
  Archive,
  RotateCcw,
  Trash2,
  X,
  Copy,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  Phone,
  Building2,
  Mail,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CentralInboxRecord, SubmissionStatus } from '../lib/types';
import {
  getCategoryLabel,
  formatSubmissionDateTime,
  SUBMISSION_STATUS_OPTIONS,
} from '../lib/submissions';
import { ConfirmModal } from './ConfirmModal';

type LinkedTab = 'tickets' | 'registrations' | 'users';
type RecordTypeFilter =
  | 'all'
  | 'enquiry'
  | 'support_ticket'
  | 'tournament_registration'
  | 'user_registration';
type SortOrder = 'newest' | 'oldest';

interface InboxCounts {
  total: number;
  new: number;
  reviewed: number;
  replied: number;
  archived: number;
  enquiries: number;
  supportTickets: number;
  tournamentRegistrations: number;
  userRegistrations: number;
}

interface SubmissionsApiResponse {
  ok?: boolean;
  submissions?: CentralInboxRecord[];
  counts?: InboxCounts;
  canDelete?: boolean;
  canReadUsers?: boolean;
  error?: string;
}

const STATUS_BADGE: Record<SubmissionStatus, { label: string; className: string }> = {
  new: {
    label: 'New',
    className: 'bg-[#FF1E32]/15 text-[#FF6B78] border-[#FF1E32]/40',
  },
  reviewed: {
    label: 'Reviewed',
    className: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
  },
  replied: {
    label: 'Replied',
    className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  },
  archived: {
    label: 'Archived',
    className: 'bg-white/5 text-[#A1A1AA] border-white/15',
  },
};

const SOURCE_TYPE_LABEL: Record<CentralInboxRecord['sourceType'], string> = {
  enquiry: 'Enquiry / Form',
  support_ticket: 'Support Ticket',
  tournament_registration: 'Registration',
  user_registration: 'User Account',
};

interface ContactInboxPanelProps {
  onNavigateTab?: (tab: LinkedTab) => void;
}

export function ContactInboxPanel({ onNavigateTab }: ContactInboxPanelProps) {
  const { user, isAdmin } = useApp();
  const [records, setRecords] = useState<CentralInboxRecord[]>([]);
  const [counts, setCounts] = useState<InboxCounts>({
    total: 0,
    new: 0,
    reviewed: 0,
    replied: 0,
    archived: 0,
    enquiries: 0,
    supportTickets: 0,
    tournamentRegistrations: 0,
    userRegistrations: 0,
  });
  const [serverCanDelete, setServerCanDelete] = useState(false);
  const [canReadUsers, setCanReadUsers] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [mutatingId, setMutatingId] = useState<string | null>(null);

  // Filters & controls
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<RecordTypeFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | SubmissionStatus>('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('newest');

  // Pagination
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modals
  const [selected, setSelected] = useState<CentralInboxRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CentralInboxRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [copiedRef, setCopiedRef] = useState<string | null>(null);

  const canDeleteRecords = isAdmin || serverCanDelete;

  const loadSubmissions = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/submissions', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = (await res.json().catch(() => ({}))) as SubmissionsApiResponse;
      if (!res.ok || !data.ok) {
        setError(data.error || 'Unable to load submissions from the server.');
        return;
      }
      const nextList = Array.isArray(data.submissions) ? data.submissions : [];
      setRecords(nextList);
      if (data.counts) setCounts(data.counts);
      setServerCanDelete(Boolean(data.canDelete));
      setCanReadUsers(Boolean(data.canReadUsers));

      // Keep open modal synced with refreshed record
      setSelected((prev) => {
        if (!prev) return null;
        return nextList.find((item) => item.uid === prev.uid) || null;
      });
    } catch {
      setError('Network error while loading central inbox submissions.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadSubmissions();
  }, [loadSubmissions]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    records.forEach((r) => {
      if (r.category) set.add(r.category);
    });
    return Array.from(set).sort((a, b) => getCategoryLabel(a).localeCompare(getCategoryLabel(b)));
  }, [records]);

  const sourceForms = useMemo(() => {
    const set = new Set<string>();
    records.forEach((r) => {
      if (r.sourceForm) set.add(r.sourceForm);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = records.filter((item) => {
      if (typeFilter !== 'all' && item.sourceType !== typeFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (sourceFilter !== 'all' && item.sourceForm !== sourceFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (q) {
        const hay = [
          item.name,
          item.email,
          item.phone || '',
          item.organization || '',
          item.subject,
          item.referenceId,
          item.sourceForm,
          getCategoryLabel(item.category),
          item.message,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      const ta = a.createdAtIso ? new Date(a.createdAtIso).getTime() : 0;
      const tb = b.createdAtIso ? new Date(b.createdAtIso).getTime() : 0;
      return sortOrder === 'newest' ? tb - ta : ta - tb;
    });
    return list;
  }, [records, searchQuery, typeFilter, categoryFilter, sourceFilter, statusFilter, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, typeFilter, categoryFilter, sourceFilter, statusFilter, sortOrder, pageSize]);

  const paginatedRecords = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredRecords.slice(start, start + pageSize);
  }, [filteredRecords, safePage, pageSize]);

  const rangeStart = filteredRecords.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(filteredRecords.length, safePage * pageSize);

  const handleStatusChange = async (
    record: CentralInboxRecord,
    nextStatus: SubmissionStatus | 'restore'
  ) => {
    if (!user || !record.canUpdateStatus) return;
    setMutatingId(record.uid);
    setError(null);
    setActionNotice(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(
        `/api/admin/submissions/${encodeURIComponent(record.sourceCollection)}/${encodeURIComponent(record.id)}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        status?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || 'Could not update submission status.');
        return;
      }
      setActionNotice(
        `Updated "${record.referenceId}" status to ${(data.status || nextStatus).replace(/_/g, ' ')}.`
      );
      await loadSubmissions();
    } catch {
      setError('Network error while updating submission status.');
    } finally {
      setMutatingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!user || !deleteTarget) return;
    setDeleting(true);
    setError(null);
    setActionNotice(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(
        `/api/admin/submissions/${encodeURIComponent(deleteTarget.sourceCollection)}/${encodeURIComponent(deleteTarget.id)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${idToken}` },
        }
      );
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error || 'Unable to delete this submission.');
        return;
      }
      setActionNotice(`Deleted submission "${deleteTarget.referenceId}".`);
      if (selected?.uid === deleteTarget.uid) setSelected(null);
      setDeleteTarget(null);
      await loadSubmissions();
    } catch {
      setError('Network error while deleting submission.');
    } finally {
      setDeleting(false);
    }
  };

  const copyReference = async (refId: string) => {
    try {
      await navigator.clipboard.writeText(refId);
      setCopiedRef(refId);
      setTimeout(() => setCopiedRef(null), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  const clearFilters = () => {
    setSearchQuery('');
    setTypeFilter('all');
    setCategoryFilter('all');
    setSourceFilter('all');
    setStatusFilter('all');
    setSortOrder('newest');
  };

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    typeFilter !== 'all' ||
    categoryFilter !== 'all' ||
    sourceFilter !== 'all' ||
    statusFilter !== 'all';

  const getLinkedTab = (sourceCollection: CentralInboxRecord['sourceCollection']): LinkedTab | null => {
    if (sourceCollection === 'supportTickets') return 'tickets';
    if (sourceCollection === 'registrations') return 'registrations';
    if (sourceCollection === 'users') return 'users';
    return null;
  };

  const getLinkedTabLabel = (tab: LinkedTab): string => {
    if (tab === 'tickets') return 'Open in Support Tickets';
    if (tab === 'registrations') return 'Open in Registrations';
    return 'Open in Users & Roles';
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-[#111114] border border-white/10 p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-white">Central Submission Inbox</h2>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              All public enquiries and live linked records from Support Tickets, Tournament Registrations{canReadUsers ? ', and User Accounts' : ''}. Email delivery is not required to save or review submissions.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadSubmissions()}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#050505] border border-white/15 hover:border-[#FF1E32] text-xs font-medium text-white cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Inbox</span>
          </button>
        </div>

        {/* Status KPI strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Total', value: counts.total, filter: 'all' as const, accent: 'text-white' },
            { label: 'New', value: counts.new, filter: 'new' as const, accent: 'text-[#FF6B78]' },
            { label: 'Reviewed', value: counts.reviewed, filter: 'reviewed' as const, accent: 'text-sky-300' },
            { label: 'Replied', value: counts.replied, filter: 'replied' as const, accent: 'text-emerald-300' },
            { label: 'Archived', value: counts.archived, filter: 'archived' as const, accent: 'text-[#A1A1AA]' },
          ].map((stat) => {
            const active = statusFilter === stat.filter;
            return (
              <button
                key={stat.label}
                type="button"
                onClick={() => setStatusFilter(stat.filter)}
                className={`text-left p-3.5 border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#FF1E32]/10 border-[#FF1E32]/60'
                    : 'bg-[#050505] border-white/10 hover:border-white/25'
                }`}
              >
                <p className="text-[11px] uppercase tracking-wider text-[#A1A1AA]">{stat.label}</p>
                <p className={`mt-1 text-xl font-bold tabular-nums ${stat.accent}`}>{stat.value}</p>
              </button>
            );
          })}
        </div>

        {/* Source Type Segmented Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-4">
          {[
            { id: 'all' as RecordTypeFilter, label: 'All Records', count: counts.total },
            { id: 'enquiry' as RecordTypeFilter, label: 'Enquiries & Forms', count: counts.enquiries },
            { id: 'support_ticket' as RecordTypeFilter, label: 'Support Tickets', count: counts.supportTickets },
            {
              id: 'tournament_registration' as RecordTypeFilter,
              label: 'Registrations',
              count: counts.tournamentRegistrations,
            },
            ...(canReadUsers
              ? [
                  {
                    id: 'user_registration' as RecordTypeFilter,
                    label: 'User Accounts',
                    count: counts.userRegistrations,
                  },
                ]
              : []),
          ].map((seg) => {
            const active = typeFilter === seg.id;
            return (
              <button
                key={seg.id}
                type="button"
                onClick={() => setTypeFilter(seg.id)}
                className={`px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#FF1E32] text-white border-[#FF1E32]'
                    : 'bg-[#050505] text-[#A1A1AA] border-white/10 hover:text-white'
                }`}
              >
                {seg.label} <span className="tabular-nums opacity-80">({seg.count})</span>
              </button>
            );
          })}
        </div>

        {/* Search & Filters */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4 relative">
            <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, email, subject, or Ref ID..."
              aria-label="Search submissions"
              className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] pl-9 pr-3 py-2 text-xs text-white outline-none"
            />
          </div>
          <div className="md:col-span-3">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
              className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3 py-2 text-xs text-white outline-none"
            >
              <option value="all">All Categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {getCategoryLabel(cat)}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              aria-label="Filter by source form"
              className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3 py-2 text-xs text-white outline-none"
            >
              <option value="all">All Sources</option>
              {sourceForms.map((src) => (
                <option key={src} value={src}>
                  {src}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as SortOrder)}
              aria-label="Sort order"
              className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3 py-2 text-xs text-white outline-none"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
            <span>Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | SubmissionStatus)}
              aria-label="Filter by status"
              className="bg-[#050505] border border-white/15 px-2.5 py-1 text-xs text-white outline-none"
            >
              <option value="all">All Statuses</option>
              {SUBMISSION_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="text-xs text-[#FF1E32] hover:underline cursor-pointer ms-2"
              >
                Clear filters
              </button>
            )}
          </div>
          <p className="text-xs text-[#A1A1AA] tabular-nums">
            Showing {rangeStart}–{rangeEnd} of {filteredRecords.length} record{filteredRecords.length === 1 ? '' : 's'}
          </p>
        </div>

        {error && (
          <div role="alert" className="p-3 bg-[#FF1E32]/10 border border-[#FF1E32]/30 text-xs text-[#FF6B78]">
            {error}
          </div>
        )}
        {actionNotice && (
          <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300">
            {actionNotice}
          </div>
        )}
      </div>

      {/* Submissions List */}
      <div className="bg-[#111114] border border-white/10">
        {loading && records.length === 0 ? (
          <div className="p-12 text-center text-sm text-[#A1A1AA] flex flex-col items-center gap-3">
            <Loader2 className="w-6 h-6 animate-spin text-[#FF1E32]" />
            <span>Loading central submission inbox...</span>
          </div>
        ) : paginatedRecords.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Mail className="w-8 h-8 text-[#A1A1AA]/60 mx-auto" />
            <p className="text-sm font-medium text-white">No submissions match your current view.</p>
            <p className="text-xs text-[#A1A1AA]">
              {hasActiveFilters
                ? 'Try clearing your search or filters to view all saved records.'
                : 'New form submissions from any public page will appear here immediately.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-white/10">
            {paginatedRecords.map((item) => {
              const badge = STATUS_BADGE[item.status] || STATUS_BADGE.new;
              const isBusy = mutatingId === item.uid;
              const linkedTab = getLinkedTab(item.sourceCollection);
              return (
                <div key={item.uid} className="p-5 hover:bg-white/[0.02] transition-colors space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold border uppercase tracking-wide ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        <span className="text-[11px] font-medium px-2 py-0.5 bg-[#050505] border border-white/10 text-[#A1A1AA]">
                          {SOURCE_TYPE_LABEL[item.sourceType]}
                        </span>
                        <span className="font-mono text-[11px] text-[#FF6B78]">{item.referenceId}</span>
                        {item.originalStatus && item.originalStatus !== item.status && (
                          <span className="text-[11px] text-[#A1A1AA] capitalize">
                            ({item.originalStatus.replace(/_/g, ' ')})
                          </span>
                        )}
                      </div>

                      <h3 className="text-sm sm:text-base font-semibold text-white break-words">
                        {item.subject}
                      </h3>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#A1A1AA]">
                        <span className="text-white font-medium">{item.name}</span>
                        {item.email && <span>&lt;{item.email}&gt;</span>}
                        {item.phone && (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="w-3 h-3" />
                            {item.phone}
                          </span>
                        )}
                        {item.organization && (
                          <span className="inline-flex items-center gap-1">
                            <Building2 className="w-3 h-3" />
                            {item.organization}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="text-right text-xs text-[#A1A1AA] shrink-0 space-y-0.5">
                      <p className="tabular-nums text-white/90">
                        {formatSubmissionDateTime(item.createdAtIso)}
                      </p>
                      <p className="text-[11px] text-[#FF1E32] font-medium">
                        {getCategoryLabel(item.category)}
                      </p>
                      <p className="text-[11px]">{item.sourceForm}</p>
                    </div>
                  </div>

                  <p className="text-sm text-[#A1A1AA] line-clamp-2 whitespace-pre-line">
                    {item.message}
                  </p>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setSelected(item)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#050505] border border-white/15 hover:border-[#FF1E32] text-xs text-white cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View Details</span>
                    </button>

                    {item.canUpdateStatus && item.status !== 'reviewed' && item.status !== 'archived' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleStatusChange(item, 'reviewed')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-sky-500/10 border border-sky-500/30 hover:bg-sky-500/20 text-xs text-sky-300 cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Mark Reviewed</span>
                      </button>
                    )}

                    {item.canUpdateStatus && item.status !== 'replied' && item.status !== 'archived' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleStatusChange(item, 'replied')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500/10 border border-emerald-500/30 hover:bg-emerald-500/20 text-xs text-emerald-300 cursor-pointer disabled:opacity-50"
                      >
                        <Reply className="w-3.5 h-3.5" />
                        <span>Mark Replied</span>
                      </button>
                    )}

                    {item.canUpdateStatus && item.status !== 'archived' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleStatusChange(item, 'archived')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white/5 border border-white/15 hover:border-white/30 text-xs text-[#A1A1AA] hover:text-white cursor-pointer disabled:opacity-50"
                      >
                        <Archive className="w-3.5 h-3.5" />
                        <span>Archive</span>
                      </button>
                    )}

                    {item.canUpdateStatus && item.status === 'archived' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleStatusChange(item, 'restore')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white/5 border border-white/20 hover:border-[#FF1E32] text-xs text-white cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Restore</span>
                      </button>
                    )}

                    {linkedTab && onNavigateTab && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab(linkedTab)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{getLinkedTabLabel(linkedTab)}</span>
                      </button>
                    )}

                    {canDeleteRecords && item.canDelete && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setDeleteTarget(item)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-[#FF6B78] hover:text-[#FF1E32] cursor-pointer ms-auto disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        <div className="border-t border-white/10 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-[#0B0B0D]">
          <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
            <span>Rows per page:</span>
            <select
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              aria-label="Rows per page"
              className="bg-[#050505] border border-white/15 px-2 py-1 text-xs text-white outline-none"
            >
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
            </select>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-[#A1A1AA] tabular-nums">
              Page {safePage} of {totalPages}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 border border-white/15 text-white hover:border-[#FF1E32] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="p-1.5 border border-white/15 text-white hover:border-[#FF1E32] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                aria-label="Next page"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Full Submission Details Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="submission-detail-title"
        >
          <div className="w-full max-w-2xl bg-[#111114] border border-white/15 p-6 sm:p-8 chamfer-card my-auto space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold border uppercase tracking-wide ${
                      (STATUS_BADGE[selected.status] || STATUS_BADGE.new).className
                    }`}
                  >
                    {(STATUS_BADGE[selected.status] || STATUS_BADGE.new).label}
                  </span>
                  <span className="text-[11px] px-2 py-0.5 bg-[#050505] border border-white/10 text-[#A1A1AA]">
                    {SOURCE_TYPE_LABEL[selected.sourceType]}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyReference(selected.referenceId)}
                    className="inline-flex items-center gap-1 font-mono text-[11px] text-[#FF6B78] hover:text-white cursor-pointer"
                    title="Copy Reference ID"
                  >
                    <span>{selected.referenceId}</span>
                    {copiedRef === selected.referenceId ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                </div>
                <h3 id="submission-detail-title" className="text-xl font-semibold text-white break-words">
                  {selected.subject}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="text-[#A1A1AA] hover:text-white p-1 cursor-pointer"
                aria-label="Close submission details"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-[#050505] border border-white/10 p-4">
              <div>
                <p className="text-[#A1A1AA]">Submitter Name</p>
                <p className="text-white font-medium mt-0.5 break-words">{selected.name}</p>
              </div>
              <div>
                <p className="text-[#A1A1AA]">Email Address</p>
                <p className="text-white font-medium mt-0.5 break-all">{selected.email || '—'}</p>
              </div>
              <div>
                <p className="text-[#A1A1AA]">Phone Number</p>
                <p className="text-white mt-0.5">{selected.phone || 'Not provided'}</p>
              </div>
              <div>
                <p className="text-[#A1A1AA]">Company / Organization</p>
                <p className="text-white mt-0.5">{selected.organization || 'Not provided'}</p>
              </div>
              <div>
                <p className="text-[#A1A1AA]">Category</p>
                <p className="text-[#FF6B78] font-medium mt-0.5">{getCategoryLabel(selected.category)}</p>
              </div>
              <div>
                <p className="text-[#A1A1AA]">Source Form</p>
                <p className="text-white mt-0.5">
                  {selected.sourceForm}
                  {selected.sourcePath ? (
                    <span className="text-[#A1A1AA] ms-1">({selected.sourcePath})</span>
                  ) : null}
                </p>
              </div>
              <div>
                <p className="text-[#A1A1AA]">Submitted At</p>
                <p className="text-white tabular-nums mt-0.5">
                  {formatSubmissionDateTime(selected.createdAtIso)}
                </p>
              </div>
              <div>
                <p className="text-[#A1A1AA]">Original Status</p>
                <p className="text-white capitalize mt-0.5">
                  {selected.originalStatus.replace(/_/g, ' ')}
                </p>
              </div>
              {selected.reviewedAtIso && (
                <div>
                  <p className="text-[#A1A1AA]">Reviewed At</p>
                  <p className="text-white tabular-nums mt-0.5">
                    {formatSubmissionDateTime(selected.reviewedAtIso)}
                  </p>
                </div>
              )}
              {selected.repliedAtIso && (
                <div>
                  <p className="text-[#A1A1AA]">Replied At</p>
                  <p className="text-white tabular-nums mt-0.5">
                    {formatSubmissionDateTime(selected.repliedAtIso)}
                  </p>
                </div>
              )}
              {selected.archivedAtIso && (
                <div>
                  <p className="text-[#A1A1AA]">Archived At</p>
                  <p className="text-white tabular-nums mt-0.5">
                    {formatSubmissionDateTime(selected.archivedAtIso)}
                  </p>
                </div>
              )}
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA] mb-2">
                Complete Message / Details
              </p>
              <div className="bg-[#050505] border border-white/10 p-4 text-sm text-white/90 leading-relaxed whitespace-pre-line max-h-72 overflow-y-auto break-words">
                {selected.message}
              </div>
            </div>

            {selected.extraDetails && Object.keys(selected.extraDetails).length > 0 && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#A1A1AA] mb-2">
                  Additional Metadata
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-[#050505] border border-white/10 p-3.5">
                  {Object.entries(selected.extraDetails).map(([k, v]) => (
                    <div key={k}>
                      <span className="text-[#A1A1AA]">{k}: </span>
                      <span className="text-white break-words">{String(v)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/10">
              {selected.canUpdateStatus && selected.status !== 'reviewed' && selected.status !== 'archived' && (
                <button
                  type="button"
                  disabled={mutatingId === selected.uid}
                  onClick={() => void handleStatusChange(selected, 'reviewed')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-sky-500/15 border border-sky-500/40 hover:bg-sky-500/25 text-xs font-medium text-sky-200 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Mark as Reviewed</span>
                </button>
              )}
              {selected.canUpdateStatus && selected.status !== 'replied' && selected.status !== 'archived' && (
                <button
                  type="button"
                  disabled={mutatingId === selected.uid}
                  onClick={() => void handleStatusChange(selected, 'replied')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-500/15 border border-emerald-500/40 hover:bg-emerald-500/25 text-xs font-medium text-emerald-200 cursor-pointer disabled:opacity-50"
                >
                  <Reply className="w-3.5 h-3.5" />
                  <span>Mark as Replied</span>
                </button>
              )}
              {selected.canUpdateStatus && selected.status !== 'archived' && (
                <button
                  type="button"
                  disabled={mutatingId === selected.uid}
                  onClick={() => void handleStatusChange(selected, 'archived')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/5 border border-white/20 hover:border-white/40 text-xs font-medium text-white cursor-pointer disabled:opacity-50"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>Archive</span>
                </button>
              )}
              {selected.canUpdateStatus && selected.status === 'archived' && (
                <button
                  type="button"
                  disabled={mutatingId === selected.uid}
                  onClick={() => void handleStatusChange(selected, 'restore')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/5 border border-white/25 hover:border-[#FF1E32] text-xs font-medium text-white cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restore</span>
                </button>
              )}
              {getLinkedTab(selected.sourceCollection) && onNavigateTab && (
                <button
                  type="button"
                  onClick={() => {
                    const targetTab = getLinkedTab(selected.sourceCollection);
                    setSelected(null);
                    if (targetTab) onNavigateTab(targetTab);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#050505] border border-white/20 hover:border-[#FF1E32] text-xs font-medium text-white cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{getLinkedTabLabel(getLinkedTab(selected.sourceCollection)!)}</span>
                </button>
              )}
              {canDeleteRecords && selected.canDelete && (
                <button
                  type="button"
                  onClick={() => setDeleteTarget(selected)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#FF1E32]/15 border border-[#FF1E32]/40 hover:bg-[#FF1E32]/25 text-xs font-medium text-[#FF6B78] cursor-pointer ms-auto"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Submission Permanently?"
        description={
          deleteTarget
            ? `This will permanently remove "${deleteTarget.subject}" (${deleteTarget.referenceId}) from the database. This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete Permanently"
        destructive
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      />
    </div>
  );
}
