import React, { useRef, useState } from 'react';
import { X, Building2, Check, AlertCircle } from 'lucide-react';
import { College } from '../../data/colleges';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';

interface CollegeFormModalProps {
  college?: College | null; // null if adding new college
  isOpen: boolean;
  onClose: () => void;
}

export const CollegeFormModal: React.FC<CollegeFormModalProps> = ({
  college,
  isOpen,
  onClose,
}) => {
  const { createCollege, updateCollege } = useApp();
  const { user } = useAuth();

  const isEditing = Boolean(college);

  const [name, setName] = useState(college?.name || '');
  const [code, setCode] = useState(college?.code || '');
  const [location, setLocation] = useState(college?.location || '');
  const [state, setState] = useState(college?.state || 'Telangana');
  const [type, setType] = useState<College['type']>(college?.type || 'Private University');
  const [popularCourses, setPopularCourses] = useState(college?.popularCourses.join(', ') || 'B.Tech / Engineering, Nursing, Paramedical, MBA, Others');
  const [intakeSeats, setIntakeSeats] = useState(college?.intakeSeats || 1200);

  const [errorMsg, setErrorMsg] = useState('');

  const creationPending = useRef(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creationPending.current) return;
    setErrorMsg('');

    if (!name.trim()) {
      setErrorMsg('College name is required.');
      return;
    }

    if (!code.trim()) {
      setErrorMsg('College code is required.');
      return;
    }

    const coursesArray = popularCourses
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);

    if (isEditing && college) {
      creationPending.current = true;
      const res = await updateCollege(
        college.id,
        {
          name: name.trim(),
          code: code.trim().toUpperCase(),
          location: location.trim(),
          state: state.trim(),
          type,
          popularCourses: coursesArray,
          intakeSeats: Number(intakeSeats) || 1000,
        },
        user
      );

      if (!res.success) {
        creationPending.current = false;
        setErrorMsg(res.error || 'Failed to update college.');
        return;
      }
    } else {
      creationPending.current = true;
      const res = await createCollege(
        {
          name: name.trim(),
          code: code.trim().toUpperCase(),
          location: location.trim(),
          state: state.trim(),
          type,
          popularCourses: coursesArray,
          intakeSeats: Number(intakeSeats) || 1000,
          active: true,
          activeWorkflowVersionId: '', // Assigned in createCollege
        },
        undefined,
        user
      );

      if (!res.success) {
        creationPending.current = false;
        setErrorMsg(res.error || 'Failed to create college.');
        return;
      }
    }

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#13283A]/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-[#E3E5E0] w-full max-w-lg max-h-[90vh] flex flex-col my-auto overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E3E5E0] flex items-center justify-between bg-[#F3F4F1]/80 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#1F3A56] text-white flex items-center justify-center shadow-md">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#17202A]">
                {isEditing ? 'Edit College Details' : 'Add Partner College'}
              </h3>
              <p className="text-xs text-[#5C6670]">
                {isEditing ? `Modifying profile for ${college?.name}` : 'Register a new university for admissions counselling'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-[#5C6670] hover:text-[#5C6670] hover:bg-[#E3E5E0] rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4 flex-1">
          {errorMsg && (
            <div className="p-3 bg-[#FBEBEA] border border-[#FBEBEA] text-[#A8271F] text-xs rounded-xl flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-[#A8271F]" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label className="text-[11px] font-bold text-[#5C6670] block mb-1">
              College / University Full Name *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Kaveri University / NIAT"
              className="w-full text-xs border border-[#E3E5E0] rounded-lg p-2.5 bg-white focus:outline-hidden focus:border-[#1F3A56] text-[#17202A]"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold text-[#5C6670] block mb-1">
                College Code *
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. KAVERI / NIAT"
                className="w-full text-xs border border-[#E3E5E0] rounded-lg p-2.5 bg-white focus:outline-hidden focus:border-[#1F3A56] text-[#17202A] uppercase"
                required
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-[#5C6670] block mb-1">
                Institution Type
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as any)}
                className="w-full text-xs border border-[#E3E5E0] rounded-lg p-2.5 bg-white focus:outline-hidden focus:border-[#1F3A56] text-[#17202A]"
              >
                {!['Private University', 'Deemed University', 'Autonomous Engineering', 'Medical / Health'].includes(type) && type && (
                  <option value={type}>{type}</option>
                )}
                <option value="Private University">Private University</option>
                <option value="Deemed University">Deemed University</option>
                <option value="Autonomous Engineering">Autonomous Engineering</option>
                <option value="Medical / Health">Medical / Health</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold text-[#5C6670] block mb-1">
                Campus Location
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Hyderabad / Bengaluru"
                className="w-full text-xs border border-[#E3E5E0] rounded-lg p-2.5 bg-white focus:outline-hidden focus:border-[#1F3A56] text-[#17202A]"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-[#5C6670] block mb-1">
                State
              </label>
              <input
                type="text"
                value={state}
                onChange={(e) => setState(e.target.value)}
                placeholder="e.g. Telangana / Karnataka"
                className="w-full text-xs border border-[#E3E5E0] rounded-lg p-2.5 bg-white focus:outline-hidden focus:border-[#1F3A56] text-[#17202A]"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] font-bold text-[#5C6670] block mb-1">
              Popular Programs (Comma-separated)
            </label>
            <input
              type="text"
              value={popularCourses}
              onChange={(e) => setPopularCourses(e.target.value)}
              placeholder="e.g. B.Tech / Engineering, B.Tech AI & DS, MBA"
              className="w-full text-xs border border-[#E3E5E0] rounded-lg p-2.5 bg-white focus:outline-hidden focus:border-[#1F3A56] text-[#17202A]"
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-[#5C6670] block mb-1">
              Estimated Annual Intake Seats
            </label>
            <input
              type="number"
              value={intakeSeats}
              onChange={(e) => setIntakeSeats(Number(e.target.value))}
              min="100"
              step="50"
              className="w-full text-xs border border-[#E3E5E0] rounded-lg p-2.5 bg-white focus:outline-hidden focus:border-[#1F3A56] text-[#17202A]"
            />
          </div>

          {/* Footer inside form */}
          <div className="pt-4 border-t border-[#E3E5E0] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-[#E3E5E0] text-[#5C6670] hover:bg-[#EEF0F2] rounded-xl text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-[#1F3A56] hover:bg-[#13283A] text-white rounded-xl text-xs font-semibold shadow-md cursor-pointer flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              {isEditing ? 'Save Changes' : 'Create College'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
