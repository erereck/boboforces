import { describe, expect, it } from 'vitest';
import { NEWS_ITEMS, NEWS_MAX_ITEMS } from './news.ts';

describe('Novidades', () => {
  it('não tem item a mais do que a tela mostra', () => {
    // Na v3 o sexto item nunca apareceu.
    expect(NEWS_ITEMS.length).toBeGreaterThan(0);
    expect(NEWS_ITEMS.length).toBeLessThanOrEqual(NEWS_MAX_ITEMS);
  });
});
