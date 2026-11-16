'use client';

import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../services/api';
import { useNotification } from '../../../context/NotificationContext';
import { useAuth } from '../../../context/AuthContext';
import RequirePermission from '../../../components/auth/RequirePermission';
import AttendanceDetailsModal, { PunchDetail } from '../../../components/hr/AttendanceDetailsModal';
import EmployeeSummaryTable, { buildEmployeeSummary } from '../../../components/hr/EmployeeSummaryTable';
import AttendanceCalendar, { monthKey } from '../../../components/hr/AttendanceCalendar';
import HolidayManager, { Holiday } from '../../../components/hr/HolidayManager';
import { CalendarClock, Search, Edit2, Trash2, X, Eye, CalendarDays, List, CalendarRange, PartyPopper, Download, AlertTriangle } from 'lucide-react';

interface Punch extends PunchDetail {}
interface AttendanceRow {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  officeId: string | null;
  officeName: string;
  date: string;
  status: 'PRESENT' | 'LATE' | 'HALF_DAY' | 'ABSENT' | 'LEAVE';
  clockIn: Punch;
  clockOut: Punch;
  totalWorkMinutes: number | null;
  source?: string;
  remark: string;
  /** True when the end-of-day job closed this punch-less day as ABSENT. */
  absent?: boolean;
}

const fmtTime = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—');
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' });
const fmtDur = (mins?: number | null) => (mins == null ? '—' : `${Math.floor(mins / 60)}h ${mins % 60}m`);
const toLocalInput = (iso?: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};

const statusCls: Record<string, string> = {
  PRESENT: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  // Late arrival = still a present day; keep amber as the lateness accent.
  LATE: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  HALF_DAY: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
  ABSENT: 'bg-rose-500/10 text-rose-400 border-rose-500/20',
  LEAVE: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20',
};

