import React, { useRef, useState } from "react";
import {
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { type StorySticker, type TextLayer, type TextStyleKey } from "./api";
import { Button } from "./components";
import { colors } from "./theme";

export const OVERLAY_EMOJIS = ["🔥", "❤️", "🎉", "😂", "🎤", "🎧", "💯", "👀", "✨", "🙌", "📸", "💃", "🕺", "🎟️", "💸", "⭐"];

/** Shared text style presets — keys match the API + web. */
export const TEXT_STYLE_DEFS: Record<TextStyleKey, { label: string; container: object; text: object }> = {
  classic: {
    label: "Classic",
    container: {},
    text: {
      color: "#fff",
      fontSize: 26,
      fontWeight: "800",
      textShadowColor: "rgba(0,0,0,0.9)",
      textShadowOffset: { height: 2, width: 0 },
      textShadowRadius: 6,
    },
  },
  bar: {
    label: "Bar",
    container: { backgroundColor: "#fff", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5 },
    text: { color: "#09090b", fontSize: 24, fontWeight: "900" },
  },
  accent: {
    label: "Mint",
    container: { backgroundColor: colors.accent, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5 },
    text: { color: "#09090b", fontSize: 24, fontWeight: "900" },
  },
  neon: {
    label: "Neon",
    container: {},
    text: {
      color: colors.accent,
      fontSize: 28,
      fontWeight: "900",
      textShadowColor: colors.accent,
      textShadowOffset: { height: 0, width: 0 },
      textShadowRadius: 14,
    },
  },
  mono: {
    label: "Type",
    container: { backgroundColor: "rgba(0,0,0,0.65)", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
    text: {
      color: "#fff",
      fontFamily: Platform.select({ android: "monospace", ios: "Courier" }),
      fontSize: 22,
      fontWeight: "700",
    },
  },
  serif: {
    label: "Serif",
    container: {},
    text: {
      color: "#fff",
      fontFamily: Platform.select({ android: "serif", ios: "Georgia" }),
      fontSize: 26,
      fontStyle: "italic",
      fontWeight: "700",
      textShadowColor: "rgba(0,0,0,0.9)",
      textShadowOffset: { height: 2, width: 0 },
      textShadowRadius: 6,
    },
  },
};

export function StyledText({
  text,
  styleKey,
  previewScale = 1,
  maxWidth,
}: {
  text: string;
  styleKey: TextStyleKey;
  previewScale?: number;
  maxWidth?: number;
}) {
  const def = TEXT_STYLE_DEFS[styleKey] ?? TEXT_STYLE_DEFS.classic;
  const textStyle = { ...(def.text as { fontSize?: number }) };
  if (textStyle.fontSize) textStyle.fontSize = textStyle.fontSize * previewScale;
  return (
    <View style={[def.container, maxWidth ? { maxWidth } : null]}>
      <Text style={textStyle as object}>{text}</Text>
    </View>
  );
}

/** Rendered (read-only) text layer with its stored transform. */
export function TextLayerView({ layer, maxWidth }: { layer: TextLayer; maxWidth?: number }) {
  return (
    <View
      pointerEvents="none"
      style={{
        left: `${layer.x * 100}%`,
        position: "absolute",
        top: `${layer.y * 100}%`,
        transform: [{ rotate: `${layer.rotate}deg` }, { scale: layer.scale }],
      }}
    >
      <StyledText text={layer.text} styleKey={layer.style} maxWidth={maxWidth} />
    </View>
  );
}

/** A placed emoji you can drag around the canvas; long-press to remove. */
export function DraggableSticker({
  sticker,
  containerW,
  containerH,
  onMove,
  onRemove,
}: {
  sticker: StorySticker;
  containerW: number;
  containerH: number;
  onMove: (x: number, y: number) => void;
  onRemove: () => void;
}) {
  const moveRef = useRef(onMove);
  moveRef.current = onMove;
  const removeRef = useRef(onRemove);
  removeRef.current = onRemove;
  const grantAt = useRef(0);
  const moved = useRef(false);
  const start = useRef({ x: sticker.x, y: sticker.y });
  const stickerRef = useRef(sticker);
  stickerRef.current = sticker;

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        grantAt.current = Date.now();
        moved.current = false;
        start.current = { x: stickerRef.current.x, y: stickerRef.current.y };
      },
      onPanResponderMove: (_e, g) => {
        if (Math.abs(g.dx) > 6 || Math.abs(g.dy) > 6) moved.current = true;
        moveRef.current(
          Math.min(Math.max(start.current.x + g.dx / containerW, 0.03), 0.97),
          Math.min(Math.max(start.current.y + g.dy / containerH, 0.03), 0.97)
        );
      },
      onPanResponderRelease: () => {
        if (!moved.current && Date.now() - grantAt.current > 450) removeRef.current();
      },
    })
  ).current;

  return (
    <View
      {...pan.panHandlers}
      style={{
        left: `${sticker.x * 100}%`,
        position: "absolute",
        top: `${sticker.y * 100}%`,
        transform: [{ translateX: -22 }, { translateY: -22 }],
      }}
    >
      <Text style={{ fontSize: 42 }}>{sticker.emoji}</Text>
    </View>
  );
}

