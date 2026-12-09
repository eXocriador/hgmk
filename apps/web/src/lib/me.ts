import { get, type Me } from '../api';
import { playerToken, setPlayerToken } from './player';

/** The session. A key unknown to the DB (profile deleted) is forgotten, or it lives forever. */
export function fetchMe(): Promise<Me> {
  return get<Me>('/api/me').then((me) => {
    if (!me.player && playerToken()) setPlayerToken(null);
    return me;
  });
}
