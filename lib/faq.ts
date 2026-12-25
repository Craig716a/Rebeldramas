export type FaqItem = {
  question: string
  answer: string
  links?: Array<{ label: string; href: string }>
}

export const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'What are microdramas?',
    answer:
      'Microdramas are short-form drama series told in many quick episodes, usually shot vertically for phones. Instead of one long episode, each story unfolds in small chunks that often end on a cliffhanger or a twist. Rebel Dramas streams microdramas across romance, billionaire, revenge, mafia, werewolf, family, fantasy and secret-identity stories.',
    links: [{ label: 'Browse all genres', href: '/genres' }],
  },
  {
    question: 'Where can I watch short dramas online?',
    answer:
      'You can watch short dramas online on Rebel Dramas. Open the homepage to browse what is new, pick a genre to see a curated collection, or choose any title to read its synopsis and episode count. Press Watch Now and the series starts playing in the same tab, with no separate app to install.',
    links: [{ label: 'Start watching', href: '/#watch' }],
  },
  {
    question: 'What is a vertical drama?',
    answer:
      'A vertical drama is a series framed for portrait video, the same 9:16 shape as a phone screen. Characters fill the frame, scenes move quickly, and each episode is designed to be watched one-handed. Rebel Dramas is built around this format, with a full-screen vertical player in the browser.',
  },
  {
    question: 'How do short drama episodes work?',
    answer:
      'Every series on Rebel Dramas is broken into numbered episodes. Episodes play in order, one after another, and you can jump to a specific episode from a drama page or the player. Watching is free and supported by ads between episodes, and your progress is saved so you can continue from the episode where you stopped.',
  },
  {
    question: 'What genres of dramas are available on Rebel Dramas?',
    answer:
      'Rebel Dramas groups its catalogue into eight collections: romance, billionaire, revenge, mafia romance, werewolf and shifter, family drama, fantasy and supernatural, and secret identity and suspense. Each genre page explains what to expect and lists matching series that you can open and watch straight away.',
    links: [{ label: 'See the genre guide', href: '/genres' }],
  },
  {
    question: 'Is Rebel Dramas free to watch?',
    answer:
      'Yes. Episodes are free to watch and the service is supported by advertising. Optional rewards features, such as coins, points and streaks, let viewers earn extras while they watch.',
  },
  {
    question: 'Where can I find short dramas with full episodes?',
    answer:
      'Every drama page on Rebel Dramas lists the complete episode count for that series. The Watch Now button starts at episode 1 so you can follow the story from beginning to end, and the episode list on the page lets you jump straight to any episode you want.',
  },
  {
    question: 'Do I need to download an app to watch?',
    answer:
      'No. Rebel Dramas runs in your web browser on phones, tablets and desktops. If your browser supports it, you can add Rebel Dramas to your home screen for quicker access.',
  },
  {
    question: 'How do I find new short dramas?',
    answer:
      'Use the New section on the homepage to see what has recently joined the catalogue, or open a genre page and browse the full list. Each drama page also links to related series that share tropes, so one story usually leads to the next.',
    links: [
      { label: 'New romance short dramas', href: '/romance-short-dramas' },
      { label: 'Billionaire short dramas', href: '/billionaire-short-dramas' },
    ],
  },
]

export const HOME_FAQ_ITEMS = FAQ_ITEMS.slice(0, 5)
