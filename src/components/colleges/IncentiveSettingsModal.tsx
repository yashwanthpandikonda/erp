import React, { useEffect, useRef, useState } from 'react';
import { Award, X } from 'lucide-react';
import type { College } from '../../data/colleges';
import { apiClient } from '../../services/apiClient';
import { useAuth } from '../../context/AuthContext';

interface Props {
  college: College;
  isOpen: boolean;
  onClose: () => void;
}

type Configuration = Awaited<ReturnType<typeof apiClient.getBranchRateConfiguration>>;

export const IncentiveSettingsModal: React.FC<Props> = ({ college, isOpen, onClose }) => {
  const { user } = useAuth();
  const [collegeId, setCollegeId] = useState<number>();
  const [config, setConfig] = useState<Configuration>();
  const [branch, setBranch] = useState('');
  const [amount, setAmount] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [prior, setPrior] = useState<number>();
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);

  useEffect(() => {
    if (!isOpen || user?.role !== 'SUPER_ADMIN') return;
    let active = true;
    setCollegeId(undefined);
    setConfig(undefined);
    setBranch('');
    setPrior(undefined);
    setMessage('');
    apiClient.listColleges().then(async rows => {
      const matches = rows.filter(row => /^\d+$/.test(college.id)
        ? String(row.id) === college.id : row.code === college.code);
      if (matches.length !== 1) throw new Error('College could not be matched to a server record.');
      const data = await apiClient.getBranchRateConfiguration(matches[0].id);
      if (active) {
        setCollegeId(matches[0].id);
        setConfig(data);
      }
    }).catch(error => {
      if (active) setMessage(error instanceof Error ? error.message : 'Rates could not be loaded.');
    });
    return () => { active = false; };
  }, [isOpen, college.id, college.code, user?.role]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (pending.current || !collegeId || !branch) return;
    pending.current = true;
    setSaving(true);
    setMessage('');
    try {
      const result = await apiClient.configureBranchRate({
        college_id: collegeId, branch_id: Number(branch), amount,
        effective_from: start, effective_to: end || undefined, supersedes_id: prior,
      });
      if (!result.id) throw new Error('The server did not confirm the rate ID. Reopen the form before retrying.');
      setPrior(undefined);
      setAmount('');
      setStart('');
      setEnd('');
      try {
        setConfig(await apiClient.getBranchRateConfiguration(collegeId));
        setMessage('Branch rate saved.');
      } catch {
        setMessage('Branch rate saved. Reopen the form to refresh the rate history.');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'The rate could not be saved.');
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };

  if (!isOpen) return null;
  const inputClass = 'w-full rounded-lg border border-[#E3E5E0] p-2 text-sm';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#13283A]/60 p-4">
      <section role="dialog" aria-modal="true" aria-label="Branch incentive rates"
        className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-xl space-y-4">
        <header className="flex items-center justify-between">
          <h2 className="flex gap-2 text-lg font-bold text-[#17202A]"><Award /> Branch incentive rates</h2>
          <button type="button" aria-label="Close" onClick={onClose} disabled={saving}><X /></button>
        </header>
        <p className="text-sm text-[#5C6670]">{college.name}. The end date is excluded from the interval. Replacements preserve prior rate amounts.</p>
        {message && <p role="status" className="text-sm">{message}</p>}
        {user?.role !== 'SUPER_ADMIN' ? <p>Only Super Admin can configure branch rates.</p> : (
          <>
            <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
              <label>Branch<select className={inputClass} required value={branch}
                onChange={e => { setBranch(e.target.value); setPrior(undefined); }}>
                <option value="">Select an allocated branch</option>
                {config?.branches.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select></label>
              <label>Amount<input required type="number" min="0" step="0.01" className={inputClass}
                value={amount} onChange={e => setAmount(e.target.value)} /></label>
              <label>Effective from<input required type="date" className={inputClass}
                value={start} onChange={e => setStart(e.target.value)} /></label>
              <label>Effective until<input type="date" className={inputClass}
                value={end} onChange={e => setEnd(e.target.value)} /></label>
              {prior && <p className="text-sm">Replacing rate #{prior} at the new effective date.</p>}
              <button type="submit" disabled={saving || !collegeId} className="rounded-lg bg-[#1F3A56] p-2 text-white">
                {saving ? 'Saving...' : 'Save branch rate'}
              </button>
            </form>
            <h3 className="font-semibold">Rate history</h3>
            {config?.rates.length === 0 && <p className="text-sm">No branch rates configured.</p>}
            {config?.rates.map(rate => (
              <div key={rate.id} className="flex justify-between gap-3 border-t py-2 text-sm">
                <span>{config.branches.find(item => item.id === rate.branch_id)?.name ?? `Branch #${rate.branch_id}`}
                  {' · '}{rate.amount}{' · '}{rate.effective_from}{' to '}{rate.effective_to ?? 'open-ended'}</span>
                <button type="button" disabled={saving || !config.branches.some(item => item.id === rate.branch_id)}
                  onClick={() => { setPrior(rate.id); setBranch(String(rate.branch_id)); setAmount(rate.amount); setStart(''); setEnd(''); }}>
                  Schedule replacement
                </button>
              </div>
            ))}
          </>
        )}
      </section>
    </div>
  );
};
