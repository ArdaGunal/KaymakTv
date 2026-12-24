import React from 'react';
import { Redirect } from 'expo-router';

/**
 * Web'de oynatıcı ekranı YOK: fragman YouTube'da açılır (`MediaTrailer`). Bu dosya
 * `react-native-webview` ve `expo-screen-orientation`'ın web paketine girmesini de önler.
 */
export default function FragmanEkrani() {
  return <Redirect href="/" />;
}