/**
 * Editable text layer: one finger drags, two fingers pinch to scale and
 * rotate, quick tap opens the editor.
 */
export function TransformableText({
  layer,
  containerW,
  containerH,
  onChange,
  onTap,
}: {
  layer: TextLayer;
  containerW: number;
  containerH: number;
  onChange: (patch: Partial<TextLayer>) => void;
  onTap: () => void;
}) {
  const changeRef = useRef(onChange);
  changeRef.current = onChange;
  const tapRef = useRef(onTap);
  tapRef.current = onTap;
  const layerRef = useRef(layer);
  layerRef.current = layer;
  const moved = useRef(false);
  const start = useRef({ x: layer.x, y: layer.y });
  const pinch = useRef<{ dist: number; angle: number; scale: number; rotate: number } | null>(null);

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        moved.current = false;
        pinch.current = null;
        start.current = { x: layerRef.current.x, y: layerRef.current.y };
      },
      onPanResponderMove: (e, g) => {
        const touches = e.nativeEvent.touches;
        if (touches.length >= 2) {
          moved.current = true;
          const [a, b] = touches;
          const dist = Math.hypot(b.pageX - a.pageX, b.pageY - a.pageY);
          const angle = Math.atan2(b.pageY - a.pageY, b.pageX - a.pageX);
          if (!pinch.current) {
            pinch.current = { angle, dist, rotate: layerRef.current.rotate, scale: layerRef.current.scale };
            return;
          }
          const scale = Math.min(Math.max(pinch.current.scale * (dist / pinch.current.dist), 0.3), 4);
          let rotate = pinch.current.rotate + ((angle - pinch.current.angle) * 180) / Math.PI;
          rotate = Math.min(Math.max(rotate, -180), 180);
          changeRef.current({ rotate: Math.round(rotate), scale: Math.round(scale * 100) / 100 });
        } else {
          pinch.current = null;
          if (Math.abs(g.dx) > 6 || Math.abs(g.dy) > 6) moved.current = true;
          changeRef.current({
            x: Math.min(Math.max(start.current.x + g.dx / containerW, 0), 0.92),
            y: Math.min(Math.max(start.current.y + g.dy / containerH, 0), 0.92),
          });
        }
      },
      onPanResponderRelease: () => {
        pinch.current = null;
        if (!moved.current) tapRef.current();
      },
    })
  ).current;

  return (
    <View
      {...pan.panHandlers}
      style={{
        left: `${layer.x * 100}%`,
        position: "absolute",
        top: `${layer.y * 100}%`,
        transform: [{ rotate: `${layer.rotate}deg` }, { scale: layer.scale }],
      }}
    >
      <StyledText text={layer.text} styleKey={layer.style} />
    </View>
  );
}

/** Full-screen text editor with live preview and font style chips. */
export function TextEditorModal({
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
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.preview}>
          <StyledText text={draft || "Your text"} styleKey={style} />
        </View>
        <View style={styles.sheet}>
          <TextInput
            style={styles.input}
            placeholder="Type something…"
            placeholderTextColor={colors.muted}
            autoFocus
            multiline
            value={draft}
            onChangeText={setDraft}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {(Object.keys(TEXT_STYLE_DEFS) as TextStyleKey[]).map((key) => (
              <Pressable
                key={key}
                style={[styles.fontChip, style === key && { borderColor: colors.accent, borderWidth: 2 }]}
                onPress={() => setStyle(key)}
              >
                <StyledText text="Aa" styleKey={key} previewScale={0.72} />
                <Text style={{ color: colors.muted, fontSize: 10, marginTop: 2 }}>
                  {TEXT_STYLE_DEFS[key].label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
          <Text style={{ color: colors.muted, fontSize: 11 }}>
            Tip: drag with one finger · pinch with two fingers to resize and rotate
          </Text>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Button title="Done" onPress={() => onDone(draft.trim(), style)} />
            </View>
            {canRemove && <Button title="Remove" variant="danger" onPress={onRemove} />}
            <Button title="Cancel" onPress={onClose} variant="secondary" />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: "rgba(0,0,0,0.85)", flex: 1, justifyContent: "flex-end" },
  preview: { alignItems: "center", flex: 1, justifyContent: "center", padding: 24 },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    gap: 10,
    padding: 18,
    paddingBottom: 30,
  },
  input: {
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    color: colors.text,
    fontSize: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  fontChip: {
    alignItems: "center",
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    minWidth: 64,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
});
