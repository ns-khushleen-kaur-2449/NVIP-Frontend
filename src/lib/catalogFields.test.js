import { PLAIN_WORD_LANGUAGE, wordIn, wordLanguages, withWord } from './catalogFields';

it('reads the languages words may be written in from the settings response', () => {
  expect(wordLanguages({ options: { language_names: { en: 'English', zz: 'Testish' } } }))
    .toEqual([{ code: 'en', name: 'English' }, { code: 'zz', name: 'Testish' }]);
  expect(wordLanguages(null)).toEqual([]);
});

it('keeps a plain word as the plain-word language and adds others as a map', () => {
  expect(wordIn('car', PLAIN_WORD_LANGUAGE)).toBe('car');
  expect(wordIn('car', 'zz')).toBe('');
  expect(withWord('car', 'zz', 'zar')).toEqual({ [PLAIN_WORD_LANGUAGE]: 'car', zz: 'zar' });
  expect(withWord({ [PLAIN_WORD_LANGUAGE]: 'car', zz: 'zar' }, 'zz', '')).toBe('car');
});
