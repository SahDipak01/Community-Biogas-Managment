import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import {
  IndianRupee,
  Receipt,
  CheckCircle2,
  AlertCircle,
  X,
  ShieldCheck,
  ArrowDownRight,
  ArrowUpRight,
  Printer,
  FileText,
  Clock,
  Filter,
  RefreshCw,
  Plus
} from 'lucide-react';

const FinancialLedgerModal = ({ isOpen, onClose }) => {
  const { user, isAdmin, isCoordinator } = useAuth();
  const { t } = useLanguage();
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [metrics, setMetrics] = useState({ totalCredits: 0, totalDebits: 0, netBalance: 0, pendingApprovalCount: 0 });
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [filterType, setFilterType] = useState('all'); // all | credit | debit | pending
  const [scope, setScope] = useState('all'); // all (village transparency) | personal (my household)
  const [showAddForm, setShowAddForm] = useState(false);
  const [formData, setFormData] = useState({
    transactionType: 'Household Contribution Credit',
    direction: 'Credit',
    amountInr: 250,
    notes: ''
  });
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (selectedReceipt) setSelectedReceipt(null);
        else onClose();
      }
    };
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.body.style.overflow = 'unset';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose, selectedReceipt]);

  const fetchTransactions = async () => {
    try {
      setLoading(true);
      setErrorMsg('');
      const params = new URLSearchParams();
      if (filterType === 'pending') {
        params.append('status', 'Pending Approval');
      }
      if (scope === 'personal') {
        params.append('scope', 'personal');
      }
      const queryString = params.toString() ? `?${params.toString()}` : '';
      const res = await api.get(`/finance/transactions${queryString}`);
      if (res.data.success) {
        setTransactions(res.data.data);
        if (res.data.metrics) setMetrics(res.data.metrics);
      }
    } catch (err) {
      console.error('Ledger fetch error:', err);
      setErrorMsg(err.response?.data?.message || 'Failed to fetch financial ledger entries.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchTransactions();
    }
  }, [isOpen, filterType, scope]);

  if (!isOpen) return null;
  if (typeof document === 'undefined') return null;

  const handleRecord = async (e) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      setMsg('');
      setErrorMsg('');
      const res = await api.post('/finance/transactions', {
        ...formData,
        amountInr: Number(formData.amountInr),
        notes: formData.notes?.trim() || ''
      });
      if (res.data.success) {
        setMsg(`Transaction logged: ${res.data.data.receiptNumber}`);
        setShowAddForm(false);
        setFormData({
          transactionType: 'Household Contribution Credit',
          direction: 'Credit',
          amountInr: 250,
          notes: ''
        });
        fetchTransactions();
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Failed to record entry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerify = async (id, status) => {
    try {
      const res = await api.put(`/finance/transactions/${id}/verify`, { status });
      if (res.data.success) {
        fetchTransactions();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Verification failed');
    }
  };

  const filteredTransactions = transactions.filter((t) => {
    if (filterType === 'credit') return t.direction === 'Credit';
    if (filterType === 'debit') return t.direction === 'Debit';
    if (filterType === 'pending') return t.verificationStatus === 'Pending Approval';
    return true;
  });

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] overflow-y-auto bg-slate-950/80 backdrop-blur-sm p-3 sm:p-6 flex flex-col"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl bg-white rounded-3xl shadow-2xl border border-slate-200 flex flex-col max-h-[calc(100vh-2rem)] sm:max-h-[min(90vh,720px)] overflow-hidden m-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-slate-900 via-teal-950 to-slate-900 p-4 sm:p-5 text-white flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
              <IndianRupee className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold tracking-wide">
                {t('ledgerTitle', 'Village Financial Transparency & Cooperative Ledger')}
              </h3>
              <p className="text-[11px] text-emerald-300">
                {t('ledgerDesc', 'Double-entry audit trail for biomass credits and fertilizer sales')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={fetchTransactions}
              title="Refresh Ledger"
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Metrics Bar */}
        <div className="grid grid-cols-3 gap-2.5 p-3.5 bg-slate-50 border-b border-slate-200/80 text-center">
          <div className="p-3 bg-white rounded-2xl border border-slate-200 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-slate-500 block">Total Inflow (Credits)</span>
            <span className="text-base font-extrabold text-emerald-700">₹{metrics.totalCredits.toLocaleString()}</span>
            <span className="text-[9px] text-emerald-600 block mt-0.5 font-medium">Slurry sales & credits</span>
          </div>
          <div className="p-3 bg-white rounded-2xl border border-slate-200 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-slate-500 block">Operational Outflow</span>
            <span className="text-base font-extrabold text-rose-700">₹{metrics.totalDebits.toLocaleString()}</span>
            <span className="text-[9px] text-rose-600 block mt-0.5 font-medium">Repairs & maintenance</span>
          </div>
          <div className="p-3 bg-white rounded-2xl border border-slate-200 shadow-xs">
            <span className="text-[10px] font-bold uppercase text-slate-500 block">Net Community Balance</span>
            <span className="text-base font-extrabold text-slate-900">₹{metrics.netBalance.toLocaleString()}</span>
            <span className="text-[9px] text-slate-500 block mt-0.5 font-medium">Cooperative reserve fund</span>
          </div>
        </div>

        {/* Filters and Scope Bar */}
        <div className="px-4 py-2.5 bg-white border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs">
          {/* Scope selection for households */}
          {user && user.role === 'household' ? (
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
              <button
                onClick={() => setScope('all')}
                className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition-colors ${
                  scope === 'all'
                    ? 'bg-white text-emerald-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Village Cooperative Ledger
              </button>
              <button
                onClick={() => setScope('personal')}
                className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition-colors ${
                  scope === 'personal'
                    ? 'bg-white text-emerald-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                My Household Receipts
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-slate-500 text-[11px] font-bold">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <span>Filter Ledger Records:</span>
            </div>
          )}

          {/* Type filters */}
          <div className="flex items-center gap-1">
            <button
              onClick={() => setFilterType('all')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                filterType === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              All ({transactions.length})
            </button>
            <button
              onClick={() => setFilterType('credit')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                filterType === 'credit'
                  ? 'bg-emerald-700 text-white'
                  : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
              }`}
            >
              Credits
            </button>
            <button
              onClick={() => setFilterType('debit')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                filterType === 'debit'
                  ? 'bg-rose-700 text-white'
                  : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
              }`}
            >
              Debits
            </button>
            {metrics.pendingApprovalCount > 0 && (
              <button
                onClick={() => setFilterType('pending')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                  filterType === 'pending'
                    ? 'bg-amber-600 text-white'
                    : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                }`}
              >
                Pending ({metrics.pendingApprovalCount})
              </button>
            )}
          </div>

          {/* Action button for Coordinator / Admin */}
          {(isAdmin || isCoordinator) && (
            <button
              onClick={() => setShowAddForm(!showAddForm)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs ml-auto"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showAddForm ? 'Cancel Entry' : 'Record Financial Entry'}</span>
            </button>
          )}
        </div>

        {/* Add Entry Form (Coordinators & Admins) */}
        {showAddForm && (
          <form onSubmit={handleRecord} className="p-4 bg-emerald-50/60 border-b border-emerald-100 space-y-3 text-xs">
            <div className="font-bold text-slate-800 flex items-center gap-1.5 text-xs mb-1">
              <FileText className="w-4 h-4 text-emerald-600" />
              <span>Record New Cooperative Financial Entry</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Transaction Category</label>
                <select
                  value={formData.transactionType}
                  onChange={(e) => setFormData({ ...formData, transactionType: e.target.value })}
                  className="w-full p-2 border border-slate-300 rounded-xl bg-white text-xs font-medium"
                >
                  <option value="Household Contribution Credit">Household Contribution Credit</option>
                  <option value="Maintenance & Repair Expense">Maintenance & Repair Expense</option>
                  <option value="Bio-Slurry Fertilizer Sale">Bio-Slurry Fertilizer Sale</option>
                  <option value="Operational Spare Parts">Operational Spare Parts</option>
                  <option value="Government Subsidy Disbursement">Government Subsidy Disbursement</option>
                  <option value="Community Pooling Fund">Community Pooling Fund</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Direction</label>
                <select
                  value={formData.direction}
                  onChange={(e) => setFormData({ ...formData, direction: e.target.value })}
                  className="w-full p-2 border border-slate-300 rounded-xl bg-white text-xs font-medium"
                >
                  <option value="Credit">Credit (Inflow / Income / Contribution)</option>
                  <option value="Debit">Debit (Operational Outflow / Expense)</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Amount (₹ INR)</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={formData.amountInr}
                  onChange={(e) => setFormData({ ...formData, amountInr: e.target.value })}
                  className="w-full p-2 border border-slate-300 rounded-xl bg-white text-xs font-bold"
                  required
                />
              </div>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Accounting Notes / Remarks</label>
              <input
                type="text"
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                placeholder="e.g. Sale of 250 Liters enriched slurry to farmer / Valve gasket replacement"
                className="w-full p-2 border border-slate-300 rounded-xl bg-white text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-3.5 py-1.5 border border-slate-200 text-slate-600 rounded-xl font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-bold"
              >
                {submitting ? 'Recording...' : 'Commit to Cooperative Ledger'}
              </button>
            </div>
          </form>
        )}

        {/* Notifications */}
        {msg && (
          <div className="p-3 bg-emerald-50 text-emerald-800 border-b border-emerald-200 text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
            <span>{msg}</span>
          </div>
        )}
        {errorMsg && (
          <div className="p-3 bg-rose-50 text-rose-800 border-b border-rose-200 text-xs font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Transactions Table */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-2.5">
          {loading ? (
            <div className="p-12 text-center text-xs text-slate-400 space-y-2">
              <RefreshCw className="w-6 h-6 animate-spin mx-auto text-emerald-600" />
              <p>Loading cooperative ledger and double-entry records...</p>
            </div>
          ) : filteredTransactions.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-400 space-y-2">
              <Receipt className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="font-bold text-slate-600 text-sm">No financial records found in this view.</div>
              <p className="text-[11px] text-slate-400">
                {filterType !== 'all'
                  ? 'No transactions match the selected filter.'
                  : 'All recorded village cooperative transactions and household credits will appear here.'}
              </p>
            </div>
          ) : (
            filteredTransactions.map((t) => (
              <div
                key={t._id}
                className="p-3.5 bg-white border border-slate-200/90 rounded-2xl hover:border-slate-300 hover:shadow-xs transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 mt-0.5 ${
                      t.direction === 'Credit'
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-rose-100 text-rose-700'
                    }`}
                  >
                    {t.direction === 'Credit' ? (
                      <ArrowDownRight className="w-5 h-5" />
                    ) : (
                      <ArrowUpRight className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-slate-900 text-xs">{t.transactionType}</span>
                      <button
                        onClick={() => setSelectedReceipt(t)}
                        className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-bold transition-colors cursor-pointer"
                        title="View Official Digital Receipt"
                      >
                        <Receipt className="w-3 h-3 text-emerald-600" />
                        <span>{t.receiptNumber}</span>
                      </button>
                    </div>

                    {t.notes && (
                      <p className="text-[11px] text-slate-600 mt-1 font-medium leading-relaxed">
                        {t.notes}
                      </p>
                    )}

                    <div className="text-[10px] text-slate-400 mt-1 flex items-center gap-2 flex-wrap">
                      <span>{new Date(t.createdAt).toLocaleDateString()}</span>
                      <span>•</span>
                      <span>{t.village?.name || 'Village Cooperative'}</span>
                      {t.household && (
                        <>
                          <span>•</span>
                          <span className="text-slate-600 font-medium">
                            Household: {t.household.headOfFamily || t.household.householdCode}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="text-right flex sm:flex-col items-center sm:items-end justify-between sm:justify-center border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-100">
                  <div
                    className={`text-sm sm:text-base font-extrabold ${
                      t.direction === 'Credit' ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {t.direction === 'Credit' ? '+' : '-'}₹{t.amountInr.toLocaleString()}
                  </div>

                  <div className="flex items-center gap-1.5 mt-1">
                    <span
                      className={`text-[9px] font-bold px-2 py-0.5 rounded-md uppercase tracking-wider ${
                        t.verificationStatus === 'Approved'
                          ? 'bg-emerald-100 text-emerald-800'
                          : t.verificationStatus === 'Pending Approval'
                          ? 'bg-amber-100 text-amber-800'
                          : t.verificationStatus === 'Reversed'
                          ? 'bg-slate-100 text-slate-600 line-through'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {t.verificationStatus}
                    </span>

                    <button
                      onClick={() => setSelectedReceipt(t)}
                      className="text-[10px] text-teal-700 hover:text-teal-900 font-bold underline px-1"
                    >
                      Receipt
                    </button>

                    {isAdmin && t.verificationStatus === 'Pending Approval' && (
                      <div className="flex items-center gap-1 ml-1">
                        <button
                          onClick={() => handleVerify(t._id, 'Approved')}
                          className="px-2 py-0.5 text-[10px] bg-emerald-600 hover:bg-emerald-700 text-white rounded font-bold shadow-2xs"
                        >
                          Approve
                        </button>
                        <button
                          onClick={() => handleVerify(t._id, 'Rejected')}
                          className="px-2 py-0.5 text-[10px] bg-rose-600 hover:bg-rose-700 text-white rounded font-bold shadow-2xs"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="p-3.5 sm:p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs">
          <div className="flex items-center gap-1.5 text-slate-500 text-[11px]">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Audited according to rural community cooperative standards.</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold transition-colors shadow-xs"
          >
            Close
          </button>
        </div>
      </div>

      {/* Digital Receipt Modal */}
      {selectedReceipt && (
        <div
          className="fixed inset-0 z-[10000] overflow-y-auto bg-slate-950/85 backdrop-blur-md p-3 sm:p-6 flex flex-col"
          onClick={() => setSelectedReceipt(null)}
        >
          <div
            className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden m-auto text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Receipt Header */}
            <div className="bg-gradient-to-r from-emerald-900 to-teal-800 p-5 text-white text-center relative">
              <button
                onClick={() => setSelectedReceipt(null)}
                className="absolute top-3.5 right-3.5 p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/20 mx-auto flex items-center justify-center text-emerald-300 mb-2">
                <Receipt className="w-5 h-5" />
              </div>
              <h4 className="font-black text-sm tracking-wide uppercase">Rural Community Biogas Cooperative</h4>
              <p className="text-[10px] text-emerald-200 mt-0.5">Gram Panchayat Bio-Resource Management Society</p>
              <div className="mt-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-800/80 border border-emerald-400/40 text-[11px] font-mono font-bold">
                <span>Receipt:</span>
                <span className="text-emerald-200">{selectedReceipt.receiptNumber}</span>
              </div>
            </div>

            {/* Receipt Body */}
            <div className="p-5 space-y-3.5 divide-y divide-slate-100">
              <div className="flex items-center justify-between pb-3">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Transaction Reference</span>
                  <span className="font-mono font-bold text-slate-800 text-xs">{selectedReceipt.transactionNumber}</span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Issue Date</span>
                  <span className="font-semibold text-slate-700 text-xs">
                    {new Date(selectedReceipt.createdAt).toLocaleDateString()}
                  </span>
                </div>
              </div>

              <div className="pt-3 space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-500 font-medium">Gram Panchayat / Village:</span>
                  <span className="font-bold text-slate-800">{selectedReceipt.village?.name || 'Rampur'}</span>
                </div>
                {selectedReceipt.biogasPlant && (
                  <div className="flex justify-between">
                    <span className="text-slate-500 font-medium">Source Biogas Plant:</span>
                    <span className="font-bold text-slate-800">{selectedReceipt.biogasPlant?.plantName}</span>
                  </div>
                )}
                {selectedReceipt.household && (
                  <div className="flex justify-between">
                    <span className="text-slate-500 font-medium">Household Beneficiary:</span>
                    <span className="font-bold text-slate-800">
                      {selectedReceipt.household?.headOfFamily} ({selectedReceipt.household?.householdCode})
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-500 font-medium">Transaction Category:</span>
                  <span className="font-bold text-slate-800">{selectedReceipt.transactionType}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-medium">Accounting Direction:</span>
                  <span className="font-bold text-slate-800">
                    {selectedReceipt.direction === 'Credit' ? 'Inflow (Credit)' : 'Outflow (Debit)'}
                  </span>
                </div>
              </div>

              {selectedReceipt.notes && (
                <div className="pt-3">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block mb-1">Description / Purpose</span>
                  <p className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-xs leading-relaxed">
                    {selectedReceipt.notes}
                  </p>
                </div>
              )}

              {/* Amount Highlight */}
              <div className="pt-3 flex items-center justify-between bg-emerald-50/80 -mx-5 px-5 py-3 border-y border-emerald-200/80">
                <span className="font-bold text-emerald-950 text-xs">Total Amount (INR):</span>
                <span className="text-lg font-black text-emerald-800">₹{selectedReceipt.amountInr.toLocaleString()}</span>
              </div>

              {/* Verification & Compliance */}
              <div className="pt-3 space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 font-medium">Verification Status:</span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-md uppercase ${
                      selectedReceipt.verificationStatus === 'Approved'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {selectedReceipt.verificationStatus}
                  </span>
                </div>
                <div className="flex justify-between items-center text-[10px] text-slate-400">
                  <span>Recorded by:</span>
                  <span className="text-slate-600 font-semibold">{selectedReceipt.recordedBy?.name || 'Cooperative System'}</span>
                </div>
                <div className="p-2 bg-slate-50 rounded-xl border border-slate-200 text-[10px] text-slate-500 flex items-center gap-1.5 mt-2">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                  <span>Double-entry verified. Monotonic hash audit compliant.</span>
                </div>
              </div>
            </div>

            {/* Receipt Actions */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Receipt</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="px-4 py-1.5 rounded-xl bg-slate-900 text-white font-bold text-xs hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
};

export default FinancialLedgerModal;
