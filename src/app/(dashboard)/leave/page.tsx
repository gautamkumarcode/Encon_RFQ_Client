'use client';

import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../services/api';
import { useNotification } from '../../../context/NotificationContext';
import { useAuth } from '../../../context/AuthContext';
import RequirePermission from '../../../components/auth/RequirePermission';
import {
  CalendarCheck,
  Plus,
  X,
  Check,
  Ban,
  Clock,
  Search,
  ListChecks,
  Inbox,
} from 'lucide-react';

type LeaveStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

interface LeaveRow {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  officeId: string | null;
  officeName: string;
  leaveType: string;
  fromDate: string;
  toDate: string;
  partialDates: string[];
  days: number;
  reason: string;
  status: LeaveStatus;
  decidedByName: string;
  decidedAt: string | null;
  decisionRemark: string;
  createdAt: string;
}

interface Balances {
  year: number;
  quota: number;
  used: number;
  pending: number;
  remaining: number;
}

const inputCls =
  'w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-md text-xs text-white placeholder-slate-500 focus:outline-none focus:border-thermal-500';

const fmtDay = (iso: string) =>
  new Date(iso).toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' });

// Store keys are UTC-midnight; render/edit them as plain YYYY-MM-DD dates.
const todayKey = () => new Date().toISOString().slice(0, 10);

const statusCls: Record<LeaveStatus, string> = {
  PENDING: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  APPROVED: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  REJECTED: 'bg-rose-500/10 text-rose-400 border-rose-500/20',
  CANCELLED: 'bg-slate-500/10 text-slate-400 border-slate-500/20',
};

