import { Image } from 'expo-image';
import { type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  type TextStyle,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { initials } from '@/lib/display';

import { colorFor, useTheme } from './theme';

export function T({
  children,
  variant = 'body',
  style,
  numberOfLines,
}: {
  children: ReactNode;
  variant?: 'title' | 'heading' | 'body' | 'muted' | 'small' | 'label';
  style?: TextStyle | TextStyle[];
  numberOfLines?: number;
}) {
  const c = useTheme();
  const base: Record<string, TextStyle> = {
    title: { fontSize: 22, fontWeight: '700', color: c.text },
    heading: { fontSize: 13, fontWeight: '700', color: c.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
    body: { fontSize: 16, color: c.text },
    muted: { fontSize: 14, color: c.muted },
    small: { fontSize: 12, color: c.muted },
    label: { fontSize: 14, fontWeight: '600', color: c.text },
  };
  return (
    <Text style={[base[variant], style]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  );
}

export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  style,
  small,
}: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  style?: ViewStyle;
  small?: boolean;
}) {
  const c = useTheme();
  const bg = { primary: c.primary, secondary: c.chip, danger: c.chip, ghost: 'transparent' }[kind];
  const fg = { primary: c.primaryText, secondary: c.text, danger: c.danger, ghost: c.primary }[kind];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        {
          backgroundColor: bg,
          paddingVertical: small ? 6 : 11,
          paddingHorizontal: small ? 12 : 16,
          borderRadius: 10,
          alignItems: 'center',
          opacity: disabled ? 0.4 : pressed ? 0.75 : 1,
        },
        style,
      ]}
    >
      <Text style={{ color: fg, fontWeight: '600', fontSize: small ? 14 : 16 }}>{title}</Text>
    </Pressable>
  );
}

export function Chip({
  label,
  active,
  onPress,
  onLongPress,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
}) {
  const c = useTheme();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => ({
        backgroundColor: active ? c.chipActive : c.chip,
        borderColor: active ? c.primary : 'transparent',
        borderWidth: 1,
        borderRadius: 16,
        paddingVertical: 5,
        paddingHorizontal: 12,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text style={{ color: active ? c.primary : c.text, fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

export function ChipRow({ children, scroll }: { children: ReactNode; scroll?: boolean }) {
  if (scroll) {
    return (
      // "handled": a sheet opened from a chip (circle search) gets its taps while the keyboard is up.
      <ScrollView
        horizontal
        keyboardShouldPersistTaps="handled"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}
      >
        {children}
      </ScrollView>
    );
  }
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>;
}

export function Input(props: TextInputProps & { label?: string }) {
  const c = useTheme();
  const { label, style, ...rest } = props;
  return (
    <View style={{ gap: 4 }}>
      {label ? <T variant="small">{label}</T> : null}
      <TextInput
        placeholderTextColor={c.muted}
        {...rest}
        style={[
          {
            backgroundColor: c.card,
            color: c.text,
            borderColor: c.border,
            borderWidth: StyleSheet.hairlineWidth * 2,
            borderRadius: 10,
            paddingHorizontal: 12,
            paddingVertical: 9,
            fontSize: 16,
            textAlignVertical: rest.multiline ? 'top' : 'center',
          },
          style,
        ]}
      />
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const c = useTheme();
  return (
    <View
      style={[
        { backgroundColor: c.card, borderRadius: 14, padding: 14, gap: 10, borderColor: c.border, borderWidth: StyleSheet.hairlineWidth },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 24 }}>
        <T variant="heading">{title}</T>
        {right}
      </View>
      {children}
    </View>
  );
}

export function Row({
  title,
  subtitle,
  right,
  left,
  onPress,
  onLongPress,
}: {
  title: string;
  subtitle?: string | null;
  right?: ReactNode;
  left?: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
}) {
  const c = useTheme();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 10,
        paddingHorizontal: 16,
        backgroundColor: pressed && (onPress || onLongPress) ? c.chip : 'transparent',
      })}
    >
      {left}
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="body" numberOfLines={1}>
          {title}
        </T>
        {subtitle ? (
          <T variant="muted" numberOfLines={1}>
            {subtitle}
          </T>
        ) : null}
      </View>
      {right}
    </Pressable>
  );
}

export function Avatar({ name, path, seed, size = 44 }: { name?: string | null; path?: string | null; seed: string; size?: number }) {
  const label = initials(name);
  if (path) {
    return <Image source={{ uri: path }} style={{ width: size, height: size, borderRadius: size / 2 }} contentFit="cover" />;
  }
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colorFor(seed),
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: '#fff', fontWeight: '700', fontSize: size * (label ? 0.38 : 0.45) }}>{label ?? '?'}</Text>
    </View>
  );
}

export function Fab({ onPress, label = '+' }: { onPress: () => void; label?: string }) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Pressable
      accessibilityLabel="Add person"
      onPress={onPress}
      style={({ pressed }) => ({
        position: 'absolute',
        right: 20,
        bottom: 20 + Math.max(0, insets.bottom - 40),
        width: 60,
        height: 60,
        borderRadius: 30,
        backgroundColor: c.primary,
        alignItems: 'center',
        justifyContent: 'center',
        elevation: 4,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Text style={{ color: c.primaryText, fontSize: 30, lineHeight: 34 }}>{label}</Text>
    </Pressable>
  );
}

/** Bottom sheet built on Modal; content scrolls and stays above the keyboard. */
export function Sheet({
  visible,
  onClose,
  title,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={onClose} />
        <View
          style={{
            backgroundColor: c.bg,
            borderTopLeftRadius: 18,
            borderTopRightRadius: 18,
            maxHeight: '85%',
            paddingBottom: insets.bottom + 12,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', padding: 16, paddingBottom: 8 }}>
            <T variant="title" style={{ flex: 1, fontSize: 18 }}>
              {title}
            </T>
            <Button title="Close" kind="ghost" small onPress={onClose} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 12 }}>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Empty({ title, body }: { title: string; body?: string }) {
  return (
    <View style={{ alignItems: 'center', padding: 40, gap: 6 }}>
      <T variant="label">{title}</T>
      {body ? <T variant="muted" style={{ textAlign: 'center' }}>{body}</T> : null}
    </View>
  );
}

export function Divider() {
  const c = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.border, marginLeft: 72 }} />;
}

export function Check({ on }: { on: boolean }) {
  const c = useTheme();
  return (
    <View
      style={{
        width: 24,
        height: 24,
        borderRadius: 6,
        borderWidth: 2,
        borderColor: on ? c.primary : c.muted,
        backgroundColor: on ? c.primary : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {on ? <Text style={{ color: c.primaryText, fontWeight: '700', fontSize: 15, lineHeight: 18 }}>✓</Text> : null}
    </View>
  );
}
