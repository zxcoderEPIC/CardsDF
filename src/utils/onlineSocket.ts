import { useCallback, useEffect, useRef, useState } from 'react';
import type { TradeOffer } from '../types/gacha';
import type { PackBattleRoom } from '../logic/packBattleEngine';
import { buildAuthHeaders, getTelegramInitData } from './telegramAuth';

export interface WebWalletSnapshot {
  playerId: string;
  credits: number;
  ownedCounts: Record<string, number>;
  ownedSerials: Record<string, number[]>;
  updatedAt: number;
}

export interface TradesBucketState {
  incoming: TradeOffer[];
  outgoing: TradeOffer[];
  history: TradeOffer[];
}

const EMPTY_TRADES: TradesBucketState = {
  incoming: [],
  outgoing: [],
  history: [],
};

export interface OnlineLobbyState {
  packBattleRooms: PackBattleRoom[];
  trades: TradesBucketState;
  webWallet: WebWalletSnapshot | null;
  connected: boolean;
  loading: boolean;
  refreshLobby: () => Promise<void>;
  setWebWalletCredits: (credits: number) => void;
}

export function useOnlineLobbySync(params: {
  playerId: string;
  playerName: string;
  enabled?: boolean;
}): OnlineLobbyState {
  const { playerId, playerName, enabled = true } = params;

  const [packBattleRooms, setPackBattleRooms] = useState<PackBattleRoom[]>([]);
  const [trades, setTrades] = useState<TradesBucketState>(EMPTY_TRADES);
  const [webWallet, setWebWallet] = useState<WebWalletSnapshot | null>(null);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const attemptRef = useRef(0);
  const prevFinishedBattleIdsRef = useRef<Set<string>>(new Set());
  const prevAcceptedTradeIdsRef = useRef<Set<string>>(new Set());

  const refreshLobby = useCallback(async () => {
    if (!playerId) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        playerId,
        playerName: playerName.trim() || 'Игрок',
      });
      const res = await fetch(`/api/online/lobby?${qs.toString()}`, {
        headers: buildAuthHeaders(),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        packBattleRooms?: PackBattleRoom[];
        trades?: TradesBucketState;
        webWallet?: WebWalletSnapshot | null;
      };
      if (Array.isArray(data.packBattleRooms)) {
        setPackBattleRooms(data.packBattleRooms);
        for (const r of data.packBattleRooms) {
          if (r.status === 'finished') {
            prevFinishedBattleIdsRef.current.add(r.roomId);
          }
        }
      }
      if (data.trades && typeof data.trades === 'object') {
        const nextTrades: TradesBucketState = {
          incoming: Array.isArray(data.trades.incoming) ? data.trades.incoming : [],
          outgoing: Array.isArray(data.trades.outgoing) ? data.trades.outgoing : [],
          history: Array.isArray(data.trades.history) ? data.trades.history : [],
        };
        setTrades(nextTrades);
        for (const t of nextTrades.history) {
          if (t.status === 'accepted') {
            prevAcceptedTradeIdsRef.current.add(t.id);
          }
        }
      }
      if (data.webWallet !== undefined) {
        setWebWallet(data.webWallet);
      }
    } catch {
      // Network error ignored; WS reconnect handles recovery
    } finally {
      setLoading(false);
    }
  }, [playerId, playerName]);

  const setWebWalletCredits = useCallback((credits: number) => {
    setWebWallet((prev) =>
      prev
        ? { ...prev, credits: Math.max(0, Math.floor(credits)), updatedAt: Date.now() }
        : prev
    );
  }, []);

  useEffect(() => {
    if (!enabled || !playerId) {
      setConnected(false);
      return;
    }

    let disposed = false;
    void refreshLobby();

    const clearTimers = () => {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (pingTimerRef.current !== null) {
        window.clearInterval(pingTimerRef.current);
        pingTimerRef.current = null;
      }
    };

    const connect = () => {
      if (disposed) return;
      clearTimers();

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;

      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          if (disposed) {
            ws.close();
            return;
          }
          attemptRef.current = 0;
          setConnected(true);
          ws.send(
            JSON.stringify({
              type: 'subscribe',
              playerId,
              initData: getTelegramInitData(),
            })
          );

          pingTimerRef.current = window.setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'ping' }));
            }
          }, 25_000);
        };

        ws.onmessage = (event) => {
          if (disposed) return;
          try {
            const msg = JSON.parse(String(event.data)) as {
              type?: string;
              packBattleRooms?: PackBattleRoom[];
              trades?: TradesBucketState;
            };
            if (msg.type === 'online:sync') {
              let shouldRefresh = false;

              if (Array.isArray(msg.packBattleRooms)) {
                const nextRooms = msg.packBattleRooms;
                setPackBattleRooms(nextRooms);

                if (
                  nextRooms.some(
                    (r) =>
                      r.status === 'finished' &&
                      !prevFinishedBattleIdsRef.current.has(r.roomId) &&
                      r.players.some((p) => p.playerId === playerId)
                  )
                ) {
                  shouldRefresh = true;
                }
                for (const r of nextRooms) {
                  if (r.status === 'finished') {
                    prevFinishedBattleIdsRef.current.add(r.roomId);
                  }
                }
              }

              if (msg.trades && typeof msg.trades === 'object') {
                const nextTrades: TradesBucketState = {
                  incoming: Array.isArray(msg.trades.incoming) ? msg.trades.incoming : [],
                  outgoing: Array.isArray(msg.trades.outgoing) ? msg.trades.outgoing : [],
                  history: Array.isArray(msg.trades.history) ? msg.trades.history : [],
                };
                setTrades(nextTrades);
                if (
                  nextTrades.history.some(
                    (t) => t.status === 'accepted' && !prevAcceptedTradeIdsRef.current.has(t.id)
                  )
                ) {
                  shouldRefresh = true;
                }
                for (const t of nextTrades.history) {
                  if (t.status === 'accepted') {
                    prevAcceptedTradeIdsRef.current.add(t.id);
                  }
                }
              }

              if (shouldRefresh) {
                void refreshLobby();
              }
            }
          } catch {
            // Ignore malformed WS message
          }
        };

        ws.onclose = () => {
          if (disposed) return;
          setConnected(false);
          clearTimers();
          const backoffMs = Math.min(5000, 1000 * Math.pow(2, attemptRef.current));
          attemptRef.current += 1;
          reconnectTimerRef.current = window.setTimeout(connect, backoffMs);
        };

        ws.onerror = () => {
          ws.close();
        };
      } catch {
        const backoffMs = Math.min(5000, 1000 * Math.pow(2, attemptRef.current));
        attemptRef.current += 1;
        reconnectTimerRef.current = window.setTimeout(connect, backoffMs);
      }
    };

    connect();

    return () => {
      disposed = true;
      clearTimers();
      if (wsRef.current) {
        wsRef.current.onopen = null;
        wsRef.current.onmessage = null;
        wsRef.current.onclose = null;
        wsRef.current.onerror = null;
        wsRef.current.close();
        wsRef.current = null;
      }
      setConnected(false);
    };
  }, [enabled, playerId, refreshLobby]);

  return {
    packBattleRooms,
    trades,
    webWallet,
    connected,
    loading,
    refreshLobby,
    setWebWalletCredits,
  };
}
