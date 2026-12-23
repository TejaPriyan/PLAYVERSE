'use client';

import React, { useState } from 'react';
import { Activity, AlertTriangle, Lock, RefreshCw, ShieldAlert } from 'lucide-react';
import type { AbuseReport, PublicRoomListing, ServerMetricsSnapshot } from '@playverse/shared-types';
import { apiFetch } from '@/lib/api';

export default function AdminDashboardPage() {
  const [passcode, setPasscode] = useState('');
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<ServerMetricsSnapshot | null>(null);
  const [reports, setReports] = useState<AbuseReport[]>([]);
  const [publicRooms, setPublicRooms] = useState<PublicRoomListing[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const loadOverview = async (tok: string) => {
    const res = await apiFetch<{
      metrics: ServerMetricsSnapshot;
      reports: AbuseReport[];
      publicRooms: PublicRoomListing[];
    }>('/api/admin/overview', {
      headers: { 'X-Admin-Token': tok },
    });
    setMetrics(res.metrics);
    setReports(res.reports || []);
    setPublicRooms(res.publicRooms || []);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const loginRes = await apiFetch<{ adminToken: string }>('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ passcode }),
      });
      setAdminToken(loginRes.adminToken);
      await loadOverview(loginRes.adminToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin authorization failed.');
    } finally {
      setLoading(false);
    }
  };

  const resolveReport = async (reportId: string, actionType: 'dismissed' | 'warn' | 'mute') => {
    if (!adminToken) return;
    try {
      await apiFetch(`/api/admin/reports/${reportId}/moderate`, {
        method: 'POST',
        headers: { 'X-Admin-Token': adminToken },
        body: JSON.stringify({
          status: actionType === 'dismissed' ? 'dismissed' : 'resolved',
          actionType,
          notes: 'Reviewed via Admin Console',
        }),
      });
      await loadOverview(adminToken);
    } catch {
      // ignore
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-white flex items-center gap-2.5">
            <Activity className="w-7 h-7 text-cyan-400" />
            Server Observability &amp; Moderation Console
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Protected operational telemetry: real-time tick latencies, room lifecycles, join error
            diagnostics, and moderation queue.
          </p>
        </div>

        {metrics && adminToken && (
          <button
            type="button"
            onClick={() => void loadOverview(adminToken)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cosmos-800 hover:bg-cosmos-700 text-xs font-bold text-cyan-300 border border-cyan-500/35"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Telemetry
          </button>
        )}
      </div>

      {!metrics ? (
        <form
          onSubmit={handleLogin}
          className="max-w-md rounded-3xl bg-cosmos-900 border border-white/15 p-6 space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Lock className="w-4 h-4 text-violet-400" />
            Enter Server Admin Passcode
          </div>
          <p className="text-xs text-slate-400">
            Protected by timing-safe server passcode verification (<code>ADMIN_PASSCODE</code>).
          </p>
          <input
            type="password"
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder="Admin passcode..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-cosmos-950 border border-white/15 text-xs text-white font-mono"
          />
          {error && <div className="text-xs text-rose-300">{error}</div>}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-bold text-white"
          >
            {loading ? 'Verifying...' : 'Unlock Telemetry'}
          </button>
        </form>
      ) : (
        <div className="space-y-6">
          {/* KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
            <div className="p-4 rounded-2xl bg-cosmos-900 border border-white/10">
              <div className="text-[11px] text-slate-400">Active Rooms</div>
              <div className="text-2xl font-mono font-black text-cyan-300">
                {metrics.activeRooms}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-cosmos-900 border border-white/10">
              <div className="text-[11px] text-slate-400">Connected Sockets</div>
              <div className="text-2xl font-mono font-black text-emerald-400">
                {metrics.activeConnections}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-cosmos-900 border border-white/10">
              <div className="text-[11px] text-slate-400">Msg Rate / sec</div>
              <div className="text-2xl font-mono font-black text-violet-300">
                {metrics.messageRatePerSec}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-cosmos-900 border border-white/10">
              <div className="text-[11px] text-slate-400">p50 / p95 Tick</div>
              <div className="text-lg font-mono font-black text-white">
                {metrics.tickDurationMsP50}ms / {metrics.tickDurationMsP95}ms
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-cosmos-900 border border-white/10">
              <div className="text-[11px] text-slate-400">Heap Used</div>
              <div className="text-lg font-mono font-black text-amber-300">
                {metrics.memoryHeapUsedMb} MB
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-cosmos-900 border border-white/10">
              <div className="text-[11px] text-slate-400">Uptime</div>
              <div className="text-lg font-mono font-black text-slate-200">
                {metrics.uptimeSeconds}s
              </div>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            {/* Moderation Queue */}
            <div className="rounded-3xl bg-cosmos-900 border border-white/15 p-5 space-y-3">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-400" />
                Abuse Reports Queue ({reports.length})
              </h2>
              {reports.length === 0 ? (
                <p className="text-xs text-slate-400">No abuse reports queued.</p>
              ) : (
                reports.map((rep) => (
                  <div
                    key={rep.id}
                    className="p-3 rounded-xl bg-cosmos-950 border border-white/10 text-xs space-y-2"
                  >
                    <div className="flex justify-between">
                      <span className="font-bold text-white">
                        Reported: {rep.reportedPlayerName} • Reason: {rep.reason}
                      </span>
                      <span className="text-amber-300 uppercase font-mono">{rep.status}</span>
                    </div>
                    <p className="text-slate-400">{rep.details}</p>
                    {rep.status === 'open' && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => resolveReport(rep.id, 'warn')}
                          className="px-2.5 py-1 rounded bg-amber-500/20 text-amber-300 font-bold"
                        >
                          Issue Warning
                        </button>
                        <button
                          type="button"
                          onClick={() => resolveReport(rep.id, 'mute')}
                          className="px-2.5 py-1 rounded bg-rose-500/20 text-rose-300 font-bold"
                        >
                          Mute Player
                        </button>
                        <button
                          type="button"
                          onClick={() => resolveReport(rep.id, 'dismissed')}
                          className="px-2.5 py-1 rounded bg-cosmos-800 text-slate-300"
                        >
                          Dismiss
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* RoomLifecycle & Join Diagnostics */}
            <div className="rounded-3xl bg-cosmos-900 border border-white/15 p-5 space-y-4">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                Lifecycle &amp; Join Diagnostics
              </h2>

              <div className="grid grid-cols-2 gap-2.5 text-xs font-mono">
                <div className="p-3 rounded-xl bg-cosmos-950 border border-white/10">
                  Room Creations: <strong className="text-cyan-300">{metrics.roomCreationsTotal}</strong>
                </div>
                <div className="p-3 rounded-xl bg-cosmos-950 border border-white/10">
                  Join Attempts: <strong className="text-cyan-300">{metrics.joinAttemptsTotal}</strong>
                </div>
                <div className="p-3 rounded-xl bg-cosmos-950 border border-white/10">
                  Join Failures: <strong className="text-amber-300">{metrics.joinFailures}</strong>
                </div>
                <div className="p-3 rounded-xl bg-cosmos-950 border border-white/10">
                  Reconnects OK: <strong className="text-emerald-300">{metrics.reconnectionsSucceeded}</strong>
                </div>
                <div className="p-3 rounded-xl bg-cosmos-950 border border-white/10">
                  API / DB Errors:{' '}
                  <strong className="text-rose-300">
                    {metrics.apiErrorsTotal} / {metrics.dbErrorsTotal}
                  </strong>
                </div>
                <div className="p-3 rounded-xl bg-cosmos-950 border border-white/10">
                  Open Public Rooms: <strong className="text-white">{publicRooms.length}</strong>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
