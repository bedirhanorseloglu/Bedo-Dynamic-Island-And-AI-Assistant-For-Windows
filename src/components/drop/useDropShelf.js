import { useCallback, useEffect, useReducer } from 'react';
import { emptyShelf, updateShelf } from '../../drop/shelfState.mjs';
import './drop-feedback.css';

export function useDropShelf() {
  const [{ files, received }, dispatch] = useReducer(updateShelf, emptyShelf);
  const setFiles = useCallback(list => dispatch({ type: 'change', files: list }), []);
  const settle = useCallback(() => dispatch({ type: 'settle' }), []);

  useEffect(() => {
    let active = true;
    const unsubscribe = window.twocode?.onDropShelfUpdate?.(setFiles);
    window.twocode?.getDropShelf?.().then(list => {
      if (active) dispatch({ type: 'initial', files: list });
    });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [setFiles]);

  useEffect(() => {
    if (!received) return;
    const timer = setTimeout(settle, 1250);
    document.addEventListener('visibilitychange', settle);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', settle);
    };
  }, [received, settle]);

  return { files, setFiles, received, settle };
}
