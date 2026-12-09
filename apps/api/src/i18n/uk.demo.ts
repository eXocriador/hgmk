import type { Question } from '@hgmk/protocol';

/** The demo content (DEMO_CONTENT=true, demo/seed.ts): invented, neutral (Ukrainian, as the UI). Nothing here names a real school or person. */

const questions: Question[] = [
  {
    type: 'single',
    text: 'Яка планета Сонячної системи найбільша?',
    time: 20,
    speed: true,
    options: ['Марс', 'Юпітер', 'Венера', 'Сатурн'],
    correct: 1,
    explanation: 'Юпітер більший за всі інші планети разом узяті.',
  },
  {
    type: 'multi',
    text: 'Які з цих явищ належать до опадів?',
    time: 25,
    speed: true,
    options: ['Дощ', 'Туман', 'Сніг', 'Град'],
    correct: [0, 2, 3],
    explanation: 'Туман — це хмара біля землі, а не опади.',
  },
  {
    type: 'number',
    text: 'За якої температури (°C) кипить вода на рівні моря?',
    time: 20,
    speed: false,
    correct: 100,
    tolerance: 0,
    range: 20,
    unit: '°C',
  },
  {
    type: 'map',
    text: 'Позначте на мапі столицю України.',
    time: 30,
    speed: false,
    correct: { lat: 50.4501, lng: 30.5234 },
    radiusKm: 20,
    maxKm: 400,
    view: { center: { lat: 48.6, lng: 31.2 }, zoom: 5 },
  },
  {
    type: 'order',
    text: 'Розставте пори року по порядку, починаючи з зими.',
    time: 30,
    speed: true,
    items: ['Зима', 'Весна', 'Літо', 'Осінь'],
  },
  {
    type: 'poll',
    text: 'Яка погода вам до вподоби?',
    time: 20,
    speed: false,
    options: ['Сонячна', 'Дощова', 'Сніжна', 'Вітряна'],
  },
  {
    type: 'wordcloud',
    text: 'Одним словом: з чим у вас асоціюється осінь?',
    time: 30,
    speed: false,
  },
];

export const demo = {
  quiz: {
    title: 'Пробна вікторина',
    description: 'Сім питань, по одному кожного типу: спробуйте самі або проведіть її в «Арені».',
    topic: 'Демо',
    questions,
  },
  posts: [
    {
      title: 'Ласкаво просимо на портал',
      body: 'Це приклад оголошення. Адміністратор пише оголошення в розділі «Адмін», закріплене стоїть першим.',
    },
    {
      title: 'Ліга синоптиків відкрита',
      body: 'Щодня до півночі вгадуйте завтрашню погоду: температуру, опади й вітер. Бали рахуються за справжніми даними.',
    },
  ],
  event: {
    title: 'Вечір вікторин',
    description: 'Зустрічаємося, щоб разом зіграти пробну вікторину в «Арені». Потрібен лише телефон.',
    place: 'Актова зала',
    organizer: 'Студентська рада',
  },
  page: {
    slug: 'about',
    title: 'Про портал',
    body: 'Портал об’єднує живі вікторини, лігу синоптиків, оголошення, події та матеріали.\n\n## Як грати\n\nВідкрийте «Арену», введіть PIN гри, який показує ведучий, і відповідайте на питання на своєму телефоні.',
  },
};
