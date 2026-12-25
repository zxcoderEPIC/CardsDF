import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bomb,
  Check,
  Coins,
  Crown,
  Dices,
  Flag,
  Footprints,
  Gem,
  RotateCcw,
  ShieldAlert,
  Spade,
  Sparkles,
  Swords,
  Trophy,
} from 'lucide-react';
import {
  CASINO_MAX_BET,
  CASINO_MIN_BET,
  MINES_COUNT_PRESETS,
  MINES_GRID_SIZE,
  ROAD_DIFFICULTY_CONFIG,
  ROAD_TOTAL_LANES,
  calculateMinesMultiplier,
  calculateRoadMultiplier,
  type PublicMinesState,
  type PublicRoadState,
  type RoadDifficulty,
} from '../logic/casinoEngine';
import type { CardDefinition } from '../types/gacha';
import type { PackBattleRoom } from '../logic/packBattleEngine';
import type { OnlineLobbyState } from '../utils/onlineSocket';
import { buildAuthHeaders } from '../utils/telegramAuth';
import { tacticalAudio } from '../utils/audio';
import { PackBattleView } from './PackBattleView';
import { TwentyOneView } from './TwentyOneView';

const ROAD_CHARACTER_IMAGE = '/assets/aistudio/IMG_20261221_235658_775_7bc1598b.jpg';
const QUICK_BETS = [50, 100, 250, 500, 1000] as const;

type CasinoActiveView = 'hub' | 'mines' | 'road' | 'packbattle' | 'twentyone';

interface CasinoViewProps {
  allCards: CardDefinition[];
  playerId: string;
  playerName: string;
  isTelegramUser: boolean;
  credits: number;
  onlineLobby: OnlineLobbyState;
  onInspectCard: (card: CardDefinition) => void;
  onOpenLeaderboard: () => void;
  onCreditsChange: (delta: number, creditsAfter?: number) => void;
  onTwentyOneCreditsEarned: (creditsReward: number, creditsAfter?: number | null) => void;
  onSyncAfterBattle: (wonRoom: PackBattleRoom | null) => void;
}

function RoadCarSvg({
  variant = 'traffic',
  tone = 0,
}: {
  variant?: 'traffic' | 'crash' | 'revealed';
  tone?: number;
}) {
  const trafficPalettes = [
    { body: '#38bdf8', roof: '#0369a1' },
    { body: '#facc15', roof: '#a16207' },
    { body: '#a78bfa', roof: '#5b21b6' },
    { body: '#34d399', roof: '#065f46' },
  ];
  const palette = trafficPalettes[tone % trafficPalettes.length];
  const bodyColor =
    variant === 'crash'
      ? '#ef4444'
      : variant === 'revealed'
      ? '#f59e0b'
      : palette.body;
  const roofColor =
    variant === 'crash'
      ? '#991b1b'
      : variant === 'revealed'
      ? '#92400e'
      : palette.roof;

  return (
    <div className="relative flex flex-col items-center">
      {variant !== 'revealed' && (
        <div
          className="w-7 h-5 -mb-2 opacity-60 pointer-events-none"
          style={{
            background:
              variant === 'crash'
                ? 'radial-gradient(ellipse at bottom, rgba(248,113,113,0.75), transparent 72%)'
                : 'radial-gradient(ellipse at bottom, rgba(254,240,138,0.55), transparent 72%)',
          }}
        />
      )}
      <svg
        width="28"
        height="44"
        viewBox="0 0 28 44"
        aria-hidden="true"
        className="drop-shadow-[0_4px_6px_rgba(0,0,0,0.72)]"
      >
        <rect
          x="3"
          y="4"
          width="22"
          height="36"
          rx="6"
          fill={bodyColor}
          stroke="#0f172a"
          strokeWidth="1.8"
        />
        <rect x="6" y="11" width="16" height="18" rx="3" fill={roofColor} />
        <rect x="7.5" y="13" width="13" height="5.5" rx="1.2" fill="#e2e8f0" opacity="0.88" />
        <rect x="8.5" y="24" width="11" height="3.5" rx="1" fill="#cbd5e1" opacity="0.45" />
        <rect x="5" y="4" width="4.5" height="2.8" rx="1" fill="#fef08a" />
        <rect x="18.5" y="4" width="4.5" height="2.8" rx="1" fill="#fef08a" />
        <rect x="5" y="37" width="4.5" height="2.8" rx="1" fill="#fca5a5" />
        <rect x="18.5" y="37" width="4.5" height="2.8" rx="1" fill="#fca5a5" />
      </svg>
    </div>
  );
}

