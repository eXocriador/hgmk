/** Ukrainian copy of the portal home, the events archive and an event's results. */

export const forms = {
  players: ['гравець', 'гравці', 'гравців'],
  runs: ['проходження вікторин', 'проходження вікторин', 'проходжень вікторин'],
  answers: ['відповідь', 'відповіді', 'відповідей'],
  participants: ['учасник', 'учасники', 'учасників'],
  questions: ['питання', 'питання', 'питань'],
  games: ['гра', 'гри', 'ігор'],
  wins: ['перемога', 'перемоги', 'перемог'],
  forecasts: ['прогноз', 'прогнози', 'прогнозів'],
} as const satisfies Record<string, readonly [string, string, string]>;

export const home = {
  lead: 'Події коледжу й студради, вікторини, ліга синоптиків та оголошення — в одному місці для студентів.',
  hello: (name: string) => `Привіт, ${name}!`,
  since: (date: string) => `з ${date}`,
  past: 'Минулі заходи',
  archive: 'Архів',
  participants: 'Учасників',
  play: 'Увійти у вікторину',
  archiveLink: 'Події коледжу',
  weatherNow: (city: string) => `${city} зараз`,
  week: (city: string) => `Останні 7 днів, ${city}`,
  ms: 'м/с',
  mm: 'мм',
  finished: 'пройшли до кінця',
  top: 'Найкращі',
  results: 'Уся таблиця',
  live: 'Наживо',
  inLobby: (n: number) => `Уже в лобі: ${n}`,
  join: 'Приєднатися',
  haunted: 'Проклятий маєток · вікторина',
  escape: (need: number, of: number) => `Дайте ${need} з ${of} правильних відповідей, щоб вибратися з маєтку`,
  start: 'Почати',
  quizNow: (title: string | null) => (title ? `${title} — пройдіть вікторину і подивіться своє місце` : 'Вікторина зараз — пройдіть і подивіться своє місце'),
  playNow: 'Грати',
  mySeason: 'Мій сезон',
  profile: 'Профіль',
  place: 'місце',
  points: 'балів',
  noGames: "Ще жодної живої гри. Перша — і тут з'являться ваші бали та місце в рейтингу сезону.",
  lastGame: (date: string) => `Остання гра · ${date}`,
  seasonTop: 'Рейтинг сезону',
  seasonAll: 'Увесь рейтинг',
  topEmpty: 'Порожньо — перші місця ще вільні. Бали з кожної живої гри складаються з 1 вересня.',
} as const;

/** Open-Meteo weather codes in words (the home weather card). */
export const weather = {
  clear: 'Ясно',
  partly: 'Мінлива хмарність',
  cloudy: 'Хмарно',
  fog: 'Туман',
  drizzle: 'Мряка',
  shower: 'Злива',
  rain: 'Дощ',
  snow: 'Сніг',
  storm: 'Гроза',
} as const;

export const events = {
  tab: 'Заходи',
  back: 'Заходи',
  date: 'дата',
  finished: 'пройшли до кінця',
  table: 'Таблиця',
  correct: (n: number, of: number) => `${n} з ${of} правильно`,
  stopped: (at: number, of: number) => `зупинились на ${at} з ${of}`,
} as const;

export const calendar = {
  soon: 'Незабаром',
  past: 'Минулі події',
  allEvents: 'Усі події',
  until: (day: string) => `до ${day}`,
  deadline: 'дедлайн',
  results: 'Результати вікторини',
  title: 'Події',
  lead: 'Заходи коледжу й студради за навчальний рік і найближчі дедлайни.',
  emptySoon: 'Найближчих подій поки немає.',
  quizzes: 'Вікторини на Арені',
  news: 'Оголошення',
  eyebrow: 'Календар',
  pageLead: 'Заходи, конкурси, ігри Арени й дедлайни. Усе можна одним файлом додати у свій календар.',
  subscribe: 'У свій календар',
} as const;

export const arena = {
  title: 'Арена',
  lead: 'Вікторини наживо замість Kahoot: ведучий показує QR, студенти відповідають з телефонів без реєстрації.',
  archive: 'Архів вікторин',
} as const;

/** The app shell: the header link, the server-down screen, the footer. */
export const shell = {
  licences: 'Ліцензії',
  toHome: (wordmark: string) => `${wordmark} — на головну`,
  serverDown: 'Сервер не відповідає. Спробуйте за хвилину.',
  privacy: 'Приватність',
  notFound: 'Такої сторінки немає',
  notFoundHome: 'На головну →',
  skip: 'Перейти до змісту',
  stale: 'Сайт оновився, поки сторінка була відкрита.',
  failed: 'Не вдалося показати сторінку.',
  reload: 'Оновити',
} as const;

/** The sections menu of the header and the bottom bar. */
export const nav = {
  home: 'Головна',
  arena: 'Арена',
  league: 'Ліга',
  events: 'Події',
  news: 'Оголошення',
  info: 'Довідник',
  materials: 'Матеріали',
  admin: 'Керування',
  sections: 'Розділи',
  profile: 'Профіль',
  profileOf: (name: string) => `${name} — профіль`,
  more: 'Ще',
  pin: 'Увійти',
  pinMore: ' за PIN',
} as const;

/** Words shared by many screens: fallbacks of errors, loading, "all". */
export const common = {
  error: 'Помилка',
  network: "Немає зв'язку з сервером",
  serverError: 'Сервер відповів помилкою',
  loading: 'Завантаження',
  all: 'Усі',
} as const;

