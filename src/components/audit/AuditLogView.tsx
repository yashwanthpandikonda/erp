import React, { useState, useMemo } from 'react';
import { ShieldCheck, Search, Filter, ShieldAlert, Eye, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { BRANCHES } from '../../data/branches';
import { AuditLogEntry } from '../../types/audit';

export const AuditLogView: React.FC = () => {
  const { auditLogs } = useApp();
  const { user, isSuperAdmin } = useAuth();

  const [search, setSearch] = useState('');
  const [selectedBranch, setSelectedBranch] = useState<string>(isSuperAdmin ? 'ALL' : user.branchId);
  const [selectedAction, setSelectedAction] = useState<string>('ALL');
  const [selectedEntityType, setSelectedEntityType] = useState<string>('ALL');

  // Modal to inspect full before/after diffs of a log entry
  const [detailEntry, setDetailEntry] = useState<AuditLogEntry | null>(null);

  // Filter logs
  const filteredLogs = useMemo(() => {
    return auditLogs.filter((log) => {
      // Branch filter (if non-super admin, only show branch logs or logs with matching actor)
      if (!isSuperAdmin && log.branchId && log.branchId !== user.branchId) return false;
      if (selectedBranch !== 'ALL' && log.branchId !== selectedBranch) return false;

      // Action filter
      if (selectedAction !== 'ALL' && log.action !== selectedAction) return false;

      // Entity type filter
      if (selectedEntityType !== 'ALL' && log.entityType !== selectedEntityType) return false;

      if (search.trim()) {
        const q = search.toLowerCase().trim();
        return (
          log.id.toLowerCase().includes(q) ||
          log.actorName.toLowerCase().includes(q) ||
          log.entityId.toLowerCase().includes(q) ||
          log.details.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [auditLogs, isSuperAdmin, user.branchId, selectedBranch, selectedAction, selectedEntityType, search]);

  const uniqueActions = useMemo(() => {
    const set = new Set(auditLogs.map((l) => l.action));
    return Array.from(set);
  }, [auditLogs]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-[#E3E5E0] shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase bg-[#EEF0F2] text-[#17202A] flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-[#1F3A56]" />
              Compliance & Security
            </span>
            <span className="text-xs text-[#5C6670]">• Indian Standard Time (IST)</span>
          </div>
          <h1 className="text-xl font-bold text-[#17202A] mt-1">Enterprise Audit Trail</h1>
          <p className="text-xs text-[#5C6670] mt-0.5">
            Immutable log of all user activities, application status transitions, approvals, and employee transfers.
          </p>
        </div>

        <span className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#E5EBF1] text-[#13283A] border border-[#E5EBF1]">
          {filteredLogs.length} Events Recorded
        </span>
      </div>

      {/* Security & Prototype Disclaimer Notice (Rule 19) */}
      <div className="p-4 bg-[#FBF1E1] border border-[#FBF1E1] rounded-xl flex items-start gap-3 text-xs text-[#9A5B00]">
        <ShieldAlert className="w-5 h-5 text-[#9A5B00] shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          <strong>Prototype Architecture Notice:</strong> These audit events are generated in real-time in frontend client state during your prototype interactions. In the production deployment, audit logs will be immutably written by the PostgreSQL/FastAPI backend to prevent client-side alteration or deletion. Ordinary users cannot edit or delete audit records.
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 bg-white p-3.5 rounded-xl border border-[#E3E5E0] text-xs">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-3.5 h-3.5 text-[#5C6670] absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search by actor, ID, details..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 border border-[#E3E5E0] rounded-lg focus:outline-hidden focus:border-[#1F3A56]"
          />
        </div>

        {/* Branch */}
        {isSuperAdmin && (
          <select
            value={selectedBranch}
            onChange={(e) => setSelectedBranch(e.target.value)}
            className="border border-[#E3E5E0] rounded-lg px-2.5 py-1.5 bg-white"
          >
            <option value="ALL">All Branches</option>
            {BRANCHES.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        )}

        {/* Action */}
        <select
          value={selectedAction}
          onChange={(e) => setSelectedAction(e.target.value)}
          className="border border-[#E3E5E0] rounded-lg px-2.5 py-1.5 bg-white"
        >
          <option value="ALL">All Event Actions</option>
          {uniqueActions.map((act) => (
            <option key={act} value={act}>{act.replace(/_/g, ' ')}</option>
          ))}
        </select>

        {/* Entity Type */}
        <select
          value={selectedEntityType}
          onChange={(e) => setSelectedEntityType(e.target.value)}
          className="border border-[#E3E5E0] rounded-lg px-2.5 py-1.5 bg-white"
        >
          <option value="ALL">All Entity Types</option>
          <option value="APPLICATION">Applications</option>
          <option value="CHANGE_REQUEST">Change Requests</option>
          <option value="EMPLOYEE">Employees</option>
          <option value="SYSTEM">System Events</option>
        </select>
      </div>

      {/* Audit Log Table */}
      <div className="bg-white rounded-xl border border-[#E3E5E0] shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-[#F3F4F1] border-b border-[#E3E5E0] text-[#5C6670] font-semibold">
                <th className="py-3 px-4">Timestamp (IST)</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Target Entity</th>
                <th className="py-3 px-4">Branch</th>
                <th className="py-3 px-4">Event Details</th>
                <th className="py-3 px-4 text-right">Diff</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3E5E0]">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[#5C6670]">
                    No audit records match the filter criteria.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#F3F4F1] transition-colors">
                    <td className="py-3 px-4 font-mono text-[#5C6670] text-[11px] whitespace-nowrap">
                      {log.timestamp}
                    </td>

                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#17202A]">{log.actorName}</div>
                      <div className="text-[10px] text-[#5C6670] font-mono">{log.actorRole}</div>
                    </td>

                    <td className="py-3 px-4">
                      <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-[#EEF0F2] text-[#17202A] border border-[#E3E5E0]">
                        {log.action.replace(/_/g, ' ')}
                      </span>
                    </td>

                    <td className="py-3 px-4 font-mono font-semibold text-[#1F3A56]">
                      {log.entityId}
                      <span className="text-[10px] text-[#5C6670] font-normal block">{log.entityType}</span>
                    </td>

                    <td className="py-3 px-4 text-[#5C6670] font-medium">
                      {log.branchId || 'Enterprise'}
                    </td>

                    <td className="py-3 px-4 max-w-xs text-[#5C6670]">
                      <div className="truncate" title={log.details}>{log.details}</div>
                      {log.rejectionReason && (
                        <div className="text-[10px] text-[#A8271F] italic mt-0.5 truncate" title={log.rejectionReason}>
                          Reason: {log.rejectionReason}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-4 text-right">
                      {(log.beforeValues || log.afterValues) ? (
                        <button
                          onClick={() => setDetailEntry(log)}
                          className="p-1 rounded text-[#1F3A56] hover:bg-[#E5EBF1]"
                          title="View Before / After Values"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      ) : (
                        <span className="text-[#5C6670] text-[11px]">–</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Diff Inspector Modal */}
      {detailEntry && (
        <div className="fixed inset-0 z-50 bg-[#13283A]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-[#E3E5E0] space-y-4">
            <div className="flex items-center justify-between border-b border-[#E3E5E0] pb-2">
              <div>
                <h3 className="text-sm font-bold text-[#17202A]">Audit Record Diff: {detailEntry.id}</h3>
                <span className="text-[11px] text-[#5C6670] font-mono">{detailEntry.timestamp}</span>
              </div>
              <button onClick={() => setDetailEntry(null)} className="text-[#5C6670] hover:text-[#5C6670]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="text-xs text-[#5C6670] space-y-1">
              <div><strong>Action:</strong> {detailEntry.action}</div>
              <div><strong>Actor:</strong> {detailEntry.actorName} ({detailEntry.actorRole})</div>
              <div><strong>Target:</strong> {detailEntry.entityType} ({detailEntry.entityId})</div>
              <div><strong>Details:</strong> {detailEntry.details}</div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2">
              {detailEntry.beforeValues && (
                <div className="p-3 bg-[#FBEBEA] border border-[#FBEBEA] rounded-lg">
                  <span className="text-[#A8271F] font-semibold block mb-1 uppercase text-[10px]">
                    Before Values
                  </span>
                  <pre className="text-xs font-mono text-[#5C6670] whitespace-pre-wrap">
                    {JSON.stringify(detailEntry.beforeValues, null, 2)}
                  </pre>
                </div>
              )}

              {detailEntry.afterValues && (
                <div className="p-3 bg-[#E7F3EC] border border-[#E7F3EC] rounded-lg">
                  <span className="text-[#1E7344] font-semibold block mb-1 uppercase text-[10px]">
                    After Values
                  </span>
                  <pre className="text-xs font-mono text-[#5C6670] whitespace-pre-wrap">
                    {JSON.stringify(detailEntry.afterValues, null, 2)}
                  </pre>
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setDetailEntry(null)}
                className="px-4 py-1.5 text-xs font-semibold bg-[#13283A] text-white rounded-lg"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
