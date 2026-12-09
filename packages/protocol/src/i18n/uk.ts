/** Ukrainian words of the protocol that players and the admin see: generated names, labels, editor messages. */

/** Avatar nouns of the name generator, with grammatical gender (`f` = feminine) so the adjective agrees. */
export const avatarNouns = {
  fox: { noun: 'Лис', f: false },
  bear: { noun: 'Ведмідь', f: false },
  cat: { noun: 'Кіт', f: false },
  hedgehog: { noun: 'Їжак', f: false },
  penguin: { noun: 'Пінгвін', f: false },
  tiger: { noun: 'Тигр', f: false },
  lion: { noun: 'Лев', f: false },
  raccoon: { noun: 'Єнот', f: false },
  octopus: { noun: 'Восьминіг', f: false },
  dolphin: { noun: 'Дельфін', f: false },
  whale: { noun: 'Кит', f: false },
  parrot: { noun: 'Папуга', f: false },
  wolf: { noun: 'Вовк', f: false },
  eagle: { noun: 'Орел', f: false },
  crab: { noun: 'Краб', f: false },
  dog: { noun: 'Пес', f: false },
  owl: { noun: 'Сова', f: true },
  panda: { noun: 'Панда', f: true },
  frog: { noun: 'Жаба', f: true },
  koala: { noun: 'Коала', f: true },
  turtle: { noun: 'Черепаха', f: true },
  bee: { noun: 'Бджола', f: true },
  monkey: { noun: 'Мавпа', f: true },
  shark: { noun: 'Акула', f: true },
  squirrel: { noun: 'Білка', f: true },
  duck: { noun: 'Качка', f: true },
  zebra: { noun: 'Зебра', f: true },
  llama: { noun: 'Лама', f: true },
  otter: { noun: 'Видра', f: true },
  lizard: { noun: 'Ящірка', f: true },
} as const;

/** Masculine forms; half are weather words. */
export const adjectives = [
  'Хмарний', 'Грозовий', 'Сонячний', 'Туманний', 'Вітряний', 'Сніжний', 'Райдужний', 'Дощовий',
  'Морозний', 'Штормовий', 'Полярний', 'Тропічний', 'Зоряний', 'Місячний', 'Космічний', 'Хоробрий',
  'Мудрий', 'Швидкий', 'Веселий', 'Таємничий', 'Спокійний', 'Рішучий', 'Кмітливий', 'Яскравий',
] as const;

/** Feminine form: the 2-letter masculine ending becomes "а". */
export const feminineAdjective = (masc: string): string => `${masc.slice(0, -2)}а`;

export const questionTypeLabels = {
  single: 'Один варіант',
  multi: 'Кілька варіантів',
  number: 'Оціни число',
  map: 'Постав на мапі',
  order: 'Розстав по порядку',
  poll: 'Опитування',
  wordcloud: 'Хмара слів',
} as const;

/** Messages of the quiz editor validation (`questionProblem`). */
export const questionProblems = {
  emptyText: 'Порожній текст питання',
  time: 'Час на відповідь — від 5 до 300 с',
  optionCount: 'Потрібно від 2 до 6 варіантів',
  emptyOption: 'Порожній варіант відповіді',
  noCorrect: 'Не позначено правильний варіант',
  noCorrects: 'Не позначено правильні варіанти',
  noNumber: 'Не задано правильне число',
  numberRange: 'Межа нуля балів має бути більшою за допуск',
  mapRange: 'Межа нуля балів має бути більшою за радіус',
  itemCount: 'Потрібно від 3 до 8 пунктів',
  emptyItem: 'Порожній пункт',
} as const;

export const quizThemeLabels = {
  halloween: 'Гелловін — проклятий маєток',
} as const;