/** File sizes. */
export const units = {
  bytes: (n: number) => `${n} Б`,
  kb: (n: number) => `${n} КБ`,
  mb: (n: string) => `${n} МБ`,
} as const;

/** The profile page. */
export const profile = {
  nameShort: 'Ім’я — щонайменше 2 літери',
  title: 'Профіль',
  lead: 'Так вас бачать інші в іграх, рейтингах і лізі.',
  look: "Ім'я та аватарка",
  saved: 'Збережено ✓',
  save: 'Зберегти',
  create: 'Створити профіль гравця',
  score: 'Мій рахунок',
  points: 'балів в іграх',
  best: 'найкраще місце',
  practice: 'соло-проходжень',
  device: 'Інший пристрій',
  deviceLead: 'Профіль живе в цьому браузері. Щоб грати ним із телефона чи ноутбука, відскануйте код там — і ви будете тим самим гравцем.',
  deviceWarn: 'Не показуйте цей код чужим: хто його відсканує, гратиме вашим іменем.',
  showCode: 'Показати код',
  host: 'Ведучий',
  signOut: 'Вийти з керування',
  deleteTitle: 'Видалити профіль',
  deleteLead: "Прогнози й соло-проходження зникнуть. В архіві зіграних ігор лишиться ім'я того дня — без зв'язку з вами.",
  deleteConfirm: 'Видалити профіль назавжди?',
  delete: 'Видалити',
} as const;

/** The name, colour and avatar picker (profile and the first game). */
export const look = {
  random: 'Випадково',
  name: "Ім'я в грі",
  otherName: "Інше випадкове ім'я",
  pick: 'Обрати аватарку й колір',
  color: 'Колір',
  avatar: 'Аватарка',
} as const;

/** The guide (info pages). */
export const info = {
  eyebrow: 'Студентам',
  title: 'Довідник',
  lead: 'Контакти, кабінети, FAQ першокурсника. Першоджерело — офіційний сайт коледжу.',
  updated: (date: string) => `Оновлено ${date}`,
  empty: 'Довідник ще наповнюється.',
  pick: 'Оберіть розділ зі списку.',
} as const;

/** The pages whose words name the site's city or website (from the site config). */
export const sitePages = {
  leagueLead: (city: string) =>
    `Щодня прогнозуйте погоду на завтра у місті ${city}. Факт сайт бере з Open-Meteo, а бали за точність ідуть у таблицю сезону.`,
  newsLead: (website: string | null) => (website ? `Закріплене — нагорі. Офіційні накази й розклад — на ${website}.` : 'Закріплене — нагорі.'),
  newsEyebrow: 'Новини',
  newsTitle: 'Оголошення',
  newsEmpty: "Оголошень поки немає. Зміни в розкладі й новини з'являтимуться тут.",
  pinned: 'Закріплено',
  privacyEyebrow: 'Студпортал',
  officialSite: 'Офіційний сайт',
  privacyTitle: 'Політика приватності',
  back: '← Назад',
  backHome: '← На головну',
} as const;

/** The admin sign-in (`/login`, `/admin`, the projector). */
export const signIn = {
  title: 'Вхід для ведучих',
  lede: 'Гравцям вхід не потрібен. Тут — лише для тих, хто веде ігри.',
  toPortal: '← На портал',
  loading: 'Завантаження…',
  tokenLabel: 'Токен адміністратора',
  tokenHint: 'ADMIN_TOKEN із середовища сервера.',
  submit: 'Увійти',
  refusals: {
    WRONG_TOKEN: 'Токен не підходить.',
    TOO_MANY_TRIES: 'Забагато спроб. Зачекайте хвилину й спробуйте ще раз.',
  } as Record<string, string>,
  failed: (code: string) =>
    code === 'network'
      ? "Немає зв'язку з сервером. Спробуйте ще раз."
      : code === 'INVALID_ORIGIN'
        ? 'Вхід відхилено: сторінку відкрито з іншої адреси.'
        : `Не вдалося ввійти (${code}). Спробуйте ще раз.`,
  withProvider: (label: string) => `Увійти через ${label}`,
  unavailable: 'Вхід зараз недоступний: сервер входу не відповідає. Спробуйте за хвилину.',
  refused: (reason: string | null) =>
    reason === 'no_access'
      ? 'Цей акаунт не має доступу до керування.'
      : reason === 'unavailable'
        ? 'Сервер входу не відповідає. Спробуйте за хвилину.'
        : 'Вхід не вдався. Спробуйте ще раз.',
  signedInAs: 'Ви ввійшли як',
  noAccess: 'але цей акаунт не має доступу до керування.',
  signOut: 'Вийти',
} as const;

export const quizEditor = {
  title: 'Назва вікторини',
  topic: 'Тема',
  topicHint: 'Екологія, Метеорологія…',
  description: 'Короткий опис',
  type: 'Тип питання',
  text: 'Текст питання',
  explanation: 'Пояснення після відповіді',
  explanationHint: "Пояснення після відповіді (необов'язково): чому так, цікавий факт",
  option: (n: number) => `Варіант ${n}`,
  item: (n: number) => `Пункт ${n}`,
  time: 'Час на відповідь, с',
  seconds: 'с',
  correct: (n: number) => `Варіант ${n} правильний`,
} as const;
