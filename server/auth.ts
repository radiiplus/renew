import { remoteChallenge, remoteEnabled } from './remote.js';

type Challenge = { message: string; expires: number };
const local = new Map<string, Challenge>();

export const challenge = {
  async set(addr: string, value: Challenge) {
    if (remoteEnabled) return remoteChallenge.set(addr, value);
    for (const [key, item] of local) if (item.expires <= Date.now()) local.delete(key);
    local.set(addr, value);
  },
  async get(addr: string): Promise<Challenge | undefined> {
    return remoteEnabled ? remoteChallenge.get(addr) : local.get(addr);
  },
  async consume(addr: string, message: string): Promise<boolean> {
    if (remoteEnabled) return remoteChallenge.consume(addr, message);
    const current = local.get(addr);
    if (!current || current.message !== message || current.expires <= Date.now()) return false;
    return local.delete(addr);
  },
};
