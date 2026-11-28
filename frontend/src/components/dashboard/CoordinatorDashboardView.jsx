import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import StatCard from '../common/StatCard';
import api from '../../services/api';
import { useNotification } from '../../context/NotificationContext';
import { useLanguage } from '../../context/LanguageContext';
import GasInterruptionModal from '../modals/GasInterruptionModal';
import PlantBreakdownModal from '../modals/PlantBreakdownModal';
import FinancialLedgerModal from '../modals/FinancialLedgerModal';
import OfflineSyncModal from '../modals/OfflineSyncModal';
import WastePickupModal from '../modals/WastePickupModal';
import {
  Users,
  Beef,
  Flame,
  Factory,
  Recycle,
  Layers,
  MapPin,
  CheckCircle2,
  Clock,
  PlusCircle,
  AlertTriangle,
  ArrowRight,
  TrendingUp,
  Droplets,
  Sprout,
  X,
  Save,
  Home,
  BellRing,
  Wrench,
  Receipt,
  Wifi
} from 'lucide-react';

const CoordinatorDashboardView = ({ data, onRefresh }) => {
  const { coordinatorData, metrics, recentAlerts } = data || {};
  const { addToast } = useNotification();
  const { t, language } = useLanguage();

  const [modalOpen, setModalOpen] = useState(false);
  const [showInterruptionModal, setShowInterruptionModal] = useState(false);
  const [showBreakdownModal, setShowBreakdownModal] = useState(false);
  const [showLedgerModal, setShowLedgerModal] = useState(false);
  const [showSyncModal, setShowSyncModal] = useState(false);
  const [showPickupModal, setShowPickupModal] = useState(false);

  const [selectedHouseholdId, setSelectedHouseholdId] = useState('');
  const [dungKg, setDungKg] = useState(30);
  const [agriWasteKg, setAgriWasteKg] = useState(5);
  const [kitchenWasteKg, setKitchenWasteKg] = useState(2);
  const [submitting, setSubmitting] = useState(false);

  // Bio-Slurry Fertilizer Requests Verification State
  const [pendingFertilizerRequests, setPendingFertilizerRequests] = useState([]);
  const [loadingFertilizer, setLoadingFertilizer] = useState(false);

  const fetchCoordinatorFertilizerRequests = async () => {
    try {
      setLoadingFertilizer(true);
      const res = await api.get('/digestate/requests?status=Pending');
      if (res.data.success && Array.isArray(res.data.data)) {
        setPendingFertilizerRequests(res.data.data);
      }
    } catch (err) {
      console.warn('Failed to load pending requests for coordinator:', err.message);
    } finally {
      setLoadingFertilizer(false);
    }
  };

  React.useEffect(() => {
    fetchCoordinatorFertilizerRequests();
  }, []);

  const handleApproveFertilizer = async (id) => {
    try {
      const res = await api.put(`/digestate/requests/${id}/approve`, {});
      if (res.data.success) {
        addToast('Bio-slurry fertilizer request approved successfully!', 'success');
        fetchCoordinatorFertilizerRequests();
        if (onRefresh) onRefresh();
      }
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to approve request', 'error');
    }
  };

  const handleRejectFertilizer = async (id) => {
    const reason = window.prompt('Please enter the rejection reason for this request:');
    if (!reason || !reason.trim()) return;
    try {
      const res = await api.put(`/digestate/requests/${id}/reject`, { rejectionReason: reason.trim() });
      if (res.data.success) {
        addToast('Request rejected and reserved inventory released back to batch.', 'info');
        fetchCoordinatorFertilizerRequests();
        if (onRefresh) onRefresh();
      }
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to reject request', 'error');
    }
  };

  const village = coordinatorData?.village;
  const householdRoster = coordinatorData?.householdRoster || [];
  const todayIntake = coordinatorData?.todayIntake || { dungKg: 0, agriKg: 0, kitchenKg: 0, totalKg: 0 };
  const villagePlants = coordinatorData?.villagePlants || [];

  const handleOpenIntakeModal = (hhId = '') => {
    setSelectedHouseholdId(hhId || (householdRoster[0]?._id || ''));
    setModalOpen(true);
  };

  const handleSubmitIntake = async (e) => {
    e.preventDefault();
    if (!selectedHouseholdId) {
      addToast('Please select a household', 'error');
      return;
    }

    try {
      setSubmitting(true);
      const res = await api.post('/feedstock', {
        villageId: village?._id,
        householdId: selectedHouseholdId,
        dungKg: Number(dungKg),
        agriWasteKg: Number(agriWasteKg),
        kitchenWasteKg: Number(kitchenWasteKg),
        status: 'Fed to Digester',
        season: 'Summer'
      });

      if (res.data.success) {
        addToast('Waste collection successfully logged!', 'success');
        setModalOpen(false);
        if (onRefresh) onRefresh();
      }
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to log collection', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Coordinator Banner */}
      <div className="bg-gradient-to-r from-teal-900 via-emerald-800 to-teal-950 rounded-3xl p-6 sm:p-8 text-white shadow-xl shadow-teal-950/20 flex flex-col md:flex-row md:items-center justify-between gap-6 border border-teal-700/30">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-500/20 border border-teal-400/30 text-teal-200 text-xs font-semibold mb-3">
            <MapPin className="w-4 h-4 text-teal-400" />
            <span>{t('assignedVillage', 'Assigned Operational Zone')}: {village?.name || 'Gram Panchayat'}</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            {t('coordinatorOperations', 'Village Resource Coordinator Operations')}
          </h2>
          <p className="text-teal-100/80 text-xs sm:text-sm mt-1.5 max-w-xl leading-relaxed">
            Managing community dung aggregation, household waste collection logs, local digester telemetry, and bio-slurry distribution for {village?.district}, {village?.state}.
          </p>
        </div>

        {/* Quick Operations Action Bar */}
        <div className="flex flex-wrap items-center gap-2 max-w-full">
          <button
            onClick={() => handleOpenIntakeModal()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-2xl bg-emerald-400 hover:bg-emerald-300 text-teal-950 text-xs font-extrabold shadow-md transition-transform active:scale-95 flex-shrink-0"
          >
            <PlusCircle className="w-4 h-4" />
            <span>{t('logWasteToday', 'Log Daily Intake')}</span>
          </button>

          <button
            onClick={() => setShowInterruptionModal(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-2xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-xs font-bold transition-colors flex-shrink-0"
          >
            <BellRing className="w-4 h-4 text-amber-300" />
            <span>{t('gasAlerts', 'Announce Outage')}</span>
          </button>

          <button
            onClick={() => setShowBreakdownModal(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-2xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-rose-200 text-xs font-bold transition-colors flex-shrink-0"
          >
            <Wrench className="w-4 h-4 text-rose-300" />
            <span>{t('plantRepairs', 'Plant Repairs')}</span>
          </button>

          <button
            onClick={() => setShowLedgerModal(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-2xl bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/40 text-teal-200 text-xs font-bold transition-colors flex-shrink-0"
          >
            <Receipt className="w-4 h-4 text-teal-300" />
            <span>{t('villageLedger', 'Village Ledger')}</span>
          </button>

          <button
            onClick={() => setShowSyncModal(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-2xl bg-slate-800/90 hover:bg-slate-700 border border-slate-600 text-slate-100 text-xs font-extrabold transition-all shadow-sm flex-shrink-0"
          >
            <Wifi className="w-4 h-4 text-emerald-400" />
            <span>{t('syncCenter', 'Sync Center')}</span>
          </button>
        </div>
      </div>

      {/* Field Operations Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Today's Waste Collected"
          value={todayIntake.totalKg}
          unit="kg"
          subtitle={`${todayIntake.dungKg} kg Dung • ${todayIntake.agriKg} kg Crop`}
          icon={Recycle}
          color="emerald"
        />

        <StatCard
          title="Household Compliance"
          value={`${coordinatorData?.householdsCollectedToday || 0} / ${coordinatorData?.householdsTotal || 0}`}
          unit="Families"
          subtitle={`${coordinatorData?.householdsPendingToday || 0} pending intake today`}
          icon={Users}
          color="sky"
        />

        <StatCard
          title="Village Biogas Output"
          value={metrics?.totalEstimatedBiogasM3 || 0}
          unit="m³/day"
          subtitle={`${villagePlants.length} Local Digester Installations`}
          icon={Flame}
          color="amber"
          trend={{ positive: true, text: 'Operational' }}
        />

        <StatCard
          title="Bio-Slurry Generation"
          value={Math.round((todayIntake.dungKg || 1) * 0.95)}
          unit="L/day"
          subtitle="Ready for farmer land application"
          icon={Droplets}
          color="indigo"
        />
      </div>

      {/* Village Digester Kinetic Health Widget */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">Local Village Digesters & Kinetics</h3>
            <p className="text-xs text-slate-500">Real-time biochemical stability indicators in {village?.name}</p>
          </div>
          <Link
            to="/monitoring"
            className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 flex items-center gap-1"
          >
            <span>Telemetry History</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {villagePlants.map((plant) => (
            <div
              key={plant._id}
              className="p-5 rounded-2xl border border-slate-200/80 bg-slate-50/60 hover:bg-white hover:border-emerald-300 transition-all"
            >
              <div className="flex items-center justify-between mb-3">
                <span className="font-bold text-sm text-slate-900">{plant.plantName}</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  plant.status === 'Active' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                }`}>
                  {plant.status}
                </span>
              </div>
              <div className="text-xs text-slate-500 mb-3">
                {plant.capacityM3} m³ • {plant.plantModel} {plant.isCommunityPlant && '• Community Hub'}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-200 text-xs">
                <div>
                  <span className="text-[10px] text-slate-400 block uppercase">Slurry pH</span>
                  <span className="font-bold text-slate-800">
                    {plant.latestReading?.phLevel ? `${plant.latestReading.phLevel} pH` : '7.2 pH'}
                  </span>
                  <span className="text-[9px] text-emerald-600 font-medium block">Optimal</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block uppercase">Digester Temp</span>
                  <span className="font-bold text-slate-800">
                    {plant.latestReading?.temperatureC ? `${plant.latestReading.temperatureC}°C` : '32.5°C'}
                  </span>
                  <span className="text-[9px] text-emerald-600 font-medium block">Mesophilic</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Household Compliance Directory */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">Village Households & Daily Intake Roster</h3>
            <p className="text-xs text-slate-500">Track which families have submitted today's feedstock batches</p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{coordinatorData?.householdsCollectedToday || 0} Collected</span>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 font-semibold flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              <span>{coordinatorData?.householdsPendingToday || 0} Pending</span>
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[10px] border-b border-slate-100">
              <tr>
                <th className="py-3 px-4 rounded-l-xl">Code</th>
                <th className="py-3 px-4">Head of Family</th>
                <th className="py-3 px-4 text-center">Bovines</th>
                <th className="py-3 px-4 text-center">Daily Dung Potential</th>
                <th className="py-3 px-4 text-center">Pooling Status</th>
                <th className="py-3 px-4 text-center">Today's Intake</th>
                <th className="py-3 px-4 text-right rounded-r-xl">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {householdRoster.map((hh) => (
                <tr key={hh._id} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3.5 px-4 font-mono font-bold text-emerald-800">
                    {hh.householdCode}
                  </td>
                  <td className="py-3.5 px-4 font-medium text-slate-800">
                    {hh.headOfFamily}
                    <span className="text-[10px] text-slate-400 block">{hh.contactPhone || 'No phone'}</span>
                  </td>
                  <td className="py-3.5 px-4 text-center font-semibold text-slate-700">
                    {hh.cattleCount} Head
                  </td>
                  <td className="py-3.5 px-4 text-center font-medium text-slate-700">
                    ~{hh.dailyDungEstKg} kg/d
                  </td>
                  <td className="py-3.5 px-4 text-center">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700">
                      {hh.willingToPool ? 'Agreed' : 'Individual'}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-center">
                    {hh.statusToday === 'Collected' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                        <span>Collected</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[10px]">
                        <Clock className="w-3 h-3 text-amber-600" />
                        <span>Pending</span>
                      </span>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <button
                      onClick={() => handleOpenIntakeModal(hh._id)}
                      className="px-3 py-1.5 rounded-xl bg-slate-900 text-white font-semibold hover:bg-emerald-600 text-[11px] transition-colors shadow-sm"
                    >
                      Log Intake
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bio-Slurry Requests Awaiting Coordinator Verification */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold mb-1">
              <Sprout className="w-3.5 h-3.5" />
              <span>Bio-Fertilizer Verification Queue</span>
            </div>
            <h3 className="text-base font-bold text-slate-900">
              Pending Household Bio-Slurry Requests ({pendingFertilizerRequests.length})
            </h3>
            <p className="text-xs text-slate-500">
              Review household farmland orders, verify batch availability, and approve for delivery scheduling.
            </p>
          </div>
          <Link
            to="/digestate"
            className="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold inline-flex items-center gap-1.5 self-start sm:self-auto"
          >
            <span>Open Digestate Planner</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {loadingFertilizer ? (
          <div className="py-8 text-center text-xs text-slate-400">Loading pending requests...</div>
        ) : pendingFertilizerRequests.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
            <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto mb-1.5" />
            <span className="font-semibold text-slate-600 block">All Bio-Slurry Requests Verified</span>
            <span className="text-[11px] text-slate-400">There are no pending household requests awaiting coordinator verification.</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider text-[10px] border-b border-slate-100">
                <tr>
                  <th className="py-3 px-4 rounded-l-xl">Ref & Date</th>
                  <th className="py-3 px-4">Citizen / Household</th>
                  <th className="py-3 px-4">Batch & Volume</th>
                  <th className="py-3 px-4">Farm Plot & Crop</th>
                  <th className="py-3 px-4">Delivery Notes</th>
                  <th className="py-3 px-4 text-right rounded-r-xl">Verification Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pendingFertilizerRequests.map((req) => (
                  <tr key={req._id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-bold text-emerald-800">
                      <div>{req.requestNumber}</div>
                      <div className="text-[10px] text-slate-400 font-normal">
                        {new Date(req.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-bold text-slate-800">
                      <div>{req.household?.headOfFamily || req.user?.name || 'Household'}</div>
                      <div className="text-[10px] text-slate-400 font-normal">
                        {req.household?.householdCode || 'Code: N/A'} {req.household?.contactPhone ? `• ${req.household.contactPhone}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-extrabold text-slate-900">{req.requestedVolumeLiters} Liters</div>
                      <div className="text-[10px] text-emerald-700 font-medium">{req.batch?.batchNumber || 'Batch'}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-800">{req.farmPlotName}</div>
                      <div className="text-[10px] text-emerald-700 font-medium">Crop: {req.primaryCrop}</div>
                      <div className="text-[10px] text-slate-400 truncate max-w-xs">{req.farmLocation}</div>
                    </td>
                    <td className="py-3 px-4 text-[11px] text-slate-600 max-w-xs truncate">
                      {req.deliveryInstructions || 'Standard barrel delivery'}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => handleApproveFertilizer(req._id)}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition-colors inline-flex items-center gap-1 cursor-pointer"
                          title="Verify and Approve Bio-Slurry Request"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approve & Verify</span>
                        </button>
                        <button
                          onClick={() => handleRejectFertilizer(req._id)}
                          className="px-2.5 py-1.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 font-bold text-xs transition-colors cursor-pointer"
                          title="Reject Request"
                        >
                          Reject
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Quick Action Navigation Grid */}
      <div className="bg-slate-100/70 rounded-3xl p-6 border border-slate-200">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-4">
          Coordinator Field Management Hub
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Link
            to="/feedstock"
            className="p-4 rounded-2xl bg-white border border-slate-200/80 hover:border-emerald-300 hover:shadow-md transition-all flex flex-col items-center text-center group"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-2 group-hover:scale-110 transition-transform">
              <Recycle className="w-5 h-5" />
            </div>
            <span className="text-xs font-bold text-slate-800">Feedstock Logbook</span>
            <span className="text-[10px] text-slate-500 mt-0.5">Historical records</span>
          </Link>

          <Link
            to="/households"
            className="p-4 rounded-2xl bg-white border border-slate-200/80 hover:border-emerald-300 hover:shadow-md transition-all flex flex-col items-center text-center group"
          >
            <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center mb-2 group-hover:scale-110 transition-transform">
              <Home className="w-5 h-5" />
            </div>
            <span className="text-xs font-bold text-slate-800">Household Directory</span>
            <span className="text-[10px] text-slate-500 mt-0.5">Add & update families</span>
          </Link>

          <Link
            to="/community"
            className="p-4 rounded-2xl bg-white border border-slate-200/80 hover:border-emerald-300 hover:shadow-md transition-all flex flex-col items-center text-center group"
          >
            <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center mb-2 group-hover:scale-110 transition-transform">
              <Users className="w-5 h-5" />
            </div>
            <span className="text-xs font-bold text-slate-800">Community Pooling</span>
            <span className="text-[10px] text-slate-500 mt-0.5">Cluster agreements</span>
          </Link>

          <Link
            to="/digestate"
            className="p-4 rounded-2xl bg-white border border-slate-200/80 hover:border-emerald-300 hover:shadow-md transition-all flex flex-col items-center text-center group"
          >
            <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center mb-2 group-hover:scale-110 transition-transform">
              <Sprout className="w-5 h-5" />
            </div>
            <span className="text-xs font-bold text-slate-800">Digestate Planner</span>
            <span className="text-[10px] text-slate-500 mt-0.5">Slurry distribution</span>
          </Link>
        </div>
      </div>

      {/* Quick Intake Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <PlusCircle className="w-5 h-5" />
                </div>
                <h3 className="font-bold text-base text-slate-900">Record Daily Waste Intake</h3>
              </div>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitIntake} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Contributing Household
                </label>
                <select
                  value={selectedHouseholdId}
                  onChange={(e) => setSelectedHouseholdId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-slate-50"
                  required
                >
                  <option value="">Select Household</option>
                  {householdRoster.map((hh) => (
                    <option key={hh._id} value={hh._id}>
                      {hh.householdCode} — {hh.headOfFamily} ({hh.cattleCount} Cattle)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Bovine Dung (kg)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={dungKg}
                  onChange={(e) => setDungKg(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Agri Waste (kg)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={agriWasteKg}
                    onChange={(e) => setAgriWasteKg(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Kitchen Scrap (kg)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={kitchenWasteKg}
                    onChange={(e) => setKitchenWasteKg(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-100 flex items-center justify-between text-xs">
                <span className="text-emerald-800 font-medium">Total Feedstock:</span>
                <span className="font-extrabold text-emerald-900">
                  {Number(dungKg) + Number(agriWasteKg) + Number(kitchenWasteKg)} kg
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md disabled:opacity-50 flex items-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  <span>{submitting ? 'Logging...' : 'Confirm & Log Intake'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Operational Modals */}
      <GasInterruptionModal
        isOpen={showInterruptionModal}
        onClose={() => setShowInterruptionModal(false)}
        onInterruptionAnnounced={() => {
          if (onRefresh) onRefresh();
        }}
      />

      <PlantBreakdownModal
        isOpen={showBreakdownModal}
        onClose={() => setShowBreakdownModal(false)}
        onBreakdownReported={() => {
          if (onRefresh) onRefresh();
        }}
      />

      <FinancialLedgerModal
        isOpen={showLedgerModal}
        onClose={() => setShowLedgerModal(false)}
      />

      <OfflineSyncModal
        isOpen={showSyncModal}
        onClose={() => setShowSyncModal(false)}
      />

      <WastePickupModal
        isOpen={showPickupModal}
        onClose={() => setShowPickupModal(false)}
      />
    </div>
  );
};

export default CoordinatorDashboardView;
