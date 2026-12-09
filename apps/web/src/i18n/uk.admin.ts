/** Ukrainian copy of the admin area: the tabs, the content lists and forms, and the quiz editor. */

/** Words every admin form and list shares. */
export const adminCommon = {
  title: 'Керування',
  lead: 'Наповнення сайту. Бачите лише ви.',
  tabs: {
    quizzes: 'Вікторини',
    posts: 'Оголошення',
    events: 'Події',
    pages: 'Довідник',
    materials: 'Матеріали',
  },
  edit: 'Редагувати',
  copy: 'Копія',
  delete: 'Видалити',
  deleteAsk: 'Видалити?',
  save: 'Зберегти',
  cancel: 'Скасувати',
  loading: 'Завантаження…',
  quoted: (title: string) => `«${title}»`,
  published: 'опубліковано',
  draft: 'чернетка',
} as const;

/** The quizzes tab. */
export const adminQuizzes = {
  newTitle: 'Нова вікторина',
  add: 'Нова вікторина',
  empty: 'Вікторин ще немає.',
  deleteAsk: (title: string) => `«${title}» зникне з редактора. Зіграні ігри лишаться в архіві.`,
  meta: (count: number, games: number) => `${count} питань · зіграно ${games}`,
  playRuns: (runs: number) => `рейтинг QR (${runs})`,
} as const;

/** The announcements tab and its form. */
export const adminPosts = {
  add: 'Нове оголошення',
  title: 'Заголовок',
  body: 'Текст (markdown: **жирний**, - списки, [посилання](https://…))',
  pin: 'Закріпити нагорі',
  insertImage: 'Вставити картинку:',
} as const;

/** The events tab and its form. */
export const adminEvents = {
  add: 'Нова подія',
  empty: 'Майбутніх подій немає.',
  title: 'Назва',
  starts: 'Початок (Київ)',
  ends: "Кінець (необов'язково)",
  place: 'Місце',
  placeHint: 'Актова зала / онлайн',
  publicNote: 'Портал відкритий усім в інтернеті, без входу. Точних адрес укриттів і місць збору не публікуйте.',
  description: 'Опис (markdown)',
} as const;

/** The info pages tab and its form. */
export const adminPages = {
  add: 'Нова сторінка',
  title: 'Заголовок',
  slug: 'адреса: stypendiya',
  sort: 'Порядок',
} as const;

/** The materials tab and its form. */
export const adminMaterials = {
  add: 'Додати матеріал',
  deleteAsk: (title: string) => `«${title}» разом із файлом`,
  course: (n: number) => `${n} курс`,
  specialty: 'Спеціальність (напр. Екологія)',
  subject: 'Дисципліна',
  title: 'Назва матеріалу',
  description: "Опис (необов'язково)",
  file: 'Файл (до 30 МБ)',
  url: '…або посилання (Google Drive тощо)',
  submit: 'Додати',
} as const;

/** The quiz editor's words beyond `quizEditor` in uk.ts: the toolbar, the question cards and the type fields. */
export const quizEditorMore = {
  back: '← Вікторини',
  ranking: 'Рейтинг QR →',
  withProblems: (n: number) => `${n} з помилками`,
  unsaved: 'є незбережені зміни',
  saved: (time: string) => `збережено ${time}`,
  unpublish: 'Зняти з публікації',
  publish: 'Опублікувати',
  practice: 'Після публікації — доступна для самостійного проходження в Арені',
  theme: 'Оформлення гри за QR (/play):',
  themeDefault: 'звичайне',
  addQuestion: 'Додати питання',
  speedHint: 'Швидша відповідь — більше балів (до 2×)',
  speed: 'бали за швидкість',
  up: 'Вище',
  down: 'Нижче',
  duplicate: 'Дублювати',
  image: 'Картинка',
  removeImage: 'Прибрати картинку',
  uploadFailed: 'Не вдалося завантажити',
  correctAnswer: 'Правильна відповідь',
  removeOption: 'Прибрати варіант',
  addOption: 'варіант',
  numberCorrect: 'Правильне число',
  unit: 'Одиниця',
  unitHint: 'мм, °C, км',
  tolerance: 'Повні бали в межах ±',
  range: 'Нуль балів від ±',
  orderHint: 'Пункти в ПРАВИЛЬНОМУ порядку — гравці побачать їх перемішаними.',
  remove: 'Прибрати',
  addItem: 'пункт',
  wordcloudHint: 'Гравці пишуть одне-два слова; на екрані — хмара, найчастіші слова більші. Балів немає.',
  mapHint: 'Клацніть на мапі правильне місце. Гравці побачать мапу з тим самим центром і масштабом, що задані нижче.',
  radiusKm: 'Повні бали в радіусі, км',
  maxKm: 'Нуль балів далі ніж, км',
  zoom: 'Масштаб для гравців (2–18)',
  centerOnAnswer: 'Центр мапи = відповідь',
  mapNote: (answer: string, center: string) =>
    `Відповідь: ${answer} · центр: ${center}. Центр краще ставити не в саму відповідь — інакше її видно одразу.`,
} as const;
