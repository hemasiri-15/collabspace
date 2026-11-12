import type { Difficulty, WordCategory } from '@collabspace/shared';

/**
 * Words to draw. They live on the server only, so a guesser's browser never contains the list.
 * Plain common nouns and verbs, chosen to be drawable; easy ones are single, simple shapes.
 */
export const WORDS: Record<WordCategory, Record<Difficulty, readonly string[]>> = {
  animals: {
    easy: ['cat', 'dog', 'fish', 'bird', 'snake', 'duck', 'pig', 'frog', 'cow', 'bee'],
    medium: ['elephant', 'giraffe', 'penguin', 'octopus', 'butterfly', 'turtle', 'kangaroo', 'owl'],
    hard: ['chameleon', 'flamingo', 'porcupine', 'jellyfish', 'hedgehog', 'peacock', 'platypus'],
  },
  food: {
    easy: ['apple', 'pizza', 'egg', 'banana', 'cake', 'bread', 'cheese', 'carrot', 'cookie'],
    medium: ['sandwich', 'pancake', 'watermelon', 'ice cream', 'popcorn', 'spaghetti', 'pineapple'],
    hard: ['sushi', 'burrito', 'croissant', 'cupcake', 'broccoli', 'lasagna', 'avocado', 'pretzel'],
  },
  objects: {
    easy: ['house', 'chair', 'key', 'clock', 'book', 'cup', 'ball', 'hat', 'shoe', 'door'],
    medium: ['umbrella', 'bicycle', 'guitar', 'telescope', 'backpack', 'lighthouse', 'scissors'],
    hard: [
      'compass',
      'hourglass',
      'chandelier',
      'typewriter',
      'parachute',
      'wheelbarrow',
      'anchor',
    ],
  },
  places: {
    easy: ['beach', 'tree', 'moon', 'sun', 'mountain', 'bridge', 'farm', 'castle', 'river'],
    medium: ['airport', 'volcano', 'library', 'campsite', 'waterfall', 'desert', 'playground'],
    hard: ['pyramid', 'greenhouse', 'skyscraper', 'observatory', 'windmill', 'igloo', 'harbour'],
  },
  actions: {
    easy: ['sleeping', 'running', 'eating', 'jumping', 'swimming', 'crying', 'dancing', 'reading'],
    medium: ['fishing', 'painting', 'climbing', 'sneezing', 'skiing', 'juggling', 'camping'],
    hard: ['babysitting', 'skateboarding', 'daydreaming', 'sunbathing', 'parachuting', 'gardening'],
  },
};

export function wordPool(category: WordCategory | 'any', difficulty: Difficulty | 'any'): string[] {
  const cats = category === 'any' ? (Object.keys(WORDS) as WordCategory[]) : [category];
  const diffs: Difficulty[] = difficulty === 'any' ? ['easy', 'medium', 'hard'] : [difficulty];
  return cats.flatMap((c) => diffs.flatMap((d) => [...WORDS[c][d]]));
}
