import { useEffect } from 'react';
export const useFocusEffect = (callback) => useEffect(callback, [callback]);
export const useHeaderHeight = () => 0;
export function HeaderBackButton() {
  return null;
}
