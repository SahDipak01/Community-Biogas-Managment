import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import api from '../../services/api';
import { enqueueOfflineOp } from '../../services/offlineSync';
import { useLanguage } from '../../context/LanguageContext';
import { Wrench, CheckCircle2, AlertCircle, X, ShieldAlert, Loader2 } from 'lucide-react';

const DEFECT_CATEGORIES = [
  'Low Gas Pressure',
  'Gas Supply Interruption',
  'Pipeline Blockage',
  'Suspected Gas Leakage',
  'Equipment Malfunction',
  'Unusual Odor / Smell',
  'Digester Slurry Overflow',
  'Dome / Structural Crack',
  'Other Technical Issue'
];

const URGENCY_LEVELS = ['Low', 'Medium', 'High', 'Emergency / Critical'];

const PlantBreakdownModal = ({ isOpen, onClose, onBreakdownReported, initialPlantId }) => {
  const { t } = useLanguage();
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [submittedData, setSubmittedData] = useState(null);
  const [error, setError] = useState('');
  const [plants, setPlants] = useState([]);
  const [loadingPlants, setLoadingPlants] = useState(false);

  const [formData, setFormData] = useState({
    biogasPlantId: initialPlantId || '',
    issueCategory: 'Low Gas Pressure',
    urgency: 'Medium',
    description: '',
    photoUrl: ''
  });

  // Handle escape key & scroll locking
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.body.style.overflow = 'unset';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  // Fetch accessible plants on modal open
  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;
    const fetchPlants = async () => {
      try {
        setLoadingPlants(true);
        setError('');
        const res = await api.get('/plants');
        if (isMounted && res.data.success) {
          const fetchedPlants = res.data.data || [];
          setPlants(fetchedPlants);

          // If initialPlantId passed, preselect it; otherwise if only 1 plant, auto-select it
          if (initialPlantId) {
            setFormData((prev) => ({ ...prev, biogasPlantId: initialPlantId }));
          } else if (fetchedPlants.length === 1) {
            setFormData((prev) => ({ ...prev, biogasPlantId: fetchedPlants[0]._id }));
          }
        }
      } catch (err) {
        if (isMounted) {
          setError(err.response?.data?.message || 'Failed to load accessible biogas plants.');
        }
      } finally {
        if (isMounted) setLoadingPlants(false);
      }
    };

    fetchPlants();

    return () => {
      isMounted = false;
    };
  }, [isOpen, initialPlantId]);

  if (!isOpen) return null;
  if (typeof document === 'undefined') return null;

  const isEmergencyEscalation =
    formData.urgency === 'Emergency / Critical' ||
    formData.issueCategory === 'Suspected Gas Leakage' ||
    formData.issueCategory === 'Dome / Structural Crack';

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.biogasPlantId) {
      setError('Biogas Plant selection is mandatory. Please choose a plant.');
      return;
    }

    const trimmedDesc = formData.description.trim();
    if (!trimmedDesc) {
      setError('Problem description is mandatory.');
      return;
    }

    if (trimmedDesc.length < 10) {
      setError('Problem description must be at least 10 characters long.');
      return;
    }

    if (trimmedDesc.length > 2000) {
      setError('Problem description cannot exceed 2000 characters.');
      return;
    }

    try {
      setSubmitting(true);
      setError('');

      if (!navigator.onLine) {
        await enqueueOfflineOp('PlantBreakdownReport', 'CREATE', formData);
        setSuccess(true);
        setSubmittedData({ ...formData, reportNumber: 'PENDING-OFFLINE' });
        setTimeout(() => {
          setSuccess(false);
          onClose();
          if (onBreakdownReported) onBreakdownReported(formData);
        }, 1800);
        return;
      }

      const res = await api.post('/breakdowns', formData);
      if (res.data.success) {
        setSuccess(true);
        setSubmittedData(res.data.data);
        setTimeout(() => {
          setSuccess(false);
          onClose();
          if (onBreakdownReported) onBreakdownReported(res.data.data);
        }, 2000);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to submit breakdown report.');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] overflow-y-auto bg-slate-950/80 backdrop-blur-sm p-3 sm:p-6 flex flex-col"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-200 flex flex-col max-h-[calc(100vh-2rem)] sm:max-h-[min(90vh,680px)] overflow-hidden m-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-amber-600 to-orange-700 p-4 sm:p-5 text-white flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center flex-shrink-0">
              <Wrench className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="text-sm font-bold tracking-wide">
                {t('breakdownTitle', 'Report Technical Breakdown / Defect')}
              </h3>
              <p className="text-[11px] text-amber-100">
                {t('breakdownDesc', 'Log plant defect, pressure drop, sensor anomaly, or emergency hazard')}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition-colors flex-shrink-0"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {success ? (
          <div className="p-8 text-center space-y-4">
            <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <div>
              <h4 className="text-base font-bold text-slate-900">
                {t('breakdownReported', 'Breakdown Report Logged!')}
              </h4>
              {submittedData?.reportNumber && (
                <p className="text-xs font-mono font-semibold text-amber-700 mt-1">
                  Ticket #{submittedData.reportNumber}
                </p>
              )}
            </div>
            <p className="text-xs text-slate-500 max-w-xs mx-auto">
              {isEmergencyEscalation
                ? 'CRITICAL EMERGENCY TRIGGERED: Village response team and maintenance dispatch notified.'
                : t('breakdownReportedDesc', 'A maintenance technician has been assigned for field inspection.')}
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto flex-1 min-h-0">
            {error && (
              <div className="p-3 bg-rose-50 text-rose-700 text-xs rounded-xl border border-rose-200 font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Biogas Plant Selection (Mandatory) */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('biogasPlant', 'Biogas Plant')} <span className="text-rose-500">*</span>
              </label>
              {loadingPlants ? (
                <div className="flex items-center gap-2 text-xs text-slate-500 py-2">
                  <Loader2 className="w-4 h-4 animate-spin text-amber-600" />
                  <span>Loading accessible plants...</span>
                </div>
              ) : (
                <select
                  value={formData.biogasPlantId}
                  onChange={(e) => setFormData({ ...formData, biogasPlantId: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 font-medium"
                  required
                >
                  <option value="">-- Select Biogas Plant (Mandatory) --</option>
                  {plants.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.plantName} ({p.plantCode}) {p.village?.name ? `— ${p.village.name}` : ''}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Defect Category */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('issueCategory', 'Defect Category')} <span className="text-rose-500">*</span>
              </label>
              <select
                value={formData.issueCategory}
                onChange={(e) => setFormData({ ...formData, issueCategory: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 font-medium"
              >
                {DEFECT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {/* Urgency Level */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('urgencyLevel', 'Urgency Level')} <span className="text-rose-500">*</span>
              </label>
              <div className="grid grid-cols-4 gap-2 text-xs">
                {URGENCY_LEVELS.map((lvl) => (
                  <button
                    type="button"
                    key={lvl}
                    onClick={() => setFormData({ ...formData, urgency: lvl })}
                    className={`py-2 rounded-xl border text-center font-bold text-[11px] transition-all ${
                      formData.urgency === lvl
                        ? lvl.includes('Emergency')
                          ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                          : 'bg-amber-600 text-white border-amber-600 shadow-sm'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            {/* Emergency Escalation Notice */}
            {isEmergencyEscalation && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-[11px] flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Emergency Safety Protocol Escalation</p>
                  <p className="text-rose-700 mt-0.5">
                    Submitting this report will automatically trigger an Emergency Incident declaration, alert village consumers, and temporarily place the plant under maintenance.
                  </p>
                </div>
              </div>
            )}

            {/* Problem Description */}
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="text-xs font-bold text-slate-700">
                  {t('defectDescription', 'Problem Description')} <span className="text-rose-500">*</span>
                </label>
                <span
                  className={`text-[10px] font-medium ${
                    formData.description.length > 2000
                      ? 'text-rose-600 font-bold'
                      : formData.description.length < 10
                      ? 'text-amber-600'
                      : 'text-slate-400'
                  }`}
                >
                  {formData.description.length} / 2000 chars (min 10)
                </span>
              </div>
              <textarea
                rows={3}
                maxLength={2000}
                placeholder={t(
                  'defectPlaceholder',
                  'Explain the defect in detail, affected connections, valve status, or unusual sounds/odors (minimum 10 characters)...'
                )}
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-amber-500 font-medium"
                required
              />
            </div>

            {/* Action Buttons */}
            <div className="pt-2 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors"
              >
                {t('cancel', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-md shadow-amber-600/30 flex items-center gap-2 transition-colors disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Submitting...</span>
                  </>
                ) : (
                  <>
                    <Wrench className="w-4 h-4" />
                    <span>{t('reportIssue', 'Submit Breakdown Report')}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
};

export default PlantBreakdownModal;
