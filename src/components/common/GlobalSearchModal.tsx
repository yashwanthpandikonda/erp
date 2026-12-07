import React, { useState, useMemo } from 'react';
import { Search, X, User, School, FileText, ArrowRight } from 'lucide-react';
import { useApp, normalizeCourse } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { COLLEGES } from '../../data/colleges';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectApplication: (id: string) => void;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  onClose,
  onSelectApplication,
}) => {
  const { applications, employees } = useApp();
  const { user, isSuperAdmin } = useAuth();
  const [query, setQuery] = useState('');

  const searchResults = useMemo(() => {
    if (!query.trim() || query.length < 2) return { apps: [], colleges: [], employees: [] };

    const q = query.toLowerCase().trim();

    const matchedApps = applications.filter((a) => {
      // Enforce strict branch boundary for Managers and Branch staff (Requirement 6)
      if (!isSuperAdmin) {
        if (user.role === 'CALLER') {
          if (a.assignedCallerId !== user.id && a.createdById !== user.id) return false;
        } else {
          if (a.branchId !== user.branchId) return false;
        }
      }
      return (
        a.id.toLowerCase().includes(q) ||
        a.studentName.toLowerCase().includes(q) ||
        a.studentPhone.includes(q) ||
        a.collegeName.toLowerCase().includes(q) ||
        a.courseOfInterest.toLowerCase().includes(q)
      );
    }).slice(0, 5);

    const matchedColleges = COLLEGES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.location.toLowerCase().includes(q)
    ).slice(0, 3);

    const matchedEmployees = employees.filter((e) => {
      if (!isSuperAdmin && e.branchId !== user.branchId) return false;
      return (
        e.name.toLowerCase().includes(q) ||
        e.phone.includes(q) ||
        e.designation.toLowerCase().includes(q)
      );
    }).slice(0, 3);

    return { apps: matchedApps, colleges: matchedColleges, employees: matchedEmployees };
  }, [query, applications, employees, user, isSuperAdmin]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#13283A]/60 backdrop-blur-xs flex items-start justify-center p-4 sm:pt-20">
      <div className="bg-white w-full max-w-2xl rounded-xl shadow-2xl border border-[#E3E5E0] overflow-hidden transform transition-all">
        {/* Search Input Bar */}
        <div className="flex items-center px-4 py-3.5 border-b border-[#E3E5E0] gap-3">
          <Search className="w-5 h-5 text-[#5C6670] shrink-0" />
          <input
            type="text"
            placeholder="Search by student name, phone number, application ID, college..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full text-base text-[#17202A] placeholder:text-[#5C6670] focus:outline-hidden bg-transparent"
            autoFocus
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="text-[#5C6670] hover:text-[#5C6670] p-1 rounded-md"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <kbd className="hidden sm:inline-block px-2 py-0.5 text-xs text-[#5C6670] bg-[#EEF0F2] rounded border border-[#E3E5E0]">
            ESC
          </kbd>
        </div>

        {/* Results Area */}
        <div className="max-h-[60vh] overflow-y-auto p-4 space-y-4">
          {query.trim().length < 2 && (
            <div className="py-8 text-center text-[#5C6670] text-sm">
              Type at least 2 characters to search across all student applications, colleges, and staff.
            </div>
          )}

          {query.trim().length >= 2 &&
            searchResults.apps.length === 0 &&
            searchResults.colleges.length === 0 &&
            searchResults.employees.length === 0 && (
              <div className="py-8 text-center text-[#5C6670] text-sm">
                No matching records found for "{query}".
              </div>
            )}

          {/* Applications list */}
          {searchResults.apps.length > 0 && (
            <div>
              <div className="text-xs font-semibold text-[#5C6670] uppercase tracking-wider mb-2 px-2">
                Applications ({searchResults.apps.length})
              </div>
              <div className="space-y-1">
                {searchResults.apps.map((app) => (
                  <button
                    key={app.id}
                    onClick={() => {
                      onSelectApplication(app.id);
                      onClose();
                    }}
                    className="w-full flex items-center justify-between p-3 rounded-lg hover:bg-[#E5EBF1] text-left transition-colors group border border-transparent hover:border-[#E5EBF1]"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-lg bg-[#E5EBF1] text-[#1F3A56] flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-[#17202A] group-hover:text-[#1F3A56]">
                          {app.studentName}{' '}
                          <span className="text-xs font-normal text-[#5C6670]">({app.id})</span>
                        </div>
                        <div className="text-xs text-[#5C6670]">
                          {app.studentPhone} • {app.collegeName} • {normalizeCourse(app.courseOfInterest)}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs px-2 py-0.5 rounded bg-[#EEF0F2] text-[#5C6670] font-medium">
                        {app.branchId}
                      </span>
                      <ArrowRight className="w-4 h-4 text-[#5C6670] group-hover:text-[#1F3A56] group-hover:translate-x-0.5 transition-all" />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Colleges list */}
          {searchResults.colleges.length > 0 && (
            <div>
              <div className="text-xs font-semibold text-[#5C6670] uppercase tracking-wider mb-2 px-2">
                Colleges & Universities
              </div>
              <div className="space-y-1">
                {searchResults.colleges.map((col) => (
                  <div
                    key={col.id}
                    className="flex items-center justify-between p-2.5 rounded-lg bg-[#F3F4F1] text-left"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-[#E7F3EC] text-[#1E7344] flex items-center justify-center shrink-0">
                        <School className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-sm font-medium text-[#17202A]">{col.name}</div>
                        <div className="text-xs text-[#5C6670]">{col.location} • {col.type}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Employees list */}
          {searchResults.employees.length > 0 && (
            <div>
              <div className="text-xs font-semibold text-[#5C6670] uppercase tracking-wider mb-2 px-2">
                Staff & Counsellors
              </div>
              <div className="space-y-1">
                {searchResults.employees.map((emp) => (
                  <div
                    key={emp.id}
                    className="flex items-center justify-between p-2.5 rounded-lg bg-[#F3F4F1] text-left"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-[#E5EBF1] text-[#1F3A56] flex items-center justify-center shrink-0">
                        <User className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-sm font-medium text-[#17202A]">
                          {emp.name}{' '}
                          <span className="text-xs text-[#5C6670]">({emp.designation})</span>
                        </div>
                        <div className="text-xs text-[#5C6670]">{emp.phone} • {emp.branchName}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-[#F3F4F1] border-t border-[#E3E5E0] flex justify-between items-center text-xs text-[#5C6670]">
          <div>Press ESC to close</div>
          <div>Callers ERP Global Directory</div>
        </div>
      </div>
    </div>
  );
};
