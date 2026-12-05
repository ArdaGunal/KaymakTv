import React from 'react';
import { Platform, Text, type TextProps } from 'react-native';

export const listeMetinYonu = Platform.OS === 'web' ? { dir: 'auto' as const } : {};

export default function ListeMetni({ style, ...props }: TextProps) {
  return <Text {...props} {...listeMetinYonu} style={[{ writingDirection: 'auto', flexShrink: 1 }, style]} />;
}
