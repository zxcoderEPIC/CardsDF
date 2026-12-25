import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Coins, Crown, Disc, LogOut, Play, Plus, Star, Swords, Users } from 'lucide-react';
import type { CardDefinition, StarRarity } from '../types/gacha';
import {
  PACK_BATTLE_OPEN_OPTIONS,
  PACK_BATTLE_PLAYER_OPTIONS,
  getPackBattleEntryCost,
  type PackBattleDrop,
  type PackBattleMaxPlayers,
  type PackBattleOpenCount,
  type PackBattleRoom,
} from '../logic/packBattleEngine';
import type { OnlineLobbyState } from '../utils/onlineSocket';
import { buildAuthHeaders } from '../utils/telegramAuth';
import { tacticalAudio } from '../utils/audio';
import { CardVisual } from './CardVisual';

interface PackBattleViewProps {
  allCards: CardDefinition[];
  playerId: string;
  playerName: string;
  isTelegramUser: boolean;
  credits: number;
  onlineLobby: OnlineLobbyState;
  onInspectCard: (card: CardDefinition) => void;
  onCreditsChange: (delta: number, creditsAfter?: number) => void;
  onSyncAfterBattle: (wonRoom: PackBattleRoom | null) => void;
}

const WHEEL_COLORS = ['#2f5a38', '#8c6d23', '#23424c', '#6e2d2d'];

function FortuneWheel({
  room,
  wheelAngle,
  settled,
}: {
  room: PackBattleRoom;
  wheelAngle: number;
  settled: boolean;
}) {
  const wheel = room.wheel;
  if (!wheel || wheel.candidateIds.length < 2) return null;

  const candidates = wheel.candidateIds.map((id) => {
    const p = room.players.find((pl) => pl.playerId === id);
    return { id, name: p?.displayName ?? 'Игрок' };
  });

  const count = candidates.length;
  const sliceDeg = 360 / count;
  const cx = 140;
  const cy = 140;
  const radius = 128;

  const polar = (angleDegFromTop: number, r: number) => {
    const rad = ((angleDegFromTop - 90) * Math.PI) / 180;
    return {
      x: cx + r * Math.cos(rad),
      y: cy + r * Math.sin(rad),
    };
  };

  return (
    <div className="df-panel-dark p-4 sm:p-5 border-2 border-[#c8b252] flex flex-col items-center gap-3 animate-view-enter">
      <div className="text-center">
        <div className="font-pixel text-xs sm:text-sm text-[#ffd84d] flex items-center justify-center gap-2">
          <Disc className="w-4 h-4 shrink-0" />
          <span>Ничья по звёздам! Колесо Фортуны</span>
        </div>
        <p className="text-xs text-[#d2ccb0] mt-1">
          Лидеры набрали равное количество звёзд — победителя выбирает колесо.
        </p>
      </div>

      <div
        className={`relative w-[260px] h-[260px] sm:w-[280px] sm:h-[280px] flex items-center justify-center transition-transform duration-300 ${
          settled ? 'scale-[1.03]' : ''
        }`}
      >
        {/* Top Fixed Pointer at 12 o'clock */}
        <div
          className="absolute -top-2 left-1/2 -translate-x-1/2 z-20 drop-shadow-[0_2px_2px_rgba(0,0,0,0.9)]"
          aria-hidden="true"
        >
          <svg width="26" height="24" viewBox="0 0 26 24">
            <polygon points="13,22 2,2 24,2" fill="#ffd84d" stroke="#14170f" strokeWidth="2" />
          </svg>
        </div>

        {/* Spinning SVG Wheel */}
        <div
          className="w-full h-full"
          style={{
            transform: `rotate(${wheelAngle}deg)`,
            transition: wheelAngle > 0 ? 'transform 4200ms cubic-bezier(0.12, 0.85, 0.18, 1)' : 'none',
          }}
        >
          <svg viewBox="0 0 280 280" className="w-full h-full">
            <circle cx={cx} cy={cy} r={radius + 6} fill="#14170f" stroke="#c8b252" strokeWidth="4" />
            {candidates.map((cand, idx) => {
              const startDeg = idx * sliceDeg;
              const endDeg = (idx + 1) * sliceDeg;
              const p1 = polar(startDeg, radius);
              const p2 = polar(endDeg, radius);
              const largeArc = sliceDeg > 180 ? 1 : 0;
              const pathD = `M ${cx} ${cy} L ${p1.x} ${p1.y} A ${radius} ${radius} 0 ${largeArc} 1 ${p2.x} ${p2.y} Z`;
              const midDeg = startDeg + sliceDeg / 2;
              const labelPos = polar(midDeg, radius * 0.62);
              const fillColor = WHEEL_COLORS[idx % WHEEL_COLORS.length];
              const isWinner = settled && cand.id === wheel.winnerId;

              return (
                <g key={cand.id}>
                  <path
                    d={pathD}
                    fill={fillColor}
                    stroke={isWinner ? '#ffd84d' : '#c8b252'}
                    strokeWidth={isWinner ? 3 : 1.5}
                  />
                  <text
                    x={labelPos.x}
                    y={labelPos.y}
                    fill={isWinner ? '#ffd84d' : '#f4f1e1'}
                    fontSize="12"
                    fontWeight="bold"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    transform={`rotate(${midDeg}, ${labelPos.x}, ${labelPos.y})`}
                  >
                    {cand.name.slice(0, 11)}
                  </text>
                </g>
              );
            })}
            <circle cx={cx} cy={cy} r="20" fill="#1b2016" stroke="#ffd84d" strokeWidth="3" />
            <text
              x={cx}
              y={cy + 1}
              fill="#ffd84d"
              fontSize="11"
              fontWeight="bold"
              textAnchor="middle"
              dominantBaseline="middle"
            >
              DF
            </text>
          </svg>
        </div>
      </div>

      {settled && (
        <div className="font-tactical-mono text-xs sm:text-sm font-bold text-[#ffd84d] animate-feedback-pop">
          Колесо указало на: {room.winnerName}!
        </div>
      )}
    </div>
  );
}