export function CasinoView({
  allCards,
  playerId,
  playerName,
  isTelegramUser,
  credits,
  onlineLobby,
  onInspectCard,
  onOpenLeaderboard,
  onCreditsChange,
  onTwentyOneCreditsEarned,
  onSyncAfterBattle,
}: CasinoViewProps) {
  const [activeView, setActiveView] = useState<CasinoActiveView>('hub');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Mines state
  const [minesBetInput, setMinesBetInput] = useState<string>('100');
  const [mineCount, setMineCount] = useState<number>(5);
  const [minesState, setMinesState] = useState<PublicMinesState | null>(null);
  const [lastRevealedCell, setLastRevealedCell] = useState<number | null>(null);
  const [minesBoomSeq, setMinesBoomSeq] = useState<number>(0);
  const [minesBanner, setMinesBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Road Crossing state & animations
  const [roadBetInput, setRoadBetInput] = useState<string>('100');
  const [roadDifficulty, setRoadDifficulty] = useState<RoadDifficulty>('medium');
  const [roadState, setRoadState] = useState<PublicRoadState | null>(null);
  const [roadBanner, setRoadBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [hopSeq, setHopSeq] = useState<number>(0);
  const [roadCrashSeq, setRoadCrashSeq] = useState<number>(0);
  const [isSteppingAnim, setIsSteppingAnim] = useState(false);
  const [charImageBroken, setCharImageBroken] = useState(false);

  const trackScrollRef = useRef<HTMLDivElement | null>(null);
  const timersRef = useRef<number[]>([]);
  const onCreditsChangeRef = useRef(onCreditsChange);
  onCreditsChangeRef.current = onCreditsChange;

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const loadCasinoState = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        playerId,
        playerName: playerName.trim() || 'Игрок',
      });
      const res = await fetch(`/api/game/casino/state?${qs.toString()}`, {
        headers: buildAuthHeaders(),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || 'Не удалось загрузить казино.');
      }
      const data = (await res.json()) as {
        credits?: number;
        mines?: PublicMinesState | null;
        road?: PublicRoadState | null;
      };
      setMinesState(data.mines ?? null);
      setRoadState(data.road ?? null);
      if (data.mines && data.mines.status === 'playing') {
        setMineCount(data.mines.mineCount);
        setMinesBetInput(String(data.mines.bet));
      }
      if (data.road && data.road.status === 'playing') {
        setRoadDifficulty(data.road.difficulty);
        setRoadBetInput(String(data.road.bet));
      }
      if (typeof data.credits === 'number') {
        onCreditsChangeRef.current(0, data.credits);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка соединения с сервером.');
    } finally {
      setLoading(false);
    }
  }, [playerId, playerName]);

  useEffect(() => {
    void loadCasinoState();
  }, [loadCasinoState]);

  const parseBet = (raw: string): number => {
    const val = Math.floor(Number(raw));
    if (!Number.isFinite(val)) return CASINO_MIN_BET;
    return Math.max(CASINO_MIN_BET, Math.min(CASINO_MAX_BET, val));
  };

  const applyBetHelper = (setter: (v: string) => void, mode: 'half' | 'double' | 'max', currentRaw: string) => {
    tacticalAudio.playClick();
    const cur = parseBet(currentRaw);
    if (mode === 'half') {
      setter(String(Math.max(CASINO_MIN_BET, Math.floor(cur / 2))));
    } else if (mode === 'double') {
      setter(String(Math.min(Math.max(CASINO_MIN_BET, credits), CASINO_MAX_BET, cur * 2)));
    } else {
      setter(String(Math.max(CASINO_MIN_BET, Math.min(CASINO_MAX_BET, credits))));
    }
  };

  // --- Mines Handlers ---
  const minesPlaying = minesState?.status === 'playing';
  const parsedMinesBet = parseBet(minesBetInput);
  const previewMinesNextMult = useMemo(() => {
    if (minesPlaying && minesState) {
      return minesState.nextMultiplier ?? minesState.multiplier;
    }
    return calculateMinesMultiplier(mineCount, 1);
  }, [mineCount, minesPlaying, minesState]);

  const handleMinesStart = async () => {
    if (busy || minesPlaying) return;
    const bet = parseBet(minesBetInput);
    if (credits < bet) {
      setMinesBanner({ type: 'err', text: `Недостаточно кредитов (нужно ${bet} кр.).` });
      return;
    }
    setBusy(true);
    setError(null);
    setMinesBanner(null);
    setLastRevealedCell(null);
    try {
      const res = await fetch('/api/game/casino/mines/start', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          playerId,
          playerName: playerName.trim() || 'Игрок',
          bet,
          mineCount,
        }),
      });
      const data = (await res.json()) as {
        mines?: PublicMinesState;
        creditsAfter?: number;
        creditsDelta?: number;
        error?: string;
      };
      if (!res.ok || !data.mines) {
        throw new Error(data.error || 'Не удалось начать раунд.');
      }
      tacticalAudio.playPullStart();
      setMinesState(data.mines);
      onCreditsChange(data.creditsDelta ?? -bet, data.creditsAfter);
    } catch (err) {
      setMinesBanner({ type: 'err', text: err instanceof Error ? err.message : 'Ошибка сервера.' });
    } finally {
      setBusy(false);
    }
  };

  const handleMinesReveal = async (cellIndex: number) => {
    if (busy || !minesState || minesState.status !== 'playing') return;
    if (minesState.revealedSafe.includes(cellIndex)) return;
    setBusy(true);
    setError(null);
    setMinesBanner(null);
    try {
      const res = await fetch('/api/game/casino/mines/reveal', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          playerId,
          playerName: playerName.trim() || 'Игрок',
          cellIndex,
        }),
      });
      const data = (await res.json()) as {
        mines?: PublicMinesState;
        hitMine?: boolean;
        creditsAfter?: number;
        creditsDelta?: number;
        error?: string;
      };
      if (!res.ok || !data.mines) {
        throw new Error(data.error || 'Не удалось открыть клетку.');
      }
      setLastRevealedCell(cellIndex);
      setMinesState(data.mines);
      onCreditsChange(data.creditsDelta ?? 0, data.creditsAfter);

      if (data.hitMine) {
        setMinesBoomSeq((s) => s + 1);
        tacticalAudio.playDefeat();
        setMinesBanner({
          type: 'err',
          text: `Бум! Попалась мина на клетке #${cellIndex + 1}. Ставка ${data.mines.bet.toLocaleString('ru-RU')} кр. сгорела.`,
        });
      } else if (data.mines.status === 'won') {
        tacticalAudio.playVictory();
        setMinesBanner({
          type: 'ok',
          text: `Все безопасные клетки открыты! Выигрыш: +${data.mines.payout.toLocaleString('ru-RU')} кр. (×${data.mines.multiplier})`,
        });
      } else {
        const opened = data.mines.revealedSafe.length;
        tacticalAudio.playCardReveal(Math.min(5, 1 + Math.floor(opened / 3)));
      }
    } catch (err) {
      setMinesBanner({ type: 'err', text: err instanceof Error ? err.message : 'Ошибка сервера.' });
    } finally {
      setBusy(false);
    }
  };

  const handleMinesCashout = async () => {
    if (busy || !minesState || minesState.status !== 'playing' || minesState.revealedSafe.length === 0) {
      return;
    }
    setBusy(true);
    setError(null);
    setMinesBanner(null);
    try {
      const res = await fetch('/api/game/casino/mines/cashout', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          playerId,
          playerName: playerName.trim() || 'Игрок',
        }),
      });
      const data = (await res.json()) as {
        mines?: PublicMinesState;
        creditsAfter?: number;
        creditsDelta?: number;
        error?: string;
      };
      if (!res.ok || !data.mines) {
        throw new Error(data.error || 'Не удалось забрать выигрыш.');
      }
      tacticalAudio.playVictory();
      setMinesState(data.mines);
      onCreditsChange(data.creditsDelta ?? data.mines.payout, data.creditsAfter);
      setMinesBanner({
        type: 'ok',
        text: `Выигрыш забран! +${data.mines.payout.toLocaleString('ru-RU')} кр. (×${data.mines.multiplier})`,
      });
    } catch (err) {
      setMinesBanner({ type: 'err', text: err instanceof Error ? err.message : 'Ошибка сервера.' });
    } finally {
      setBusy(false);
    }
  };

  // --- Road Crossing Handlers ---
  const roadPlaying = roadState?.status === 'playing';
  const parsedRoadBet = parseBet(roadBetInput);
  const roadLaneMultipliers = useMemo(
    () =>
      roadState?.laneMultipliers ??
      Array.from({ length: ROAD_TOTAL_LANES }, (_, idx) =>
        calculateRoadMultiplier(roadDifficulty, idx + 1)
      ),
    [roadDifficulty, roadState]
  );

  const characterTrackCol = useMemo(() => {
    if (!roadState) return 0;
    if (roadState.status === 'won') return ROAD_TOTAL_LANES + 1;
    return Math.max(0, Math.min(ROAD_TOTAL_LANES, roadState.currentLane));
  }, [roadState]);

  useEffect(() => {
    if (activeView !== 'road') return;
    const el = trackScrollRef.current;
    if (!el) return;
    const totalCols = ROAD_TOTAL_LANES + 2;
    const targetLeft = Math.max(
      0,
      ((characterTrackCol + 0.5) / totalCols) * el.scrollWidth - el.clientWidth / 2
    );
    el.scrollTo({ left: targetLeft, behavior: 'smooth' });
  }, [activeView, characterTrackCol]);

  const handleRoadStart = async () => {
    if (busy || isSteppingAnim || roadPlaying) return;
    const bet = parseBet(roadBetInput);
    if (credits < bet) {
      setRoadBanner({ type: 'err', text: `Недостаточно кредитов (нужно ${bet} кр.).` });
      return;
    }
    setBusy(true);
    setError(null);
    setRoadBanner(null);
    try {
      const res = await fetch('/api/game/casino/road/start', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          playerId,
          playerName: playerName.trim() || 'Игрок',
          bet,
          difficulty: roadDifficulty,
        }),
      });
      const data = (await res.json()) as {
        road?: PublicRoadState;
        creditsAfter?: number;
        creditsDelta?: number;
        error?: string;
      };
      if (!res.ok || !data.road) {
        throw new Error(data.error || 'Не удалось начать переход дороги.');
      }
      tacticalAudio.playPullStart();
      setRoadState(data.road);
      setHopSeq((s) => s + 1);
      onCreditsChange(data.creditsDelta ?? -bet, data.creditsAfter);
    } catch (err) {
      setRoadBanner({ type: 'err', text: err instanceof Error ? err.message : 'Ошибка сервера.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRoadStep = async () => {
    if (busy || isSteppingAnim || !roadState || roadState.status !== 'playing') return;
    setBusy(true);
    setIsSteppingAnim(true);
    setError(null);
    setRoadBanner(null);
    try {
      const res = await fetch('/api/game/casino/road/step', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          playerId,
          playerName: playerName.trim() || 'Игрок',
        }),
      });
      const data = (await res.json()) as {
        road?: PublicRoadState;
        crashed?: boolean;
        creditsAfter?: number;
        creditsDelta?: number;
        error?: string;
      };
      if (!res.ok || !data.road) {
        throw new Error(data.error || 'Не удалось сделать шаг.');
      }
      setRoadState(data.road);
      setHopSeq((s) => s + 1);
      onCreditsChange(data.creditsDelta ?? 0, data.creditsAfter);

      if (data.crashed) {
        setRoadCrashSeq((s) => s + 1);
        tacticalAudio.playDefeat();
        setRoadBanner({
          type: 'err',
          text: `Сбила машина на полосе #${data.road.currentLane}! Ставка ${data.road.bet.toLocaleString('ru-RU')} кр. проиграна.`,
        });
      } else if (data.road.status === 'won') {
        tacticalAudio.playVictory();
        setRoadBanner({
          type: 'ok',
          text: `Дорога пройдена до конца! Выигрыш: +${data.road.payout.toLocaleString('ru-RU')} кр. (×${data.road.multiplier})`,
        });
      } else {
        tacticalAudio.playCardReveal(Math.min(5, 1 + Math.floor(data.road.currentLane / 2)));
      }

      const tid = window.setTimeout(() => {
        setIsSteppingAnim(false);
      }, 340);
      timersRef.current.push(tid);
    } catch (err) {
      setIsSteppingAnim(false);
      setRoadBanner({ type: 'err', text: err instanceof Error ? err.message : 'Ошибка сервера.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRoadCashout = async () => {
    if (busy || isSteppingAnim || !roadState || roadState.status !== 'playing' || roadState.currentLane <= 0) {
      return;
    }
    setBusy(true);
    setError(null);
    setRoadBanner(null);
    try {
      const res = await fetch('/api/game/casino/road/cashout', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          playerId,
          playerName: playerName.trim() || 'Игрок',
        }),
      });
      const data = (await res.json()) as {
        road?: PublicRoadState;
        creditsAfter?: number;
        creditsDelta?: number;
        error?: string;
      };
      if (!res.ok || !data.road) {
        throw new Error(data.error || 'Не удалось забрать выигрыш.');
      }
      tacticalAudio.playVictory();
      setRoadState(data.road);
      onCreditsChange(data.creditsDelta ?? data.road.payout, data.creditsAfter);
      setRoadBanner({
        type: 'ok',
        text: `Успешный выход с дороги! Забрано +${data.road.payout.toLocaleString('ru-RU')} кр. (×${data.road.multiplier})`,
      });
    } catch (err) {
      setRoadBanner({ type: 'err', text: err instanceof Error ? err.message : 'Ошибка сервера.' });
    } finally {
      setBusy(false);
    }
  };

  const waitingBattlesCount = useMemo(
    () => onlineLobby.packBattleRooms.filter((r) => r.status === 'waiting').length,
    [onlineLobby.packBattleRooms]
  );

  const headerTitle =
    activeView === 'hub'
      ? 'Казино · Игровые режимы'
      : activeView === 'mines'
      ? 'Казино · Сапёр 5×5'
      : activeView === 'road'
      ? 'Казино · Переход дороги'
      : activeView === 'packbattle'
      ? 'Казино · Пак-батл'
      : 'Казино · 21 (Очко)';

  const headerSubtitle =
    activeView === 'hub'
      ? 'Выберите режим — мины, переход дороги, батл паков или карточная игра 21'
      : activeView === 'packbattle'
      ? 'Открывайте паки с другими игроками и забирайте весь банк'
      : activeView === 'twentyone'
      ? 'Наберите ближе к 21, побеждайте бота и зарабатывайте кредиты и рейтинг'
      : 'Ставьте кредиты и забирайте множитель до попадания в ловушку';

  return (
    <div className="w-full">
      <div className="max-w-7xl mx-auto px-4 pt-5 space-y-4">
        {/* Header Bar */}
        <section className="df-panel p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              {activeView !== 'hub' ? (
                <button
                  type="button"
                  onClick={() => {
                    tacticalAudio.playClick();
                    setActiveView('hub');
                  }}
                  className="df-btn min-h-[44px] px-3.5 py-2 text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                  <span>Все игры</span>
                </button>
              ) : (
                <div className="w-11 h-11 df-panel-dark border-2 border-[#f2cb46] flex items-center justify-center shrink-0">
                  <Dices className="w-5 h-5 text-[#ffd84d]" />
                </div>
              )}
              <div className="min-w-0">
                <h1 className="font-pixel text-sm sm:text-base text-[#ffd84d] df-text-shadow">
                  {headerTitle}
                </h1>
                <p className="text-xs text-[#d2ccb0] mt-0.5 leading-snug">{headerSubtitle}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {activeView !== 'hub' && (
                <div className="flex flex-wrap items-center gap-1 bg-[#151811] p-1 border border-[#595434]">
                  <button
                    type="button"
                    onClick={() => {
                      tacticalAudio.playClick();
                      setActiveView('mines');
                    }}
                    className={`df-btn min-h-[40px] px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      activeView === 'mines' ? 'df-btn-amber' : ''
                    }`}
                  >
                    <Bomb className="w-3.5 h-3.5 shrink-0" />
                    <span>Мины</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      tacticalAudio.playClick();
                      setActiveView('road');
                    }}
                    className={`df-btn min-h-[40px] px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      activeView === 'road' ? 'df-btn-green' : ''
                    }`}
                  >
                    <Footprints className="w-3.5 h-3.5 shrink-0" />
                    <span>Дорога</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      tacticalAudio.playClick();
                      setActiveView('packbattle');
                    }}
                    className={`df-btn min-h-[40px] px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      activeView === 'packbattle' ? 'df-btn-amber' : ''
                    }`}
                  >
                    <Swords className="w-3.5 h-3.5 shrink-0" />
                    <span>Батл</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      tacticalAudio.playClick();
                      setActiveView('twentyone');
                    }}
                    className={`df-btn min-h-[40px] px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      activeView === 'twentyone' ? 'df-btn-green' : ''
                    }`}
                  >
                    <Spade className="w-3.5 h-3.5 shrink-0" />
                    <span>21</span>
                  </button>
                </div>
              )}

              <div className="df-panel-dark px-3.5 py-2 flex items-center gap-2 font-tactical-mono text-xs sm:text-sm text-[#ffd84d]">
                <Coins className="w-4 h-4 shrink-0" />
                <span className="font-bold">{credits.toLocaleString('ru-RU')} кр.</span>
              </div>
            </div>
          </div>
        </section>

        {error && activeView !== 'packbattle' && activeView !== 'twentyone' && (
          <div className="df-panel-dark p-3 border-[#e05252] text-xs sm:text-sm text-[#ff9b9b] animate-feedback-pop">
            {error}
          </div>
        )}
      </div>

      {activeView === 'packbattle' ? (
        <div key="packbattle" className="animate-view-enter">
          <PackBattleView
            allCards={allCards}
            playerId={playerId}
            playerName={playerName}
            isTelegramUser={isTelegramUser}
            credits={credits}
            onlineLobby={onlineLobby}
            onInspectCard={onInspectCard}
            onCreditsChange={onCreditsChange}
            onSyncAfterBattle={onSyncAfterBattle}
          />
        </div>
      ) : activeView === 'twentyone' ? (
        <div key="twentyone" className="animate-view-enter">
          <TwentyOneView
            allCards={allCards}
            playerId={playerId}
            playerName={playerName}
            onInspectCard={onInspectCard}
            onOpenLeaderboard={onOpenLeaderboard}
            onCreditsEarned={onTwentyOneCreditsEarned}
          />
        </div>
      ) : (
        <div className="max-w-7xl mx-auto px-4 pt-4 pb-5 space-y-4">
          {loading ? (
            <div className="df-panel p-8 text-center text-sm text-[#d2ccb0]">
              Загрузка игрового зала...
            </div>
          ) : activeView === 'hub' ? (
        /* ==================== CASINO HUB / GAME SELECTOR ==================== */
        <section
          key="hub"
          className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch animate-view-enter"
        >
          {/* Card 1: Mines */}
          <button
            type="button"
            onClick={() => {
              tacticalAudio.playClick();
              setActiveView('mines');
            }}
            className="group relative overflow-hidden df-panel text-left min-h-[300px] sm:min-h-[340px] flex flex-col justify-end p-5 sm:p-6 cursor-pointer transition-transform duration-200 hover:-translate-y-1 hover:border-[#ffd84d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd84d]"
          >
            {/* Atmospheric Mines Scene */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle at 72% 28%, rgba(239, 68, 68, 0.28) 0%, rgba(24, 59, 34, 0.45) 44%, rgba(16, 20, 14, 0.98) 100%)',
              }}
            />

            {/* Illustrated 4x3 Mini Grid Art */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-6 right-5 sm:right-7 grid grid-cols-4 gap-2 opacity-90 transition-transform duration-300 group-hover:scale-105 group-hover:-rotate-2"
              style={{ transform: 'perspective(540px) rotateX(16deg) rotateZ(-6deg)' }}
            >
              {[
                'gem', 'hidden', 'gem', 'mine',
                'hidden', 'gem', 'hidden', 'gem',
                'gem', 'mine', 'gem', 'hidden',
              ].map((cell, i) => (
                <div
                  key={i}
                  className={`w-11 h-11 sm:w-12 sm:h-12 border-2 flex items-center justify-center ${
                    cell === 'gem'
                      ? 'bg-[#183b22]/90 border-[#6ee64f] text-[#9be87a] shadow-[0_0_12px_rgba(110,230,79,0.28)]'
                      : cell === 'mine'
                      ? 'bg-[#5d151b]/90 border-[#f87171] text-[#fca5a5] shadow-[0_0_12px_rgba(239,68,68,0.3)]'
                      : 'bg-[#252c1b]/90 border-[#68633d] text-[#7d774a]'
                  }`}
                >
                  {cell === 'gem' ? (
                    <Gem className="w-5 h-5" />
                  ) : cell === 'mine' ? (
                    <Bomb className="w-5 h-5" />
                  ) : (
                    <span className="w-2 h-2 bg-[#5c6148]/60" />
                  )}
                </div>
              ))}
            </div>

            <div className="df-card-sheen" />

            {/* Measured Bottom Contrast Scrim */}
            <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#0d100a] via-[#0d100a]/90 to-transparent pointer-events-none" />

            <div className="relative z-10 space-y-2">
              <div className="text-xs font-tactical-mono text-[#d2ccb0]">
                {minesPlaying && minesState ? (
                  <span className="text-[#ffd84d] font-bold">
                    Активная партия · ×{minesState.multiplier.toFixed(2)} ({minesState.bet.toLocaleString('ru-RU')} кр.)
                  </span>
                ) : (
                  <span>Поле 5×5 · Настройка 1–24 мин · Множитель до ×24+</span>
                )}
              </div>

              <div className="flex items-end justify-between gap-4">
                <div>
                  <h2 className="font-pixel text-xl sm:text-2xl text-[#ffd84d] df-text-shadow">
                    Мины
                  </h2>
                  <p className="text-xs sm:text-sm text-[#e6e0c5] mt-1 max-w-md leading-snug">
                    Открывайте безопасные кристаллы один за другим и забирайте куш в любой момент.
                  </p>
                </div>
                <span className="df-btn df-btn-amber px-4 py-2.5 text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap">
                  <span>{minesPlaying ? 'Продолжить' : 'Открыть'}</span>
                  <ArrowRight className="w-4 h-4" />
                </span>
              </div>
            </div>
          </button>

          {/* Card 2: Road Crossing */}
          <button
            type="button"
            onClick={() => {
              tacticalAudio.playClick();
              setActiveView('road');
            }}
            className="group relative overflow-hidden df-panel text-left min-h-[300px] sm:min-h-[340px] flex flex-col justify-end p-5 sm:p-6 cursor-pointer transition-transform duration-200 hover:-translate-y-1 hover:border-[#6ee64f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6ee64f]"
          >
            {/* Atmospheric Highway Scene */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle at 75% 24%, rgba(56, 189, 248, 0.24) 0%, rgba(28, 51, 34, 0.45) 45%, rgba(16, 20, 14, 0.98) 100%)',
              }}
            />

            {/* Illustrated Road Preview with Animated Lanes, Car & User Character */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-4 right-5 sm:right-7 w-56 sm:w-64 h-44 border border-[#595434] bg-[#161a1d]/90 overflow-hidden grid grid-cols-4 transition-transform duration-300 group-hover:scale-105"
            >
              {[0, 1, 2, 3].map((lane) => (
                <div
                  key={lane}
                  className="relative border-r border-dashed border-[#e6e0c5]/25 flex items-center justify-center overflow-hidden"
                >
                  {lane === 1 && (
                    <div className="animate-road-traffic-down" style={{ animationDelay: '-0.8s' }}>
                      <RoadCarSvg variant="traffic" tone={1} />
                    </div>
                  )}
                  {lane === 3 && (
                    <div className="animate-road-traffic-up" style={{ animationDelay: '-1.2s' }}>
                      <RoadCarSvg variant="crash" />
                    </div>
                  )}
                  {lane === 2 && (
                    <div className="relative z-10 w-12 h-12 rounded-full overflow-hidden border-2 border-[#ffd84d] shadow-[0_6px_14px_rgba(0,0,0,0.85)] transition-transform duration-300 group-hover:-translate-y-2">
                      {!charImageBroken ? (
                        <img
                          src={ROAD_CHARACTER_IMAGE}
                          alt="Персонаж на дороге"
                          referrerPolicy="no-referrer"
                          onError={() => setCharImageBroken(true)}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-[#be185d] text-white font-bold text-xs">
                          DF
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="df-card-sheen" />

            {/* Measured Bottom Contrast Scrim */}
            <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#0d100a] via-[#0d100a]/90 to-transparent pointer-events-none" />

            <div className="relative z-10 space-y-2">
              <div className="text-xs font-tactical-mono text-[#d2ccb0]">
                {roadPlaying && roadState ? (
                  <span className="text-[#9be87a] font-bold">
                    Активный забег · полоса {roadState.currentLane}/{ROAD_TOTAL_LANES} (×{roadState.multiplier.toFixed(2)})
                  </span>
                ) : (
                  <span>8 полос · 3 уровня риска · Множитель до ×150+</span>
                )}
              </div>

              <div className="flex items-end justify-between gap-4">
                <div>
                  <h2 className="font-pixel text-xl sm:text-2xl text-[#9be87a] df-text-shadow">
                    Переход дороги
                  </h2>
                  <p className="text-xs sm:text-sm text-[#e6e0c5] mt-1 max-w-md leading-snug">
                    Перепрыгивайте оживлённые полосы трассы с персонажем и забирайте выигрыш до столкновения.
                  </p>
                </div>
                <span className="df-btn df-btn-green px-4 py-2.5 text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap">
                  <span>{roadPlaying ? 'Продолжить' : 'Открыть'}</span>
                  <ArrowRight className="w-4 h-4" />
                </span>
              </div>
            </div>
          </button>

          {/* Card 3: Pack Battle */}
          <button
            type="button"
            onClick={() => {
              tacticalAudio.playClick();
              setActiveView('packbattle');
            }}
            className="group relative overflow-hidden df-panel text-left min-h-[290px] sm:min-h-[320px] flex flex-col justify-end p-5 sm:p-6 cursor-pointer transition-transform duration-200 hover:-translate-y-1 hover:border-[#f87171] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f87171]"
          >
            {/* Atmospheric Battle Backdrop */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle at 74% 28%, rgba(239, 68, 68, 0.25) 0%, rgba(217, 138, 24, 0.24) 46%, rgba(16, 20, 14, 0.98) 100%)',
              }}
            />

            {/* Illustrated Pack Battle Duel + Crown Preview */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-5 right-6 sm:right-8 flex items-center gap-3 transition-transform duration-300 group-hover:scale-105"
            >
              <div className="w-16 h-22 sm:w-20 sm:h-28 border-2 border-[#f2cb46] bg-[#2a311f]/95 shadow-[0_8px_18px_rgba(0,0,0,0.65)] flex flex-col items-center justify-center gap-1 -rotate-6 transition-transform duration-300 group-hover:-rotate-12">
                <Crown className="w-6 h-6 text-[#ffd84d]" />
                <span className="font-tactical-mono text-[11px] font-extrabold text-[#ffd84d]">5★</span>
              </div>
              <Swords className="w-7 h-7 text-[#f87171] drop-shadow-[0_2px_8px_rgba(239,68,68,0.6)]" />
              <div className="w-16 h-22 sm:w-20 sm:h-28 border-2 border-[#9be87a] bg-[#183b22]/95 shadow-[0_8px_18px_rgba(0,0,0,0.65)] flex flex-col items-center justify-center gap-1 rotate-6 transition-transform duration-300 group-hover:rotate-12">
                <Sparkles className="w-6 h-6 text-[#9be87a]" />
                <span className="font-tactical-mono text-[11px] font-extrabold text-[#9be87a]">×25</span>
              </div>
            </div>

            <div className="df-card-sheen" />

            <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#0d100a] via-[#0d100a]/90 to-transparent pointer-events-none" />

            <div className="relative z-10 space-y-2">
              <div className="text-xs font-tactical-mono text-[#d2ccb0]">
                {waitingBattlesCount > 0 ? (
                  <span className="text-[#ffd84d] font-bold">
                    Активных комнат: {waitingBattlesCount} · до 4 игроков · Колесо Фортуны
                  </span>
                ) : (
                  <span>1–25 паков · 2–4 игрока · Все карты победителю</span>
                )}
              </div>

              <div className="flex items-end justify-between gap-4">
                <div>
                  <h2 className="font-pixel text-xl sm:text-2xl text-[#ffd84d] df-text-shadow">
                    Пак-батл
                  </h2>
                  <p className="text-xs sm:text-sm text-[#e6e0c5] mt-1 max-w-md leading-snug">
                    Соревнуйтесь с другими игроками в открытии паков и забирайте весь призовой банк.
                  </p>
                </div>
                <span className="df-btn df-btn-amber px-4 py-2.5 text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap">
                  <span>Открыть</span>
                  <ArrowRight className="w-4 h-4" />
                </span>
              </div>
            </div>
          </button>

          {/* Card 4: 21 (Blackjack) */}
          <button
            type="button"
            onClick={() => {
              tacticalAudio.playClick();
              setActiveView('twentyone');
            }}
            className="group relative overflow-hidden df-panel text-left min-h-[290px] sm:min-h-[320px] flex flex-col justify-end p-5 sm:p-6 cursor-pointer transition-transform duration-200 hover:-translate-y-1 hover:border-[#9be87a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9be87a]"
          >
            {/* Atmospheric Blackjack Felt Backdrop */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle at 75% 26%, rgba(54, 172, 29, 0.28) 0%, rgba(28, 51, 34, 0.45) 48%, rgba(16, 20, 14, 0.98) 100%)',
              }}
            />

            {/* Illustrated 21 Fanned Cards Preview */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-5 right-7 sm:right-9 flex items-center transition-transform duration-300 group-hover:scale-105"
            >
              <div className="w-16 h-24 sm:w-20 sm:h-28 border-2 border-[#c8b252] bg-[#1f2618] shadow-[0_8px_18px_rgba(0,0,0,0.7)] flex flex-col items-center justify-between p-2 -rotate-12 transition-transform duration-300 group-hover:-rotate-[16deg]">
                <span className="self-start font-tactical-mono text-xs font-extrabold text-[#ffd84d]">A</span>
                <Spade className="w-6 h-6 text-[#ffd84d]" />
                <span className="self-end font-tactical-mono text-[10px] text-[#bdb696]">11</span>
              </div>
              <div className="w-16 h-24 sm:w-20 sm:h-28 -ml-6 border-2 border-[#6ee64f] bg-[#183b22] shadow-[0_10px_22px_rgba(0,0,0,0.75)] flex flex-col items-center justify-between p-2 rotate-6 transition-transform duration-300 group-hover:rotate-12">
                <span className="self-start font-tactical-mono text-xs font-extrabold text-[#9be87a]">10</span>
                <span className="font-pixel text-lg text-[#9be87a]">21</span>
                <span className="self-end font-tactical-mono text-[10px] text-[#bbf7d0]">ОЧКО</span>
              </div>
            </div>

            <div className="df-card-sheen" />

            <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#0d100a] via-[#0d100a]/90 to-transparent pointer-events-none" />

            <div className="relative z-10 space-y-2">
              <div className="text-xs font-tactical-mono text-[#d2ccb0]">
                <span>Рейтинговая игра · Карточная колода · Награда в кредитах</span>
              </div>

              <div className="flex items-end justify-between gap-4">
                <div>
                  <h2 className="font-pixel text-xl sm:text-2xl text-[#9be87a] df-text-shadow">
                    21 (Очко)
                  </h2>
                  <p className="text-xs sm:text-sm text-[#e6e0c5] mt-1 max-w-md leading-snug">
                    Добирайте карты до 21, переигрывайте дилера и поднимайтесь в рейтинге игроков.
                  </p>
                </div>
                <span className="df-btn df-btn-green px-4 py-2.5 text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap">
                  <span>Открыть</span>
                  <ArrowRight className="w-4 h-4" />
                </span>
              </div>
            </div>
          </button>
        </section>
      ) : activeView === 'mines' ? (
        /* ==================== MINES GAME ==================== */
        <div key="mines" className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start animate-view-enter">
          {/* Controls */}
          <section className="lg:col-span-5 df-panel p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#635d38] pb-3">
              <div>
                <h2 className="font-pixel text-xs sm:text-sm text-[#ffd84d]">Сапёр · 5×5</h2>
                <p className="text-xs text-[#bdb696] mt-0.5">
                  Открывайте кристаллы и забирайте выигрыш до взрыва
                </p>
              </div>
              <span className="font-tactical-mono text-xs font-bold text-[#9be87a]">
                Мин: {minesPlaying && minesState ? minesState.mineCount : mineCount}
              </span>
            </div>

            {/* Bet Input */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="mines-bet-input" className="font-bold text-[#e6e0c5]">
                  Ставка (кредиты)
                </label>
                <span className="font-tactical-mono text-[#bdb696]">
                  Мин {CASINO_MIN_BET} · Макс {Math.min(CASINO_MAX_BET, credits).toLocaleString('ru-RU')}
                </span>
              </div>
              <div className="flex gap-2">
                <input
                  id="mines-bet-input"
                  type="number"
                  min={CASINO_MIN_BET}
                  max={CASINO_MAX_BET}
                  disabled={minesPlaying || busy}
                  value={minesBetInput}
                  onChange={(e) => setMinesBetInput(e.target.value)}
                  className="flex-1 min-h-[44px] bg-[#14170f] border-2 border-[#595434] focus:border-[#f2cb46] outline-none px-3 font-tactical-mono text-sm font-bold text-[#ffd84d] disabled:opacity-60"
                />
                <button
                  type="button"
                  disabled={minesPlaying || busy}
                  onClick={() => applyBetHelper(setMinesBetInput, 'half', minesBetInput)}
                  className="df-btn min-h-[44px] px-3 text-xs font-tactical-mono font-bold cursor-pointer"
                >
                  ½
                </button>
                <button
                  type="button"
                  disabled={minesPlaying || busy}
                  onClick={() => applyBetHelper(setMinesBetInput, 'double', minesBetInput)}
                  className="df-btn min-h-[44px] px-3 text-xs font-tactical-mono font-bold cursor-pointer"
                >
                  ×2
                </button>
                <button
                  type="button"
                  disabled={minesPlaying || busy}
                  onClick={() => applyBetHelper(setMinesBetInput, 'max', minesBetInput)}
                  className="df-btn min-h-[44px] px-3 text-xs font-tactical-mono font-bold cursor-pointer"
                >
                  Макс
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_BETS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    disabled={minesPlaying || busy}
                    onClick={() => {
                      tacticalAudio.playClick();
                      setMinesBetInput(String(amt));
                    }}
                    className={`min-h-[34px] px-2.5 text-xs font-tactical-mono font-bold border cursor-pointer transition-colors ${
                      parsedMinesBet === amt
                        ? 'bg-[#c8b252] text-[#14170f] border-[#ffd84d]'
                        : 'bg-[#171b11] text-[#e6e0c5] border-[#595434] hover:border-[#c8b252]'
                    } disabled:opacity-50`}
                  >
                    {amt}
                  </button>
                ))}
              </div>
            </div>

            {/* Mine Count Selector */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#e6e0c5]">Количество мин на поле</span>
                <span className="font-tactical-mono text-[#ffd84d] font-bold">
                  1-й ход: ×{calculateMinesMultiplier(mineCount, 1)}
                </span>
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {MINES_COUNT_PRESETS.map((cnt) => {
                  const selected = mineCount === cnt;
                  return (
                    <button
                      key={cnt}
                      type="button"
                      disabled={minesPlaying || busy}
                      onClick={() => {
                        tacticalAudio.playClick();
                        setMineCount(cnt);
                      }}
                      className={`min-h-[42px] font-tactical-mono text-xs font-bold border cursor-pointer transition-colors ${
                        selected
                          ? 'bg-[#c8b252] text-[#14170f] border-[#ffd84d]'
                          : 'bg-[#171b11] text-[#e6e0c5] border-[#595434] hover:border-[#c8b252]'
                      } disabled:opacity-50`}
                    >
                      {cnt}
                    </button>
                  );
                })}
              </div>
              <input
                type="range"
                min={1}
                max={24}
                disabled={minesPlaying || busy}
                value={mineCount}
                onChange={(e) => setMineCount(Number(e.target.value))}
                aria-label="Количество мин от 1 до 24"
                className="w-full accent-[#f2cb46] cursor-pointer"
              />
            </div>

            {/* Live Round Metrics */}
            <div className="df-panel-dark p-3.5 space-y-2 text-xs font-tactical-mono">
              <div className="flex items-center justify-between">
                <span className="text-[#bdb696]">Открыто кристаллов</span>
                <span className="text-[#f4f1e1] font-bold">
                  {minesState
                    ? `${minesState.revealedSafe.length} / ${MINES_GRID_SIZE - minesState.mineCount}`
                    : `0 / ${MINES_GRID_SIZE - mineCount}`}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#bdb696]">Текущий множитель</span>
                <span
                  key={minesState?.multiplier ?? 1}
                  className="text-[#ffd84d] font-bold inline-block animate-multiplier-pop"
                >
                  ×{minesState ? minesState.multiplier.toFixed(2) : '1.00'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#bdb696]">Следующий шаг</span>
                <span className="text-[#9be87a] font-bold">×{previewMinesNextMult.toFixed(2)}</span>
              </div>
            </div>

            {/* Action CTA */}
            {minesPlaying && minesState ? (
              <button
                type="button"
                disabled={busy || minesState.revealedSafe.length === 0}
                onClick={() => void handleMinesCashout()}
                className="df-btn df-btn-amber w-full min-h-[48px] py-3 px-4 text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Coins className="w-4 h-4 shrink-0" />
                <span>
                  {minesState.revealedSafe.length === 0
                    ? 'Откройте хотя бы 1 клетку'
                    : `Забрать ${minesState.payout.toLocaleString('ru-RU')} кр. (×${minesState.multiplier.toFixed(2)})`}
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled={busy || credits < parsedMinesBet}
                onClick={() => void handleMinesStart()}
                className="df-btn df-btn-green w-full min-h-[48px] py-3 px-4 text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>
                  {credits < parsedMinesBet
                    ? `Нужно ${parsedMinesBet.toLocaleString('ru-RU')} кр.`
                    : `${minesState ? 'Играть снова' : 'Начать игру'} · ${parsedMinesBet.toLocaleString('ru-RU')} кр.`}
                </span>
              </button>
            )}

            {minesBanner && (
              <div
                className={`df-panel-dark p-3 text-xs sm:text-sm border animate-feedback-pop ${
                  minesBanner.type === 'ok'
                    ? 'border-[#63b252] text-[#9be87a]'
                    : 'border-[#e05252] text-[#ff9b9b]'
                }`}
              >
                {minesBanner.text}
              </div>
            )}
          </section>

          {/* 5x5 Board with 3D Flip + Shockwave */}
          <section className="lg:col-span-7 df-panel p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#635d38] pb-3 mb-4">
              <div className="flex items-center gap-2">
                <Gem className="w-4 h-4 text-[#9be87a]" />
                <span className="font-pixel text-xs sm:text-sm text-[#f4f1e1]">
                  Поле 5×5
                </span>
              </div>
              <span className="text-xs font-tactical-mono text-[#d2ccb0]">
                {minesPlaying
                  ? 'Выберите закрытую клетку'
                  : minesState?.status === 'busted'
                  ? 'Раунд окончен — показаны все мины'
                  : minesState
                  ? 'Выигрыш зачислен — можно играть снова'
                  : 'Сделайте ставку и нажмите «Начать игру»'}
              </span>
            </div>

            <div
              key={minesBoomSeq}
              className={`grid grid-cols-5 gap-2 sm:gap-3 max-w-[480px] mx-auto ${
                minesBoomSeq > 0 && minesState?.status === 'busted' ? 'animate-board-shake' : ''
              }`}
              role="grid"
              aria-label="Игровое поле Мины 5 на 5"
            >
              {Array.from({ length: MINES_GRID_SIZE }).map((_, idx) => {
                const isSafeOpened = Boolean(minesState?.revealedSafe.includes(idx));
                const isHitMine = minesState?.hitMineIndex === idx;
                const isRevealedMine =
                  Boolean(
                    minesState &&
                      minesState.status !== 'playing' &&
                      minesState.mineIndices?.includes(idx)
                  );
                const isUnopenedPreviewSafe = Boolean(
                  minesState &&
                    minesState.status !== 'playing' &&
                    !isSafeOpened &&
                    !isRevealedMine
                );
                const canClick = Boolean(minesPlaying && !busy && !isSafeOpened);
                const waveDelayMs = ((idx % 5) + Math.floor(idx / 5)) * 28;
                const isFreshSafe = isSafeOpened && lastRevealedCell === idx;

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={!canClick}
                    onClick={() => void handleMinesReveal(idx)}
                    aria-label={
                      isSafeOpened
                        ? `Клетка ${idx + 1}: кристалл`
                        : isHitMine || isRevealedMine
                        ? `Клетка ${idx + 1}: мина`
                        : `Открыть клетку ${idx + 1}`
                    }
                    style={
                      !isHitMine && (isRevealedMine || isUnopenedPreviewSafe)
                        ? { animationDelay: `${waveDelayMs}ms` }
                        : undefined
                    }
                    className={`aspect-square min-h-[48px] border-2 flex items-center justify-center relative overflow-hidden select-none transition-[transform,border-color,background-color,box-shadow] duration-150 ${
                      isHitMine
                        ? 'bg-[#6b161b] border-[#ff5252] text-[#ff9b9b] animate-casino-boom shadow-[0_0_20px_rgba(239,68,68,0.55)]'
                        : isRevealedMine
                        ? 'bg-[#3b1818] border-[#b91c1c]/80 text-[#fca5a5] animate-casino-wave-reveal'
                        : isSafeOpened
                        ? `bg-[#183b22] border-[#6ee64f] text-[#9be87a] shadow-[inset_0_0_14px_rgba(110,230,79,0.28)] ${
                            isFreshSafe ? 'animate-casino-tile-pop' : ''
                          }`
                        : isUnopenedPreviewSafe
                        ? 'bg-[#172119]/75 border-[#3f523d] text-[#6ee64f]/45 animate-casino-wave-reveal'
                        : canClick
                        ? 'bg-[#2a311f] border-[#7d774a] hover:border-[#ffd84d] hover:bg-[#353d27] hover:-translate-y-0.5 active:translate-y-0.5 cursor-pointer shadow-[0_3px_0_#11140c]'
                        : 'bg-[#1b2016] border-[#434832] text-[#5c6148]'
                    }`}
                  >
                    {/* Shockwave Ripple Ring on Fresh Open or Explosion */}
                    {isFreshSafe && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-1.5 rounded-full border-2 border-[#9be87a] animate-casino-ripple"
                      />
                    )}
                    {isHitMine && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-1 rounded-full border-2 border-[#ff5252] animate-casino-ripple"
                      />
                    )}

                    {isHitMine || isRevealedMine ? (
                      <Bomb className="w-6 h-6 sm:w-7 sm:h-7 relative z-10" />
                    ) : isSafeOpened ? (
                      <Gem className="w-6 h-6 sm:w-7 sm:h-7 relative z-10 drop-shadow-[0_2px_6px_rgba(110,230,79,0.65)]" />
                    ) : isUnopenedPreviewSafe ? (
                      <Gem className="w-4 h-4 sm:w-5 sm:h-5 opacity-60 relative z-10" />
                    ) : (
                      <span className="font-tactical-mono text-[11px] font-bold text-[#7d774a]">
                        {idx + 1}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      ) : (
        /* ==================== ROAD CROSSING GAME ==================== */
        <div key="road" className="space-y-4 animate-view-enter">
          {/* Control Strip */}
          <section className="df-panel p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
              {/* Bet */}
              <div className="lg:col-span-5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="road-bet-input" className="font-bold text-[#e6e0c5]">
                    Ставка на переход (кредиты)
                  </label>
                  <span className="font-tactical-mono text-[#bdb696]">
                    Макс {Math.min(CASINO_MAX_BET, credits).toLocaleString('ru-RU')}
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    id="road-bet-input"
                    type="number"
                    min={CASINO_MIN_BET}
                    max={CASINO_MAX_BET}
                    disabled={roadPlaying || busy || isSteppingAnim}
                    value={roadBetInput}
                    onChange={(e) => setRoadBetInput(e.target.value)}
                    className="flex-1 min-h-[44px] bg-[#14170f] border-2 border-[#595434] focus:border-[#f2cb46] outline-none px-3 font-tactical-mono text-sm font-bold text-[#ffd84d] disabled:opacity-60"
                  />
                  <button
                    type="button"
                    disabled={roadPlaying || busy || isSteppingAnim}
                    onClick={() => applyBetHelper(setRoadBetInput, 'half', roadBetInput)}
                    className="df-btn min-h-[44px] px-3 text-xs font-tactical-mono font-bold cursor-pointer"
                  >
                    ½
                  </button>
                  <button
                    type="button"
                    disabled={roadPlaying || busy || isSteppingAnim}
                    onClick={() => applyBetHelper(setRoadBetInput, 'double', roadBetInput)}
                    className="df-btn min-h-[44px] px-3 text-xs font-tactical-mono font-bold cursor-pointer"
                  >
                    ×2
                  </button>
                  <button
                    type="button"
                    disabled={roadPlaying || busy || isSteppingAnim}
                    onClick={() => applyBetHelper(setRoadBetInput, 'max', roadBetInput)}
                    className="df-btn min-h-[44px] px-3 text-xs font-tactical-mono font-bold cursor-pointer"
                  >
                    Макс
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_BETS.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      disabled={roadPlaying || busy || isSteppingAnim}
                      onClick={() => {
                        tacticalAudio.playClick();
                        setRoadBetInput(String(amt));
                      }}
                      className={`min-h-[34px] px-2.5 text-xs font-tactical-mono font-bold border cursor-pointer transition-colors ${
                        parsedRoadBet === amt
                          ? 'bg-[#c8b252] text-[#14170f] border-[#ffd84d]'
                          : 'bg-[#171b11] text-[#e6e0c5] border-[#595434] hover:border-[#c8b252]'
                      } disabled:opacity-50`}
                    >
                      {amt}
                    </button>
                  ))}
                </div>
              </div>

              {/* Difficulty */}
              <div className="lg:col-span-4 space-y-2">
                <div className="text-xs font-bold text-[#e6e0c5]">Сложность дороги</div>
                <div className="grid grid-cols-3 gap-2">
                  {(['easy', 'medium', 'hard'] as RoadDifficulty[]).map((diff) => {
                    const cfg = ROAD_DIFFICULTY_CONFIG[diff];
                    const selected =
                      (roadPlaying && roadState ? roadState.difficulty : roadDifficulty) === diff;
                    return (
                      <button
                        key={diff}
                        type="button"
                        disabled={roadPlaying || busy || isSteppingAnim}
                        onClick={() => {
                          tacticalAudio.playClick();
                          setRoadDifficulty(diff);
                        }}
                        className={`min-h-[44px] px-2 py-1.5 border text-center cursor-pointer transition-colors ${
                          selected
                            ? 'bg-[#c8b252] text-[#14170f] border-[#ffd84d]'
                            : 'bg-[#171b11] text-[#e6e0c5] border-[#595434] hover:border-[#c8b252]'
                        } disabled:opacity-60`}
                      >
                        <div className="text-xs font-extrabold">{cfg.label}</div>
                        <div className="text-[10px] font-tactical-mono opacity-80">
                          {Math.round(cfg.crashProb * 100)}% риск
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Start / Step / Cashout CTA */}
              <div className="lg:col-span-3 flex flex-col gap-2">
                {roadPlaying && roadState ? (
                  <>
                    <button
                      type="button"
                      disabled={busy || isSteppingAnim}
                      onClick={() => void handleRoadStep()}
                      className="df-btn df-btn-green w-full min-h-[44px] px-4 py-2 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Footprints className="w-4 h-4 shrink-0" />
                      <span>
                        Шагнуть (×{(roadState.nextMultiplier ?? roadState.multiplier).toFixed(2)})
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={busy || isSteppingAnim || roadState.currentLane <= 0}
                      onClick={() => void handleRoadCashout()}
                      className="df-btn df-btn-amber w-full min-h-[44px] px-4 py-2 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Coins className="w-4 h-4 shrink-0" />
                      <span>
                        {roadState.currentLane <= 0
                          ? 'Сделайте шаг'
                          : `Забрать ${roadState.payout.toLocaleString('ru-RU')} кр.`}
                      </span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={busy || isSteppingAnim || credits < parsedRoadBet}
                    onClick={() => void handleRoadStart()}
                    className="df-btn df-btn-green w-full min-h-[54px] px-4 py-2.5 text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span>
                      {credits < parsedRoadBet
                        ? `Нужно ${parsedRoadBet.toLocaleString('ru-RU')} кр.`
                        : `${roadState ? 'Новый забег' : 'Начать переход'} · ${parsedRoadBet.toLocaleString('ru-RU')} кр.`}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {roadBanner && (
              <div
                className={`df-panel-dark p-3 text-xs sm:text-sm border animate-feedback-pop ${
                  roadBanner.type === 'ok'
                    ? 'border-[#63b252] text-[#9be87a]'
                    : 'border-[#e05252] text-[#ff9b9b]'
                }`}
              >
                {roadBanner.text}
              </div>
            )}
          </section>

          {/* Animated Highway Track */}
          <section className="df-panel p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full overflow-hidden border-2 border-[#f472b6] bg-[#14170f] shrink-0">
                  {!charImageBroken ? (
                    <img
                      src={ROAD_CHARACTER_IMAGE}
                      alt="Персонаж на фото"
                      referrerPolicy="no-referrer"
                      onError={() => setCharImageBroken(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs font-bold text-[#f472b6]">
                      DF
                    </div>
                  )}
                </div>
                <div>
                  <h2 className="font-pixel text-xs sm:text-sm text-[#ffd84d]">
                    Трасса · {ROAD_TOTAL_LANES} полос
                  </h2>
                  <p className="text-[11px] font-tactical-mono text-[#bdb696]">
                    {roadPlaying && roadState ? (
                      <>
                        Полоса {roadState.currentLane}/{ROAD_TOTAL_LANES} · Текущий выигрыш:{' '}
                        <span
                          key={roadState.payout}
                          className="text-[#ffd84d] font-bold inline-block animate-multiplier-pop"
                        >
                          {roadState.payout.toLocaleString('ru-RU')} кр. (×{roadState.multiplier.toFixed(2)})
                        </span>
                      </>
                    ) : (
                      'Нажимайте «Шагнуть» или кликайте по следующей полосе'
                    )}
                  </p>
                </div>
              </div>

              {roadState && (
                <div className="font-tactical-mono text-xs font-bold px-3 py-1.5 border border-[#595434] bg-[#14170f] text-[#ffd84d]">
                  Ставка: {roadState.bet.toLocaleString('ru-RU')} кр. ·{' '}
                  {ROAD_DIFFICULTY_CONFIG[roadState.difficulty].label}
                </div>
              )}
            </div>

            <div
              key={roadCrashSeq}
              ref={trackScrollRef}
              className={`overflow-x-auto pb-1 border-2 border-[#595434] bg-[#121610] ${
                roadCrashSeq > 0 && roadState?.status === 'busted' ? 'animate-board-shake' : ''
              }`}
            >
              <div className="relative min-w-[780px] h-[252px] grid grid-cols-10 select-none">
                {/* Column 0: Start Sidewalk */}
                <div className="relative flex flex-col items-center justify-between py-3 px-1 bg-[#2a3122] border-r-4 border-[#e7c851]">
                  <span className="text-[10px] font-pixel text-[#9be87a]">СТАРТ</span>
                  <div className="text-[10px] font-tactical-mono text-[#d2ccb0]">×1.00</div>
                </div>

                {/* Columns 1..8: Highway Asphalt Lanes */}
                {roadLaneMultipliers.map((mult, idx) => {
                  const laneNum = idx + 1;
                  const currentLane = roadState?.currentLane ?? 0;
                  const isNextTarget = Boolean(roadPlaying && currentLane + 1 === laneNum);
                  const isCleared = Boolean(
                    roadState &&
                      (roadState.status === 'won' ||
                        (laneNum <= currentLane && roadState.crashedLane !== laneNum))
                  );
                  const isCrashLane = roadState?.crashedLane === laneNum;
                  const isRevealedTrap = Boolean(
                    roadState &&
                      roadState.status !== 'playing' &&
                      roadState.trapLanes?.[idx] &&
                      !isCrashLane
                  );

                  return (
                    <button
                      key={laneNum}
                      type="button"
                      disabled={!isNextTarget || busy || isSteppingAnim}
                      onClick={() => void handleRoadStep()}
                      aria-label={`Полоса ${laneNum}, множитель ×${mult.toFixed(2)}`}
                      className={`relative overflow-hidden flex flex-col items-center justify-between py-3 px-1 border-r border-dashed border-[#d2ccb0]/30 transition-colors ${
                        isCrashLane
                          ? 'bg-[#4f181c]'
                          : isNextTarget
                          ? 'bg-[#2a3629] hover:bg-[#324530] cursor-pointer shadow-[inset_0_0_18px_rgba(255,216,77,0.14)]'
                          : isCleared
                          ? 'bg-[#1a3321]'
                          : 'bg-[#191d21]'
                      }`}
                    >
                      {/* Animated Dashed Road Center Line */}
                      {!isCleared && (
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-[3px] opacity-25 overflow-hidden"
                        >
                          <div
                            className="w-full h-[200%] -mt-7 animate-road-lane-scroll"
                            style={{
                              backgroundImage:
                                'repeating-linear-gradient(to bottom, #f8fafc 0px, #f8fafc 12px, transparent 12px, transparent 28px)',
                            }}
                          />
                        </div>
                      )}

                      {/* Lane Multiplier Badge */}
                      <span
                        className={`relative z-10 px-1.5 py-0.5 text-[11px] font-tactical-mono font-bold border ${
                          isCrashLane
                            ? 'bg-[#7f1d1d] border-[#f87171] text-[#fecaca]'
                            : isCleared
                            ? 'bg-[#14532d] border-[#6ee64f] text-[#bbf7d0]'
                            : isNextTarget
                            ? 'bg-[#3f3412] border-[#ffd84d] text-[#ffd84d]'
                            : 'bg-[#14171a] border-[#475569] text-[#cbd5e1]'
                        }`}
                      >
                        ×{mult.toFixed(2)}
                      </span>

                      {/* Ambient Moving Traffic on active/uncrossed lanes */}
                      {!isCleared && !isCrashLane && !isRevealedTrap && (
                        <div
                          className={`pointer-events-none absolute inset-x-0 flex justify-center ${
                            laneNum % 2 === 0 ? 'animate-road-traffic-up' : 'animate-road-traffic-down'
                          }`}
                          style={{
                            animationDelay: `${(laneNum * 0.43) % 2.3}s`,
                          }}
                        >
                          <RoadCarSvg variant="traffic" tone={laneNum} />
                        </div>
                      )}

                      {/* Crashed Car + Radial Impact Shockwave */}
                      {isCrashLane && (
                        <div className="relative z-10 flex items-center justify-center">
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute w-16 h-16 rounded-full border-2 border-[#f87171] animate-casino-ripple"
                          />
                          <div className="animate-road-car-crash">
                            <RoadCarSvg variant="crash" />
                          </div>
                        </div>
                      )}

                      {/* Revealed Trap Car after round end */}
                      {isRevealedTrap && (
                        <div
                          className="relative z-10 opacity-85 animate-casino-wave-reveal"
                          style={{ animationDelay: `${idx * 35}ms` }}
                        >
                          <RoadCarSvg variant="revealed" />
                        </div>
                      )}

                      {/* Safe Crossed Marker */}
                      {isCleared && !isCrashLane && (
                        <div className="relative z-10 w-8 h-8 rounded-full bg-[#166534]/95 border border-[#6ee64f] flex items-center justify-center text-[#bbf7d0] shadow-[0_0_12px_rgba(110,230,79,0.28)] animate-casino-tile-pop">
                          <Check className="w-4 h-4" />
                        </div>
                      )}

                      {/* Highlight arrow on next playable lane */}
                      {isNextTarget && (
                        <span className="relative z-10 text-[10px] font-tactical-mono font-bold text-[#ffd84d] animate-pulse">
                          ШАГ →
                        </span>
                      )}

                      <span className="relative z-10 text-[10px] font-tactical-mono text-[#94a3b8]">
                        #{laneNum}
                      </span>
                    </button>
                  );
                })}

                {/* Column 9: Finish Sidewalk */}
                <div
                  className={`relative flex flex-col items-center justify-between py-3 px-1 border-l-4 border-[#e7c851] ${
                    roadState?.status === 'won' ? 'bg-[#284824]' : 'bg-[#2a3122]'
                  }`}
                >
                  <span className="text-[10px] font-pixel text-[#ffd84d] flex items-center gap-1">
                    <Flag className="w-3 h-3" />
                    <span>ФИНИШ</span>
                  </span>
                  <Trophy
                    className={`w-6 h-6 text-[#ffd84d] ${
                      roadState?.status === 'won' ? 'animate-multiplier-pop' : 'opacity-85'
                    }`}
                  />
                  <span className="text-[10px] font-tactical-mono text-[#9be87a] font-bold">
                    ×{roadLaneMultipliers[roadLaneMultipliers.length - 1]?.toFixed(2)}
                  </span>
                </div>

                {/* Character Photo Overlay — parabolic arc, dynamic shadow, landing ripple & floating multiplier */}
                <div
                  className="pointer-events-none absolute top-1/2 left-0 z-20 flex items-center justify-center"
                  style={{
                    width: '10%',
                    transform: `translate3d(${characterTrackCol * 100}%, -50%, 0)`,
                    transition: 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                >
                  <div className="relative flex flex-col items-center">
                    {/* Floating Multiplier Gain Callout */}
                    {hopSeq > 0 && roadState && roadState.status !== 'busted' && roadState.currentLane > 0 && (
                      <div
                        key={`mult-${hopSeq}`}
                        className="pointer-events-none absolute -top-7 px-1.5 py-0.5 bg-[#14170f]/95 border border-[#6ee64f] text-[#9be87a] font-tactical-mono text-[11px] font-extrabold whitespace-nowrap animate-road-float-badge"
                      >
                        ×{roadState.multiplier.toFixed(2)}
                      </div>
                    )}

                    {/* Landing Pulse Ring */}
                    {hopSeq > 0 && roadState?.status !== 'busted' && (
                      <span
                        key={`ring-${hopSeq}`}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-full border-2 border-[#ffd84d] animate-casino-ripple"
                      />
                    )}

                    {/* Character Body with Parabolic Hop */}
                    <div
                      key={hopSeq}
                      className={`relative z-10 ${
                        roadState?.status === 'busted'
                          ? 'animate-casino-boom'
                          : hopSeq > 0
                          ? 'animate-road-hop'
                          : ''
                      }`}
                    >
                      <div
                        className={`w-14 h-14 sm:w-16 sm:h-16 rounded-full overflow-hidden border-[3px] shadow-[0_6px_14px_rgba(0,0,0,0.75)] bg-[#14170f] ${
                          roadState?.status === 'busted'
                            ? 'border-[#ef4444]'
                            : roadState?.status === 'won' || roadState?.status === 'cashed_out'
                            ? 'border-[#6ee64f]'
                            : 'border-[#ffd84d]'
                        }`}
                      >
                        {!charImageBroken ? (
                          <img
                            src={ROAD_CHARACTER_IMAGE}
                            alt="Персонаж на дороге"
                            referrerPolicy="no-referrer"
                            onError={() => setCharImageBroken(true)}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-[#be185d] text-white font-extrabold text-sm">
                            DF
                          </div>
                        )}
                      </div>
                      {roadState?.status === 'busted' && (
                        <div className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-[#ef4444] border border-white flex items-center justify-center text-white">
                          <ShieldAlert className="w-3.5 h-3.5" />
                        </div>
                      )}
                    </div>

                    {/* Dynamic Ground Shadow */}
                    <div
                      key={`shadow-${hopSeq}`}
                      aria-hidden="true"
                      className={`w-11 h-2.5 -mt-1 rounded-full bg-black/75 blur-[2px] ${
                        hopSeq > 0 && roadState?.status !== 'busted' ? 'animate-road-shadow' : ''
                      }`}
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}
        </div>
      )}
    </div>
  );
}