/** Enumerate Mon-Sat dates between two YYYY-MM-DD keys (Sundays are the weekly off). */
function workingDayKeys(fromKey: string, toKey: string): string[] {
  const out: string[] = [];
  const cur = new Date(fromKey + 'T00:00:00Z');
  const end = new Date(toKey + 'T00:00:00Z');
  while (cur <= end) {
    const dow = cur.getUTCDay();
    if (dow >= 1 && dow <= 6) out.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

export default function LeavePage() {
  return (
    <RequirePermission module="LEAVE_REQUEST" action="READ">
      <LeaveContent />
    </RequirePermission>
  );
}

function LeaveContent() {
  const queryClient = useQueryClient();
  const { showToast } = useNotification();
  const { hasPermission } = useAuth();

  const canApprove = hasPermission('HR_LEAVE', 'READ');
  const [tab, setTab] = useState<'my' | 'approvals'>('my');

  return (
    <div className="space-y-6">
      <div className="glass-card p-5 rounded-xl border border-slate-800">
        <h1 className="text-xl font-bold text-white flex items-center gap-2">
          <CalendarCheck className="w-5 h-5 text-thermal-400" /> Leave
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Apply for casual leave, track your balance and approvals
          {canApprove ? ', and decide your team’s requests' : ''}
        </p>
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={() => setTab('my')}
          className={`px-3 py-1.5 rounded-md text-[11px] font-semibold border flex items-center gap-1.5 transition-colors ${
            tab === 'my'
              ? 'bg-thermal-500/10 text-thermal-400 border-thermal-500/30'
              : 'bg-slate-900/60 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          <ListChecks className="w-3.5 h-3.5" /> My Leave
        </button>
        {canApprove && (
          <button
            onClick={() => setTab('approvals')}
            className={`px-3 py-1.5 rounded-md text-[11px] font-semibold border flex items-center gap-1.5 transition-colors ${
              tab === 'approvals'
                ? 'bg-thermal-500/10 text-thermal-400 border-thermal-500/30'
                : 'bg-slate-900/60 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700'
            }`}
          >
            <Inbox className="w-3.5 h-3.5" /> Approvals
          </button>
        )}
      </div>

      {tab === 'my' ? <MyLeavePanel queryClient={queryClient} showToast={showToast} /> : (
        <ApprovalsPanel queryClient={queryClient} showToast={showToast} />
      )}
    </div>
  );
}

// ---------------- My Leave (self-service) ----------------

function MyLeavePanel({
  queryClient,
  showToast,
}: {
  queryClient: ReturnType<typeof useQueryClient>;
  showToast: ReturnType<typeof useNotification>['showToast'];
}) {
  const [openForm, setOpenForm] = useState(false);

  const { data: balances } = useQuery<Balances>({
    queryKey: ['leave-balances'],
    queryFn: async () => (await api.get('/leaves/balances')).data.data,
  });

  const { data: rows = [], isLoading } = useQuery<LeaveRow[]>({
    queryKey: ['my-leaves'],
    queryFn: async () => (await api.get('/leaves/my')).data.data,
  });

  const cancelMutation = useMutation({
    mutationFn: async (id: string) => (await api.patch(`/leaves/${id}/cancel`)).data,
    onSuccess: () => {
      showToast('Cancelled', 'Leave request withdrawn', 'success');
      queryClient.invalidateQueries({ queryKey: ['my-leaves'] });
      queryClient.invalidateQueries({ queryKey: ['leave-balances'] });
    },
    onError: (err: any) =>
      showToast('Error', err.response?.data?.message || 'Failed to cancel', 'error'),
  });

  return (
    <div className="space-y-5">
      {balances && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <BalanceCard label="Annual Quota" value={balances.quota} tone="text-slate-200" />
          <BalanceCard label="Used" value={balances.used} tone="text-thermal-400" />
          <BalanceCard label="Pending" value={balances.pending} tone="text-amber-400" />
          <BalanceCard label="Remaining" value={balances.remaining} tone="text-emerald-400" />
        </div>
      )}

      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-white">My Requests</h2>
        <button
          onClick={() => setOpenForm(true)}
          className="px-3 py-2 rounded-md text-[11px] font-semibold bg-thermal-500/10 text-thermal-400 border border-thermal-500/30 hover:bg-thermal-500/20 flex items-center gap-1.5 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" /> Apply for Leave
        </button>
      </div>

      <div className="glass-card rounded-xl border border-slate-800 overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-xs text-slate-400">Loading your leave…</div>
        ) : rows.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-400">No leave requests yet</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-900/80 border-b border-slate-800 text-[11px] text-slate-400 font-semibold uppercase tracking-wider">
                  <th className="py-3 px-4">Dates</th>
                  <th className="py-3 px-4">Days</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Decision</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs">
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="py-3 px-4 text-slate-200">
                      {fmtDay(r.fromDate)} – {fmtDay(r.toDate)}
                      {r.partialDates.length > 0 && (
                        <p className="text-[10px] text-slate-500">{r.partialDates.length} half day(s)</p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-200 tabular-nums">{r.days}</td>
                    <td className="py-3 px-4 text-slate-300 max-w-[240px]">{r.reason || '—'}</td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-medium border ${statusCls[r.status]}`}>
                        {r.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-400">
                      {r.decidedByName ? `${r.decidedByName}${r.decisionRemark ? ` · ${r.decisionRemark}` : ''}` : '—'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {r.status === 'PENDING' && (
                        <button
                          onClick={() => {
                            if (window.confirm('Cancel this leave request?')) cancelMutation.mutate(r.id);
                          }}
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors"
                          title="Cancel"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {openForm && (
        <ApplyModal
          onClose={() => setOpenForm(false)}
          onDone={() => {
            setOpenForm(false);
            queryClient.invalidateQueries({ queryKey: ['my-leaves'] });
            queryClient.invalidateQueries({ queryKey: ['leave-balances'] });
          }}
          showToast={showToast}
        />
      )}
    </div>
  );
}

function BalanceCard({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="glass-card rounded-xl border border-slate-800 p-4">
      <p className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${tone}`}>{value}</p>
    </div>
  );
}

function ApplyModal({
  onClose,
  onDone,
  showToast,
}: {
  onClose: () => void;
  onDone: () => void;
  showToast: ReturnType<typeof useNotification>['showToast'];
}) {
  const [from, setFrom] = useState(todayKey());
  const [to, setTo] = useState(todayKey());
  const [reason, setReason] = useState('');
  const [halfDays, setHalfDays] = useState<Set<string>>(new Set());

  const rangeValid = from <= to;
  const workKeys = useMemo(() => (rangeValid ? workingDayKeys(from, to) : []), [from, to, rangeValid]);
  const estimatedDays = useMemo(
    () => workKeys.reduce((s, k) => s + (halfDays.has(k) ? 0.5 : 1), 0),
    [workKeys, halfDays],
  );

  const applyMutation = useMutation({
    mutationFn: async () =>
      (
        await api.post('/leaves/apply', {
          from,
          to,
          partialDates: [...halfDays],
          reason,
        })
      ).data,
    onSuccess: () => {
      showToast('Leave Applied 📝', 'Your request was sent for approval.', 'success');
      onDone();
    },
    onError: (err: any) =>
      showToast('Error', err.response?.data?.message || 'Failed to apply', 'error'),
  });

  function toggleHalf(key: string) {
    setHalfDays((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-start justify-center p-6 overflow-y-auto">
      <div className="w-full max-w-lg rounded-xl border border-slate-700 bg-slate-900 p-6 mb-8 max-h-[calc(100vh-3rem)] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
          <h2 className="text-base font-bold text-white">Apply for Casual Leave</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <label className="block">
            <span className="text-[11px] font-semibold text-slate-400">From</span>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
          </label>
          <label className="block">
            <span className="text-[11px] font-semibold text-slate-400">To</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} />
          </label>
        </div>

        {!rangeValid && (
          <p className="mt-2 text-[11px] text-rose-400">“From” must be on or before “To”.</p>
        )}

        {rangeValid && workKeys.length > 0 && (
          <div className="mt-4">
            <p className="text-[11px] font-semibold text-slate-400 mb-1.5">
              Working days in range — tap a day to mark it a half day
            </p>
            <div className="flex flex-wrap gap-1.5">
              {workKeys.map((k) => (
                <button
                  key={k}
                  onClick={() => toggleHalf(k)}
                  className={`px-2 py-1 rounded-md text-[10px] font-medium border transition-colors ${
                    halfDays.has(k)
                      ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
                      : 'bg-slate-800/60 text-slate-300 border-slate-700 hover:border-slate-600'
                  }`}
                >
                  {new Date(k + 'T00:00:00Z').toLocaleDateString([], { day: '2-digit', month: 'short' })}
                  {halfDays.has(k) ? ' · ½' : ''}
                </button>
              ))}
            </div>
          </div>
        )}

        <label className="block mt-4">
          <span className="text-[11px] font-semibold text-slate-400">Reason</span>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            placeholder="Optional note for your approver"
            className={inputCls}
          />
        </label>

        <div className="mt-4 flex items-center justify-between rounded-md bg-slate-800/40 border border-slate-800 px-3 py-2">
          <span className="text-[11px] text-slate-400">Estimated leave</span>
          <span className="text-sm font-bold text-white tabular-nums">{estimatedDays} day(s)</span>
        </div>
        <p className="mt-1 text-[10px] text-slate-500">
          Weekends and holidays are excluded automatically. The final count is confirmed on approval.
        </p>

        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-md text-xs font-semibold bg-slate-800 text-slate-200 hover:bg-slate-700 transition-colors"
          >
            Cancel
          </button>
          <button
            disabled={applyMutation.isPending || !rangeValid || estimatedDays <= 0}
            onClick={() => applyMutation.mutate()}
            className="px-4 py-2 rounded-md text-xs font-bold bg-thermal-500 text-white hover:bg-thermal-400 disabled:opacity-50 transition-colors"
          >
            {applyMutation.isPending ? 'Submitting…' : 'Submit Request'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------- Approvals (manager / HR) ----------------

function ApprovalsPanel({
  queryClient,
  showToast,
}: {
  queryClient: ReturnType<typeof useQueryClient>;
  showToast: ReturnType<typeof useNotification>['showToast'];
}) {
  const [statusFilter, setStatusFilter] = useState<'PENDING' | 'ALL' | LeaveStatus>('PENDING');
  const [search, setSearch] = useState('');
  const [deciding, setDeciding] = useState<LeaveRow | null>(null);

  const { data: rows = [], isLoading } = useQuery<LeaveRow[]>({
    queryKey: ['leave-register', statusFilter],
    queryFn: async () =>
      (
        await api.get('/leaves', {
          params: { status: statusFilter === 'ALL' ? undefined : statusFilter },
        })
      ).data.data,
  });

  const filtered = rows.filter(
    (r) => !search || `${r.userName} ${r.userEmail}`.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="space-y-4">
      <div className="glass-card p-4 rounded-xl border border-slate-800 flex flex-wrap gap-3 items-end justify-between">
        <div className="flex flex-wrap gap-3 items-end">
          <label className="block">
            <span className="block text-[10px] font-semibold text-slate-400 mb-1">Status</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className={inputCls}
            >
              <option value="PENDING">Pending</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
              <option value="CANCELLED">Cancelled</option>
              <option value="ALL">All</option>
            </select>
          </label>
        </div>
        <div className="relative w-full md:w-56">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search employee…"
            className="w-full pl-9 pr-4 py-2 bg-slate-900 border border-slate-700 rounded-md text-xs text-white placeholder-slate-500 focus:outline-none focus:border-thermal-500"
          />
        </div>
      </div>

      <div className="glass-card rounded-xl border border-slate-800 overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-xs text-slate-400">Loading requests…</div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-400">No leave requests for this filter</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-900/80 border-b border-slate-800 text-[11px] text-slate-400 font-semibold uppercase tracking-wider">
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Dates</th>
                  <th className="py-3 px-4">Days</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs">
                {filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="py-3 px-4">
                      <p className="font-bold text-white">{r.userName}</p>
                      <p className="text-[10px] text-slate-400">{r.officeName || r.userEmail}</p>
                    </td>
                    <td className="py-3 px-4 text-slate-200">
                      {fmtDay(r.fromDate)} – {fmtDay(r.toDate)}
                    </td>
                    <td className="py-3 px-4 text-slate-200 tabular-nums">{r.days}</td>
                    <td className="py-3 px-4 text-slate-300 max-w-[240px]">{r.reason || '—'}</td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-medium border ${statusCls[r.status]}`}>
                        {r.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {r.status === 'PENDING' ? (
                        <button
                          onClick={() => setDeciding(r)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-semibold bg-thermal-500/10 text-thermal-400 border border-thermal-500/30 hover:bg-thermal-500/20 transition-colors"
                        >
                          <Clock className="w-3 h-3" /> Decide
                        </button>
                      ) : (
                        <span className="text-[10px] text-slate-500">
                          {r.decidedByName ? `by ${r.decidedByName}` : '—'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {deciding && (
        <DecideModal
          row={deciding}
          onClose={() => setDeciding(null)}
          onDone={() => {
            setDeciding(null);
            queryClient.invalidateQueries({ queryKey: ['leave-register'] });
            queryClient.invalidateQueries({ queryKey: ['my-leaves'] });
            queryClient.invalidateQueries({ queryKey: ['leave-balances'] });
          }}
          showToast={showToast}
        />
      )}
    </div>
  );
}

function DecideModal({
  row,
  onClose,
  onDone,
  showToast,
}: {
  row: LeaveRow;
  onClose: () => void;
  onDone: () => void;
  showToast: ReturnType<typeof useNotification>['showToast'];
}) {
  const [remark, setRemark] = useState('');

  const decideMutation = useMutation({
    mutationFn: async (decision: 'APPROVE' | 'REJECT') =>
      (await api.patch(`/leaves/${row.id}/decide`, { decision, remark })).data,
    onSuccess: (_d, decision) => {
      showToast(
        decision === 'APPROVE' ? 'Leave Approved ✅' : 'Leave Rejected',
        `${row.userName}'s ${row.days}-day request was ${decision === 'APPROVE' ? 'approved' : 'rejected'}.`,
        decision === 'APPROVE' ? 'success' : 'info',
      );
      onDone();
    },
    onError: (err: any) =>
      showToast('Error', err.response?.data?.message || 'Failed to record decision', 'error'),
  });

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-start justify-center p-6 overflow-y-auto">
      <div className="w-full max-w-lg rounded-xl border border-slate-700 bg-slate-900 p-6 mb-8">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
          <h2 className="text-base font-bold text-white">Decide Leave Request</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-1.5 text-xs text-slate-300 mb-4">
          <p>
            <span className="text-slate-500">Employee:</span> {row.userName} ({row.userEmail})
          </p>
          <p>
            <span className="text-slate-500">Dates:</span> {fmtDay(row.fromDate)} – {fmtDay(row.toDate)} ({row.days} day(s))
          </p>
          {row.partialDates.length > 0 && (
            <p>
              <span className="text-slate-500">Half days:</span> {row.partialDates.join(', ')}
            </p>
          )}
          <p>
            <span className="text-slate-500">Reason:</span> {row.reason || '—'}
          </p>
        </div>

        <label className="block">
          <span className="text-[11px] font-semibold text-slate-400">Remark (optional)</span>
          <textarea
            value={remark}
            onChange={(e) => setRemark(e.target.value)}
            rows={2}
            placeholder="Add a note for the employee"
            className={inputCls}
          />
        </label>

        <p className="mt-3 text-[10px] text-slate-500">
          Approving writes LEAVE into the attendance register for the covered working days.
        </p>

        <div className="mt-5 flex justify-end gap-2">
          <button
            disabled={decideMutation.isPending}
            onClick={() => decideMutation.mutate('REJECT')}
            className="px-4 py-2 rounded-md text-xs font-bold bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-50 flex items-center gap-1.5 transition-colors"
          >
            <Ban className="w-3.5 h-3.5" /> Reject
          </button>
          <button
            disabled={decideMutation.isPending}
            onClick={() => decideMutation.mutate('APPROVE')}
            className="px-4 py-2 rounded-md text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-50 flex items-center gap-1.5 transition-colors"
          >
            <Check className="w-3.5 h-3.5" /> Approve
          </button>
        </div>
      </div>
    </div>
  );
}
