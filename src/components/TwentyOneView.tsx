import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, RotateCcw, Spade, Trophy } from 'lucide-react';
import type { CardDefinition } from '../types/gacha';
import {
  INITIAL_RATING,
  TWENTY_ONE_DIFFICULTIES,
  getCardTwentyOneInfo,
  getRatingRankInfo,
  scoreTwentyOneHand,
  type TwentyOneDifficulty,
  type TwentyOneOutcome,
  type TwentyOneProfile,
} from '../logic/twentyOneEngine';
import { buildAuthHeaders } from '../utils/telegramAuth';
import { tacticalAudio } from '../utils/audio';
import { CardVisual } from './CardVisual';

interface SerializedMatch {
  matchId: string;
  difficulty: TwentyOneDifficulty;
  phase: 'playing' | 'finished';
  playerHand: string[];
  botHand: string[];
  botHiddenCount: number;
  deckRemaining: number;
  outcome: TwentyOneOutcome | null;
  ratingDelta: number;
  ratingAfter: number | null;
  botDrawsCount: number;
}

interface TwentyOneStateResponse {
  profile: TwentyOneProfile;
  match: SerializedMatch | null;
  deckSize?: number;
  creditsReward?: number;
  creditsAfter?: number | null;
}

interface TwentyOneViewProps {
  allCards: CardDefinition[];
  playerId: string;
  playerName: string;
  onInspectCard: (card: CardDefinition) => void;
  onOpenLeaderboard: () => void;
  onCreditsEarned?: (creditsReward: number, creditsAfter?: number | null) => void;
}

const DIFFICULTY_LIST: TwentyOneDifficulty[] = ['easy', 'normal', 'hard'];

function CardBackSlot() {
  return (
    <div
      className="relative w-full aspect-[3/4] border-2 border-[#c8b252] bg-[#1f2618] flex flex-col items-center justify-center p-2 select-none shadow-[0_3px_0_#0d1209]"
      aria-label="Скрытая карта бота"
    >
      <div className="w-full h-full border border-[#635d38] bg-[#2a311f] flex flex-col items-center justify-center gap-1.5">
        <img
          src="/assets/df/icon.png"
          alt=""
          aria-hidden="true"
          className="w-8 h-8 object-contain opacity-85"
          style={{ imageRendering: 'pixelated' }}
        />
        <span className="font-pixel text-[10px] text-[#ffd84d]">DF · 21</span>
      </div>
    </div>
  );
}

function getOutcomeDisplay(outcome: TwentyOneOutcome | null, isBust: boolean): {
  title: string;
  colorClass: string;
} {
  if (outcome === 'blackjack') {
    return { title: 'Очко! 21', colorClass: 'text-[#ffd84d]' };
  }
  if (outcome === 'win') {
    return { title: 'Победа', colorClass: 'text-[#9be87a]' };
  }
  if (outcome === 'draw') {
    return { title: 'Ничья', colorClass: 'text-[#f2cb46]' };
  }
  if (outcome === 'loss') {
    return { title: isBust ? 'Перебор' : 'Поражение', colorClass: 'text-[#ff8a8a]' };
  }
  return { title: 'Готово к раздаче', colorClass: 'text-[#f4f1e1]' };
}

