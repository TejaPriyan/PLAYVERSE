'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, ShieldBan, UserPlus, Users, X } from 'lucide-react';
import type { FriendEntry, FriendRequestEntry } from '@playverse/shared-types';
import { apiFetch } from '@/lib/api';
import { usePlayverseStore } from '@/lib/store';

export default function SocialPage() {
  const identity = usePlayverseStore((s) => s.identity);
  const pushToast = usePlayverseStore((s) => s.pushToast);

  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [incoming, setIncoming] = useState<FriendRequestEntry[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequestEntry[]>([]);
  const [blocked, setBlocked] = useState<{ id: string; displayName: string }[]>([]);
  const [targetInput, setTargetInput] = useState('');
  const [sending, setSending] = useState(false);

  const refreshSocial = async () => {
    try {
      const res = await apiFetch<{
        friends: FriendEntry[];
        requests: { incoming: FriendRequestEntry[]; outgoing: FriendRequestEntry[] };
        blocked: { id: string; displayName: string }[];
      }>('/api/social/friends');
      setFriends(res.friends || []);
      setIncoming(res.requests?.incoming || []);
      setOutgoing(res.requests?.outgoing || []);
      setBlocked(res.blocked || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void refreshSocial();
    const id = window.setInterval(refreshSocial, 10000);
    return () => window.clearInterval(id);
  }, [identity?.id]);

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetInput.trim() || sending) return;
    setSending(true);
    try {
      await apiFetch('/api/social/friend-request', {
        method: 'POST',
        body: JSON.stringify({ target: targetInput.trim() }),
      });
      pushToast({ kind: 'success', title: 'Friend request sent!' });
      setTargetInput('');
      await refreshSocial();
    } catch (err) {
      pushToast({
        kind: 'error',
        title: 'Could not send request',
        message: err instanceof Error ? err.message : 'Player not found.',
      });
    } finally {
      setSending(false);
    }
  };

  const handleRespond = async (requestId: string, accept: boolean) => {
    try {
      await apiFetch('/api/social/friend-response', {
        method: 'POST',
        body: JSON.stringify({ requestId, accept }),
      });
      await refreshSocial();
    } catch {
      // ignore
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div>
        <h1 className="text-3xl font-black text-white flex items-center gap-2.5">
          <Users className="w-7 h-7 text-cyan-400" />
          Friends &amp; Social Hub
        </h1>
        <p className="text-sm text-slate-300 mt-1">
          Add friends by username or display name, see who is playing live, and join open sessions.
          Your handle: <strong className="text-cyan-300 font-mono">{identity?.username || '...'}</strong>
        </p>
      </div>

      {/* Add Friend Bar */}
      <form
        onSubmit={handleAddFriend}
        className="rounded-3xl bg-cosmos-900/90 border border-white/15 p-5 flex flex-col sm:flex-row gap-3"
      >
        <input
          type="text"
          value={targetInput}
          onChange={(e) => setTargetInput(e.target.value)}
          placeholder="Enter friend's username or display name..."
          className="flex-1 px-4 py-2.5 rounded-xl bg-cosmos-950 border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
        />
        <button
          type="submit"
          disabled={sending || !targetInput.trim()}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-sm font-bold text-white"
        >
          <UserPlus className="w-4 h-4" />
          Send Friend Request
        </button>
      </form>

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Friends List */}
        <div className="lg:col-span-7 rounded-3xl bg-cosmos-900/90 border border-white/15 p-5 space-y-4">
          <h2 className="text-base font-bold text-white">Your Friends ({friends.length})</h2>
          {friends.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center bg-cosmos-950/60 rounded-2xl">
              Your friends list is empty. Send a friend request above or share a 6-character room
              code directly!
            </p>
          ) : (
            <div className="space-y-2.5">
              {friends.map((f) => (
                <div
                  key={f.playerId}
                  className="flex items-center justify-between p-3.5 rounded-2xl bg-cosmos-950/90 border border-white/10"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="w-9 h-9 rounded-xl flex items-center justify-center text-white font-bold text-sm"
                      style={{ backgroundColor: f.avatarColor }}
                    >
                      {f.displayName.slice(0, 1).toUpperCase()}
                    </div>
                    <div>
                      <div className="text-sm font-bold text-white">{f.displayName}</div>
                      <div className="text-xs text-slate-400">
                        Lv.{f.level} •{' '}
                        <span className={f.isOnline ? 'text-emerald-400 font-semibold' : 'text-slate-500'}>
                          {f.isOnline
                            ? f.activeGameTitle
                              ? `Playing ${f.activeGameTitle}`
                              : 'Online'
                            : 'Offline'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {f.activeRoomCode && f.allowJoin && (
                    <Link
                      href={`/room/${f.activeRoomCode}`}
                      className="px-3.5 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-cosmos-950 text-xs font-bold"
                    >
                      Join Room
                    </Link>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Friend Requests & Blocked Players */}
        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-3xl bg-cosmos-900/90 border border-white/15 p-5 space-y-3">
            <h2 className="text-base font-bold text-white">
              Pending Requests ({incoming.length})
            </h2>
            {incoming.length === 0 && outgoing.length === 0 ? (
              <p className="text-xs text-slate-400">No pending friend requests.</p>
            ) : (
              <div className="space-y-2">
                {incoming.map((req) => (
                  <div
                    key={req.id}
                    className="flex items-center justify-between p-3 rounded-xl bg-cosmos-950 border border-cyan-500/30 text-xs"
                  >
                    <div>
                      <div className="font-bold text-white">{req.senderName}</div>
                      <div className="text-slate-400 font-mono">@{req.senderUsername}</div>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleRespond(req.id, true)}
                        className="p-1.5 rounded-lg bg-emerald-500 text-cosmos-950"
                        title="Accept"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRespond(req.id, false)}
                        className="p-1.5 rounded-lg bg-rose-500/25 text-rose-300"
                        title="Reject"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
                {outgoing.map((req) => (
                  <div
                    key={req.id}
                    className="flex items-center justify-between p-3 rounded-xl bg-cosmos-950/60 border border-white/5 text-xs text-slate-400"
                  >
                    <span>Sent to {req.receiverName}</span>
                    <span className="text-amber-300">Pending</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-3xl bg-cosmos-900/90 border border-white/15 p-5 space-y-3">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <ShieldBan className="w-4 h-4 text-rose-400" />
              Blocked Players ({blocked.length})
            </h2>
            {blocked.length === 0 ? (
              <p className="text-xs text-slate-400">You have not blocked any players.</p>
            ) : (
              blocked.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-cosmos-950 border border-white/10 text-xs"
                >
                  <span className="text-white font-semibold">{b.displayName}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch('/api/social/unblock', {
                        method: 'POST',
                        body: JSON.stringify({ targetPlayerId: b.id }),
                      });
                      await refreshSocial();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-cosmos-800 text-cyan-300 font-semibold"
                  >
                    Unblock
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
