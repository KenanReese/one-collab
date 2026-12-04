"use client";

import { useState } from "react";
import { type StorySticker, type TextLayer, type TextStyleKey } from "@/lib/api";

export const OVERLAY_EMOJIS = ["🔥", "❤️", "🎉", "😂", "🎤", "🎧", "💯", "👀", "✨", "🙌", "📸", "💸"];

/** Shared text style presets — keys match the API + mobile app. */
export const TEXT_STYLE_CLASSES: Record<TextStyleKey, { label: string; className: string }> = {
  classic: { label: "Classic", className: "text-white text-2xl font-extrabold [text-shadow:0_2px_6px_rgba(0,0,0,0.9)]" },
  bar: { label: "Bar", className: "bg-white text-zinc-950 text-xl font-black px-3 py-1 rounded-lg" },
  accent: { label: "Mint", className: "bg-emerald-400 text-zinc-950 text-xl font-black px-3 py-1 rounded-lg" },
  neon: { label: "Neon", className: "text-emerald-300 text-2xl font-black [text-shadow:0_0_14px_#34d399]" },
  mono: { label: "Type", className: "bg-black/60 text-white font-mono text-xl font-bold px-3 py-1 rounded-lg" },
  serif: { label: "Serif", className: "text-white italic font-serif text-2xl font-bold [text-shadow:0_2px_6px_rgba(0,0,0,0.9)]" },
};

export function StyledTextSpan({
  text,
  styleKey,
  small = false,
}: {
  text: string;
  styleKey: TextStyleKey;
  small?: boolean;
}) {
  const def = TEXT_STYLE_CLASSES[styleKey] ?? TEXT_STYLE_CLASSES.classic;
  return (
    <span className={`inline-block whitespace-pre-wrap ${def.className} ${small ? "scale-75" : ""}`}>{text}</span>
  );
}