export function TwentyOneView({
  allCards,
  playerId,
  playerName,
  onInspectCard,
  onOpenLeaderboard,
  onCreditsEarned,
}: TwentyOneViewProps) {
  const cardMap = useMemo(() => new Map(allCards.map((c) => [c.id, c])), [allCards]);

  const [profile, setProfile] = useState<TwentyOneProfile | null>(null);
  const [match, setMatch] = useState<SerializedMatch | null>(null);
  const [lastCreditsReward, setLastCreditsReward] = useState<number>(0);
  const [difficulty, setDifficulty] = useState<TwentyOneDifficulty>('normal');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [botRevealing, setBotRevealing] = useState(false);
  const [revealedBotCount, setRevealedBotCount] = useState(0);
  const [showCardGuide, setShowCardGuide] = useState(false);

  const revealTimersRef = useRef<number[]>([]);

  const clearRevealTimers = useCallback(() => {
    for (const id of revealTimersRef.current) {
      window.clearTimeout(id);
    }
    revealTimersRef.current = [];
  }, []);

  useEffect(() => clearRevealTimers, [clearRevealTimers]);

  const loadState = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        playerId,
        playerName: playerName.trim() || 'Игрок',
      });
      const res = await fetch(`/api/game/21/state?${qs.toString()}`, {
        headers: buildAuthHeaders(),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || 'Не удалось загрузить игру 21.');
      }
      const data = (await res.json()) as TwentyOneStateResponse;
      setProfile(data.profile);
      setMatch(data.match);
      if (data.match) {
        setDifficulty(data.match.difficulty);
        setRevealedBotCount(data.match.botHand.length);
      } else {
        setRevealedBotCount(0);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка соединения с сервером.');
    } finally {
      setLoading(false);
    }
  }, [playerId, playerName]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const animateBotReveal = useCallback(
    (finalMatch: SerializedMatch, finalProfile: TwentyOneProfile) => {
      clearRevealTimers();
      const targetLen = finalMatch.botHand.length;
      const startLen = Math.min(2, targetLen);
      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      setMatch(finalMatch);

      if (reducedMotion || targetLen <= 1) {
        setRevealedBotCount(targetLen);
        setBotRevealing(false);
        setProfile(finalProfile);
        if (finalMatch.outcome === 'win' || finalMatch.outcome === 'blackjack') {
          tacticalAudio.playVictory();
        } else if (finalMatch.outcome === 'loss') {
          tacticalAudio.playDefeat();
        }
        return;
      }

      setBotRevealing(true);
      setRevealedBotCount(1);

      let step = 1;
      for (let count = startLen; count <= targetLen; count += 1) {
        const delay = step * 480;
        const timerId = window.setTimeout(() => {
          setRevealedBotCount(count);
          tacticalAudio.playCardDeal();
          if (count === targetLen) {
            setBotRevealing(false);
            setProfile(finalProfile);
            if (finalMatch.outcome === 'win' || finalMatch.outcome === 'blackjack') {
              tacticalAudio.playVictory();
            } else if (finalMatch.outcome === 'loss') {
              tacticalAudio.playDefeat();
            }
          }
        }, delay);
        revealTimersRef.current.push(timerId);
        step += 1;
      }
    },
    [clearRevealTimers]
  );

  const handleStart = useCallback(async () => {
    if (busy || botRevealing) return;
    clearRevealTimers();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/game/21/start', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          playerId,
          playerName: playerName.trim() || 'Игрок',
          difficulty,
        }),
      });
      const data = (await res.json()) as TwentyOneStateResponse & { error?: string };
      if (!res.ok || !data.match) {
        throw new Error(data.error || 'Не удалось начать партию.');
      }
      tacticalAudio.playCardDeal();
      setLastCreditsReward(data.creditsReward ?? 0);
      if (data.creditsReward && data.creditsReward > 0) {
        onCreditsEarned?.(data.creditsReward, data.creditsAfter);
      }
      if (data.match.phase === 'finished') {
        animateBotReveal(data.match, data.profile);
      } else {
        setProfile(data.profile);
        setMatch(data.match);
        setRevealedBotCount(data.match.botHand.length);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка сервера.');
    } finally {
      setBusy(false);
    }
  }, [animateBotReveal, botRevealing, busy, clearRevealTimers, difficulty, onCreditsEarned, playerId, playerName]);

  const handleHit = useCallback(async () => {
    if (busy || botRevealing || !match || match.phase !== 'playing') return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/game/21/hit', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          playerId,
          playerName: playerName.trim() || 'Игрок',
        }),
      });
      const data = (await res.json()) as TwentyOneStateResponse & { error?: string };
      if (!res.ok || !data.match) {
        throw new Error(data.error || 'Не удалось взять карту.');
      }
      tacticalAudio.playCardDeal();
      setMatch(data.match);
      setRevealedBotCount(data.match.botHand.length);
      setProfile(data.profile);
      if (data.match.phase === 'finished') {
        tacticalAudio.playDefeat();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка сервера.');
    } finally {
      setBusy(false);
    }
  }, [botRevealing, busy, match, playerId, playerName]);

  const handleStand = useCallback(async () => {
    if (busy || botRevealing || !match || match.phase !== 'playing') return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/game/21/stand', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          playerId,
          playerName: playerName.trim() || 'Игрок',
        }),
      });
      const data = (await res.json()) as TwentyOneStateResponse & { error?: string };
      if (!res.ok || !data.match) {
        throw new Error(data.error || 'Не удалось завершить ход.');
      }
      setLastCreditsReward(data.creditsReward ?? 0);
      if (data.creditsReward && data.creditsReward > 0) {
        onCreditsEarned?.(data.creditsReward, data.creditsAfter);
      }
      animateBotReveal(data.match, data.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка сервера.');
    } finally {
      setBusy(false);
    }
  }, [animateBotReveal, botRevealing, busy, match, onCreditsEarned, playerId, playerName]);

  // Keyboard controls: H / Space -> Hit or Deal, S -> Stand
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key === 'h' || e.key === 'H' || e.key === 'р' || e.key === 'Р') {
        if (match?.phase === 'playing') void handleHit();
      } else if (e.key === 's' || e.key === 'S' || e.key === 'ы' || e.key === 'Ы') {
        if (match?.phase === 'playing') void handleStand();
      } else if (e.key === ' ' && (!match || match.phase === 'finished')) {
        e.preventDefault();
        void handleStart();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleHit, handleStand, handleStart, match]);

  const playerCards = useMemo(
    () =>
      (match?.playerHand ?? [])
        .map((id) => cardMap.get(id))
        .filter((c): c is CardDefinition => Boolean(c)),
    [cardMap, match]
  );

  const visibleBotCards = useMemo(
    () =>
      (match?.botHand ?? [])
        .slice(0, revealedBotCount)
        .map((id) => cardMap.get(id))
        .filter((c): c is CardDefinition => Boolean(c)),
    [cardMap, match, revealedBotCount]
  );

  const hiddenBotSlots =
    match?.phase === 'playing'
      ? match.botHiddenCount
      : Math.max(0, (match?.botHand.length ?? 0) - visibleBotCards.length);

  const playerScore = useMemo(() => scoreTwentyOneHand(playerCards), [playerCards]);
  const botScore = useMemo(() => scoreTwentyOneHand(visibleBotCards), [visibleBotCards]);

  const rating = profile?.rating ?? INITIAL_RATING;
  const rankInfo = getRatingRankInfo(rating);
  const wins = profile?.wins ?? 0;
  const losses = profile?.losses ?? 0;
  const draws = profile?.draws ?? 0;
  const streak = profile?.streak ?? 0;

  const isPlaying = match?.phase === 'playing';
  const isFinished = match?.phase === 'finished' && !botRevealing;
  const outcomeDisplay = getOutcomeDisplay(match?.outcome ?? null, playerScore.isBust);
  const activeDiffCfg = TWENTY_ONE_DIFFICULTIES[match?.difficulty ?? difficulty];

  const groupedGuide = useMemo(() => {
    const groups = new Map<number, CardDefinition[]>();
    for (const card of allCards) {
      const info = getCardTwentyOneInfo(card);
      const bucket = groups.get(info.baseValue) ?? [];
      bucket.push(card);
      groups.set(info.baseValue, bucket);
    }
    return Array.from(groups.entries()).sort((a, b) => b[0] - a[0]);
  }, [allCards]);

  return (
    <div className="max-w-5xl mx-auto px-4 py-5 space-y-4">
      {/* Header & Rating Summary */}
      <section className="df-panel p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-[#163822] border-2 border-[#c8b252] flex items-center justify-center shrink-0">
              <Spade className="w-5 h-5 text-[#ffd84d]" />
            </div>
            <div>
              <h1 className="font-pixel text-sm sm:text-base text-[#ffd84d] df-text-shadow">
                21 на картах
              </h1>
              <div className="text-xs text-[#d2ccb0] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-tactical-mono">
                <span>
                  Рейтинг:{' '}
                  <strong className="text-[#f4f1e1]">{rating} RP</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span className={`font-bold ${rankInfo.colorClass}`}>{rankInfo.name}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {wins}В / {draws}Н / {losses}П
                </span>
                {streak > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#9be87a]">Серия: {streak}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenLeaderboard}
            className="df-btn px-3 py-2 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trophy className="w-3.5 h-3.5 text-[#ffd84d]" />
            <span>Топ рейтинга</span>
          </button>
        </div>
      </section>

      {error && (
        <div className="df-panel-dark p-3 border-[#e05252] text-xs sm:text-sm text-[#ff9b9b]">
          {error}
        </div>
      )}

      {/* Main Card Table */}
      <section
        className="border-2 border-[#7d774a] shadow-[0_6px_18px_rgba(6,8,5,0.65)] p-4 sm:p-6 space-y-5"
        style={{
          background:
            'radial-gradient(circle at 50% 42%, #235334 0%, #173a24 58%, #0f2617 100%)',
        }}
      >
        {/* Bot Hand Zone */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs sm:text-sm font-bold text-[#e6e0c5]">
              Бот-дилер ({activeDiffCfg.label})
            </div>
            <div className="font-tactical-mono text-xs sm:text-sm font-bold text-[#f2cb46]">
              {visibleBotCards.length > 0
                ? hiddenBotSlots > 0
                  ? `${botScore.total} + ?`
                  : `${botScore.total} очк.${botScore.isBust ? ' · Перебор' : ''}`
                : '—'}
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 sm:gap-3 min-h-[144px] sm:min-h-[176px] items-start">
            {visibleBotCards.length === 0 && hiddenBotSlots === 0 && (
              <div className="w-full h-[140px] sm:h-[168px] border border-dashed border-[#c8b252]/35 flex items-center justify-center text-xs text-[#c7d6c2]">
                Карты бота появятся после раздачи
              </div>
            )}

            {visibleBotCards.map((card, idx) => {
              const info = getCardTwentyOneInfo(card);
              return (
                <div
                  key={`bot-${match?.matchId}-${card.id}-${idx}`}
                  className="relative w-[96px] sm:w-[122px] shrink-0 animate-card-reveal"
                >
                  <CardVisual
                    card={card}
                    compact
                    onClick={() => {
                      tacticalAudio.playClick();
                      onInspectCard(card);
                    }}
                  />
                  <div className="absolute top-1.5 right-1.5 bg-[#0f140d]/95 text-[#ffd84d] border border-[#c8b252] px-1.5 py-0.5 text-[11px] font-tactical-mono font-bold shadow">
                    {info.label}
                  </div>
                </div>
              );
            })}

            {Array.from({ length: hiddenBotSlots }).map((_, idx) => (
              <div
                key={`hidden-${idx}`}
                className="w-[96px] sm:w-[122px] shrink-0 animate-card-reveal"
              >
                <CardBackSlot />
              </div>
            ))}
          </div>
        </div>

        {/* Center Status Divider */}
        <div className="border-y border-[#c8b252]/40 py-3 px-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span
              className={`font-pixel text-xs sm:text-sm ${
                isFinished
                  ? outcomeDisplay.colorClass
                  : botRevealing
                  ? 'text-[#f2cb46]'
                  : isPlaying
                  ? 'text-[#9be87a]'
                  : 'text-[#f4f1e1]'
              }`}
            >
              {loading
                ? 'Загрузка...'
                : botRevealing
                ? 'Ход бота...'
                : isPlaying
                ? 'Ваш ход'
                : isFinished
                ? outcomeDisplay.title
                : 'Новая партия'}
            </span>

            {isFinished && match && (
              <>
                <span
                  className={`font-tactical-mono text-xs sm:text-sm font-bold ${
                    match.ratingDelta > 0
                      ? 'text-[#9be87a]'
                      : match.ratingDelta < 0
                      ? 'text-[#ff8a8a]'
                      : 'text-[#d2ccb0]'
                  }`}
                >
                  {match.ratingDelta > 0
                    ? `+${match.ratingDelta} RP`
                    : `${match.ratingDelta} RP`}
                </span>
                {lastCreditsReward > 0 && (
                  <span className="font-tactical-mono text-xs sm:text-sm font-bold text-[#ffd84d]">
                    +{lastCreditsReward} кр.
                  </span>
                )}
              </>
            )}
          </div>

          <div className="text-xs font-tactical-mono text-[#d8e3d2]">
            Колода: {match ? match.deckRemaining : allCards.length} шт.
          </div>
        </div>

        {/* Player Hand Zone */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs sm:text-sm font-bold text-[#f4f1e1]">
              Ваша рука
            </div>
            <div
              className={`font-tactical-mono text-xs sm:text-sm font-bold ${
                playerScore.isBust
                  ? 'text-[#ff8a8a]'
                  : playerScore.total === 21
                  ? 'text-[#ffd84d]'
                  : 'text-[#9be87a]'
              }`}
            >
              {playerCards.length > 0
                ? `${playerScore.total} очк.${
                    playerScore.softAcesRemaining > 0 ? ' (мягкая)' : ''
                  }${playerScore.isBust ? ' · Перебор' : ''}`
                : '—'}
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 sm:gap-3 min-h-[144px] sm:min-h-[176px] items-start">
            {playerCards.length === 0 && (
              <div className="w-full h-[140px] sm:h-[168px] border border-dashed border-[#c8b252]/35 flex items-center justify-center text-xs text-[#c7d6c2]">
                Нажми «Раздать», чтобы получить 2 карты из колоды
              </div>
            )}

            {playerCards.map((card, idx) => {
              const info = getCardTwentyOneInfo(card);
              return (
                <div
                  key={`player-${match?.matchId}-${card.id}-${idx}`}
                  className="relative w-[96px] sm:w-[122px] shrink-0 animate-card-reveal"
                >
                  <CardVisual
                    card={card}
                    compact
                    onClick={() => {
                      tacticalAudio.playClick();
                      onInspectCard(card);
                    }}
                  />
                  <div className="absolute top-1.5 right-1.5 bg-[#0f140d]/95 text-[#ffd84d] border border-[#c8b252] px-1.5 py-0.5 text-[11px] font-tactical-mono font-bold shadow">
                    {info.label}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Action Controls */}
        <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {isPlaying ? (
            <div className="flex items-center gap-3 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => void handleHit()}
                disabled={busy || botRevealing}
                className="df-btn df-btn-green flex-1 sm:flex-none min-h-[44px] px-6 py-2.5 text-sm font-bold whitespace-nowrap cursor-pointer"
              >
                Ещё карту
              </button>
              <button
                type="button"
                onClick={() => void handleStand()}
                disabled={busy || botRevealing}
                className="df-btn df-btn-amber flex-1 sm:flex-none min-h-[44px] px-6 py-2.5 text-sm font-bold whitespace-nowrap cursor-pointer"
              >
                Хватит
              </button>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full">
              <div
                className="flex items-center gap-1.5 bg-[#122619] p-1 border border-[#635d38]"
                role="group"
                aria-label="Сложность бота"
              >
                {DIFFICULTY_LIST.map((diffId) => {
                  const cfg = TWENTY_ONE_DIFFICULTIES[diffId];
                  const active = difficulty === diffId;
                  return (
                    <button
                      key={diffId}
                      type="button"
                      disabled={busy || botRevealing}
                      onClick={() => {
                        tacticalAudio.playClick();
                        setDifficulty(diffId);
                      }}
                      className={`px-3 py-2 text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#c8b252] text-[#14170f]'
                          : 'text-[#d8e3d2] hover:text-white'
                      }`}
                    >
                      {cfg.label} (+{cfg.winDelta})
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => void handleStart()}
                disabled={busy || botRevealing || loading}
                className="df-btn df-btn-green min-h-[44px] px-6 py-2.5 text-sm font-bold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer sm:ml-auto"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>{match ? 'Сыграть ещё' : 'Раздать'}</span>
              </button>
            </div>
          )}

          {isPlaying && (
            <div className="text-[11px] text-[#c7d6c2] font-tactical-mono">
              Клавиши: H — ещё · S — хватит
            </div>
          )}
        </div>
      </section>

      {/* Collapsible Card Values & Rules Reference */}
      <section className="df-panel p-4">
        <button
          type="button"
          onClick={() => {
            tacticalAudio.playClick();
            setShowCardGuide((prev) => !prev);
          }}
          className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <span className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#ffd84d]">
            <BookOpen className="w-4 h-4 shrink-0" />
            <span>Правила и номиналы карт ({allCards.length} шт.)</span>
          </span>
          {showCardGuide ? (
            <ChevronUp className="w-4 h-4 text-[#d2ccb0]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#d2ccb0]" />
          )}
        </button>

        {showCardGuide && (
          <div className="mt-4 pt-3 border-t border-[#635d38] space-y-3 text-xs text-[#d2ccb0]">
            <p className="leading-relaxed">
              Цель — набрать сумму ближе к <strong className="text-[#f4f1e1]">21</strong>, чем у
              бота-дилера, не перебрав. Все <strong className="text-[#ffd84d]">5★ карты</strong>{' '}
              работают как <strong className="text-[#f4f1e1]">Туз (11 или 1)</strong>: если сумма
              больше 21, очки автоматически снижаются до 1. За победу начисляется рейтинг RP
              (+5 за ровно 21 и +5 за серию от 3 побед подряд).
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {groupedGuide.map(([value, cards]) => (
                <div key={value} className="df-panel-dark p-2.5 flex gap-2.5 items-start">
                  <div className="min-w-[44px] text-center font-tactical-mono font-bold text-sm text-[#ffd84d] border border-[#7d774a] py-1 shrink-0">
                    {value === 11 ? '11/1' : value}
                  </div>
                  <div className="text-[11px] text-[#e6e0c5] leading-snug">
                    {cards.map((c) => c.name).join(', ')}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
