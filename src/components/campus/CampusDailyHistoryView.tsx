import React, { useState, useEffect } from 'react';
import { Clock, ArrowLeft, Calendar, Users, CheckCircle2, Loader2, AlertCircle } from 'lucide-react';
import { apiClient } from '../../services/apiClient';

interface CampusDailyHistoryViewProps {
  onNavigate: (route: string) => void;
}

export const CampusDailyHistoryView: React.FC<CampusDailyHistoryViewProps> = ({
  onNavigate,
}) => {
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchHistory = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.getCampusHistory();
      setHistory(data || []);
    } catch (err: any) {
      console.error('Failed to load campus history:', err);
      setError(err.message || 'Unable to load daily visitor history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, []);

  return (
    <div className="space-y-6 font-sans text-[#17202A] pb-16 w-full max-w-5xl mx-auto text-left">
      {/* Header */}
      <div className="flex items-center justify-between pb-2 border-b border-[#E3E5E0]">
        <div className="flex items-center gap-3">
          <button
            onClick={() => onNavigate('/campus/home')}
            className="p-2 text-[#5C6670] hover:text-[#17202A] hover:bg-[#EEF0F2] rounded-lg transition-colors cursor-pointer"
            title="Back to Campus Home"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#17202A]">Daily Visitor History</h1>
            <p className="text-xs text-[#5C6670] mt-0.5">
              Historical campus visitor turnout and admission conversion records
            </p>
          </div>
        </div>

        <button
          onClick={fetchHistory}
          className="px-3.5 py-1.5 border border-[#E3E5E0] bg-white hover:bg-[#F3F4F1] text-xs font-semibold rounded-lg text-[#17202A] transition-colors cursor-pointer"
        >
          Refresh
        </button>
      </div>

      {error && (
        <div className="p-4 bg-[#FBEBEA] border border-[#A8271F]/30 rounded-xl text-xs text-[#A8271F] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-[#A8271F]" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="p-12 text-center text-xs text-[#5C6670]">
          <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#1F3A56] mb-2" />
          <span>Loading historical records...</span>
        </div>
      ) : history.length === 0 ? (
        <div className="bg-white border border-[#E3E5E0] rounded-xl p-10 text-center space-y-2">
          <Calendar className="w-8 h-8 text-[#5C6670] mx-auto" />
          <h3 className="text-sm font-bold text-[#17202A]">No history records yet</h3>
          <p className="text-xs text-[#5C6670]">
            Daily submissions will be chronologically logged here.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-[#E3E5E0] rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F3F4F1] border-b border-[#E3E5E0] text-[#5C6670] uppercase font-bold tracking-wider">
                <tr>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Branch</th>
                  <th className="py-3 px-4">Expected Visitors</th>
                  <th className="py-3 px-4">Actual Visitors</th>
                  <th className="py-3 px-4">Admissions</th>
                  <th className="py-3 px-4">Conversion</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E5E0]">
                {history.map((h) => {
                  const convRate = h.actual_visitors && h.actual_visitors > 0
                    ? `${Math.round(((h.converted_admissions || 0) / h.actual_visitors) * 100)}%`
                    : '—';

                  return (
                    <tr key={h.id} className="hover:bg-[#F3F4F1]/50 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-[#17202A]">{h.date}</td>
                      <td className="py-3 px-4 text-[#5C6670]">{h.branch_name || `Branch ${h.branch_id}`}</td>
                      <td className="py-3 px-4 font-mono">{h.expected_visitors}</td>
                      <td className="py-3 px-4 font-mono">{h.actual_visitors ?? '—'}</td>
                      <td className="py-3 px-4 font-mono font-bold text-[#1E7344]">{h.converted_admissions ?? '—'}</td>
                      <td className="py-3 px-4 font-semibold text-[#1F3A56]">{convRate}</td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          h.submission_status === 'COMPLETED'
                            ? 'bg-[#E7F3EC] text-[#1E7344]'
                            : h.submission_status === 'MORNING_SUBMITTED'
                            ? 'bg-[#FBF1E1] text-[#9A5B00]'
                            : 'bg-[#EEF0F2] text-[#5C6670]'
                        }`}>
                          {h.submission_status.replace('_', ' ')}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
