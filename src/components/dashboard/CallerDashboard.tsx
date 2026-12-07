import React, { useState, useMemo } from 'react';
import { 
  Plus, Search, AlertTriangle, CheckCircle2, 
  Clock, Phone, ArrowRight, UserCheck, RefreshCw 
} from 'lucide-react';
import { useApp, normalizeCourse } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { ReviewBadge, StatusBadge, StageBadge, FollowUpBadge } from '../common/Badge';

interface CallerDashboardProps {
  onNavigate: (route: string) => void;
  onSelectApplication: (id: string) => void;
  onOpenQuickAdd: () => void;
}

export const CallerDashboard: React.FC<CallerDashboardProps> = ({
  onNavigate,
  onSelectApplication,
  onOpenQuickAdd,
}) => {
  const { applications } = useApp();
  const { user } = useAuth();

  const [search, setSearch] = useState('');
  const [filterStage, setFilterStage] = useState('ALL');

  // Caller applications (Rule 11: My Applications)
  const myApps = useMemo(() => {
    return applications.filter(
      (a) => a.assignedCallerId === user.id || a.createdById === user.id
    );
  }, [applications, user.id]);

  const awaitingReview = myApps.filter((a) => a.reviewStatus === 'PENDING_REVIEW');
  const approvedApps = myApps.filter((a) => a.reviewStatus === 'APPROVED');
  const rejectedApps = myApps.filter((a) => a.reviewStatus === 'REJECTED');
  const followUpRequired = myApps.filter(
    (a) => a.followUpStatus === 'FOLLOW_UP_REQUIRED' || a.followUpStatus === 'OVERDUE'
  );

  const filteredMyApps = useMemo(() => {
    return myApps.filter((a) => {
      if (filterStage !== 'ALL' && a.currentStage !== filterStage) return false;
      if (search.trim()) {
        const q = search.toLowerCase().trim();
        return (
          a.id.toLowerCase().includes(q) ||
          a.studentName.toLowerCase().includes(q) ||
          a.studentPhone.includes(q) ||
          a.collegeName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [myApps, search, filterStage]);

  return (
    <div className="space-y-6">
      {/* Caller Header Card */}
      <div className="bg-gradient-to-r from-[#13283A] to-[#13283A] text-white p-6 rounded-2xl shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-[#1F3A56]/20 text-[#1F3A56] border border-[#1F3A56]/30">
              Telecaller Portal
            </span>
            <span className="text-xs text-[#1F3A56]">• {user.branchName}</span>
          </div>
          <h1 className="text-2xl font-bold mt-1 text-white">Welcome, {user.name}</h1>
          <p className="text-xs text-[#1F3A56] mt-0.5">
            Team: {user.teamName || 'Admissions Calling Desk'} • Target: Focus on student conversion & timely callbacks
          </p>
        </div>

        <button
          onClick={onOpenQuickAdd}
          className="inline-flex items-center px-4 py-2.5 bg-[#1E7344] hover:bg-[#1E7344] text-white text-xs font-bold rounded-xl shadow-md hover:shadow-lg transition-all transform active:scale-95 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4 mr-1.5" />
          <span>Quick Add Application</span>
        </button>
      </div>

      {/* KPI Stats Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-xl border border-[#E3E5E0] shadow-xs">
          <span className="text-[11px] font-semibold text-[#5C6670] uppercase block mb-1">My Total Leads</span>
          <div className="text-2xl font-black text-[#17202A]">{myApps.length}</div>
          <div className="text-[10px] text-[#5C6670] mt-1">Applications registered</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-[#E3E5E0] shadow-xs">
          <span className="text-[11px] font-semibold text-[#5C6670] uppercase block mb-1">Awaiting Review</span>
          <div className="text-2xl font-black text-[#9A5B00]">{awaitingReview.length}</div>
          <div className="text-[10px] text-[#5C6670] mt-1">Pending manager sign-off</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-[#E3E5E0] shadow-xs">
          <span className="text-[11px] font-semibold text-[#5C6670] uppercase block mb-1">Official Approved</span>
          <div className="text-2xl font-black text-[#1E7344]">{approvedApps.length}</div>
          <div className="text-[10px] text-[#5C6670] mt-1">Counted in official stats</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-[#E3E5E0] shadow-xs">
          <span className="text-[11px] font-semibold text-[#5C6670] uppercase block mb-1">Follow-up Due</span>
          <div className="text-2xl font-black text-[#1F3A56]">{followUpRequired.length}</div>
          <div className="text-[10px] text-[#5C6670] mt-1">Scheduled callbacks</div>
        </div>
      </div>

      {/* Prominent Rejected Submissions Alert (Journey D Test) */}
      {rejectedApps.length > 0 && (
        <div className="p-4 bg-[#FBEBEA] border border-[#A8271F] rounded-xl space-y-3 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-[#A8271F] font-bold text-xs">
              <AlertTriangle className="w-4 h-4 text-[#A8271F] shrink-0" />
              <span>Action Required: {rejectedApps.length} submission(s) rejected by Manager</span>
            </div>
            <span className="text-[11px] text-[#A8271F]">Review rejection feedback below</span>
          </div>

          <div className="space-y-2">
            {rejectedApps.map((app) => (
              <div
                key={app.id}
                onClick={() => onSelectApplication(app.id)}
                className="bg-white p-3.5 rounded-lg border border-[#FBEBEA] hover:border-[#A8271F] transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-bold text-[#17202A]">{app.studentName}</span>
                    <span className="font-mono text-[#5C6670]">({app.id})</span>
                    <span className="text-[#5C6670]">• {app.collegeName}</span>
                  </div>
                  <div className="text-xs text-[#A8271F] font-medium mt-1">
                    Manager Note: "{app.rejectionReason}"
                  </div>
                </div>

                <button className="inline-flex items-center text-xs font-bold text-[#A8271F] hover:text-[#A8271F] bg-[#FBEBEA] px-3 py-1.5 rounded-lg border border-[#FBEBEA] shrink-0">
                  <RefreshCw className="w-3.5 h-3.5 mr-1" />
                  Correct & Resubmit
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Calling Worklist Table */}
      <div className="bg-white rounded-xl border border-[#E3E5E0] shadow-xs overflow-hidden">
        {/* Table Controls */}
        <div className="p-4 border-b border-[#E3E5E0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-[#17202A]">My Applications Worklist</h3>
            <span className="px-2 py-0.5 rounded text-xs font-semibold bg-[#EEF0F2] text-[#5C6670]">
              {filteredMyApps.length} records
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#5C6670] absolute left-2.5 top-2.5" />
              <input
                type="text"
                placeholder="Search student or phone..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs border border-[#E3E5E0] rounded-lg focus:outline-hidden focus:border-[#1F3A56] w-48"
              />
            </div>

            <select
              value={filterStage}
              onChange={(e) => setFilterStage(e.target.value)}
              className="text-xs border border-[#E3E5E0] rounded-lg px-2.5 py-1.5 bg-white focus:outline-hidden"
            >
              <option value="ALL">All Stages</option>
              <option value="APPLICATION_STARTED">1. Application Started</option>
              <option value="APPLICATION_FEE_PAID">2. Fee Paid</option>
              <option value="EXAM_SCHEDULED">3. Exam Stage</option>
              <option value="CAMPUS_VISIT">4. Campus Visit</option>
              <option value="INITIAL_ADMISSION">5. Initial Admission</option>
              <option value="FINAL_ENROLLMENT">6. Final Enrollment</option>
            </select>
          </div>
        </div>

        {/* Dense Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-[#F3F4F1] border-b border-[#E3E5E0] text-[#5C6670] font-semibold">
                <th className="py-2.5 px-3.5">App ID</th>
                <th className="py-2.5 px-3.5">Student</th>
                <th className="py-2.5 px-3.5">Phone Number</th>
                <th className="py-2.5 px-3.5">College of Interest</th>
                <th className="py-2.5 px-3.5">Stage</th>
                <th className="py-2.5 px-3.5">Review Status</th>
                <th className="py-2.5 px-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3E5E0]">
              {filteredMyApps.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#5C6670]">
                    No applications found matching your criteria.
                  </td>
                </tr>
              ) : (
                filteredMyApps.map((app) => (
                  <tr
                    key={app.id}
                    onClick={() => onSelectApplication(app.id)}
                    className="hover:bg-[#F3F4F1] transition-colors cursor-pointer group"
                  >
                    <td className="py-2.5 px-3.5 font-mono font-bold text-[#1F3A56]">{app.id}</td>
                    <td className="py-2.5 px-3.5 font-semibold text-[#17202A] group-hover:text-[#1F3A56]">
                      {app.studentName}
                    </td>
                    <td className="py-2.5 px-3.5 font-mono text-[#5C6670]">
                      <div className="flex items-center gap-1.5">
                        <Phone className="w-3 h-3 text-[#5C6670]" />
                        <span>+91 {app.studentPhone}</span>
                        <FollowUpBadge status={app.followUpStatus} />
                      </div>
                    </td>
                    <td className="py-2.5 px-3.5">
                      <div className="text-[#17202A] font-medium">{app.collegeName}</div>
                      <div className="text-[10px] text-[#5C6670]">{normalizeCourse(app.courseOfInterest)}</div>
                    </td>
                    <td className="py-2.5 px-3.5">
                      <StageBadge stage={app.currentStage} />
                    </td>
                    <td className="py-2.5 px-3.5">
                      <ReviewBadge status={app.reviewStatus} />
                    </td>
                    <td className="py-2.5 px-3.5 text-right">
                      <button className="text-xs font-semibold text-[#1F3A56] hover:text-[#13283A]">
                        Open File →
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