export function PackBattleView({
  allCards,
  playerId,
  playerName,
  isTelegramUser,
  credits,
  onlineLobby,
  onInspectCard,
  onCreditsChange,
  onSyncAfterBattle,
}: PackBattleViewProps) {
  const cardMap = useMemo(() => new Map(allCards.map((c) => [c.id, c])), [allCards]);

  const [openCount, setOpenCount] = useState<PackBattleOpenCount>(3);
  const [maxPlayers, setMaxPlayers] = useState<PackBattleMaxPlayers>(2);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Animation states for finished battle reveal & tie-breaker wheel
  const [revealedRounds, setRevealedRounds] = useState(0);
  const [wheelAngle, setWheelAngle] = useState(0);
  const [wheelSettled, setWheelSettled] = useState(false);
  const [revealCompleted, setRevealCompleted] = useState(false);

  const animatedRoomIdRef = useRef<string | null>(null);
  const mountedAtRef = useRef<number>(Date.now());
  const activeLiveRoomIdRef = useRef<string | null>(null);
  const timersRef = useRef<number[]>([]);

  const loadIdSet = useCallback((prefix: string, pid: string): Set<string> => {
    try {
      const raw = window.localStorage.getItem(`${prefix}:${pid}`);
      if (!raw) return new Set();
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed)
        ? new Set(parsed.filter((x): x is string => typeof x === 'string'))
        : new Set();
    } catch {
      return new Set();
    }
  }, []);

  const persistIdSet = useCallback((prefix: string, pid: string, ids: Set<string>) => {
    try {
      window.localStorage.setItem(`${prefix}:${pid}`, JSON.stringify(Array.from(ids).slice(-120)));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const seenFinishedIdsRef = useRef<Set<string>>(loadIdSet('df_seen_pack_battles_v1', playerId));
  const syncedFinishedIdsRef = useRef<Set<string>>(loadIdSet('df_synced_pack_battles_v1', playerId));

  useEffect(() => {
    seenFinishedIdsRef.current = loadIdSet('df_seen_pack_battles_v1', playerId);
    syncedFinishedIdsRef.current = loadIdSet('df_synced_pack_battles_v1', playerId);
    mountedAtRef.current = Date.now();
    activeLiveRoomIdRef.current = null;
    setSelectedRoomId(null);
  }, [loadIdSet, playerId]);

  const markRoomSeen = useCallback(
    (roomId: string) => {
      if (!roomId || seenFinishedIdsRef.current.has(roomId)) return;
      seenFinishedIdsRef.current.add(roomId);
      persistIdSet('df_seen_pack_battles_v1', playerId, seenFinishedIdsRef.current);
    },
    [persistIdSet, playerId]
  );

  const markAllFinishedRoomsSeen = useCallback(() => {
    let changed = false;
    for (const r of onlineLobby.packBattleRooms) {
      if (
        r.status === 'finished' &&
        r.players.some((p) => p.playerId === playerId) &&
        !seenFinishedIdsRef.current.has(r.roomId)
      ) {
        seenFinishedIdsRef.current.add(r.roomId);
        changed = true;
      }
    }
    if (changed) {
      persistIdSet('df_seen_pack_battles_v1', playerId, seenFinishedIdsRef.current);
    }
  }, [onlineLobby.packBattleRooms, persistIdSet, playerId]);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const arenaCredits = !isTelegramUser
    ? (onlineLobby.webWallet?.credits ?? credits)
    : credits;

  const entryCost = getPackBattleEntryCost(openCount);

  // Automatically pick active room player is seated in, or explicitly selected replay room
  const activeRoom = useMemo(() => {
    const rooms = onlineLobby.packBattleRooms;
    const seatedWaiting = rooms.find(
      (r) => r.status === 'waiting' && r.players.some((p) => p.playerId === playerId)
    );
    if (seatedWaiting) return seatedWaiting;

    if (selectedRoomId) {
      const found = rooms.find((r) => r.roomId === selectedRoomId);
      if (found) return found;
    }

    return null;
  }, [onlineLobby.packBattleRooms, playerId, selectedRoomId]);

  useEffect(() => {
    if (activeRoom && activeRoom.status === 'waiting') {
      activeLiveRoomIdRef.current = activeRoom.roomId;
    }
  }, [activeRoom]);

  // If a room I participated in transitions to 'finished', auto-open ONLY the newest unseen room
  useEffect(() => {
    const rooms = onlineLobby.packBattleRooms;
    const seatedWaiting = rooms.find(
      (r) => r.status === 'waiting' && r.players.some((p) => p.playerId === playerId)
    );
    if (seatedWaiting) return;

    // Never auto-open stale battles that finished before entering Pack Battles
    let staleMarked = false;
    for (const r of rooms) {
      if (
        r.status === 'finished' &&
        r.players.some((p) => p.playerId === playerId) &&
        r.roomId !== activeLiveRoomIdRef.current &&
        typeof r.finishedAt === 'number' &&
        r.finishedAt < mountedAtRef.current - 5_000 &&
        !seenFinishedIdsRef.current.has(r.roomId)
      ) {
        seenFinishedIdsRef.current.add(r.roomId);
        staleMarked = true;
      }
    }
    if (staleMarked) {
      persistIdSet('df_seen_pack_battles_v1', playerId, seenFinishedIdsRef.current);
    }

    // If user is already viewing a finished room, don't swap it out from under them
    if (selectedRoomId && rooms.some((r) => r.roomId === selectedRoomId && r.status === 'finished')) {
      markRoomSeen(selectedRoomId);
      return;
    }

    const candidates = rooms
      .filter(
        (r) =>
          r.status === 'finished' &&
          !seenFinishedIdsRef.current.has(r.roomId) &&
          r.players.some((p) => p.playerId === playerId)
      )
      .sort((a, b) => (b.finishedAt ?? b.createdAt) - (a.finishedAt ?? a.createdAt));

    const newestFinished = candidates[0];
    if (newestFinished) {
      for (const older of candidates.slice(1)) {
        markRoomSeen(older.roomId);
      }
      markRoomSeen(newestFinished.roomId);
      if (activeLiveRoomIdRef.current === newestFinished.roomId) {
        activeLiveRoomIdRef.current = null;
      }
      setSelectedRoomId(newestFinished.roomId);
    }
  }, [markRoomSeen, onlineLobby.packBattleRooms, persistIdSet, playerId, selectedRoomId]);

  // Trigger round-by-round reveal + wheel animation when viewing a finished room
  useEffect(() => {
    if (!activeRoom || activeRoom.status !== 'finished') {
      animatedRoomIdRef.current = null;
      clearTimers();
      setRevealedRounds(0);
      setWheelAngle(0);
      setWheelSettled(false);
      setRevealCompleted(false);
      return;
    }

    markRoomSeen(activeRoom.roomId);
    if (animatedRoomIdRef.current === activeRoom.roomId) return;
    animatedRoomIdRef.current = activeRoom.roomId;
    clearTimers();

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const finalizeAndSync = () => {
      setRevealCompleted(true);
      setWheelSettled(true);
      if (activeRoom.winnerId === playerId) {
        tacticalAudio.playVictory();
      } else if (activeRoom.players.some((p) => p.playerId === playerId)) {
        tacticalAudio.playDefeat();
      }
      if (!syncedFinishedIdsRef.current.has(activeRoom.roomId)) {
        syncedFinishedIdsRef.current.add(activeRoom.roomId);
        persistIdSet('df_synced_pack_battles_v1', playerId, syncedFinishedIdsRef.current);
        onSyncAfterBattle(activeRoom.winnerId === playerId ? activeRoom : null);
      }
    };

    if (reducedMotion) {
      setRevealedRounds(activeRoom.openCount);
      if (activeRoom.wheel) {
        setWheelAngle(activeRoom.wheel.stopAngleDeg);
      }
      finalizeAndSync();
      return;
    }

    setRevealedRounds(0);
    setWheelAngle(0);
    setWheelSettled(false);
    setRevealCompleted(false);

    const stepMs = activeRoom.openCount >= 20 ? 140 : 460;
    for (let r = 1; r <= activeRoom.openCount; r += 1) {
      const tid = window.setTimeout(() => {
        setRevealedRounds(r);
        const maxStarsInRound = Math.max(
          1,
          ...activeRoom.results.map((res) => res.drops[r - 1]?.stars ?? 1)
        );
        tacticalAudio.playCardReveal(maxStarsInRound);
      }, r * stepMs);
      timersRef.current.push(tid);
    }

    const cardsDoneAt = activeRoom.openCount * stepMs + 280;
    if (activeRoom.winReason === 'wheel' && activeRoom.wheel) {
      const targetAngle = activeRoom.wheel.stopAngleDeg;
      const startWheelId = window.setTimeout(() => {
        setWheelAngle(targetAngle);
      }, cardsDoneAt);
      const settleWheelId = window.setTimeout(() => {
        finalizeAndSync();
      }, cardsDoneAt + 4350);
      timersRef.current.push(startWheelId, settleWheelId);
    } else {
      const doneId = window.setTimeout(() => {
        finalizeAndSync();
      }, cardsDoneAt);
      timersRef.current.push(doneId);
    }
  }, [activeRoom, clearTimers, markRoomSeen, onSyncAfterBattle, persistIdSet, playerId]);

  const handleCreateRoom = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    markAllFinishedRoomsSeen();
    try {
      const res = await fetch('/api/online/pack-battle/rooms', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          playerId,
          playerName: playerName.trim() || 'Игрок',
          openCount,
          maxPlayers,
        }),
      });
      const data = (await res.json()) as {
        room?: PackBattleRoom;
        creditsAfter?: number;
        creditsDelta?: number;
        error?: string;
      };
      if (!res.ok || !data.room) {
        throw new Error(data.error || 'Не удалось создать битву.');
      }
      tacticalAudio.playClick();
      if (typeof data.creditsAfter === 'number') {
        onlineLobby.setWebWalletCredits(data.creditsAfter);
      }
      if (typeof data.creditsDelta === 'number' && data.creditsDelta !== 0) {
        onCreditsChange(data.creditsDelta, data.creditsAfter);
      }
      activeLiveRoomIdRef.current = data.room.roomId;
      setSelectedRoomId(data.room.roomId);
      await onlineLobby.refreshLobby();
      if (isTelegramUser) onSyncAfterBattle(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка сервера.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoom = async (roomId: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    markAllFinishedRoomsSeen();
    try {
      const res = await fetch(`/api/online/pack-battle/rooms/${encodeURIComponent(roomId)}/join`, {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          playerId,
          playerName: playerName.trim() || 'Игрок',
        }),
      });
      const data = (await res.json()) as {
        room?: PackBattleRoom;
        creditsAfter?: number;
        creditsDelta?: number;
        error?: string;
      };
      if (!res.ok || !data.room) {
        throw new Error(data.error || 'Не удалось войти в комнату.');
      }
      tacticalAudio.playPullStart();
      if (typeof data.creditsAfter === 'number') {
        onlineLobby.setWebWalletCredits(data.creditsAfter);
      }
      if (typeof data.creditsDelta === 'number' && data.creditsDelta !== 0) {
        onCreditsChange(data.creditsDelta, data.creditsAfter);
      }
      activeLiveRoomIdRef.current = data.room.roomId;
      setSelectedRoomId(data.room.roomId);
      await onlineLobby.refreshLobby();
      if (isTelegramUser) onSyncAfterBattle(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка сервера.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartEarly = async (roomId: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/online/pack-battle/rooms/${encodeURIComponent(roomId)}/start`, {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          playerId,
          playerName: playerName.trim() || 'Игрок',
        }),
      });
      const data = (await res.json()) as { room?: PackBattleRoom; error?: string };
      if (!res.ok || !data.room) {
        throw new Error(data.error || 'Не удалось запустить битву.');
      }
      tacticalAudio.playPullStart();
      setSelectedRoomId(data.room.roomId);
      await onlineLobby.refreshLobby();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка сервера.');
    } finally {
      setBusy(false);
    }
  };

  const handleLeaveRoom = async (roomId: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/online/pack-battle/rooms/${encodeURIComponent(roomId)}/leave`, {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          playerId,
          playerName: playerName.trim() || 'Игрок',
        }),
      });
      const data = (await res.json()) as { creditsAfter?: number | null; creditsDelta?: number };
      if (typeof data.creditsAfter === 'number') {
        onlineLobby.setWebWalletCredits(data.creditsAfter);
      }
      if (typeof data.creditsDelta === 'number' && data.creditsDelta !== 0) {
        onCreditsChange(data.creditsDelta, data.creditsAfter ?? undefined);
      }
      tacticalAudio.playClick();
      setSelectedRoomId(null);
      await onlineLobby.refreshLobby();
      if (isTelegramUser) onSyncAfterBattle(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось выйти из комнаты.');
    } finally {
      setBusy(false);
    }
  };

  const waitingRooms = useMemo(
    () => onlineLobby.packBattleRooms.filter((r) => r.status === 'waiting'),
    [onlineLobby.packBattleRooms]
  );

  const recentFinishedRooms = useMemo(
    () => onlineLobby.packBattleRooms.filter((r) => r.status === 'finished'),
    [onlineLobby.packBattleRooms]
  );

  const inspectDrop = (drop: PackBattleDrop) => {
    const found = cardMap.get(drop.cardId);
    if (found) {
      tacticalAudio.playClick();
      onInspectCard(found);
    }
  };

  const getFallbackCard = (drop: PackBattleDrop): CardDefinition =>
    cardMap.get(drop.cardId) ?? {
      id: drop.cardId,
      name: drop.cardName,
      stars: Math.min(7, Math.max(1, drop.stars)) as StarRarity,
      damage: drop.damage,
      defense: drop.defense,
      cardClass: 'Обычный',
      collection: 'Набор',
      imageUrl: drop.imageUrl,
      frameMode: 'raw-card',
      createdAt: 0,
    };

  return (
    <div className="max-w-5xl mx-auto px-4 py-5 space-y-4">
      {/* Header Summary */}
      <section className="df-panel p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-[#163822] border-2 border-[#c8b252] flex items-center justify-center shrink-0">
              <Swords className="w-5 h-5 text-[#ffd84d]" />
            </div>
            <div>
              <h1 className="font-pixel text-sm sm:text-base text-[#ffd84d] df-text-shadow">
                Батл · Открытие карт
              </h1>
              <p className="text-xs text-[#d2ccb0] mt-0.5 leading-snug">
                Выберите число открытий карт. У кого выпадут карты лучше (выше сумма ★) — забирает
                ВСЕ карты игроков! Если карты равны — крутится Колесо Фортуны.
              </p>
            </div>
          </div>

          <div className="df-panel-dark px-3 py-2 flex items-center gap-2 font-tactical-mono text-xs sm:text-sm text-[#ffd84d] shrink-0">
            <Coins className="w-4 h-4 shrink-0" />
            <span className="font-bold">{arenaCredits.toLocaleString('ru-RU')} кр.</span>
          </div>
        </div>
      </section>

      {error && (
        <div className="df-panel-dark p-3 border-[#e05252] text-xs sm:text-sm text-[#ff9b9b]">
          {error}
        </div>
      )}

      {/* Active Room Showcase (Waiting or Finished with Wheel) */}
      {activeRoom && (
        <section
          className="border-2 border-[#c8b252] shadow-[0_6px_18px_rgba(6,8,5,0.65)] p-4 sm:p-6 space-y-5"
          style={{
            background:
              'radial-gradient(circle at 50% 35%, #235334 0%, #173a24 58%, #0f2617 100%)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#c8b252]/40 pb-3">
            <div>
              <div className="font-pixel text-xs sm:text-sm text-[#ffd84d]">
                Комната #{activeRoom.roomId} · {activeRoom.openCount} откр. · {activeRoom.entryCost} кр.
              </div>
              <div className="text-xs font-tactical-mono text-[#d8e3d2] mt-1">
                {activeRoom.status === 'waiting'
                  ? `Ожидание игроков: ${activeRoom.players.length}/${activeRoom.maxPlayers}`
                  : `Общий банк: ${activeRoom.totalPotCardsCount} карт`}
              </div>
            </div>

            {activeRoom.status === 'waiting' ? (
              <div className="flex items-center gap-2">
                {activeRoom.hostId === playerId && activeRoom.players.length >= 2 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleStartEarly(activeRoom.roomId)}
                    className="df-btn df-btn-green min-h-[44px] px-4 py-2 text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Play className="w-4 h-4 shrink-0" />
                    <span>Запустить сейчас</span>
                  </button>
                )}
                {activeRoom.players.some((p) => p.playerId === playerId) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleLeaveRoom(activeRoom.roomId)}
                    className="df-btn df-btn-amber min-h-[44px] px-4 py-2 text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span>Выйти (возврат)</span>
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  tacticalAudio.playClick();
                  markRoomSeen(activeRoom.roomId);
                  activeLiveRoomIdRef.current = null;
                  setSelectedRoomId(null);
                }}
                className="df-btn min-h-[44px] px-4 py-2 text-xs sm:text-sm font-bold cursor-pointer"
              >
                В лобби
              </button>
            )}
          </div>

          {/* Waiting Seats */}
          {activeRoom.status === 'waiting' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
              {Array.from({ length: activeRoom.maxPlayers }).map((_, idx) => {
                const seat = activeRoom.players[idx];
                return (
                  <div
                    key={idx}
                    className={`p-3 border ${
                      seat
                        ? 'border-[#c8b252] bg-[#142a1b]'
                        : 'border-dashed border-[#c8b252]/40 bg-[#102216]/70'
                    } flex flex-col justify-between min-h-[82px]`}
                  >
                    <div className="text-[11px] font-tactical-mono text-[#bdb696]">
                      Слот #{idx + 1}
                    </div>
                    {seat ? (
                      <div className="font-bold text-sm text-[#f4f1e1] truncate">
                        {seat.displayName}
                        {seat.playerId === playerId ? ' (Вы)' : ''}
                      </div>
                    ) : (
                      <div className="text-xs text-[#8ea58a]">Ожидание игрока...</div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Finished Battle Results + Optional Wheel */}
          {activeRoom.status === 'finished' && (
            <div className="space-y-5">
              {/* Winner Banner once animation settles */}
              {revealCompleted && (
                <div className="df-panel-dark p-4 border-2 border-[#ffd84d] flex flex-wrap items-center justify-between gap-3 animate-feedback-pop">
                  <div className="flex items-center gap-3">
                    <Crown className="w-6 h-6 text-[#ffd84d] shrink-0" />
                    <div>
                      <div className="font-pixel text-xs sm:text-sm text-[#ffd84d]">
                        Победил: {activeRoom.winnerName}
                        {activeRoom.winnerId === playerId ? ' (Вы!)' : ''}
                      </div>
                      <div className="text-xs text-[#d8e3d2] mt-1 font-tactical-mono">
                        {activeRoom.winReason === 'wheel'
                          ? `Определено Колесом Фортуны · забирает весь банк (${activeRoom.totalPotCardsCount} карт)`
                          : `Лучшая сумма звёзд · забирает весь банк (${activeRoom.totalPotCardsCount} карт)`}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Fortune Wheel when tied & all cards revealed */}
              {activeRoom.winReason === 'wheel' &&
                activeRoom.wheel &&
                revealedRounds >= activeRoom.openCount && (
                  <FortuneWheel
                    room={activeRoom}
                    wheelAngle={wheelAngle}
                    settled={wheelSettled}
                  />
                )}

              {/* Player Boards & Sequential Card Reveals */}
              <div
                className={`grid grid-cols-1 ${
                  activeRoom.results.length >= 2 ? 'lg:grid-cols-2' : ''
                } gap-4`}
              >
                {activeRoom.results.map((res) => {
                  const visibleDrops = res.drops.slice(0, revealedRounds);
                  const visibleStars = visibleDrops.reduce((s, d) => s + d.stars, 0);
                  const isWinner = revealCompleted && activeRoom.winnerId === res.playerId;

                  return (
                    <div
                      key={res.playerId}
                      className={`p-3.5 border-2 transition-colors ${
                        isWinner
                          ? 'border-[#ffd84d] bg-[#1a3d24]'
                          : 'border-[#635d38] bg-[#13291b]'
                      } space-y-3`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {isWinner && <Crown className="w-4 h-4 text-[#ffd84d] shrink-0" />}
                          <span className="font-bold text-sm text-[#f4f1e1] truncate">
                            {res.displayName}
                            {res.playerId === playerId ? ' (Вы)' : ''}
                          </span>
                        </div>
                        <div className="font-tactical-mono text-xs sm:text-sm font-bold text-[#ffd84d] flex items-center gap-1 shrink-0">
                          <Star className="w-3.5 h-3.5 fill-[#ffd84d] text-[#ffd84d]" />
                          <span>
                            {visibleStars}★ ({res.totalPower} силы)
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {visibleDrops.map((drop) => (
                          <div
                            key={`${res.playerId}-r${drop.roundIndex}`}
                            className="w-[82px] sm:w-[94px] shrink-0 animate-card-reveal"
                          >
                            <CardVisual
                              card={getFallbackCard(drop)}
                              compact
                              serialLabel={
                                typeof drop.serialNumber === 'number'
                                  ? `#${drop.serialNumber}`
                                  : undefined
                              }
                              onClick={() => inspectDrop(drop)}
                            />
                          </div>
                        ))}
                        {Array.from({
                          length: Math.max(0, activeRoom.openCount - visibleDrops.length),
                        }).map((_, idx) => (
                          <div
                            key={`pending-${res.playerId}-${idx}`}
                            className="w-[82px] sm:w-[94px] aspect-[3/4] border border-dashed border-[#c8b252]/40 bg-[#0f2115] flex items-center justify-center font-pixel text-[10px] text-[#9cb096]"
                          >
                            ...
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Lobby Controls (hidden only while seated in a waiting room) */}
      {(!activeRoom || activeRoom.status === 'finished') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Create Room Panel */}
          <section className="df-panel p-4 sm:p-5 lg:col-span-5 space-y-4">
            <h2 className="font-pixel text-xs sm:text-sm text-[#ffd84d]">
              Создать битву открытий
            </h2>

            <div className="space-y-2">
              <div className="text-xs font-bold text-[#e6e0c5]">Количество открытий карт</div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                {PACK_BATTLE_OPEN_OPTIONS.map((cnt) => {
                  const selected = openCount === cnt;
                  return (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => {
                        tacticalAudio.playClick();
                        setOpenCount(cnt);
                      }}
                      className={`min-h-[44px] py-2 font-tactical-mono text-xs sm:text-sm font-bold border cursor-pointer transition-colors ${
                        selected
                          ? 'bg-[#c8b252] text-[#14170f] border-[#ffd84d]'
                          : 'bg-[#1b2016] text-[#e6e0c5] border-[#635d38] hover:border-[#c8b252]'
                      }`}
                    >
                      ×{cnt}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-[#e6e0c5]">Участников в комнате</div>
              <div className="grid grid-cols-3 gap-2">
                {PACK_BATTLE_PLAYER_OPTIONS.map((cnt) => {
                  const selected = maxPlayers === cnt;
                  return (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => {
                        tacticalAudio.playClick();
                        setMaxPlayers(cnt);
                      }}
                      className={`min-h-[44px] py-2 font-tactical-mono text-xs sm:text-sm font-bold border flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        selected
                          ? 'bg-[#c8b252] text-[#14170f] border-[#ffd84d]'
                          : 'bg-[#1b2016] text-[#e6e0c5] border-[#635d38] hover:border-[#c8b252]'
                      }`}
                    >
                      <Users className="w-3.5 h-3.5 shrink-0" />
                      <span>{cnt} игр.</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="df-panel-dark p-3 space-y-1 text-xs font-tactical-mono text-[#d2ccb0]">
              <div className="flex justify-between">
                <span>Взнос за вход:</span>
                <strong className="text-[#ffd84d]">{entryCost} кр.</strong>
              </div>
              <div className="flex justify-between">
                <span>Победитель забирает:</span>
                <strong className="text-[#9be87a]">{openCount * maxPlayers} карт</strong>
              </div>
            </div>

            <button
              type="button"
              disabled={busy || arenaCredits < entryCost}
              onClick={() => void handleCreateRoom()}
              className="df-btn df-btn-green w-full min-h-[44px] py-2.5 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>
                {arenaCredits < entryCost
                  ? `Нужно ${entryCost} кр.`
                  : `Создать за ${entryCost} кр.`}
              </span>
            </button>
          </section>

          {/* Waiting Rooms List */}
          <section className="df-panel p-4 sm:p-5 lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-pixel text-xs sm:text-sm text-[#ffd84d]">
                Открытые комнаты ({waitingRooms.length})
              </h2>
              <button
                type="button"
                onClick={() => void onlineLobby.refreshLobby()}
                className="df-btn px-3 py-1.5 text-xs font-bold cursor-pointer"
              >
                Обновить
              </button>
            </div>

            {waitingRooms.length === 0 ? (
              <div className="df-panel-dark p-6 text-center text-xs sm:text-sm text-[#bdb696]">
                Открытых комнат пока нет — создайте свою битву и соперники подключатся в реальном времени.
              </div>
            ) : (
              <div className="space-y-2.5">
                {waitingRooms.map((room) => {
                  const alreadyIn = room.players.some((p) => p.playerId === playerId);
                  return (
                    <div
                      key={room.roomId}
                      className="df-panel-dark p-3.5 flex flex-wrap items-center justify-between gap-3 transition-[transform,border-color] duration-150 hover:border-[#c8b252] hover:-translate-y-0.5"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="font-bold text-sm text-[#f4f1e1] flex items-center gap-2">
                          <span>#{room.roomId}</span>
                          <span className="text-[#ffd84d] font-tactical-mono text-xs">
                            ×{room.openCount} откр.
                          </span>
                          <span className="text-[#9be87a] font-tactical-mono text-xs">
                            {room.players.length}/{room.maxPlayers} игр.
                          </span>
                        </div>
                        <div className="text-xs text-[#bdb696] truncate">
                          Игроки: {room.players.map((p) => p.displayName).join(', ')}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={busy || (!alreadyIn && arenaCredits < room.entryCost)}
                        onClick={() =>
                          alreadyIn
                            ? setSelectedRoomId(room.roomId)
                            : void handleJoinRoom(room.roomId)
                        }
                        className="df-btn df-btn-green min-h-[44px] px-4 py-2 text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer"
                      >
                        {alreadyIn ? 'Открыть' : `Войти · ${room.entryCost} кр.`}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Recent Finished Battles */}
            {recentFinishedRooms.length > 0 && (
              <div className="pt-2 border-t border-[#635d38] space-y-2">
                <div className="text-xs font-bold text-[#d2ccb0]">Недавние битвы</div>
                <div className="space-y-2">
                  {recentFinishedRooms.slice(0, 5).map((room) => (
                    <button
                      key={room.roomId}
                      type="button"
                      onClick={() => {
                        tacticalAudio.playClick();
                        setSelectedRoomId(room.roomId);
                      }}
                      className="w-full df-panel-dark p-2.5 flex items-center justify-between gap-2 text-left hover:border-[#c8b252] hover:-translate-y-0.5 cursor-pointer transition-[transform,border-color] duration-150"
                    >
                      <div className="text-xs text-[#e6e0c5] truncate">
                        <strong className="text-[#ffd84d]">#{room.roomId}</strong> · ×{room.openCount} ·
                        Победил <strong className="text-[#9be87a]">{room.winnerName}</strong>
                        {room.winReason === 'wheel' ? ' (Колесо)' : ''}
                      </div>
                      <span className="font-tactical-mono text-[11px] text-[#bdb696] shrink-0">
                        Банк {room.totalPotCardsCount} к.
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
