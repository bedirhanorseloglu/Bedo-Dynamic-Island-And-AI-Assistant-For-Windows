import { useCallback, useEffect, useReducer } from 'react';
import { updateAgentActivity } from '../../island/agentActivity.mjs';

export function useAgentActivity() {
  const [sessions, dispatch] = useReducer(updateAgentActivity, null, () => new Map());
  const record = useCallback(event => dispatch({ event, now: Date.now() }), []);

  useEffect(() => {
    if (!sessions.size) return;
    const deadline = Math.min(...sessions.values());
    const timer = setTimeout(() => record(), Math.max(0, deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [sessions, record]);

  return [sessions.size > 0, record];
}
