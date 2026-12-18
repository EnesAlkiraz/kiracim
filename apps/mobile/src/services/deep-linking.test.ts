import { describe, expect, it } from 'vitest';
import { parseDeepLink, parseNotificationPayload } from './deep-linking';

describe('deep-linking', () => {
  it('sözleşme derin bağlantısını çözümler', () => {
    expect(parseDeepLink('kiracim://contract/abc-123')).toEqual({
      kind: 'contract',
      contractId: 'abc-123',
    });
  });

  it('bildirim payloadından sözleşme yönlendirmesi üretir', () => {
    expect(parseNotificationPayload({ screen: 'contract', contractId: 'c1' })).toEqual({
      kind: 'contract',
      contractId: 'c1',
    });
  });
});
