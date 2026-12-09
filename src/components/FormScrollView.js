import React, { useCallback, useEffect, useRef } from 'react';
import { Keyboard, KeyboardAvoidingView, ScrollView, StyleSheet } from 'react-native';
import { useHeaderHeight } from '@react-navigation/elements';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

// Native headers and full-screen modals have different screen origins.
// Keep keyboard avoidance here so forms never apply two keyboard insets.
export default function FormScrollView({
  children, contentContainerStyle, style, modal = false,
  edges = ['left', 'right'], ...props
}) {
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const scroll = useRef(null);
  const focusedTarget = useRef(null);
  const frame = useRef(null);
  const offset = modal ? 0 : headerHeight;
  const scrollOffset = offset + (edges.includes('top') ? insets.top : 0);
  const content = StyleSheet.flatten(contentContainerStyle) ?? {};
  const bottom = content.paddingBottom ?? content.paddingVertical ?? content.padding ?? 24;

  const revealFocusedInput = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      if (focusedTarget.current != null && Keyboard.isVisible()) {
        scroll.current?.scrollResponderScrollNativeHandleToKeyboard(
          focusedTarget.current, scrollOffset + 16, true,
        );
      }
    });
  }, [scrollOffset]);

  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', revealFocusedInput);
    const changed = Keyboard.addListener('keyboardDidChangeFrame', revealFocusedInput);
    return () => {
      shown.remove();
      changed.remove();
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, [revealFocusedInput]);

  return (
    <KeyboardAvoidingView style={[styles.fill, style]} behavior="padding" keyboardVerticalOffset={offset}>
      <SafeAreaView style={styles.fill} edges={edges}>
        <ScrollView
          {...props}
          ref={scroll}
          style={styles.fill}
          contentContainerStyle={[styles.content, contentContainerStyle, { paddingBottom: bottom + insets.bottom }]}
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustKeyboardInsets={false}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          onFocus={(event) => {
            focusedTarget.current = event.nativeEvent.target;
            revealFocusedInput();
          }}
          onBlur={() => { focusedTarget.current = null; }}
          onLayout={revealFocusedInput}
        >
          {children}
        </ScrollView>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { flexGrow: 1 },
});
