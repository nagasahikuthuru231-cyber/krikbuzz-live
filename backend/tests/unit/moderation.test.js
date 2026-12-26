import { describe, it, expect } from 'vitest';
import { localModerate, moderateMessage } from '../../src/ai/moderation.js';

const disabled = { enabled: false, complete: async () => null };
const working = (reply) => ({ enabled: true, complete: async () => reply });
const broken = { enabled: true, complete: async () => { throw new Error('timeout'); } };

describe('moderation', () => {
  it('local rules flag a threat', () => {
    expect(localModerate('I will kill you after the match').flagged).toBe(true);
  });

  it('ordinary cricket talk is not flagged', () => {
    expect(localModerate('India needs one big over now!').flagged).toBe(false);
  });

  it('a local block is final even if the AI says SAFE', async () => {
    const v = await moderateMessage('I will kill you', working('SAFE'));
    expect(v.flagged).toBe(true);
  });

  it('AI BLOCK verdicts are honoured', async () => {
    const v = await moderateMessage('some borderline text', working('BLOCK'));
    expect(v.flagged).toBe(true);
    expect(v.source).toBe('ai');
  });

  it('falls back to local rules when the provider fails', async () => {
    const v = await moderateMessage('great six!', broken);
    expect(v.flagged).toBe(false);
    expect(v.source).toBe('local-fallback');
  });

  it('works with no AI provider configured', async () => {
    expect((await moderateMessage('nice catch', disabled)).flagged).toBe(false);
  });
});