function isoDaysAgo(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

/** First day of the current month -> today, as ISO date strings. */
function thisMonthRange() {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  return { from: first.toISOString().slice(0, 10), to: now.toISOString().slice(0, 10) };
}

// A late clock-in is a present day that started late - say so on the chip.
const statusLabel = (s: string) => (s === 'LATE' ? 'PRESENT · LATE' : s);

export default function AttendancePage() {
  return (
    <RequirePermission module="HR_ATTENDANCE" action="READ">
      <AttendanceContent />
    </RequirePermission>
  );
}

function AttendanceContent() {
  const queryClient = useQueryClient();
  const { showToast } = useNotification();
  const { hasPermission } = useAuth();

  const [from, setFrom] = useState(isoDaysAgo(7));
  const [to, setTo] = useState(isoDaysAgo(0));
  const [officeFilter, setOfficeFilter] = useState('');
  const [search, setSearch] = useState('');
  const [edit, setEdit] = useState<AttendanceRow | null>(null);
  const [view, setView] = useState<AttendanceRow | null>(null);
  // 'log' = day-by-day rows, 'summary' = one row per employee, 'calendar' = month grid.
  const [tab, setTab] = useState<'log' | 'summary' | 'calendar'>('log');
  // Set when drilling into an employee from the summary tab.
  const [person, setPerson] = useState('');
  const [calMonth, setCalMonth] = useState(monthKey());
  const [showHolidays, setShowHolidays] = useState(false);
  const [exporting, setExporting] = useState(false);

  // In calendar mode the query range follows the visible month, not the From/To inputs.
  const calRange = useMemo(() => {
    const [yy, mm] = calMonth.split('-').map(Number);
    return {
      from: `${calMonth}-01`,
      to: new Date(Date.UTC(yy, mm - 1, new Date(yy, mm, 0).getDate())).toISOString().slice(0, 10),
    };
  }, [calMonth]);
  const effFrom = tab === 'calendar' ? calRange.from : from;
  const effTo = tab === 'calendar' ? calRange.to : to;

  const { data: rows = [], isLoading } = useQuery<AttendanceRow[]>({
    queryKey: ['attendance-register', effFrom, effTo, officeFilter],
    queryFn: async () =>
      (
        await api.get('/attendance/register', {
          params: { from: effFrom, to: effTo, officeId: officeFilter || undefined },
        })
      ).data.data,
  });

  const { data: offices = [] } = useQuery<{ id: string; name: string }[]>({
    queryKey: ['offices'],
    queryFn: async () => (await api.get('/offices')).data.data,
  });

  // Holidays for the visible range; office-specific ones included when filtering.
  const { data: holidays = [] } = useQuery<Holiday[]>({
    queryKey: ['holidays', effFrom, effTo, officeFilter],
    queryFn: async () =>
      (
        await api.get('/holidays', {
          params: { from: effFrom, to: effTo, officeId: officeFilter || undefined },
        })
      ).data.data,
  });

  const canWrite = hasPermission('HR_ATTENDANCE', 'WRITE');
  const canDelete = hasPermission('HR_ATTENDANCE', 'DELETE');
  const canManageHolidays = hasPermission('HR_HOLIDAYS', 'WRITE');
  const canDeleteHolidays = hasPermission('HR_HOLIDAYS', 'DELETE');

  const updateMutation = useMutation({
    mutationFn: async (payload: any) => (await api.put(`/attendance/${payload.id}`, payload)).data,
    onSuccess: () => {
      showToast('Attendance Updated', 'Record regularized', 'success');
      setEdit(null);
      queryClient.invalidateQueries({ queryKey: ['attendance-register'] });
    },
    onError: (err: any) =>
      showToast('Error', err.response?.data?.message || 'Failed to update', 'error'),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/attendance/${id}`)).data,
    onSuccess: () => {
      showToast('Deleted', 'Attendance record removed', 'success');
      queryClient.invalidateQueries({ queryKey: ['attendance-register'] });
    },
    onError: (err: any) =>
      showToast('Error', err.response?.data?.message || 'Failed to delete', 'error'),
  });

  const filtered = rows.filter(
    (r) =>
      (!person || r.userId === person) &&
      (!search || `${r.userName} ${r.userEmail}`.toLowerCase().includes(search.toLowerCase())),
  );

  const summary = useMemo(() => buildEmployeeSummary(filtered), [filtered]);
  const personName = person ? rows.find((r) => r.userId === person)?.userName || 'Employee' : '';

  // Download the monthly report as .xlsx. Sends the exact filters currently
  // on screen (range, office, drilled-in employee) so file matches the view.
  async function exportReport() {
    setExporting(true);
    try {
      const r = await api.get('/attendance/export', {
        params: { from: effFrom, to: effTo, officeId: officeFilter || undefined, userId: person || undefined },
        responseType: 'blob',
      });
      const blob = new Blob([r.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = window.URL.createObjectURL(blob);
      const cd = String(r.headers?.['content-disposition'] ?? '');
      const fn = cd.match(/filename="?([^"]+)"?/)?.[1] || `encon_attendance_${effFrom}_to_${effTo}.xlsx`;
      const a = document.createElement('a');
      a.href = url;
      a.download = fn;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      showToast('Export Ready', fn, 'success');
    } catch {
      showToast('Error', 'Failed to export report', 'error');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="glass-card p-5 rounded-xl border border-slate-800">
        <h1 className="text-xl font-bold text-white flex items-center gap-2">
          <CalendarClock className="w-5 h-5 text-thermal-400" /> Attendance Register
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          View and regularize employee clock-in / clock-out across branches
        </p>
      </div>

      <div className="glass-card p-4 rounded-xl border border-slate-800 flex flex-col md:flex-row gap-3 items-end justify-between">
        <div className="flex flex-wrap gap-3 items-end">
          <div>
            <label className="block text-[10px] font-semibold text-slate-400 mb-1">From</label>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-slate-400 mb-1">To</label>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-slate-400 mb-1">Office</label>
            <select value={officeFilter} onChange={(e) => setOfficeFilter(e.target.value)} className={inputCls}>
              <option value="">All Offices</option>
              {offices.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>
          <button
            onClick={() => {
              const m = thisMonthRange();
              setFrom(m.from);
              setTo(m.to);
            }}
            className="px-3 py-2 rounded-md text-[11px] font-semibold bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 hover:text-white flex items-center gap-1.5 transition-colors"
            title="Set range to the current month"
          >
            <CalendarDays className="w-3.5 h-3.5" /> This Month
          </button>
        </div>
        <div className="relative w-full md:w-56">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search employee..."
            className="w-full pl-9 pr-4 py-2 bg-slate-900 border border-slate-700 rounded-md text-xs text-white placeholder-slate-500 focus:outline-none focus:border-thermal-500"
          />
        </div>
      </div>

      {/* View tabs */}
      <div className="flex items-center gap-2">
        <button
          onClick={() => setTab('log')}
          className={`px-3 py-1.5 rounded-md text-[11px] font-semibold border flex items-center gap-1.5 transition-colors ${
            tab === 'log'
              ? 'bg-thermal-500/10 text-thermal-400 border-thermal-500/30'
              : 'bg-slate-900/60 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          <List className="w-3.5 h-3.5" /> Daily Log
        </button>
        <button
          onClick={() => {
            setTab('summary');
            setPerson('');
          }}
          className={`px-3 py-1.5 rounded-md text-[11px] font-semibold border flex items-center gap-1.5 transition-colors ${
            tab === 'summary'
              ? 'bg-thermal-500/10 text-thermal-400 border-thermal-500/30'
              : 'bg-slate-900/60 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          <CalendarClock className="w-3.5 h-3.5" /> Monthly Summary by Employee
        </button>
        <button
          onClick={() => setTab('calendar')}
          className={`px-3 py-1.5 rounded-md text-[11px] font-semibold border flex items-center gap-1.5 transition-colors ${
            tab === 'calendar'
              ? 'bg-thermal-500/10 text-thermal-400 border-thermal-500/30'
              : 'bg-slate-900/60 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          <CalendarRange className="w-3.5 h-3.5" /> Calendar
        </button>
        <div className="ml-auto flex items-center gap-2">
        {person && tab !== 'summary' && (
          <button
            onClick={() => setPerson('')}
            className="px-3 py-1.5 rounded-md text-[11px] font-semibold bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 hover:text-white flex items-center gap-1.5 transition-colors"
            title="Show all employees again"
          >
            {personName} <X className="w-3 h-3" />
          </button>
        )}
        <button
          onClick={exportReport}
          disabled={exporting}
          className="px-3 py-1.5 rounded-md text-[11px] font-semibold border flex items-center gap-1.5 bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700 hover:text-white disabled:opacity-50 transition-colors"
          title="Export monthly report (Excel: summary + daily log + holidays)"
        >
          <Download className="w-3.5 h-3.5" /> {exporting ? 'Exporting…' : 'Export Excel'}
        </button>
        <button
          onClick={() => setShowHolidays(true)}
          className="px-3 py-1.5 rounded-md text-[11px] font-semibold border flex items-center gap-1.5 bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700 hover:text-white transition-colors"
          title="Manage the holiday calendar"
        >
          <PartyPopper className="w-3.5 h-3.5" /> Holidays
        </button>
        </div>
      </div>

      <div className="glass-card rounded-xl border border-slate-800 overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-xs text-slate-400">Loading attendance...</div>
        ) : tab === 'calendar' ? (
          <AttendanceCalendar
            month={calMonth}
            onMonthChange={setCalMonth}
            rows={filtered}
            holidays={holidays}
            personMode={!!person}
            onSelectRecord={(r) => setView(r as AttendanceRow)}
          />
        ) : tab === 'summary' ? (
          <EmployeeSummaryTable
            summary={summary}
            onDrill={(id) => {
              setPerson(id);
              setTab('log');
            }}
          />
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-400">No records for this range</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-900/80 border-b border-slate-800 text-[11px] text-slate-400 font-semibold uppercase tracking-wider">
                  <th className="py-3.5 px-4">Employee</th>
                  <th className="py-3.5 px-4">Date</th>
                  <th className="py-3.5 px-4">Office</th>
                  <th className="py-3.5 px-4">In</th>
                  <th className="py-3.5 px-4">Out</th>
                  <th className="py-3.5 px-4">Hours</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-xs">
                {filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="py-3.5 px-4">
                      <p className="font-bold text-white">{r.userName}</p>
                      <p className="text-[10px] text-slate-400">{r.userEmail}</p>
                    </td>
                    <td className="py-3.5 px-4 text-slate-300">{fmtDay(r.date)}</td>
                    <td className="py-3.5 px-4 text-slate-300">{r.officeName || '—'}</td>
                    <td className="py-3.5 px-4">
                      <span className="text-slate-200 tabular-nums">{fmtTime(r.clockIn?.time)}</span>
                      {r.clockIn?.geofenceOk === false && (
                        <AlertTriangle className="inline ml-1 w-3 h-3 text-amber-400" aria-label="Outside geofence" />
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="text-slate-200 tabular-nums">{fmtTime(r.clockOut?.time)}</span>
                      {r.clockOut?.geofenceOk === false && (
                        <AlertTriangle className="inline ml-1 w-3 h-3 text-amber-400" aria-label="Outside geofence" />
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-slate-300 tabular-nums">{fmtDur(r.totalWorkMinutes)}</td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-medium border ${statusCls[r.status] || ''}`}
                        title={r.status === 'LATE' ? 'Present, but clocked in after the late cutoff' : undefined}
                      >
                        {statusLabel(r.status)}
                      </span>
                      {r.status === 'ABSENT' && r.absent && (
                        <p className="text-[9px] text-slate-500 mt-1">auto - no clock-in</p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => setView(r)}
                          className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                          title="Punch details (device, IP, GPS)"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {canWrite && (
                          <button
                            onClick={() => setEdit(r)}
                            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                            title="Regularize"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            onClick={() => {
                              if (window.confirm('Delete this attendance record?')) deleteMutation.mutate(r.id);
                            }}
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {edit && (
        <EditModal
          row={edit}
          offices={offices}
          saving={updateMutation.isPending}
          onClose={() => setEdit(null)}
          onSave={(payload) => updateMutation.mutate(payload)}
        />
      )}

      {view && (
        <AttendanceDetailsModal row={view} offices={offices} onClose={() => setView(null)} />
      )}

      {showHolidays && (
        <HolidayManager
          offices={offices}
          canWrite={canManageHolidays}
          canDelete={canDeleteHolidays}
          onClose={() => setShowHolidays(false)}
        />
      )}
    </div>
  );
}

function EditModal({
  row,
  offices,
  saving,
  onClose,
  onSave,
}: {
  row: AttendanceRow;
  offices: { id: string; name: string }[];
  saving: boolean;
  onClose: () => void;
  onSave: (payload: any) => void;
}) {
  const [form, setForm] = useState({
    id: row.id,
    status: row.status,
    officeId: row.officeId || '',
    clockInTime: toLocalInput(row.clockIn?.time),
    clockOutTime: toLocalInput(row.clockOut?.time),
    remark: row.remark || '',
  });

  function set<K extends keyof typeof form>(k: K, v: (typeof form)[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-start justify-center p-6 overflow-y-auto">
      <div className="w-full max-w-lg rounded-xl border border-slate-700 bg-slate-900 p-6 mb-8 max-h-[calc(100vh-3rem)] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
          <h2 className="text-base font-bold text-white">Regularize Attendance</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-400 mb-4">
          {row.userName} · {fmtDay(row.date)}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Clock In">
            <input
              type="datetime-local"
              value={form.clockInTime}
              onChange={(e) => set('clockInTime', e.target.value)}
              className={inputCls}
            />
          </Field>
          <Field label="Clock Out">
            <input
              type="datetime-local"
              value={form.clockOutTime}
              onChange={(e) => set('clockOutTime', e.target.value)}
              className={inputCls}
            />
          </Field>
          <Field label="Status">
            <select value={form.status} onChange={(e) => set('status', e.target.value as any)} className={inputCls}>
              {['PRESENT', 'LATE', 'HALF_DAY', 'ABSENT', 'LEAVE'].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Office">
            <select value={form.officeId} onChange={(e) => set('officeId', e.target.value)} className={inputCls}>
              <option value="">— None —</option>
              {offices.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="md:col-span-2">
            <Field label="Remark">
              <input value={form.remark} onChange={(e) => set('remark', e.target.value)} className={inputCls} />
            </Field>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800 mt-5">
          <button onClick={onClose} className="px-4 py-2 rounded-md text-xs font-medium text-slate-400 hover:text-white transition-colors">
            Cancel
          </button>
          <button
            onClick={() =>
              onSave({
                ...form,
                clockInTime: form.clockInTime ? new Date(form.clockInTime).toISOString() : null,
                clockOutTime: form.clockOutTime ? new Date(form.clockOutTime).toISOString() : null,
                officeId: form.officeId || null,
              })
            }
            disabled={saving}
            className="px-4 py-2 bg-thermal-600 hover:bg-thermal-500 text-white font-semibold text-xs rounded-md disabled:opacity-60 transition-colors"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
}

const inputCls =
  'w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-md text-xs text-white focus:outline-none focus:border-thermal-500';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-[11px] font-semibold text-slate-400 mb-1">{label}</label>
      {children}
    </div>
  );
}
