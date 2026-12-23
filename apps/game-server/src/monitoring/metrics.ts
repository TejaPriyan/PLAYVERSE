import os from 'node:os';
import type { RoomStatus, ServerMetricsSnapshot } from '@playverse/shared-types';

export class MetricsCollector {
  private readonly startedAt = Date.now();
  public activeConnections = 0;
  public authenticatedSessions = 0;
  public roomCreationsTotal = 0;
  public roomCreationFailures = 0;
  public joinAttemptsTotal = 0;
  public joinFailures = 0;
  public disconnectionsTotal = 0;
  public reconnectionsSucceeded = 0;
  public messagesReceivedTotal = 0;
  public messagesSentTotal = 0;
  public apiErrorsTotal = 0;
  public dbErrorsTotal = 0;

  private recentMessageTimestamps: number[] = [];
  private recentTickDurationsMs: number[] = [];

  public recordMessageReceived(): void {
    this.messagesReceivedTotal += 1;
    const now = Date.now();
    this.recentMessageTimestamps.push(now);
    if (this.recentMessageTimestamps.length > 2000) {
      this.recentMessageTimestamps.splice(0, this.recentMessageTimestamps.length - 1000);
    }
  }

  public recordMessageSent(count = 1): void {
    this.messagesSentTotal += count;
  }

  public recordTickDuration(durationMs: number): void {
    this.recentTickDurationsMs.push(durationMs);
    if (this.recentTickDurationsMs.length > 400) {
      this.recentTickDurationsMs.shift();
    }
  }

  public snapshot(roomsByStatus: Record<RoomStatus, number>): ServerMetricsSnapshot {
    const now = Date.now();
    const fiveSecAgo = now - 5000;
    this.recentMessageTimestamps = this.recentMessageTimestamps.filter((t) => t >= fiveSecAgo);
    const messageRatePerSec = Number((this.recentMessageTimestamps.length / 5).toFixed(2));

    let p50 = 0;
    let p95 = 0;
    if (this.recentTickDurationsMs.length > 0) {
      const sorted = [...this.recentTickDurationsMs].sort((a, b) => a - b);
      p50 = Number(sorted[Math.floor(sorted.length * 0.5)].toFixed(3));
      p95 = Number(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))].toFixed(3));
    }

    const mem = process.memoryUsage();
    const activeRooms = Object.values(roomsByStatus).reduce((sum, n) => sum + n, 0);

    return {
      uptimeSeconds: Math.floor((now - this.startedAt) / 1000),
      activeConnections: this.activeConnections,
      authenticatedSessions: this.authenticatedSessions,
      activeRooms,
      roomsByStatus,
      roomCreationsTotal: this.roomCreationsTotal,
      roomCreationFailures: this.roomCreationFailures,
      joinAttemptsTotal: this.joinAttemptsTotal,
      joinFailures: this.joinFailures,
      disconnectionsTotal: this.disconnectionsTotal,
      reconnectionsSucceeded: this.reconnectionsSucceeded,
      messagesReceivedTotal: this.messagesReceivedTotal,
      messagesSentTotal: this.messagesSentTotal,
      messageRatePerSec,
      tickDurationMsP50: p50,
      tickDurationMsP95: p95,
      apiErrorsTotal: this.apiErrorsTotal,
      dbErrorsTotal: this.dbErrorsTotal,
      memoryRssMb: Number((mem.rss / (1024 * 1024)).toFixed(1)),
      memoryHeapUsedMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(1)),
      cpuLoad1m: Number(os.loadavg()[0].toFixed(2)),
    };
  }
}
