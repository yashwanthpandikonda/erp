import React, { useState, useMemo } from 'react';
import { 
  Search, Download, Eye, ChevronDown, ChevronUp, ChevronLeft, 
  ChevronRight, SlidersHorizontal, Plus
} from 'lucide-react';
import { Application, ApplicationStage, LifecycleStatus, ReviewStatus } from '../../types/application';
import { useApp, normalizeCourse } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { StatusBadge, ReviewBadge, StageBadge, FollowUpBadge } from '../common/Badge';
import { BRANCHES } from '../../data/branches';
import { COLLEGES } from '../../data/colleges';
import { BranchId } from '../../types/auth';

interface ApplicationTableProps {
  onSelectApplication: (id: string) => void;
  onOpenQuickAdd: () => void;
  forcedBranchFilter?: BranchId;
  defaultReviewFilter?: ReviewStatus;
}

export const ApplicationTable: React.FC<ApplicationTableProps> = ({
  onSelectApplication,
  onOpenQuickAdd,
  forcedBranchFilter,
  defaultReviewFilter,
}) => {
  const { applications, exportCSV, branches } = useApp();
  const { user, isSuperAdmin, activeBranchFilter } = useAuth();

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBranch, setSelectedBranch] = useState<string>(forcedBranchFilter || activeBranchFilter || 'ALL');
  const [selectedCollege, setSelectedCollege] = useState<string>('ALL');
  const [selectedStage, setSelectedStage] = useState<string>('ALL');
  const [selectedReviewStatus, setSelectedReviewStatus] = useState<string>(defaultReviewFilter || 'ALL');
  const [selectedLifecycle, setSelectedLifecycle] = useState<string>('ALL');

  // Sorting
  const [sortField, setSortField] = useState<keyof Application>('createdAt');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Column visibility
  const [showColumnMenu, setShowColumnMenu] = useState(false);
  const [visibleColumns, setVisibleColumns] = useState({
    id: true,
    student: true,
    branch: true,
    college: true,
    stage: true,
    lifecycle: true,
    review: true,
    caller: true,
    manager: true,
    dates: true,
    actions: true,
  });

  // Export feedback
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  // Sync forced branch filter if changed
  React.useEffect(() => {
    if (forcedBranchFilter) {
      setSelectedBranch(forcedBranchFilter);
    } else if (activeBranchFilter) {
      setSelectedBranch(activeBranchFilter);
    }
  }, [forcedBranchFilter, activeBranchFilter]);

  // Branch isolation enforcement:
  // Non-Super Admins CANNOT view cross-branch applications in their table
  const branchIsolatedApplications = useMemo(() => {
    if (isSuperAdmin) {
      return applications;
    }
    const ubStr = String(user.branchId);
  const userBranchCode = ubStr === '1' ? 'HYD' : ubStr === '2' ? 'BZA' : ubStr === '3' ? 'KKD' : ubStr === '4' ? 'TPT' : user.branchId;
    return applications.filter((app) => app.branchId === user.branchId || app.branchId === userBranchCode || (Boolean(app.branchName) && app.branchName === user.branchName));
  }, [applications, isSuperAdmin, user.branchId, user.branchName]);

  // Filtered dataset
  const filteredData = useMemo(() => {
    return branchIsolatedApplications.filter((app) => {
      // Branch filter
      if (selectedBranch !== 'ALL' && app.branchId !== selectedBranch) return false;

      // College filter
      if (selectedCollege !== 'ALL' && app.collegeId !== selectedCollege) return false;

      // Stage filter
      if (selectedStage !== 'ALL' && app.currentStage !== selectedStage) return false;

      // Review status filter
      if (selectedReviewStatus !== 'ALL' && app.reviewStatus !== selectedReviewStatus) return false;

      // Lifecycle filter
      if (selectedLifecycle !== 'ALL' && app.lifecycleStatus !== selectedLifecycle) return false;

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matches =
          app.id.toLowerCase().includes(q) ||
          app.studentName.toLowerCase().includes(q) ||
          app.studentPhone.includes(q) ||
          app.collegeName.toLowerCase().includes(q) ||
          app.courseOfInterest.toLowerCase().includes(q) ||
          app.assignedCallerName.toLowerCase().includes(q);
        if (!matches) return false;
      }

      return true;
    });
  }, [
    branchIsolatedApplications,
    selectedBranch,
    selectedCollege,
    selectedStage,
    selectedReviewStatus,
    selectedLifecycle,
    searchQuery,
  ]);

  // Sorted dataset
  const sortedData = useMemo(() => {
    return [...filteredData].sort((a, b) => {
      let valA = a[sortField];
      let valB = b[sortField];

      if (typeof valA === 'string') valA = (valA as string).toLowerCase();
      if (typeof valB === 'string') valB = (valB as string).toLowerCase();

      if (valA! < valB!) return sortDirection === 'asc' ? -1 : 1;
      if (valA! > valB!) return sortDirection === 'asc' ? 1 : -1;
      return 0;
    });
  }, [filteredData, sortField, sortDirection]);

  // Paginated dataset
  const totalPages = Math.ceil(sortedData.length / itemsPerPage) || 1;
  const paginatedData = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return sortedData.slice(start, start + itemsPerPage);
  }, [sortedData, currentPage]);

  const handleSort = (field: keyof Application) => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const handleExport = () => {
    if (!isSuperAdmin) {
      setExportNotice('Security Policy: Excel/CSV export is strictly permitted for Super Admin only.');
      setTimeout(() => setExportNotice(null), 4000);
      return;
    }
    const res = exportCSV(filteredData, user);
    if (res.success) {
      setExportNotice(`Successfully exported ${filteredData.length} records to CSV!`);
      setTimeout(() => setExportNotice(null), 4000);
    } else {
      setExportNotice(res.error || 'Failed to export');
      setTimeout(() => setExportNotice(null), 4000);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-[#E3E5E0] shadow-xs">
        {/* Left: Search input */}
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#5C6670] absolute left-3 top-3" />
          <input
            type="text"
            placeholder="Search by student, phone, App ID, course..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full pl-9 pr-3 py-2 text-xs border border-[#E3E5E0] rounded-lg focus:outline-hidden focus:ring-2 focus:ring-[#1F3A56]/20 focus:border-[#1F3A56] transition-colors bg-white"
          />
        </div>

        {/* Right buttons: Column toggle, Export, Add Application */}
        <div className="flex items-center gap-2">
          {/* Column Visibility */}
          <div className="relative">
            <button
              onClick={() => setShowColumnMenu(!showColumnMenu)}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#E3E5E0] bg-white hover:bg-[#F3F4F1] text-[#5C6670] text-xs font-medium rounded-lg transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#5C6670]" />
              <span>Columns</span>
            </button>

            {showColumnMenu && (
              <div className="absolute right-0 mt-2 w-48 bg-white border border-[#E3E5E0] rounded-lg shadow-lg z-20 p-2 text-xs space-y-1">
                <div className="font-semibold text-[#5C6670] px-2 py-1">Toggle Columns</div>
                {Object.entries(visibleColumns).map(([col, isVis]) => (
                  <label key={col} className="flex items-center px-2 py-1 hover:bg-[#F3F4F1] rounded cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isVis}
                      onChange={() =>
                        setVisibleColumns((prev) => ({ ...prev, [col]: !isVis }))
                      }
                      className="rounded text-[#1F3A56] mr-2"
                    />
                    <span className="capitalize">{col}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Export to CSV (Super Admin ONLY) */}
          <div className="relative">
            <button
              onClick={handleExport}
              disabled={!isSuperAdmin}
              title={!isSuperAdmin ? 'Exporting is restricted to Super Admin only' : 'Export current filtered view to CSV'}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors shadow-xs ${
                isSuperAdmin
                  ? 'border border-[#E3E5E0] bg-white hover:bg-[#F3F4F1] text-[#5C6670] cursor-pointer'
                  : 'border border-[#E3E5E0] bg-[#EEF0F2] text-[#5C6670] cursor-not-allowed opacity-60'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
              {!isSuperAdmin && (
                <span className="text-[10px] bg-[#E3E5E0] text-[#5C6670] px-1.5 py-0.2 rounded font-mono">
                  Admin Only
                </span>
              )}
            </button>
          </div>

          {/* Add Application Button: visible for branch staff, hidden for Super Admin */}
          {!isSuperAdmin && (
            <button
              onClick={onOpenQuickAdd}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1F3A56] hover:bg-[#13283A] text-white text-xs font-semibold rounded-lg shadow-xs transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Application</span>
            </button>
          )}
        </div>
      </div>

      {/* Export notification alert */}
      {exportNotice && (
        <div className={`p-3 rounded-lg text-xs font-medium border flex items-center justify-between ${
          exportNotice.includes('Policy') ? 'bg-[#FBF1E1] text-[#9A5B00] border-[#FBF1E1]' : 'bg-[#E7F3EC] text-[#1E7344] border-[#E7F3EC]'
        }`}>
          <span>{exportNotice}</span>
          <button onClick={() => setExportNotice(null)} className="text-[#5C6670] hover:text-[#5C6670]">×</button>
        </div>
      )}

      {/* Filter Chips Bar */}
      <div className="flex flex-wrap items-center gap-2 bg-white p-3 rounded-xl border border-[#E3E5E0] text-xs">
        {/* Branch Filter */}
        {isSuperAdmin && (
          <div className="flex items-center gap-1">
            <span className="text-[#5C6670] font-medium">Branch:</span>
            <select
              value={selectedBranch}
              onChange={(e) => {
                setSelectedBranch(e.target.value);
                setCurrentPage(1);
              }}
              className="border border-[#E3E5E0] rounded px-2 py-1 bg-white focus:outline-hidden"
            >
              <option value="ALL">All Branches</option>
              {(branches && branches.length > 0 ? branches : BRANCHES).map((b) => (
                <option key={b.id || b.code} value={b.code || b.id}>{b.name}</option>
              ))}
            </select>
          </div>
        )}

        {/* College Filter */}
        <div className="flex items-center gap-1">
          <span className="text-[#5C6670] font-medium">College:</span>
          <select
            value={selectedCollege}
            onChange={(e) => {
              setSelectedCollege(e.target.value);
              setCurrentPage(1);
            }}
            className="border border-[#E3E5E0] rounded px-2 py-1 bg-white focus:outline-hidden max-w-xs truncate"
          >
            <option value="ALL">All Colleges</option>
            {COLLEGES.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>

        {/* Stage Filter */}
        <div className="flex items-center gap-1">
          <span className="text-[#5C6670] font-medium">Stage:</span>
          <select
            value={selectedStage}
            onChange={(e) => {
              setSelectedStage(e.target.value);
              setCurrentPage(1);
            }}
            className="border border-[#E3E5E0] rounded px-2 py-1 bg-white focus:outline-hidden"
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

        {/* Review Status Filter */}
        <div className="flex items-center gap-1">
          <span className="text-[#5C6670] font-medium">Review:</span>
          <select
            value={selectedReviewStatus}
            onChange={(e) => {
              setSelectedReviewStatus(e.target.value);
              setCurrentPage(1);
            }}
            className="border border-[#E3E5E0] rounded px-2 py-1 bg-white focus:outline-hidden"
          >
            <option value="ALL">All Review Statuses</option>
            <option value="PENDING_REVIEW">Pending Review</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            
          </select>
        </div>

        {/* Lifecycle Status Filter */}
        <div className="flex items-center gap-1">
          <span className="text-[#5C6670] font-medium">Lifecycle:</span>
          <select
            value={selectedLifecycle}
            onChange={(e) => {
              setSelectedLifecycle(e.target.value);
              setCurrentPage(1);
            }}
            className="border border-[#E3E5E0] rounded px-2 py-1 bg-white focus:outline-hidden"
          >
            <option value="ALL">All Lifecycles</option>
            <option value="ACTIVE">Active</option>
            <option value="ON_HOLD">On Hold</option>
            
            <option value="NOT_INTERESTED">Not Interested</option>
            <option value="JOINED_ANOTHER_COLLEGE">Joined Another College</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>

        {/* Reset Filter Button */}
        {(selectedCollege !== 'ALL' || selectedStage !== 'ALL' || selectedReviewStatus !== 'ALL' || selectedLifecycle !== 'ALL' || searchQuery) && (
          <button
            onClick={() => {
              setSelectedCollege('ALL');
              setSelectedStage('ALL');
              setSelectedReviewStatus('ALL');
              setSelectedLifecycle('ALL');
              setSearchQuery('');
              setCurrentPage(1);
            }}
            className="text-xs text-[#1F3A56] hover:underline font-medium ml-auto"
          >
            Reset Filters
          </button>
        )}
      </div>

      {/* Main Table Card */}
      <div className="bg-white rounded-xl border border-[#E3E5E0] shadow-xs overflow-hidden">
        {/* Mobile Cards (390px phone-first) */}
        <div className="md:hidden divide-y divide-[#E3E5E0]">
          {paginatedData.length === 0 ? (
            <div className="py-12 text-center text-[#5C6670] px-4">
              <p className="text-sm font-medium">No applications match your filter criteria.</p>
              <p className="text-xs text-[#5C6670] mt-1">Try broadening your search or resetting filters.</p>
            </div>
          ) : (
            paginatedData.map((app) => (
              <div
                key={app.id}
                onClick={() => onSelectApplication(app.id)}
                className="p-4 hover:bg-[#F3F4F1] transition-colors cursor-pointer space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-xs text-[#1F3A56]">
                    {app.id}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <ReviewBadge status={app.reviewStatus} />
                    <StatusBadge status={app.lifecycleStatus} />
                  </div>
                </div>

                <div>
                  <div className="font-semibold text-sm text-[#17202A]">{app.studentName}</div>
                  <div className="text-xs text-[#5C6670] font-mono">{app.studentPhone}</div>
                </div>

                <div className="text-xs text-[#5C6670]">
                  <span className="font-medium text-[#17202A]">{app.collegeName}</span>
                  <span className="mx-1">•</span>
                  <span>{normalizeCourse(app.courseOfInterest)}</span>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-[#E3E5E0]/60 text-xs text-[#5C6670]">
                  <StageBadge stage={app.currentStage} />
                  <div className="flex items-center gap-1 text-[11px]">
                    <span>{app.assignedCallerName}</span>
                    <Eye className="w-3.5 h-3.5 text-[#1F3A56] ml-1" />
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Laptop Table (1440px) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F3F4F1] border-b border-[#E3E5E0] text-[#5C6670] font-semibold select-none">
                {visibleColumns.id && (
                  <th
                    onClick={() => handleSort('id')}
                    className="py-3 px-3.5 cursor-pointer hover:bg-[#EEF0F2] transition-colors"
                  >
                    <div className="flex items-center gap-1">
                      <span>App ID</span>
                      {sortField === 'id' && (
                        sortDirection === 'asc' ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </div>
                  </th>
                )}

                {visibleColumns.student && (
                  <th
                    onClick={() => handleSort('studentName')}
                    className="py-3 px-3.5 cursor-pointer hover:bg-[#EEF0F2] transition-colors"
                  >
                    <div className="flex items-center gap-1">
                      <span>Student Info</span>
                      {sortField === 'studentName' && (
                        sortDirection === 'asc' ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </div>
                  </th>
                )}

                {visibleColumns.branch && (
                  <th className="py-3 px-3.5">Branch</th>
                )}

                {visibleColumns.college && (
                  <th className="py-3 px-3.5">College & Program</th>
                )}

                {visibleColumns.stage && (
                  <th
                    onClick={() => handleSort('currentStage')}
                    className="py-3 px-3.5 cursor-pointer hover:bg-[#EEF0F2] transition-colors"
                  >
                    <div className="flex items-center gap-1">
                      <span>Stage</span>
                      {sortField === 'currentStage' && (
                        sortDirection === 'asc' ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </div>
                  </th>
                )}

                {visibleColumns.review && (
                  <th
                    onClick={() => handleSort('reviewStatus')}
                    className="py-3 px-3.5 cursor-pointer hover:bg-[#EEF0F2] transition-colors"
                  >
                    <div className="flex items-center gap-1">
                      <span>Review Status</span>
                      {sortField === 'reviewStatus' && (
                        sortDirection === 'asc' ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </div>
                  </th>
                )}

                {visibleColumns.lifecycle && (
                  <th className="py-3 px-3.5">Lifecycle</th>
                )}

                {visibleColumns.caller && (
                  <th className="py-3 px-3.5">Assigned Caller</th>
                )}

                {visibleColumns.dates && (
                  <th
                    onClick={() => handleSort('createdAt')}
                    className="py-3 px-3.5 cursor-pointer hover:bg-[#EEF0F2] transition-colors"
                  >
                    <div className="flex items-center gap-1">
                      <span>Created / Updated</span>
                      {sortField === 'createdAt' && (
                        sortDirection === 'asc' ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </div>
                  </th>
                )}

                {visibleColumns.actions && (
                  <th className="py-3 px-3.5 text-right">Actions</th>
                )}
              </tr>
            </thead>

            <tbody className="divide-y divide-[#E3E5E0]">
              {paginatedData.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-[#5C6670]">
                    <p className="text-sm font-medium">No applications match your filter criteria.</p>
                    <p className="text-xs text-[#5C6670] mt-1">Try broadening your search or resetting filters.</p>
                  </td>
                </tr>
              ) : (
                paginatedData.map((app) => (
                  <tr
                    key={app.id}
                    onClick={() => onSelectApplication(app.id)}
                    className="hover:bg-[#F3F4F1] transition-colors cursor-pointer group"
                  >
                    {visibleColumns.id && (
                      <td className="py-3 px-3.5 font-mono font-semibold text-[#1F3A56] group-hover:underline">
                        {app.id}
                      </td>
                    )}

                    {visibleColumns.student && (
                      <td className="py-3 px-3.5">
                        <div className="font-semibold text-[#17202A] group-hover:text-[#1F3A56]">
                          {app.studentName}
                        </div>
                        <div className="text-[11px] text-[#5C6670] font-mono flex items-center gap-1.5 mt-0.5">
                          <span>{app.studentPhone}</span>
                          <FollowUpBadge status={app.followUpStatus} />
                        </div>
                      </td>
                    )}

                    {visibleColumns.branch && (
                      <td className="py-3 px-3.5">
                        <span className="inline-flex px-2 py-0.5 rounded text-[11px] font-semibold bg-[#EEF0F2] text-[#5C6670]">
                          {app.branchId}
                        </span>
                      </td>
                    )}

                    {visibleColumns.college && (
                      <td className="py-3 px-3.5 max-w-[200px]">
                        <div className="font-medium text-[#17202A] truncate" title={app.collegeName}>
                          {app.collegeName}
                        </div>
                        <div className="text-[11px] text-[#5C6670] truncate" title={normalizeCourse(app.courseOfInterest)}>
                          {normalizeCourse(app.courseOfInterest)}
                        </div>
                      </td>
                    )}

                    {visibleColumns.stage && (
                      <td className="py-3 px-3.5">
                        <StageBadge stage={app.currentStage} />
                      </td>
                    )}

                    {visibleColumns.review && (
                      <td className="py-3 px-3.5">
                        <ReviewBadge status={app.reviewStatus} />
                      </td>
                    )}

                    {visibleColumns.lifecycle && (
                      <td className="py-3 px-3.5">
                        <StatusBadge status={app.lifecycleStatus} />
                      </td>
                    )}

                    {visibleColumns.caller && (
                      <td className="py-3 px-3.5">
                        <div className="font-medium text-[#17202A]">{app.assignedCallerName}</div>
                        <div className="text-[11px] text-[#5C6670]">Team: {app.teamName}</div>
                      </td>
                    )}

                    {visibleColumns.dates && (
                      <td className="py-3 px-3.5 text-[#5C6670] text-[11px]">
                        <div>{app.createdAt.split('T')[0]}</div>
                        <div className="text-[#5C6670] text-[10px]">upd: {app.updatedAt.split('T')[0]}</div>
                      </td>
                    )}

                    {visibleColumns.actions && (
                      <td className="py-3 px-3.5 text-right">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectApplication(app.id);
                          }}
                          className="p-1.5 rounded-lg hover:bg-[#E5EBF1] text-[#5C6670] hover:text-[#1F3A56] transition-colors"
                          title="View Application Workspace"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-4 py-3 bg-[#F3F4F1] border-t border-[#E3E5E0] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#5C6670]">
          <div>
            Showing <strong className="text-[#17202A]">{sortedData.length > 0 ? (currentPage - 1) * itemsPerPage + 1 : 0}</strong> to{' '}
            <strong className="text-[#17202A]">{Math.min(currentPage * itemsPerPage, sortedData.length)}</strong> of{' '}
            <strong className="text-[#17202A]">{sortedData.length}</strong> applications
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
              disabled={currentPage === 1}
              className="p-1.5 rounded border border-[#E3E5E0] bg-white hover:bg-[#F3F4F1] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <span className="px-3 py-1 bg-white border border-[#E3E5E0] rounded font-medium">
              Page {currentPage} of {totalPages}
            </span>

            <button
              onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
              disabled={currentPage === totalPages}
              className="p-1.5 rounded border border-[#E3E5E0] bg-white hover:bg-[#F3F4F1] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
