import React from 'react';
import { Flag, History, ReceiptText, Trash2, X } from 'lucide-react';
import type { DriveHistoryEntry } from '../types/sim';

interface DriveHistoryModalProps {
  open: boolean;
  entries: DriveHistoryEntry[];
  onClearHistory: () => void;
  onClose: () => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatDateTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString('uk-UA', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const DriveHistoryModal: React.FC<DriveHistoryModalProps> = ({
  open,
  entries,
  onClearHistory,
  onClose,
}) => {
  if (!open) return null;

  const totalDist = entries.reduce((acc, e) => acc + e.distanceKm, 0);
  const totalFinesUah = entries.reduce((acc, e) => acc + e.totalFinesUah, 0);
  const totalViolations = entries.reduce((acc, e) => acc + e.violationsCount, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-zinc-950 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400/15 text-amber-400">
              <History className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-white">Історія заїздів</h2>
              <p className="text-xs text-zinc-400">
                Коли ви натискаєте «На старт» або змінюєте трасу, результат заїзду і всі штрафи
                зберігаються сюди
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors cursor-pointer"
            aria-label="Закрити"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Summary strip */}
        <div className="grid grid-cols-2 gap-3 border-b border-white/10 bg-zinc-900/60 px-6 py-3 sm:grid-cols-4">
          <div className="rounded-xl border border-white/5 bg-zinc-950/70 px-3 py-2">
            <div className="text-[11px] text-zinc-400">Заїздів</div>
            <div className="font-display text-lg font-bold text-white tabular-nums">
              {entries.length}
            </div>
          </div>
          <div className="rounded-xl border border-white/5 bg-zinc-950/70 px-3 py-2">
            <div className="text-[11px] text-zinc-400">Загалом пройдено</div>
            <div className="font-display text-lg font-bold text-emerald-400 tabular-nums">
              {totalDist.toFixed(2)} км
            </div>
          </div>
          <div className="rounded-xl border border-white/5 bg-zinc-950/70 px-3 py-2">
            <div className="text-[11px] text-zinc-400">Порушень за весь час</div>
            <div className="font-display text-lg font-bold text-amber-300 tabular-nums">
              {totalViolations}
            </div>
          </div>
          <div className="rounded-xl border border-white/5 bg-zinc-950/70 px-3 py-2">
            <div className="text-[11px] text-zinc-400">Штрафів архіву</div>
            <div
              className={`font-display text-lg font-bold tabular-nums ${
                totalFinesUah > 0 ? 'text-rose-400' : 'text-emerald-400'
              }`}
            >
              {totalFinesUah} ₴
            </div>
          </div>
        </div>

        {/* Entries list */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
          {entries.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 py-12 text-center">
              <Flag className="h-8 w-8 text-zinc-600" />
              <div className="mt-3 text-sm font-medium text-zinc-300">
                Ще немає збережених заїздів
              </div>
              <p className="mt-1 max-w-sm text-xs text-zinc-500">
                Проїдьте дистанцію та натисніть кнопку «На старт» (або R) — поточні штрафи
                обнуляться, а цей заїзд запишеться в історію.
              </p>
            </div>
          ) : (
            entries.map((entry) => (
              <div
                key={entry.id}
                className="rounded-2xl border border-white/10 bg-zinc-900/75 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                          entry.trackId === 'speed_circuit'
                            ? 'bg-sky-500/20 text-sky-300'
                            : 'bg-amber-400/20 text-amber-300'
                        }`}
                      >
                        {entry.trackLabel}
                      </span>
                      <span className="font-mono-num text-xs text-zinc-400">
                        {formatDateTime(entry.endedAt)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 text-xs font-mono-num">
                    <span className="text-zinc-300">
                      Час: <strong className="text-white">{formatDuration(entry.durationSec)}</strong>
                    </span>
                    <span className="text-zinc-300">
                      Дистанція: <strong className="text-emerald-400">{entry.distanceKm.toFixed(2)} км</strong>
                    </span>
                    <span className="text-zinc-300">
                      Макс: <strong className="text-amber-300">{entry.topSpeedKmh} км/год</strong>
                    </span>
                    <span className="text-zinc-300">
                      Оцінка: <strong className="text-white">{entry.score}</strong>
                    </span>
                    <span
                      className={`font-bold ${
                        entry.totalFinesUah > 0 ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {entry.totalFinesUah > 0 ? `${entry.totalFinesUah} ₴` : 'Без штрафів'}
                    </span>
                  </div>
                </div>

                {entry.fines.length > 0 && (
                  <div className="mt-3 rounded-xl border border-white/5 bg-zinc-950/70 px-3 py-2 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-400">
                      <ReceiptText className="h-3.5 w-3.5 text-rose-400" />
                      <span>Зафіксовані штрафи ({entry.fines.length}):</span>
                    </div>
                    <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
                      {entry.fines.map((fine) => (
                        <div
                          key={`${entry.id}_${fine.id}`}
                          className="flex items-center justify-between gap-2 text-xs border-b border-white/5 pb-1 last:border-b-0 last:pb-0"
                        >
                          <div className="min-w-0">
                            <span className="text-zinc-200">{fine.title}</span>
                            <span className="ml-2 font-mono-num text-[10px] text-zinc-500">
                              {fine.timeLabel} · {fine.speedKmh} км/год · {fine.code}
                            </span>
                          </div>
                          <span className="shrink-0 font-mono-num font-semibold text-rose-400">
                            +{fine.amountUah} ₴
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/10 px-6 py-3.5">
          {entries.length > 0 ? (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/15 px-3.5 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 transition-colors cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Очистити історію</span>
            </button>
          ) : (
            <div />
          )}

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-amber-400 px-5 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-300 transition-colors cursor-pointer"
          >
            Закрити
          </button>
        </div>
      </div>
    </div>
  );
};
