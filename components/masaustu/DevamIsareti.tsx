import React, { useRef } from 'react';
import { View } from 'react-native';
import { useEkranaYaklas } from '../../hooks/useEkranaYaklas';

/** Listenin sonuna konur; ekrana yaklaşınca (800 px kala) `onYaklas` çağırır. */
export default function DevamIsareti({ onYaklas }: { onYaklas: () => void }) {
  const ref = useRef<View>(null);
  useEkranaYaklas(ref, 800, onYaklas);
  return <View ref={ref} style={{ height: 1 }} />;
}