/** Read-only overlays (used by the feed and story viewer). */
export function OverlaysView({
  stickers,
  texts,
  stickerSize = "text-4xl",
}: {
  stickers?: StorySticker[] | null;
  texts?: TextLayer[] | null;
  stickerSize?: string;
}) {
  return (
    <>
      {stickers?.map((st, i) => (
        <span
          key={`s${i}`}
          className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 ${stickerSize}`}
          style={{ left: `${st.x * 100}%`, top: `${st.y * 100}%` }}
        >
          {st.emoji}
        </span>
      ))}
      {texts?.map((layer, i) => (
        <span
          key={`t${i}`}
          className="pointer-events-none absolute max-w-[85%]"
          style={{
            left: `${layer.x * 100}%`,
            top: `${layer.y * 100}%`,
            transform: `rotate(${layer.rotate}deg) scale(${layer.scale})`,
          }}
        >
          <StyledTextSpan text={layer.text} styleKey={layer.style} />
        </span>
      ))}
    </>
  );
}

/**
 * Editable canvas: click to place the selected emoji, drag stickers and text,
 * click a text layer to select it (toolbar: resize, rotate, edit, remove).
 */
export function OverlayCanvasEditor({
  children,
  aspectClass,
  stickers,
  setStickers,
  texts,
  setTexts,
  selectedEmoji,
  onEditText,
}: {
  children: React.ReactNode;
  aspectClass: string;
  stickers: StorySticker[];
  setStickers: React.Dispatch<React.SetStateAction<StorySticker[]>>;
  texts: TextLayer[];
  setTexts: React.Dispatch<React.SetStateAction<TextLayer[]>>;
  selectedEmoji: string | null;
  onEditText: (index: number) => void;
}) {
  const [dragSticker, setDragSticker] = useState<number | null>(null);
  const [dragText, setDragText] = useState<number | null>(null);
  const [selText, setSelText] = useState<number | null>(null);

  function place(e: React.MouseEvent<HTMLDivElement>) {
    if (dragSticker !== null || dragText !== null) return;
    if (!selectedEmoji) {
      setSelText(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    setStickers((prev) => [...prev.slice(-19), { emoji: selectedEmoji, x, y }]);
  }

  function move(e: React.PointerEvent<HTMLDivElement>) {
    if (dragSticker === null && dragText === null) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0.02), 0.95);
    const y = Math.min(Math.max((e.clientY - rect.top) / rect.height, 0.02), 0.95);
    if (dragSticker !== null) {
      setStickers((prev) => prev.map((s, i) => (i === dragSticker ? { ...s, x, y } : s)));
    } else if (dragText !== null) {
      setTexts((prev) => prev.map((t, i) => (i === dragText ? { ...t, x, y } : t)));
    }
  }

  function patchSel(patch: Partial<TextLayer>) {
    if (selText === null) return;
    setTexts((prev) =>
      prev.map((t, i) =>
        i === selText
          ? {
              ...t,
              ...patch,
              scale: patch.scale !== undefined ? Math.min(Math.max(patch.scale, 0.3), 4) : t.scale,
              rotate: patch.rotate !== undefined ? Math.min(Math.max(patch.rotate, -180), 180) : t.rotate,
            }
          : t
      )
    );
  }

  const sel = selText !== null ? texts[selText] : null;

  return (
    <div>
      <div
        className={`relative w-full cursor-crosshair touch-none overflow-hidden rounded-2xl bg-zinc-900 ${aspectClass}`}
        onClick={place}
        onPointerMove={move}
        onPointerUp={() => {
          setDragSticker(null);
          setDragText(null);
        }}
        onPointerLeave={() => {
          setDragSticker(null);
          setDragText(null);
        }}
      >
        {children}
        {stickers.map((s, i) => (
          <button
            key={`s${i}`}
            onPointerDown={(e) => {
              e.stopPropagation();
              setDragSticker(i);
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              setStickers((prev) => prev.filter((_, j) => j !== i));
            }}
            onClick={(e) => e.stopPropagation()}
            className="absolute -translate-x-1/2 -translate-y-1/2 cursor-grab text-4xl active:cursor-grabbing"
            style={{ left: `${s.x * 100}%`, top: `${s.y * 100}%` }}
            title="Drag to move · double-click to remove"
          >
            {s.emoji}
          </button>
        ))}
        {texts.map((layer, i) => (
          <span
            key={`t${i}`}
            onPointerDown={(e) => {
              e.stopPropagation();
              setDragText(i);
              setSelText(i);
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onEditText(i);
            }}
            onClick={(e) => e.stopPropagation()}
            className={`absolute max-w-[85%] cursor-grab select-none active:cursor-grabbing ${
              selText === i ? "outline outline-2 outline-dashed outline-emerald-400/80" : ""
            }`}
            style={{
              left: `${layer.x * 100}%`,
              top: `${layer.y * 100}%`,
              transform: `rotate(${layer.rotate}deg) scale(${layer.scale})`,
            }}
            title="Drag to move · double-click to edit"
          >
            <StyledTextSpan text={layer.text} styleKey={layer.style} />
          </span>
        ))}
        {selectedEmoji && (
          <p className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/60 px-3 py-1 text-xs text-white">
            Click to place {selectedEmoji} · drag to move · double-click to remove
          </p>
        )}
      </div>

      {sel && selText !== null && (
        <div className="mt-2 flex items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-sm">
          <span className="mr-1 max-w-[110px] truncate text-xs text-zinc-500">“{sel.text}”</span>
          <ToolBtn label="A−" onClick={() => patchSel({ scale: sel.scale - 0.2 })} />
          <ToolBtn label="A+" onClick={() => patchSel({ scale: sel.scale + 0.2 })} />
          <ToolBtn label="⟲" onClick={() => patchSel({ rotate: sel.rotate - 15 })} />
          <ToolBtn label="⟳" onClick={() => patchSel({ rotate: sel.rotate + 15 })} />
          <ToolBtn label="✎ Edit" onClick={() => onEditText(selText)} />
          <ToolBtn
            label="✕"
            danger
            onClick={() => {
              setTexts((prev) => prev.filter((_, j) => j !== selText));
              setSelText(null);
            }}
          />
        </div>
      )}
    </div>
  );
}

function ToolBtn({ label, onClick, danger = false }: { label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
        danger
          ? "border-red-400/40 text-red-300 hover:bg-red-400/10"
          : "border-white/15 text-zinc-300 hover:bg-white/5"
      }`}
    >
      {label}
    </button>
  );
}

/** Text editor dialog with live preview and font style chips. */
export function TextEditorDialog({
  initial,
  canRemove,
  onDone,
  onRemove,
  onClose,
}: {
  initial: { draft: string; style: TextStyleKey };
  canRemove: boolean;
  onDone: (text: string, style: TextStyleKey) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(initial.draft);
  const [style, setStyle] = useState<TextStyleKey>(initial.style);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-4" onClick={onClose}>
      <div className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 grid min-h-28 place-items-center rounded-2xl border border-white/10 bg-zinc-950 p-6">
          <StyledTextSpan text={draft || "Your text"} styleKey={style} />
        </div>
        <textarea
          autoFocus
          rows={2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Type something…"
          className="w-full rounded-xl border border-white/10 bg-zinc-900 px-4 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-emerald-400/60"
        />
        <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
          {(Object.keys(TEXT_STYLE_CLASSES) as TextStyleKey[]).map((key) => (
            <button
              key={key}
              onClick={() => setStyle(key)}
              className={`flex min-w-[72px] shrink-0 flex-col items-center gap-1 rounded-xl border bg-zinc-950 px-2 py-2 ${
                style === key ? "border-emerald-400" : "border-white/10"
              }`}
            >
              <StyledTextSpan text="Aa" styleKey={key} small />
              <span className="text-[10px] text-zinc-500">{TEXT_STYLE_CLASSES[key].label}</span>
            </button>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <button
            onClick={() => onDone(draft.trim(), style)}
            className="flex-1 rounded-xl bg-emerald-400 py-2.5 font-bold text-zinc-950 hover:bg-emerald-300"
          >
            Done
          </button>
          {canRemove && (
            <button
              onClick={onRemove}
              className="rounded-xl border border-red-400/40 px-5 py-2.5 text-red-300 hover:bg-red-400/10"
            >
              Remove
            </button>
          )}
          <button onClick={onClose} className="rounded-xl border border-white/15 px-5 py-2.5 text-zinc-300 hover:bg-white/5">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
