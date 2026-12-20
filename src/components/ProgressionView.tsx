import { ArrowDownUp, Check, Flame } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { exchangeBoard, questBoard } from '../logic/progressionEngine';
import { buildAuthHeaders } from '../utils/telegramAuth';

type QuestBoard = ReturnType<typeof questBoard> & {
  exchanges: Omit<ReturnType<typeof exchangeBoard>[number], 'sources'>[];
};
type ProgressionAction = 'visit' | 'claim' | 'exchange';
const LABELS = {
  visit: 'Зайти в игру',
  pull: 'Открыть карты из паков',
  farm: 'Собрать кредиты на ферме',
};
const number = (value: number) => value.toLocaleString('ru-RU');

export async function requestProgression(action: ProgressionAction, body?: object): Promise<{
  board?: QuestBoard;
  message?: string;
  error?: string;
}> {
  const response = await fetch(`/api/progression/${action}`, {
    method: 'POST',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body ?? {}),
  });
  return response.json();
}

export function ProgressionView({ authenticated, onWalletChange }: {
  authenticated: boolean;
  onWalletChange: () => Promise<void>;
}) {
  const [board, setBoard] = useState<QuestBoard>();
  const [selected, setSelected] = useState<Record<number, string>>({});
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>();
  const [busy, setBusy] = useState(false);
  const revision = useRef(0);
  const mutating = useRef(false);

  const refresh = useCallback(async () => {
    if (mutating.current) return;
    const request = ++revision.current;
    try {
      const result = await requestProgression('visit');
      if (request !== revision.current) return;
      if (result.board) setBoard(result.board);
      if (result.error) setFeedback({ text: result.error, error: true });
    } catch {
      if (request === revision.current) setFeedback({ text: 'Не удалось обновить квесты.', error: true });
    }
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    const refreshVisible = () => {
      if (!document.hidden) void refresh();
    };
    void refresh();
    const timer = window.setInterval(refreshVisible, 15_000);
    document.addEventListener('visibilitychange', refreshVisible);
    return () => {
      revision.current += 1;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshVisible);
    };
  }, [authenticated, refresh]);

  async function submit(action: 'claim' | 'exchange', payload: { quest?: string; cardId?: string }) {
    if (!board || mutating.current) return;
    mutating.current = true;
    revision.current += 1;
    setBusy(true);
    setFeedback(undefined);
    try {
      const result = await requestProgression(action, { ...payload, day: board.day });
      if (result.board) setBoard(result.board);
      const text = result.error ?? result.message;
      if (text) setFeedback({ text, error: Boolean(result.error) });
      if (!result.error) await onWalletChange();
    } catch {
      setFeedback({ text: 'Не удалось получить ответ сервера. Обнови квесты перед повтором.', error: true });
    } finally {
      mutating.current = false;
      setBusy(false);
    }
  }

  if (!authenticated) {
    return <p className="df-panel p-4 text-sm">Открой Mini App из Telegram-бота, чтобы играть в квесты и обменивать карты.</p>;
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="df-panel p-4 sm:p-5" aria-labelledby="quests-title">
        <div className="flex items-center justify-between gap-3">
          <h2 id="quests-title" className="text-xl font-bold text-[#ffd84d]">Квесты дня</h2>
          <button type="button" className="df-btn px-2 py-1 text-xs" disabled={busy} onClick={() => void refresh()}>Обновить</button>
        </div>
        {board ? (
          <>
            <p className="my-3 flex items-center gap-2 text-sm text-[#ffd84d]">
              <Flame size={18} aria-hidden="true" />
              {number(board.streak)} дн. подряд · ×{number(board.multiplier)} к наградам
            </p>
            <p className="mb-2 text-xs text-[#bdb696]">×1,2 с 5-го дня · ×1,5 с 14-го · новый день в 00:00 UTC</p>
            <p className="mb-4 text-xs text-[#bdb696]">Открывай карты и собирай ферму в боте. Прогресс появится здесь.</p>
            <ul className="grid gap-3">
              {board.quests.map((quest) => (
                <li key={quest.id} className="df-panel-dark p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold">{LABELS[quest.id]}</span>
                    <span className="text-sm text-[#ffd84d]">+{number(quest.reward)} кр.</span>
                  </div>
                  <progress className="mt-2 w-full accent-[#9be87a]" aria-label={LABELS[quest.id]} max={quest.target} value={quest.progress} />
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="font-tactical-mono text-xs">{number(quest.progress)} / {number(quest.target)}</span>
                    {quest.claimed
                      ? <span className="flex items-center gap-1 text-xs text-[#9be87a]"><Check size={14} /> Получено</span>
                      : <button type="button" className="df-btn df-btn-green px-2 py-1 text-xs disabled:opacity-50" disabled={busy || quest.progress < quest.target} onClick={() => void submit('claim', { quest: quest.id })}>Забрать</button>}
                  </div>
                </li>
              ))}
            </ul>
          </>
        ) : <p className="mt-3 text-sm">Загрузка заданий…</p>}
      </section>
      <section className="df-panel p-4 sm:p-5" aria-labelledby="exchange-title">
        <h2 id="exchange-title" className="flex items-center gap-2 text-xl font-bold text-[#ffd84d]">
          <ArrowDownUp size={19} aria-hidden="true" /> Обмен дублей
        </h2>
        <p className="my-3 text-sm text-[#bdb696]">Выбери карту, которой ещё нет в альбоме. Первый экземпляр каждой карты сохраняется. По одному обмену каждого уровня в день.</p>
        <ul className="grid gap-3">
          {board?.exchanges.map((recipe) => {
            const cardId = recipe.rewards.some((card) => card.id === selected[recipe.to]) ? selected[recipe.to] : '';
            const enabled = !recipe.used && recipe.available >= recipe.cost && recipe.rewards.length > 0;
            return (
              <li key={recipe.to} className="df-panel-dark p-3">
                <p className="font-bold">{recipe.cost} дублей {recipe.from}★ → новая карта {recipe.to}★</p>
                <p className="my-2 text-xs text-[#bdb696]">Доступно дублей: {number(recipe.available)}</p>
                {recipe.used ? <p className="text-sm text-[#9be87a]">Сегодня уже обменено</p> : recipe.rewards.length === 0 ? (
                  <p className="text-sm text-[#bdb696]">Все доступные карты этого уровня уже есть.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <select className="df-panel-dark min-w-0 flex-1 p-2 text-sm" aria-label={`Новая карта ${recipe.to}★`} value={cardId} disabled={busy || !enabled} onChange={(event) => {
                      const value = event.currentTarget.value;
                      setSelected((previous) => ({ ...previous, [recipe.to]: value }));
                    }}>
                      <option value="">Выбрать карту</option>
                      {recipe.rewards.map((card) => <option key={card.id} value={card.id}>{card.name}</option>)}
                    </select>
                    <button type="button" className="df-btn df-btn-green px-3 py-1 text-sm disabled:opacity-50" disabled={busy || !enabled || !cardId} onClick={() => void submit('exchange', { cardId })}>Обменять</button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
      {feedback && (
        <p role="status" className={`lg:col-span-2 text-sm ${feedback.error ? 'text-red-300' : 'text-[#9be87a]'}`}>{feedback.text}</p>
      )}
    </div>
  );
}
