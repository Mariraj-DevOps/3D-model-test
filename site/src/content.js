// All the words on the page live here, so you can change them without touching the animation code.
//
// Two characters walk the page together: Mari, and his friend Candy.
//
// `spot`    – where the two of them stand for that section, as a fraction of the screen width
//             (0 = left, 1 = right). Mari stands just left of it and Candy just right.
// `mari` / `candy` – what each one does there:
//     `emotion` – wave | happy | excited | thinking | point | nod | shy | calm
//     `say`     – speech bubble lines, shown one after another. Mari speaks first, then Candy.

export const NAME = 'Mari'
export const FRIEND = 'Candy'

// The opening "video" that plays when the page loads.
// Each step lasts `hold` seconds; whoever has a `say` speaks, the other one reacts.
export const intro = [
  { hold: 2.6, mari: { emotion: 'wave', say: 'Hi! 👋' }, candy: { emotion: 'wave' } },
  { hold: 2.4, mari: { emotion: 'calm' }, candy: { emotion: 'wave', say: 'Hello! 👋' } },
  { hold: 2.8, mari: { emotion: 'happy', say: `I'm ${NAME}. Nice to meet you!` }, candy: { emotion: 'nod' } },
  { hold: 2.8, mari: { emotion: 'nod' }, candy: { emotion: 'happy', say: `And I'm ${FRIEND}, his friend! 😊` } },
  { hold: 2.6, mari: { emotion: 'excited', say: 'We\'re so glad you came by! 😄' }, candy: { emotion: 'excited' } },
  { hold: 3.2, mari: { emotion: 'calm' }, candy: { emotion: 'point', say: 'Scroll down, we\'ll walk you around ↓' } },
]

export const sections = [
  {
    id: 'home',
    spot: 0.68,
    mari: { emotion: 'wave', say: ['Hi again! 👋'] },
    candy: { emotion: 'point', say: ['Scroll down, we\'ll walk you around ↓'] },
    kicker: 'Welcome',
    title: `Hi, I'm ${NAME}.`,
    body: 'This is my little corner of the internet. Stay a while, scroll slowly, and I will walk you through everything.',
  },
  {
    id: 'about',
    spot: 0.26,
    mari: { emotion: 'happy', say: ['This part is about me 😊', 'I like making things people enjoy.'] },
    candy: { emotion: 'nod', say: ['He really does! 😄'] },
    kicker: 'About me',
    title: 'A bit about who I am',
    body: 'I am curious, friendly and I love learning new things. I enjoy turning ideas into something you can see, touch and use, and I care about doing the small details well.',
  },
  {
    id: 'work',
    spot: 0.72,
    mari: { emotion: 'thinking', say: ['Hmm, what do I do all day? 🤔'] },
    candy: { emotion: 'point', say: ['All of this, silly! 👉'] },
    kicker: 'What I do',
    title: 'Things I work on',
    cards: [
      { title: 'Design', text: 'Simple, clean layouts that are easy to read and pleasant to look at.' },
      { title: 'Building', text: 'Websites and small apps that work well on phones and computers.' },
      { title: '3D & motion', text: 'Characters and little animations, like the one walking next to you.' },
    ],
  },
  {
    id: 'journey',
    spot: 0.28,
    mari: { emotion: 'excited', say: ['Look how far we\'ve come! 🎉'] },
    candy: { emotion: 'happy', say: ['Every step counts.'] },
    kicker: 'My journey',
    title: 'One step at a time',
    steps: [
      { year: 'Start', text: 'Picked up my first project and could not stop.' },
      { year: 'Growing', text: 'Learned by building, breaking and fixing things.' },
      { year: 'Today', text: 'Making friendly, useful things for real people.' },
    ],
  },
  {
    id: 'contact',
    spot: 0.7,
    mari: { emotion: 'shy', say: ['Want to say hello? 🙈'] },
    candy: { emotion: 'wave', say: ['We would really like that!'] },
    kicker: 'Say hello',
    title: 'Let\'s talk',
    body: 'Have an idea, a question, or just want to say hi? Send me a message and I will get back to you.',
    cta: 'Send a message',
  },
]

// Short lines Mari says while they walk between sections.
export const walkingLines = ['Follow me!', 'This way…', 'Almost there!', 'Come on! 🚶']
