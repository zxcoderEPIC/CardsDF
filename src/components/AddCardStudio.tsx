import { useRef, useState } from 'react';
import { ImagePlus, Layers, Sparkles, Upload } from 'lucide-react';
import type { CardDefinition, CardFrameMode, StarRarity } from '../types/gacha';
import { getCardIncomePerSecond, validateNewCardInput } from '../logic/gachaEngine';
import { resizeImageToDataUrl } from '../utils/storage';
import { CardVisual } from './CardVisual';

interface AddCardStudioProps {
  existingCollections: string[];
  onAddCard: (
    card: Omit<CardDefinition, 'id' | 'createdAt' | 'isCustom'>,
    grantStarterCopy: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
}

export function AddCardStudio({ existingCollections, onAddCard }: AddCardStudioProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [name, setName] = useState('');
  const [stars, setStars] = useState<StarRarity>(2);
  const [damage, setDamage] = useState<number>(2);
  const [defense, setDefense] = useState<number>(1);
  const [cardClass, setCardClass] = useState('обычные');
  const [collection, setCollection] = useState('фембой стиль');
  const [frameMode, setFrameMode] = useState<CardFrameMode>('raw-card');
  const [imageUrl, setImageUrl] = useState('');
  const [grantCopy, setGrantCopy] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setErrors([]);
    setSuccessMsg(null);
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      setImageUrl(dataUrl);
      if (!name.trim()) {
        const cleanFileName = file.name.replace(/\.[^/.]+$/, '').slice(0, 32);
        setName(cleanFileName);
      }
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Ошибка загрузки изображения.']);
    }
  };

  const handleCreateTacticalPlaceholderArt = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 640;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#202418';
    ctx.fillRect(0, 0, 480, 640);

    ctx.strokeStyle = '#3b422a';
    ctx.lineWidth = 2;
    for (let x = 0; x <= 480; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 640);
      ctx.stroke();
    }
    for (let y = 0; y <= 640; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(480, y);
      ctx.stroke();
    }

    ctx.strokeStyle = '#f2cb46';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(240, 290, 120, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#36ac1d';
    ctx.beginPath();
    ctx.moveTo(240, 190);
    ctx.lineTo(310, 350);
    ctx.lineTo(240, 310);
    ctx.lineTo(170, 350);
    ctx.closePath();
    ctx.fill();

    setImageUrl(canvas.toDataURL('image/jpeg', 0.9));
    if (frameMode === 'raw-card') {
      setFrameMode('tactical-frame');
    }
    setErrors([]);
    setSuccessMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSuccessMsg(null);

    const validation = validateNewCardInput({
      name,
      damage,
      defense,
      stars,
      cardClass,
      collection,
      imageUrl,
      frameMode,
    });

    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    setSubmitting(true);
    const res = await onAddCard(
      {
        name: name.trim(),
        stars,
        damage,
        defense,
        cardClass: cardClass.trim(),
        collection: collection.trim(),
        imageUrl,
        frameMode,
      },
      grantCopy
    );
    setSubmitting(false);

    if (!res.ok) {
      setErrors([res.error || 'Не удалось сохранить карту. Попробуйте фото поменьше.']);
      return;
    }

    setErrors([]);
    setSuccessMsg(`Карта «${name.trim()}» добавлена на сайт и в Telegram-бот!`);
    setName('');
    setImageUrl('');
  };

  const previewCard: CardDefinition = {
    id: 'preview',
    name: name.trim() || 'Название карты',
    stars,
    damage,
    defense,
    cardClass: cardClass.trim() || 'обычные',
    collection: collection.trim() || 'стандарт',
    imageUrl:
      imageUrl ||
      (frameMode === 'raw-card' ? '/assets/aistudio/IMG_20261218_143753_980_2f946951.jpg' : ''),
    frameMode,
    createdAt: Date.now(),
  };

  const previewIncome = getCardIncomePerSecond(previewCard);

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Simple 1-2-3 Creation Form */}
      <section className="lg:col-span-7 df-panel p-5">
        <div className="flex items-center justify-between border-b border-[#635d38] pb-3.5 mb-5">
          <div>
            <h1 className="text-base font-extrabold text-[#f2cb46] df-text-shadow mb-0.5">
              Добавить карту
            </h1>
            <p className="text-xs text-[#d2ccb0]">
              Загрузите готовую картинку карточки или любое фото и задайте ей характеристики
            </p>
          </div>
          <Layers className="w-5 h-5 text-[#f2cb46] shrink-0" aria-hidden="true" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Step 1: Image */}
          <div>
            <span className="block text-xs font-bold text-[#e6e0c5] mb-2">
              1. Картинка карты
            </span>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                void handleFileSelected(e.dataTransfer.files[0]);
              }}
              className={`df-panel-dark p-4 border-dashed border-2 text-center transition-colors ${
                isDragging ? 'border-[#f2cb46] bg-[#2e3422]' : 'border-[#7c7548]'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                aria-label="Выбрать файл изображения карточки"
                className="hidden"
                onChange={(e) => void handleFileSelected(e.target.files?.[0])}
              />

              <Upload className="w-6 h-6 text-[#f2cb46] mx-auto mb-2" aria-hidden="true" />
              <p className="text-xs text-[#e6e0c5] mb-3">
                Перетащите картинку сюда или выберите файл на устройстве
              </p>

              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="df-btn df-btn-amber px-3.5 py-2 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>Выбрать файл</span>
                </button>

                <button
                  type="button"
                  onClick={handleCreateTacticalPlaceholderArt}
                  className="df-btn px-3.5 py-2 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#f2cb46]" />
                  <span>Сделать фон-шаблон</span>
                </button>
              </div>

              {imageUrl && (
                <p className="mt-2.5 text-xs font-tactical-mono text-[#9be87a] font-bold">
                  Картинка выбрана
                </p>
              )}
            </div>
          </div>

          {/* Step 2: Frame & Name */}
          <div className="space-y-4">
            <div>
              <span className="block text-xs font-bold text-[#e6e0c5] mb-2">
                2. Внешний вид
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    { id: 'raw-card', label: 'Готовая картинка' },
                    { id: 'kawaii-frame', label: 'Розовая рамка' },
                    { id: 'tactical-frame', label: 'Рамка игры' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setFrameMode(mode.id)}
                    className={`df-btn py-2 px-3 text-xs font-bold cursor-pointer ${
                      frameMode === mode.id ? 'df-btn-active-sky' : ''
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label
                  htmlFor="card-name-input"
                  className="block text-xs font-bold text-[#e6e0c5] mb-1.5"
                >
                  Название карты
                </label>
                <input
                  id="card-name-input"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Например: ноги о5 мега"
                  className="w-full df-panel-dark px-3 py-2 text-sm text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
                />
              </div>

              <div>
                <label
                  htmlFor="card-stars-select"
                  className="block text-xs font-bold text-[#e6e0c5] mb-1.5"
                >
                  Редкость
                </label>
                <select
                  id="card-stars-select"
                  value={stars}
                  onChange={(e) => setStars(Number(e.target.value) as StarRarity)}
                  className="w-full df-panel-dark px-3 py-2 text-sm text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
                >
                  <option value={1}>1★ Обычная</option>
                  <option value={2}>2★ Необычная</option>
                  <option value={3}>3★ Редкая</option>
                  <option value={4}>4★ Эпическая</option>
                  <option value={5}>5★ Легендарная</option>
                </select>
              </div>
            </div>
          </div>

          {/* Step 3: Stats */}
          <div>
            <span className="block text-xs font-bold text-[#e6e0c5] mb-2">
              3. Характеристики
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label
                  htmlFor="card-dmg-input"
                  className="block text-xs text-[#d2ccb0] mb-1"
                >
                  Урон
                </label>
                <input
                  id="card-dmg-input"
                  type="number"
                  min={0}
                  max={99}
                  value={damage}
                  onChange={(e) => setDamage(Number(e.target.value))}
                  className="w-full df-panel-dark px-3 py-2 text-sm font-tactical-mono text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
                />
              </div>

              <div>
                <label
                  htmlFor="card-def-input"
                  className="block text-xs text-[#d2ccb0] mb-1"
                >
                  Защита
                </label>
                <input
                  id="card-def-input"
                  type="number"
                  min={0}
                  max={99}
                  value={defense}
                  onChange={(e) => setDefense(Number(e.target.value))}
                  className="w-full df-panel-dark px-3 py-2 text-sm font-tactical-mono text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
                />
              </div>

              <div>
                <label
                  htmlFor="card-class-input"
                  className="block text-xs text-[#d2ccb0] mb-1"
                >
                  Класс
                </label>
                <input
                  id="card-class-input"
                  type="text"
                  value={cardClass}
                  onChange={(e) => setCardClass(e.target.value)}
                  placeholder="обычные"
                  className="w-full df-panel-dark px-3 py-2 text-sm text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
                />
              </div>

              <div>
                <label
                  htmlFor="card-col-input"
                  className="block text-xs text-[#d2ccb0] mb-1"
                >
                  Коллекция
                </label>
                <input
                  id="card-col-input"
                  type="text"
                  list="collection-suggestions"
                  value={collection}
                  onChange={(e) => setCollection(e.target.value)}
                  placeholder="фембой стиль"
                  className="w-full df-panel-dark px-3 py-2 text-sm text-[#f4f1e1] focus:outline-none focus:border-[#f2cb46]"
                />
                <datalist id="collection-suggestions">
                  {existingCollections.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-[#e6e0c5] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={grantCopy}
              onChange={(e) => setGrantCopy(e.target.checked)}
              className="w-4 h-4 accent-[#36ac1d]"
            />
            <span>Сразу положить 1 шт. в «Мои карты»</span>
          </label>

          {errors.length > 0 && (
            <div className="df-panel-dark border-rose-500 p-3 text-xs text-rose-300 space-y-1">
              {errors.map((err) => (
                <p key={err}>• {err}</p>
              ))}
            </div>
          )}

          {successMsg && (
            <div className="df-panel-dark border-[#36ac1d] p-3 text-xs text-[#9be87a] font-bold">
              {successMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="df-btn df-btn-green w-full py-3.5 text-sm font-extrabold uppercase cursor-pointer"
          >
            {submitting ? 'Сохраняем карту...' : 'Добавить карту'}
          </button>
        </form>
      </section>

      {/* Right: Live Card Preview */}
      <section className="lg:col-span-5 df-panel p-5 flex flex-col">
        <div className="border-b border-[#635d38] pb-3.5 mb-5 flex items-center justify-between">
          <h2 className="text-sm font-extrabold text-[#f2cb46] df-text-shadow">
            Как будет выглядеть карта
          </h2>
          <span className="text-xs font-tactical-mono text-[#9be87a] font-bold">
            Доход: +{previewIncome} кр./с
          </span>
        </div>

        <div className="max-w-[280px] w-full mx-auto my-auto">
          <CardVisual card={previewCard} />
        </div>

        <p className="mt-5 text-xs text-[#d2ccb0] text-center">
          Если картинка уже оформлена как карточка, выберите «Готовая картинка». Для обычного фото лучше подойдёт рамка.
        </p>
      </section>
    </div>
  );
}
