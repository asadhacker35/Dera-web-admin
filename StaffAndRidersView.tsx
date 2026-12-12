import React, {useMemo, useState} from 'react';
import {AlertTriangle, CheckCircle2, MapPin, MessageCircle, Plus, Star, Truck, Users} from 'lucide-react';
import {useAdminData} from '../context/AdminDataContext';
import {formatKarachiTime, formatPkr, getKarachiDateKey, sanitizeId} from '../lib/format';
import type {AttendanceRecord, OrderReview, RiderRecord, StaffMember} from '../types';

export const StaffView: React.FC = () => {
  const {user, staff, attendance, safeSetDoc, safeUpdateDoc, pushToast} = useAdminData();

  const [name, setName] = useState('');
  const [role, setRole] = useState('Waiter');
  const [phone, setPhone] = useState('');
  const [salary, setSalary] = useState('25000');
  const [dateKey, setDateKey] = useState(() => getKarachiDateKey());

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const id = `staff_${sanitizeId(name)}_${Date.now().toString().slice(-4)}`;
    const member: StaffMember = {
      id,
      name: name.trim(),
      role,
      phone: phone.trim(),
      joiningDate: getKarachiDateKey(),
      status: 'active',
      salaryBasePkr: Math.max(0, Number(salary) || 0),
    };
    await safeSetDoc('staff', id, member as unknown as Record<string, unknown>);
    setName('');
    setPhone('');
    pushToast('success', `Added staff member ${member.name}.`);
  };

  const markAttendance = async (member: StaffMember, status: AttendanceRecord['status']) => {
    const id = `${member.id}_${dateKey}`;
    const nowTime = new Date().toLocaleTimeString('en-PK', {timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit'});
    const record: AttendanceRecord = {
      id,
      staffId: member.id,
      staffName: member.name,
      dateKey,
      status,
      clockIn: status === 'present' || status === 'late' || status === 'half_day' ? nowTime : undefined,
      updatedBy: user?.email || 'admin',
    };
    await safeSetDoc('attendance', id, record as unknown as Record<string, unknown>);
    pushToast('success', `${member.name} marked ${status.replace('_', ' ')} for ${dateKey}.`);
  };

  const monthPrefix = dateKey.slice(0, 7);
  const payrollPreview = useMemo(() => {
    return staff.map((s) => {
      const monthRecs = attendance.filter((a) => a.staffId === s.id && a.dateKey.startsWith(monthPrefix));
      const fullDays = monthRecs.filter((a) => a.status === 'present' || a.status === 'late').length;
      const halfDays = monthRecs.filter((a) => a.status === 'half_day').length;
      const absents = monthRecs.filter((a) => a.status === 'absent').length;
      const earnedDays = fullDays + halfDays * 0.5;
      const payable = s.salaryBasePkr > 0 ? Math.round((s.salaryBasePkr / 30) * earnedDays) : 0;
      return {member: s, fullDays, halfDays, absents, payable};
    });
  }, [staff, attendance, monthPrefix]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <form onSubmit={handleAddStaff} className="glass-panel rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-cyan-300" />
            <span>Add Staff Member</span>
          </h3>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Full name"
            className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
            required
          />
          <div className="grid grid-cols-2 gap-2 text-xs">
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white"
            >
              <option>Manager</option>
              <option>Cashier</option>
              <option>Waiter</option>
              <option>Chef / Kitchen</option>
              <option>Helper / Cleaner</option>
            </select>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Phone"
              className="px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white"
            />
          </div>
          <input
            type="number"
            value={salary}
            onChange={(e) => setSalary(e.target.value)}
            placeholder="Monthly base salary PKR"
            className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
          />
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Save Staff Profile</span>
          </button>
        </form>

        <div className="lg:col-span-2 glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white">Daily Attendance Sheet</h3>
            <input
              type="date"
              value={dateKey}
              onChange={(e) => setDateKey(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
            />
          </div>

          {staff.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">No staff members added yet.</p>
          ) : (
            <div className="space-y-2.5">
              {staff.map((member) => {
                const todayRec = attendance.find((a) => a.staffId === member.id && a.dateKey === dateKey);
                return (
                  <div key={member.id} className="clay-card rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold text-white">
                        {member.name} <span className="text-xs font-normal text-slate-400">· {member.role}</span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Status: <strong className="text-cyan-300">{todayRec?.status || 'Unmarked'}</strong>
                        {todayRec?.clockIn ? ` · In ${todayRec.clockIn}` : ''}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(['present', 'late', 'half_day', 'absent', 'leave'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => markAttendance(member, st)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold capitalize cursor-pointer ${
                            todayRec?.status === st
                              ? 'bg-cyan-400 text-slate-950 font-bold'
                              : 'bg-slate-900 border border-slate-700 text-slate-300 hover:text-white'
                          }`}
                        >
                          {st.replace('_', ' ')}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          safeUpdateDoc('staff', member.id, {
                            status: member.status === 'active' ? 'inactive' : 'active',
                          })
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-[11px] text-slate-300 cursor-pointer"
                      >
                        {member.status}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Payroll Estimation from Real Attendance */}
      <div className="glass-panel rounded-2xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-white">Monthly Attendance &amp; Payroll Estimate ({monthPrefix})</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-400 border-b border-slate-800">
                <th className="py-2 pr-3">Staff</th>
                <th className="py-2 pr-3">Role</th>
                <th className="py-2 pr-3 text-right">Base Salary</th>
                <th className="py-2 pr-3 text-right">Full Days</th>
                <th className="py-2 pr-3 text-right">Half Days</th>
                <th className="py-2 pr-3 text-right">Absents</th>
                <th className="py-2 text-right">Calculated Earned Pay</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {payrollPreview.map((p) => (
                <tr key={p.member.id}>
                  <td className="py-2.5 pr-3 font-semibold text-white">{p.member.name}</td>
                  <td className="py-2.5 pr-3 text-slate-300">{p.member.role}</td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-300">
                    {formatPkr(p.member.salaryBasePkr)}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-emerald-300">{p.fullDays}</td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-amber-300">{p.halfDays}</td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-rose-300">{p.absents}</td>
                  <td className="py-2.5 text-right font-mono tabular-nums font-bold text-cyan-300">
                    {formatPkr(p.payable)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const RidersView: React.FC = () => {
  const {user, riders, riderAssignments, riderSOS, reviews, settings, safeSetDoc, safeUpdateDoc, pushToast} = useAdminData();
  const [rName, setRName] = useState('');
  const [rPhone, setRPhone] = useState('');
  const [rPlate, setRPlate] = useState('');
  const [rEmail, setREmail] = useState('');
  const [expandedRiderReviewsId, setExpandedRiderReviewsId] = useState<string | null>(null);

  const handleAddRider = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rName.trim() || !rPhone.trim()) return;
    const id = `rider_${sanitizeId(rPhone)}`;
    const nowIso = new Date().toISOString();
    const rider: RiderRecord = {
      id,
      email: rEmail.trim() || undefined,
      name: rName.trim(),
      phone: rPhone.trim(),
      vehicleType: 'Bike',
      plateNumber: rPlate.trim(),
      status: 'approved',
      isOnline: false,
      totalDeliveries: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await safeSetDoc('riders', id, rider as unknown as Record<string, unknown>);
    setRName('');
    setRPhone('');
    setRPlate('');
    setREmail('');
    pushToast('success', `Rider ${rider.name} registered and approved.`);
  };

  const riderMetrics = useMemo(() => {
    return riders.map((r) => {
      const assigned = riderAssignments.filter((a) => a.riderId === r.id);
      const delivered = assigned.filter((a) => a.status === 'delivered');
      const riderRevs: OrderReview[] = reviews.filter(
        (rev) =>
          typeof rev.riderRating === 'number' &&
          rev.riderRating > 0 &&
          (rev.riderId === r.id ||
            (rev.riderName && rev.riderName.trim().toLowerCase() === r.name.trim().toLowerCase())),
      );
      const avgRating =
        riderRevs.length > 0
          ? Math.round((riderRevs.reduce((s, rev) => s + (rev.riderRating || 0), 0) / riderRevs.length) * 10) / 10
          : 0;
      return {
        rider: r,
        totalAssigned: assigned.length,
        deliveredCount: delivered.length,
        riderReviews: riderRevs,
        reviewCount: riderRevs.length,
        avgRating,
      };
    });
  }, [riders, riderAssignments, reviews]);

  const totalRiderReviews = useMemo(
    () => reviews.filter((rev) => typeof rev.riderRating === 'number' && rev.riderRating > 0).length,
    [reviews],
  );

  return (
    <div className="space-y-6">
      {/* Rider Status & Customer Review Summary */}
      <div className="glass-panel rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
              <span>Rider Status &amp; Customer Reviews</span>
            </h3>
            <p className="text-[11px] text-slate-400">
              Live online status, completed deliveries, and customer ratings submitted after delivery ({totalRiderReviews} rider review(s) total).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-3 py-1 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 font-semibold">
              Online: {riders.filter((r) => r.isOnline).length}/{riders.length}
            </span>
            <span className="px-3 py-1 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-200 font-semibold">
              Rider Reviews: {totalRiderReviews}
            </span>
          </div>
        </div>

        {riderMetrics.length === 0 ? (
          <p className="text-xs text-slate-400">Add or approve riders below to track live status &amp; customer reviews.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {riderMetrics.map(({rider, deliveredCount, reviewCount, avgRating}) => (
              <div key={rider.id} className="clay-card rounded-2xl p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="font-bold text-white flex items-center gap-2 truncate">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        rider.isOnline ? 'bg-emerald-400' : 'bg-slate-600'
                      }`}
                    />
                    <span className="truncate">{rider.name}</span>
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {rider.isOnline ? 'Online' : 'Offline'} · {deliveredCount} delivered
                  </div>
                </div>
                <div className="text-right shrink-0">
                  {reviewCount > 0 ? (
                    <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-200 font-bold tabular-nums">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      <span>{avgRating}</span>
                      <span className="text-[10px] text-amber-300/80">({reviewCount})</span>
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-500">0 reviews</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Rider SOS Alerts */}
      {riderSOS.length > 0 && (
        <div className="glass-panel rounded-2xl p-5 space-y-3 border border-rose-500/40">
          <h3 className="text-sm font-bold text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" />
            <span>Rider SOS Alerts ({riderSOS.length})</span>
          </h3>
          <div className="space-y-2">
            {riderSOS.map((sos) => (
              <div key={sos.id} className="clay-card rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="space-y-0.5">
                  <div className="font-bold text-white">
                    {sos.riderName} ({sos.riderPhone || '—'}) · {sos.reason}
                  </div>
                  <div className="text-slate-400">
                    {sos.message || ''} · {formatKarachiTime(sos.createdAt)} · Status: {sos.status}
                    {sos.resolvedReason ? ` · Resolved note: ${sos.resolvedReason}` : ''}
                  </div>
                  {sos.lat !== undefined && sos.lng !== undefined && (
                    <a
                      href={`https://maps.google.com/?q=${sos.lat},${sos.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-rose-300 hover:underline"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>
                        SOS Pin: {sos.lat.toFixed(5)}, {sos.lng.toFixed(5)}
                      </span>
                    </a>
                  )}
                </div>
                <div className="flex gap-2">
                  {sos.status === 'open' && (
                    <button
                      type="button"
                      onClick={() =>
                        safeUpdateDoc('riderSOS', sos.id, {
                          status: 'acknowledged',
                          updatedAt: new Date().toISOString(),
                        })
                      }
                      className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-bold cursor-pointer"
                    >
                      Acknowledge
                    </button>
                  )}
                  {sos.status !== 'resolved' && (
                    <button
                      type="button"
                      onClick={() =>
                        safeUpdateDoc('riderSOS', sos.id, {
                          status: 'resolved',
                          resolvedBy: user?.email || 'admin',
                          updatedAt: new Date().toISOString(),
                        })
                      }
                      className="px-3 py-1.5 rounded-lg bg-emerald-400 text-slate-950 font-bold cursor-pointer"
                    >
                      Resolve
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Register / Approve Rider & Live Fleet */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="space-y-4">
          <form onSubmit={handleAddRider} className="glass-panel rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Truck className="w-4 h-4 text-cyan-300" />
              <span>Register Rider</span>
            </h3>
            <p className="text-[11px] text-slate-400">
              Riders who sign in via the Rider Android App (com.shanwari.rider) appear automatically as Pending for one-click approval.
            </p>
            <input
              type="text"
              value={rName}
              onChange={(e) => setRName(e.target.value)}
              placeholder="Rider name"
              className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              required
            />
            <input
              type="tel"
              value={rPhone}
              onChange={(e) => setRPhone(e.target.value)}
              placeholder="Phone (03XXXXXXXXX)"
              className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              required
            />
            <input
              type="email"
              value={rEmail}
              onChange={(e) => setREmail(e.target.value)}
              placeholder="Google Email (optional)"
              className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
            />
            <input
              type="text"
              value={rPlate}
              onChange={(e) => setRPlate(e.target.value)}
              placeholder="Bike / Plate number"
              className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs cursor-pointer"
            >
              Add &amp; Approve Rider
            </button>
          </form>

          <div className="glass-panel rounded-2xl p-4 space-y-2 text-xs">
            <div className="font-bold text-white">Rider App Policy Controls</div>
            <label className="flex items-center justify-between gap-2 text-slate-300 cursor-pointer">
              <span>Allow Rider Accept / Decline Step</span>
              <input
                type="checkbox"
                checked={Boolean(settings.riderCanAcceptDecline)}
                onChange={(e) =>
                  void safeSetDoc('restaurantSettings', 'default', {
                    name: settings.name,
                    riderCanAcceptDecline: e.target.checked,
                    updatedAt: new Date().toISOString(),
                  })
                }
                className="w-4 h-4 accent-cyan-400"
              />
            </label>
          </div>
        </div>

        <div className="lg:col-span-2 glass-panel rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">Riders, Approval &amp; Last Known Location</h3>
          {riderMetrics.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">No riders registered yet. Riders signing in via the Rider APK or added here appear automatically.</p>
          ) : (
            <div className="space-y-2.5">
              {riderMetrics.map(({rider, totalAssigned, deliveredCount, riderReviews, reviewCount, avgRating}) => {
                const isRevOpen = expandedRiderReviewsId === rider.id;
                return (
                  <div key={rider.id} className="clay-card rounded-2xl p-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="font-bold text-sm text-white flex flex-wrap items-center gap-2">
                          <span>{rider.name}</span>
                          <span className="font-mono text-cyan-300">{rider.phone}</span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                              rider.status === 'approved'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : rider.status === 'pending'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {rider.status}
                          </span>
                          {reviewCount > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-200 text-[11px] font-bold tabular-nums">
                              <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                              <span>{avgRating} ({reviewCount} reviews)</span>
                            </span>
                          )}
                        </div>
                        <div className="text-slate-400">
                          {rider.vehicleType || 'Bike'} · Plate: {rider.plateNumber || '—'} · Assigned: {totalAssigned} · Delivered: {deliveredCount} · Last seen:{' '}
                          {formatKarachiTime(rider.lastSeenAt)}
                        </div>
                        {rider.lastLat !== undefined && rider.lastLng !== undefined && (
                          <a
                            href={`https://maps.google.com/?q=${rider.lastLat},${rider.lastLng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            <span>
                              Pin: {rider.lastLat.toFixed(5)}, {rider.lastLng.toFixed(5)}
                              {rider.locationAccuracyMeters !== undefined ? ` (±${Math.round(rider.locationAccuracyMeters)}m)` : ''}
                            </span>
                          </a>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span className={rider.isOnline ? 'text-emerald-400 font-bold' : 'text-slate-500 font-semibold'}>
                          {rider.isOnline ? 'Online' : 'Offline'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setExpandedRiderReviewsId(isRevOpen ? null : rider.id)}
                          className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer inline-flex items-center gap-1 ${
                            isRevOpen
                              ? 'bg-amber-400 text-slate-950 border-amber-400'
                              : 'bg-slate-900 border-slate-700 text-amber-200 hover:border-amber-400/50'
                          }`}
                        >
                          <Star className="w-3.5 h-3.5" />
                          <span>Reviews ({reviewCount})</span>
                        </button>
                        {rider.status !== 'approved' && (
                          <button
                            type="button"
                            onClick={() =>
                              safeUpdateDoc('riders', rider.id, {
                                status: 'approved',
                                updatedAt: new Date().toISOString(),
                              })
                            }
                            className="px-3 py-1.5 rounded-lg bg-emerald-400 text-slate-950 font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Approve</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            safeUpdateDoc('riders', rider.id, {
                              status: rider.status === 'suspended' ? 'approved' : 'suspended',
                              updatedAt: new Date().toISOString(),
                            })
                          }
                          className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 cursor-pointer"
                        >
                          {rider.status === 'suspended' ? 'Reinstate' : 'Suspend'}
                        </button>
                      </div>
                    </div>

                    {isRevOpen && (
                      <div className="border-t border-slate-800/80 pt-3 space-y-2">
                        {riderReviews.length === 0 ? (
                          <p className="text-slate-400 text-[11px]">No customer reviews received for {rider.name} yet.</p>
                        ) : (
                          riderReviews.map((rev) => (
                            <div
                              key={rev.id}
                              className="rounded-xl bg-slate-950/75 border border-slate-800 p-3 space-y-1"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="font-bold text-white flex items-center gap-2">
                                  <span>{rev.customerName || 'Customer'}</span>
                                  <span className="font-mono text-[11px] text-cyan-300">#{rev.orderNumber}</span>
                                  {rev.viaWhatsApp && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px]">
                                      <MessageCircle className="w-2.5 h-2.5" />
                                      <span>WhatsApp</span>
                                    </span>
                                  )}
                                </div>
                                <div className="text-amber-300 font-bold tabular-nums">
                                  {'★'.repeat(rev.riderRating || 0)}
                                  {'☆'.repeat(Math.max(0, 5 - (rev.riderRating || 0)))} ({rev.riderRating}/5)
                                </div>
                              </div>
                              {rev.riderTags && rev.riderTags.length > 0 && (
                                <div className="flex flex-wrap gap-1 pt-0.5">
                                  {rev.riderTags.map((tg) => (
                                    <span
                                      key={tg}
                                      className="px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-200 text-[10px] font-semibold"
                                    >
                                      {tg}
                                    </span>
                                  ))}
                                </div>
                              )}
                              {rev.riderComment && (
                                <p className="text-slate-300 leading-relaxed">{rev.riderComment}</p>
                              )}
                              <div className="text-[10px] text-slate-500">{formatKarachiTime(rev.createdAt)}</div>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Rider Assignment History */}
      <div className="glass-panel rounded-2xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-white">Rider Delivery Assignments ({riderAssignments.length})</h3>
        {riderAssignments.length === 0 ? (
          <p className="text-xs text-slate-400">No delivery assignments yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-400 border-b border-slate-800">
                  <th className="py-2 pr-3">Order #</th>
                  <th className="py-2 pr-3">Rider</th>
                  <th className="py-2 pr-3">Customer / Address</th>
                  <th className="py-2 pr-3">Status &amp; Notes</th>
                  <th className="py-2 text-right">COD Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {riderAssignments.slice(0, 20).map((a) => (
                  <tr key={a.id}>
                    <td className="py-2.5 pr-3 font-mono text-white">{a.orderNumber}</td>
                    <td className="py-2.5 pr-3 text-slate-200">
                      {a.riderName} ({a.riderPhone})
                    </td>
                    <td className="py-2.5 pr-3 text-slate-400">
                      {a.customerPhone} · {a.deliveryAddress}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className="text-cyan-300 font-semibold">{a.status}</span>
                      {(a.failureReason || a.declineReason || a.cashMismatchNote) && (
                        <div className="text-[11px] text-amber-300">
                          {a.failureReason || a.declineReason || a.cashMismatchNote}
                        </div>
                      )}
                      {a.collectedCashPkr !== undefined && (
                        <div className="text-[11px] text-emerald-300">Collected: {formatPkr(a.collectedCashPkr)}</div>
                      )}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-white">{formatPkr(a.totalPkr)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
