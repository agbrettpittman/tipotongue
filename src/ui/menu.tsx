import { useEffect, useState } from 'react';
import { Pressable } from 'react-native';

import { Sheet, T } from './components';
import { useTheme } from './theme';

export type MenuOption = { text: string; onPress: () => void; destructive?: boolean };
type Menu = { title: string; message?: string; options: MenuOption[] };

let show: ((menu: Menu) => void) | null = null;

/**
 * A list of actions in a bottom sheet. Use it instead of Alert for more than two choices: Android
 * alerts show at most three buttons (dropping the rest, Cancel included) and can't be backed out of.
 */
export function showMenu(title: string, options: MenuOption[], message?: string) {
  show?.({ title, message, options });
}

/** Mounted once at the root so `showMenu` works from anywhere. */
export function MenuHost() {
  const c = useTheme();
  const [menu, setMenu] = useState<Menu | null>(null);

  useEffect(() => {
    show = setMenu;
    return () => {
      show = null;
    };
  }, []);

  return (
    <Sheet visible={!!menu} title={menu?.title ?? ''} onClose={() => setMenu(null)}>
      {menu?.message ? <T variant="muted">{menu.message}</T> : null}
      {menu?.options.map((o) => (
        <Pressable
          key={o.text}
          accessibilityRole="button"
          onPress={() => {
            setMenu(null);
            o.onPress();
          }}
          style={({ pressed }) => ({
            paddingVertical: 14,
            paddingHorizontal: 4,
            borderRadius: 10,
            backgroundColor: pressed ? c.chip : 'transparent',
          })}
        >
          <T variant="label" style={o.destructive ? { color: c.danger } : undefined}>
            {o.text}
          </T>
        </Pressable>
      ))}
    </Sheet>
  );
}
