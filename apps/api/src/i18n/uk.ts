/** Ukrainian messages of the API that players and the admin read as is. */

export const valentine = {
  noFile: 'Файл не передано',
  badType: 'Підтримуються фото (JPEG, PNG, WebP, GIF), відео (MP4, MOV, WebM) і аудіо (MP3, M4A, AAC, OGG, WAV, FLAC)',
  tooLarge: (mb: number) => `Файл більший за ${mb} МБ`,
  closed: 'Скринька зараз зачинена',
  empty: 'Напишіть кілька слів, додайте файл або посилання',
  link: 'Посилання має починатися з https://',
  tooMany: 'Забагато валентинок за годину. Спробуйте трохи згодом.',
  cap: (n: number) => `Від одного профілю — щонайбільше ${n} валентинок`,
  full: 'Скринька переповнена файлами. Надішліть текст або посилання.',
  notYours: 'Валентинку не знайдено',
  dates: 'Скринька має зачинятися пізніше, ніж відчиняється',
} as const;

/** The built-in site config: a neutral portal in a demo city. A deployment names itself with SITE_FILE. */
export const siteDefaults = {
  name: 'Студентський портал',
  shortName: 'Портал',
  wordmark: ['Портал', 'студентів'] as [string, string],
  description: 'Студентський портал: живі вікторини «Арена», ліга синоптиків, оголошення, події та матеріали.',
  locale: 'uk_UA',
  league: { city: 'Київ', latitude: 50.4501, longitude: 30.5234, timezone: 'Europe/Kyiv' },
};

/** Generic answers of the error handler. */
export const errors = {
  tooLarge: 'Файл завеликий',
  badRequest: 'Некоректний запит',
  internal: 'Помилка сервера. Спробуйте ще раз.',
  foreignOrigin: 'Запит з іншого сайту відхилено. Відкрийте портал за його адресою.',
} as const;

/** The name of the events calendar feed (/api/events.ics). */
export const calendarName = (shortName: string) => `Події ${shortName}`;

/** Shared answers of the routes. */
export const http = {
  notFound: 'Не знайдено',
  signIn: 'Потрібно увійти',
  adminOnly: 'Лише для адміністратора',
  invalidData: 'некоректні дані',
} as const;

/** Arena: live games over the socket and the quiz admin routes. */
export const arena = {
  unexpected: 'Щось пішло не так. Спробуйте ще раз.',
  over: 'Гра вже закінчилась',
  nameRequired: 'Вкажіть ім\'я',
  pickTeam: 'Оберіть команду',
  removed: 'Ведучий вилучив вас із гри',
  closed: 'Ведучий закрив гру',
  noQuestions: 'У вікторині немає питань',
  noPlayers: 'Ще ніхто не приєднався',
  timeUp: 'Час на відповідь минув',
  notInThisGame: 'Ви не в цій грі',
  notInGame: 'Ви не в грі',
  answered: 'Відповідь уже прийнято',
  unrecognized: 'Відповідь не розпізнано',
  hostAdminOnly: 'Вести гру може лише адміністратор',
  quizNotFound: 'Вікторину не знайдено',
  quizBroken: (problem: string) => `Вікторина з помилкою: ${problem}`,
  teamsNeedTwo: 'Для командної гри потрібно хоча б дві команди',
  gameGone: 'Гру не знайдено або вона вже закінчилась',
  noPin: 'Гри з таким PIN немає',
  gameNotFound: 'Гру не знайдено',
  titleRequired: 'Потрібна назва',
  questionProblem: (n: number, problem: string) => `Питання ${n}: ${problem}`,
  publishEmpty: 'Не можна опублікувати вікторину без питань',
  copyTitle: (title: string) => `${title} (копія)`,
  notPractice: 'Вікторина недоступна для самостійного проходження',
  questionNotFound: 'Питання не знайдено',
} as const;

/** Player profiles. */
export const players = {
  deletedName: 'Гравець',
  pickName: 'Спершу оберіть ім\'я',
  nameMin: 'Ім\'я — щонайменше 2 символи',
  unknownColor: 'Невідомий колір',
  unknownAvatar: 'Невідома аватарка',
  tooMany: 'Забагато нових профілів з цієї мережі. Спробуйте за кілька хвилин.',
} as const;

/** Portal content: announcements, events, pages, files. */
export const portal = {
  headingRequired: 'Потрібен заголовок',
  titleRequired: 'Потрібна назва',
  slug: 'Адреса: латиниця, цифри, дефіс',
  pageNotFound: 'Сторінку не знайдено',
  fileOrLink: 'Потрібен файл або посилання',
  linkScheme: 'Посилання має починатися з http:// або https://',
  noFile: 'Файл не передано',
  imageTypes: 'Підтримуються PNG, JPEG, WebP і GIF',
  tooLarge: (mb: number) => `Файл більший за ${mb} МБ`,
  fileNotFound: 'Файл не знайдено',
} as const;

/** Solo quiz of an event (`/play`). */
export const play = {
  noEvent: 'Вікторини зараз немає',
  notOpen: 'Вікторина ще не почалась',
  stale: 'Це питання вже позаду',
  eventNotFound: 'Захід не знайдено',
} as const;

/** Forecasters' league. */
export const league = {
  minAboveMax: 'Мінімум не може бути вищим за максимум',
} as const;
